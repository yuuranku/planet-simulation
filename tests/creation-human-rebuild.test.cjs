'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = (file) => fs.readFileSync(path.resolve(__dirname, '../site/engine', file), 'utf8');

require('./helpers/geo-run.cjs').loadEngine();
const C = global.Creation;

// 保留正式导入、选择校验、撤销重做与变化通知代码。以固定的推演结果代替长时间计算。
const script = new vm.Script(
    source('app/creation-studio.js').replace(
        'G.Studio =',
        `
    G.mountRebuild = (state, result) => {
        on = true;
        S = state;
        ui = { modal: { hidden: true } };
        app = { state: {} };
        cfgFor = humanTerrainInput = () => ({});
        confirmBox = async () => true;
        assertLandAndSea = renderTools = renderPanel = renderSteps = renderLegend = draw = toast = markDirty = () => {};
        work = async () => result;
        setPending = value => S.pending = value;
        cancelActiveGestures = () => false;
        refreshSuitability = () => { S.refreshes++; };
        return { humanSim, changeHistory, importHuman, refreshAutoHuman, differsFromBase,
            discard: () => {
                changed = flushSave = () => {};
                return discardAll();
            } };
    };
    G.Studio =`
    )
);

function example() {
    const d = C.newDoc({ W: 64, H: 32, seed: 701 });
    d.terrain.fill(30);
    C.ensureHuman(d);
    const n = d.W * d.H;
    const state = {
        doc: d,
        sel: { country: 7 },
        provCountry: 7,
        step: 'country',
        tool: 'fill',
        undo: [],
        redo: [],
        ov: {},
        suit: new Float32Array(n),
        suitPending: {},
        refreshes: 0
    };
    const human = { W: d.W * 2, H: d.H * 2, land: new Uint8Array(n * 4).fill(1), layers: {} };
    const result = {
        countries: [{ name: '海平国' }],
        provinces: [{ name: '林省', country: 0 }],
        cultures: [{ name: '近海' }],
        languages: [{ name: '近海语', culture: 0 }],
        religions: [{ name: '望潮教' }],
        cities: [{ name: '海平', seatProvince: 0, province: 0, x: 8, y: 3 }],
        roads: [{ kind: 'land', pts: [8, 3, 9, 4], cityA: 0, cityB: null }],
        human
    };
    for (const layer of C.LABELS) {
        result[layer] = new Int16Array(n);
        human.layers[layer] = new Int16Array(n * 4);
        human.layers[layer][0] = -1;
    }
    human.land[0] = 0;
    d.countries.push({ id: 7, name: '古国' });
    d.human.layers.country.fill(7);
    C.syncHumanCoarse(d);
    d.nextId = 8;
    const window = { Creation: C, Render: { contourLevels: () => [] } };
    script.runInNewContext({
        window,
        document: new EventTarget(),
        structuredClone,
        AbortSignal,
        matchMedia: () => ({ matches: true })
    });
    return { ...window.mountRebuild(state, result), d, state, result };
}

test('整套人文重建清理填色旧目标、失效适宜度和岸线，撤销与重做成对恢复', async () => {
    const { d, state, humanSim, changeHistory } = example();
    const originalRev = (d.humanTerrainRev = -1);
    await humanSim();
    assert.equal(state.sel.country, null);
    assert.equal(state.provCountry, null);
    assert.equal(state.tool, 'pick');
    assert.equal(state.suit, null);
    assert.equal(state.suitPending, null);
    assert.equal(d.human.land[0], 0);
    const end = d.nextId;
    assert.equal(d.countries[0].id, 8);
    const province = d.provinces[0].id;
    state.step = 'province';
    state.ov.suit = true;
    state.suitPending = { rev: d.terrainRev, seed: d.seed };
    changeHistory(-1);
    assert.equal(d.human.land[0], 1);
    assert.equal(d.human.layers.country[0], 7);
    assert.equal(d.humanTerrainRev, originalRev);
    assert.equal(d.nextId, 8);
    assert.equal(state.suitPending, null);
    assert.equal(state.refreshes, 1);
    changeHistory(1);
    assert.equal(d.human.land[0], 0);
    assert.equal(d.humanTerrainRev, d.terrainRev);
    assert.equal(d.nextId, end);
    assert.equal(d.human.layers.province[4], province);
    assert.equal(state.refreshes, 2);
    changeHistory(-1);
    await humanSim();
    assert.equal(d.nextId, end);
    assert.equal(d.provinces[0].id, province);
    assert.equal(state.redo.length, 0);
});

