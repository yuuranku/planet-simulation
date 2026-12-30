'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.self = global.window = global;
for (const name of ['noise-core', 'geology', 'ocean', 'hydro-regime', 'history/magic-civil', 'hazards'])
    require('../site/engine/core/' + name + '.js');

const W = 48,
    H = 24,
    n = W * H;
const values = (v) => new Float32Array(n).fill(v);
const seasons = (a) => a.map(values);
const at = (x, y) => y * W + x;
const city = (x, y) => (Math.floor(y / 2) * W) / 2 + Math.floor(x / 2);
const layer = (z, config = {}) => {
    const elev = Float32Array.from({ length: n }, (_, i) => z(i % W, Math.floor(i / W)));
    const cfg = { seed: 1742, geoV: 2, endYear: 1803, radius: 390, ...config };
    const P = { W, H, cW: W, cH: H, elev };
    const K = {
        cW: W,
        cH: H,
        T0: seasons([20, 30, 25, 14]),
        Ps: seasons([350, 550, 350, 220]),
        U: seasons([6, 10, -2, -5]),
        V: seasons([1, 2, 0, 0]),
        curU: values(0.6),
        curV: values(0)
    };
    const Cl = { Tann: values(23), Pann: values(1470), Ts: K.T0, Ps: K.Ps };
    const Hy = { q: values(0), qth: 1, lake: new Uint8Array(n) };
    return { cfg, P, K, Cl, Hy };
};
const build = (w) => GeoSubstrate.buildWorldGeo(w, w.cfg);
function regional() {
    const w = layer((x, y) => (y >= 10 && y <= 15 && ((x >= 4 && x < 20) || (x >= 30 && x < 36)) ? 50 - x : -80));
    const cells = Int32Array.of(at(8, 13), at(10, 13), at(12, 13), at(14, 13));
    for (const i of cells) w.Hy.q[i] = 100;
    w.Hy.rivers = {
        cells,
        offs: Int32Array.of(0, cells.length),
        pts: Float32Array.from([...cells].flatMap((i) => [i % W, Math.floor(i / W), 100, 130, 140, 70, 60])),
        tiers: Uint8Array.of(1),
        outlets: Int32Array.of(cells.at(-1)),
        ends: Uint8Array.of(0),
        stems: [{ r: [0] }]
    };
    w.Geo = build(w);
    const regionOf = Int32Array.from({ length: n / 4 }, (_, i) => {
        const x = (i % (W / 2)) * 2,
            y = Math.floor(i / (W / 2)) * 2;
        return w.P.elev[at(x, y)] > 0 ? (x < 12 ? 1 : x < 20 ? 2 : 3) : 0;
    });
    const center = Int32Array.of(0, city(6, 12), city(16, 12), city(32, 12));
    const R = { nR: 3, regionOf, center, edges: [{ a: 1, b: 2, km: 37.625, sea: 0 }] };
    const lane = (sa, sb, km, points) => ({
        sa,
        sb,
        km,
        oneWay: true,
        sheltered: km < 500,
        season: 0,
        lines: [new Float32Array(points)]
    });
    w.Cv = {
        hist: {
            W: W / 2,
            H: H / 2,
            settlements: [...center.slice(1)].map((cell) => ({ cell })),
            seaLanes: [
                lane(0, 1, 380, [6, 10, 10, 8, 16, 10]),
                lane(0, 2, 5000, [6, 10, 10, 7, 18, 6, 26, 7, 32, 10]),
                lane(2, 0, 5600, [32, 15, 25, 17, 21, 18, 14, 17, 6, 15])
            ]
        }
    };
    w.Hc = { R };
    w.Geo.coarse.iceMonthMask[at(18, 6)] = 1;
    const { summary, transport } = GeoSubstrate.summarizeForRegions(w, R);
    Object.assign(w.Geo, { regionSummary: summary, transport });
    return { w, R, t: transport, s: summary };
}

