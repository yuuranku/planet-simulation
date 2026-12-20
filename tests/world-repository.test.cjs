"use strict";
// 回归：统一世界仓库纯逻辑——稳定编号分组、删除计划的引用感知（共享资源保留、专属资源回收）。
// 直接载入构建产物 world-repository.js（纯函数不触 IndexedDB），窗口桩只提供空全局。
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "site/engine/app/world-repository.js"), "utf8");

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
                            fire(() => req.onsuccess && req.onsuccess());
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
                            fire(() => req.onsuccess && req.onsuccess());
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
                            req.result = storeMap.get(key);
                            fire(() => req.onsuccess && req.onsuccess());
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
                            fire(() => req.onsuccess && req.onsuccess());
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
                            fire(() => req.onsuccess && req.onsuccess());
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

function loadRepo(extraGlobals = {}) {
    const sandbox = { Blob, Uint8Array, ArrayBuffer, ...extraGlobals };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: "world-repository.js" });
    return sandbox.WorldRepository;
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

// 被测代码跑在 vm 上下文里，返回的数组/对象原型与宿主不同，比较前转宿主普通对象。
const plain = (v) => JSON.parse(JSON.stringify(v));

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

function rec(key, extraState = {}, extra = {}) {
    return { key, engineVersion: "1.4.11", rulesVersion: "hv1", state: { seed: 1, ...extraState }, ...extra };
}

test("worldIdFor：内置地球固定编号，同一身份稳定、不同规则版本不同编号", () => {
    const repo = loadRepo();
    assert.equal(repo.worldIdFor(rec("k1", {}, { builtin: true })), "earth-personal");
    const a = repo.worldIdFor(rec("k1"));
    assert.equal(a, repo.worldIdFor(rec("k1")));
    assert.notEqual(a, repo.worldIdFor({ ...rec("k1"), rulesVersion: "hv2" }));
    assert.notEqual(a, repo.worldIdFor(rec("k2")));
});

test("planDeletion：共享原图与照片保留，专属的原图/照片/草稿/城图进删除清单", () => {
    const repo = loadRepo();
    const target = rec("target", { mapAsset: HASH_A, onlyAsset: HASH_B, creation: { draft: "draft-only" } }, {
        evidence: { blocks: [{ photo: "photo-only" }, { photo: "photo-shared" }], towns: { city1: {}, city2: {} } }
    });
    const other = rec("other", { mapAsset: HASH_A, creation: { draft: "draft-other" } }, {
        evidence: { blocks: [{ photo: "photo-shared" }] }
    });
    const plan = repo.planDeletion([target, other], target, {});
    assert.deepEqual(plain(plan.assetHashes), [HASH_B]);
    assert.deepEqual(plain(plan.sharedAssetHashes), [HASH_A]);
    assert.deepEqual(plain(plan.photoIds), ["photo-only"]);
    assert.deepEqual(plain(plan.sharedPhotoIds), ["photo-shared"]);
    assert.deepEqual(plain(plan.draftIds), ["draft-only"]);
    assert.deepEqual(plain(plan.cityKeys), [
        { worldId: plan.worldId, cityId: "city1" },
        { worldId: plan.worldId, cityId: "city2" }
    ]);
    assert.equal(plan.legacyIdentities.length, 1);
});

test("planDeletion：只被自己引用的草稿（链接表）删除，独立草稿不进清单", () => {
    const repo = loadRepo();
    const target = rec("target", {}, {});
    const other = rec("other", {}, {});
    const plan = repo.planDeletion([target, other], target, { target: "draft-linked", other: "draft-kept" });
    assert.deepEqual(plain(plan.draftIds), ["draft-linked"]);
});

