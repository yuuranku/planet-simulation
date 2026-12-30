'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createFakeIndexedDB } = require('./helpers/world-backends.cjs');
const earthFields = require('./helpers/geo-earth.cjs');

const core = path.join(__dirname, '../site/engine/core');
const source = (name) => fs.readFileSync(path.join(core, name), 'utf8');
const db = createFakeIndexedDB();
global.self = global.window = global;
global.indexedDB = db.indexedDB;
global.fetch = undefined;
const worker = source('worker.js');
const imports = JSON.parse(worker.match(/importScripts\(\.\.\.(\[.*?\])\.map/)[1]);
for (const file of ['../app/config.js', ...imports, 'worker.js']) vm.runInThisContext(source(file), { filename: file });

function checkSame(before, after) {
    // 逐字段核对构造器、长度、数组内容，另比较每段实际字节（含特殊浮点值）。
    assert.deepEqual(after, before);
    const compare = (src, dst) => {
        assert.notEqual(typeof src, 'function', '地理快照必须是纯数据');
        if (!src || typeof src !== 'object') return;
        if (ArrayBuffer.isView(src)) {
            assert.equal(dst.constructor, src.constructor);
            assert.deepEqual(
                Buffer.from(dst.buffer, dst.byteOffset, dst.byteLength),
                Buffer.from(src.buffer, src.byteOffset, src.byteLength)
            );
            return;
        }
        for (const k of Object.keys(src)) compare(src[k], dst[k]);
    };
    compare(before, after);
    for (const year of [0, 325, before.pulse.endYear]) {
        assert.deepEqual(GeoSubstrate.pulseAt(after.pulse, year), GeoSubstrate.pulseAt(before.pulse, year));
    }
    if (before.transport?.arcCount)
        for (const m of [1, 4, 7, 10]) {
            assert.equal(
                GeoSubstrate.travelDays(before.transport, 0, 'sail', m),
                GeoSubstrate.travelDays(after.transport, 0, 'sail', m)
            );
        }
}

function request(data) {
    return new Promise((resolve, reject) => {
        TerrainWorkerShim.handle(data, (message) => {
            if (message.type === 'error') reject(new Error(message.stack || message.message));
            if (['ready', 'probe', 'frame', 'creationExport'].includes(message.type)) resolve(message);
        });
    });
}

test('普通世界真实 Worker 生成、懒加载军史、热恢复、单图重摇和失配重算', async () => {
    // 缩小物理半径和格网，保留完整自然、人文、编年及发布链路。
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2 };
    const cfg = {
        ...Config.toCfg(state), radius: 1600, countries: 4, endYear: 1803, era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    const key = Config.encode(state) + '\0engine\0rules|gv=2&gs=4';
    const data = { type: 'generate', cfg, snapshotSignature: key };
    const generated = await request(data);
    const world = TerrainWorkerShim._world();
    const golden = structuredClone(world.Geo);
    assert.equal(generated.info.fromSnapshot, false);
    assert.ok(!generated.info.cacheWarning, generated.info.cacheWarning);
    assert.ok(GeoSubstrate.validateSnapshotGeo(world));
    assert.equal(golden.dynamic.year, cfg.endYear);
    assert.ok(golden.dynamic.erosion.some(v => v > 0));
    assert.ok(golden.transport.arcCount > 0 && golden.regionSummary.regionCount > 0 && golden.rivers.count > 0);
    assert.equal(generated.geo.surface, undefined);
    assert.equal(generated.geo.coarse, undefined);
    assert.equal(generated.Geo, undefined);
    const { economy, snapshots } = world.Hc.Pol.human;
    const last = snapshots.at(-1);
    assert.equal(last.localFood.sampleYear, cfg.endYear);
    let short = 0;
    for (let r = 1; r <= world.Hc.R.nR; r++) {
        const available = economy.foodAfterFort[r] + economy.supply.relief[r];
        assert.equal(last.localFood.demand[r], economy.foodDemand[r]);
        assert.equal(last.localFood.available[r], available);
        short += Math.max(0, economy.foodDemand[r] - available);
    }
    assert.equal(last.food.unmet, short);
    const cell = world.Hc.regionF.findIndex((r, i) => r > 0 && world.P.elev[i] > 0 && economy.land.cultivated[r] > 0);
    assert.ok(cell >= 0);
    const point = { type: 'probe', gx: cell % world.P.W + 0.5, gy: Math.floor(cell / world.P.W) + 0.5 };
    const reading = async (topic) => (await request({ ...point, topic })).data.regionUse;
    const use = await reading('agri');
    assert.ok(use.cultivated > 0 && use.irrigated <= use.cultivated);
    assert.ok(use.wellFraction >= 0 && use.wellFraction <= 1);
    assert.equal(await reading('terrain'), undefined);
    // 编辑器只在整套底图和海陆遮罩到齐后安装。末条不满 64 行也必须和原始整帧完全一致。
    for (const topic of ['terrain', 'culture', 'religion', 'language']) {
        const req = { w: 288, h: 144, pad: 1, surfaceMask: true, x0: 0, y0: 0, s: world.P.W / 288, topic,
            season: 0, aux: { coast: true, elev: true, depth: true, lakes: true, snow: true } };
        const full = await request({ type: 'render', id: 70, req });
        const split = await request({ type: 'render', id: 71, req: { ...req, overview: true } });
        assert.equal(split.preview, false);
        assert.equal(split.mask?.length, req.w * req.h * 4);
        assert.deepEqual(Buffer.from(split.buf), Buffer.from(full.buf), topic + ' 底图');
        assert.deepEqual(Buffer.from(split.mask), Buffer.from(full.mask), topic + ' 海陆遮罩');
    }
    const originalLogs = world.Hc.Pol.military.campaigns;
    assert.ok(originalLogs.length > 0);
    const stored = await WorldSnapshot.read(key);
    assert.ok(stored.P?.elev instanceof Float32Array);
    assert.equal(stored.P.elev, stored.Cv.hist.fineElevation, '高程应只保存一次并保留共享引用');
    const build = Planet.build;
    let builds = 0;
    Planet.build = (...args) => { builds++; return build(...args); };
    let ready;
    try {
        ready = await request(data);
    } finally {
        Planet.build = build;
    }
    assert.equal(builds, 0, '完整的普通世界快照不再重建地形');
    assert.equal(ready.info.fromSnapshot, true, '完整快照必须命中');
    const hot = TerrainWorkerShim._world();
    assert.equal(typeof hot.Cv.hist.gdist, 'function');
    assert.equal(hot.P.upsample, Planet.upsample);
    assert.equal(hot.P.downsample, Planet.downsample);
    assert.deepEqual(hot.P, world.P);
    assert.equal(hot.Cl.Ts, null);
    for (const key of ['land', 'water', 'supply']) {
        assert.deepEqual(hot.Hc.Pol.human.economy[key], economy[key]);
    }
    assert.deepEqual(await reading('veg'), use);
    assert.deepEqual(await reading('basin'), use);
    assert.deepEqual(hot.Hc.Pol.human.snapshots.at(-1).localFood, last.localFood);
    checkSame(golden, hot.Geo);
    const mil = hot.Hc.Pol.military;
    assert.equal(mil.campaigns.length, 0);
    await WorldSnapshot.history(mil);
    assert.deepEqual(mil.campaigns, JSON.parse(JSON.stringify(originalLogs)));
    assert.equal(WorldSnapshot.history(mil), null);

    // 单项重摇也只有在回执成功复制后才能切图，包括已经重摇过的专题。
    function failPublish(topic, count) {
        const request = { type: 'soloReroll', topic, count, cfg: { ...cfg, soloRolls: { [topic]: count } } };
        const prevCfg = hot.cfg, prevOverlay = hot._soloGeoOverlay, prevMs = hot.generationMs;
        const prevDensity = hot.Cv.popDensity, prevBackup = hot._soloBackup;
        let failure;
        TerrainWorkerShim.handle(request, (msg) => {
            if (msg.type === 'ready') throw new DOMException('专题地图无法复制', 'DataCloneError');
            if (msg.type === 'error') failure = msg;
        });
        assert.equal(failure.requestType, 'soloReroll');
        assert.match(failure.message, /专题地图无法复制/);
        assert.ok(hot.cfg === prevCfg);
        assert.ok(hot._soloGeoOverlay === prevOverlay);
        assert.equal(hot.generationMs, prevMs);
        assert.ok(hot.Cv.popDensity === prevDensity);
        assert.ok(hot._soloBackup === prevBackup);
    }
    failPublish('geology', 1);
    failPublish('pop', 1);
    await request({ type: 'soloReroll', topic: 'pop', count: 1, cfg: { ...cfg, soloRolls: { pop: 1 } } });
    failPublish('pop', 2);
    await request({ type: 'soloReroll', topic: 'pop', count: 0, cfg });

    for (const topic of ['geology', 'plates', 'hazard']) {
        await request({ type: 'soloReroll', topic, count: 1, cfg: { ...cfg, soloRolls: { [topic]: 1 } } });
        const rolled = TerrainWorkerShim._world();
        assert.ok(rolled._soloGeoOverlay);
        checkSame(golden, rolled.Geo);
        assert.equal(rolled.P, hot.P);
    }
    const row = await WorldSnapshot.read(key);
    assert.ok(row && !row._soloGeoOverlay);
    const check = (w) => GeoSubstrate.validateSnapshotGeo({ ...row, P: hot.P, cfg, ...w });
    assert.ok(check({}));
    assert.equal(check({ Geo: undefined }), false);
    assert.equal(check({ Geo: { ...row.Geo, dynamic: null } }), false);
    const summary = row.Geo.regionSummary;
    assert.deepEqual(summary.drinkingFlow, golden.regionSummary.drinkingFlow);
    assert.deepEqual(summary.drinkingAccess, golden.regionSummary.drinkingAccess);
    for (const invalid of [
        { drinkingAccess: undefined },
        { drinkingAccess: summary.drinkingAccess.map(() => 2) },
        { drinkingFlow: summary.drinkingFlow.slice(1) },
        { drinkingFlow: summary.drinkingFlow.map(() => NaN) }
    ]) assert.equal(check({ Geo: { ...row.Geo, regionSummary: { ...summary, ...invalid } } }), false);
    for (const invalid of [{ year: 0 }, { erosion: new Float32Array(1) }, { salinization: golden.dynamic.salinization.map(() => NaN) }])
        assert.equal(check({ Geo: { ...row.Geo, dynamic: { ...golden.dynamic, ...invalid } } }), false);
    assert.equal(check({ Geo: { ...row.Geo, schemaVersion: 9 } }), false);
    assert.equal(check({ Geo: { ...row.Geo, pulse: { ...row.Geo.pulse, endYear: 1840 } } }), false);
    assert.equal(check({ cfg: { ...cfg, geoV: 1 } }), false);
    assert.equal(check({ Geo: { ...row.Geo, identity: { ...row.Geo.identity, W: 132 } } }), false);
    assert.equal(check({ Hc: { ...row.Hc, R: { ...row.Hc.R, nR: row.Hc.R.nR + 1 } } }), false);
    const broken = structuredClone(row.Geo);
    broken.coarse.iceMonthMask = new Uint8Array(broken.coarse.iceMonthMask.length);
    assert.equal(check({ Geo: broken }), false);
    const hy = { ...row.Hy, rivers: { ...row.Hy.rivers, offs: row.Hy.rivers.offs.slice() } };
    hy.rivers.offs[1] = 0;
    assert.equal(check({ Hy: hy }), false);
    const t = { ...row.Geo.transport, toRegion: row.Geo.transport.toRegion.slice() };
    t.toRegion[0] = row.Hc.R.nR + 1;
    assert.equal(check({ Geo: { ...row.Geo, transport: t } }), false);
    // 通过真正的存储路径写入可正常解压但数组长度不符的快照，确认 Worker 丢弃且修复。
    const plate = row.P.plate;
    row.P.plate = plate.slice(1);
    await WorldSnapshot.save(key, row, undefined, { includeTerrain: true });
    const rebuilt = await request(data);
    assert.equal(rebuilt.info.fromSnapshot, true);
    assert.deepEqual(TerrainWorkerShim._world().P, world.P, '地形数组截断时只重建地形');
    row.P.plate = plate;
    row.Geo.surface.rockDisplay = row.Geo.surface.rockDisplay.slice(1);
    row.P.elev[0] = 1234567;
    await WorldSnapshot.save(key, row, undefined, { includeTerrain: true });
    const fallback = await request(data);
    assert.equal(fallback.info.fromSnapshot, false);
    assert.deepEqual(TerrainWorkerShim._world().P, world.P, '地理不合格时整次重算不得沿用缓存地形');
    checkSame(golden, TerrainWorkerShim._world().Geo);
    const repaired = await WorldSnapshot.read(key);
    assert.ok(check(repaired));
    checkSame(golden, repaired.Geo);
});

test('内置地球实测格网的纯地理根经 EarthCache 与压缩分块无损恢复，旧正文隔离', async () => {
    const fields = earthFields();
    const cfg = { seed: 6371, radius: 6371, endYear: 4723, geoV: 2 };
    const key = 'earth-personal|gv=2&gs=4:earth';
    // 本项隔离地理快照，完整河段和历史拓扑由上一项真实 Worker 覆盖。
    fields.Hy.rivers = {
        offs: Int32Array.of(0),
        cells: new Int32Array(),
        pts: new Float32Array(),
        stems: [],
        outlets: new Int32Array(),
        tiers: new Uint8Array(),
        ends: new Uint8Array()
    };
    const Geo = GeoSubstrate.buildWorldGeo(fields, cfg);
    const military = { campaigns: [{ id: 12 }], effects: [{ event: 307 }], armies: [] };
    const world = { ...fields, cfg, Geo, Hc: { Pol: { military } } };
    assert.ok(GeoSubstrate.validateSnapshotGeo(world));
    await EarthCache.save(key, world);
    const raw = db.readStore('planet-world-snapshots-v1', 'snapshots').get(key);
    assert.equal(raw.body.geoSchema, Geo.schemaVersion);
    raw.body.geoSchema = 2;
    assert.equal(await WorldSnapshot.read(key), null);
    raw.body.geoSchema = Geo.schemaVersion;
    const index = raw.body.Geo.surface.rockDisplay.worldArray;
    const part = raw.packed[index];
    assert.equal(part.type, 'Uint8Array');
    assert.ok(part.bytes.size < Geo.surface.rockDisplay.byteLength);
    assert.deepEqual(Array.from(new Uint8Array(await part.bytes.slice(0, 2).arrayBuffer())), [31, 139]);
    const back = await EarthCache.read(key);
    assert.ok(GeoSubstrate.validateSnapshotGeo({ ...back, P: fields.P, cfg }));
    checkSame(Geo, back.Geo);
    const logs = back.Hc.Pol.military;
    assert.deepEqual(logs.campaigns, []);
    await EarthCache.history(logs);
    assert.deepEqual(logs, military);
    await WorldSnapshot.save(key, { K: fields.K, Cl: {}, Hy: {} });
    assert.equal(await EarthCache.read(key), null);
});

test('编辑世界重新推演历史后按底稿复用完整快照，改稿后必须重新推演', async () => {
    const seed = 6060;
    const doc = Creation.newDoc({ W: 64, H: 32, seed });
    for (let i = 0; i < doc.terrain.length; i++) {
        const d = Math.hypot((i % 64 - 32) / 22, (Math.floor(i / 64) - 16) / 10);
        if (d < 0.95) doc.terrain[i] = Math.round(180 + (1 - d) * 1400);
    }
    doc.modes.terrain = 'manual';
    Creation.ensureHuman(doc);
    const terrainRaster = Creation.heightmap(doc);
    const terrainInput = Creation.heightmapManifest(terrainRaster, { hash: 'a'.repeat(64), mime: 'image/png', byteLength: 2048 });
    const state = { ...Config.defaults(), seed, res: 128, gv: 2 };
    const cfg = {
        ...Config.toCfg(state), terrainInput, radius: 1600, countries: 6, endYear: 1803, era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    const key = Config.encode(state) + '\0engine\0rules|gv=2&gs=4|creation=';
    const input = () => ({
        type: 'generate', cfg, terrainRaster, creation: Creation.engineInput(doc),
        creationFull: Creation.engineInput(doc, { current: true }), snapshotSignature: key + 'a'.repeat(64)
    });
    const first = await request(input());
    assert.equal(first.info.fromSnapshot, false);
    assert.ok(!first.info.cacheWarning, first.info.cacheWarning);
    const cold = TerrainWorkerShim._world();
    assert.ok(cold.Cv.cities.length && cold.Cv.countries.length);
    const hot = await request(input());
    assert.equal(hot.info.fromSnapshot, true);
    const restored = TerrainWorkerShim._world();
    checkSame(cold.Geo, restored.Geo);
    assert.deepEqual(restored.P.elev, cold.P.elev);
    for (const key of ['cities', 'countries', 'provinces', 'wonders', 'naturals', 'works', 'roads']) {
        assert.deepEqual(restored.Cv[key], cold.Cv[key], key);
    }
    assert.deepEqual(restored.Hc.Pol.human.snapshots.at(-1), cold.Hc.Pol.human.snapshots.at(-1));
    const cell = cold.P.elev.findIndex((h) => h > 0);
    Creation.editGeo(doc, { tool: 'rock', cells: [cell], value: 6 });
    const changed = await request({ ...input(), snapshotSignature: key + 'b'.repeat(64) });
    assert.equal(changed.info.fromSnapshot, false);
    assert.ok(!changed.info.cacheWarning, changed.info.cacheWarning);
    assert.equal(TerrainWorkerShim._world().Geo.rev, doc.geoEditMeta.rev);
});

test('局部应用两次后只复用历史，按新国名重放，重开与未命中重算一致', async () => {
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2 };
    const cfg = {
        ...Config.toCfg(state), radius: 1600, countries: 4, endYear: 1803, era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    let key = Config.encode(state) + '\0engine\0rules|gv=2&gs=4|local';
    const generate = (snapshotSignature, current) => request({ type: 'generate', cfg, current, snapshotSignature });
    assert.equal((await generate(key)).info.fromSnapshot, false);
    const raw = (await request({ type: 'creationExport' })).data;
    const doc = Creation.newDoc({ W: raw.W, H: raw.H, seed: state.seed });
    doc.terrain.set(raw.elev);
    doc.modes.terrain = 'auto';
    const ctx = vm.createContext({
        Creation, Config, GeoAtlas, Hydro, Render, structuredClone, console, Float32Array, Int32Array, Uint8Array, Uint16Array,
        requestAnimationFrame: () => 1, setTimeout: () => 1, clearTimeout() {}, matchMedia: () => ({ matches: false }),
        AtlasViewport: { android: false, compactLandscape: { matches: false } }
    });
    ctx.window = ctx.self = ctx;
    vm.runInContext(source('../app/creation-studio.js').replace('G.Studio =', 'G.importHuman = importHuman; G.Studio ='), ctx);
    ctx.importHuman(doc, raw, 'auto');
    Creation.bindCityAffiliations(doc, raw);
    const original = doc.countries[0].name;
    let current;
    for (const name of ['朝海王国', '林川公国']) {
        doc.countries[0].name = name;
        current = Creation.engineInput(Creation.unpack(Creation.pack(doc, raw.full, raw.lakes)), { current: true });
        const nextKey = name + '\0engine\0rules|gv=2&gs=4|local|pre-edit=1';
        assert.equal(await WorldSnapshot.copyHistory(key, nextKey), true);
        const result = await generate(nextKey, current);
        assert.equal(result.info.fromSnapshot, true);
        assert.equal(TerrainWorkerShim._world().Cv.countries[0].name, name);
        assert.equal((await WorldSnapshot.read(nextKey)).Cv.countries[0].name, original);
        key = nextKey;
    }
    const hot = (await request({ type: 'creationExport' })).data;
    assert.equal((await generate(undefined, current)).info.fromSnapshot, false);
    assert.deepEqual((await request({ type: 'creationExport' })).data, hot);
    assert.equal((await generate(key)).info.fromSnapshot, false, '未提供编辑稿时不可直接加载应用前历史');
    assert.equal(TerrainWorkerShim._world().Cv.countries[0].name, original);
});