test('同对区块保留陆路、河运顺逆流和近海弧，政区距离与邻接不变', () => {
    const { R, t } = regional();
    assert.deepEqual(R.edges, [{ a: 1, b: 2, km: 37.625, sea: 0 }]);
    const modes = [...t.mode].filter((_, i) => t.regionEdgeIdx[i] === 0);
    assert.deepEqual(modes.sort(), [0, 0, 2, 3, 4]);
    assert.ok(t.distanceKm[0] !== R.edges[0].km);
    const down = t.mode.indexOf(2),
        up = t.mode.indexOf(3);
    assert.ok(t.climbM[up] > t.climbM[down]);
    assert.ok(GeoSubstrate.travelDays(t, down, 'classical', 7) < GeoSubstrate.travelDays(t, up, 'classical', 7));
    assert.equal(t.daysByEraSeason.length, 20 * t.arcCount);
    assert.equal(t.hazardLossRate.length, 4 * t.arcCount);
    assert.ok(t.hazardLossRate.every((rate) => rate >= 0 && rate <= 1));
});
test('无政区直连时，跨洋去返双轨保留不同长度、几何、冰期和船型门槛', () => {
    const { t } = regional();
    const [ab, ba] = Array.from(t.mode.keys()).filter((i) => t.mode[i] === 5);
    for (const i of [ab, ba]) assert.equal(t.regionEdgeIdx[i], -1);
    assert.deepEqual([t.fromRegion[ab], t.toRegion[ab], t.fromRegion[ba], t.toRegion[ba]], [1, 3, 3, 1]);
    assert.deepEqual([t.distanceKm[ab], t.distanceKm[ba]], [5000, 5600]);
    const path = (i) => [...t.pathCells.slice(t.pathOffsets[i], t.pathOffsets[i + 1])];
    assert.ok(path(ab).includes(at(18, 6)));
    assert.ok(path(ba).includes(at(21, 18)));
    assert.equal(GeoSubstrate.travelDays(t, ab, 'bronze', 6), Infinity);
    assert.equal(GeoSubstrate.travelDays(t, ab, 'sail', 1), Infinity);
    assert.ok(Number.isFinite(GeoSubstrate.travelDays(t, ba, 'sail', 1)));
    assert.ok(GeoSubstrate.travelDays(t, ab, 'steam', 7) < GeoSubstrate.travelDays(t, ab, 'sail', 7));
    assert.notEqual(GeoSubstrate.travelDays(t, ab, 'sail', 7), GeoSubstrate.travelDays(t, ab, 'sail', 10));
    for (const m of [0, 13, NaN]) assert.equal(GeoSubstrate.travelDays(t, ab, 'steam', m), Infinity);
});
test('地峡只在低鞍部提取候选，保持切穿长度、两端水格、土石方和绕行收益', () => {
    const w = layer((x, y) => (x === 15 || x === 16 ? (y === 12 ? x : 750) : -90));
    const c = build(w).canals;
    assert.ok(c.count > 0);
    for (let i = 0; i < c.count; i++) {
        assert.equal(c.kind[i], 0);
        assert.ok(w.P.elev[c.fromCell[i]] < 0 && w.P.elev[c.toCell[i]] < 0);
        assert.equal(c.saddleCell[i], at(16, 12));
        assert.equal(c.riseM[i], 16);
        assert.ok(c.cutKm[i] > 100 && c.cutKm[i] < 200 && c.savedKm[i] > 500 && c.earthworkClass[i] > 0);
    }
});
test('分水岭鞍部必须连通不同流域，沿岸低地不冒充河间运河', () => {
    const w = layer((x, y) => (y === 12 && x >= 12 && x <= 15 ? [21, 45, 39, 20][x - 12] : 500));
    w.Hy.basinId = new Int32Array(n);
    for (const x of [12, 15]) {
        w.Hy.q[at(x, 12)] = 50;
        w.Hy.basinId[at(x, 12)] = 1;
    }
    assert.equal(build(w).canals.count, 0);
    w.Hy.basinId[at(15, 12)] = 2;
    const c = build(w).canals;
    assert.equal(c.count, 1);
    assert.deepEqual([c.kind[0], c.saddleCell[0], c.riseM[0]], [1, at(13, 12), 25]);
});
test('Wallace 深水海槛与浅陆架在同样海峡宽度下给出相反的冰期陆桥潜势', () => {
    const pair = (depth) =>
        build(layer((x, y) => (y >= 8 && y < 16 && ((x >= 9 && x <= 12) || (x >= 15 && x <= 18)) ? 100 : depth)))
            .isolation;
    const shallow = pair(-40),
        deep = pair(-2000);
    assert.equal(shallow.sillDepthM[0], -40);
    assert.equal(deep.sillDepthM[0], -2000);
    assert.equal(shallow.straitWidthKm[0], deep.straitWidthKm[0]);
    assert.ok(deep.isolationCost[0] > shallow.isolationCost[0]);
    assert.equal(shallow.landBridgePotential[0], 1);
    assert.equal(deep.landBridgePotential[0], 0);
    assert.equal(build(layer((x) => (x === 0 || x === W - 1 ? 20 : -100))).isolation.fromLandmass.length, 0);
});
test('区块水热、农牧、林木、疫病、危险频度与场地暴露分别汇总，损坏拓扑拒绝恢复', () => {
    const { s, w, R, t } = regional();
    assert.ok(s.gddBase5[1] > 4000 && s.frostFreeMonths[1] === 12);
    assert.ok(s.growingSeasonMask[1] & s.wetSeasonMask[1]);
    for (const key of [
        'primevalForest',
        'shipTimberPotential',
        'charcoalPotential',
        'forestRegenRate',
        'winterForage',
        'vectorHabitatPotential',
        'livestockDiseaseBarrier'
    ])
        assert.ok(s[key][1] > 0 && s[key][1] <= 1, key);
    assert.equal(s.landmassId[1], s.landmassId[2]);
    assert.notEqual(s.landmassId[1], s.landmassId[3]);
    assert.ok(s.hazardFreq.flood[1] > 0 && s.hazardExposure.flood[1] > 0);
    assert.equal(s.hazardFreq.arcane[1], 0);
    assert.ok(GeoSubstrate.validateSnapshotGeo(w));
    R.regionOf[0] = 3;
    assert.equal(GeoSubstrate.validateSnapshotGeo(w), false);
    R.regionOf[0] = 0;
    t.toRegion[0] = R.nR + 1;
    assert.equal(GeoSubstrate.validateSnapshotGeo(w), false);
});
test('非整十年终局按实际年长积分归零，魔潮直接采用历史趋势函数，关闭魔法没有魔灾', () => {
    for (const enabled of [true, false])
        for (const terrain of [true, false]) {
            const w = layer(() => 80, { magic: { enabled, terrain } });
            w.M = { settings: { era: 1 }, mana: values(80), sites: [], nodes: [] };
            const g = build(w),
                p = g.pulse;
            assert.equal(p.dT.length, 182);
            assert.equal(p.endYear, 1803);
            for (const field of [p.dT, p.dMoisture]) {
                let integral = 0;
                for (let i = 1; i < field.length; i++)
                    integral += (field[i] + field[i - 1]) * 0.5 * (i === 181 ? 3 : 10);
                assert.ok(Math.abs(integral / 1803) < 1e-6);
            }
            const end = GeoSubstrate.pulseAt(p, 1803);
            assert.equal(end.dT, p.dT.at(-1));
            assert.equal(end.magicTrend, enabled ? Math.fround(MagicCivil.trendAt(1803, 1803, 1)) : 0);
            assert.equal(g.coarse.hazard.arcane.some(Boolean), enabled);
            assert.ok(Object.values(g.coarse.hazard).every((col) => col instanceof Uint8Array && col.length === n));
        }
});
