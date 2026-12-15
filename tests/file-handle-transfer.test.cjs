"use strict";
// 回归：A(无人无关联转移后删键) → B → 回到上一版恢复 A，两个世界不得共用同一个 ZIP。
// 旧行为只 put 新键不删旧键时，恢复的 A 还能读到原关联，与 B 的普通保存互相覆盖。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

// 内存 IndexedDB：按库名+store 分开存，支持 world-store 用到的全部操作。
function fakeIndexedDB() {
    const dbs = new Map();
    const req = (result) => {
        const r = { result };
        queueMicrotask(() => r.onsuccess && r.onsuccess());
        return r;
    };
    function dbFor(name) {
        if (!dbs.has(name)) {
            const stores = new Map();
            const db = {
                name,
                onversionchange: null,
                close() {},
                objectStoreNames: { contains: (s) => stores.has(s) },
                createObjectStore: (s) => { if (!stores.has(s)) stores.set(s, new Map()); return {}; },
                _stores: stores,
                transaction(storeName) {
                    const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
                    const data = stores.get(storeName) || (() => { const m = new Map(); stores.set(storeName, m); return m; })();
                    const done = () => queueMicrotask(() => queueMicrotask(() => { if (!tx.error) tx.oncomplete && tx.oncomplete(); }));
                    tx.objectStore = () => ({
                        get: (k) => req(data.get(k)),
                        put: (v, k) => { data.set(k, v); const r = req(undefined); done(); return r; },
                        add: (v, k) => { data.set(k, v); const r = req(undefined); done(); return r; },
                        delete: (k) => { data.delete(k); const r = req(undefined); done(); return r; },
                        getAllKeys: () => req([...data.keys()]),
                    });
                    return tx;
                },
            };
            dbs.set(name, db);
        }
        return dbs.get(name);
    }
    return {
        open(name) {
            const db = dbFor(name);
            const r = { result: db };
            queueMicrotask(() => { r.onupgradeneeded && r.onupgradeneeded(); r.onsuccess && r.onsuccess(); });
            return r;
        },
        _db: dbFor,
    };
}

function loadWorldStore(idb) {
    const G = {
        indexedDB: idb,
        BuiltinEarth: {
            matches: () => false,
            record: { key: "earthkey" },
            state: (s) => ({ seed: s }),
            newSeed: () => 6371,
        },
    };
    const sandbox = { console, window: G };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-store.js"), "utf8"), sandbox);
    return G.WorldStore;
}

async function handleOf(store, key) {
    const db = await store.openDb("planet-forge-files", 1, "h");
    return await new Promise((resolve) => {
        const tx = db.transaction("h", "readonly");
        const q = tx.objectStore("h").get(key);
        q.onsuccess = () => resolve(q.result || null);
    });
}
async function setHandle(store, key, h) {
    const db = await store.openDb("planet-forge-files", 1, "h");
    await new Promise((resolve) => {
        const tx = db.transaction("h", "readwrite");
        tx.objectStore("h").put(h, key);
        tx.oncomplete = resolve;
    });
}

test("A→B 转移删旧键：恢复的 A 读不到原关联，B 仍关联原文件", async () => {
    const store = loadWorldStore(fakeIndexedDB());
    const zipHandle = { name: "地图.zip" };
    await setHandle(store, "A", zipHandle);

    // 重摇 A→B（A 无人物被删）：原子转移
    await store.moveFileHandle("A", "B");
    assert.equal(await handleOf(store, "B"), zipHandle, "B 应关联原文件");
    assert.equal(await handleOf(store, "A"), null, "A 的旧键必须已删，恢复后首次保存应另选文件");

    // 回到上一版恢复 A 后，A 普通保存读到的关联应为空（走另选文件分支）
    const restoredA = await handleOf(store, "A");
    assert.equal(restoredA, null);
    assert.equal(await handleOf(store, "B"), zipHandle, "B 的关联不受恢复影响");
});

test("目标已有独立关联时保留目标且删旧键", async () => {
    const store = loadWorldStore(fakeIndexedDB());
    const aHandle = { name: "common.zip" };
    const bHandle = { name: "b-own.zip" };
    await setHandle(store, "A", aHandle);
    await setHandle(store, "B", bHandle);
    await store.moveFileHandle("A", "B");
    assert.equal(await handleOf(store, "B"), bHandle, "目标独立关联保留");
    assert.equal(await handleOf(store, "A"), null, "旧键删除");
});