test("planDeletion：同一世界多版本记录合并为一个删除计划", () => {
    const repo = loadRepo();
    const v1 = rec("same", { onlyAsset: HASH_C });
    const v2 = rec("same", { onlyAsset: HASH_C });
    const other = rec("other", {});
    const plan = repo.planDeletion([v1, v2, other], v1, {});
    assert.equal(plan.legacyIdentities.length, 2);
    assert.deepEqual(plain(plan.assetHashes), [HASH_C]);
});

test("collectAssetHashes/collectPhotoIds：递归收集，摘要与照片编号不串扰", () => {
    const repo = loadRepo();
    const r = rec("x", { nested: [{ h: HASH_A }, HASH_B, "not-a-hash"],codeMount:{codeKey:"e".repeat(64),packages:[{content:"d".repeat(64)}]} }, {
        evidence: { pins: [{ photo: { id: "ph1" } }], blocks: [{ photo: "ph2" }] }
    });
    assert.deepEqual(plain(repo.collectAssetHashes(r)), [HASH_A, HASH_B].sort());
    assert.deepEqual(plain(repo.collectPhotoIds(r)), ["ph1", "ph2"]);
});

test("mirrorRecords：新存与重命名实时镜像，versions 立即 +1、原图摘要进入内容仓库且不误写迁移标记", async () => {
    const contentWrites = [];
    const fake = createFakeIndexedDB({
        beforeWrite(dbName, storeName, ops) {
            if (dbName === "planet-world-repository-v1" && storeName === "contents") {
                for (const op of ops) if (op.type === "put") contentWrites.push(op.key);
            }
        },
    });
    const blobA = { kind: "fake-blob", bytes: "map-a" };
    fake.seed("planet-world-assets-1.4.3", "assets", [[HASH_A, blobA]]);
    const repo = loadRepo({ indexedDB: fake.indexedDB });

    const w1 = rec("w1", {}, { name: "初世" });
    await repo.mirrorRecords([w1], "save");
    const st1 = plain(await repo.stats());
    assert.equal(st1.versions, 1);
    assert.equal(st1.contents, 0);

    // 新存一个带原图的世界：versions 立即 +1，原图摘要写入内容仓库
    const w2 = rec("w2", { terrainInput: { asset: { hash: HASH_A } } }, { name: "新世界" });
    await repo.mirrorRecords([w1, w2], "save");
    const st2 = plain(await repo.stats());
    assert.equal(st2.versions, 2);
    assert.equal(st2.contents, 1);
    assert.deepEqual(fake.readStore(repo.DB_NAME, "contents").get(HASH_A), blobA);
    assert.equal(fake.readStore(repo.DB_NAME, "meta").get("migration-v1"), undefined);

    // 重命名后再次镜像：versions 不重复增加、名称更新，已有原图按摘要去重不再重写
    const w2Renamed = rec("w2", { terrainInput: { asset: { hash: HASH_A } } }, { name: "更名世界", names: { world: "更名世界" } });
    await repo.mirrorRecords([w1, w2Renamed], "rename");
    const st3 = plain(await repo.stats());
    assert.equal(st3.versions, 2);
    assert.equal(st3.contents, 1);
    assert.deepEqual(contentWrites, [HASH_A]);
    const savedRow = fake.readStore(repo.DB_NAME, "versions").get(repo.legacyIdentity(w2Renamed));
    assert.equal(savedRow.record.name, "更名世界");
});

