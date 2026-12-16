"use strict";
// G.WorldStore.openDb：建库升级、连接缓存、失败后重试、blocked 拒绝、版本变更关连接。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function fakeIndexedDB(behavior) {
    // behavior: 'ok' | 'error' | 'blocked'
    const calls = [];
    return {
        calls,
        open(name, version) {
            calls.push({ name, version });
            const req = {};
            const db = {
                name,
                closed: false,
                objectStoreNames: {
                    _set: new Set(),
                    contains(s) { return this._set.has(s); },
                },
                createObjectStore(s) { this.objectStoreNames._set.add(s); return { name: s }; },
                close() { this.closed = true; },
                onversionchange: null,
            };
            req.result = db;
            queueMicrotask(() => {
                if (behavior === "blocked") { req.onblocked && req.onblocked(); return; }
                if (behavior === "blocked-then-ok") {
                    req.onblocked && req.onblocked();
                    req.onupgradeneeded && req.onupgradeneeded();
                    req.onsuccess && req.onsuccess();
                    return;
                }
                if (behavior === "error") { req.error = new Error("boom"); req.onerror && req.onerror(); return; }
                req.onupgradeneeded && req.onupgradeneeded();
                req.onsuccess && req.onsuccess();
            });
            return req;
        },
    };
}

function loadWorldStore(indexedDB) {
    const G = { indexedDB };
    const sandbox = { console, window: G };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/app/world-store.js"), "utf8"), sandbox);
    return G.WorldStore;
}

test("openDb: 升级建 store、缓存同一连接", async () => {
    const idb = fakeIndexedDB("ok");
    const store = loadWorldStore(idb);
    const db1 = await store.openDb("planet-forge-files", 1, "h");
    assert.equal(db1.objectStoreNames.contains("h"), true);
    const db2 = await store.openDb("planet-forge-files", 1, "h");
    assert.equal(db2, db1);
    assert.equal(idb.calls.length, 1);
    // 版本变更：关连接并清缓存，下次重新打开
    db1.onversionchange();
    assert.equal(db1.closed, true);
    await store.openDb("planet-forge-files", 1, "h");
    assert.equal(idb.calls.length, 2);
});

test("openDb: 打开失败后不缓存，下次重试", async () => {
    let mode = "error";
    const idb = fakeIndexedDB("ok");
    const realOpen = idb.open.bind(idb);
    idb.open = (name, version) => (mode === "error" ? fakeIndexedDB("error").open(name, version) : realOpen(name, version));
    const store = loadWorldStore(idb);
    await assert.rejects(store.openDb("planet-creation-1", 1, "drafts"), /boom/);
    mode = "ok";
    const db = await store.openDb("planet-creation-1", 1, "drafts");
    assert.equal(db.objectStoreNames.contains("drafts"), true);
});

test("openDb: blockedMessage 时拒绝并带消息", async () => {
    const store = loadWorldStore(fakeIndexedDB("blocked"));
    await assert.rejects(
        store.openDb("planet-world-assets-1.4.3", 1, "assets", { blockedMessage: "地图资源库被其他页面占用" }),
        /被其他页面占用/,
    );
});

test("openDb: 瞬时阻塞后成功（无 blockedMessage）不拒绝", async () => {
    const store = loadWorldStore(fakeIndexedDB("blocked-then-ok"));
    const db = await store.openDb("planet-forge-files", 1, "h");
    assert.equal(db.closed, false);
    assert.equal(db.objectStoreNames.contains("h"), true);
});

test("openDb: 迟到的旧连接回调不误删新连接缓存", async () => {
    const idb = fakeIndexedDB("ok");
    const store = loadWorldStore(idb);
    const db1 = await store.openDb("planet-forge-files", 1, "h");
    db1.onclose();
    const db2 = await store.openDb("planet-forge-files", 1, "h");
    assert.notEqual(db2, db1);
    db1.onversionchange(); // 旧连接迟到回调不得清掉 db2 的缓存
    const db3 = await store.openDb("planet-forge-files", 1, "h");
    assert.equal(db3, db2);
    assert.equal(idb.calls.length, 2);
});
