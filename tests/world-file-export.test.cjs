"use strict";
// P0-01 / 句柄关联语义回归：用真实 esbuild 转译后的独立模块 + 内存 IndexedDB 替身测试协调器。
// 这是 Node 单元测试（不替代真实 WebView2/OPFS 的 DesktopChecks）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const srcPath = path.join(root, "src/ui/world-file-export.ts");
const cache = { key: "", api: null };
async function loadApi() {
    const source = fs.readFileSync(srcPath, "utf8");
    if (cache.api && cache.key === source) return cache.api;
    const out = esbuild.buildSync({ entryPoints: [srcPath], write: false, format: "iife", platform: "neutral" });
    const code = out.outputFiles[0].text;
    const window = {};
    // 以真实浏览器脚本形态执行（IIFE 只写 window.WorldFileExport）。
    const run = new Function("window", code + "\nreturn window.WorldFileExport;");
    const api = run(window);
    assert.equal(typeof api.createWorldExporter, "function");
    cache.key = source;
    cache.api = api;
    return api;
}

const REC = Object.freeze({ key: "seed-a", engineVersion: "1.7.0.5", rulesVersion: "r1", name: "测试世界", state: {}, people: [], markers: [] });

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function makeDeps(overrides = {}) {
    const log = [];
    const deps = {
        appVersion: "1.7.0.5",
        lastSaveSucceeded: () => true,
        isDesktop: false,
        canPick: () => true,
        pickSaveHandle: async () => undefined,
        encode: async (rec, extra) => ({ blob: new Blob(["zip:" + rec.key]), markers: rec.markers || [], names: rec.names || {}, extra }),
        isBuiltinEarth: () => false,
        links: {
            get: async () => null,
            set: async () => {},
            del: async () => {},
            transfer: async () => {},
        },
        download: (blob, name) => log.push(["download", name, blob.size]),
        toast: (message, ms) => log.push(["toast", message, ms]),
        refreshLinks: () => log.push(["refresh"]),
        isNativeAndroidDownload: () => false,
        ...overrides,
    };
    return { deps, log };
}

test("P0-01 菜单传 Promise：等到真实记录并确认本机存档后才编码/写文件", async () => {
    const api = await loadApi();
    const gate = deferred();
    const { deps, log } = makeDeps({ pickSaveHandle: async () => ({ name: "menu.planet.zip", createWritable: async () => ({ write: async () => {}, close: async () => {} }) }) });
    const exporter = api.createWorldExporter(deps);
    const pending = exporter.exportWorld(gate.promise, undefined);
    assert.equal(exporter.isSaving(), true, "入口立即置忙（异步开始前）");
    gate.resolve(REC);
    assert.equal(await pending, true);
    assert.equal(exporter.isSaving(), false);
    assert.equal(log.filter((x) => x[0] === "toast").length, 1);
    assert.match(log.find((x) => x[0] === "toast")[1], /已保存到/);
});

test("P0-01 修复前形态：saveWorld() 返回 Promise 且未等待时，导出器不会把 Promise 当记录", async () => {
    const api = await loadApi();
    let encoded = false, toast = "";
    const { deps } = makeDeps({ encode: async () => { encoded = true; return { blob: new Blob([]), markers: [], names: {} }; }, toast: (m) => { toast = m; }, pickSaveHandle: async () => ({ name: "menu.planet.zip", createWritable: async () => ({ write: async () => {}, close: async () => {} }) }) });
    const exporter = api.createWorldExporter(deps);
    const result = await exporter.exportWorld(REC, undefined);
    assert.equal(result, true);
    assert.equal(encoded, true);
    assert.equal(toast.includes("已保存到"), true);
    // 旧的 `await worldFile(saveWorld())` 会读取 Promise 的 undefined 字段；本协调器必须等待后判定成功。
});

test("P0-01 Promise resolve null/undefined/invalid：不得编码、写文件或宣称成功", async () => {
    const api = await loadApi();
    for (const value of [null, undefined, {}, "record", 42]) {
        let encoded = 0, written = 0;
        const { deps, log } = makeDeps({
            encode: async () => { encoded++; return { blob: new Blob(["x"]), markers: [], names: {} }; },
            pickSaveHandle: async () => ({ name: "x", createWritable: async () => { written++; return { write: async () => {}, close: async () => {} }; } }),
        });
        const exporter = api.createWorldExporter(deps);
        assert.equal(await exporter.exportWorld(Promise.resolve(value)), false, String(value));
        assert.equal(encoded, 0);
        assert.equal(written, 0);
        assert.equal(exporter.isSaving(), false);
        assert.match(log.find((x) => x[0] === "toast")[1], value === null || value === undefined ? /没有可导出|不存在|请先/ : /不完整/);
    }
});