test("migrateLegacy：中途失败不写迁移标记，重跑时已拷内容按摘要去重、剩余数据补齐且不重复不丢", async () => {
    let failPhotosOnce = true;
    const writtenContentKeys = [];
    const fake = createFakeIndexedDB({
        beforeWrite(dbName, storeName, ops) {
            if (dbName === "planet-world-repository-v1" && storeName === "photos" && failPhotosOnce) {
                failPhotosOnce = false;
                throw new Error("模拟照片库写入中断");
            }
            if (dbName === "planet-world-repository-v1" && storeName === "contents") {
                for (const op of ops) if (op.type === "put") writtenContentKeys.push(op.key);
            }
        },
    });
    const records = [
        rec("w1", { terrainInput: { asset: { hash: HASH_A } } }, { name: "世界一" }),
        rec("w2", { terrainInput: { asset: { hash: HASH_B } } }, { name: "世界二" }),
    ];
    fake.seed("planet-world-assets-1.4.3", "assets", [
        [HASH_A, { id: "blob-a" }],
        [HASH_B, { id: "blob-b" }],
    ]);
    fake.seed("planet-evidence-1", "photos", [
        ["p1", { id: "photo-1" }],
        ["p2", { id: "photo-2" }],
    ]);
    fake.seed("world-atlas-city-layouts-v3", "layouts", [
        ["k1", { worldId: "w1", cityId: "c1", data: 1 }],
        ["k2", { worldId: "w2", cityId: "c2", data: 2 }],
    ]);
    fake.seed("planet-creation-1", "drafts", [
        ["d1", { id: "draft-1" }],
    ]);

    const repo = loadRepo({ indexedDB: fake.indexedDB });

    // 第一次迁移在 photos 阶段中断：必须抛错，且绝不能写入 migration-v1 标记
    await assert.rejects(() => repo.migrateLegacy(records), /模拟照片库写入中断/);
    assert.equal(fake.readStore(repo.DB_NAME, "meta").get("migration-v1"), undefined);
    assert.deepEqual(plain(await repo.stats()), { entities: 2, versions: 2, contents: 2, photos: 0, cityLayouts: 0 });
    assert.deepEqual(writtenContentKeys.sort(), [HASH_A, HASH_B].sort());

    // 重置记录，第二次重跑迁移：已拷的两个原图按摘要跳过，仅补齐 photos/cityLayouts/drafts
    writtenContentKeys.length = 0;
    const summary = plain(await repo.migrateLegacy(records));
    assert.deepEqual(summary, { worlds: 2, assets: 2, photos: 2, cityLayouts: 2, drafts: 1 });
    assert.deepEqual(writtenContentKeys, ["draft:d1"]);
    assert.deepEqual(plain(await repo.stats()), { entities: 2, versions: 2, contents: 3, photos: 2, cityLayouts: 2 });
    assert.ok(fake.readStore(repo.DB_NAME, "meta").get("migration-v1"));

    // 第三次调用命中完成标记，直接幂等跳过
    const skipped = plain(await repo.migrateLegacy(records));
    assert.deepEqual(skipped, { worlds: 2, assets: 0, photos: 0, cityLayouts: 0, drafts: 0 });
});

test("migrateLegacy：旧库读取异常中断时不写迁移标记，恢复后可重跑补齐", async () => {
    let failDraftReadOnce = true;
    const fake = createFakeIndexedDB({
        beforeRead(dbName, storeName) {
            if (dbName === "planet-creation-1" && storeName === "drafts" && failDraftReadOnce) {
                failDraftReadOnce = false;
                throw new Error("模拟草稿旧库读取失败");
            }
        },
    });
    const records = [rec("w1", {}, { name: "世界一" })];
    fake.seed("planet-creation-1", "drafts", [["d1", { id: "draft-1" }]]);
    const repo = loadRepo({ indexedDB: fake.indexedDB });

    await assert.rejects(() => repo.migrateLegacy(records), /模拟草稿旧库读取失败/);
    assert.equal(fake.readStore(repo.DB_NAME, "meta").get("migration-v1"), undefined);

    const summary = plain(await repo.migrateLegacy(records));
    assert.equal(summary.drafts, 1);
    assert.ok(fake.readStore(repo.DB_NAME, "meta").get("migration-v1"));
    assert.equal(fake.readStore(repo.DB_NAME, "contents").has("draft:d1"), true);
});

