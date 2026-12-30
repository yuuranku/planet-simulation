'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const { loadEngine } = require('./helpers/geo-run.cjs');

global.indexedDB = require('fake-indexeddb').indexedDB;
global.fetch = undefined;
loadEngine();
const studio = fs.readFileSync(path.join(__dirname, '../site/engine/app/creation-studio.js'), 'utf8');
vm.runInThisContext(studio.replace('G.Studio = {', 'G.Studio = { importHuman,'));

let sequence = 0;
function request(type, fields = {}) {
    return new Promise((resolve, reject) => {
        TerrainWorkerShim.handle({ type, id: ++sequence, ...structuredClone(fields) }, (message) => {
            if (message.type === 'error') reject(new Error(message.stack || message.message));
            if (message.type === type || (type === 'generate' && message.type === 'ready')) resolve(message);
        });
    });
}

test('程序地形跨预览、应用、快照重开和完整重算时河口与城址一致，切入空白稿时恢复画定海岸', async (t) => {
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2 };
    const cfg = {
        ...Config.toCfg(state),
        radius: 1600,
        countries: 4,
        endYear: 1803,
        era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    const fromSignature = Config.encode(state) + '\0engine\0rules|gv=2&gs=4';
    const signature = '山地编辑\0engine\0rules|gv=2&gs=4|pre-edit=1';
    await request('generate', { cfg, snapshotSignature: fromSignature });
    const original = TerrainWorkerShim._world();
    const raw = (await request('creationExport')).data;
    const doc = Creation.newDoc({ W: raw.W, H: raw.H, seed: raw.seed, radius: raw.radius });
    doc.terrain.set(raw.elev);
    doc.modes.terrain = 'auto';
    Studio.importHuman(doc, raw, 'auto');
    Creation.bindCityAffiliations(doc, raw);
    assert.equal(Noise.coastVersionOf(), 2);

    // 两种来源的改稿都不是原图，二次请求只有 natureKey 与 current=false。
    const score = Society.provinceSeatScores;
    let version;
    t.mock.method(Society, 'provinceSeatScores', (...args) => {
        version = Noise.coastVersionOf();
        return score(...args);
    });
    async function preview(payload, expected) {
        version = undefined;
        const result = await request('creationNature', { cfg, bindNature: true, ...payload });
        assert.equal(version, expected);
        assert.equal(Noise.coastVersionOf(), 2);
        return result;
    }
    const blank = await preview({ heightmap: Creation.heightmap(doc) }, 1);
    assert.equal(blank.natureRef.current, false);
    await preview({ natureKey: blank.natureRef.key, useCurrentNature: false }, 1);
    await assert.rejects(request('creationNature', { cfg, heightmap: {} }), /缺少完整物理高程/);
    assert.equal(Noise.coastVersionOf(), 2);
    await preview({ useCurrentNature: true, referenceElev: raw.full }, 2);

    const center = doc.terrain.findIndex((v, i) => v > 350 && i > 0);
    assert.ok(center >= 0);
    for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
            const cell = center + y * doc.W + x;
            if (doc.terrain[cell] > 0) doc.terrain[cell] += 1000;
        }
    }
    const terrain = { doc, base: { T: raw.elev }, riverEdits: [] };
    const { data: image } = await request('creationRebuildTerrain', terrain);
    const edited = await preview({ previewKey: image.key }, 2);
    assert.equal(edited.natureRef.current, false);
    await preview({ natureKey: edited.natureRef.key, useCurrentNature: false }, 2);
    const stale = await request('creationNature', { cfg, natureKey: blank.natureRef.key, useCurrentNature: false });
    assert.equal(stale.needsTerrain, true);
    const { data: surface } = await request('creationRebuildTerrain', { ...terrain, key: image.key, forApply: true });
    const physical = await preview({ physicalElev: surface.elev, referenceElev: raw.full }, 2);
    assert.deepEqual(physical.data.seatScores, edited.data.seatScores);
    Creation.setHumanLand(doc, surface.land, doc.W * 2, doc.H * 2);
    const saved = Creation.unpack(Creation.pack(doc, surface.elev, surface.outlineLakes));
    const current = { ...Creation.engineInput(saved, { current: true }), currentElevation: saved.currentElevation };
    await request('creationPrepareCurrent', { input: current });
    await request('creationCommitCurrent', { hasGeography: true });
    await request('creationConfirmCurrent', { fromSignature, signature });
    const live = TerrainWorkerShim._world();
    assert.equal(live.historySource, original);
    assert.notDeepEqual(live.Cl.Tann, original.Cl.Tann);
    assert.deepEqual(live.Cv.riverNames, image.riverNames);
    assert.deepEqual(live.Hy.riversView.pts, image.rivers.pts);
    const exported = (await request('creationExport')).data;

    for (const hot of [true, false]) {
        const result = await request('generate', { cfg, current, snapshotSignature: hot ? signature : undefined });
        assert.equal(result.info.fromSnapshot, hot);
        const loaded = TerrainWorkerShim._world();
        assert.deepEqual(loaded.historySource.P.elev, original.P.elev);
        assert.deepEqual(loaded.P.elev, live.P.elev);
        assert.deepEqual(loaded.Cl, live.Cl);
        assert.deepEqual(loaded.Hy, live.Hy);
        assert.deepEqual(loaded.Geo, live.Geo);
        assert.deepEqual(loaded.Cv.riverNames, live.Cv.riverNames);
        assert.deepEqual((await request('creationExport')).data, exported);
    }
});
