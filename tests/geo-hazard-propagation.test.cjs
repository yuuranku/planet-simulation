'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global.window = global;
for (const name of ['noise-core', 'geology', 'ocean', 'hydro-regime', 'hazards'])
    require('../site/engine/core/' + name + '.js');

const W = 96,
    H = 48,
    N = W * H;
const at = (x, y) => y * W + x;
function world(height = 60, scale = 2) {
    const cW = W / scale,
        cH = H / scale;
    const seasons = (v) => Array.from({ length: 4 }, () => new Float32Array(cW * cH).fill(v));
    const cfg = { seed: 50512, geoV: 2, endYear: 4000, radius: 360 };
    const elev = new Float32Array(N).fill(height);
    elev[0] = 500;
    const P = { W, H, cW, cH, elev, tectonic: new Uint16Array(cW * cH) };
    const K = { cW, cH, U: seasons(0), V: seasons(0), Ps: seasons(250), T0: seasons(15) };
    const Cl = { Tann: new Float32Array(N).fill(15), Pann: new Float32Array(N).fill(1000) };
    const Hy = {
        qth: 1,
        q: new Float32Array(N),
        down: new Int32Array(N).fill(-1),
        lake: new Uint8Array(N),
        basinId: new Uint8Array(N).fill(1)
    };
    return { cfg, P, K, Cl, Hy };
}
const build = (w) => GeoSubstrate.buildWorldGeo(w, w.cfg);

test('相反季风分别在两翼落灰，静风径向衰减，跨经度接缝保持连续', () => {
    const w = world();
    w.P.volcanoes = [[0, 24]];
    const value = (field, dx, dy = 0) => field[(12 + dy) * 48 + ((dx + 48) % 48)];
    const calm = build(w).coarse.hazard.volcano;
    assert.ok(value(calm, 0) > value(calm, 1) && value(calm, 1) > value(calm, 4));
    assert.equal(value(calm, -2), value(calm, 2));
    assert.ok(value(calm, 3, 3) < value(calm, 3));
    for (let k = 0; k < 4; k++) w.K.U[k].fill(k % 2 ? 10 : -10);
    const both = build(w).coarse.hazard.volcano;
    assert.equal(value(both, -4), value(both, 4));
    assert.ok(value(both, 4) > value(calm, 4) * 2 && value(both, 4) > value(both, 0, 4) * 2);
    for (const u of w.K.U) u.fill(10);
    const east = build(w).coarse.hazard.volcano;
    assert.ok(value(east, 4) > value(both, 4) && value(east, -4) < value(calm, -4));
});

test('暖海气旋随沿途风场转弯，跨山后衰减，湖泊和冷海不生成风暴', () => {
    const cell = (x, y) => y * 48 + x;
    const path = (turn, ridge, heat, lake = false) => {
        const w = world(-100);
        for (let k = 0; k < 4; k++) {
            w.K.U[k].fill(20);
            for (let x = 6; x <= 13; x++) w.K.T0[k][cell(x, 9)] = heat;
            if (turn)
                for (let y = 0; y <= 9; y++) {
                    w.K.U[k][cell(14, y)] = 0;
                    w.K.V[k][cell(14, y)] = 18;
                }
        }
        if (lake) for (let x = 12; x < 28; x++) for (let y = 18; y < 20; y++) w.Hy.lake[at(x, y)] = 1;
        if (ridge) for (let x = 28; x < 32; x++) for (let y = 0; y < H; y++) w.P.elev[at(x, y)] = ridge;
        return build(w).coarse.hazard.cyclone;
    };
    const straight = path(false, 0, 30),
        curved = path(true, 0, 30);
    assert.ok(straight[cell(17, 9)] > 0 && !straight[cell(14, 6)]);
    assert.ok(curved[cell(14, 6)] > 0 && !curved[cell(17, 9)]);
    assert.ok(path(false, 1, 30)[cell(17, 9)] > path(false, 2500, 30)[cell(17, 9)]);
    assert.ok(path(false, 0, 16).every((v) => !v));
    assert.ok(path(false, 0, 30, true).every((v) => !v));
});

