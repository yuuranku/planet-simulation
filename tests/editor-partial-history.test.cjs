'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();
const app = (file) => fs.readFileSync(path.join(__dirname, '../site/engine/app', file), 'utf8');
const assets = new Map();
global.WorldAssets = { get: (hash) => assets.get(hash) };
vm.runInThisContext(
    app('creation-studio.js').replace(
        'G.Studio = {',
        'G.Studio = { importHuman, bindPublishedTerrain, refreshAutoHuman, hydrateHuman, appliedWorldState,'
    )
);

// 使用主页面实际的关联重摇和读稿逻辑，替代页面控件、原图解码与持久化介质。
const main = app('main.js');
function mainBlock(from, to) {
    const start = main.indexOf(from);
    const end = main.indexOf(to, start);
    assert.ok(start >= 0 && end > start, '未能定位主页面逻辑：' + from);
    return main.slice(start, end);
}
const inputs = vm.runInThisContext(`async (G, st, preparedTerrain) => {
    ${mainBlock('const editRef = st.humanEdit', 'delete st.requiresLibraries')}
    return { creation, creationFull, current, terrainRaster };
}`);
function reroll(state, delta = 1) {
    const appMain = { state, data: {}, names: { world: '测试' }, rollGroupOf: () => 'h' };
    let next;
    vm.runInNewContext(mainBlock('appMain.rerollTopic =', 'function rollDialog('), {
        G: { Config },
        appMain,
        pendingGeneration: null,
        committingWorld: false,
        importReading: false,
        TOPIC_NAME: { poi: '奇观' },
        GROUP_ORDER: ['t', 'c', 'm', 's', 'h'],
        tools: { markers: [] },
        map: {},
        generate: (st) => {
            next = structuredClone(st);
        }
    });
    appMain.rerollTopic('poi', delta, 'related');
    return next;
}

let sequence = 0;
function request(type, fields = {}) {
    return new Promise((resolve, reject) => {
        TerrainWorkerShim.handle({ type, id: ++sequence, ...structuredClone(fields) }, (message) => {
            if (message.type === 'error') reject(new Error(message.stack || message.message));
            if (message.type === type || message.type === 'ready' || message.type === 'historyStart') resolve(message);
        });
    });
}

function smallWorld(state) {
    return { ...Config.toCfg(state), W: 128, H: 64, radius: 1600, countries: 4, endYear: 1803, era: 1 };
}

function uploadedMap(state) {
    const raster = Creation.rasterHeightmap(Planet.build(smallWorld(state), () => {}));
    const { width, height, gray } = raster;
    const hash = createHash('sha256').update(gray).digest('hex');
    global.MapImport = {
        async prepare(input) {
            assert.equal(input.asset.hash, hash);
            return { width, height, gray: gray.slice() };
        }
    };
    return Creation.heightmapManifest(raster, {
        hash,
        name: '原图.png',
        mime: 'image/png',
        byteLength: gray.byteLength
    });
}

async function open(state) {
    const st = Config.validateState(JSON.parse(JSON.stringify(state)), 'snapshot');
    const cfg = smallWorld(st);
    const input = await inputs(global, st);
    const result = await request('generate', { cfg, ...input });
    if (st.terrainInput) {
        assert.equal(cfg.creationTerrain, false);
        assert.ok(input.terrainRaster.gray instanceof Uint16Array);
        if (input.creationFull?.currentElevation) assert.equal(input.creation.overlayTerrain, true);
    }
    assert.equal(result.info.fromSnapshot, false);
    return (await request('creationExport')).data;
}

async function history() {
    const { id, data } = await request('history');
    TerrainWorkerShim.handle({ type: 'historyCancel', id }, () => {});
    const { cities, polities, events, wonders } = data;
    const { campaigns } = TerrainWorkerShim._world().history.military;
    assert.ok(cities.length && polities.length && events.length && campaigns.length && wonders.length);
    return structuredClone({ cities, polities, events, wonders, campaigns });
}

function rename(doc, name) {
    doc.countries[0].name = name;
    doc.countries[0].src = 'edited';
    Creation.touch(doc, 'country');
}

async function apply(state, doc, surface, terrainChanged) {
    const bytes = Creation.pack(doc, surface?.elev, surface?.outlineLakes);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const asset = { hash, name: '地图.creation', mime: 'application/octet-stream', byteLength: bytes.byteLength };
    assets.set(hash, new Blob([bytes]));
    const next = Studio.appliedWorldState(state, doc, asset);
    const input = Creation.engineInput(await Studio.docFromAsset(next.humanEdit.pack), { current: true });
    if (terrainChanged) input.currentElevation = surface.elev;
    await request('creationPrepareCurrent', { input });
    await request('creationCommitCurrent', { hasGeography: true });
    await request('creationConfirmCurrent');
    return next;
}

