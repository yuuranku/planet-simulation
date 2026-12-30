'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
const { createFakeIndexedDB } = require('./helpers/world-backends.cjs');

global.indexedDB = createFakeIndexedDB().indexedDB;
global.fetch = undefined;
loadEngine();

let worldGen;
function request(data) {
    return new Promise((resolve, reject) => {
        TerrainWorkerShim.handle(data, (message) => {
            if (message.type === 'error') reject(new Error(message.stack || message.message));
            if (message.type === 'ready') {
                worldGen = message.worldGen;
                resolve(message.info);
            }
            if (message.type === 'copySoloHistory') resolve();
        });
    });
}

function landmarks() {
    const { wonders, wonderLists, wonderEvents, works, heritage } = TerrainWorkerShim._world().Cv;
    assert.ok(wonders.length && wonderLists.length && wonderEvents.length && heritage.length);
    return structuredClone({ wonders, wonderLists, wonderEvents, works, heritage });
}

test('完整快照保留奇观国号、工程和遗迹，单独重摇时按当年国号生成编年', async (t) => {
    const build = t.mock.method(HistoryWonders, 'build');
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2 };
    const cfg = {
        ...Config.toCfg(state),
        radius: 1600,
        countries: 4,
        endYear: 1803,
        era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    const rolled = { ...cfg, soloRolls: { poi: 1 } };
    const reroll = { type: 'soloReroll', topic: 'poi', count: 1, cfg: rolled };
    const key = (s) => Config.encode(s) + '\0engine\0rules|gv=2&gs=4';
    const original = { type: 'generate', cfg, snapshotSignature: key(state) };
    assert.equal((await request(original)).fromSnapshot, false);
    const first = landmarks();
    await request(reroll);
    const next = landmarks();
    assert.notDeepEqual(next.wonders, first.wonders);

    build.mock.resetCalls();
    assert.equal((await request(original)).fromSnapshot, true);
    assert.deepEqual(landmarks(), first);
    assert.equal(build.mock.callCount(), 0, '完整快照不再重建奇观');
    await request(reroll);
    assert.deepEqual(landmarks(), next, '重开后单独重摇应与首次生成后重摇一致');

    const saved = { type: 'generate', cfg: rolled, snapshotSignature: key({ ...state, soloRolls: rolled.soloRolls }) };
    await request({type: 'copySoloHistory', worldGen, fromSignature: original.snapshotSignature,
        signature: saved.snapshotSignature, keepSource: true});
    assert.equal((await request(saved)).fromSnapshot, true, '单图重摇后首次打开就应命中原始历史');
    assert.deepEqual(landmarks(), next);
    build.mock.resetCalls();
    assert.equal((await request(saved)).fromSnapshot, true);
    assert.equal(build.mock.callCount(), 1, '有重摇记录时只运行一次');
    assert.deepEqual(landmarks(), next);
    const climate = {...rolled, soloRolls: {poi: 1, koppen: 1}};
    await request({type: 'soloReroll', topic: 'koppen', count: 1, cfg: climate});
    const koppen = structuredClone(TerrainWorkerShim._world().Cl.koppen);
    assert.ok(koppen?.length);
    const climateKey = key({...state, soloRolls: climate.soloRolls});
    await request({type: 'copySoloHistory', worldGen, fromSignature: saved.snapshotSignature,
        signature: climateKey, keepSource: false});
    assert.equal((await request({type: 'generate', cfg: climate, snapshotSignature: climateKey})).fromSnapshot, true);
    assert.deepEqual(TerrainWorkerShim._world().Cl.koppen, koppen);
    assert.deepEqual(landmarks(), next);
    assert.equal((await request(original)).fromSnapshot, true);
    assert.deepEqual(landmarks(), first, '旧世界没有被单图成品污染');
});
