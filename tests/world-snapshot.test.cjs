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

function loadSnapshot() {
    const sandbox = {
        indexedDB: fakeIndexedDB(),
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        Float32Array, Uint8Array, console, setTimeout, queueMicrotask, WeakMap, WeakSet, Map, Set, ArrayBuffer, Object, JSON, Promise, Error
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
