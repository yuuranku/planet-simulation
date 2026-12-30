'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
for (const name of ['rng', 'geom', 'graph', 'road-outlets', 'skeleton', 'walled-district', 'lab/city-bounds']) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

test('同一城址的四个变体覆盖四种街市布局，重新生成时来路与形制可复现', () => {
    const site = {
        half: 1000,
        input: { key: { worldSeed: 42, cityIndex: 17 } },
        wet: () => false,
        slopeAt: () => 0
    };
    const roads = [{ pts: new Float32Array([0, 0, 1100, 0]), cls: 'trunk' }];
    const plan = (variant) => town.townGrowth(site, roads, 123 + variant, variant, 120, 0.2);
    for (const start of [0, 4]) {
        const group = [start, start + 1, start + 2, start + 3];
        const layouts = group.map(plan);
        assert.deepEqual(layouts, group.map(plan));
        assert.deepEqual(layouts.map((t) => t.form).sort(), ['compact', 'fan', 'long', 'offset']);
        for (const layout of layouts) {
            assert.equal(layout.main, 0);
            assert.ok(layout.shift > 0 && layout.shift < 60);
        }
    }
});

test('图框留白段接回同一条世界道路，遇水改走干地', () => {
    const site = { half: 1000, cell: 25, segDry: () => true };
    const crossings = [[-1000, 240], [1000, 215]];
    assert.deepEqual(Array.from(town.frameOutlet(site, 950, 180, 1, 0, 8, crossings)), [1000, 215]);
    site.segDry = (x, y, u, v) => v < 190;
    assert.deepEqual(Array.from(town.frameOutlet(site, 950, 180, 1, 0, 8, crossings)), [1000, 180]);
    site.segDry = () => false;
    assert.equal(town.frameOutlet(site, 950, 180, 1, 0, 8, crossings), null);
});

test('过深街坊的横街两端接上原路，湿地、陡坡和城外留空', () => {
    function district(urban, slope, dry) {
        const g = new town.RoadGraph();
        for (const [x, y] of [[0, 0], [180, 0], [180, 128], [0, 128]]) g.addNode(x, y);
        for (let i = 0; i < 4; i++) g.link(i, (i + 1) % 4, 6, 1, false);
        const params = { blockLen: 90, blockDepth: 80, lotDepth: 22, wStreet: 6, maxSlope: 0.15 };
        town.completeDistrictStreets(null, g, { slopeAt: () => slope }, params, () => dry, () => urban);
        return g;
    }
    const built = district(1, 0, true);
    assert.ok(built.nodeCount > 4);
    for (let i = 4; i < built.nodeCount; i++) assert.ok(built.degree(i) >= 3);
    assert.equal(district(1, 0, false).nodeCount, 4);
    assert.equal(district(1, 0.4, true).nodeCount, 4);
    assert.equal(district(0.2, 0, true).nodeCount, 4);
});

test('new cross streets leave room beside existing junctions', () => {
    const g = new town.RoadGraph();
    const nodes = [[0, 0], [94, 0], [180, 0], [180, 128], [0, 128]].map(([x, y]) => g.addNode(x, y));
    for (const i of nodes) g.link(i, (i + 1) % nodes.length, 6, 1, false);
    g.link(1, g.addNode(94, -45), 6, 1, false);
    const poly = nodes.flatMap(n => [g.x[n], g.y[n]]);
    const cut = town.streetAcross({ poly, nodes, area: 180 * 128 }, g, () => true, 4500, 6);
    assert.ok(cut);
    for (const end of [cut.a, cut.b]) {
        const gap = Math.hypot(end.x - 94, end.y);
        assert.ok(gap <= .2 || gap >= 8);
    }
});

test('无墙港镇同时框入栈桥与主街住宅，排除远处村落', () => {
    const view = town.cityBounds({
        center: [0, 240],
        blocks: [
            { village: true, suburb: true, bbox: [-12, 157, 45, 329] },
            { village: true, bbox: [300, -910, 350, -880] }
        ],
        docks: [{ poly: [0, 404, 8, 404, 8, 422, 0, 422] }]
    });
    assert.equal(view.cy - view.height / 2, 157);
    assert.equal(view.cy + view.height / 2, 422);
    assert.equal(view.width, 120);
});
