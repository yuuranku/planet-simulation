'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

function route() {
    const W = 48,
        H = 24,
        n = W * H;
    const field = (v) => new Float32Array(n).fill(v);
    const P = { W, H, cW: W, cH: H, elev: field(180) };
    const K = { T0: [18, 22, 25, 13].map(field), Ps: [25, 25, 25, 25].map(field) };
    const Cl = { Pann: field(100), Tann: field(20), Ts: K.T0, Ps: K.Ps };
    const Hy = { qth: 1, q: field(0), lake: new Uint8Array(n) };
    const cfg = { seed: 128, endYear: 1900, radius: 300, geoV: 2 };
    const Geo = GeoSubstrate.buildWorldGeo({ P, K, Cl, Hy, cfg }, cfg);
    const cells = [2, 3, 4, 5, 6].map((x) => 6 * (W / 2) + x);
    const hist = { W: W / 2, H: H / 2, roads: [{ cells }], settlements: [], seaLanes: [] };
    const R = {
        nR: 2,
        regionOf: Int32Array.from({ length: n / 4 }, (_, i) => (i % hist.W < 6 ? 1 : 2)),
        center: Int32Array.of(0, cells[0], cells[4]),
        edges: [{ a: 1, b: 2, sea: 0, km: 310 }]
    };
    const i = 13 * W + 9;
    Geo.springs = { count: 0 };
    Geo.coarse.gwRecharge.fill(0);
    Geo.coarse.gwRecharge[i] = 48;
    Geo.coarse.gwSalinity[i] = 0;
    Geo.coarse.gwDepthClass[i] = 1;
    Geo.surface.coastAndAquifer[i] = 3;
    const access = () => HydroRegime.waterAccess(Geo, Hy, K);
    const run = () => GeoSubstrate.summarizeForRegions({ P, K, Cl, Hy, cfg, Geo, Cv: { hist } }, R);
    return { Geo, Hy, K, hist, i, run, access };
}

test('聚落沿河湖取水，盐湖、无补给和远处河流不计，取水量受人口与通水期约束', () => {
    const { Geo, Hy, hist, i, run } = route();
    hist.settlements.push({ cell: hist.roads[0].cells[2] });
    Geo.coarse.gwRecharge.fill(0);
    const water = ResourceRules.defaults().find((x) => x.id === 'freshwater');
    function amount(summary, population = 1000, patch = {}) {
        const item = { ...water, ...patch };
        const c = { summary, seed: 128, species: [], region: 1, population };
        const { output } = ResourceRules.evaluate(item, c);
        assert.equal(ResourceRules.distribution(c, [item], 'resources')[0], Math.fround(output));
        return ResourceRules.annual(item, output, population);
    }
    const lake = i + 1;
    Hy.lake[lake] = 1;
    Hy.down = new Int32Array(Hy.lake.length).fill(-1);
    const exit = lake + 1;
    Hy.q[exit] = 4;
    assert.equal(amount(run().summary), 0);
    Hy.down[lake] = exit;
    Hy.down[exit] = exit + 1;
    const open = run().summary;
    assert.equal(open.drinkingFlow[1], 4);
    assert.ok(amount(open) > 24);
    assert.equal(amount(open, 1000, { yieldRate: 50 }), amount(open) / 2);
    assert.equal(amount(open, 1000, { rarity: 100 }), 0);
    assert.ok(amount(open, 100000) < 20 * 100);
    Hy.q[exit] = 0;
    assert.equal(amount(run().summary), 0);
    Hy.lake[lake] = 0;
    Hy.q[i] = 4;
    Hy.rivers = { cells: Int32Array.of(i), offs: Int32Array.of(0, 1), pts: new Float32Array(7).fill(4) };
    const rv = (Geo.rivers = {
        ...Geo.rivers,
        count: 1,
        wetMonthMask: [4095],
        iceMonthMask: [0],
        auxMask: [0],
        regime: [1],
        meltShare: [0],
        sedimentLoad: [0]
    });
    assert.equal(amount(run().summary), amount(open));
    hist.settlements.push({ ...hist.settlements[0] });
    assert.equal(run().summary.drinkingFlow[1], 4);
    rv.wetMonthMask[0] = 7;
    rv.auxMask[0] = 8;
    const seasonal = run().summary;
    assert.equal(seasonal.drinkingFlow[1], 1);
    assert.ok(amount(seasonal) > 0 && amount(seasonal) < 20);
    rv.iceMonthMask[0] = 7;
    assert.equal(amount(run().summary), 0);
    rv.iceMonthMask[0] = 0;
    hist.settlements.length = 0;
    assert.equal(amount(run().summary), 0);
});