test("P0-01 存档 Promise reject 或 _lastSaveSucceeded=false：停止并解除忙，不写文件", async () => {
    const api = await loadApi();
    let encoded = 0, picked = 0;
    const err = new Error("QuotaExceededError");
    err.name = "QuotaExceededError";
    const { deps, log } = makeDeps({ encode: async () => { encoded++; return { blob: new Blob(["x"]), markers: [], names: {} }; }, pickSaveHandle: async () => { picked++; return undefined; } });
    let exporter = api.createWorldExporter(deps);
    assert.equal(await exporter.exportWorld(Promise.reject(err)), false);
    assert.equal(exporter.isSaving(), false);
    assert.match(log.at(-1)[1], /准备失败.*QuotaExceededError/);
    const failed = makeDeps({ lastSaveSucceeded: () => false, encode: async () => { encoded++; return { blob: new Blob(["x"]), markers: [], names: {} }; } });
    exporter = api.createWorldExporter(failed.deps);
    assert.equal(await exporter.exportWorld(Promise.resolve(REC)), false);
    assert.equal(exporter.isSaving(), false);
    assert.equal(encoded, 0, "存档失败后不得编码或导出");
    assert.equal(picked, 0);
    assert.match(failed.log.find((x) => x[0] === "toast")[1], /未能保存，已停止导出/);
});

test("P0-01 写成功但 IndexedDB set 失败：内容已写入为成功，但不得承诺之后直接更新", async () => {
    const api = await loadApi();
    let writes = 0, closed = 0;
    const handle = { name: "remember-me.planet.zip", createWritable: async () => ({ write: async () => { writes++; }, close: async () => { closed++; } }) };
    const { deps, log } = makeDeps({ pickSaveHandle: async () => handle, links: { get: async () => null, set: async () => { throw new Error("QuotaExceededError"); }, del: async () => {}, transfer: async () => {} } });
    const exporter = api.createWorldExporter(deps);
    assert.equal(await exporter.exportWorld(REC), true);
    assert.equal(writes, 1);
    assert.equal(closed, 1);
    const toast = log.filter((x) => x[0] === "toast").map((x) => x[1]).join(" | ");
    assert.match(toast, /本次已保存/);
    assert.match(toast, /未能记住这个保存位置/);
    assert.ok(!toast.includes("会直接更新"), "关联失败后不能谎称下次自动更新");
    assert.equal(exporter.isSaving(), false);
});

test("P0-01 links.get 失败不能当成未关联并静默弹选择器，也不能自动写回", async () => {
    const api = await loadApi();
    let picked = 0, wrote = 0;
    const { deps, log } = makeDeps({ isDesktop: true, links: { get: async () => { throw new Error("IDBDatabase 读取失败"); }, set: async () => {}, del: async () => {}, transfer: async () => {} }, pickSaveHandle: async () => { picked++; return undefined; } });
    const exporter = api.createWorldExporter(deps);
    assert.equal(await exporter.exportWorld(REC), false);
    assert.equal(picked, 1, "连续同次导出：读关联失败后仍可按用户操作重新选择位置");
    assert.match(log.filter((x) => x[0] === "toast").map((x) => x[1]).join(" | "), /读取世界文件关联失败.*不会自动写回旧文件/);
    assert.match(log.filter((x) => x[0] === "toast").map((x) => x[1]).join(" | "), /请在系统保存对话框中确认/);
    assert.equal(log.filter((x) => x[0] === "download").length, 1, "重新选择/回退生成新文件，不写回未知旧文件");
    assert.equal(wrote, 0);
});

test("P0-01 write/close 失败会 abort 回收；abort 自身失败不覆盖主错误；AbortError 取消不弹错误", async () => {
    const api = await loadApi();
    for (const [stage, name] of [["write", "QuotaExceededError"], ["close", "NoModificationAllowedError"]]) {
        let aborted = 0;
        const diskError = new DOMException(`${name}: disk full ${stage}`, name);
        const stream = {
            write: async () => { if (stage === "write") throw diskError; },
            close: async () => { if (stage === "close") throw diskError; },
            abort: async () => { aborted++; throw new Error("abort also failed"); },
        };
        const { deps, log } = makeDeps({ pickSaveHandle: async () => ({ name: "fail.planet.zip", createWritable: async () => stream }) });
        const exporter = api.createWorldExporter(deps);
        assert.equal(await exporter.exportWorld(REC), false);
        assert.equal(aborted, 1);
        const toast = log.filter((x) => x[0] === "toast").map((x) => x[1]).join(" | ");
        assert.ok(toast.includes("写入失败") && toast.includes(name + ": disk full " + stage), name + " main error preserved: " + toast);
        assert.ok(!toast.includes("abort also failed"));
        assert.equal(exporter.isSaving(), false);
    }
    let asked = 0;
    const cancel = makeDeps({ pickSaveHandle: async () => { asked++; throw new DOMException("cancel", "AbortError"); } });
    const exporter = api.createWorldExporter(cancel.deps);
    assert.equal(await exporter.exportWorld(REC), false);
    assert.equal(asked, 1);
    assert.equal(cancel.log.filter((x) => x[0] === "toast").length, 0, "用户取消不弹错误 toast");
});