test('同一粗格按河床高差、连通性与堤障细分，探针、重摇和区块危险度同源', () => {
    const w = world(10, 4),
        { elev } = w.P,
        { q, down, lake, basinId } = w.Hy;
    const bed = at(40, 24),
        bank = bed + 1,
        ridge = bed + 2,
        hollow = bed + 3,
        outside = bed + W,
        water = bank + W;
    q[bed] = 100;
    down[bank] = down[outside] = down[water] = bed;
    down[ridge] = bank;
    down[hollow] = ridge;
    basinId[outside] = 2;
    elev[bank] = 11;
    elev[ridge] = 90;
    lake[water] = 1;
    w.Geo = build(w);
    const flood = w.Geo.surface.flood,
        coarse = 6 * 24 + 10;
    assert.equal(w.Geo.schemaVersion, 4);
    assert.equal(w.Geo.coarse.hazard.flood[coarse], flood[bed]);
    assert.ok(flood[bed] > flood[bank] && flood[bank] > 0);
    for (const i of [ridge, hollow, outside, water]) assert.equal(flood[i], 0);
    for (const i of [bed, bank, ridge, hollow, outside, water]) {
        const p = GeoSubstrate.probe(w, i, 'hazard', 1, 0, !lake[i], !!lake[i]);
        assert.equal(p.hazard.flood, flood[i]);
    }
    const snapshot = flood.slice();
    for (const plates of [false, true]) {
        const overlay = GeoSubstrate.overlay(w, 44, 55, plates, plates);
        assert.notEqual(overlay.surface.flood, flood);
        assert.equal(overlay.surface.flood[bed], overlay.coarse.hazard.flood[coarse]);
        assert.equal(overlay.surface.flood[hollow], 0);
        assert.deepEqual(flood, snapshot);
    }
    const center = Int32Array.of(0, 12 * 48 + 20, 12 * 48 + 21);
    const regionOf = new Int32Array(N / 4);
    regionOf[center[1]] = 1;
    regionOf[center[2]] = 2;
    const R = { nR: 2, regionOf, center, edges: [] };
    w.Cv = { hist: { W: 48, H: 24, seaLanes: [], settlements: [] } };
    const { summary: s } = GeoSubstrate.summarizeForRegions(w, R);
    assert.ok(s.hazardFreq.flood[1] > 0 && s.hazardExposure.flood[1] > 0 && s.floodplainShare[1] > 0);
    assert.deepEqual([s.hazardFreq.flood[2], s.hazardExposure.flood[2], s.floodplainShare[2]], [0, 0, 0]);
});