test('全新推演的行号不指向旧世界，真实来源索引 0 和路端点仍有效', () => {
    const { d, result, importHuman } = example();
    importHuman(d, result, 'auto');
    for (const table of [...C.LABELS.map((k) => C.TABLE[k]), 'cities']) {
        assert.equal(d[table][0].sourceIndex, null, table);
    }
    assert.equal(d.provinces[0].autoSeat, d.cities[0].id);
    assert.equal(d.roads[0].a, d.cities[0].id);
    assert.equal(d.roads[0].b, null);
    assert.equal(Object.hasOwn(d.roads[0], 'sourceIndex'), false);
    result.cities[0].sourceIndex = 0;
    result.countries[0].sourceIndex = 8;
    importHuman(d, result, 'auto');
    assert.equal(d.cities[0].sourceIndex, 0);
    assert.equal(d.countries[0].sourceIndex, 8);
});

test('同一底稿重新打开保持已推演的编号，暂存改名、放弃后新增不会占用已发布的编号', async () => {
    for (const start of [8, 32766, 42000]) {
        const { d, result, state, refreshAutoHuman, differsFromBase, discard } = example();
        d.nextId = start;
        const packed = C.pack(d);
        // 首次打开时草稿也可能已有新编号，重建自动层之后不再保留这些行。
        d.cities.push({ id: start, sourceCreation: 32765 });
        d.nextId++;
        function reopen(doc) {
            const base = C.unpack(packed);
            refreshAutoHuman(base, doc, result, 'map-rev', { creation: { recomputeAutoHuman: true } });
            Object.assign(state, { doc, baseDoc: base, baseT: base.terrain, baseL: base.layers });
            C.bindLabelBase(doc, base);
            return base;
        }
        const base = reopen(d);
        assert.equal(differsFromBase(), false);
        const ids = (doc) => [...C.LABELS.map((k) => C.TABLE[k]), 'cities', 'roads'].map((k) => doc[k][0].id);
        assert.ok(!ids(base).includes(32765));
        const draft = C.unpack(C.pack(d));
        const reopened = reopen(draft);
        assert.deepEqual(ids(reopened), ids(base));
        assert.equal(reopened.nextId, base.nextId);
        assert.equal(differsFromBase(), false);
        draft.countries[0].name = '守海国';
        draft.countries[0].src = 'edited';
        C.touch(draft, 'country');
        const saved = C.unpack(C.pack(draft));
        const after = reopen(saved);
        assert.equal(saved.countries[0].name, '守海国');
        assert.deepEqual(ids(after), ids(base));
        assert.equal(differsFromBase(), true);
        await discard();
        assert.equal(differsFromBase(), false);
        assert.ok(saved.nextId >= after.nextId);
        const country = C.addEntity(saved, 'country', { name: '北湖国' });
        assert.ok(!ids(after).includes(country.id));
    }
});

test('同底稿连续关联重摇再回退，只更新派生的人文层和道路端点', () => {
    const { d, result, refreshAutoHuman, importHuman } = example();
    result.roads[0].src = 'auto';
    result.cities[0].sourceIndex = 0;
    importHuman(d, result, 'auto');
    const published = C.pack(d);
    const update = (draft, version) => {
        const map = structuredClone(result);
        if (version > 0) {
            map.cities[0].name = '海平' + version;
            map.countries[0].name = '海平国' + version;
            map.roads[0].pts[2] += version;
        }
        const base = C.unpack(published);
        refreshAutoHuman(base, draft, map, 'rolls=' + version, { humanEdit: { partial: version > 0 } });
        return base;
    };
    update(d, 1);
    assert.equal(d.cities[0].name, '海平1');
    const saved = C.unpack(C.pack(d));
    const second = update(saved, 2);
    assert.equal(saved.countries[0].name, '海平国2');
    assert.equal(saved.cities[0].name, '海平2');
    assert.equal(saved.roads[0].a, saved.cities[0].id);
    assert.equal(saved.cities[0].id, second.cities[0].id);
    const restored = C.unpack(C.pack(saved));
    const original = update(restored, 0);
    for (const table of [...C.LABELS.map((k) => C.TABLE[k]), 'cities', 'roads'])
        assert.deepEqual(structuredClone(restored[table]), structuredClone(original[table]));
    assert.equal(restored.roads[0].a, original.cities[0].id);
    assert.equal(restored.autoHumanBase, undefined);
    saved.countries[0].name = '暂存国';
    C.touch(saved, 'country');
    update(saved, 0);
    assert.equal(saved.countries[0].name, '暂存国');
    assert.equal(saved.cities[0].name, '海平');
});

