"use strict";
// 回归：通用世界快照存取往返——大数组分块、循环引用同一性、历史日志懒加载、签名未命中回退 null。
// 用内存版最小 IndexedDB 桩载入构建产物 world-snapshot.js；CompressionStream 缺失时模块走未压缩路径同样成立。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8");

function fakeIndexedDB() {
    const stores = new Map(); // name -> Map
    function makeStore(name) {
        if (!stores.has(name)) stores.set(name, new Map());
        const data = stores.get(name);
        return {
            _pending: 0, _tx: null,
            put(value, key) { this._run(() => { data.set(key, value); return undefined; }); },
            get(key) {
                const req = { result: undefined, onsuccess: null, onerror: null };
                this._run(() => { req.result = data.get(key); if (req.onsuccess) req.onsuccess(); });
                return req;
            },
            delete(key) { this._run(() => { data.delete(key); }); },
            _run(fn) {
                const tx = this._tx;
                tx._pending++;
                setTimeout(() => {
                    fn();
                    tx._pending--;
                    if (tx._pending === 0 && tx.oncomplete) tx.oncomplete();
                }, 0);
            }
        };
    }
    function makeDb() {
        return {
            objectStoreNames: { contains: (n) => stores.has(n) },
            createObjectStore: (n) => { makeStore(n); },
            transaction: (name) => {
                const tx = { _pending: 0, oncomplete: null, onerror: null, onabort: null, error: null };
                const store = makeStore(name);
                store._tx = tx;
                tx.objectStore = () => store;
                return tx;
            },
            close() {}
        };
    }
    return {
        open() {
            const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, error: null };
            const db = makeDb();
            req.result = db;
            setTimeout(() => {
                if (req.onupgradeneeded) req.onupgradeneeded();
                if (req.onsuccess) req.onsuccess();
            }, 0);
            return req;
        }
    };
}

function loadSnapshot(extra = {}) {
    const sandbox = {
        indexedDB: fakeIndexedDB(),
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        AbortController: globalThis.AbortController,
        crypto: globalThis.crypto,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
        Float32Array, Uint8Array, console, setTimeout, clearTimeout, queueMicrotask, WeakMap, WeakSet, Map, Set, ArrayBuffer, Object, JSON, Promise, Error,
        ...extra
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: "world-snapshot.js" });
    return sandbox.WorldSnapshot;
}

const plain = (v) => JSON.parse(JSON.stringify(v));

function sampleWorld() {
    const shared = { name: "shared", big: new Float32Array(20000) };
    shared.big[123] = 4.5;
    return {
        K: shared,
        Hy: shared, // 同一引用：还原后必须还是同一对象
        Cl: { temp: [1, 2, 3] },
        Cv: { hist: { W: 4 } },
        Hc: { Pol: { military: { campaigns: [{ id: "c1" }], effects: [{ id: "e1" }], armies: [{ id: "a1" }] } } },
        generationMs: 42
    };
}

test("快照往返：大数组还原、引用同一性保持、历史日志经 history() 懒加载", async () => {
    const snap = loadSnapshot();
    const world = sampleWorld();
    await snap.save("sig-1", world);
    const back = await snap.read("sig-1");
    assert.ok(back, "应命中快照");
    assert.equal(back.K, back.Hy, "同一引用还原后必须仍是同一对象");
    assert.ok(back.K.big instanceof Float32Array);
    assert.equal(back.K.big.length, 20000);
    assert.equal(back.K.big[123], 4.5);
    assert.equal(back.generationMs, 42);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [], "日志先存空数组占位");
    await snap.history(back.Hc.Pol.military);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.effects), [{ id: "e1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.armies), [{ id: "a1" }]);
});

test("签名未命中返回 null；remove 后再读为 null", async () => {
    const snap = loadSnapshot();
    await snap.save("sig-a", sampleWorld());
    assert.equal(await snap.read("sig-b"), null);
    await snap.remove("sig-a");
    assert.equal(await snap.read("sig-a"), null);
});