async function openRolledDraft(state, map) {
    const { pack } = state.humanEdit;
    const baseline = await Studio.docFromAsset(pack);
    const doc = Creation.unpack(Creation.pack(baseline));
    Studio.bindPublishedTerrain(doc, baseline, map.elev, pack.hash);
    if (baseline.currentElevation) baseline.currentElevation = map.full;
    Studio.refreshAutoHuman(baseline, doc, map, Config.encode(state), state);
    Studio.hydrateHuman(doc, map, baseline);
    Studio.hydrateHuman(baseline, map, null);
    Creation.bindCityAffiliations(doc, map);
    Creation.bindCityAffiliations(baseline, map);
    return { doc, baseline };
}

async function editAfterRoll(state, map) {
    const { doc, baseline } = await openRolledDraft(state, map);
    rename(doc, '潮汐王国');
    assert.deepEqual(
        Creation.check(doc).filter((issue) => issue.level === 'error'),
        []
    );
    return apply(state, doc, { elev: baseline.currentElevation, outlineLakes: baseline.currentLakes }, false);
}

// 以同一份已改名底稿分别改色、手绘一格和改人口，检查各自只影响指定内容。
function checkIndependentEdits(doc) {
    const world = TerrainWorkerShim._world();
    const input = structuredClone(Creation.engineInput(doc, { current: true }));
    const first = input.languages[0];
    first.color = [15, 20, 25];
    const colored = CreationCurrent.prepare(world, input).Cv;
    assert.equal(colored.languageF, undefined);
    assert.deepEqual([...Render.themePalette('language', colored.languages, false).slice(0, 3)], first.color);

    const { language } = input.human.layers;
    const cell = language.findIndex((id, i) => id === first.id && input.human.land[i]);
    assert.ok(cell >= 0);
    language[cell] = -1;
    const painted = CreationCurrent.prepare(world, input).Cv;
    assert.equal(painted.languageF[cell], -1);
    assert.equal(painted.influenceEdits.language[cell], 1);
    assert.equal(painted.influenceEdits.language.reduce((a, b) => a + b), 1);
    assert.equal(world.Cv.influenceEdits, undefined);
    assert.equal(painted.cultureF, undefined);
    assert.equal(painted.religionF, undefined);
    language[cell] = first.id;
    const restored = CreationCurrent.prepare({ ...world, historyCv: world.Cv, Cv: painted }, input).Cv;
    assert.equal(restored.languageF, undefined);
    assert.equal(restored.influenceEdits, undefined);

    const city = input.cities.find((c) => world.Cv.cities[c.sourceIndex]?.country >= 0);
    const country = world.Cv.cities[city.sourceIndex].country;
    city.pop = HistoryAdministration.minTownPopulation - 1;
    const small = CreationCurrent.prepare(world, input).Cv;
    city.pop++;
    const town = CreationCurrent.prepare(world, input).Cv;
    assert.equal(town.countries[country].cities, small.countries[country].cities + 1);
    assert.equal(small.cities.find((c) => c.creation === city.id).populationTier, 'site');
    assert.equal(town.cities.find((c) => c.creation === city.id).populationTier, 'town');
}

function compare(before, after) {
    assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
    for (const key of Object.keys(before)) assert.ok(isDeepStrictEqual(after[key], before[key]), '重开后变化：' + key);
}

