'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const png = require('fast-png');
const { loadEngine } = require('./helpers/geo-run.cjs');

global.indexedDB = require('fake-indexeddb').indexedDB;
global.fetch = undefined;
loadEngine();

const main = fs.readFileSync(path.join(__dirname, '../site/engine/app/main.js'), 'utf8');
const signature = vm.runInNewContext(
    main.slice(main.indexOf('const POLITY_CACHE_MAIN'), main.indexOf('async function generate(')) +
        '\nsnapshotSignatureFor',
    { G: { Config, HumanRules }, VER: Config.VERSION }
);

function heightmap(center) {
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 6060 });
    for (let i = 0; i < doc.terrain.length; i++) {
        const d = Math.hypot(((i % 64) - center) / 22, (Math.floor(i / 64) - 16) / 10);
        if (d < 0.95) doc.terrain[i] = Math.round(180 + (1 - d) * 1400);
    }
    doc.modes.terrain = 'manual';
    const hm = Creation.heightmap(doc);
    const data = new Uint16Array(hm.gray.length * 4);
    hm.gray.forEach((g, i) => data.set([g, g, g, 65535], i * 4));
    const bytes = png.encode({ width: hm.width, height: hm.height, depth: 16, channels: 4, data });
    const terrainInput = Creation.heightmapManifest(hm, {
        hash: createHash('sha256').update(bytes).digest('hex'),
        name: 'terrain.png',
        mime: 'image/png',
        byteLength: bytes.length
    });
    const terrainRaster = TerrainImport.decodePixels(png.decode(bytes).data, terrainInput);
    const state = { ...Config.defaults(), seed: doc.seed, res: 128, terrainInput };
    const cfg = {
        ...Config.toCfg(state),
        radius: 1600,
        countries: 6,
        endYear: 1803,
        era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    return { state, cfg, terrainRaster };
}

let id = 0;
async function generate({ state, cfg, terrainRaster }) {
    const snapshotSignature = signature(state, cfg, true);
    const input = structuredClone({ type: 'generate', id: ++id, cfg, terrainRaster, snapshotSignature });
    const result = await new Promise((resolve, reject) => {
        const stages = [];
        TerrainWorkerShim.handle(input, (msg) => {
            if (msg.type === 'progress') stages.push(msg.stage);
            if (msg.type === 'error') reject(new Error(msg.stack || msg.message));
            if (msg.type === 'ready') resolve({ info: msg.info, stages });
        });
    });
    return { ...result, world: TerrainWorkerShim._world() };
}

test('单独导入的高度图能热开，改图或调校后按完整存档键隔离历史', async () => {
    const a = heightmap(32);
    const b = heightmap(38);
    const key = signature(a.state, a.cfg, true);
    assert.ok(key.startsWith(Config.encode(a.state) + '\0'));
    assert.notEqual(key, signature(b.state, b.cfg, true));
    const calibrated = {
        ...a.state,
        terrainInput: { ...a.state.terrainInput, seaGray: a.state.terrainInput.seaGray + 1 }
    };
    assert.notEqual(signature(calibrated, Config.toCfg(calibrated), true), key);
    assert.notEqual(signature(a.state, { ...a.cfg, histV: a.cfg.histV + 1 }, true), key);
    assert.throws(
        () => Config.toCfg({ ...a.state, terrainInput: { ...a.state.terrainInput, version: 999 } }),
        /地图输入版本/
    );
    assert.equal(signature(a.state, a.cfg), undefined, '地形来自附件，不能把历史缓存当完整包');
    assert.equal(signature({ ...a.state, humanEdit: { partial: true } }, a.cfg, true), undefined);
    assert.equal(signature({ ...a.state, humanEdit: { rev: 1 } }, a.cfg, true), undefined);

    const first = await generate(a);
    const hot = await generate(a);
    const other = await generate(b);
    const back = await generate(a);
    assert.equal(first.info.hasHistory, true);
    assert.equal(first.info.fromSnapshot, false);
    assert.ok(!first.info.cacheWarning, first.info.cacheWarning);
    assert.ok(first.world.Cv.cities.length && first.world.Cv.countries.length);
    assert.equal(hot.info.fromSnapshot, true);
    assert.ok(!hot.stages.some((s) => s.startsWith('历史')));
    assert.equal(other.info.fromSnapshot, false);
    assert.notDeepEqual(other.world.P.elev, first.world.P.elev);
    assert.equal(back.info.fromSnapshot, true);
    assert.equal((await WorldSnapshot.read(key)).P, undefined);
    assert.equal(back.info.terrain.sourceHash, a.state.terrainInput.asset.hash);
    assert.deepEqual(back.world.P.elev, first.world.P.elev);
    assert.deepEqual(hot.world.P.elev, first.world.P.elev);
    assert.deepEqual(hot.world.Geo, first.world.Geo);
    for (const field of ['cities', 'countries', 'provinces', 'wonders', 'naturals', 'works', 'roads'])
        assert.deepEqual(hot.world.Cv[field], first.world.Cv[field], field);
    assert.deepEqual(hot.world.Hc.Pol.human.snapshots.at(-1), first.world.Hc.Pol.human.snapshots.at(-1));
    const logs = hot.world.Hc.Pol.military;
    assert.ok(first.world.Hc.Pol.military.campaigns.length > 0);
    assert.equal(logs.campaigns.length, 0);
    await WorldSnapshot.history(logs);
    assert.deepEqual(logs.campaigns, JSON.parse(JSON.stringify(first.world.Hc.Pol.military.campaigns)));
});
