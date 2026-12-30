"use strict";
const crypto = require("node:crypto");

function createFakeIndexedDB(hooks = {}) {
    const dbs = new Map();
    const fire = (fn) => {
        if (typeof fn === "function") queueMicrotask(fn);
    };
    const ensureDb = (name) => {
        let state = dbs.get(name);
        if (!state) {
            state = { name, stores: new Map() };
            dbs.set(name, state);
        }
        return state;
    };
    const makeStoreNames = (stores) => ({
        contains: (name) => stores.has(name),
    });
    const makeDbHandle = (state) => ({
        name: state.name,
        objectStoreNames: makeStoreNames(state.stores),
        createObjectStore(storeName) {
            if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
        },
        close() {},
        transaction(storeName, mode) {
            const storeMap = state.stores.get(storeName);
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            const ops = [];
            let scheduled = false;
            const scheduleCommit = () => {
                if (scheduled) return;
                scheduled = true;
                queueMicrotask(() => {
                    try {
                        if (mode === "readwrite" && typeof hooks.beforeWrite === "function") {
                            hooks.beforeWrite(state.name, storeName, ops);
                        }
                        if (mode === "readonly" && typeof hooks.beforeRead === "function") {
                            hooks.beforeRead(state.name, storeName);
                        }
                        // 事务已经异步调度。请求成功回调可向同一事务追加操作，必须在 oncomplete 前执行。
                        for (const op of ops) op.run();
                        fire(() => tx.oncomplete && tx.oncomplete());
                    } catch (err) {
                        tx.error = err;
                        for (const op of ops) {
                            if (op.req) {
                                op.req.error = err;
                                fire(() => op.req.onerror && op.req.onerror());
                            }
                        }
                        fire(() => tx.onerror && tx.onerror());
                    }
                });
            };
            tx.objectStore = () => ({
                put(value, key) {
                    const req = { result: key, error: null, onsuccess: null, onerror: null };
                    ops.push({
                        type: "put",
                        key,
                        value,
                        req,
                        run() {
                            storeMap.set(key, value);
                            req.onsuccess?.();
                        },
                    });
                    scheduleCommit();
                    return req;
                },
                delete(key) {
                    const req = { result: undefined, error: null, onsuccess: null, onerror: null };
                    ops.push({
                        type: "delete",
                        key,
                        req,
                        run() {
                            storeMap.delete(key);
                            req.onsuccess?.();
                        },
                    });
                    scheduleCommit();
                    return req;
                },
                get(key) {
                    const req = { result: undefined, error: null, onsuccess: null, onerror: null };
                    ops.push({
                        type: "get",
                        key,
                        req,
                        run() {
                            req.result = structuredClone(storeMap.get(key));
                            req.onsuccess?.();
                        },
                    });
                    scheduleCommit();
                    return req;
                },
                getAllKeys() {
                    const req = { result: [], error: null, onsuccess: null, onerror: null };
                    ops.push({
                        type: "getAllKeys",
                        req,
                        run() {
                            req.result = [...storeMap.keys()];
                            req.onsuccess?.();
                        },
                    });
                    scheduleCommit();
                    return req;
                },
                getAll() {
                    const req = { result: [], error: null, onsuccess: null, onerror: null };
                    ops.push({
                        type: "getAll",
                        req,
                        run() {
                            req.result = [...storeMap.values()];
                            req.onsuccess?.();
                        },
                    });
                    scheduleCommit();
                    return req;
                },
            });
            return tx;
        },
    });

    return {
        dbs,
        seed(dbName, storeName, entries) {
            const state = ensureDb(dbName);
            if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
            const map = state.stores.get(storeName);
            for (const [k, v] of entries) map.set(k, v);
        },
        readStore(dbName, storeName) {
            return dbs.get(dbName)?.stores.get(storeName) || new Map();
        },
        indexedDB: {
            open(name) {
                const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
                queueMicrotask(() => {
                    const existed = dbs.has(name);
                    const state = ensureDb(name);
                    const handle = makeDbHandle(state);
                    req.result = handle;
                    if (!existed && typeof req.onupgradeneeded === "function") {
                        req.onupgradeneeded();
                    }
                    if (typeof req.onsuccess === "function") {
                        req.onsuccess();
                    }
                });
                return req;
            },
        },
    };
}

function sha256Hex(buf) {
    return crypto.createHash("sha256").update(buf).digest("hex");
}

function createMockAndroidBridge() {
    const blobs = new Map();
    const kvs = new Map(); // store -> Map<key, valueJson>
    const hashRe = /^[a-f0-9]{64}$/;
    const storeRe = /^[a-z0-9][a-z0-9-]{0,63}$/;
    return {
        blobs,
        kvs,
        ping() { return "ok"; },
        putBlob(hash, base64) {
            if (!hashRe.test(String(hash)) || typeof base64 !== "string") return false;
            const buf = Buffer.from(base64, "base64");
            if (sha256Hex(buf) !== hash) return false;
            blobs.set(hash, buf);
            return true;
        },
        getBlob(hash) {
            if (!hashRe.test(String(hash))) return null;
            const buf = blobs.get(hash);
            return buf ? buf.toString("base64") : null;
        },
        deleteBlob(hash) {
            if (!hashRe.test(String(hash))) return false;
            blobs.delete(hash);
            return true;
        },
        putKV(store, key, valueJson) {
            if (!storeRe.test(String(store)) || !key || typeof valueJson !== "string") return false;
            if (!kvs.has(store)) kvs.set(store, new Map());
            kvs.get(store).set(key, valueJson);
            return true;
        },
        getKV(store, key) {
            if (!storeRe.test(String(store)) || !key) return null;
            const map = kvs.get(store);
            return map && map.has(key) ? map.get(key) : null;
        },
        deleteKV(store, key) {
            if (!storeRe.test(String(store)) || !key) return false;
            const map = kvs.get(store);
            if (map) map.delete(key);
            return true;
        },
        listKV(store) {
            if (!storeRe.test(String(store))) return "[]";
            const map = kvs.get(store);
            return JSON.stringify(map ? [...map.keys()] : []);
        }
    };
}

module.exports = { createFakeIndexedDB, createMockAndroidBridge, sha256Hex };
