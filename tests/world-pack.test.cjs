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
        Blob: globalThis.Blob, TextDecoder, TextEncoder,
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
    { worldId: "planet-k-test", cityId: "city1", record: { schema: "world-atlas-city-layout-v3", plan: { blocks: [1, 2] } } },
    { worldId: "planet-k-test", cityId: "city2", record: { schema: "world-atlas-city-layout-v3", plan: { blocks: [3] } } }
];

const OVERLAYS = {
    people: [{ id: "p1", name: "沈砚" }],
    markers: [{ x: 10, y: 20, n: "起点" }],
    names: { "city:1": "临渊" },
    customLabels: [{ text: "雾海", pts: [[1, 2], [3, 4]] }],
    evidence: { items: [{ id: "ev1" }], pins: [{ id: "pin1", photo: "photo-9" }] },
    photos: [{ id: "photo-9", blob: new Blob(["fake-jpeg-bytes"]) }]
};

test("数据包往返：引用同一性、大数组、内嵌小数组、日期与 BigInt、军事实体日志、覆盖层全量", async () => {
    const sb = loadPack();
    const WP = sb.WorldPackage;
    const labels = Array(501).fill(OVERLAYS.customLabels[0]);
    await assert.rejects(WP.encodeFull(sampleWorld(),META,CITIES,sb.WorldSnapshot,{...OVERLAYS,customLabels:labels}),/500/);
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

test("完整数据包扩展：state、记录元数据、附带原图资产、photo.mime 与坏块校验", async () => {
    const sb = loadPack();
    const { zipSync, unzipSync } = require("fflate");
    const crypto = require("node:crypto");
    const assetBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const assetHash = crypto.createHash("sha256").update(assetBytes).digest("hex");
    const state = { seed: 424242, grid: "small", earthReference: false };
    const progressLog = [];
    const blob = await sb.WorldPackage.encodeFull(
        sampleWorld(),
        {
            ...META,
            state,
            name: "苍梧测试星",
            summary: "12 国 · 40 省",
            created: 1730000000000,
            ms: 2345,
            builtin: false,
            worldKey: "k-test",
            assets: [{ hash: assetHash, mime: "image/png", blob: new Blob([assetBytes], { type: "image/png" }) }],
            onProgress: (stage, f) => progressLog.push({ stage, f })
        },
        CITIES,
        sb.WorldSnapshot,
        {
            ...OVERLAYS,
            photos: [{ id: "photo-9", mime: "image/webp", blob: new Blob(["RIFF1234WEBPbody"], { type: "image/webp" }) }]
        }
    );
    assert.ok(progressLog.length >= 3, "打包应回调多段进度");
    assert.equal(progressLog[progressLog.length - 1].f, 1);

    const out = await sb.WorldPackage.decodeFull(blob, sb.WorldSnapshot, {
        engineVersion: META.engineVersion,
        rulesVersion: META.rulesVersion
    });
    assert.deepEqual(plain(out.state), state);
    assert.equal(out.record.name, "苍梧测试星");
    assert.equal(out.record.summary, "12 国 · 40 省");
    assert.equal(out.record.ms, 2345);
    assert.equal(out.assets.length, 1);
    assert.equal(out.assets[0].hash, assetHash);
    assert.equal(out.assets[0].mime, "image/png");
    assert.deepEqual(Array.from(new Uint8Array(await out.assets[0].blob.arrayBuffer())), Array.from(assetBytes));
    assert.equal(out.overlays.photos[0].mime, "image/webp");

    // 篡改 state.json 与附带资产必须精准报出块路径
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    assert.ok(files["state.json"]);
    assert.ok(files[`assets/${assetHash}.bin`]);
    const evilStateFiles = { ...files, "state.json": Uint8Array.from(files["state.json"]) };
    evilStateFiles["state.json"][0] ^= 0x20;
    await assert.rejects(
        sb.WorldPackage.decodeFull(new Blob([zipSync(evilStateFiles)]), sb.WorldSnapshot),
        /state\.json/
    );
    const evilAssetFiles = { ...files, [`assets/${assetHash}.bin`]: Uint8Array.from(files[`assets/${assetHash}.bin`]) };
    evilAssetFiles[`assets/${assetHash}.bin`][0] ^= 0xff;
    await assert.rejects(
        sb.WorldPackage.decodeFull(new Blob([zipSync(evilAssetFiles)]), sb.WorldSnapshot),
        new RegExp(`assets/${assetHash}\\.bin`)
    );
});

test("includeTerrain 含地形对象 P 与单图重摇字段往返（函数安全剥离、大数组无损）", async () => {
    const sb = loadPack();
    const w = sampleWorld();
    const elev = new Float32Array(20000);
    elev[100] = 3210.5;
    w.P = {
        W: 200,
        H: 100,
        elev,
        maxE: 3210.5,
        minE: -4200,
        upsample: () => {},
        downsample: () => {}
    };
    w.soloSoil = { type: new Uint8Array([1, 2, 3]) };
    w.geoEdits = { geoEditMeta: { rev: 3 }, geoRockVal: new Uint8Array([4, 2]) };
    w._soloGeoOverlay = { P: w.P, plateNames: ["East"], hazard: new Float32Array([0.25]) };
    w.cultureTheme = { cultures: [{ name: "云梦" }] };

    const blob = await sb.WorldPackage.encodeFull(w, { ...META, includeTerrain: true }, [], sb.WorldSnapshot);
    const out = await sb.WorldPackage.decodeFull(blob, sb.WorldSnapshot, { engineVersion: META.engineVersion });
    assert.ok(out.world.P, "开启 includeTerrain 后必须保留 P");
    assert.equal(out.world.P.W, 200);
    assert.equal(out.world.P.H, 100);
    assert.ok(out.world.P.elev instanceof Float32Array);
    assert.equal(out.world.P.elev[100], 3210.5);
    assert.equal(out.world.geoEdits.geoEditMeta.rev, 3);
    assert.deepEqual(Array.from(out.world.geoEdits.geoRockVal), [4, 2]);
    assert.equal(out.world._soloGeoOverlay.P, out.world.P);
    assert.equal(out.world._soloGeoOverlay.plateNames[0], "East");
    assert.equal(out.world._soloGeoOverlay.hazard[0], 0.25);
    assert.equal(out.world.P.upsample, undefined, "函数字段应被安全剥离，由装载侧重绑");
    assert.deepEqual(plain(out.world.cultureTheme), { cultures: [{ name: "云梦" }] });
});

test("回归：未展开懒加载军事日志的世界直接导出数据包不丢失战役与部队", async () => {
    const sb = loadPack();
    const firstPack = await sb.WorldPackage.encodeFull(sampleWorld(), META, [], sb.WorldSnapshot);
    const loaded = await sb.WorldPackage.decodeFull(firstPack, sb.WorldSnapshot);
    // 此时军事日志处于懒加载状态，mil.campaigns 仍是空占位 []
    assert.deepEqual(plain(loaded.world.Hc.Pol.military.campaigns), []);

    // 不展开历史面板，直接对 loaded.world 二次导出数据包
    const secondPack = await sb.WorldPackage.encodeFull(loaded.world, META, [], sb.WorldSnapshot);
    const reloaded = await sb.WorldPackage.decodeFull(secondPack, sb.WorldSnapshot);
    await sb.WorldSnapshot.history(reloaded.world.Hc.Pol.military);
    assert.deepEqual(plain(reloaded.world.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(reloaded.world.Hc.Pol.military.armies), [{ id: "a1" }]);
});

test("peekSchema 极速分流数据包与旧配方包；规则版本不符时拒绝装载", async () => {
    const sb = loadPack();
    const { zipSync, strToU8 } = require("fflate");
    const packBlob = await sb.WorldPackage.encodeFull(sampleWorld(), META, [], sb.WorldSnapshot);
    assert.equal(await sb.WorldPackage.peekSchema(packBlob), "planet-world-pack");

    // 模拟一个大于 64 KiB 的旧配方包 ZIP，验证尾读中央目录分流准确
    const bigPayload = new Uint8Array(90000);
    bigPayload[0] = 42;
    const recipeZip = new Blob([zipSync({
        "world.json": strToU8(JSON.stringify({ schema: "planet-forge-world", format: 5 })),
        "assets/0000000000000000000000000000000000000000000000000000000000000000.bin": [bigPayload, { level: 0 }]
    })]);
    assert.equal(await sb.WorldPackage.peekSchema(recipeZip), "planet-forge-world");
    assert.equal(await sb.WorldPackage.peekSchema(new Blob(["not-a-zip"])), null);

    await assert.rejects(
        sb.WorldPackage.decodeFull(packBlob, sb.WorldSnapshot, { engineVersion: META.engineVersion, rulesVersion: "other-rules" }),
        /规则版本/
    );
});

test("回归：大条目数（3000 分块）数据包采用零递归迭代解包，不触发 Worker 调用栈溢出", async () => {
    const sb = loadPack();
    const w = sampleWorld();
    // 构造 3000 个军事日志分块（192000 条极简效果记录 / 64 或大量战役分块），超过 Web Worker 调用栈递归上限
    w.Hc.Pol.military.campaigns = Array.from({ length: 192000 }, (_, i) => i);
    const blob = await sb.WorldPackage.encodeFull(w, META, [], sb.WorldSnapshot);
    const out = await sb.WorldPackage.decodeFull(blob, sb.WorldSnapshot, { engineVersion: META.engineVersion });
    assert.ok(out.manifest.chunks.length >= 3000, `应有 >=3000 个分块，实际 ${out.manifest.chunks.length}`);
    await sb.WorldSnapshot.history(out.world.Hc.Pol.military);
    assert.equal(out.world.Hc.Pol.military.campaigns.length, 192000);
    assert.equal(out.world.Hc.Pol.military.campaigns[191999], 191999);
});

test("预判仅加载清单与状态，完整包状态损坏时在反序列化前拒绝", async () => {
    const { WorldPackage, WorldSnapshot } = loadPack();
    const { unzipSync, strToU8 } = require("fflate");
    const state = { codeMount: { codeKey: "a".repeat(64), packages: [] } };
    const file = await WorldPackage.encodeFull({ ...sampleWorld(), cfg: { codeKey: state.codeMount.codeKey } }, { ...META, state, worldKey: "key", builtin: false }, [], WorldSnapshot);
    const wrapped = { size: file.size, slice: (...args) => file.slice(...args),
        arrayBuffer: () => assert.fail("预判不得整包展开") };
    const info = await WorldPackage.inspectWorldFile(wrapped);
    assert.equal(info.schema, "planet-world-pack");
    assert.equal(info.state.codeMount.codeKey, state.codeMount.codeKey);
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
    entries["state.json"] = strToU8("{}");
    await assert.rejects(WorldPackage.inspectWorldFile(new Blob([WorldPackage.zipModFiles(entries)])), /状态项/);
});

test("普通存档等待异步组合判定，拒绝时零资源写入", async () => {
    const { WorldPackage } = loadPack();
    const { strToU8 } = require("fflate");
    const world = { schema: "planet-forge-world", format: 5, engineVersion: "1", rulesVersion: "2",
        state: { codeMount: {} }, people: [], markers: [], resources: [] };
    const file = new Blob([WorldPackage.zipModFiles({"world.json":strToU8(JSON.stringify(world))})]);
    let writes = 0;
    const options = {engineVersion:"1",rulesVersion:"2",validatePeople(){},assets:{put(){writes++;}}};
    await assert.rejects(WorldPackage.decode(file, options), /状态校验/);
    await assert.rejects(WorldPackage.decode(file, {...options, async validateState(){
        await Promise.resolve();
        throw Error("组合不符");
    }}), /组合不符/);
    assert.equal(writes, 0);
});

test("超过 32 MiB 的普通世界清单通过预判和解码", async () => {
    const { WorldPackage } = loadPack();
    const { zipSync, strToU8 } = require("fflate");
    const names = {};
    const value = "x".repeat(1000);
    for (let i = 0; i < 35000; i++) names["city:" + i] = value;
    const world = {schema:"planet-forge-world", format:5, engineVersion:"1", rulesVersion:"2",
        state:{seed:123}, names, people:[], markers:[], resources:[]};
    const bytes = strToU8(JSON.stringify(world));
    assert.ok(bytes.length > 32 * 1024 * 1024);
    const file = new Blob([zipSync({"world.json": bytes},{level:1})]);
    assert.equal((await WorldPackage.inspectWorldFile(file)).state.seed,123);
    const decoded = await WorldPackage.decode(file,{engineVersion:"1",rulesVersion:"2",validateState(){},validatePeople(){},assets:{}});
    assert.equal(Object.keys(decoded.names).length,35000);
});

test("完整包拒绝错配的城图、签名、世界键、地球槽和重复照片", async () => {
    const { WorldPackage, WorldSnapshot } = loadPack();
    const { unzipSync, strToU8, strFromU8 } = require("fflate");
    const codeKey = "a".repeat(64);
    const state = {seed:123, codeMount:{codeKey,packages:[]}};
    const file = await WorldPackage.encodeFull({...sampleWorld(),cfg:{codeKey,seed:123}},
        {...META,state,worldKey:"k-test",builtin:false}, CITIES, WorldSnapshot, OVERLAYS);
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const raw = strFromU8(entries["manifest.json"]);
    for (const [change, pattern] of [
        [m => m.cityLayouts[0].worldId = "other", /城图布局/],
        [m => m.signature = "other", /代码快照/],
        [m => m.record.worldKey = "other", /代码快照/],
        [m => m.record.builtin = true, /地球存档类型/],
        [m => m.overlays.photos.push(m.overlays.photos[0]), /照片编号/]
    ]) {
        const m = JSON.parse(raw);
        change(m);
        entries["manifest.json"] = strToU8(JSON.stringify(m));
        await assert.rejects(WorldPackage.decodeFull(new Blob([WorldPackage.zipModFiles(entries)]), WorldSnapshot),pattern);
    }
});

test("完整包在装载前拒绝缺失图纸、缺失照片及非法覆盖层", async () => {
    const { WorldPackage, WorldSnapshot } = loadPack();
    const asset = {hash:"7".repeat(64),mime:"image/png",byteLength:10};
    for (const [state, layers, expected] of [
        [{terrainInput:{asset}}, OVERLAYS, /缺少匹配的世界资源/],
        [{}, {...OVERLAYS, evidence:{items:[{photo:{id:"missing"}}]}}, /缺少照片/],
        [{}, {...OVERLAYS, markers:[{x:"1", y:1, n:"bad"}]}, /地图标记无效/]
    ]) {
        const file = await WorldPackage.encodeFull(sampleWorld(), {...META,state,worldKey:"k-test",builtin:false}, [], WorldSnapshot, layers);
        await assert.rejects(WorldPackage.decodeFull(file, WorldSnapshot), expected);
    }
});
