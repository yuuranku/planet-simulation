"use strict";
// 世界数据包快照导入的接线回归测试。两处曾出现的集成 bug：
// 1) importSnapshot 设 pendingGeneration 时漏了 cfg，导致 onReady 里 genCfg=undefined，
//    进而 app.data.cfg=undefined，令测距/DeepMap 等依赖 cfg 的 UI 崩溃；
// 2) 主线程用 call('loadSnapshot') 等待，但 worker 成功路径只发 ready 不带 id，
//    call 的 Promise 永不 resolve，pending 表逐次泄漏。
// 这里对源码与产物做静态断言，防止再次回归。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const R = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("importSnapshot 把 cfg 一并写入 pendingGeneration", () => {
    const src = R("src/ui/parts/main/01-body.ts");
    const at = src.indexOf("async function importSnapshot");
    assert.ok(at > 0, "应存在 importSnapshot");
    const block = src.slice(at, at + 1400);
    assert.ok(/pendingGeneration\s*=\s*\{\s*state:\s*st,\s*cfg:\s*genCfg,\s*opts\s*\}/.test(block),
        "pendingGeneration 必须携带 cfg，否则 onReady 会把 app.data.cfg 置空");
});

test("worker loadSnapshot 成功回执同 id，避免主线程 call 永久悬挂", () => {
    const src = R("src/sim/parts/worker/06-body.ts");
    const at = src.indexOf("m.type === 'loadSnapshot'");
    assert.ok(at > 0, "worker 应有 loadSnapshot 分支");
    const block = src.slice(at, at + 3400);
    assert.ok(block.includes("publishWorld(w, post, 'ready')"), "应发布 ready");
    assert.ok(/post\(\{\s*type:\s*'loadSnapshot',\s*id:\s*m\.id\s*\}\)/.test(block),
        "publishWorld 后应补发同 id 的 loadSnapshot 回执，解开主线程的 call");
});

test("快照装载补回 P 上的函数字段（serialize 会跳过函数）", () => {
    // 真实 194MB 数据包导入时曾报 P.downsample is not a function：导出的 P 丢失了函数字段，
    // EarthCache 命中分支靠新建 P 规避，快照装载必须显式补回，否则 publishWorld 抛错。
    for (const [label, f] of [
        ["源码", "src/sim/parts/worker/06-body.ts"],
        ["产物", "site/engine/core/worker.js"]
    ]) {
        const src = R(f);
        const at = src.indexOf("loadSnapshot");
        assert.ok(at > 0, label + " 应有 loadSnapshot 分支");
        const block = src.slice(at, at + 2600);
        assert.ok(/P\.downsample\s*=\s*GWor\.Planet\.downsample/.test(block),
            label + " loadSnapshot 应补回 P.downsample，否则 publishWorld 抛 P.downsample is not a function");
        assert.ok(/P\.upsample\s*=\s*GWor\.Planet\.upsample/.test(block),
            label + " loadSnapshot 应补回 P.upsample");
    }
});

test("附件写入：主线程收集 + worker 转发 + manifest 落盘", () => {
    const studio = R("src/ui/export-studio.ts");
    const at = studio.indexOf("async function exportWorldPack");
    const block = studio.slice(at, at + 1600);
    for (const key of ["people", "names", "markers", "customLabels", "evidence", "evidencePhotos"])
        assert.ok(block.includes(key), "exportWorldPack 应收集附件 " + key);
    assert.ok(block.includes("photosFor(evidence)"), "应随证据一并导出照片");

    const worker = R("src/sim/parts/worker/06-body.ts");
    const wa = worker.indexOf("m.type === 'exportWorld'");
    const wblock = worker.slice(wa, wa + 1300);
    for (const key of ["people", "names", "markers", "customLabels", "evidence", "evidencePhotos"])
        assert.ok(wblock.includes("m." + key), "worker 应把附件 " + key + " 转发给 build");

    const out = R("src/sim/world-export.ts");
    const oa = out.indexOf("sourceState: meta.sourceState");
    const oblock = out.slice(oa, oa + 900);
    for (const key of ["people", "names", "markers", "customLabels", "evidence", "evidencePhotos"])
        assert.ok(oblock.includes(key + ":"), "manifest 应写入附件 " + key);
});

test("附件还原：loadWorldSnapshot 构造完整 importedRecord 并导入照片", () => {
    const src = R("src/ui/parts/main/03-body.ts");
    const at = src.indexOf("async function loadWorldSnapshot");
    const block = src.slice(at, at + 2200);
    for (const key of ["people", "names", "markers", "customLabels", "evidence", "evidencePhotos"])
        assert.ok(block.includes(key), "loadWorldSnapshot 应处理附件 " + key);
    assert.ok(block.includes("importPhotos"), "应把照片导入证据库");
    assert.ok(/people:\s*manifest\.people|people:\s*(Array|data)/.test(block) || block.includes("manifest.people"),
        "importedRecord.people 应来自 manifest");
});

test("产物同步包含两处修复", () => {
    const main = R("site/engine/app/main.js");
    const worker = R("site/engine/core/worker.js");
    assert.ok(/pendingGeneration\s*=\s*\{\s*state:\s*st,\s*cfg:\s*genCfg,\s*opts\s*\}/.test(main) || main.includes("cfg: genCfg, opts"),
        "main.js 产物应含 cfg 接线修复");
    assert.ok(/type:\s*['"]loadSnapshot['"],\s*id:\s*m\.id/.test(worker),
        "worker.js 产物应含成功回执");
});