test("AndroidWorldData：探活成功且不触发 fetch", async () => {
    let fetchCalled = false;
    const bridge = createMockAndroidBridge();
    const repo = loadRepo({
        AndroidWorldData: bridge,
        fetch: async () => { fetchCalled = true; throw new Error("should not call fetch"); }
    });
    assert.equal(await repo.detectNative(), true);
    assert.equal(fetchCalled, false);
});

test("AndroidWorldData：blob 存取删（含全字节域、大块分块与空块）及摘要校验失败", async () => {
    const bridge = createMockAndroidBridge();
    const repo = loadRepo({ AndroidWorldData: bridge, btoa, atob });

    // 40KB 二进制数据（超过 32KB 分块阈值，覆盖 0x00..0xFF）
    const payload = new Uint8Array(40 * 1024);
    for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
    const hash = sha256Hex(payload);

    assert.equal(await repo.nativePutBlob(hash, new Blob([payload])), true);
    const got = await repo.nativeGetBlob(hash);
    assert.ok(got);
    const gotBytes = new Uint8Array(await got.arrayBuffer());
    assert.deepEqual(gotBytes, payload);

    // 摘要不匹配必须拒绝写入
    assert.equal(await repo.nativePutBlob(HASH_A, new Blob([payload])), false);

    // 0 字节空块与不存在块区分
    const emptyHash = sha256Hex(new Uint8Array(0));
    assert.equal(await repo.nativePutBlob(emptyHash, new Blob([])), true);
    const emptyGot = await repo.nativeGetBlob(emptyHash);
    assert.ok(emptyGot);
    assert.equal(emptyGot.size, 0);

    // 删除后读不到，重复删除幂等
    assert.equal(await repo.nativeDeleteBlob(hash), true);
    assert.equal(await repo.nativeGetBlob(hash), null);
    assert.equal(await repo.nativeDeleteBlob(hash), true);
});

test("AndroidWorldData：无全局 btoa/atob 时纯 JS 编解码往返正确", async () => {
    const bridge = createMockAndroidBridge();
    const repo = loadRepo({ AndroidWorldData: bridge });
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 42]);
    const hash = sha256Hex(bytes);
    assert.equal(await repo.nativePutBlob(hash, new Blob([bytes])), true);
    const got = await repo.nativeGetBlob(hash);
    assert.ok(got);
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes);
});

test("AndroidWorldData：kv 存取删列（含中文与特殊字符键）", async () => {
    const bridge = createMockAndroidBridge();
    const repo = loadRepo({ AndroidWorldData: bridge });

    const key1 = "world/地球:2026\0v1";
    const key2 = "world/火星";
    const val1 = JSON.stringify({ name: "地球", year: 2026 });
    const val2 = JSON.stringify({ name: "火星", year: 2099 });

    assert.equal(await repo.nativePutKV("entities", key1, val1), true);
    assert.equal(await repo.nativePutKV("entities", key2, val2), true);
    assert.equal(await repo.nativeGetKV("entities", key1), val1);
    assert.deepEqual(plain(await repo.nativeListKV("entities")).sort(), [key1, key2].sort());

    assert.equal(await repo.nativeDeleteKV("entities", key1), true);
    assert.equal(await repo.nativeGetKV("entities", key1), null);
    assert.deepEqual(plain(await repo.nativeListKV("entities")), [key2]);
    assert.deepEqual(plain(await repo.nativeListKV("non-existent")), []);
});

