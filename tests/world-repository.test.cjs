"use strict";
// 回归：统一世界仓库纯逻辑——稳定编号分组、删除计划的引用感知（共享资源保留、专属资源回收）。
// 直接载入构建产物 world-repository.js（纯函数不触 IndexedDB），窗口桩只提供空全局。
const assert = require("node:assert/strict");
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
    const sandbox = { ...extraGlobals };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox, { filename: "world-repository.js" });
    return sandbox.WorldRepository;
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
    const r = rec("x", { nested: [{ h: HASH_A }, HASH_B, "not-a-hash"] }, {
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
