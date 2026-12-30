"use strict";
// 第二轮全盘审计回归测试：覆盖快照、ZIP 中止、原生仓库引用保护与原子顺序、
// 战事地图 timelineOf、原生下载桥、Worker 单内核绑定隔离与静态守卫。
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function makeMemoryIDB(dbs = new Map()) {
    function ensureDb(name) {
        if (!dbs.has(name)) dbs.set(name, { stores: new Map() });
        return dbs.get(name);
    }
    function ensureStore(dbRec, name) {
        if (!dbRec.stores.has(name)) dbRec.stores.set(name, new Map());
        return dbRec.stores.get(name);
    }
    return {
        databases: async () => [...dbs.keys()].map((name) => ({ name, version: 1 })),
        open(name) {
            const req = { result: null, error: null, transaction: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
            const isNew = !dbs.has(name);
            const dbRec = ensureDb(name);
            const db = {
                name,
                objectStoreNames: { contains: (s) => dbRec.stores.has(s) },
                createObjectStore(s) { ensureStore(dbRec, s); },
                transaction(names) {
                    const list = Array.isArray(names) ? names : [names];
                    const tx = { _pending: 0, oncomplete: null, onerror: null, onabort: null, error: null };
                    const done = () => { if (tx._pending === 0 && tx.oncomplete) tx.oncomplete(); };
                    tx.objectStore = (s) => {
                        if (!list.includes(s)) throw new Error("store not in tx: " + s);
                        const data = ensureStore(dbRec, s);
                        const run = (fn, reqObj) => {
                            tx._pending++;
                            queueMicrotask(() => {
                                try {
                                    reqObj.result = fn();
                                    if (reqObj.onsuccess) reqObj.onsuccess({ target: reqObj });
                                } catch (err) {
                                    reqObj.error = err;
                                    if (reqObj.onerror) reqObj.onerror({ target: reqObj });
                                } finally {
                                    tx._pending--;
                                    done();
                                }
                            });
                            return reqObj;
                        };
                        return {
                            put(val, key) { return run(() => { data.set(key, val); return key; }, { result: undefined, onsuccess: null, onerror: null }); },
                            get(key) { return run(() => data.get(key), { result: undefined, onsuccess: null, onerror: null }); },
                            getAll() { return run(() => [...data.values()], { result: [], onsuccess: null, onerror: null }); },
                            getAllKeys() { return run(() => [...data.keys()], { result: [], onsuccess: null, onerror: null }); },
                            delete(key) { return run(() => { data.delete(key); return undefined; }, { result: undefined, onsuccess: null, onerror: null }); },
                        };
                    };
                    return tx;
                },
                close() {},
            };
            req.result = db;
            queueMicrotask(() => {
                if (isNew && req.onupgradeneeded) {
                    req.transaction = { abort() { dbs.delete(name); } };
                    req.onupgradeneeded({ target: req });
                }
                if (dbs.has(name) && req.onsuccess) req.onsuccess({ target: req });
                else if (!dbs.has(name) && req.onerror) req.onerror({ target: req });
            });
            return req;
        },
        deleteDatabase(name) {
            const req = { onsuccess: null, onerror: null };
            queueMicrotask(() => { dbs.delete(name); if (req.onsuccess) req.onsuccess(); });
            return req;
        },
    };
}

test("world-snapshot: Invalid Date 往返保持 NaN 而非变成 1970-01-01", async () => {
    const code = fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8");
    const dbStores = new Map();
    const fakeIdb = {
        open() {
            const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, error: null };
            const db = {
                objectStoreNames: { contains: (n) => dbStores.has(n) },
                createObjectStore: (n) => { dbStores.set(n, new Map()); },
                transaction: (n) => {
                    if (!dbStores.has(n)) dbStores.set(n, new Map());
                    const map = dbStores.get(n);
                    const tx = { _p: 0, oncomplete: null, onerror: null, onabort: null, error: null };
                    tx.objectStore = () => ({
                        put(v, k) { tx._p++; setTimeout(() => { map.set(k, v); if (--tx._p === 0 && tx.oncomplete) tx.oncomplete(); }, 0); },
                        get(k) {
                            const r = { result: undefined, onsuccess: null, onerror: null };
                            tx._p++;
                            setTimeout(() => { r.result = map.get(k); r.onsuccess?.(); if (--tx._p === 0 && tx.oncomplete) tx.oncomplete(); }, 0);
                            return r;
                        },
                        delete(k) { tx._p++; setTimeout(() => { map.delete(k); if (--tx._p === 0 && tx.oncomplete) tx.oncomplete(); }, 0); },
                    });
                    return tx;
                },
                close() {},
            };
            req.result = db;
            setTimeout(() => { req.onupgradeneeded?.(); req.onsuccess?.(); }, 0);
            return req;
        },
    };
    const sandbox = {
        indexedDB: fakeIdb,
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        AbortController: globalThis.AbortController,
        crypto: globalThis.crypto,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
        Float32Array, Uint8Array, ArrayBuffer, Object, JSON, Promise, Error, Date, RegExp, Map, Set, WeakMap, WeakSet,
        console, setTimeout, clearTimeout, queueMicrotask,
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { filename: "world-snapshot.js" });

    const snap = sandbox.WorldSnapshot;
    await snap.save("sig-invalid-date", { K: { valid: new Date(123456789), invalid: new Date(NaN) } });
    const loaded = await snap.read("sig-invalid-date");
    assert.ok(loaded && loaded.K);
    assert.equal(Object.prototype.toString.call(loaded.K.valid), "[object Date]");
    assert.equal(loaded.K.valid.getTime(), 123456789);
    assert.equal(Object.prototype.toString.call(loaded.K.invalid), "[object Date]");
    assert.equal(Number.isNaN(loaded.K.invalid.getTime()), true, "Invalid Date 不得被还原为 1970-01-01");
});

