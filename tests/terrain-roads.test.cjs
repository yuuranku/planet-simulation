'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-roads.js'), 'utf8');
const { routes, mesh, crossings, widths } = vm.runInNewContext(src + '\nTerrainRoads;');
const line = (...v) => Float32Array.from(v);
function frame(trunk, regional = [], local = []) {
    return { lines: { trunk, regional, local }, rail: [], level: 3, zoom: 144, bridges: [] };
}
const rect = { left: -4, right: 4, top: 35, bottom: 45 };
const camera = {
    width: 920,
    height: 640,
    scale: 70,
    cos: 1,
    sin: 0,
    tiltCos: 0.56,
    tiltSin: 0.83,
    lift: 0.023,
    focal: 1568,
    cx: 0,
    cy: 40
};

test('分级沿用既有路网，不把航线做成路面。全图仍保留独立铁路线', () => {
    const a = line(0, 40, 2, 41);
    const f = frame([a], [a], [a]);
    f.lines.sea = [a];
    f.lines.river = [a];
    f.rail = [a];
    for (const [level, expected] of [
        [0, [3]],
        [1, [1, 0, 3]],
        [2, [2, 1, 0, 3]],
        [3, [2, 1, 0, 3]]
    ]) {
        f.level = level;
        assert.deepEqual(
            Array.from(routes(f, 500), (p) => p.grade),
            expected
        );
    }
    for (const z of [3, 18, 65, 144]) {
        const [trunk, regional, local] = widths(z);
        assert.ok(trunk > regional && regional > local && local > 0 && trunk < 7);
    }
});

test('道路跨越经度接缝，贴地断面共用接边，弧长连续且不修改原路线', () => {
    const raw = line(498, 40, 499, 40, 499, 40, 1, 40, 2, 40);
    const source = raw.slice();
    const paths = routes(frame([raw]), 500);
    assert.equal(paths[0].right - paths[0].left, 4);
    assert.deepEqual(raw, source);
    const { vertices, indices } = mesh(paths, rect, 500, 80, false);
    assert.ok(indices.length > 0 && indices.length % 3 === 0);
    const count = vertices.length / 7;
    assert.ok(indices.every((i) => i < count));
    assert.ok(vertices.every(Number.isFinite));
    const middle = [];
    for (let i = 0; i < vertices.length; i += 7) {
        assert.ok(Math.abs(vertices[i]) <= 2);
        if (vertices[i + 4] === 0) middle.push(vertices[i + 5]);
    }
    assert.equal(middle[0], 0);
    assert.equal(middle.at(-1), 4);
    assert.ok(middle.every((s, i) => !i || s > middle[i - 1]));
    assert.equal(mesh(paths, { ...rect, left: 210, right: 222 }, 500, 80, false).indices.length, 0);
});

test('长直路只细分视口内路段，小屏降低断面数量，场外点不改变路面纹理相位', () => {
    const paths = routes(frame([line(400, 40, 100, 40)]), 500);
    const full = mesh(paths, rect, 500, 106, false);
    const small = mesh(paths, rect, 500, 106, true);
    assert.ok(full.vertices.length < 30000);
    assert.ok(small.vertices.length < full.vertices.length);
    assert.ok(Math.abs(full.vertices[5] - 96) < 0.15);
    assert.equal(mesh(routes(frame([line(5, 6, 5, 6)]), 500), rect, 500, 106, false).indices.length, 0);
});

test('进城短折返收顺，接入点与实测桥位保持原坐标', () => {
    const p = line(0, 40, 0, 41, 0.1, 40.7, 0.14, 40.5, 0.2, 40.2, 0.25, 40, 0.1, 39, 1, 38, 2, 37);
    const f = frame([p], [line(0.2, 40.2, 1, 42)]);
    f.bridges.push([0.55, 38.5, 0, 0, 2, 1, 0, 14]);
    const trunk = routes(f, 500).find((t) => t.grade === 0);
    const has = (x, y) =>
        trunk.points.some((value, i) => !(i % 2) && Math.hypot(value - x, trunk.points[i + 1] - y) < 0.0001);
    assert.ok(has(0, 40) && has(2, 37) && has(0.2, 40.2) && has(0.1, 39) && has(1, 38));
    assert.ok(!has(0, 41));
});

test('桥梁随河流和道路级别显示，避开大型桥梁工程，跨经线朝向一致', () => {
    const f = frame([]);
    f.bridges = [
        [499, 40, 0.7, 0, 4, 1, 0, 2],
        [1, 39, 0.3, 1, 2, 2, 0, 2],
        [1, 41, 0, 2, 1, 3, 0, 2],
        [400, 40, 0, 0, 2, 1, 0, 2]
    ];
    for (let level = 0; level <= 3; level++) {
        f.level = level;
        const spans = crossings(f, camera, 500, null);
        assert.equal(spans.length, level);
        if (level) {
            assert.equal(spans[0].x, -1);
            assert.equal(spans[0].angle, 0.7);
            assert.equal(spans[0].width, widths(144)[0]);
            assert.ok(spans[0].length > 4 * spans[0].width);
        }
    }
    const existing = { workPoints: [{ x: -1, y: 40, work: { proto: 'work-bridge' }, seg: {} }] };
    assert.equal(crossings(f, camera, 500, existing).length, 2);
    existing.workPoints[0].seg.now = 'superseded';
    assert.equal(crossings(f, camera, 500, existing).length, 3);
});

test('快速放大时旧地形纹理仍覆盖全球，只为相机附近道路上传细分网格', () => {
    const { create } = vm.runInNewContext(src + '\nTerrainRoads;', { terrainProjection: '', terrainGround: '' });
    const uploads = [];
    const gl = new Proxy(
        { bufferData: (_, data) => uploads.push(data.length) },
        { get: (obj, key) => obj[key] ?? (() => {}) }
    );
    const renderer = create(gl, () => ({}), false, 500);
    const view = frame([line(-2, 40, 2, 40), line(100, 40, 200, 40)]);
    const globe = { left: -250, right: 250, top: 0, bottom: 250, w: 500, h: 250 };
    const draw = () => renderer.draw(view, camera, globe, globe, 120, 60, false, []);
    view.visible = rect;
    draw();
    const local = mesh(routes(frame([view.lines.trunk[0]]), 500), rect, 500, camera.scale, false);
    assert.deepEqual(uploads, [local.vertices.length, local.indices.length]);
    draw();
    assert.equal(uploads.length, 2, '同一视野复用网格');
    view.visible = { ...rect, left: 120, right: 128 };
    draw();
    assert.equal(uploads.length, 4, '越出缓存区域后更新路面');
});