test('地区中心不临水时按散居居民的取水覆盖折算，不把远方河流分给无人居住的格子', () => {
    const { Geo, Hy, hist, i, run } = route();
    Geo.coarse.gwRecharge.fill(0);
    Hy.q[i] = 2;
    const [centre, , bank] = hist.roads[0].cells;
    hist.weight = new Float32Array(hist.W * hist.H);
    hist.weight[centre] = 3;
    assert.equal(run().summary.drinkingFlow[1], 0);
    hist.weight[bank] = 1;
    const rural = run().summary;
    assert.equal(rural.drinkingAccess[1], 0.25);
    assert.equal(rural.drinkingFlow[1], 2);
    hist.settlements.push({ cell: bank });
    assert.equal(run().summary.drinkingFlow[1], 2);
    Hy.q[i] = 0;
    Geo.coarse.gwRecharge[i] = 10;
    const weak = run().summary;
    assert.equal(weak.gwWellAccess[1], 0);
    assert.ok(weak.drinkingAccess[1] > 0 && weak.drinkingAccess[1] < 1);
    assert.ok(weak.drinkingFlow[1] > 0);
});

test('人力浅井使用可持续补给，地下水枯竭、盐化与深埋切断供水，泉井取较大者', () => {
    const { Geo, hist, i, run } = route();
    hist.settlements.push({ cell: hist.roads[0].cells[2] });
    const well = run().summary;
    assert.ok(well.drinkingAccess[1] > 0 && well.drinkingFlow[1] > 0);
    assert.ok(Math.abs(well.drinkingFlow[1] - well.sustainableGwYield[1] * 400 * 3.17e-5) < 1e-5);
    Geo.springs = { count: 1, cell: [i], flow: [48], kind: [4] };
    assert.equal(run().summary.drinkingFlow[1], well.drinkingFlow[1]);
    Geo.coarse.gwSalinity[i] = 128;
    assert.equal(run().summary.drinkingFlow[1], 0);
    Geo.coarse.gwSalinity[i] = 0;
    Geo.springs.count = 0;
    Geo.coarse.gwDepthClass[i] = 3;
    assert.equal(run().summary.drinkingFlow[1], 0);
    Geo.coarse.gwDepthClass[i] = 1;
    Geo.coarse.gwRecharge[i] = 0;
    assert.equal(run().summary.drinkingFlow[1], 0);
});

test('同一处河水的人口压力同步到供需账、资源专题与热力图，单选不能独占水量', () => {
    const { Geo, Hy, hist, i, run } = route();
    hist.settlements.push({ cell: hist.roads[0].cells[2] });
    Geo.coarse.gwRecharge.fill(0);
    Hy.q[i] = 1.25;
    Geo.regionSummary = run().summary;
    const water = { ...ResourceRules.defaults().find((x) => x.id === 'freshwater'), eraRates: {} };
    const resourceLibraries = [water, { ...water, id: 'spring', label: '泉水' }];
    const economy = { foodDemand: [0, 1000, 0], foodAfterFort: [0, 1000, 0], foodImport: [0, 0, 0] };
    const human = { economy, snapshots: [] };
    const w = { Geo, cfg: { speciesLibraries: [], resourceLibraries }, Hc: { Pol: { human } } };
    function read(people) {
        human.snapshots.push({ offsets: [0, 0, 1, 1], population: [people] });
        const id = ['freshwater'];
        const score = DistributionAtlas.query(w, 'resources', 1, id)[0].value;
        assert.equal(score, DistributionAtlas.query(w, 'resources', 1).find((row) => row.id === id[0]).value);
        const ledger = ResourceBalance.detail(w, 1, 'needs', 'water');
        assert.ok(Math.abs(ledger.supply - 2 * ResourceRules.annual(water, score, people)) < 0.001);
        return {
            ledger,
            score,
            heat: DistributionAtlas.heat(w, 'resources', id),
            color: ResourceBalance.paint(w, 'needs', 'water')(1)
        };
    }
    const light = read(1000);
    const heavy = read(10000);
    assert.ok(light.ledger.supply > light.ledger.demand);
    assert.ok(heavy.ledger.supply < heavy.ledger.demand && heavy.score < light.score);
    assert.notDeepEqual(light.heat.palette, heavy.heat.palette);
    assert.notDeepEqual(light.color, heavy.color);
    assert.equal(heavy.ledger.supply, 108); // 1.25 m³/s × 86.4，两种物品合计
    assert.equal(read(20000).ledger.supply, heavy.ledger.supply);
    assert.equal(read(1000).ledger.supply, light.ledger.supply);
});

