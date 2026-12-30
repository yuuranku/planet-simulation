'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../site/engine/app/deep-map.js'), 'utf8');
const noop = () => {};
// Rotate the grid a quarter turn so a hit at the original flat coordinates cannot pass.
const project = (x, y) => [300 - y * 20, 90 + x * 20];

function layer(kind) {
    return {
        kind,
        seed: 44,
        year: 600,
        W: 4,
        H: 2,
        f: 2,
        roads: [],
        height: Int16Array.from({ length: 8 }, (_, i) => i * 100 - 2000),
        topography: kind === 'seabed' ? Int16Array.from({ length: 32 }, (_, i) => i * 50 - 5000) : undefined,
        terrain: new Uint8Array(8).fill(1),
        cultures: [],
        countries: [{ id: 1, color: '#bbb', name: 'cityland', year: 123, timeline: [{ year: 123, capital: 0 }] }],
        wonders: [],
        provinces: [{ name: 'cityprovince', year: 123, capital: 0 }],
        cities: [0, 1].map((id) => ({
            id,
            capital: id === 0,
            country: 1,
            province: 1,
            year: 123,
            name: 'city' + id,
            x: id,
            y: id,
            aquatic: id === 0,
            timeline: [{ year: 123, pop: 1600, country: 1 }]
        }))
    };
}

function scene() {
    const symbols = [],
        entered = [];
    const ctx = new Proxy({ measureText: () => ({ width: 25 }) }, { get: (t, p) => t[p] || noop });
    const nodes = { stage: { append: (el) => (nodes[el.id] = el) }, globeWrap: { hidden: true } };
    const document = {
        body: { classList: { toggle: noop } },
        getElementById: (id) => nodes[id],
        createElement: () => ({
            children: [],
            querySelector: () => ({ setAttribute: noop }),
            getContext: () => ctx
        })
    };
    const window = {
        Timeline: { pause: noop },
        DataWonders: { deepChange: noop },
        MapIcons: { drawCity: (ctx, x, y, rank, style) => style.r },
        City: { openDeep: (kind, id) => entered.push([kind, id]) },
        CompoMap: { ready: () => true },
        DeepRelief: { draw: noop, bake: () => ({ width: 4096 }) }
    };
    const LandmarkKits = { seed: () => 1, draw: (_, proto) => symbols.push(proto) };
    vm.runInNewContext(source, { window, document, clearTimeout, LandmarkKits });
    const map = {
        W: 8,
        H: 4,
        vw: 600,
        vh: 370,
        dpr: 1,
        cv: { width: 600, height: 370 },
        view: { x: 100, y: 0, s: 50 },
        cancelTiles: noop,
        draw: noop,
        flyTo: noop,
        copies: () => [0],
        zoomRel: () => 5,
        scheduleFrame: noop,
        detail: { inTerrain: false },
        terrain3d: {
            active: true,
            deepSymbol(design, gx, gy) {
                symbols.push(design.landform ?? design.deep);
                const [x, y] = project(gx, gy);
                return { x, y, top: 20, bottom: 8, radius: 12, hidden: false };
            }
        }
    };
    const deep = window.DeepMap;
    const app = {
        data: { cfg: { magic: { enabled: true, cave: true, seabed: true } } },
        map,
        topic: () => 'terrain',
        onHover: noop,
        refreshLegend: noop,
        call: async (_, { layerKind }) => ({ data: layer(layerKind) })
    };
    deep.reset(app);
    return { app, map, ctx, deep, nodes, symbols, entered, timeline: window.Timeline, relief: window.DeepRelief };
}

test('deep terrain: both layers use the global grid and preserve relief above the clipping plane', async () => {
    const { deep, map } = scene();
    for (const kind of ['cave', 'seabed']) {
        await deep.open(kind);
        assert.equal(deep.kind, kind);
        const { full, fullW, fullH } = deep.terrainGrid();
        assert.deepEqual([fullW, fullH, full.length], [map.W, map.H, map.W * map.H]);
        assert.ok(Math.min(...full) > 0 && Math.max(...full) < 9200);
        assert.ok(full[3] < full[27], 'deeper cells must remain lower');
        assert.equal(deep.layer.height[0], -2000, 'inspection still reports the signed bed elevation');
    }
});

