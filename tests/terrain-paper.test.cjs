'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-paper.js'), 'utf8');
const scope = { terrainProjection: '', terrainGround: '' };
const { plant, pack, clearance } = vm.runInNewContext(src + '\nTerrainPaper;', scope);

test('综合地图只立起植被，山峰、丘陵、沙丘、石块和涡流都不是植被', () => {
    for (let i = 0; i < 16; i++) {
        assert.equal(plant('M', i), false);
        assert.equal(plant('T', i), i >= 8 && i <= 13);
        assert.equal(plant('W', i), true);
        assert.equal(plant('P', i), [10, 11, 13, 15].includes(i));
        assert.equal(plant('A', i), i === 13);
    }
});

test('纸树保留跨经线根部坐标，镜像和墨色变化复用同一张透明画稿', () => {
    const tree = { image: {}, x: 502.3, y: 14, width: 21, height: 25, alpha: 1, flip: false, tone: 1 };
    const atlas = new Map();
    const marks = pack([tree, { ...tree, x: -4, flip: true, tone: 0.95, alpha: 0.5 }, { ...tree, image: {} }], atlas);
    assert.equal(atlas.size, 2);
    assert.equal(marks.length, 24);
    assert.ok(Math.abs(marks[0] - tree.x) < 0.001);
    assert.equal(marks[8], -4);
    assert.equal(marks[4], marks[12]);
    assert.notEqual(marks[4], marks[20]);
    assert.equal(marks[7], -marks[15]);
    assert.equal(marks[14], 0.5);
    assert.equal(marks[2], marks[10]);
    assert.ok(Math.abs(marks[2] / marks[3] - 21 / 25) < 0.001);
});

test('林间留白按图层分级并识别跨缝副本，不为关闭的交通网络重复绘制路网', () => {
    const seen = [],
        circles = [];
    const ctx = {
        setTransform() {},
        beginPath() {},
        moveTo() {},
        arc(x, y) {
            circles.push([x, y]);
        },
        fill() {},
        stroke(p) {
            seen.push(p);
        },
        getImageData(x, y, w, h) {
            const data = new Uint8Array(w * h * 4);
            data[3] = 255;
            return { data };
        }
    };
    scope.document = { createElement: () => ({ getContext: () => ctx }) };
    const m = {
        vw: 120,
        vh: 90,
        view: { x: -5000, y: 0, s: 10 },
        W: 500,
        level: () => 1,
        lineCopies: () => [1],
        d: {
            cities: [
                { x: 2, y: 3, pop: 100 },
                { x: 7, y: 4, pop: 0 }
            ]
        },
        app: { aux: { rivers: false, cities: true } },
        paths: { roads: { rail: 'rail' } },
        transportVisible: () => true,
        roadView: () => ({ paths: { trunk: 'trunk', regional: 'regional', local: 'local' } })
    };
    const sample = clearance(m, 60);
    assert.deepEqual(seen, ['trunk', 'regional', 'rail']);
    assert.deepEqual(circles, [[2, 3]]);
    assert.equal(sample(500, 0), 0);
    assert.equal(sample(501, 1), 1);
    m.transportVisible = () => false;
    m.app.aux.cities = false;
    seen.length = circles.length = 0;
    clearance(m, 60);
    assert.deepEqual(seen, []);
    assert.deepEqual(circles, []);
});
