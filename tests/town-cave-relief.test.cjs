'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ Math });
context.self = context;
for (const item of ['core/noise-core', 'town/landmark-plan', 'town/landmark-sections', 'town/landmark-terrain']) {
    const filename = path.join(__dirname, '../site/engine', item + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const terrain = vm.runInContext('LandmarkTerrain', context);
const half = 1100;
const nf = 241;
const cf = (2 * half) / (nf - 1);
const center = (nf * nf - 1) / 2;

function cave(id, form, angle = 0) {
    const grid = {
        nf,
        cf,
        dem: new Float32Array(nf * nf).fill(118),
        depth: new Float32Array(nf * nf).fill(-118),
        kind: new Uint8Array(nf * nf),
        wd: new Float32Array(nf * nf).fill(1000)
    };
    const { site } = terrain.sculpt(grid, {
        id,
        form,
        half,
        siteHalf: half,
        heading: Math.PI / 2 + angle,
        seaHeading: 0
    });
    const index = (x, y) => center + Math.round(x / cf) + nf * Math.round(y / cf);
    const height = (u, v) => grid.dem[index(u * site.unit, v * site.unit)];
    assert.ok(grid.dem.every(Number.isFinite));
    return { ...grid, ...site, index, height };
}

function assertBoundedWater(g) {
    assert.ok(g.depth.some((z) => z > 0));
    for (let i = 0; i < g.kind.length; i++) {
        if (!g.kind[i]) continue;
        const x = (i % nf) * cf - half;
        const y = Math.floor(i / nf) * cf - half;
        assert.ok(Math.max(Math.abs(x), Math.abs(y)) < 0.75 * half, 'water escaped the survey');
    }
}

test('九叠盲瀑保留九道落差，水面止于河床，旋转后也不淹没外沿', () => {
    for (const [form, angle] of [
        [1952217513, 0],
        [2224302284, 0.23],
        [419, 1.28],
        [1172, -0.78]
    ]) {
        const g = cave('cave-cascades', form, angle);
        const falls = g.features.filter((q) => q.type === 'lipFall');
        const levels = new Map();
        for (const q of falls) {
            const i = g.index(q.x, q.y);
            assert.ok(g.depth[i] > 0);
            const k = Math.floor(q.key / 128);
            const level = g.dem[i] + g.depth[i];
            levels.set(k, Math.min(level, levels.get(k) ?? Infinity));
        }
        assert.equal(levels.size, 9);
        for (let j = 2; j <= 9; j++) assert.ok(levels.get(j) < levels.get(j - 1));
        assertBoundedWater(g);
    }
});

test('巨蚌珠池和雪花石海只在盆地蓄水，晶簇从池边延伸到外侧', () => {
    const pool = cave('cave-pearl', 3389408224, 0.41);
    const roses = cave('cave-roses', 1845928432, -0.72);
    for (const g of [pool, roses]) {
        assert.ok(g.depth[center] > 0);
        assertBoundedWater(g);
        const crystals = g.features.filter((q) => q.type === 'calciteRose');
        assert.ok(crystals.some((q) => g.kind[g.index(q.x, q.y)]));
        assert.ok(crystals.some((q) => !g.kind[g.index(q.x, q.y)]));
    }
});

test('洞厅流石沿通道形成大小不同的簇，根筏可以跨越浅水与泥滩', () => {
    const first = cave('cave-pillars', 1036949146);
    const again = cave('cave-pillars', first.form);
    assert.deepEqual(first.features, again.features);
    assert.deepEqual(first.dem, again.dem);
    assert.notDeepEqual(first.dem, cave('cave-pillars', 912).dem);
    const pillars = first.features.filter((q) => q.type === 'flowstone');
    assert.ok(pillars.length > 12);
    const sizes = pillars.map((q) => q.size);
    assert.ok(Math.max(...sizes) > 3 * Math.min(...sizes));
    assert.ok(first.height(0, 0) < first.height(8, 0));
    const marsh = cave('cave-roots', 112);
    const wet = marsh.features.map((q) => marsh.depth[marsh.index(q.x, q.y)] > 0);
    assert.ok(wet.includes(true) && wet.includes(false));
    assertBoundedWater(marsh);
});

test('化石廊的层岩进入测绘高程，眠桥下有峡谷且两端保留支撑', () => {
    const gallery = cave('cave-fossils', 111805882);
    const shells = gallery.features.filter((q) => q.type === 'ammonite');
    assert.ok(shells.length > 0);
    for (const q of shells) {
        const i = gallery.index(q.x, q.y);
        const dx = gallery.dem[i + 1] - gallery.dem[i - 1];
        const dy = gallery.dem[i + nf] - gallery.dem[i - nf];
        assert.ok(Math.atan2(Math.hypot(dx, dy), 2 * cf) < Math.PI / 3, 'shell stretched over a cliff');
    }
    for (const u of [-7, -4, 0, 4, 7]) {
        assert.ok(gallery.height(u, -9) - gallery.height(u, 1) > 2 * gallery.unit);
    }
    const bridge = cave('cave-sleeper', 207);
    for (const u of [-7.8, 7.8]) {
        assert.ok(bridge.height(u, 0) - bridge.height(0, 0) > bridge.unit);
    }
});