test('编年洪峰不借共用政区串流域，气旋逐区转弯，灾害事实按实际季相发生', () => {
    const nR = 4,
        regionOf = new Int32Array(24);
    // 两水系 1→2→3、2→4。气旋在 2 区转北。
    regionOf.set([1, 2, 3], 6);
    regionOf[1] = 4;
    const R = {
        nR,
        regionOf,
        area: Float32Array.of(0, 1, 0, 0, 0),
        coast: Uint8Array.of(0, 1, 1, 1, 1),
        cx: Float32Array.of(0, 1, 3, 5, 3),
        cy: Float32Array.of(0, 2.5, 2.5, 2.5, 0.5),
        off: Int32Array.of(0, 0, 1, 4, 5, 6),
        nbr: Int32Array.of(2, 1, 3, 4, 2, 2),
        eid: Int32Array.of(0, 0, 1, 2, 1, 2),
        edges: Array.from({ length: 3 }, () => ({ km: 40, sea: 0 }))
    };
    const fields = () =>
        Object.fromEntries(
            ['quake', 'tsunami', 'volcano', 'cyclone', 'flood', 'drought', 'blizzard', 'arcane'].map((k) => [
                k,
                new Float32Array(5).fill(+['flood', 'cyclone'].includes(k))
            ])
        );
    const g = {
        geoV: 2,
        identity: { W: 12, H: 8, cW: 6, cH: 4, endYear: 4000, radius: 360 },
        surface: { marineClass: new Uint8Array(96) },
        regionSummary: { hazardFreq: fields(), hazardExposure: fields(), sedimentRisk: new Float32Array(5) },
        rivers: { count: 2 },
        pulse: {
            endYear: 4000,
            dT: new Float32Array(401),
            dMoisture: new Float32Array(401),
            magicTrend: new Float32Array(401),
            volcanicShock: new Float32Array(401)
        }
    };
    const cells = Int32Array.of(24, 26, 28, 27, 3);
    const pts = Float32Array.from([...cells].flatMap(() => [0, 0, 100, 20, 320, 40, 20]));
    const down = new Int32Array(96).fill(-1);
    down[24] = 26;
    down[26] = 28;
    down[27] = 3;
    const U = Array.from({ length: 4 }, () => new Float32Array(24).fill(8));
    const V = Array.from({ length: 4 }, () => new Float32Array(24));
    for (let k = 0; k < 4; k++) {
        U[k][7] = 0;
        V[k][7] = 8;
    }
    const terrain = { K: { U, V }, Hy: { down, rivers: { offs: [0, 3, 5], cells, pts } } };
    const sample = GeoSubstrate.disasterSampler(g, R, terrain, 4518);
    const facts = sample(50, 200);
    assert.deepEqual(facts, sample(50, 200));
    assert.deepEqual(new Set(facts.map((f) => f.dk)), new Set(['cyclone', 'flood']));
    for (const f of facts) {
        assert.deepEqual(f.affectedRegions, f.dk === 'flood' ? [1, 2, 3] : [1, 2, 4]);
        assert.ok(f.regionalSeverity[0] > f.regionalSeverity[1] && f.regionalSeverity[1] > f.regionalSeverity[2]);
        if (f.dk === 'flood') assert.ok([4, 5, 6].includes(Math.round(f.occurredAt * 12) % 12));
    }
});

test('主河段丰枯月和洪涝图层同时入快照，异常月份或缺失细格拒绝恢复', () => {
    const w = world(30, 4);
    const cells = Int32Array.of(at(40, 24), at(40, 25), at(41, 24), at(41, 25));
    const pts = Float32Array.from(
        [...cells].flatMap((i, k) => [
            i % W,
            Math.floor(i / W),
            ...(k < 2 ? [100, 0, 400, 0, 0] : [20, 20, 20, 20, 20])
        ])
    );
    w.Hy.rivers = {
        cells,
        pts,
        offs: Int32Array.of(0, 2, 4),
        tiers: Uint8Array.of(1, 1),
        outlets: Int32Array.of(cells[1], cells[3]),
        ends: Uint8Array.of(0, 0),
        stems: [{ r: [0] }, { r: [1] }]
    };
    w.Geo = build(w);
    const center = Int32Array.of(0, 12 * 48 + 20);
    const regionOf = new Int32Array(N / 4);
    regionOf[center[1]] = 1;
    const R = { nR: 1, regionOf, center, edges: [] };
    w.Cv = { hist: { W: 48, H: 24, seaLanes: [], settlements: [] } };
    w.Hc = { R };
    const { summary, transport } = GeoSubstrate.summarizeForRegions(w, R);
    Object.assign(w.Geo, { regionSummary: summary, transport });
    assert.ok(w.Geo.surface.flood[cells[0]] > w.Geo.surface.flood[cells[2]]);
    assert.notEqual(w.Geo.rivers.wetMonthMask[0], w.Geo.rivers.wetMonthMask[1]);
    assert.equal(summary.riverWetMask[1], w.Geo.rivers.wetMonthMask[0]);
    assert.ok(GeoSubstrate.validateSnapshotGeo(w));
    summary.riverWetMask[1] = 4096;
    assert.equal(GeoSubstrate.validateSnapshotGeo(w), false);
    summary.riverWetMask[1] = w.Geo.rivers.wetMonthMask[0];
    delete w.Geo.surface.flood;
    assert.equal(GeoSubstrate.validateSnapshotGeo(w), false);
});
