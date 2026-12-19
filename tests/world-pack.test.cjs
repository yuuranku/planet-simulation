"use strict";
// 回归：完整世界数据包（encodeFull/decodeFull）——与仓库快照共用编解码核心、城图进包、
// 分块 SHA-256 校验（篡改必须报出块路径）、引用同一性保持。直接载入构建产物，
// 快照核心与数据包模块装进同一沙箱，全程不触存储（serialize/deserialize 无存储依赖）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function loadPack() {
    const sandbox = {
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        crypto: globalThis.crypto,
        Float32Array, Uint8Array, Uint8ClampedArray, Int16Array, Int32Array, Float64Array,
        ArrayBuffer, DataView, Date, Map, Set, WeakMap, JSON, Promise, Error, console, setTimeout, clearTimeout,
        btoa: globalThis.btoa, atob: globalThis.atob
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8"), sandbox, { filename: "world-snapshot.js" });
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-package.js"), "utf8"), sandbox, { filename: "world-package.js" });
    return sandbox;
}

const plain = (v) => JSON.parse(JSON.stringify(v));

function sampleWorld() {
    const shared = { name: "shared", big: new Float32Array(20000), small: new Uint8Array([1, 2, 3]) };
    shared.big[42] = 7.5;
    return {
        K: shared,
        Hy: shared,
        Cl: { temp: [1, 2, 3], when: new Date(1700000000000), big: 9007199254740993n },
        Cv: { hist: { W: 4 } },
        Hc: { Pol: { military: { campaigns: [{ id: "c1" }], effects: [], armies: [{ id: "a1" }] } } },
        generationMs: 123
    };
}

const META = { engineVersion: "1.4.11", rulesVersion: "hv-test", signature: "sig-1" };
const CITIES = [
    { worldId: "w-a", cityId: "city1", record: { schema: "world-atlas-city-layout-v3", plan: { blocks: [1, 2] } } },
    { worldId: "w-a", cityId: "city2", record: { schema: "world-atlas-city-layout-v3", plan: { blocks: [3] } } }
];

const OVERLAYS = {
    people: [{ id: "p1", name: "沈砚" }],
    markers: [{ x: 10, y: 20, n: "起点" }],
    names: { city1: "临渊" },
    customLabels: [{ text: "雾海", pts: [[1, 2], [3, 4]] }],
    evidence: { items: [{ id: "ev1" }], pins: [{ id: "pin1", photo: "photo-9" }] },
    photos: [{ id: "photo-9", blob: new Blob(["fake-jpeg-bytes"]) }]
};

test("数据包往返：引用同一性、大数组、内嵌小数组、日期与 BigInt、军事实体日志、覆盖层全量", async () => {
    const sb = loadPack();
    const WP = sb.WorldPackage;
    assert.equal(typeof WP.encodeFull, "function");
    assert.equal(typeof WP.decodeFull, "function");
    const blob = await WP.encodeFull(sampleWorld(), META, CITIES, sb.WorldSnapshot, OVERLAYS);
    assert.ok(blob instanceof Blob && blob.size > 1000, "包应非空且有实质内容");

    const out = await WP.decodeFull(blob, sb.WorldSnapshot, { engineVersion: "1.4.11" });
    assert.equal(out.world.K, out.world.Hy, "同一引用还原后必须仍是同一对象");
    assert.ok(out.world.K.big instanceof Float32Array);
    assert.equal(out.world.K.big[42], 7.5);
    assert.deepEqual(plain(out.world.K.small), { 0: 1, 1: 2, 2: 3 });
    assert.ok(out.world.Cl.when instanceof Date);
    assert.equal(out.world.Cl.when.getTime(), 1700000000000);
    assert.equal(out.world.Cl.big, 9007199254740993n);
    assert.equal(out.world.generationMs, 123);
    assert.deepEqual(plain(out.world.Hc.Pol.military.campaigns), [], "日志导出时存空占位");
    await sb.WorldSnapshot.history(out.world.Hc.Pol.military);
    assert.deepEqual(plain(out.world.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(out.cityLayouts), CITIES);
    assert.equal(out.manifest.signature, "sig-1");
    assert.deepEqual(plain(out.overlays.people), OVERLAYS.people);
    assert.deepEqual(plain(out.overlays.markers), OVERLAYS.markers);
    assert.deepEqual(plain(out.overlays.names), OVERLAYS.names);
    assert.deepEqual(plain(out.overlays.customLabels), OVERLAYS.customLabels);
    assert.deepEqual(plain(out.overlays.evidence), OVERLAYS.evidence);
    assert.equal(out.overlays.photos.length, 1);
    assert.equal(out.overlays.photos[0].id, "photo-9");
    assert.equal(await out.overlays.photos[0].blob.text(), "fake-jpeg-bytes");
});

test("照片分块被篡改时明确报出块路径；不带覆盖层的包 overlays 为 null", async () => {
    const sb = loadPack();
    const { zipSync, unzipSync } = require("fflate");
    const withPhotos = await sb.WorldPackage.encodeFull(sampleWorld(), META, [], sb.WorldSnapshot, OVERLAYS);
    const files = unzipSync(new Uint8Array(await withPhotos.arrayBuffer()));
    assert.ok(files["photos/0.bin"], "照片应独立成块");
    const tampered = Uint8Array.from(files["photos/0.bin"]);
    tampered[0] ^= 0xff;
    files["photos/0.bin"] = tampered;
    const evil = new Blob([zipSync(files)], { type: "application/zip" });
    await assert.rejects(sb.WorldPackage.decodeFull(evil, sb.WorldSnapshot), /photos\/0\.bin/);

    const bare = await sb.WorldPackage.encodeFull(sampleWorld(), META, [], sb.WorldSnapshot);
    const out = await sb.WorldPackage.decodeFull(bare, sb.WorldSnapshot);
    assert.equal(out.overlays, null);
});

test("分块被篡改时明确报出失败的块路径", async () => {
    const sb = loadPack();
    const { zipSync, unzipSync, strToU8 } = require("fflate");
    const blob = await sb.WorldPackage.encodeFull(sampleWorld(), META, CITIES, sb.WorldSnapshot);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    assert.ok(files["body.json"], "应含正文分块");
    const tampered = Uint8Array.from(files["body.json"]);
    tampered[tampered.length - 1] ^= 0xff;
    files["body.json"] = tampered;
    const evil = new Blob([zipSync(files)], { type: "application/zip" });
    await assert.rejects(
        sb.WorldPackage.decodeFull(evil, sb.WorldSnapshot),
        /body\.json/,
        "校验失败应指出块路径"
    );
});

test("引擎版本不符时拒绝装载；缺少编解码核心时明确报错", async () => {
    const sb = loadPack();
    const blob = await sb.WorldPackage.encodeFull(sampleWorld(), META, [], sb.WorldSnapshot);
    await assert.rejects(
        sb.WorldPackage.decodeFull(blob, sb.WorldSnapshot, { engineVersion: "9.9.9" }),
        /引擎版本/
    );
    await assert.rejects(
        sb.WorldPackage.encodeFull(sampleWorld(), META, [], null),
        /编解码核心未加载/
    );
});