test('只把真实陆岸相邻且有外泄河段的湖当淡水，不给内海、盐湖与断头湖补水', () => {
    const { Geo, Hy, i, access } = route();
    Geo.coarse.gwRecharge.fill(0);
    const j = i + 1;
    Hy.down = new Int32Array(Hy.lake.length).fill(-1);
    Hy.lake[j] = 1;
    Hy.down[j] = j + 1;
    assert.equal(access().shore(i), 2);
    assert.equal(access().refill(i), false);
    Hy.down[j + 1] = j + 2;
    const lake = access();
    assert.equal(lake.shore(i), 4);
    assert.equal(lake.shore(j), 0);
    assert.equal(lake.refill(i), true);
    assert.ok(lake.localWater(i) > 0.6);
    assert.equal(lake.localWater(i - 1), 0);
    Geo.surface.marineClass[j + 1] = 1;
    assert.equal(access().shore(i), 2);
    Hy.lake[j] = 0;
    Geo.surface.marineClass[j] = 1;
    assert.equal(access().shore(i), 1);
    assert.equal(access().refill(i), false);
    assert.equal(access().localWater(i), 0);
    assert.equal(access().shore(j), 0);
});

test('跨年蓄泄守恒，雨季平移时枯季和补水时窗一起平移', () => {
    const { Geo, K, i, access } = route();
    Geo.coarse.gwRecharge[i] = 255;
    const values = (first) => {
        K.Ps.forEach((p, s) => (p[i] = s === first ? 100 : 0));
        const a = access();
        const releases = [0, 1, 2, 3].map((s) => a.well(i, s));
        assert.ok(Math.abs(releases.reduce((x, y) => x + y) / 4 - a.annualYield(i)) < 1e-6);
        assert.equal(a.well(i), Math.min(...releases));
        return releases;
    };
    const [a, b, c, d] = values(0);
    assert.ok(a > b && b > c && c > d && d > 0);
    assert.deepEqual(values(2), [c, d, a, b]);
    assert.equal(Geo.coarse.gwRecharge[i], 255);
});

test('盐碱地与深井不能支撑浅井供水，真实出露的淡水泉仍可补给', () => {
    const { Geo, K, i, run } = route();
    const fresh = run();
    assert.ok(fresh.summary.gwWellAccess[1] > 0);
    Geo.coarse.gwSalinity[i] = 128;
    const brackish = run();
    assert.equal(brackish.summary.gwWellAccess[1], 0);
    assert.equal(brackish.summary.sustainableGwYield[1], 0);
    assert.ok(brackish.summary.irrigationRel[1] < fresh.summary.irrigationRel[1]);
    assert.ok(brackish.summary.waterSpacingKm[1] > fresh.summary.waterSpacingKm[1]);
    Geo.coarse.gwSalinity[i] = 0;
    Geo.surface.coastAndAquifer[i] = 5;
    assert.equal(run().summary.gwWellAccess[1], 0);
    Geo.surface.coastAndAquifer[i] = 4;
    Geo.coarse.gwDepthClass[i] = 3;
    const deep = run();
    assert.deepEqual(deep.transport.maxWaterGapKm, brackish.transport.maxWaterGapKm);
    Geo.springs = { count: 1, cell: [i], flow: [190], kind: [4] };
    const spring = run();
    assert.equal(spring.summary.gwWellAccess[1], 0);
    assert.ok(spring.summary.irrigationRel[1] > 0);
    assert.deepEqual(spring.transport.maxWaterGapKm, fresh.transport.maxWaterGapKm);
    K.Ps.forEach((p, s) => (p[i] = s === 0 ? 100 : 0));
    const seasonal = run().summary;
    assert.equal(seasonal.sustainableGwYield[1], spring.summary.sustainableGwYield[1]);
    assert.ok(seasonal.irrigationRel[1] < spring.summary.irrigationRel[1]);
    for (const direction of [0, 1]) {
        assert.ok(
            Math.abs(fresh.transport.maxWaterGapKm[direction] / deep.transport.maxWaterGapKm[direction] - 0.5) < 1e-6
        );
    }
});