test("AndroidWorldData：探活失败与桥方法抛异常时安全回退浏览器库不抛错", async () => {
    // 1) ping 返回非 ok，且无 fetch：探活为 false，所有读写安全返回失败值
    const deadBridge = { ...createMockAndroidBridge(), ping() { return ""; } };
    const repoDead = loadRepo({ AndroidWorldData: deadBridge });
    assert.equal(await repoDead.detectNative(), false);
    assert.equal(await repoDead.nativePutBlob(HASH_A, new Blob([new Uint8Array([1])])), false);
    assert.equal(await repoDead.nativeGetBlob(HASH_A), null);
    assert.equal(await repoDead.nativeDeleteBlob(HASH_A), false);
    assert.equal(await repoDead.nativePutKV("entities", "k", "{}"), false);
    assert.equal(await repoDead.nativeGetKV("entities", "k"), null);
    assert.equal(await repoDead.nativeDeleteKV("entities", "k"), false);
    assert.deepEqual(plain(await repoDead.nativeListKV("entities")), []);

    // 2) ping 抛异常，回退到 HTTP 探活失败后静默返回 false
    const throwingPingBridge = { ...createMockAndroidBridge(), ping() { throw new Error("bridge error"); } };
    const repoPingErr = loadRepo({ AndroidWorldData: throwingPingBridge });
    assert.equal(await repoPingErr.detectNative(), false);

    // 3) 探活通过但后续桥调用抛异常或返回非法数据，全部吞错回退
    const flakyBridge = {
        ping() { return "ok"; },
        putBlob() { throw new Error("io fail"); },
        getBlob() { return "!!!not-valid-base64!!!"; },
        deleteBlob() { throw new Error("io fail"); },
        putKV() { throw new Error("io fail"); },
        getKV() { throw new Error("io fail"); },
        deleteKV() { throw new Error("io fail"); },
        listKV() { return "{broken-json"; }
    };
    const repoFlaky = loadRepo({ AndroidWorldData: flakyBridge, btoa, atob });
    assert.equal(await repoFlaky.detectNative(), true);
    assert.equal(await repoFlaky.nativePutBlob(HASH_A, new Blob([new Uint8Array([1])])), false);
    assert.equal(await repoFlaky.nativeGetBlob(HASH_A), null);
    assert.equal(await repoFlaky.nativeDeleteBlob(HASH_A), false);
    assert.equal(await repoFlaky.nativePutKV("entities", "k", "{}"), false);
    assert.equal(await repoFlaky.nativeGetKV("entities", "k"), null);
    assert.equal(await repoFlaky.nativeDeleteKV("entities", "k"), false);
    assert.deepEqual(plain(await repoFlaky.nativeListKV("entities")), []);
});

// 轻量内存 IndexedDB 桩：用于验证 scanOrphans / purgeOrphans 跨仓库与旧库清理行为。
function createMockIdb() {
    const dbs = new Map();
    function ensureDb(name) {
        let db = dbs.get(name);
        if (!db) {
            db = { stores: new Map() };
            dbs.set(name, db);
        }
        return db;
    }
    function makeDbHandle(name, db) {
        return {
            name,
            objectStoreNames: { contains: (storeName) => db.stores.has(storeName) },
            createObjectStore: (storeName) => {
                if (!db.stores.has(storeName)) db.stores.set(storeName, new Map());
                return {};
            },
            close: () => {},
            transaction: (storeName) => {
                if (!db.stores.has(storeName)) db.stores.set(storeName, new Map());
                const map = db.stores.get(storeName);
                const tx = { oncomplete: null, onerror: null, onabort: null };
                const scheduleComplete = () => queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                tx.objectStore = () => ({
                    getAllKeys: () => {
                        const req = { result: [...map.keys()], onsuccess: null, onerror: null };
                        queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
                        return req;
                    },
                    getAll: () => {
                        const req = { result: [...map.values()], onsuccess: null, onerror: null };
                        queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
                        return req;
                    },
                    get: (k) => {
                        const req = { result: map.get(k), onsuccess: null, onerror: null };
                        queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
                        return req;
                    },
                    put: (v, k) => {
                        map.set(k, v);
                        scheduleComplete();
                    },
                    delete: (k) => {
                        map.delete(k);
                        scheduleComplete();
                    }
                });
                return tx;
            }
        };
    }
    const indexedDB = {
        open: (name) => {
            const existed = dbs.has(name);
            const db = ensureDb(name);
            const handle = makeDbHandle(name, db);
            const req = { result: handle, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
            queueMicrotask(() => {
                if (!existed && req.onupgradeneeded) req.onupgradeneeded();
                if (req.onsuccess) req.onsuccess();
            });
            return req;
        }
    };
    const WorldStore = {
        openDb: async (name, _version, storeName) => {
            const db = ensureDb(name);
            if (!db.stores.has(storeName)) db.stores.set(storeName, new Map());
            return makeDbHandle(name, db);
        }
    };
    return { dbs, indexedDB, WorldStore };
}

function loadRepoWithStorage(extra = {}) {
    const mock = createMockIdb();
    const nativeDeletes = [];
    const sandbox = {
        indexedDB: mock.indexedDB,
        WorldStore: mock.WorldStore,
        Blob,
        Uint8Array,
        ArrayBuffer,
        AbortController,
        setTimeout,
        clearTimeout,
        fetch: async (url, init) => {
            if (url === "/__planet_data__/ping") {
                return { ok: true, text: async () => "ok" };
            }
            if (init && init.method === "DELETE") {
                nativeDeletes.push(url);
                return { ok: true };
            }
            if (url === "/__planet_data__/kv/world-store" ||
                /^\/__planet_data__\/kv\/(versions|snapshots|drafts)\?values=1$/.test(url)) return Response.json([]);
            return new Response(null, {status:404});
        },
        ...extra
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: "world-repository.js" });
    return { repo: sandbox.WorldRepository, dbs: mock.dbs, nativeDeletes };
}

