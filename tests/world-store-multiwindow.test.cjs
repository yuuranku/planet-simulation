"use strict";
// 回归测试 (#15 + openDb 竞态)：
// 1) 多窗口同时打开共享同一 IndexedDB 时，并发新增/删除/改名按增量原子合并，不互相覆盖丢失存档；
// 2) openDb 在未传 blockedMessage 时瞬时阻塞恢复后可正常打开；传 blockedMessage 时迟到回调不误删新健康连接。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function createSharedIndexedDB() {
    const stores = new Map();
    const getStoreMap = (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        return stores.get(name);
    };
    return {
        stores,
        open(name) {
            const req = {};
            const data = getStoreMap(name);
            const db = {
                name,
                closed: false,
                objectStoreNames: { contains: () => true },
                createObjectStore() {},
                close() { this.closed = true; },
                onversionchange: null,
                onclose: null,
                transaction(_store, _mode) {
                    const tx = {
                        oncomplete: null, onerror: null, onabort: null,
                        _ops: 0,
                        _scheduled: false,
                        _finishSoon() {
                            if (this._scheduled) return;
                            this._scheduled = true;
                            queueMicrotask(() => {
                                if (this._ops === 0) tx.oncomplete && tx.oncomplete();
                            });
                        },
                        objectStore() {
                            return {
                                get(key) {
                                    const r = { result: undefined, onsuccess: null, onerror: null };
                                    tx._ops++;
                                    queueMicrotask(() => {
                                        r.result = data.has(key) ? structuredClone(data.get(key)) : undefined;
                                        r.onsuccess && r.onsuccess();
                                        tx._ops--;
                                        if (tx._ops === 0) tx.oncomplete && tx.oncomplete();
                                    });
                                    return r;
                                },
                                put(val, key) {
                                    const r = { result: key, onsuccess: null, onerror: null };
                                    data.set(key, structuredClone(val));
                                    tx._finishSoon();
                                    return r;
                                },
                                add(val, key) {
                                    if (!data.has(key)) data.set(key, structuredClone(val));
                                    tx._finishSoon();
                                    return { result: key };
                                },
                            };
                        },
                    };
                    return tx;
                },
            };
            req.result = db;
            queueMicrotask(() => {
                req.onsuccess && req.onsuccess();
            });
            return req;
        },
    };
}

function loadStoreInstance(indexedDB) {
    const G = {
        indexedDB,
        BuiltinEarth: {
            record: { key: "builtin-earth", name: "地球", builtin: true },
            matches: (k) => k === "builtin-earth",
            newSeed: () => 42,
            state: (seed) => ({ seed }),
        },
    };
    const sandbox = { console, window: G };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-store.js"), "utf8"), sandbox);
    return G.WorldStore;
}

test("WorldStore 多窗口并发新增/删除按 delta 合并，不互相覆盖丢失存档 (#15)", async () => {
    const idb = createSharedIndexedDB();
    const recA = { key: "w-a", engineVersion: "1.4.11", name: "世界A" };
    const recB = { key: "w-b", engineVersion: "1.4.11", name: "世界B" };
    const recC = { key: "w-c", engineVersion: "1.4.11", name: "世界C" };
    idb.stores.set("planet-worlds-1.4.3", new Map([["worlds", [recA]]]));

    const win1 = loadStoreInstance(idb);
    const win2 = loadStoreInstance(idb);
    await Promise.all([win1.init(), win2.init()]);

    // 窗口 1 新增 B
    await win1.save([recB, ...win1.list()]);
    // 窗口 2 仍持旧缓存 [A]，新增 C
    await win2.save([recC, ...win2.list()]);

    const saved = idb.stores.get("planet-worlds-1.4.3").get("worlds");
    const keys = saved.map((x) => x.key).sort();
    assert.deepEqual(keys, ["w-a", "w-b", "w-c"], "窗口 2 写入不应抹掉窗口 1 新增的 B");

    // 窗口 1（未刷新前仍不知 C）删除 A，不应把 C 抹掉
    await win1.save(win1.list().filter((x) => x.key !== "w-a"));
    const afterDel = idb.stores.get("planet-worlds-1.4.3").get("worlds").map((x) => x.key).sort();
    assert.deepEqual(afterDel, ["w-b", "w-c"], "窗口 1 删除 A 不应误删窗口 2 新增的 C");
});

test("openDb: 无 blockedMessage 时瞬时 onblocked 恢复成功，且迟到 onsuccess 不误删健康连接", async () => {
    // 场景 A：无 blockedMessage 的库先 onblocked 再 onsuccess 应恢复成功
    let reqA;
    const idbA = {
        open(name) {
            const db = { name, closed: false, objectStoreNames: { contains: () => true }, createObjectStore() {}, close() { this.closed = true; } };
            reqA = { result: db };
            queueMicrotask(() => {
                reqA.onblocked && reqA.onblocked();
                queueMicrotask(() => { reqA.onsuccess && reqA.onsuccess(); });
            });
            return reqA;
        },
    };
    const storeA = loadStoreInstance(idbA);
    const dbA = await storeA.openDb("planet-evidence-1", 1, "photos");
    assert.equal(dbA.closed, false, "瞬时阻塞恢复后连接不应被关闭");

    // 场景 B：有 blockedMessage 时请求 1 提前拒绝，重试请求 2 成功，请求 1 迟到 onsuccess 关闭旧连接但不误删请求 2 缓存
    const reqs = [];
    const idbB = {
        open(name) {
            const db = { name, id: reqs.length + 1, closed: false, objectStoreNames: { contains: () => true }, createObjectStore() {}, close() { this.closed = true; } };
            const r = { result: db };
            reqs.push(r);
            return r;
        },
    };
    const storeB = loadStoreInstance(idbB);
    const p1 = storeB.openDb("planet-world-assets-1.4.3", 1, "assets", { blockedMessage: "被占用" });
    reqs[0].onblocked();
    await assert.rejects(p1, /被占用/);

    const p2 = storeB.openDb("planet-world-assets-1.4.3", 1, "assets", { blockedMessage: "被占用" });
    reqs[1].onsuccess();
    const db2 = await p2;
    assert.equal(db2.id, 2);

    // 请求 1 迟到 onsuccess：应关掉 db1，但不能清掉 db2 的缓存
    reqs[0].onsuccess();
    assert.equal(reqs[0].result.closed, true, "迟到的旧连接必须关闭");
    assert.equal(db2.closed, false, "健康的新连接不能被影响");
    const db2Again = await storeB.openDb("planet-world-assets-1.4.3", 1, "assets", { blockedMessage: "被占用" });
    assert.equal(db2Again, db2, "缓存仍应命中健康连接 db2");
    assert.equal(reqs.length, 2);
});
