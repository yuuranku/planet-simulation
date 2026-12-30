"use strict";
// 40 轮报错驱动深度测试（Error-Driven 40-Round Deep Audit & Regression Suite）
// 按 6 大战区覆盖本次由报错提示逆向挖掘并修复的全部 22+ 项高危死锁/竞态/无兜底/跨会话/原生存储缺陷。
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// ================= 战区一：外壳与引擎桥接（E01–E06） =================

test("E01 [战区一] site.js 加载地图(job)中途点击编辑提示等待，不静默排入 job.destination='edit'", () => {
    const s = read("site/app/site.js");
    assert.match(s, /if \(job && !failure\) \{\s*if \(next === 'edit'\) \{\s*toast\('正在加载地图，请等加载完成后再进入编辑。'\);\s*return;\s*\}/);
});

test("E02 [战区一] site.js 推演进度(progress.active)中途点击编辑提示等待，点总览可正常返回", () => {
    const s = read("site/app/site.js");
    assert.match(s, /if \(progress\.active\) \{\s*if \(next === 'edit'\) \{\s*toast\('正在加载地图，请等加载完成后再进入编辑。'\);\s*return;\s*\}\s*if \(next === 'overview'\)/);
});

test("E03 [战区一] site.js failBoot 与重复 ready 时自动清理并 reject 挂起 requests，防 gateBusy 永锁", () => {
    const s = read("site/app/site.js");
    assert.match(s, /function failPendingRequests\(message\)/);
    assert.match(s, /bootPromise = null;\s*failPendingRequests\(message\);/);
    assert.match(s, /if \(msg\.type === 'ready'\) \{\s*if \(ready && requests\.size\)\s*failPendingRequests\(/);
});

test("E04 [战区一] engine-bridge.js 未初始化前收到含 requestId 的命令立即回传 error，不再静默吞掉", () => {
    const s = read("site/app/engine-bridge.js");
    assert.match(s, /if \(!initialized\) \{\s*if \(command\.requestId\)\s*send\('error', \{ requestId: command\.requestId, message: '引擎正在初始化，请稍候重试。' \}\);\s*return;\s*\}/);
});

test("E05 [战区一] engine-bridge.js leaveEditor 监听 stModal、发 editor-prompt 并规避微任务抢跑", () => {
    const s = read("site/app/engine-bridge.js");
    assert.match(s, /const modalEl = byId\('stModal'\);/);
    assert.match(s, /send\('editor-prompt', \{ open \}\);/);
    assert.match(s, /await Studio\.exit\(\);\s*if \(Studio\.isOpen\)/);
    assert.match(s, /finally \{\s*prompts\.disconnect\(\);\s*prompt\(false\);/);
});

test("E06 [战区一] 全部手工维护 site/ 文件保持各自原行尾（纯 LF / 纯 CRLF 零翻折）", () => {
    for (const rel of ["site/app/site.js", "site/app/mod-navigation.js", "site/engine/evidence/evidence.js", "site/index.html"]) {
        assert.equal(/\r\n/.test(read(rel)), false, `${rel} 必须保持纯 LF`);
    }
    for (const rel of ["site/app/engine-bridge.js", "site/engine/town/town-view.js"]) {
        assert.equal(/(?<!\r)\n/.test(read(rel)), false, `${rel} 必须保持纯 CRLF`);
    }
});

// ================= 战区二：草稿压缩与编辑退路（E07–E12） =================

function buildGzipDraftHarness(WorkerCtor) {
    const creationSrc = read("site/engine/core/creation.js");
    const studioSrc = read("site/engine/app/creation-studio.js");
    const sb = {
        window: null,
        self: null,
        console: { warn() {}, log() {}, error() {} },
        Blob, Response, CompressionStream, DecompressionStream,
        Int8Array, Uint8Array, Uint16Array, Int16Array, Int32Array, Uint32Array, Float32Array, Float64Array,
        ArrayBuffer, DataView, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Error, TypeError, RangeError,
        TextEncoder, TextDecoder, structuredClone, setTimeout, clearTimeout,
        Worker: WorkerCtor,
    };
    sb.window = sb;
    sb.self = sb;
    vm.createContext(sb);
    vm.runInContext(creationSrc, sb, { filename: "creation.js" });
    const startIdx = studioSrc.indexOf("async function gzip(");
    const endIdx = studioSrc.indexOf("const listDrafts =");
    assert.ok(startIdx > 0 && endIdx > startIdx);
    vm.runInContext(`
        const C = window.Creation;
        let S = null;
        function analysisLakes() { return null; }
        ${studioSrc.slice(startIdx, endIdx)}
        window.__gzipDraft = gzipDraft;
    `, sb, { filename: "gzip-draft-harness.js" });
    return sb;
}

test("E07 [战区二] gzipDraft 遇 Worker 派发空消息 onerror 自动无缝回退主线程压缩并可完整解包", async () => {
    const sb = buildGzipDraftHarness(class {
        postMessage() { setTimeout(() => this.onerror?.({ message: "", preventDefault() {} }), 2); }
        terminate() {}
    });
    const doc = sb.Creation.newDoc({ W: 64, H: 32, seed: 101, name: "回退测试星A" });
    doc.terrain.fill(300, 0, 256);
    const res = await sb.__gzipDraft(doc);
    assert.ok(res.bytes.byteLength > 20);
    assert.ok(Math.abs(res.land - 256 / 2048) < 1e-6);
    const unpacked = await sb.Creation.unpackAsset(new Blob([res.bytes]));
    assert.equal(unpacked.name, "回退测试星A");
});

test("E08 [战区二] gzipDraft 遇 new Worker 同步抛异常或无 Worker 环境自动无缝回退主线程压缩", async () => {
    const sb = buildGzipDraftHarness(class {
        constructor() { throw new Error("SecurityError: worker blocked"); }
    });
    const doc = sb.Creation.newDoc({ W: 64, H: 32, seed: 202, name: "构造异常回退星" });
    doc.terrain.fill(180, 0, 128);
    const res = await sb.__gzipDraft(doc);
    assert.ok(Math.abs(res.land - 128 / 2048) < 1e-6);
    const unpacked = await sb.Creation.unpackAsset(new Blob([res.bytes]));
    assert.equal(unpacked.name, "构造异常回退星");
});

test("E09 [战区二] gzipDraft 遇 Worker onmessageerror 或畸形回包自动无缝回退主线程压缩", async () => {
    const sb = buildGzipDraftHarness(class {
        postMessage() { setTimeout(() => this.onmessageerror?.(), 2); }
        terminate() {}
    });
    const doc = sb.Creation.newDoc({ W: 64, H: 32, seed: 303, name: "消息错误回退星" });
    const res = await sb.__gzipDraft(doc);
    assert.ok(res.bytes instanceof Uint8Array && res.bytes.byteLength > 20);
});

test("E10 [战区二] creation-studio 进入现有世界编辑未改动时不强行标脏，退出直接秒退", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /if \(!st\.savedAt && \(!st\.follow \|\| S\.pending\)\)\s*markDirty\(false\);/);
    assert.match(s, /const hasLocalChanges = !exiting\.follow \|\| exiting\.pending \|\| pendingTerrain \|\| exiting\.undo\.length > 0 \|\| differsFromBase\(\);/);
    assert.match(s, /if \(!hasLocalChanges && !exiting\.saveP && !exiting\.saveErr\) \{[\s\S]*?exiting\.dirty = false;\s*exiting\.saveErr = null;\s*close\(\);/);
});

test("E11 [战区二] creation-studio 退出保存失败时弹出「放弃未保存修改并退出」逃生确认框，永不锁死", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /const discard = await confirmBox\(\s*['"]退出前未能保存草稿['"]/);
    assert.match(s, /['"]放弃未保存修改并退出['"]/);
});

test("E12 [战区二] startDialog 打开需确认草稿失败时检测空 #stModal 并重建弹窗，杜绝全屏空遮罩死锁", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /if \(!m\.firstElementChild \|\| !m\.onclick\) \{\s*startDialog\(draftsOnly\);/);
});

// ================= 战区三：创作台异步会话与容错回滚（E13–E19） =================

test("E13 [战区三] editWorld 两处 loadDraft 均捕获草稿损坏并提供「从当前地图重新编辑」退路", () => {
    const s = read("site/engine/app/creation-studio.js");
    const matches = s.match(/本机草稿已损坏/g) || [];
    assert.equal(matches.length, 2, "creation 分支与程序世界分支均须处理损坏草稿降级");
});

test("E14 [战区三] humanSim 补 S.busy 守卫与跨 await 会话一致性检查，杜绝跨会话污染撤销栈", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /async function humanSim\(\) \{\s*if \(!on \|\| !S \|\| S\.busy\) return;\s*const session = S, d = doc\(\);/);
    assert.match(s, /const r = await work\(['"]人文推演中…['"][\s\S]*?if \(!r \|\| !on \|\| S !== session \|\| S\.doc !== d\)\s*return;/);
});

test("E15 [战区三] reliefFromOutline 跨 await 会话一致性检查，防止退出崩溃或串写新世界地形", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /const r = await work\(['"]正在按轮廓生成地势…['"][\s\S]*?if \(!r \|\| !on \|\| S !== session \|\| S\.doc !== d\)\s*return;/);
});

test("E16 [战区三] publicationDialog 先初始化并绑事件再显遮罩；buildHistory 与 editMagic 补顶层 catch", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /try \{\s*G\.Wizard\.editCivilization\(modal\.querySelector\(['"]\.st-civilization['"]\), state\);\s*\} catch \(err\) \{\s*modal\.hidden = true;/);
    assert.match(s, /toast\(['"]准备生成失败：['"] \+/);
    assert.match(s, /toast\(['"]无法打开魔法设置：['"] \+/);
});

test("E17 [战区三] autoLayer/data-fix/autoCities 异常自动 C.restoreState 回滚；onDone.moveDraft 捕获配额异常", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /catch \(err\) \{\s*C\.restoreState\(d, before\);\s*if \(stillActive\(\)\) \{\s*changed\(['"]label['"]\);\s*toast\(['"]补全失败：['"]/);
    assert.match(s, /catch \(err\) \{\s*C\.restoreState\(d, before\);\s*if \(stillActive\(\)\) \{\s*changed\(['"]label['"]\);\s*toast\(['"]生成失败：['"]/);
    assert.match(s, /catch \(err\) \{\s*C\.restoreState\(d, before\);\s*if \(stillActive\(\)\) \{\s*changed\(['"]objects['"]\);\s*toast\(['"]城市推演失败：['"]/);
    assert.match(s, /try \{\s*moveDraft\(oldKey, rec\.key, published\.id\);\s*\}\s*catch \(err\) \{/);
});

test("E18 [战区三] newWorld 与 buildHistory.onReturn 失败时妥善恢复首页，绝不滞留空白页", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /toast\(['"]创建世界底稿失败：['"] \+/);
    assert.match(s, /if \(!ok\d* && !on && !app\.data\)\s*G\.Home\.show\(\);/);
    assert.match(s, /toast\(['"]原世界暂时无法打开，草稿已保存在本机。['"]\);\s*if \(!on && !app\.data\)\s*G\.Home\.show\(\);/);
});

test("E19 [战区三] creationRenderBrush 高精笔刷预览限制最多重试 3 次，杜绝 500ms 永久重试死循环", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /frame\.refineFails = \(frame\.refineFails \|\| 0\) \+ 1;\s*if \(frame\.refineFails <= 3\) \{/);
});

// ================= 战区四：向导、图片导入、海岸预览与物种编辑器（E20–E26） =================

test("E20 [战区四] 导入图纸世界修改设置(resume)自动 warm 预热高度图，validateForGenerate 不再永久死锁", () => {
    const wiz = read("site/engine/app/wizard.js");
    const mi = read("site/engine/app/map-import.js");
    assert.match(wiz, /if \(resume && st\.terrainInput\)\s*G\.MapImport\.warm\?\.\(st\);/);
    assert.match(mi, /function warm\(st\)/);
    assert.match(mi, /message\(st, ['"]正在加载高度图预览，请稍候再生成。['"], true\);\s*void warm\(st\);/);
});

test("E21 [战区四] 向导切来源/返回前先 MapImport.cancel(st)，且 domOwners 防止旧 Worker 劫持新状态 DOM", () => {
    const wiz = read("site/engine/app/wizard.js");
    const mi = read("site/engine/app/map-import.js");
    const cancelIdx = wiz.search(/G\.MapImport\.cancel\(st\);\s*mapMode =/);
    const cloneIdx = wiz.indexOf("st = { ...st };", cancelIdx);
    assert.ok(cancelIdx > 0 && cloneIdx > cancelIdx, "cancel(st) 必须在 st = { ...st } 之前调用");
    assert.match(wiz, /if \(page === -1\) G\.MapImport\.cancel\(st\);/);
    assert.match(mi, /const domOwners = (?:\/\* @__PURE__ \*\/ )?new WeakMap\(\);/);
    assert.match(mi, /domOwners\.set\(root, d\);/);
});

test("E22 [战区四] MapImport.processFile 具备超时保护与 Worker 构造/发送异常清理（VM 实测）", async () => {
    const miSrc = read("site/engine/app/map-import.js");
    let terminated = false;
    const sb = {
        window: null,
        Blob, File, DOMException, AbortController, Uint8Array, Uint16Array, Uint32Array,
        Math, JSON, Object, Array, Map, WeakMap, Set, Error, setTimeout, clearTimeout,
        Worker: class {
            postMessage() { throw new Error("postMessage boom"); }
            terminate() { terminated = true; }
        },
        WorldAssets: {}, TerrainImport: {}, PngDecoder: {}, Config: { gridOf: () => ({ W: 64, H: 32 }) },
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(miSrc, sb, { filename: "map-import.js" });
    await assert.rejects(
        () => sb.MapImport.processFile(new Blob(["abc"]), { W: 64, H: 32 }),
        /postMessage boom/
    );
    assert.equal(terminated, true, "postMessage 抛错后必须立刻 terminate Worker");
    assert.match(miSrc, /图片处理超时，请缩小图片尺寸后重试。/);
});

test("E23 [战区四] MapImport.validateForGenerate 失败提示引用真实按钮名「不用图纸，改为程序生成」", () => {
    const mi = read("site/engine/app/map-import.js");
    assert.equal(mi.includes("改用新建世界"), false);
    assert.match(mi, /不用图纸，改为程序生成/);
});

test("E24 [战区四] creation-coast-worker 环境异常显式回发 error，WASM fetch 具备 15 秒超时降级", () => {
    const cw = read("site/engine/app/creation-coast-worker.js");
    assert.match(cw, /海岸计算环境未初始化/);
    assert.match(cw, /setTimeout\(\(\) => ctl\.abort\(\), (?:15000|15e3)\)/);
});

test("E25 [战区四] creation-studio buildCoast 具备 30 秒超时保护、onerror preventDefault 与 postMessage 捕获", () => {
    const s = read("site/engine/app/creation-studio.js");
    assert.match(s, /failAndReset\(['"]海岸预览计算超时['"]\)/);
    assert.match(s, /worker\.onerror = \(e\) => \{\s*e\.preventDefault\?\.\(\);\s*failAndReset/);
    assert.match(s, /try \{\s*worker\.postMessage\(\{ doc: \{ W: d\.W/);
});

test("E26 [战区四] SpeciesLib 含互斥词条时 updateNeeds 捕获异常展示提示，不中断 se-save 按钮绑定", () => {
    const s = read("site/engine/app/species-lib.js");
    assert.match(s, /try \{\s*const changes = needsOf\(\{ foodNeed, traits: G\.TraitEditor\.read\(box\) \}\);[\s\S]*?\} catch \(e\) \{\s*el\(['"]se-demand['"]\)\.textContent = error\(e\);\s*\}/);
});

// ================= 战区五：主控推演、时间轴、地底、3D、城图与城景（E27–E32） =================

test("E27 [战区五] main.js startWorker 连续崩溃限频保护，避免 Worker 无限递归狂建风暴", () => {
    const s = read("site/engine/app/main.js");
    assert.match(s, /workerFailStreak = now - lastWorkerFailAt < (?:5000|5e3) \? workerFailStreak \+ 1 : 1;/);
    assert.match(s, /if \(workerFailStreak <= 3\) \{\s*startWorker\(\);\s*\} else \{/);
});

test("E28 [战区五] city.js 关闭霜晶守望堡(openFort refugeIndex)先清 body.city-open 与 currentFort 再切回 open(idx)", () => {
    const s = read("site/engine/app/city.js");
    assert.match(s, /const back = \(\) => \{\s*if \(currentFort !== fort\) return;\s*currentFort = null;\s*currentLocation = null;\s*document\.body\.classList\.remove\(['"]city-open['"]\);\s*open\(idx\);\s*\};/);
});

test("E29 [战区五] timeline.js openTl 使用单调 openToken 防地表↔地底并发重入，同时缓存已算历史", () => {
    const s = read("site/engine/app/timeline.js");
    assert.match(s, /let openToken = 0;/);
    assert.match(s, /const myToken = \+\+openToken;/);
    assert.match(s, /if \(myToken !== openToken \|\| !tlOn \|\| tlApp\.data !== d \|\| deep\(\)\)\s*return;/);
});

test("E30 [战区五] deep-map.js 异步返回检查 TownView/terrain3d/globeWrap 互斥态，切另一深层失败保留原层", () => {
    const s = read("site/engine/app/deep-map.js");
    assert.match(s, /G\.Studio\?\.isOpen \|\| townView\?\.isOpen \|\| app\.map\?\.terrain3d\?\.active/);
    assert.match(s, /pendingLayer = null;\s*if \(!kind\) surface\(\);/);
});

test("E31 [战区五] map.js 底图渲染 AbortError 若仍为当前请求也复位 waitingOverview 防 3D 冻结", () => {
    const s = read("site/engine/app/map.js");
    assert.match(s, /if \(current\) \{\s*this\.waitingOverview = false;\s*if \(this\.texKey === key && !previews\.has\(key\)\)\s*this\.texKey = ['"]['"];/);
});

test("E32 [战区五] town-view.js classify 补充 onmessageerror 并把 onerror 包装为 Error 实例", () => {
    const s = read("site/engine/town/town-view.js");
    assert.match(s, /w\.onerror = \(e\) => rej\(new Error\(\(e && e\.message\) \|\| "分类计算线程出错"\)\);/);
    assert.match(s, /w\.onmessageerror = \(\) => rej\(new Error\("分类计算结果解码失败"\)\);/);
});

// ================= 战区六：原生照片、存储重连、模组中心与 V2 单世界存档（E33–E40） =================

function loadEvidenceInVM(nativeKV, failPutKey = null) {
    const evidenceSrc = read("site/engine/evidence/evidence.js");
    const makeEl = () => ({
        style: {},
        dataset: {},
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        appendChild() {},
        replaceChildren() {},
        addEventListener() {},
        removeEventListener() {},
        setAttribute() {},
        querySelector: () => null,
        querySelectorAll: () => [],
        getContext: () => ({}),
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
    const sb = {
        window: null,
        self: null,
        console: { warn() {}, log() {}, error() {} },
        crypto: globalThis.crypto,
        document: {
            body: makeEl(),
            head: makeEl(),
            createElement: () => makeEl(),
            createElementNS: () => makeEl(),
            getElementById: () => makeEl(),
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener() {},
            removeEventListener() {},
        },
        addEventListener() {},
        removeEventListener() {},
        Map, Set, Object, Array, JSON, Math, Date, RegExp, Error, Promise,
        WorldStore: {
            // 模拟清缓存/换浏览器后的空白浏览器 IDB（始终读写不到数据）
            openDb: () => Promise.reject(new Error("IDB empty")),
        },
        WorldRepository: {
            detectNative: async () => true,
            nativeGetKV: async (store, key) => (store === "photos" && nativeKV.has(key) ? nativeKV.get(key) : null),
            nativePutKV: async (store, key, val) => {
                if (store === "photos" && failPutKey === key) return false;
                if (store === "photos") nativeKV.set(key, val);
                return true;
            },
            nativeDeleteKV: async (store, key) => {
                if (store === "photos") nativeKV.delete(key);
                return true;
            },
            nativeListKV: async (store) => (store === "photos" ? [...nativeKV.keys()] : []),
        },
    };
    sb.window = sb;
    sb.self = sb;
    vm.createContext(sb);
    vm.runInContext(evidenceSrc, sb, { filename: "evidence.js" });
    return sb;
}

test("E33 [战区六] evidence.js photoDb 接通原生 photos KV：清浏览器缓存后照片完整可读且可导出", async () => {
    const nativeKV = new Map();
    const sb1 = loadEvidenceInVM(nativeKV);
    const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
    assert.equal(await sb1.__planetEvidencePhotoDb.put("ph001", dataUrl), "ph001");
    assert.ok(nativeKV.has("ph001"), "照片必须写入原生 photos 仓");

    // 模拟换浏览器 / 空白 IDB 重开：仅凭原生 KV 完整读出并导出
    const sb2 = loadEvidenceInVM(nativeKV);
    assert.equal(await sb2.__planetEvidencePhotoDb.get("ph001"), dataUrl);
    const exported = await sb2.Evidence.photosFor({ items: [{ photo: { id: "ph001" } }], towns: {} });
    assert.equal(exported.ph001, dataUrl);
});

test("E34 [战区六] evidence.js 原生照片写失败直接报错不降级；importPhotos 缺图失败时逆向回滚已写照片", async () => {
    const nativeKV = new Map();
    const sb = loadEvidenceInVM(nativeKV, "phfail");
    const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";

    assert.equal(await sb.__planetEvidencePhotoDb.put("phfail", validPng), null, "原生写失败必须返回 null 禁止静默降级");

    // 测 importPhotos 缺图失败回滚：phgood1 写成功后，doc 引用缺失的 phmissing，必须回滚 phgood1
    await assert.rejects(
        () => sb.Evidence.importPhotos(
            { phgood1: validPng },
            { items: [{ photo: { id: "phgood1" } }, { photo: { id: "phmissing" } }], towns: {} }
        ),
        /导入文件缺失 1 张笔记照片/
    );
    assert.equal(nativeKV.has("phgood1"), false, "导入失败后必须逆向回滚已写入的 phgood1");
});

test("E35 [战区六] world-store.js 浏览器连接重连走轻量 reopenBrowserDb，且 withWorldSnapshot 补齐 tx.onerror", () => {
    const s = read("site/engine/app/world-store.js");
    assert.match(s, /function reopenBrowserDb\(\)/);
    assert.match(s, /async function ensureDb\(\) \{\s*if \(db\) return db;\s*if \(!initialized\)\s*throw new Error\(['"]世界存储尚未初始化['"]\);\s*return reopenBrowserDb\(\);/);
    assert.match(s, /tx\.onerror = \(\) => reject\(tx\.error \|\| new Error\(['"]读取世界存储失败['"]\)\);/);
});

test("E36 [战区六] mod-manager.js showModal 后立即释放 opening 锁，且 running 态预览失败仍保留回原版按钮", () => {
    const s = read("site/engine/app/mod-manager.js");
    assert.match(s, /panel\.showModal\(\);\s*render\(false, true\);\s*opening = false;\s*await pendingPreview\(\);/);
    assert.match(s, /matches === false \|\| !!running && matches === void 0 && dirty/);
});

test("E37 [战区六] mod-launch.js Android publish 失败上报真实原因；切世界取消提示「已取消启动代码组合」", () => {
    const s = read("site/engine/app/mod-launch.js");
    assert.match(s, /state = String\(e\);\s*monitor\(3e3, state\);/);
    assert.match(s, /cancelMessage = "已保存，未启动"/);
    assert.match(s, /return start\(items, revision, binding, worldHash, "已取消启动代码组合"\);/);
});

test("E38 [战区六] mod-navigation.js #modRecovery 监听 close 事件移除节点，Esc 关闭后可再次弹出提醒", () => {
    const s = read("site/app/mod-navigation.js");
    assert.match(s, /notice\.addEventListener\('close', \(\) => notice\.remove\(\)\);/);
});

test("E39 [战区六] 真实 Go V2 服务端 + 原生 photos 归属与删世界整目录清理联动实测", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "planet-e39-"));
    const dataDir = path.join(tmp, "saves");
    fs.mkdirSync(dataDir, { recursive: true });
    let child = null;
    try {
        const exe = path.join(tmp, process.platform === "win32" ? "srv.exe" : "srv");
        execFileSync("go", ["build", "-o", exe, "."], { cwd: path.join(root, "server-go"), stdio: "pipe" });
        let port = 0;
        for (let p = 18980; p <= 18995; p++) {
            const ok = await new Promise((res) => {
                const s = net.createServer();
                s.once("error", () => res(false));
                s.listen(p, "127.0.0.1", () => s.close(() => res(true)));
            });
            if (ok) { port = p; break; }
        }
        assert.ok(port > 0);
        fs.writeFileSync(path.join(tmp, "本机端口.txt"), String(port), "utf8");
        child = spawn(exe, ["-site", path.join(root, "site"), "-no-browser"], {
            env: { ...process.env, PLANET_WORLD_DATA: dataDir },
            stdio: "ignore",
        });
        const baseUrl = `http://127.0.0.1:${port}`;
        const deadline = Date.now() + 10000;
        let ready = false;
        while (Date.now() < deadline) {
            try {
                const r = await fetch(baseUrl + "/__planet_data__/ping");
                if (r.ok && (await r.text()) === "ok") { ready = true; break; }
            } catch {}
            await new Promise((r) => setTimeout(r, 80));
        }
        assert.ok(ready, "Go V2 服务应就绪");

        // 写世界 + 归属照片，验证读出与删世界后照片随世界文件夹一并清除
        const rec = { key: "photo-world", name: "映月星", engineVersion: "1.7.4.0", rulesVersion: "hv1" };
        await fetch(baseUrl + "/__planet_data__/kv/world-store/worlds", { method: "PUT", body: JSON.stringify([rec]) });
        const worldsList = await (await fetch(baseUrl + "/__planet_data__/worlds")).json();
        assert.equal(worldsList.length, 1);
        const wid = worldsList[0].worldId;

        const photoVal = JSON.stringify("data:image/png;base64,AAA=");
        const putP = await fetch(baseUrl + "/__planet_data__/kv/photos/ph_e39", {
            method: "PUT",
            body: photoVal,
            headers: { "X-Planet-World-Id": wid },
        });
        assert.equal(putP.status, 201);
        const gotP = await (await fetch(baseUrl + "/__planet_data__/kv/photos/ph_e39")).text();
        assert.equal(gotP, photoVal);

        const worldFolders = () => fs.readdirSync(dataDir, { recursive: true, withFileTypes: true })
            .filter(entry => entry.isDirectory() && entry.name.endsWith("__" + wid));
        assert.equal(worldFolders().length, 1);
        // 整目录删除世界后，专属照片一并清除
        const delW = await fetch(baseUrl + "/__planet_data__/worlds/" + wid, { method: "DELETE" });
        assert.equal(delW.status, 200);
        const afterP = await fetch(baseUrl + "/__planet_data__/kv/photos/ph_e39");
        assert.equal(afterP.status, 204);
        assert.equal(await afterP.text(), "");
        assert.equal(worldFolders().length, 0);
    } finally {
        if (child) child.kill();
        await new Promise((r) => setTimeout(r, 120));
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test("E40 [战区六] 全仓 180010 缓存戳、类型安全棘轮、verify-package 源守门与 Go 单测终检全绿", () => {
    const out1 = execFileSync(process.execPath, ["scripts/check-type-safety.cjs"], { cwd: root, encoding: "utf8" });
    assert.match(out1, /ok: 类型棘轮/);
    const out2 = execFileSync(process.execPath, ["scripts/verify-package.cjs"], { cwd: root, encoding: "utf8" });
    assert.match(out2, /verify-package: PASS/);
    assert.match(out2, /180010/);
    const out3 = execFileSync("go", ["test", "./server-go"], { cwd: root, encoding: "utf8" });
    assert.match(out3, /ok\s+planet-simulation\/server-go/);
});

test("E41 [图一专项] 2D 近景奇观城/遗迹与历史时间线同址同名消重，保留图标与自定义异名", () => {
    const mapSrc = read("site/engine/app/map.js");
    const tlSrc = read("site/engine/app/timeline.js");
    assert.match(mapSrc, /this\._drawnCityLabels = (?:\/\* @__PURE__ \*\/ )?new Map/);
    assert.match(mapSrc, /this\._drawnCityLabels\?\.set\(/);
    assert.match(mapSrc, /hostCityLabel !== void 0 && hostCityLabel === baseLabel/);
    assert.match(mapSrc, /dupHostName = hostCi >= 0 && this\._drawnCityLabels\?\.get\(hostCi\) === label/);
    assert.match(tlSrc, /const dupCityName = hostCityIdx >= 0 && alive\(H\.cities\[hostCityIdx\], year\) && cityName\(hostCityIdx, year\) === wLabel/);

    // 真实加载编译后的 map.js 原型方法，直接校验 drawWonder 同名不重绘文本、异名照常绘出、宿主未绘出时自动补绘
    const ctxStub = {
        save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
        arc() {}, closePath() {}, strokeText() {}, fillText() {},
        measureText(t) { return { width: String(t).length * 10 }; },
    };
    const sandbox = {
        window: {}, document: { createElement: () => ({ getContext: () => ctxStub }) },
        MapIcons: { drawBadge() {} }, AtlasViewport: { android: false }, matchMedia: () => ({ matches: false }), devicePixelRatio: 1,
        Math, Map, Set, Array, Number, String, Object, JSON,
        performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    };
    sandbox.window = sandbox;
    vm.runInNewContext(mapSrc, sandbox);
    const MP = sandbox.MapView.prototype;
    const drawnTexts = [];
    const mockMap = {
        ctx: ctxStub,
        vw: 1200, vh: 800,
        d: { cities: [{ name: "曼苏拉", pop: 50000 }] },
        app: { nameOf: (_k, fb) => fb },
        wonderDots: [], hits: [],
        _drawnCityLabels: new Map([[0, "曼苏拉"]]),
        terrain3d: null,
        symbols: { wonder() {} },
        _placePoiAtomic(_sx, _sy, _R, label) { return { textSpec: label ? { x: 10, y: 10, label } : null }; },
        _drawPoiText(label, spec) { if (spec) drawnTexts.push(label); },
    };
    const overlaps = () => false;
    const reserve = () => {};
    // 1) 同名奇观城：已绘出城市名「曼苏拉」，drawWonder 仅画图标不重复写字
    MP.drawWonder.call(mockMap, { id: "w1", base: "city", city: 0, proto: "city-gleam", name: "曼苏拉", prestige: 95 }, 200, 200, overlaps, reserve, 3, "wonder:w1", "曼苏拉", false, 1, 1);
    assert.equal(drawnTexts.length, 0, "同名奇观城不得重复写第二遍城名");
    assert.equal(mockMap.wonderDots.length, 1, "奇观图标命中点仍应保留");
    // 2) 自定义异名奇观：名字不同，正常绘出
    MP.drawWonder.call(mockMap, { id: "w2", base: "city", city: 0, proto: "city-gleam", name: "琉光圣城", prestige: 95 }, 200, 200, overlaps, reserve, 3, "wonder:w2", "琉光圣城", false, 1, 1);
    assert.deepEqual(drawnTexts, ["琉光圣城"]);
    // 3) 宿主城名被挤掉未绘出时，奇观名自动补出
    mockMap._drawnCityLabels.clear();
    MP.drawWonder.call(mockMap, { id: "w1", base: "city", city: 0, proto: "city-gleam", name: "曼苏拉", prestige: 95 }, 200, 200, overlaps, reserve, 3, "wonder:w1", "曼苏拉", false, 1, 1);
    assert.deepEqual(drawnTexts, ["琉光圣城", "曼苏拉"]);
});

test("E42 [图二专项] 实景生成失败综合防线：wildRapids 偏移降级、边关/遗迹空值防护、极地越界 clamp、Worker 重试与生命周期解绑", () => {
    const ciSrc = read("site/engine/core/city-input.js");
    const mdSrc = read("site/engine/app/map-detail.js");
    const tvSrc = read("site/engine/town/town-view.js");
    const rwSrc = read("site/engine/town/region-works.js");
    const rtSrc = read("site/engine/town/region-texture.js");
    const weSrc = read("site/engine/town/worker-entry.js");
    const ccSrc = read("site/engine/core/creation-current.js");
    const hwSrc = read("site/engine/core/history/wonders.js");

    // 1) 静态源码不变量检查
    assert.match(hwSrc, /!rv\?\.pts \|\| !rv\.cells \|\| !Hy\.down/);
    assert.match(ciSrc, /trySegment\(0\.08\)|trySegment\(\.08\)/);
    assert.match(ciSrc, /roadIdx = f\?\.road \?\? site\?\.road/);
    assert.match(ciSrc, /if \(y < -2 \|\| y > H \+ 2\) return null/);
    assert.match(ciSrc, /climateY = clamp\(rawClimateY, 0, H - 1e-3\)|climateY = clamp\(rawClimateY, 0, H - 0\.001\)/);
    assert.match(ccSrc, /mergedCity/);
    assert.match(ccSrc, /statusLog/);
    assert.match(mdSrc, /oldWorker\.onerror = null/);
    assert.match(mdSrc, /!gotWorkerReply && retryAttempt < 1/);
    assert.match(mdSrc, /isAbort/);
    assert.match(mdSrc, /if \(!\(w > 0 && h > 0 && dpr > 0\)\) return;/);
    assert.match(weSrc, /!\(m\.cam\?\.w > 0 && m\.cam\?\.h > 0 && m\.cam\?\.dpr > 0 && m\.cam\?\.s > 0\)/);
    assert.match(tvSrc, /r\.canopyPattern\?\.setTransform\?\./);
    assert.match(tvSrc, /sk\.sitePlan\?\.heading \?\? 0/);
    assert.match(rwSrc, /if \(i<0\) return line\.length-1;/);
    assert.match(rtSrc, /Math\.max\(1,Math\.ceil\(w\*scale\)\)/);

    // 2) 真实 VM 验证 MapDetail.release 先解绑回调与清空 entry 再 terminate，以及 AbortError 不弹 toast
    const toasts = [];
    const dom = new Map();
    const mkEl = (id) => {
        if (!dom.has(id)) dom.set(id, { id, hidden: false, disabled: false, textContent: "", setAttribute() {}, contains: () => false, querySelector: () => ({ textContent: "" }), replaceChildren() {}, append() {}, children: [] });
        return dom.get(id);
    };
    const mdSandbox = {
        window: {},
        document: { getElementById: mkEl, addEventListener() {}, createElement: () => ({ width: 0, height: 0, getContext: () => null }) },
        DOMException, Math, Map, Set, Array, Number, String, Object, JSON, Error,
        setTimeout: () => 1, clearTimeout() {}, performance: { now: () => 0 },
        DetailInspector: class { show() {} set() {} bounds() { return null; } },
        DataNaturals: { BY_ID: {}, radiusKm: () => 0 },
        ZoomSites: { list: () => [], resolve: () => null },
        TownView: {}, RegionWorks: {}, AtlasViewport: { android: false }, MapIcons: {},
    };
    mdSandbox.window = mdSandbox;
    vm.runInNewContext(mdSrc, mdSandbox);
    const detail = new mdSandbox.MapDetail({
        d: { W: 100, H: 50, cities: [] }, W: 100, H: 50, vw: 800, vh: 600, view: { s: 1, x: 0, y: 0 },
        app: { toast: (m) => toasts.push(m), onHover() {}, tool: null, tab: "terrain" },
        maxScale: () => 10, stopMotion() {}, setScaleAt() {}, draw() {},
    });
    let terminatedWithClearedHandlers = false;
    detail.entry = { base: 10 };
    detail.worker = {
        onerror: () => { throw new Error("should not fire"); },
        onmessage: () => {},
        onmessageerror: () => {},
        terminate() {
            terminatedWithClearedHandlers = this.onerror === null && this.onmessage === null && detail.entry === null;
        },
    };
    detail.release();
    assert.equal(terminatedWithClearedHandlers, true, "release() 必须先清空 entry 并解绑回调再 terminate()");

    // AbortError 静默退出不弹「未能生成该地点的实景」
    const abortEntry = { base: 10 };
    detail.entry = abortEntry;
    detail.failed(abortEntry, new DOMException("世界已更新", "AbortError"));
    assert.equal(toasts.length, 0, "AbortError 不应误弹实景失败提示");
    assert.equal(detail.entry, null);
});