for (const kind of ['cave', 'seabed']) {
    test('deep terrain: ' + kind + ' shows one landmark without circles on the covered cells', async () => {
        const { deep, map, ctx, symbols } = scene();
        const [proto, name] = kind === 'cave' ? ['cave-curtains', '星垂石幕'] : ['sea-ribbons', '渊流光带'];
        await deep.open(kind);
        deep.layer.cities = [];
        deep.layer.wonders.push({ index: 0, x: 3, y: 1, year: 0, proto, name, magic: true, cells: [1, 2, 6, 7] });
        const names = [];
        ctx.fillText = (text) => names.push(text);
        ctx.arc = () => assert.fail('A landmark footprint should not draw circles over the terrain');
        deep.drawLabels(map, ctx, project);
        assert.ok(deep.move(240, 230));
        assert.ok(deep.move(240, 250));
        map.terrain3d.active = false;
        deep.draw();
        assert.ok(deep.move(450, 150));
        assert.ok(deep.move(450, 179));
        assert.deepEqual(symbols, [proto, proto]);
        assert.deepEqual(names, [name, name]);
    });

    test('deep terrain: ' + kind + ' models, projected picking and flat map restoration', async () => {
        const { deep, map, nodes, ctx, symbols, entered } = scene();
        await deep.open(kind);
        deep.syncTerrain();
        assert.equal(nodes['deep-map'].hidden, true);
        deep.drawTerrain(map, ctx, false);
        deep.drawLabels(map, ctx, project);
        assert.deepEqual(symbols, kind === 'seabed' ? ['reef', 'sealed'] : ['cave', 'cave']);
        assert.ok(deep.move(280, 91)); // roof, 19 px above ground
        assert.ok(deep.move(305, 110)); // name
        assert.equal(deep.move(150, 50), false);
        deep.click(280, 91);
        deep.click(305, 110);
        deep.click(240, 150);
        assert.deepEqual(entered, [
            [kind, 0],
            [kind, 0],
            [kind, 1]
        ]);
        map.detail.inTerrain = true;
        deep.syncTerrain();
        assert.equal(nodes['deep-card'], undefined);
        assert.equal(nodes['deep-mode'], undefined);
        deep.click(280, 91);
        assert.equal(entered.length, 3);
        map.detail.inTerrain = map.terrain3d.active = false;
        deep.draw();
        assert.equal(nodes['deep-map'].hidden, false);
        assert.equal(nodes['deep-select'], undefined);
        assert.ok(deep.move(150, 50));
        assert.equal(deep.move(280, 91), false);
    });
}

test('history search distinguishes a capital, its province and its country on both layers', async () => {
    for (const kind of ['cave', 'seabed']) {
        const { deep, timeline, entered } = scene();
        await deep.open(kind);
        deep.historyMode(true);
        const opened = [];
        timeline.inspectCity = (id) => opened.push(['city', id]);
        timeline.openProv = (region) => opened.push(['province', region]);
        timeline.setFocus = (id) => opened.push(['country', id]);
        for (const name of ['city0', 'cityprovince', 'cityland']) {
            const [hit] = deep.search(name);
            assert.equal(hit.name, name);
            deep.locateResult(hit);
        }
        assert.deepEqual(opened, [['city', 0], ['province', 1], ['country', 0]]);
        assert.deepEqual(entered, []);
    }
});

test('changing from flat to 3D while waiting discards the old layer request', async () => {
    const { deep, map } = scene();
    map.terrain3d.active = false;
    const loading = deep.open('cave');
    map.terrain3d.active = true;
    await loading;
    assert.equal(deep.kind, '');
    assert.equal(deep.layer, null);
    await deep.open('cave');
    assert.equal(deep.kind, 'cave');
});

test('a failed terrain bake leaves the previous layer usable and retries with fresh data', async () => {
    const { app, deep, relief } = scene();
    const calls = [];
    const messages = [];
    app.toast = (message) => messages.push(message);
    app.call = async (_, { layerKind }) => {
        calls.push(layerKind);
        return { data: layer(layerKind) };
    };
    await deep.open('cave');
    const cave = deep.layer;
    const bake = relief.bake;
    relief.bake = () => {
        throw new Error('invalid relief');
    };
    await deep.open('seabed');
    assert.equal(deep.kind, 'cave');
    assert.equal(deep.layer, cave);
    assert.match(messages.at(-1), /地图载入失败.*invalid relief/);
    relief.bake = bake;
    await deep.open('seabed');
    assert.equal(deep.kind, 'seabed');
    assert.deepEqual(calls, ['cave', 'seabed', 'seabed']);
});