for (const { label, terrain, uploaded } of [
    { label: '手绘地势', terrain: true },
    { label: '修改国名', terrain: false },
    { label: '导入高度图并手绘地势', terrain: true, uploaded: true }
]) {
    test(label + '后关联重摇，再改国名并冷重开时保留当前地图和原推演史', async () => {
        const state = {
            ...Config.defaults(),
            seed: 602423356,
            gv: 2,
            libs: { ids: [], custom: CULTURE_LIBRARIES },
            rlibs: { ids: [], custom: RELIGION_LIBRARIES },
            slibs: { libraries: HumanRules.species({}) },
            resourceLib: { libraries: ResourceRules.defaults() }
        };
        if (uploaded) state.terrainInput = uploadedMap(state);
        const raw = await open(state);
        const doc = Creation.newDoc({ W: raw.W, H: raw.H, seed: raw.seed, radius: raw.radius });
        doc.baseState = structuredClone(state);
        doc.terrain.set(raw.elev);
        doc.modes.terrain = 'auto';
        Studio.importHuman(doc, raw, 'auto');
        Creation.bindCityAffiliations(doc, raw);
        let surface;
        if (terrain) {
            const center = doc.terrain.findIndex((z, i) => z > 350 && i > 0);
            assert.ok(center >= 0);
            for (let y = -1; y <= 1; y++) {
                for (let x = -1; x <= 1; x++) {
                    const i = center + y * doc.W + x;
                    if (doc.terrain[i] > 0) doc.terrain[i] += 1000;
                }
            }
            Creation.touch(doc, 'terrain');
            surface = (
                await request('creationRebuildTerrain', { doc, base: { T: raw.elev }, forApply: true, riverEdits: [] })
            ).data;
            Creation.setHumanLand(doc, surface.land, raw.fullW, raw.fullH);
            assert.ok(!isDeepStrictEqual(surface.elev, raw.full));
        } else {
            rename(doc, '原野公国');
            checkIndependentEdits(doc);
        }
        const initial = await apply(state, doc, surface, terrain);
        if (!terrain) {
            const renamed = (await request('creationExport')).data;
            assert.equal(renamed.countries[0].name, '原野公国');
            const { Cv, historyCv } = TerrainWorkerShim._world();
            assert.deepEqual(Cv.countries.map((c) => c.cities), historyCv.countries.map((c) => c.cities));
            for (const table of ['cultures', 'languages', 'religions']) {
                assert.deepEqual(renamed[table].map((r) => r.color), raw[table].map((r) => r.color));
            }
            for (const key of Creation.LABELS) {
                assert.ok(isDeepStrictEqual(renamed.human.layers[key], raw.human.layers[key]), '改国名改变人文细图 ' + key);
                assert.ok(isDeepStrictEqual(renamed[key], raw[key]), '改国名改变人文粗图 ' + key);
            }
        }
        const rolled = reroll(initial);
        assert.equal(rolled.rolls.h, 1);
        assert.equal(rolled.humanEdit.partial, true);
        const restored = reroll(rolled, -1);
        assert.deepEqual(restored.humanEdit, initial.humanEdit);
        assert.equal(Config.encode(restored), Config.encode(initial));
        const rerolled = await open(rolled);
        if (surface) assert.ok(isDeepStrictEqual(rerolled.full, surface.elev), '重摇后手绘高程发生变化');
        const edited = await editAfterRoll(rolled, rerolled);
        assert.deepEqual(edited.creation, uploaded ? { ...rolled.humanEdit, overlayTerrain: true } : rolled.humanEdit);
        if (uploaded) assert.notEqual(Config.encode(edited), Config.encode({ ...edited, creation: rolled.humanEdit }));
        assert.notEqual(edited.humanEdit.pack.hash, edited.creation.pack.hash);
        assert.equal(edited.humanEdit.partial, undefined);

        const live = (await request('creationExport')).data;
        assert.equal(live.countries[0].name, '潮汐王国');
        assert.deepEqual(live.cities, rerolled.cities);
        const report = await history();
        compare(live, await open(edited));
        compare(report, await history());

        // 重摇后又编辑过，退到零次应按新稿的手工层推演，不能拿上版自动城市覆盖新历史。
        const reset = reroll(edited, -1);
        assert.deepEqual(reset.rolls, {});
        assert.equal(reset.humanEdit.partial, true);
        const { current, creation } = await inputs(global, reset);
        assert.equal(current, undefined);
        assert.equal(creation.recomputeAutoHuman, true);
        assert.equal(creation.countries[0].name, '潮汐王国');
        assert.equal(creation.cities, undefined);
        const zero = await open(reset);
        assert.equal(zero.countries[0].name, '潮汐王国');
        // 上次重推后自动国家有自己的草稿编号。再次重推保留改名的国家时，用这次的发布编号。
        const reopened = await openRolledDraft(reset, zero);
        let owned = 0;
        for (const [i, index] of zero.human.layers.country.entries()) {
            if (index < 0 || !zero.human.land[i]) continue;
            const id = zero.countries[index].creation;
            assert.equal(reopened.doc.human.layers.country[i], id, '重新打开后国家范围丢失');
            assert.equal(reopened.baseline.human.layers.country[i], id);
            owned++;
        }
        assert.ok(owned > 0);
        for (const row of zero.countries) {
            const entry = reopened.doc.countries.find((c) => c.id === row.creation);
            assert.equal(entry.sourceCreation, row.creation);
            assert.equal(entry.sourceIndex, row.sourceIndex);
            assert.deepEqual(entry.currentRegime, row.regime || null);
        }
        assert.deepEqual(zero.full, live.full);
        assert.ok(!isDeepStrictEqual(zero.cities, live.cities));
        assert.ok(!isDeepStrictEqual((await history()).events, report.events));
    });
}