test('补给集中在单季时，驼队的最大绝水间距取全年最坏值，通行日数按当季计', () => {
    const { K, i, run } = route();
    const even = run();
    K.Ps.forEach((p, s) => (p[i] = s === 0 ? 100 : 0));
    const { summary, transport: t } = run();
    assert.ok(summary.irrigationRel[1] < even.summary.irrigationRel[1]);
    assert.equal(summary.sustainableGwYield[1], even.summary.sustainableGwYield[1]);
    for (const k of [0, 1]) {
        assert.equal(t.maxWaterGapKm[k], t.distanceKm[k]);
        assert.ok(GeoSubstrate.travelDays(t, k, 'classical', 3) < GeoSubstrate.travelDays(t, k, 'classical', 12));
    }
});

test('时令河断流、冻结会切断商路补水，汇合处仍能利用另一条常流支流', () => {
    const { Geo, Hy, i, run, access } = route();
    Geo.coarse.gwRecharge[i] = 0;
    Hy.q[i] = 4;
    Hy.rivers = { cells: Int32Array.of(i, i), offs: Int32Array.of(0, 1, 2), pts: new Float32Array(14).fill(4) };
    const rv = (Geo.rivers = {
        ...Geo.rivers,
        count: 1,
        wetMonthMask: [4095, 4095],
        iceMonthMask: [0, 0],
        auxMask: [0, 0],
        regime: [1, 1],
        meltShare: [0, 0],
        sedimentLoad: [0, 0]
    });
    const perennial = run();
    rv.wetMonthMask[0] = 7;
    rv.auxMask[0] = 8;
    const dry = run();
    assert.ok(dry.summary.irrigationRel[1] < perennial.summary.irrigationRel[1]);
    assert.ok(dry.transport.maxWaterGapKm[0] > perennial.transport.maxWaterGapKm[0]);
    assert.equal(access().refill(i, 0), true);
    assert.equal(access().refill(i, 1), false);
    rv.iceMonthMask[0] = 7;
    assert.equal(access().refill(i, 0), false);
    rv.count = 2;
    assert.equal(access().refill(i), true);
    assert.equal(Hy.q[i], 4);
});

test('相同地形、河网和种子下，浅井盐度会改变承载、实际城址与国家分布', () => {
    const cfg = {
        ...Config.toCfg({ ...Config.defaults(), seed: 602423356, res: 128, gv: 2 }),
        radius: 1600,
        countries: 4,
        endYear: 5000,
        era: 2,
        towns: 75
    };
    const progress = () => {};
    const P = Planet.build(cfg, progress),
        K = Climate.simulate(P, cfg, progress);
    const Cl = Climate.derive(P, K, cfg, progress),
        Hy = Hydro.simulate(P, Cl, cfg, progress);
    const Geo = GeoSubstrate.buildWorldGeo({ P, K, Cl, Hy, cfg }, cfg);
    Geo.springs = { count: 0 };
    Geo.coarse.gwDepthClass.fill(1);
    Geo.coarse.gwRecharge.fill(75);
    function settle(salt) {
        Geo.coarse.gwSalinity.fill(salt);
        return Society.run(P, Cl, Hy, cfg, progress, { K, Geo }).hist;
    }
    const fresh = settle(0),
        salt = settle(180);
    assert.ok(fresh.hab.some((v, i) => v > salt.hab[i]));
    assert.ok(fresh.pot.some((v, i) => v > salt.pot[i]));
    const cities = new Set(salt.settlements.map((s) => s.cell));
    assert.ok(fresh.settlements.some((s) => !cities.has(s.cell)));
    assert.ok(fresh.country.some((v, i) => v !== salt.country[i]));
    // 只改变洪涝场，排除降水、盐度和河道位置造成的区别。
    Geo.surface.flood.fill(0);
    const score = () => Society.run(P, Cl, Hy, cfg, progress, { K, Geo, suitabilityOnly: true }).values;
    const terrace = score();
    const target = terrace.findIndex((v) => v > 0.4 && v < 0.9);
    assert.ok(target >= 0);
    const f = 2 * (Math.floor(target / (P.W / 2)) * P.W + (target % (P.W / 2)));
    for (const j of [f, f + 1, f + P.W, f + P.W + 1]) Geo.surface.flood[j] = 255;
    assert.ok(score()[target] < terrace[target]);
    assert.deepEqual(settle(180).pot, salt.pot);
});
