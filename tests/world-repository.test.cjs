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

function loadRepo() {
    const sandbox = {};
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
            return { ok: false };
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
    assert.deepEqual(nativeDeletes, ["/__planet_data__/blob/" + HASH_B]);

    // 再次清理无孤儿
    const again = plain(await repo.purgeOrphans([w1, w2], { w1: "d-shared" }));
    assert.equal(again.totalCount, 0);
    assert.equal(again.freedBytes, 0);
});