test("world-package: 非法路径在解压时抛 AbortUnzipError 并立即终止后续条目", () => {
    const code = fs.readFileSync(path.join(root, "src/world-package.ts"), "utf8");
    assert.match(code, /class AbortUnzipError extends Error/);
    assert.match(code, /file\.terminate\?\.\(\);[\s\S]*?fail\("世界文件大小或资源路径无效",\s*true\)/);
    assert.match(code, /if \(!\(err instanceof AbortUnzipError\)\)/);
});

test("world-repository: executeDeletion 复核原生共享 assetHashes 且先删 blob 失败不删索引", async () => {
    const repoSrc = fs.readFileSync(path.join(root, "site/engine/app/world-repository.js"), "utf8");
    const sharedHash = "a".repeat(64);
    const ownHash = "b".repeat(64);
    const snapKey = "w1\x001.4.11\x00hv1|sig";
    const deletedUrls = [];
    const kv = new Map([
        ["entities/w1", JSON.stringify({ id: "w1", currentVersionId: "v1" })],
        ["entities/w2", JSON.stringify({ id: "w2", currentVersionId: "v2" })],
        ["versions/legacy:w2", JSON.stringify({ id: "v2", worldId: "w2", assets: [sharedHash] })],
        ["drafts/d1", JSON.stringify({ id: "d1", hash: ownHash })],
        ["snapshots/" + snapKey, JSON.stringify({ version: 1, signature: snapKey, bodyHash: ownHash })],
    ]);
    const blobs = new Set([sharedHash, ownHash]);
    const dbs = new Map();
    const ctx = {
        console, Blob, Uint8Array, ArrayBuffer, TextEncoder, Map, Set, URL, AbortController, setTimeout, clearTimeout,
        crypto: globalThis.crypto,
        indexedDB: makeMemoryIDB(dbs),
        localStorage: { getItem: () => null },
        fetch: async (url, init = {}) => {
            const u = new URL(url, "http://127.0.0.1");
            const method = init.method || "GET";
            if (u.pathname === "/__planet_data__/ping") return new Response("ok", { status: 200 });
            if (u.pathname === "/__planet_data__/blob" && method === "GET") {
                return new Response(JSON.stringify([...blobs]), { status: 200 });
            }
            if (u.pathname.startsWith("/__planet_data__/blob/") && method === "DELETE") {
                const h = u.pathname.slice("/__planet_data__/blob/".length);
                deletedUrls.push(u.pathname);
                if (h === ownHash) return new Response("fail", { status: 500 }); // 模拟删除失败
                blobs.delete(h);
                return new Response("", { status: 200 });
            }
            if (u.pathname.startsWith("/__planet_data__/kv/") && method === "GET") {
                const rest = u.pathname.slice("/__planet_data__/kv/".length);
                const slash = rest.indexOf("/");
                if (slash < 0) {
                    const store = rest;
                    const prefix = store + "/";
                    if (u.searchParams.get("values") === "1") {
                        const items = [];
                        for (const [k, v] of kv) {
                            if (k.startsWith(prefix)) {
                                items.push({ key: k.slice(prefix.length), value: v, sha256: "" });
                            }
                        }
                        return new Response(JSON.stringify(items), { status: 200 });
                    }
                    const keys = [...kv.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
                    return new Response(JSON.stringify(keys), { status: 200 });
                }
                const store = rest.slice(0, slash);
                const key = decodeURIComponent(rest.slice(slash + 1));
                const full = store + "/" + key;
                return kv.has(full) ? new Response(kv.get(full), { status: 200 }) : new Response("", { status: 404 });
            }
            if (u.pathname.startsWith("/__planet_data__/kv/") && method === "DELETE") {
                const rest = u.pathname.slice("/__planet_data__/kv/".length);
                const slash = rest.indexOf("/");
                const store = rest.slice(0, slash);
                const key = decodeURIComponent(rest.slice(slash + 1));
                deletedUrls.push(`/__planet_data__/kv/${store}/${key}`);
                kv.delete(store + "/" + key);
                return new Response("", { status: 200 });
            }
            return new Response("", { status: 404 });
        },
        btoa: globalThis.btoa,
        atob: globalThis.atob,
    };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInNewContext(repoSrc, ctx, { filename: "world-repository.js" });
    await ctx.WorldRepository.executeDeletion({
        worldId: "w1",
        assetHashes: [sharedHash, ownHash],
        photoIds: [],
        draftIds: ["d1"],
        cityKeys: [],
        legacyIdentities: ["w1\x001.4.11\x00hv1"],
        snapshotKeys: [snapKey],
    });
    assert.equal(deletedUrls.includes("/__planet_data__/blob/" + sharedHash), false, "不得删除仍被其他版本引用的共享块");
    assert.equal(deletedUrls.includes("/__planet_data__/kv/drafts/d1"), false, "blob 删除失败时不得提前删 drafts 索引");
    assert.equal(deletedUrls.includes("/__planet_data__/kv/snapshots/" + snapKey), false, "blob 删除失败时不得提前删 snapshots 索引");
    assert.equal(kv.has("drafts/d1"), true);
    assert.equal(kv.has("snapshots/" + snapKey), true);
});

test("world-repository: collectOrphans 保护原生 versions 仓 assets", async () => {
    const repoSrc = fs.readFileSync(path.join(root, "site/engine/app/world-repository.js"), "utf8");
    const verAsset = "c".repeat(64);
    const orphan = "d".repeat(64);
    const kv = new Map([
        ["versions/legacy:w-other", JSON.stringify({ id: "v2", worldId: "w-other", assets: [verAsset] })],
    ]);
    const ctx = {
        console, Blob, Uint8Array, ArrayBuffer, TextEncoder, Map, Set, URL, AbortController, setTimeout, clearTimeout,
        localStorage: { getItem: () => null },
        fetch: async (url) => {
            const u = new URL(url, "http://127.0.0.1");
            if (u.pathname === "/__planet_data__/ping") return new Response("ok", { status: 200 });
            if (u.pathname === "/__planet_data__/blob") return new Response(JSON.stringify([verAsset, orphan]), { status: 200 });
            if (u.pathname === "/__planet_data__/kv/world-store") return Response.json([]);
            if (u.pathname === "/__planet_data__/kv/photos") return new Response("[]", { status: 200 });
            if (u.pathname === "/__planet_data__/kv/drafts") return new Response("[]", { status: 200 });
            if (u.pathname === "/__planet_data__/kv/snapshots") return new Response("[]", { status: 200 });
            if (u.pathname === "/__planet_data__/kv/versions") {
                const items = [{ key: "legacy:w-other", value: kv.get("versions/legacy:w-other"), sha256: "" }];
                return new Response(JSON.stringify(items), { status: 200 });
            }
            return new Response("", { status: 404 });
        },
    };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInNewContext(repoSrc, ctx, { filename: "world-repository.js" });
    const orphans = await ctx.WorldRepository.scanOrphans([], {});
    assert.deepEqual([...orphans.contents], [orphan]);
    const previous = ctx.fetch;
    ctx.fetch = (url, init) => url.endsWith("snapshots?values=1")
        ? Response.json([], { headers: { "X-Planet-Incomplete": "1" } })
        : previous(url, init);
    await assert.rejects(ctx.WorldRepository.purgeOrphans([], {}), /原生资源索引/);
});

test("world-repository: ensureNativePrimary 在原生原图块写入失败时中止切换", async () => {
    const repoSrc = fs.readFileSync(path.join(root, "site/engine/app/world-repository.js"), "utf8");
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    const dbs = new Map([
        ["planet-world-assets-1.4.3", { stores: new Map([["assets", new Map([[hash, new Blob([bytes])]])]]) }],
    ]);
    const ctx = {
        console, Blob, Uint8Array, ArrayBuffer, TextEncoder, Map, Set, URL, AbortController, setTimeout, clearTimeout,
        crypto: globalThis.crypto,
        indexedDB: makeMemoryIDB(dbs),
        localStorage: { getItem: () => null },
        fetch: async (url, init = {}) => {
            const u = new URL(url, "http://127.0.0.1");
            const method = init.method || "GET";
            if (u.pathname === "/__planet_data__/ping") return new Response("ok", { status: 200 });
            if (u.pathname === "/__planet_data__/blob" && method === "GET") return new Response("[]", { status: 200 });
            if (u.pathname === "/__planet_data__/blob/" + hash && method === "PUT") return new Response("disk full", { status: 500 });
            if (u.pathname.startsWith("/__planet_data__/kv/") && method === "GET") {
                const rest = u.pathname.slice("/__planet_data__/kv/".length);
                if (!rest.includes("/")) return new Response("[]", { status: 200 });
                return new Response("", { status: 404 });
            }
            return new Response("", { status: 404 });
        },
        btoa: globalThis.btoa,
        atob: globalThis.atob,
    };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInNewContext(repoSrc, ctx, { filename: "world-repository.js" });
    const res = await ctx.WorldRepository.ensureNativePrimary();
    assert.equal(res.active, false, "原生原图块写入失败时必须中止真源切换");
    assert.match(res.error || "", /写入原生原图块失败/);
});

test("native-download: 空 download 属性仍拦截保存且缺 bridge 不抛异常", async () => {
    const code = fs.readFileSync(path.join(root, "android/assets/native-download.js"), "utf8");
    const saved = [];
    const alerts = [];
    function Anchor() {}
    Anchor.prototype.click = function () { saved.push("orig"); };
    const win = {
        HTMLAnchorElement: Anchor,
        alert: (m) => alerts.push(m),
        fetch: async () => new Response("ok", { status: 200 }),
        setTimeout, clearTimeout,
        top: null,
    };
    win.top = win;
    win.window = win;
    vm.runInNewContext(code, win, { filename: "native-download.js" });
    const a = new Anchor();
    a.download = "";
    a.href = "blob:http://127.0.0.1/test";
    a.hasAttribute = (k) => k === "download";
    a.click();
    assert.equal(saved.length, 0, "空 download 属性必须拦截默认 click");
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(alerts.length, 1, "缺 AndroidDownload 时应安全提示");
    assert.match(alerts[0], /不支持原生保存接口/);
});

test("worker/99-tail & 03-body & 06-body: 单内核隔离、coastVersion 不被 finally 回滚、外部魔法地形排除快照", () => {
    const tail = fs.readFileSync(path.join(root, "src/sim/parts/worker/99-tail.part.js"), "utf8");
    assert.match(tail, /const tryBind = \(mod, fn, fb\) => \{/);
    assert.match(tail, /tryBind\(GWor\.Hydro,\s*'bindPriorityFlood',\s*'bindPriorityFloodFallback'\)/);
    assert.match(tail, /tryBind\(GWor\.AtlasCoastField,\s*'bind',\s*'bindFallback'\)/);

    const w03 = fs.readFileSync(path.join(root, "src/sim/parts/worker/03-body.ts"), "utf8");
    assert.doesNotMatch(w03, /finally\s*\{\s*coastVersion\s*=\s*prevCoastV/);

    const w06 = fs.readFileSync(path.join(root, "src/sim/parts/worker/06-body.ts"), "utf8");
    assert.match(w06, /m\.cfg\?\.magic\?\.enabled\s*&&\s*m\.cfg\.magic\.terrain/);
    assert.match(w06, /!\(magicTerrain\s*&&\s*m\.terrainRaster\)/);

    const mm = fs.readFileSync(path.join(root, "src/ui/military-map.ts"), "utf8");
    assert.match(mm, /U\.timelineOf\s*\?\s*U\.timelineOf\(cp\)/);

    const tl01 = fs.readFileSync(path.join(root, "src/ui/parts/timeline/01-body.ts"), "utf8");
    assert.match(tl01, /evHi\s*=\s*null;/);
    assert.doesNotMatch(tl01, /evHi\s*=\s*-1;/);
});
