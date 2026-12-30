'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-works.js'), 'utf8');
const { build } = vm.runInNewContext(source + '\n;TerrainWorks;', { Float32Array });
const camera = {
    width: 1280,
    height: 800,
    cx: 110,
    cy: 40,
    scale: 800,
    focal: 1960,
    cos: 1,
    sin: 0,
    tiltCos: Math.SQRT1_2,
    tiltSin: Math.SQRT1_2,
    lift: 0.02,
    sea: 0
};
const route = [
    [109.5, 40],
    [110, 40],
    [110, 40],
    [110.2, 40.12],
    [110.5, 40.12]
];
const ridge = (x) => 36 + Math.cos(2 * Math.PI * x) * 21;
function line(style, pts = route, seg = {}) {
    return { workHits: [{ work: { style }, seg, pts }], workPoints: [] };
}
function point(proto, travelPts) {
    return { workHits: [], workPoints: [{ work: { proto: 'work-' + proto }, seg: { travelPts }, x: 110, y: 40 }] };
}
function valid(mesh, label) {
    assert.ok(mesh instanceof Float32Array && mesh.length > 0, label);
    assert.equal(mesh.length % 18, 0, label);
    assert.ok(
        mesh.every((v, i) => Number.isFinite(v) && (i % 6 < 3 || (v >= 0 && v <= 1))),
        label
    );
}
test('3D 重大工程沿实有线路与代表点生成，所有顶点的坐标和颜色有效', () => {
    for (const kind of ['wall', 'beacon', 'coastdef', 'canal', 'rail', 'plank', 'road'])
        valid(build(line(kind), camera, 10, ridge), kind);
    for (const kind of [
        'bridge',
        'dam',
        'tunnel',
        'seawall',
        'levee',
        'terraces',
        'irrigation',
        'polder',
        'marsh-drain',
        'tuntian',
        'qanat'
    ])
        valid(build(point(kind), camera, 10, ridge), kind);
});
test('长城爬升至山脊，残墙和烽燧线使用不同几何，已被替代路段不可见', () => {
    const mesh = build(line('wall'), camera, 10, ridge);
    assert.deepEqual(mesh, build(line('wall'), camera, 10, ridge));
    let edge = -Infinity,
        peak = -Infinity;
    for (let i = 0; i < mesh.length; i += 6) {
        if (mesh[i] < -365) edge = Math.max(edge, mesh[i + 2]);
        if (Math.abs(mesh[i]) < 20) peak = Math.max(peak, mesh[i + 2]);
    }
    assert.ok(Number.isFinite(edge) && peak - edge > 12);
    assert.ok(build(line('wall', route, { now: 'ruin' }), camera, 10, ridge).length < mesh.length);
    assert.ok(build(line('beacon'), camera, 10, ridge).length < mesh.length);
    assert.equal(build(line('beacon', route, { supersededBy: 'wall' }), camera, 10, ridge).length, 0);
});
test('跨川大桥与所在道路的方向一致', () => {
    const bridge = build(point('bridge', [110, 39, 110, 41]), camera, 10, ridge);
    let x = 0,
        y = 0;
    for (let i = 0; i < bridge.length; i += 6) {
        x = Math.max(x, Math.abs(bridge[i]));
        y = Math.max(y, Math.abs(bridge[i + 1]));
    }
    assert.ok(y > x * 4);
});
test('高倍视野先裁剪跨屏长线再采样，屏外和全图视野不分配工程三角面', () => {
    let samples = 0;
    const at = (x) => {
        samples++;
        return ridge(x);
    };
    const wall = line('wall', [
        [0, 40],
        [700, 40]
    ]);
    assert.equal(build(wall, { ...camera, scale: 2 }, 10, at).length, 0);
    assert.equal(build(wall, { ...camera, cy: 60 }, 10, at).length, 0);
    assert.equal(samples, 0);
    const geometry = build(wall, camera, 10, at);
    assert.ok(geometry.length > 0 && samples < 1000);
    assert.ok(
        build({ workHits: Array(8).fill(wall.workHits[0]), workPoints: [] }, camera, 10, at).length <= 18000 * 18
    );
});

const crossing = { x: 110, y: 40, width: 6, length: 24, angle: Math.PI / 2, grade: 0 };
const empty = { workHits: [], workPoints: [] };
test('普通路桥沿实际过河方向跨越两岸，高差保留且拱中留空', () => {
    const slope = (_, y) => 20 + ((y - camera.cy) * camera.scale) / 6;
    const mesh = build(empty, camera, 10, slope, [crossing]);
    valid(mesh, '三孔石桥');
    let center = Infinity;
    const ends = new Set();
    for (let i = 0; i < mesh.length; i += 6) {
        const x = mesh[i],
            y = mesh[i + 1],
            z = mesh[i + 2];
        assert.ok(Math.abs(x) < 4.3 && Math.abs(y) < 13);
        if (Math.abs(y) < 0.01) center = Math.min(center, z);
        if (Math.abs(Math.abs(y) - 12) < 0.01 && Math.abs(z - (20 + y / 6 + 0.6)) < 0.001) ends.add(Math.sign(y));
    }
    assert.equal(ends.size, 2);
    assert.ok(center > 23, '桥拱下方留有通水断面');
});
test('驿道石桥、官道单拱桥和乡道木桥使用各自的几何，缩远时减少细节', () => {
    const counts = [0, 1, 2].map((grade) => {
        const mesh = build(empty, camera, 10, ridge, [{ ...crossing, grade }]);
        const far = build(empty, camera, 10, ridge, [{ ...crossing, grade, width: 2, length: 8 }]);
        valid(mesh, '近处');
        valid(far, '远处');
        assert.ok(mesh.length > far.length);
        return mesh.length;
    });
    assert.equal(new Set(counts).size, 3);
});
test('普通路桥独立于大型工程的缩放阈值，并保留工程预算和完整桥跨', () => {
    const far = { ...camera, scale: 2 };
    const one = build(empty, far, 10, ridge, [crossing]);
    valid(one, '远处路桥');
    assert.deepEqual(build(line('wall'), far, 10, ridge, [crossing]), one);
    const wall = build(line('wall'), camera, 10, ridge);
    const both = build(line('wall'), camera, 10, ridge, Array(1000).fill(crossing));
    assert.ok(both.length > wall.length && both.length <= 18000 * 18);
    assert.deepEqual(both.subarray(0, wall.length), wall);
    assert.equal((both.length - wall.length) % one.length, 0);
    assert.equal(build(empty, camera, 10, assert.fail, [{ ...crossing, x: -110 }]).length, 0);
});
