'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();
require('../site/engine/app/icons.js');
require('../site/engine/app/magic-map.js');

test('随机世界保留魔法地貌与独立地图开关，参数可完整复现', (t) => {
    t.mock.method(Math, 'random', Noise.mulberry32(141704712));
    const plain = Config.randomize(Config.defaults());
    assert.ok(!plain.magic);
    for (const terrain of [true, false]) {
        const state = Config.defaults();
        state.magic = { ...MagicSettings.defaults(), terrain, cave: true, seabed: true, aquatic: true };
        const sources = new Set();
        for (let i = 0; i < 100; i++) {
            Config.randomize(state);
            const m = MagicSettings.decode(MagicSettings.encode(state.magic));
            assert.equal(m.terrain, terrain);
            assert.ok(m.cave && m.seabed && m.aquatic);
            sources.add(m.source);
        }
        assert.ok(sources.size > 1);
    }
    for (const spec of [
        { ancient: 'none', places: [{ kind: 'ember', x: 3, y: 8, radius: 2 }] },
        { ancient: 'custom', ancientKinds: ['tree', 'tortoise'] },
        { ancient: 'mixed', ancientCount: 3 }
    ]) {
        const state = Config.defaults();
        state.magic = { ...MagicSettings.defaults(), ...spec };
        Config.randomize(state);
        const m = MagicSettings.decode(MagicSettings.encode(state.magic));
        for (const [key, value] of Object.entries(spec)) assert.deepEqual(m[key], value);
    }
});

test('地形图、综合图和球面按真实覆盖格绘制，跨日界线且不修改推演场', () => {
    const W = 32, H = W / 2;
    const surface = { zone: new Uint8Array(W * H), strength: new Uint8Array(W * H) };
    surface.zone[0] = 2;
    surface.strength[0] = 215;
    const naturals = DataNaturals.PROTOS.filter(p => p.kit === 'terrain').map(({ id }, k) => {
        const cell = W * (k * 2 + 1);
        return { proto: id, metrics: { cells: [cell, cell + 1, cell + W - 1, 0] } };
    });
    const world = { M: { W, seed: 38, surface, sites: [] }, Cv: { naturals } };
    const field = Render.realmSurface(world);
    assert.equal(naturals.length, 6);
    assert.equal(Render.realmSurface(world), field);
    assert.equal(field.zone[0], 2);
    assert.equal(field.strength[0], 215);
    for (const topic of ['terrain', 'compo', 'globe']) {
        const paint = Render.realmPainter(world, topic);
        const colors = new Set();
        for (const { proto, metrics } of naturals) {
            const [i] = metrics.cells, y = Math.floor(i / W) + .5;
            const row = Render.sampleRow(y, H, W, H);
            assert.equal(DataNaturals.realmIds[field.zone[i]], proto);
            assert.ok(field.strength[i] > field.strength[i+1]);
            assert.equal(surface.zone[i], 0);
            assert.equal(surface.strength[i], 0);
            const rgb = [120, 120, 120];
            assert.ok(paint(0, y, row, true, rgb, 600));
            assert.ok(rgb.every(Number.isFinite));
            colors.add(rgb.map(Math.round).join(','));
            assert.equal(paint(0, y, row, false, rgb, -1), false);
            assert.equal(paint(4, y, row, true, rgb, 600), false);
        }
        assert.equal(colors.size, naturals.length);
    }
    world.Cv.naturals = [];
    assert.equal(Render.realmSurface(world), surface);
});

test('云岭、沙海、春谷和雷原有独立图标和随地势变化的陆地纹理', () => {
    const protos = ['magic-cloudridge', 'magic-rainshadow', 'magic-springvale', 'magic-thunder'];
    const icons = new Set();
    for (const proto of protos) {
        const key = MapIcons.naturalGlyph({proto});
        assert.equal(key, 'n:' + proto);
        const svg = MapIcons.svgNatural(key);
        assert.ok(svg.includes(MapIcons.GLYPH[key].lit));
        icons.add(svg);
    }
    assert.equal(icons.size, protos.length);

    const W = 32, H = W / 2, y = 7.5, row = Render.sampleRow(y, H, W, H);
    for (const topic of ['terrain', 'compo', 'globe']) {
        const colors = new Set();
        for (const proto of protos) {
            const id = DataNaturals.realmIds.indexOf(proto);
            assert.ok(id > 0, proto);
            const surface = { zone: new Uint8Array(W*H).fill(id), strength: new Uint8Array(W*H).fill(230) };
            const paint = Render.realmPainter({ M: { W, seed: 38, surface, sites: [] } }, topic);
            const sample = (x, h) => {
                const rgb = [120, 120, 120];
                assert.ok(paint(x, y, row, true, rgb, h));
                assert.ok(rgb.every(Number.isFinite));
                return rgb.map(Math.round);
            };
            const scan = h => Array.from({length: W}, (_, x) => sample(x, h).join(','));
            const low = scan(200);
            assert.equal(low[0], sample(W, 200).join(','));
            assert.notDeepEqual(low, scan(3200));
            assert.ok(new Set(low).size > 1);
            const sea = [25, 80, 140];
            assert.equal(paint(0, y, row, false, sea, -10), false);
            assert.deepEqual(sea, [25, 80, 140]);
            colors.add(low.join('|'));
        }
        assert.equal(colors.size, protos.length);
    }
});

test('地图图例只列实际形成的地貌，按类型循环定位，球面可查询新地带', () => {
    const sites = ['ember', 'frost', 'mistflowers', 'mistflowers'].map((key, i) => ({
        id: i + 1, name: '地形' + i, cat: 'magic', proto: 'magic-' + key, x: i, y: 3,
        metrics: i < 2 ? {region: i+2} : {cells:[i + 96]}
    }));
    const data = { W:32, H:16, cities:[], naturals:sites, cfg:{magic: MagicSettings.defaults()},
        magic:{nodes:[], ley:[], sites} };
    const app = { data, magic: MagicMap.create(data), nameOf: (_, name) => name };
    assert.deepEqual(app.magic.landforms.map(f=>f.count), [1,1]);
    assert.deepEqual(app.magic.sights, [{id:'magic-mistflowers', count:2}]);
    assert.equal(MagicMap.globePlaces(app).filter(p=>DataNaturals.realmIds[p.zone] === 'magic-mistflowers').length, 2);
    const visits = [];
    for (let i=0; i<3; i++) MagicMap.command(app, 'visit:magic-mistflowers', hit=>visits.push(hit.x));
    assert.deepEqual(visits, [2,3,2]);
});
