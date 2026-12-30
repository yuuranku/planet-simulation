"use strict";
// 回归：个人地球分享键固定，但瓦片缓存键必须随种子/重摇/编辑变化。
// 旧行为：tile-store 用 encode() 生成键，个人地球永远是固定键，
// 种子 101 的像素被种子 202 的世界直接读走（第二轮渲染调用为 0）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const root = path.join(__dirname, "..");

// 内存版 IndexedDB：只实现 tile-store 用到的 open/getAllKeys/get/put/count。
function fakeIndexedDB() {
    const data = new Map();
    const req = (result) => {
        const r = { result };
        queueMicrotask(() => { r.onsuccess && r.onsuccess(); });
        return r;
    };
    const db = {
        onversionchange: null,
        createObjectStore: () => ({ createIndex() {} }),
        close() {},
        transaction() {
            const tx = { oncomplete: null, onabort: null };
            const store = {
                getAllKeys: () => req([...data.keys()]),
                get: (key) => req(data.get(key)),
                put: (value, key) => {
                    data.set(key, value);
                    const r = req(undefined);
                    queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                    return r;
                },
                count: () => req(data.size),
                index: () => ({ openKeyCursor: () => req(null) }),
            };
            tx.objectStore = () => store;
            return tx;
        },
    };
    return {
        open() {
            const r = { result: db };
            queueMicrotask(() => { r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); });
            return r;
        },
    };
}

function loadAll() {
    const G = {
        HumanRules: { VERSION: 1 },
        Military: { validateRules: (r) => r || {} },
        BuiltinEarth: { record: { key: "FIXED-EARTH-KEY" } },
        AtlasViewport: {},
    };
    G.indexedDB = fakeIndexedDB();
    G.crypto = webcrypto;
    const sandbox = { console, window: G, URLSearchParams, TextEncoder, crypto: webcrypto, indexedDB: G.indexedDB };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    G.__U8 = vm.runInContext('Uint8ClampedArray', sandbox); // 跨 realm instanceof 需要用被测上下文的类构造像素数组
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/config.js"), "utf8"), sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/tile-store.js"), "utf8"), sandbox);
    return G;
}

const tick = () => new Promise(r => setImmediate(r));

test("tileKey: 分享键不变，种子/重摇/编辑变化时瓦片键变化，普通世界键与分享键一致", () => {
    const G = loadAll();
    const base = { ...G.Config.defaults(), earthReference: true, seed: 101 };

    // 分享链接保持固定（encode 不变）
    assert.equal(G.Config.encode(base), "FIXED-EARTH-KEY");
    assert.equal(G.Config.encode({ ...base, seed: 202 }), "FIXED-EARTH-KEY");

    // 瓦片键随种子变化
    assert.notEqual(G.Config.tileKey(base), G.Config.tileKey({ ...base, seed: 202 }));
    assert.equal(G.Config.tileKey(base), G.Config.tileKey({ ...base }));

    // 瓦片键随重摇计数变化
    assert.notEqual(
        G.Config.tileKey(base),
        G.Config.tileKey({ ...base, rolls: { h: 1 } }));

    // 瓦片键随编辑摘要变化
    assert.notEqual(
        G.Config.tileKey({ ...base, humanEdit: { pack: { hash: "p1" }, rev: 1 } }),
        G.Config.tileKey({ ...base, humanEdit: { pack: { hash: "p2" }, rev: 1 } }));

    // 普通世界：瓦片键与分享键一致（不改变既有缓存命中）
    const normal = { ...G.Config.defaults(), seed: 42 };
    assert.equal(G.Config.tileKey(normal), G.Config.encode(normal));
});

test("tile-store: 种子 101 的瓦片不会被种子 202 读到", async () => {
    const G = loadAll();
    const state101 = { ...G.Config.defaults(), earthReference: true, seed: 101 };
    const state202 = { ...state101, seed: 202 };
    const pixels101 = new G.__U8(256 * 256 * 4).fill(7);

    const store101 = await G.TileStore.forWorld(G.Config.tileKey(state101), 2176, 1088);
    assert.ok(store101, "应能打开 tile store");
    const key = `${store101.prefix}:tile-a`;
    store101.write(key, pixels101);
    await tick(); await tick();
    assert.ok(store101.has(key));
    const read101 = await store101.read(key);
    assert.equal(read101[0], 7);

    const store202 = await G.TileStore.forWorld(G.Config.tileKey(state202), 2176, 1088);
    assert.notEqual(store202.prefix, store101.prefix);
    // 同一国家图层/缩放/坐标的键由各自前缀拼成，键不同，202 读不到 101 的像素
    const key202 = `${store202.prefix}:tile-a`;
    assert.equal(store202.has(key202), false);
    assert.equal(await store202.read(key202), null);
});

test("专题首帧只命中相同世界、显示状态和分辨率，每个专题至多保留一张", async () => {
    const G = loadAll();
    const a = await G.TileStore.forWorld("earth-a", 2176, 1088);
    const b = await G.TileStore.forWorld("earth-b", 2176, 1088);
    const name = "overview:terrain", pixels = new G.__U8(768 * 384 * 4);
    pixels[0] = 17;
    a.write(name, pixels, a.prefix + "/day");
    await tick();
    assert.equal((await a.read(name, pixels.length, a.prefix + "/day"))[0], 17);
    assert.equal(await b.read(name, pixels.length, b.prefix + "/day"), null);
    assert.equal(await a.read(name, pixels.length, a.prefix + "/night"), null);
    assert.equal(await a.read(name, pixels.length / 2, a.prefix + "/day"), null);
    b.write(name, pixels, b.prefix + "/day");
    await tick();
    assert.equal(await a.read(name, pixels.length, a.prefix + "/day"), null);
    assert.equal((await b.read(name, pixels.length, b.prefix + "/day"))[0], 17);
});
