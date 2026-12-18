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
    const r = rec("x", { nested: [{ h: HASH_A }, HASH_B, "not-a-hash"] }, {
        evidence: { pins: [{ photo: { id: "ph1" } }], blocks: [{ photo: "ph2" }] }
    });
    assert.deepEqual(plain(repo.collectAssetHashes(r)), [HASH_A, HASH_B].sort());
    assert.deepEqual(plain(repo.collectPhotoIds(r)), ["ph1", "ph2"]);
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
