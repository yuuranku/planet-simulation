"use strict";
// 回归：重摇保存失败时旧世界不得丢失。
// 旧流程是先写新世界、再单独写一次删旧世界：第一次写入配额失败后第二次删除照常成功，
// 结果新旧皆无且界面提示成功。新流程把「写入新 + 按条件删旧」收进同一次原子保存，
// 本测试用内存 IndexedDB 验证 WorldStore.save 失败时已提交列表原样保留，
// 并对打包后的 main.js 做流程标记检查（转移严格门控）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function fakeIndexedDB() {
    const data = new Map();
    const idb = { failPut: false };
    function makeTx() {
        let pending = 0;
        let scheduled = false;
        const scheduleComplete = () => {
            if (scheduled) return;
            scheduled = true;
            queueMicrotask(() => {
                scheduled = false;
                if (pending === 0 && !tx.error) tx.oncomplete && tx.oncomplete();
            });
        };
        const runReq = (fn) => {
            pending++;
            queueMicrotask(() => {
                try { fn(); } finally {
                    pending--;
                    if (pending === 0) scheduleComplete();
                }
            });
        };
        const tx = {
            oncomplete: null, onerror: null, onabort: null, error: null,
            objectStore() {
                return {
                    get: (key) => {
                        const req = { result: data.get(key), onsuccess: null, onerror: null };
                        runReq(() => req.onsuccess && req.onsuccess());
                        return req;
                    },
                    add: (value, key) => {
                        data.set(key, value);
                        const req = { result: undefined, onsuccess: null, onerror: null };
                        runReq(() => req.onsuccess && req.onsuccess());
                        return req;
                    },
                    put: (value, key) => {
                        const req = { result: undefined, onsuccess: null, onerror: null };
                        runReq(() => {
                            if (idb.failPut) {
                                tx.error = new Error("quota exceeded");
                                req.error = tx.error;
                                req.onerror && req.onerror();
                                tx.onerror && tx.onerror();
                                return;
                            }
                            data.set(key, value);
                            req.onsuccess && req.onsuccess();
                        });
                        return req;
                    },
                };
            },
        };
        scheduleComplete();
        return tx;
    }
    const db = {
        onversionchange: null,
        close() {},
        createObjectStore: () => ({ createIndex() {} }),
        transaction: () => makeTx(),
    };
    idb.open = () => {
        const req = { result: db };
        queueMicrotask(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); });
        return req;
    };
    return idb;
}

function loadWorldStore(idb) {
    const G = {
        indexedDB: idb,
        BuiltinEarth: {
            matches: (k) => k === "earthkey",
            record: { key: "earthkey", name: "地球" },
            state: (seed) => ({ seed }),
            newSeed: () => 6371,
        },
    };
    const sandbox = { console, window: G };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-store.js"), "utf8"), sandbox);
    return G.WorldStore;
}

test("save 失败时旧列表原样保留（同一次保存删旧+写新不会新旧皆失）", async () => {
    const idb = fakeIndexedDB();
    const store = loadWorldStore(idb);
    await store.init();
    const oldRec = { key: "old", name: "旧世界" };
    const newRec = { key: "new", name: "新世界" };
    await store.save([oldRec]);
    assert.equal(store.list().map(w => w.key).sort().join(","), "earthkey,old");

    // 配额不足：本次保存（内容为只留新世界的新列表）整体失败
    idb.failPut = true;
    await assert.rejects(store.save([newRec]), /quota/);
    assert.equal(store.list().map(w => w.key).sort().join(","), "earthkey,old", "失败后旧世界仍在、新世界未落盘");

    // 恢复后一次保存可同时写入新世界并保留旧世界（有人物时的保留路径）
    idb.failPut = false;
    await store.save([newRec, oldRec]);
    assert.equal(store.list().map(w => w.key).sort().join(","), "earthkey,new,old");
});

test("main 流程标记：删旧与写新同一次保存，转移只在保存成功且确实删旧时发生", () => {
    const main = fs.readFileSync(path.join(root, "site/engine/app/main.js"), "utf8");
    // 不再有重摇后单独第二次 storeSaved 删旧
    assert.ok(!/reroll[\s\S]{0,400}storeSaved\(keep\.filter/.test(main), "不应再先写新后单独删旧");
    // 转移门控：保存成功才 linkWorld，文件句柄只在 rerollDrop 时转移
    const linkAt = main.indexOf("linkWorld");
    assert.ok(linkAt > 0);
    const near = main.slice(Math.max(0, linkAt - 400), linkAt + 400);
    assert.match(near, /_lastSaveSucceeded/);
    assert.match(main, /files\.transfer\(reroll\.oldKey, newKey\)/);
    const hAt = main.indexOf("files.transfer(reroll.oldKey, newKey)");
    assert.match(main.slice(Math.max(0, hAt - 300), hAt), /if \(rerollDrop\)/);
    // 失败提示分支存在
    assert.match(main, /原世界仍保留在/);
});

test("法理图缓存键包含 djRoot（切直属/按法统即失效）", () => {
    const src = fs.readFileSync(path.join(root, "src/ui/parts/map/01-body.ts"), "utf8");
    const m = src.match(/MP\.rasterKey[\s\S]*?\n/);
    assert.ok(m, "找不到 rasterKey");
    assert.ok(m[0].includes("!!a.djRoot"), "rasterKey 必须包含 djRoot");
    // djRoot 不能只出现在 compo 条件分支里（法理专题不是 compo 时会漏键）
    assert.ok(!/\[x\.hum, x\.humA, !!a\.djRoot\]/.test(m[0]), "djRoot 不应只在 compo 分支");
});
