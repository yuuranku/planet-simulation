'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = vm.createContext({ cityProjectionGLSL: '', cityWaterGLSL: '', cityTurfGLSL: '' });
for (const file of ['core/noise-core', 'app/terrain-settlements', 'app/city-wonders', 'app/city-districts', 'town/civic-prefabs']) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const district = vm.runInContext('CityDistricts', context);
const flatGround = () => 0;
function layout(form) {
    return {
        half: 1500,
        params: { wonderCityForm: form },
        blocks: [{ bbox: [-410, -215, 410, 215] }, { village: true, bbox: [-1330, -810, -1240, -700] }],
        water: [],
        roads: [],
        creeks: [],
        cityDetails: [{ parts: Float32Array.of(-10, -6, 10, -6, 10, 6, -10, 6) }]
    };
}
function range(mesh) {
    assert.ok(mesh.data.length > 0 && mesh.data.length % 24 === 0 && mesh.data.every(Number.isFinite));
    let lo = Infinity,
        hi = -Infinity;
    for (let k = 2; k < mesh.data.length; k += 8) {
        lo = Math.min(lo, mesh.data[k]);
        hi = Math.max(hi, mesh.data[k]);
    }
    return [lo, hi];
}
test('浮岛包围城区、排除远郊，河流延续至崖口，岩层下垂', () => {
    const sk = layout('city-floating');
    const bounds = district.extent(sk);
    assert.equal(bounds.cx, 0);
    assert.equal(bounds.cy, 0);
    const rock = district.build({ sk }, null, bounds, flatGround).district;
    const [low, high] = range(rock);
    assert.ok(low < -160 && high > 4);
    sk.water.push({ pts: [-1200, -100, 1200, -100, 1200, 100, -1200, 100] });
    const water = district.build({ sk }, null, bounds, flatGround).district;
    range(water);
    assert.notEqual(water.data.length, rock.data.length);
});
test('地下城复制高程，不累积挖深，洞壁和晶簇露出地表', () => {
    const sk = layout('city-under'),
        b = district.extent(sk);
    const grid = { half: 1500, rim: 1, reach: 720, heights: new Float32Array(17 * 17) };
    const h = district.excavate(grid, b);
    assert.deepEqual(h, district.excavate(grid, b));
    assert.equal(grid.heights[144], 0);
    assert.ok(h[144] < -25 && h[0] === 0);
    const [, high] = range(district.build({ sk }, grid, null, flatGround).district);
    assert.ok(high > 20);
});
test('寺塔只替换被选定的楼房，保留同地块其它房屋', () => {
    const sk = layout('city-temples');
    sk.cityDetails[0].parts = Float32Array.of(20, 0, 24, 0, 24, 4, 20, 4, -10, -6, 10, -6, 10, 6, -10, 6);
    const { reserved, district: temple } = district.build({ sk }, null, null, flatGround);
    assert.equal(reserved.size, 1);
    assert.equal(reserved.get(0), 1);
    assert.ok(range(temple)[1] > 21);
});
function court(kind, deep, w = 20, d = 24, seed = 173) {
    const sk = layout('');
    const cave = deep.kind === 'cave';
    sk.params.seed = seed;
    sk.deep = { cave, sealed: !cave && !deep.aquatic };
    const b = {
        id: 19,
        courtFrame: { x: 120, y: -70, angle: 1.3, w, d, entry: d + 5 },
        wonderQuarter: kind,
        poly: [-80, -80, 80, -80, 80, 80, -80, 80]
    };
    b.civicAssembly = context.TownCivicPrefabs.assemble(b, () => false, cave ? 'dwarven' : 'astral', seed);
    sk.blocks = [b];
    const renderer = { sk, wonderInput: { deep } };
    return { renderer, b, model: district.build(renderer, null, null, flatGround).district };
}
test('地下院落的菌床、矿井和热泉在各自院址生成', () => {
    const sample = (kind, deep) => {
        const { model } = court(kind, { kind: kind === 'deep-pump' ? 'seabed' : 'cave', ...deep });
        assert.ok(model.left > 90 && model.right < 150);
        return range(model)[1];
    };
    assert.ok(sample('deep-beds', {}) > 3);
    assert.ok(sample('deep-vault', { ore: 87 }) > 24);
    assert.ok(sample('deep-cistern', { heat: 80 }) > sample('deep-cistern', { heat: 30 }));
    assert.ok(sample('deep-pump', { heat: 80 }) > 10);
});

