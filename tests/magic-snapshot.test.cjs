'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

global.indexedDB = require('fake-indexeddb').indexedDB;
global.fetch = undefined;
loadEngine();

function request(type, payload = {}) {
    return new Promise((resolve, reject) => {
        TerrainWorkerShim.handle({ type, id: 1, ...structuredClone(payload) }, message => {
            if (message.type === 'error') reject(new Error(message.stack || message.message));
            if (message.type === type || message.type === 'ready') resolve(message);
        });
    });
}

test('魔法程序世界重开直接恢复物理地貌与原始高程，编辑底稿、地下和海底文明一致', async t => {
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2,
        magic: { ...MagicSettings.defaults(), cave: true, seabed: true } };
    const cfg = { ...Config.toCfg(state), radius: 1600, countries: 4, endYear: 1803, era: 1,
        resourceLibraries: ResourceRules.defaults() };
    const snapshotSignature = Config.encode(state) + '\0engine\0rules|gv=2&gs=4';
    const generate = () => request('generate', { cfg, snapshotSignature });
    const sculpt = t.mock.method(MagicRelief, 'sculpt');
    const first = await generate();
    assert.equal(first.info.fromSnapshot, false);
    assert.ok(!first.info.cacheWarning, first.info.cacheWarning);
    const world = TerrainWorkerShim._world();
    assert.equal(world.M.shaped, true);
    assert.notDeepEqual(world.P.magicBase.elev, world.P.elev);
    const original = (await request('creationExport')).data;
    const deep = async kind => (await request('deepAtlas', { layerKind: kind })).data;
    const cave = await deep('cave'), seabed = await deep('seabed');
    const hot = await generate();
    assert.equal(hot.info.fromSnapshot, true);
    assert.equal(sculpt.mock.callCount(), 1, '重开不能再次塑形');
    const loaded = TerrainWorkerShim._world();
    assert.deepEqual(loaded.P.elev, world.P.elev);
    assert.deepEqual(loaded.M, world.M);
    assert.deepEqual(loaded.Geo, world.Geo);
    assert.deepEqual(loaded.Cv.speciesLibraries, world.Cv.speciesLibraries);
    assert.deepEqual((await request('creationExport')).data, original);
    assert.deepEqual(await deep('cave'), cave);
    assert.deepEqual(await deep('seabed'), seabed);

    // 不能将缺失高程或魔法场的旧历史与重新随机生成的未塑形地形拼在一起。
    const read = WorldSnapshot.read;
    for (const damage of [saved => delete saved.P.magicBase, saved => delete saved.M]) {
        const missing = t.mock.method(WorldSnapshot, 'read', async key => {
            const saved = await read(key);
            damage(saved);
            return saved;
        });
        assert.equal((await generate()).info.fromSnapshot, false);
        assert.deepEqual((await request('creationExport')).data, original);
        missing.mock.restore();
    }
    assert.equal((await generate()).info.fromSnapshot, true);
    assert.equal(sculpt.mock.callCount(), 3);
});