test("scanOrphans：只统计不删，准确汇总无引用原图/照片/草稿与估算体积", async () => {
    const { repo, dbs } = loadRepoWithStorage();
    await repo.openDb();
    const repoDb = dbs.get(repo.DB_NAME);
    const contents = repoDb.stores.get("contents");
    const photos = repoDb.stores.get("photos");

    contents.set(HASH_A, new Uint8Array(120));
    contents.set(HASH_B, new Uint8Array(300));
    contents.set("draft:d-used", "used-draft");
    contents.set("draft:d-orphan", new Uint8Array(80));
    photos.set("ph-used", { data: "kept" });
    photos.set("ph-orphan", new Blob(["hello-photo"]));

    const w1 = rec("w1", { asset: HASH_A }, { evidence: { blocks: [{ photo: "ph-used" }] } });
    const report = plain(await repo.scanOrphans([w1], { w1: "d-used" }));

    assert.deepEqual(report.contents, [HASH_B]);
    assert.deepEqual(report.photos, ["ph-orphan"]);
    assert.deepEqual(report.drafts, ["d-orphan"]);
    assert.equal(report.totalCount, 3);
    assert.equal(report.totalBytes, 300 + 80 + "hello-photo".length);

    // 确认只统计不删
    assert.equal(contents.has(HASH_B), true);
    assert.equal(contents.has("draft:d-orphan"), true);
    assert.equal(photos.has("ph-orphan"), true);
});

