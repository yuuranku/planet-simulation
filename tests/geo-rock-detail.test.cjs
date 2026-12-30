'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const earthFields = require('./helpers/geo-earth.cjs');
global.self = global.window = global;
require('../site/engine/core/noise-core.js');
require('../site/engine/core/geology.js');

const cfg = { seed: 6371, radius: 6371 };
const W = 32,
    H = 16,
    cW = 8,
    cH = 4,
    n = W * H;
const at = (x, y) => y * W + x;
function fixture() {
    const elev = new Float32Array(n).fill(300);
    elev[at(1, 1)] = 410;
    return {
        P: { W, H, cW, cH, elev, tectonic: new Uint16Array(cW * cH), cores: [{}] },
        Cl: { Tann: new Float32Array(n).fill(20), Pann: new Float32Array(n).fill(1300) },
        Hy: { q: new Float32Array(n), qth: 10, down: new Int32Array(n).fill(-1), lake: new Uint8Array(n) }
    };
}

test('同一区域内，坡差与活动断裂共同控制结晶岩出露，山脊不抹平相邻低地', () => {
    const world = fixture();
    const ridge = at(9, 9),
        foot = at(8, 9);
    world.P.elev[ridge] = 900;
    const before = Geology.build(world, cfg);
    assert.notEqual(before.rockDisplay[ridge], 3);
    world.P.tectonic[2 * cW + 2] = (127 << 9) | (3 << 4);
    const after = Geology.build(world, cfg);
    assert.equal(after.rockDisplay[ridge], 3);
    assert.notEqual(after.rockDisplay[foot], 3);
    assert.deepEqual(Geology.build(world, cfg), after);
    world.P.tectonic.fill(0);
    world.P.elev[ridge] = 1900;
    assert.equal(Geology.build(world, cfg).rockDisplay[ridge], 3);
});

test('冲积覆盖沿缓河与相邻低岸扩展，跨经度接缝，排除峡谷壁、陡落河段、海和湖', () => {
    const { P, Cl, Hy } = fixture();
    const channel = at(0, 8),
        bank = at(31, 8),
        cliff = at(1, 8),
        lake = at(0, 7),
        sea = at(0, 9),
        rapid = at(9, 8);
    P.elev[bank] += 5;
    P.elev[cliff] += 140;
    P.elev[sea] = -400;
    P.elev[rapid] = 900;
    Hy.lake[lake] = 1;
    for (const i of [channel, rapid, sea, lake]) Hy.q[i] = 100;
    Hy.down[rapid] = at(10, 8);
    Hy.down[channel] = lake;
    const { rockDisplay, regolithAndConfidence: cover } = Geology.build({ P, Cl, Hy }, cfg);
    assert.equal(cover[bank] & 1, 1);
    assert.equal(cover[channel] & 1, 1);
    for (const i of [sea, lake, cliff, rapid, at(30, 8), at(1, 7)]) assert.equal(cover[i] & 1, 0);
    assert.equal(rockDisplay[sea], 1);
    assert.equal(rockDisplay[lake], 8);
});

test('同一干旱粗格内按实际排水图区分闭流与外泄，手绘优先且不能覆盖海面', () => {
    const world = fixture();
    const { P, Cl, Hy } = world;
    const closed = at(9, 9),
        open = at(10, 9),
        sea = at(11, 9);
    Cl.Pann.fill(0);
    P.elev[sea] = -400;
    Hy.filled = P.elev.slice();
    Hy.filled[closed] += 60;
    Hy.filled[open] += 60;
    Hy.down[open] = sea;
    const { rockDisplay, regolithAndConfidence: cover } = Geology.build(world, cfg);
    assert.equal(rockDisplay[closed], 7);
    assert.notEqual(rockDisplay[open], 7);
    assert.equal(cover[closed] >> 4, 14);
    assert.equal(cover[closed] & 8, 8);
    assert.equal(cover[open] & 8, 0);
    world.geoEdits = {
        geoRockIdx: [closed, sea],
        geoRockVal: [4, 4],
        geoOreIdx: [],
        geoOreGrade: [],
        geoOreKind: []
    };
    const edited = Geology.build(world, cfg);
    assert.equal(edited.rockDisplay[closed], 4);
    assert.equal(edited.regolithAndConfidence[closed] >> 4, 15);
    assert.equal(edited.rockDisplay[sea], 1);
    assert.equal(edited.rockDisplay[open], rockDisplay[open]);
});

test('地球陆地岩性变化不再集中于粗格边界，区域矿带保持陆地落点', () => {
    const world = earthFields();
    const {
        W,
        H,
        cW,
        cH,
        elev,
        terrainImport: { lakes }
    } = world.P;
    const { rockDisplay, deposits } = Geology.build(world, cfg);
    let changes = 0,
        aligned = 0;
    for (let y = 0; y < H; y++)
        for (let x = 1; x < W; x++) {
            const i = y * W + x;
            if (elev[i] <= 0 || elev[i - 1] <= 0 || lakes[i] || lakes[i - 1] || rockDisplay[i] === rockDisplay[i - 1])
                continue;
            changes++;
            if (Math.floor((x * cW) / W) !== Math.floor(((x - 1) * cW) / W)) aligned++;
        }
    assert.ok(changes > cW * cH * 0.1);
    assert.ok(aligned / changes < cW / W + 0.08, '横向变化中落在粗格线的比例应接近粗格线的自然占比');
    let exposedTin = 0;
    for (let k = 0; k < deposits.count; k++) {
        const i = deposits.headCell[k];
        assert.ok(elev[i] > 0 && !lakes[i]);
        if (deposits.origin[k] !== 0 || Geology.resources[deposits.resource[k]] !== 'tin') continue;
        const x = Math.floor(((i % W) * cW) / W),
            y = Math.floor((Math.floor(i / W) * cH) / H);
        const center = Math.floor(((y + 0.5) * H) / cH) * W + Math.floor(((x + 0.5) * W) / cW);
        if (i === center || elev[center] <= 0 || lakes[center]) continue;
        assert.notEqual(rockDisplay[center], 3);
        assert.equal(rockDisplay[i], 3);
        exposedTin++;
    }
    assert.ok(exposedTin > 0, '原生锡矿应优先选择同一区域实际出露的花岗岩与变质岩');
});