test("P0-01 权限被拒绝/失效归入写入失败，不创建写入流；granted 路径正常写", async () => {
    const api = await loadApi();
    for (const decision of ["denied", "prompt-denied"]) {
        let rw = 0;
        const handle = {
            name: "perm.planet.zip",
            queryPermission: async () => decision === "denied" ? "denied" : "prompt",
            requestPermission: async () => "denied",
            createWritable: async () => { rw++; return { write: async () => {}, close: async () => {} }; },
        };
        await assert.rejects(api.writeWorldFileHandle(handle, new Blob(["x"])), (e) => e instanceof Error && /权限|NotAllowedError/.test(e.message));
        assert.equal(rw, 0);
    }
    let rw = 0, req = 0;
    const granted = { name: "ok.zip", queryPermission: async () => "prompt", requestPermission: async () => { req++; return "granted"; }, createWritable: async () => { rw++; return { write: async () => {}, close: async () => {} }; } };
    await api.writeWorldFileHandle(granted, new Blob(["x"]));
    assert.equal(req, 1);
    assert.equal(rw, 1);
});

test("P0-01 links 封装：get/set/del/transfer 不再吞 IndexedDB 读/写/事务错误；旧键兼容与版本键规则保持", async () => {
    const api = await loadApi();
    const VER = "1.7.0.5", RULES = "r1";
    function fakeDb(behavior) {
        return {
            transaction(mode) {
                const t = { error: null, oncomplete: null, onerror: null, onabort: null, objectStore() { return { get(k) { const q = { result: undefined }; queueMicrotask(() => { const r = behavior.get(k); if (r === "fail") { t.error = new Error("read fail"); t.onerror(); return; } q.result = r; t.oncomplete(); }); return q; }, put(v, k) { queueMicrotask(() => { const r = behavior.put(k, v); if (r === "fail") { t.error = new Error("put fail"); t.onerror(); return; } if (r === "abort") { t.error = new Error("aborted"); t.onabort(); return; } t.oncomplete(); }); return {}; }, delete(k) { queueMicrotask(() => { const r = behavior.del(k); if (r === "fail") { t.error = new Error("delete fail"); t.onerror(); return; } t.oncomplete(); }); return {}; } }; } };
                return t;
            },
        };
    }
    const stored = new Map([["seed-a", { name: "legacy" }]]);
    let failNext = false;
    const db = fakeDb({ get: (k) => { if (failNext) return "fail"; return stored.get(k); }, put: (k, v) => { if (failNext) return "fail"; stored.set(k, v); return "ok"; }, del: (k) => { if (failNext) return "fail"; stored.delete(k); return "ok"; } });
    const links = api.createWorldFileLinks(async () => db, async (a, b) => { if (failNext) throw new Error("move fail"); const v = stored.get(a); stored.delete(a); stored.set(b, v); }, VER, RULES);
    assert.equal((await links.get("seed-a")).name, "legacy");
    assert.equal(await links.get("missing"), null, "真正的未关联才是 null");
    failNext = true;
    await assert.rejects(links.get("seed-a"), /关联数据库操作失败.*read fail/);
    await assert.rejects(links.set("seed-a", { name: "x" }), /关联数据库操作失败.*put fail/);
    // Map 内容因 set 失败未改变。
    stored.set("keep", { name: "keep" });
    await assert.rejects(links.del("seed-a"));
    assert.equal(stored.has("seed-a"), true, "删除失败时不得假装已经删掉");
    failNext = false;
    await links.set({ key: "seed-a", engineVersion: VER, rulesVersion: RULES }, { name: "new" });
    assert.equal((await links.get("seed-a")).name, "new", "版本键可读取");
    await links.transfer("seed-a", "seed-b");
    assert.equal(stored.has("seed-a\0" + VER + "\0" + RULES), false);
    assert.equal(stored.has("seed-a"), true, "旧格式键只在没有版本键可迁移时使用/保留");
    assert.equal((await links.get("seed-b")).name, "new");
    let failMove = false;
    const links2 = api.createWorldFileLinks(async () => db, async (a, b) => { if (failMove) throw new Error("move fail"); const v = stored.get(a); stored.delete(a); stored.set(b, v); }, VER, RULES);
    failMove = true;
    await assert.rejects(links2.transfer("seed-b", "seed-c"), /move fail/);
    assert.equal(stored.get("seed-b\0" + VER + "\0" + RULES).name, "new", "moving failure is not swallowed");
    assert.equal(stored.has("seed-a"), true);
    assert.equal(stored.get("seed-c")?.name, undefined);
});

test("P0-01 回退下载：普通浏览器/桌面文案分开，桌面返回 false 交宿主通知栏", async () => {
    const api = await loadApi();
    for (const isDesktop of [false, true]) {
        const { deps, log } = makeDeps({ canPick: () => false, isDesktop });
        const exporter = api.createWorldExporter(deps);
        const ok = await exporter.exportWorld(REC);
        assert.equal(ok, !isDesktop);
        assert.equal(log.filter((x) => x[0] === "download").length, 1);
        assert.match(log.find((x) => x[0] === "toast")[1], isDesktop ? /请在系统保存对话框中确认/ : /下载到默认的下载文件夹/);
    }
});