test("purgeOrphans：删除前按全部现存世界复核，共享块绝不误删且同步清理旧库与原生存储", async () => {
    const { repo, dbs, nativeDeletes } = loadRepoWithStorage();
    await repo.openDb();
    const repoDb = dbs.get(repo.DB_NAME);
    const contents = repoDb.stores.get("contents");
    const photos = repoDb.stores.get("photos");

    contents.set(HASH_A, new Uint8Array(100)); // 共享块（被 w1 与 w2 共同引用）
    contents.set(HASH_B, new Uint8Array(256)); // 无引用孤儿
    contents.set(HASH_C, new Uint8Array(64));  // 预览时无引用，但删除前被新保存的 w2 引用
    contents.set("draft:d-shared", new Uint8Array(40));
    contents.set("draft:d-orphan", new Uint8Array(50));
    photos.set("ph-shared", new Uint8Array(30));
    photos.set("ph-orphan", new Uint8Array(70));

    // 旧库中放入对应条目，验证一并清理
    const legacyAssets = new Map([[HASH_A, new Uint8Array(100)], [HASH_B, new Uint8Array(256)], [HASH_C, new Uint8Array(64)]]);
    dbs.set("planet-world-assets-1.4.3", { stores: new Map([["assets", legacyAssets]]) });
    const legacyPhotos = new Map([["ph-shared", new Uint8Array(30)], ["ph-orphan", new Uint8Array(70)]]);
    dbs.set("planet-evidence-1", { stores: new Map([["photos", legacyPhotos]]) });
    const legacyDrafts = new Map([["d-shared", new Uint8Array(40)], ["d-orphan", new Uint8Array(50)]]);
    dbs.set("planet-creation-1", { stores: new Map([["drafts", legacyDrafts]]) });

    const w1 = rec("w1", { asset: HASH_A }, { evidence: { blocks: [{ photo: "ph-shared" }] } });
    // 先预览：此时只有 w1，HASH_C 看起来是孤儿
    const preview = plain(await repo.scanOrphans([w1], { w1: "d-shared" }));
    assert.deepEqual(preview.contents.sort(), [HASH_B, HASH_C].sort());

    // 确认清理前，新保存的 w2 引用了共享块 HASH_A 和原本的 HASH_C
    const w2 = rec("w2", { asset: HASH_A, extra: HASH_C }, { evidence: { blocks: [{ photo: "ph-shared" }] } });
    const purged = plain(await repo.purgeOrphans([w1, w2], { w1: "d-shared" }));

    assert.equal(purged.contents, 1);
    assert.equal(purged.photos, 1);
    assert.equal(purged.drafts, 1);
    assert.equal(purged.totalCount, 3);
    assert.equal(purged.freedBytes, 256 + 70 + 50);

    // 共享块与新引用块均保留，绝不误删
    assert.equal(contents.has(HASH_A), true);
    assert.equal(contents.has(HASH_C), true);
    assert.equal(contents.has("draft:d-shared"), true);
    assert.equal(photos.has("ph-shared"), true);
    assert.equal(legacyAssets.has(HASH_A), true);
    assert.equal(legacyAssets.has(HASH_C), true);
    assert.equal(legacyPhotos.has("ph-shared"), true);
    assert.equal(legacyDrafts.has("d-shared"), true);

    // 真正的孤儿在主库、旧库、原生接口均已清理
    assert.equal(contents.has(HASH_B), false);
    assert.equal(contents.has("draft:d-orphan"), false);
    assert.equal(photos.has("ph-orphan"), false);
    assert.equal(legacyAssets.has(HASH_B), false);
    assert.equal(legacyPhotos.has("ph-orphan"), false);
    assert.equal(legacyDrafts.has("d-orphan"), false);
    assert.deepEqual(nativeDeletes, [
        "/__planet_data__/blob/" + HASH_B,
        "/__planet_data__/kv/photos/ph-orphan",
        "/__planet_data__/kv/drafts/d-orphan"
    ]);

    // 再次清理无孤儿
    const again = plain(await repo.purgeOrphans([w1, w2], { w1: "d-shared" }));
    assert.equal(again.totalCount, 0);
    assert.equal(again.freedBytes, 0);
});