test('流水号跨过 32767 后继续生成人文，避开在用编号、已发布来源和未应用底稿', async () => {
    const { d, result, humanSim } = example();
    d.nextId = 32766;
    d.cities.push({ id: 32765 });
    d.roads.push({ id: 32764 });
    result.countries[0].creation = 32763;
    result.cities[0].creation = 0;
    C.bindLabelBase(d, { countries: [{ id: 32762, sourceCreation: 32761 }] });
    await humanSim();
    const ids = C.LABELS.map((k) => d[C.TABLE[k]][0].id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids, [32766, 32767, 32760, 32759, 32758]);
    assert.equal(d.countries[0].sourceCreation, 32763);
    assert.equal(d.cities[0].sourceCreation, 0);
    assert.equal(d.provinces[0].country, ids[0]);
    assert.equal(d.languages[0].culture, ids[2]);
    assert.equal(d.provinces[0].autoSeat, d.cities[0].id);
    assert.equal(d.roads[0].a, d.cities[0].id);
    assert.ok(d.cities[0].id > 32767);
    for (const k of C.LABELS) {
        assert.equal(d.human.layers[k][3], d[C.TABLE[k]][0].id);
        assert.equal(d.layers[k][2], d[C.TABLE[k]][0].id);
    }
    const restored = C.validate(C.unpack(C.pack(d)));
    assert.equal(restored.nextId, d.nextId);
    assert.equal(restored.human.layers.religion[3], ids[4]);
    for (let i = 0; i < 5; i++) {
        await humanSim();
        for (const k of C.LABELS) {
            assert.ok(d[C.TABLE[k]][0].id > 0);
            assert.equal(d.human.layers[k][4], d[C.TABLE[k]][0].id);
        }
    }
});

test('新建、局部撤销和单层生成保持原有引用，城市与道路不受图层编号范围限制', () => {
    const { d, result } = example();
    d.nextId = 82000;
    const previous = C.snapshotState(d, ['countries']);
    const country = C.addEntity(d, 'country', { name: '新国' });
    assert.ok(country.id > 0 && country.id < 32768);
    C.restoreState(d, previous);
    assert.equal(d.nextId, 82001);
    assert.equal(C.nextId(d), 82001);
    const r = C.applyGeneratedLayer(d, 'culture', result);
    assert.equal(r.added, 1);
    assert.equal(d.human.layers.culture[1], d.cultures[0].id);
    assert.ok(d.cultures[0].id > 0 && d.cultures[0].id <= 32767);
    assert.equal(d.nextId, 82003);
});

test('人文图层编号耗尽时整批拒绝，不改旧表、陆地或编号游标', () => {
    const { d, result, importHuman } = example();
    d.nextId = 66000;
    const saved = C.pack(d);
    const reserved = Array.from({ length: 32765 }, (_, i) => i + 1);
    assert.throws(() => importHuman(d, result, 'auto', reserved), /没有可用的人文图层编号/);
    assert.deepEqual(C.pack(d), saved);
});

test('割让多块飞地时不能分配最后一个省份，整笔回滚且原省归属不变', () => {
    const { d } = example();
    d.nextId = 84000;
    d.countries.push({ id: 8, name: '新国' });
    d.provinces.push({ id: 9, name: '旧省', country: 7, src: 'auto' });
    d.human.layers.province.fill(9);
    C.syncHumanCoarse(d);
    C.bindLabelBase(d, { roads: Array.from({ length: 32766 }, (_, i) => ({ id: i + 1 })) });
    const saved = C.pack(d);
    const base = d.human.layers.country.slice();
    d.human.layers.country[28] = d.human.layers.country[95] = 8;
    assert.throws(() => C.endLabel(d, { layer: 'country', base }), /没有可用的人文图层编号/);
    assert.deepEqual(C.pack(d), saved);
});
