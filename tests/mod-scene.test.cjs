'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();
require('../site/engine/core/mod-manifest.js');
const ctx = vm.createContext({ cityProjectionGLSL: '', Float32Array, DataNaturals });
for (const file of [
    'scene-mods',
    '../core/noise-core',
    '../town/landmark-plan',
    '../town/landmark-sections',
    '../town/landmark-terrain',
    'landmark-parts',
    'landmark-relief',
    'landmark-halls',
    'landmark-docks',
    'landmark-arcana',
    'landmark-ruins',
    'landmark-depths',
    'landmark-underways',
    'landmark-reefs',
    'landmark-derelicts',
    'landmark-sea-courts',
    'landmark-buildings',
    'landmark-districts',
    'landmark-kits',
    'terrain-architecture',
    'terrain-settlements',
    'terrain-view',
    'city-wonder-structures',
    'city-masonry',
    'city-ruins',
    'city-wonders',
    'city-regional',
    'city-buildings'
]) {
    const filename = path.join(__dirname, '../site/engine/app/' + file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const { SceneMods, TerrainArchitecture, CityWonders, CityBuildings } = vm.runInContext(
    '({SceneMods,TerrainArchitecture,CityWonders,CityBuildings})',
    ctx
);
const packs = ['palace', 'landscape', 'facilities', 'wonders', 'light'].map((name) =>
    require('../docs/examples/scene-' + name + '/mod.json')
);
const validate = (rules) => ModManifest.validate({ ...packs[0], rules });
const scene = (rules) => SceneMods.create(validate(rules).rules);
const model = [
    ['box', 0, 0, 0, 16, 16, 10, '#ffefd1'],
    ['hip', 0, 0, 10, 19, 19, 7, '#335566']
];
const design = { tradition: 'east', rank: 4, variant: 0, port: false };

test('五类三维模组与地理基座并存，读档恢复组合并隔离各个世界', () => {
    const mods = ModManifest.resolve([...packs, require('../docs/examples/riverlands/mod.json')], Config.APP_VERSION);
    const cfg = Config.toCfg({ ...Config.defaults(), modSnapshot: JSON.parse(JSON.stringify(mods)) });
    assert.equal(cfg.geoMods['geo.recharge'], 1.6);
    assert.equal(cfg.modVisuals['geo.recharge'], undefined);
    assert.equal(
        Object.keys(cfg.modVisuals).length,
        packs.reduce((sum, p) => sum + Object.keys(p.rules).length, 0)
    );
    const a = SceneMods.create(cfg.modVisuals);
    assert.equal(a.architecture('east').style, 'jiangnan');
    assert.equal(a.architecture('east').height, 1.1);
    assert.equal(a.architecture('west').style, 'west');
    assert.equal(a.scale('treeSize'), 0.9);
    assert.equal(a.shadow, 0.76);
    assert.equal(a.ink('fields'), 0xa6ac75);
    assert.equal(SceneMods.create({ roadColor: '#000000' }), undefined);
    assert.equal(SceneMods.create(Config.toCfg(Config.defaults()).modVisuals), undefined);
    assert.equal(a.scale('relief'), 1.16);
    const clone = { ...packs[1], id: 'other' };
    assert.throws(() => ModManifest.compile([packs[1], clone], Config.APP_VERSION));
    assert.doesNotThrow(() =>
        ModManifest.compile([packs[1], { ...clone, loadAfter: [packs[1].id] }], Config.APP_VERSION)
    );
});
test('模型拒绝越界、悬空、过大和未知构件，禁止插入脚本', () => {
    for (const bad of [
        [],
        [...Array(25).fill(model[0])],
        [model[1]],
        'not JSON',
        [['box', 1, 0, 0, 20, 2, 2, '#ffffff']],
        [['box', 0, 0, 0, 1, 2, 21, '#ffffff']],
        [['box', 0, 0, 0, 1, 0, 2, '#ffffff']],
        [['eval', 0, 0, 0, 1, 1, 1, '#ffffff']],
        [['drum', 0, 0, 0, 1, 1, 1, 'alert(1)']]
    ])
        assert.throws(() => validate({ 'scene.icon.pass': bad }));
    for (const bad of [
        { 'scene.arch.east.home': Array(9).fill(model[0]) },
        { 'scene.arch.west.style': 'bad' },
        { 'scene.icon.east.5': model },
        { 'scene.sun': 141 },
        { 'scene.shadow': -1 },
        { 'scene.roads': 'blue' },
        { 'scene.wonder.*': model }
    ])
        assert.throws(() => validate(bad));
    assert.equal(scene({ 'scene.shadow': 0 }).shadow, 0);
    for (const t of Object.keys(TerrainArchitecture.colors))
        assert.doesNotThrow(() => validate({ ['scene.arch.' + t + '.style']: t }));
});
test('城市标志按传统和等级独立替换，关隘、地下、海底分别选模，拾取使用新模型高度', () => {
    const mods = scene({
        'scene.icon.east.4': model,
        'scene.icon.pass': model,
        'scene.icon.reef': model,
        'scene.icon.cave': [model[0]]
    });
    const build = (town, style) => TerrainArchitecture.build(town, true, style);
    assert.equal(mods.iconHeight(design), 17);
    assert.equal(mods.iconHeight({ ...design, deep: 'cave' }), 10);
    for (const town of [design, { ...design, fort: 'pass' }, { ...design, deep: 'reef' }]) {
        const result = build(town, mods);
        assert.ok(result.every(Number.isFinite));
        assert.notDeepEqual(result, build(town));
    }
    for (const town of [
        { ...design, rank: 1 },
        { ...design, tradition: 'west' },
        { ...design, fort: 'ruin' },
        { ...design, deep: 'sealed' }
    ])
        assert.deepEqual(build(town, mods), build(town));
    assert.deepEqual(
        build(design, scene({ 'scene.arch.east.style': 'west' })),
        build({ ...design, tradition: 'west' })
    );
});
test('自然地标没有原生网格时也能替换地图标志，已有实体保留米制尺度', () => {
    const view = Object.create(ctx.TerrainView.prototype);
    view.models = { checked: true };
    view.m = { W: 500, d: { cfg: { seed: 137 } }, kmPerGrid: 1, zoomRel: () => 24 };
    view.pose = {
        cx: 100,
        cy: 125,
        width: 800,
        height: 600,
        scale: 24,
        sin: 0,
        cos: 1,
        tiltSin: 0,
        tiltCos: 1,
        focal: 1000
    };
    view.surface = { towns: { ground: () => 0 } };
    const place = (proto) => view.landform({ proto, id: 'sample', x: 100, y: 125 });
    const markers = ['nat-waterfall', 'magic-skysteps', 'magic-ringsea', 'custom-landmark'];
    const measured = place('nat-pinnacles');
    for (const proto of markers) assert.equal(place(proto), null, proto);
    view.surface.mods = scene({ 'scene.icons': 125 });
    for (const proto of markers) assert.equal(place(proto), null, proto);
    view.surface.mods = scene({
        'scene.icons': 125,
        ...Object.fromEntries([...markers, 'nat-pinnacles'].map((proto) => ['scene.wonder.' + proto, model]))
    });
    assert.equal(place('nat-pinnacles').radius, measured.radius);
    assert.equal(place('nat-canyon'), null);
    for (const proto of markers) {
        const icon = place(proto);
        assert.ok(icon, proto);
        assert.equal(icon.radius, TerrainArchitecture.iconRadius(icon.design, 24) * 1.25);
        assert.equal(view.surface.mods.iconHeight(icon.design), 17);
        const mesh = TerrainArchitecture.build(icon.design, true, view.surface.mods);
        assert.ok(mesh.length && mesh.every(Number.isFinite), proto);
    }
    view.models.checked = false;
    assert.equal(place('nat-waterfall'), null);
});
test('住宅预制件改变真实网格，构件颜色和高程写入共享顶点', () => {
    const home = scene({ 'scene.arch.east.home': model }).architecture('east').home;
    const { vertices, indices } = CityBuildings.profile(-1, home);
    assert.ok(indices.length > 0 && vertices.every(Number.isFinite));
    assert.ok(vertices.includes(-1 - 0xffefd1) && vertices.includes(-1 - 0x335566));
    assert.ok(vertices.every((v, i) => i % 4 === 3 || (v >= -1 && v <= 1)));
    assert.ok(indices.every((i) => i * 4 < vertices.length));
});
test('奇观同一份数据同时生成地图标志与按地块旋转的城市实体，遗址不重建', () => {
    const mods = scene({
        'scene.wonder.tomb-pyramid': [
            ['drum', 0, 0, 0, 20, 10, 2, '#ffeedd'],
            ['cone', 0, 0, 2, 20, 10, 10, '#dca512']
        ]
    });
    const plan = {
        proto: 'tomb-pyramid',
        plot: { x: 70, y: 15, angle: Math.PI / 2, bw: 60, bd: 40 },
        culture: 'east',
        ops: [],
        state: 'active'
    };
    const mesh = CityWonders.build(plan, 'east', mods);
    assert.ok(mesh.data.length > 0 && mesh.data.every(Number.isFinite));
    assert.deepEqual([mesh.left, mesh.right, mesh.top, mesh.bottom], [60, 80, -5, 35]);
    const town = { ...design, wonder: plan.proto };
    assert.notDeepEqual(TerrainArchitecture.build(town, true, mods), TerrainArchitecture.build(town, true));
    assert.deepEqual(
        CityWonders.build({ ...plan, state: 'ruin' }, 'east', mods).data,
        CityWonders.build({ ...plan, state: 'ruin' }, 'east').data
    );
});