test("collectOrphans：原生模式下保护快照分块、地球档案与活跃创作草稿不被误删", async () => {
    const snapBody = "1".repeat(64);
    const snapPacked = "2".repeat(64);
    const snapArch = "3".repeat(64);
    const earthRef = "4".repeat(64);
    const activeDraftHash = "5".repeat(64);
    const orphanBlob = "6".repeat(64);
    const allBlobs = [snapBody, snapPacked, snapArch, earthRef, activeDraftHash, orphanBlob];
    const kv = new Map([
        ["world-store/earth-reference-hash", earthRef],
        ["snapshots/w1\x001.4.11\x00hv1|sig", JSON.stringify({
            version: 1, signature: "w1\x001.4.11\x00hv1|sig",
            bodyHash: snapBody, packed: [{ type: "Float32Array", hash: snapPacked }], archives: { campaigns: [snapArch] }
        })],
        ["drafts/draft-active", JSON.stringify({ id: "draft-active", hash: activeDraftHash })],
        ["drafts/draft-stale", JSON.stringify({ id: "draft-stale", hash: orphanBlob })]
    ]);
    const ctx = {
        console, Blob, Uint8Array, ArrayBuffer, TextEncoder, Map, Set, URL, AbortController, setTimeout, clearTimeout,
        localStorage: { getItem: (k) => (k === "planet-creation-list-v1" ? JSON.stringify([{ id: "draft-active" }]) : null) },
        fetch: async (url) => {
            if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
            if (url === "/__planet_data__/blob") return new Response(JSON.stringify(allBlobs), { status: 200 });
            if (url === "/__planet_data__/kv/photos") return new Response("[]", { status: 200 });
            if (url === "/__planet_data__/kv/world-store/earth-reference-hash") {
                return new Response(kv.get("world-store/earth-reference-hash"), { status: 200 });
            }
            if (url === "/__planet_data__/kv/versions?values=1") return Response.json([]);
            if (url === "/__planet_data__/kv/snapshots?values=1") {
                return new Response(JSON.stringify([{ key: "w1\x001.4.11\x00hv1|sig", value: kv.get("snapshots/w1\x001.4.11\x00hv1|sig"), sha256: "0".repeat(64) }]), { status: 200 });
            }
            if (url === "/__planet_data__/kv/drafts?values=1") {
                return new Response(JSON.stringify([
                    { key: "draft-active", value: kv.get("drafts/draft-active"), sha256: "0".repeat(64) },
                    { key: "draft-stale", value: kv.get("drafts/draft-stale"), sha256: "0".repeat(64) }
                ]), { status: 200 });
            }
            return new Response(null, { status: 404 });
        }
    };
    ctx.window = ctx;
    vm.runInNewContext(src, ctx, { filename: "world-repository.js" });
    const orphans = plain(await ctx.WorldRepository.collectOrphans([], {}));
    assert.deepEqual(orphans.contents, [orphanBlob]);
    assert.deepEqual(orphans.drafts, ["draft-stale"]);
});

test("ensureNativePrimary：已存在 native-source-v1 标记时不再从旧浏览器库复活已删世界", async () => {
    const kv = new Map([
        ["meta/native-source-v1", JSON.stringify({ version: 1, verified: true })],
        ["world-store/worlds", "[]"]
    ]);
    const writes = [];
    const ctx = {
        console, Blob, Uint8Array, ArrayBuffer, TextEncoder, Map, Set, AbortController, setTimeout, clearTimeout,
        fetch: async (url, init = {}) => {
            const method = (init.method || "GET").toUpperCase();
            if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
            if (method === "PUT") { writes.push(url); return new Response(null, { status: 201 }); }
            if (url.startsWith("/__planet_data__/kv/")) {
                const rest = url.slice("/__planet_data__/kv/".length);
                const slash = rest.indexOf("/");
                const k = slash >= 0 ? rest.slice(0, slash) + "/" + decodeURIComponent(rest.slice(slash + 1)) : rest;
                return kv.has(k) ? new Response(kv.get(k), { status: 200 }) : new Response(null, { status: 404 });
            }
            return new Response("[]", { status: 200 });
        }
    };
    ctx.window = ctx;
    vm.runInNewContext(src, ctx, { filename: "world-repository.js" });
    const res = plain(await ctx.WorldRepository.ensureNativePrimary({ worlds: [rec("deleted-world")] }));
    assert.equal(res.active, true);
    assert.equal(res.migrated, false);
    assert.deepEqual(writes, []);
});