test("原生接口可用时快照分块落原生 blob、清单落原生 kv，重启后空浏览器库仍可完整还原", async () => {
    const blobs = new Map();
    const kvs = new Map();
    const nativeFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") {
            return new Response("ok", { status: 200 });
        }
        if (url.startsWith("/__planet_data__/blob/")) {
            const hash = url.slice("/__planet_data__/blob/".length);
            if (method === "PUT") {
                const buf = Buffer.from(await init.body.arrayBuffer());
                blobs.set(hash, buf);
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = blobs.get(hash);
                return hit ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
            if (method === "DELETE") {
                blobs.delete(hash);
                return new Response(null, { status: 200 });
            }
        }
        if (url.startsWith("/__planet_data__/kv/snapshots/")) {
            const key = decodeURIComponent(url.slice("/__planet_data__/kv/snapshots/".length));
            if (method === "PUT") {
                kvs.set(key, String(init.body));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = kvs.get(key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
            if (method === "DELETE") {
                kvs.delete(key);
                return new Response(null, { status: 200 });
            }
        }
        return new Response(null, { status: 404 });
    };

    // 第一个实例：写入快照（只落原生）
    const snap1 = loadSnapshot({ fetch: nativeFetch });
    const world = sampleWorld();
    world.K.selfRef = world.K; // 循环引用验证
    await snap1.save("sig-native-1", world);
    assert.ok(blobs.size >= 4, "正文、大数组与历史分块应落原生 blob");
    assert.equal(kvs.has("sig-native-1"), true, "快照清单应落原生 kv");

    // 第二个实例：全新的空 IndexedDB（模拟换端口重启），应直接从原生完整还原
    const snap2 = loadSnapshot({ fetch: nativeFetch });
    const back = await snap2.read("sig-native-1");
    assert.ok(back, "新实例应从原生命中快照");
    assert.equal(back.K, back.Hy, "原生还原后共享对象引用仍应一致");
    assert.equal(back.K.selfRef, back.K, "原生还原后循环引用应保持");
    assert.ok(back.K.big instanceof Float32Array);
    assert.equal(back.K.big[123], 4.5);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), []);
    await snap2.history(back.Hc.Pol.military);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.effects), [{ id: "e1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.armies), [{ id: "a1" }]);

    await snap2.remove("sig-native-1");
    assert.equal(kvs.has("sig-native-1"), false);
    assert.equal(await snap2.read("sig-native-1"), null);
});

test("快照往返完整保留 Date、RegExp、BigInt 与 DataView（原生模式）", async () => {
    const blobs = new Map();
    const kvs = new Map();
    const nativeFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url.startsWith("/__planet_data__/blob/")) {
            const hash = url.slice("/__planet_data__/blob/".length);
            if (method === "PUT") {
                blobs.set(hash, Buffer.from(await init.body.arrayBuffer()));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = blobs.get(hash);
                return hit ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        if (url.startsWith("/__planet_data__/kv/snapshots/")) {
            const key = decodeURIComponent(url.slice("/__planet_data__/kv/snapshots/".length));
            if (method === "PUT") { kvs.set(key, String(init.body)); return new Response(null, { status: 201 }); }
            if (method === "GET") {
                const hit = kvs.get(key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        return new Response(null, { status: 404 });
    };
    const snap = loadSnapshot({ fetch: nativeFetch });
    const dvBuf = new ArrayBuffer(8);
    new DataView(dvBuf).setUint32(0, 0x12345678, false);
    const createdAt = new Date("2026-12-19T00:00:00.000Z");
    await snap.save("sig-special-types", {
        K: { createdAt, pattern: /^abc\d+$/i, count: 9007199254740993n, view: new DataView(dvBuf) },
        generationMs: 1
    });
    const back = await snap.read("sig-special-types");
    assert.equal(Object.prototype.toString.call(back.K.createdAt), "[object Date]");
    assert.equal(back.K.createdAt.toISOString(), "2026-12-19T00:00:00.000Z");
    assert.equal(Object.prototype.toString.call(back.K.pattern), "[object RegExp]");
    assert.equal(back.K.pattern.source, "^abc\\d+$");
    assert.equal(back.K.pattern.flags, "i");
    assert.equal(back.K.count, 9007199254740993n);
    assert.equal(Object.prototype.toString.call(back.K.view), "[object DataView]");
    assert.equal(back.K.view.getUint32(0, false), 0x12345678);
});