test('深层街区在旋转狭地、普通地和大院内按实测位置贴地，主入口和侧巷畅通', () => {
    for (const kind of ['vault', 'cistern', 'beds', 'reef', 'pump', 'seal']) {
        for (const [w, d] of [[7, 8], [12, 11], [20, 24], [31, 26], [38, 32]]) {
            const { b, model, renderer } = court('deep-' + kind, {
                kind: ['vault', 'cistern', 'beds'].includes(kind) ? 'cave' : 'seabed',
                aquatic: kind === 'reef', ore: 85, heat: 80
            }, w, d);
            const { x, y, angle } = b.courtFrame, c = Math.cos(angle), s = Math.sin(angle);
            const key = (u, v) => Math.round(u * 100) + '/' + Math.round(v * 100);
            const transforms = new Set();
            let depth = 0;
            const noop = () => {};
            district.deepCourt(renderer, b, {
                save() { depth++; },
                restore() { depth--; },
                translate(u, v) { if (depth === 1) transforms.add(key(u, v)); },
                beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop,
                fill: noop, stroke: noop, rotate: noop, ellipse: noop, rect: noop
            });
            assert.equal(depth, 0);
            const anchors = new Set(), footings = new Set(), parts = b.civicAssembly.parts;
            const front = parts[0].v + parts[0].depth / 2;
            let clear = true;
            for (let k = 0; k < model.data.length; k += 8) {
                const a = model.data, dx = a[k] - x, dy = a[k + 1] - y;
                const u = dx * c + dy * s, v = dy * c - dx * s;
                const ax = a[k + 6] - x, ay = a[k + 7] - y;
                const id = key(ax * c + ay * s, ay * c - ax * s);
                anchors.add(id);
                if (a[k + 2] < 0) footings.add(id);
                if (!(Math.abs(u) <= w && Math.abs(v) <= d)) clear = false;
                if (v > front && Math.abs(u) < 1.6) clear = false;
                if (!parts.some(p => key(p.u, p.v) === id) && parts.some(p =>
                    Math.abs(p.u - u) < p.width / 2 + 2.3 && Math.abs(p.v - v) < p.depth / 2
                )) clear = false;
            }
            assert.ok(clear, [kind, w, d].join('/'));
            assert.deepEqual(anchors, transforms);
            assert.deepEqual(anchors, footings);
            for (const p of parts) assert.ok(anchors.has(key(p.u, p.v)));
        }
    }
});

test('菌种窖、育藻床、贝架和鱼篓按实际主产物成形，重绘不变，换种子可变', () => {
    const layout = (source, seed) => {
        const deep = { kind: source === '食用菌' ? 'cave' : 'seabed', source };
        const { model } = court('deep-beds', deep, 25, 29, seed);
        return model.data.filter((_, i) => i % 8 < 3);
    };
    const fish = layout('海鱼', 72);
    assert.deepEqual(layout('海鱼', 72), fish);
    assert.notDeepEqual(layout('海鱼', 12), fish);
    const samples = ['食用菌', '海带', '珍珠贝', '海鱼', '零星采集'].map(source => layout(source, 72));
    assert.equal(new Set(samples.map(data => data.length)).size, samples.length);
});

test('坡下支柱延伸至地表下，最大起伏时不露底，台面和屋顶保持水平', () => {
    const slope = (x, y) => 0.29 * x - 0.13 * y;
    for (const [kind, deep] of [['deep-beds', { kind: 'cave' }], ['deep-reef', { kind: 'seabed', aquatic: true }]]) {
        const { renderer, model } = court(kind, deep, 31, 26);
        const verts = district.build(renderer, null, null, slope).district.data;
        assert.equal(verts.length, model.data.length);
        let extended = 0;
        for (let i = 0; i < verts.length; i += 8) {
            const z = verts[i + 2], original = model.data[i + 2];
            if (original >= 0) {
                assert.equal(z, original);
                continue;
            }
            if (z < original) extended++;
            const rise = slope(verts[i + 6], verts[i + 7]) - slope(verts[i], verts[i + 1]);
            for (const lift of [0.25, 1, 2]) assert.ok(z + lift * rise < 0);
        }
        assert.ok(extended > 0);
    }
});
