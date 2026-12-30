'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

const stages = new Uint8Array(5).fill(6);
const occupied = () => 1;
const yearSeconds = 365.25 * 86400;
const works = { terraceK: new Float32Array(5), irrigationK: [0, 1, 0, 0, 0] };
function near(a, b, tolerance = 1e-6) {
    assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b)), a + ' ≠ ' + b);
}

// 四个历史区，前三个沿浅河自西向东。第四区独立内流。断面取居民可达的河岸格。
function world(flows = [3, 4, 3, 0], { shared = false, marshAndDelta = false, sea = false } = {}) {
    const W = 32,
        H = 12,
        size = W * H,
        sw = W / 2,
        sh = H / 2;
    const field = (v) => new Float32Array(size).fill(v);
    const P = { W, H, cW: W, cH: H, elev: field(150) };
    const K = { T0: [15, 25, 24, 15].map(field), Ps: [110, 25, 50, 65].map(field) };
    const Cl = { Pann: field(250), Tann: field(20), Ts: K.T0, Ps: K.Ps };
    const cfg = { seed: 822507608, endYear: 103, radius: 60, geoV: 2 };
    const Hy = { qth: 1, q: field(0), down: new Int32Array(size).fill(-1), lake: new Uint8Array(size) };
    const cells = [3, 11, 19, 27].map((x) => 7 * W + x);
    flows.forEach((q, i) => (Hy.q[cells[i]] = q));
    for (let i = cells[0]; i < cells[2]; i++) Hy.down[i] = i + 1;
    if (shared) {
        Hy.q.fill(0);
        Hy.q[7 * W + 8] = 1.25;
    }
    if (marshAndDelta) {
        Hy.wetland = Uint8Array.from({ length: size }, (_, i) => (i % W >= 8 && i % W < 10 ? 1 : 0));
        Hy.deltaSoft = Float32Array.from({ length: size }, (_, i) => (i % W >= 16 && i % W < 20 ? 1 : 0));
    }
    if (sea) {
        P.elev.fill(-20, 0, size / 2);
        Cl.Tann.fill(-1.8, 0, size / 2);
        [-1.8, -0.8, -1.8, -2.8].forEach((v, k) => Cl.Ts[k].fill(v, 0, size / 2));
    }
    const Geo = GeoSubstrate.buildWorldGeo({ P, K, Cl, Hy, cfg }, cfg);
    Geo.coarse.gwRecharge.fill(0);
    Geo.springs.count = 0;
    const sites = (shared ? [3, 4, 9, 13] : [1, 5, 9, 13]).map((x) => sw * 3 + x);
    const hist = { W: sw, H: sh, roads: [], settlements: sites.map((cell) => ({ cell })), seaLanes: [] };
    const R = {
        nR: 4,
        regionOf: Int32Array.from({ length: sw * sh }, (_, i) => 1 + Math.floor((i % sw) / 4)),
        center: [0, ...sites],
        edges: [],
        slope: [0, 0.2, 0, 0, 0],
        coast: new Uint8Array(5),
        weight: new Float32Array(5).fill(1),
        pasture: new Float32Array(5),
        area: [0, 1000, 1000, 1000, 1000],
        cx: [0, 3, 11, 19, 27],
        cy: [0, 7, 7, 7, 7],
        off: new Uint32Array(6)
    };
    if (sea) {
        R.regionOf.fill(0, 0, (sw * sh) / 2);
        hist.seaLanes.push({ sa: 0, sb: 1, lines: [new Float32Array([3, 5, 7, 5, 11, 5])], km: 90 });
        hist.seaLanes.push({ sa: 2, sb: 3, lines: [new Float32Array([19, 5, 27, 5])], km: 90, flow: 'lake' });
    }
    const { summary: s, transport } = GeoSubstrate.summarizeForRegions({ P, K, Cl, Hy, cfg, Geo, Cv: { hist } }, R);
    Geo.regionSummary = s;
    Geo.transport = transport;
    Geo.dynamic = { year: 0, erosion: new Float32Array(5), salinization: new Float32Array(5) };
    Geo.pulse.dMoisture.fill(0);
    Geo.pulse.dT.fill(0);
    // 固定相同的可耕比、渠网可靠度，只比较来水和人口。
    s.irrigationRel.fill(0.6);
    s.arableSlopeShare.fill(1);
    return { Geo, Hy, R, K, cfg, s, cells, start: () => HistoryClimate.create(Geo, s, R, Hy, sw, sh) };
}

test('上下游沿实际取水口传递，断面正差补给、负差损失。民用和灌溉不重算同一份水', () => {
    const { start, s, Hy } = world();
    const source = s.drinkingFlow.slice(),
        q = Hy.q.slice();
    function run(population, project) {
        const c = start();
        c.stage(
            0,
            stages,
            project,
            occupied,
            (r) => (r === 1 ? population : 100000),
            () => 2
        );
        return c;
    }
    const idle = run(0, null),
        used = run(100000, null),
        canals = run(100000, works);
    const { budget: b, water: w } = canals;
    near(b.local[1], 3);
    near(b.local[2], 1);
    near(b.local[3], 0);
    near(b.loss[3], 0.25 * b.inflow[3]);
    near(b.outflow[1], b.inflow[2]);
    near(b.outflow[2], b.inflow[3]);
    for (let r = 1; r <= 3; r++) {
        near(b.local[r] + b.inflow[r], b.outflow[r] + b.diverted[r] + b.loss[r]);
        near(b.diverted[r] + b.pumped[r], w.drinkingFlow[r] / 1000 + w.irrigationFlow[r]);
    }
    assert.ok(w.irrigationFlow[1] > used.water.irrigationFlow[1]);
    near(w.drinkingFlow[1], used.water.drinkingFlow[1]);
    assert.ok(
        w.drinkingFlow[2] < used.water.drinkingFlow[2] && used.water.drinkingFlow[2] < idle.water.drinkingFlow[2]
    );
    assert.ok(w.irrigationFlow[2] < idle.water.irrigationFlow[2]);
    assert.equal(w.drinkingFlow[4], 0);
    assert.equal(w.irrigationFlow[4], 0);
    assert.equal(w.irrigationRel[4], 0);
    assert.deepEqual(s.drinkingFlow, source);
    assert.deepEqual(Hy.q, q);
});

test('两岸共享同一断面时按需求分配，不能每岸都取满额。河流回环不能重复供水', () => {
    const { start, s, Hy, cells } = world(undefined, { shared: true });
    const intake = GeoSubstrate.intakes(s);
    assert.equal(intake.cell[1], intake.cell[2]);
    assert.equal(intake.flow[1], 1.25);
    Hy.down[cells[1]] = cells[0];
    const c = start();
    c.stage(
        0,
        stages,
        null,
        occupied,
        () => 100000,
        () => 2
    );
    const { water: w, budget: b } = c;
    near(w.drinkingFlow[1], 0.625);
    near(w.drinkingFlow[2], 0.625);
    near(b.diverted[1] + b.diverted[2] + b.outflow[1], 1.25);
    assert.ok(b.outflow[1] >= 1.25 / 2);
});

test('抽井不超过本期补给和期初储量，连旱耗尽后只取补给，休养恢复且末年不重复扣水', () => {
    const { Geo, s, start } = world([0, 0, 0, 0]);
    s.sustainableGwYield[1] = 100;
    s.gwWellAccess[1] = 0.8;
    Geo.pulse.dMoisture.fill(-2, 1, 6);
    const c = start(),
        b = c.budget;
    const capacity = b.storage[1];
    assert.ok(capacity > 0);
    const tick = (year, years, population) => {
        const prior = b.storage[1];
        c.stage(year, stages, works, occupied, () => population);
        near(b.storage[1], prior + years * yearSeconds * (b.recharge[1] - b.pumped[1] - b.spill[1]));
        near(b.pumped[1], c.water.drinkingFlow[1] / 1000 + c.water.irrigationFlow[1]);
        assert.ok(b.storage[1] >= 0 && b.storage[1] <= capacity);
        assert.equal(c.water.drinkingFlow[2], 0);
    };
    tick(0, 10, 100000);
    tick(10, 10, 100000);
    assert.ok(b.storage[1] < capacity);
    for (let year = 20; year <= 50; year += 10) tick(year, 10, 100000);
    near(b.storage[1], 0);
    near(b.pumped[1], b.recharge[1]);
    near(c.water.productionRel[1], 0);
    tick(60, 10, 0);
    assert.ok(c.water.productionRel[1] > 0);
    assert.ok(b.storage[1] > 0);
    for (let year = 70; year <= 90; year += 10) tick(year, 10, 0);
    near(b.storage[1], capacity);
    assert.ok(b.spill[1] > 0);
    tick(100, 3, 100000);
    assert.ok(b.storage[1] < capacity && b.storage[1] > 0.7 * capacity);
    tick(103, 0, 100000);
    const last = structuredClone(b);
    c.stage(103, stages, works, occupied, () => 100000);
    assert.deepEqual(b, last);
});

test('河流浅到没有航运仍输沙，非通航湖泊会截留来沙', () => {
    const { start, Geo, Hy, cells } = world();
    assert.ok(!Geo.transport.mode.includes(2));
    Geo.dynamic.erosion[1] = 0.16;
    const c = start();
    c.stage(0, stages, null, occupied, () => 0);
    assert.ok(c.silt[2] > 0 && c.silt[3] > 0);
    near(c.silt[2] + c.silt[3], 0.16);
    Hy.lake[cells[0] + 1] = 1;
    const lake = start();
    lake.stage(0, stages, null, occupied, () => 0);
    assert.deepEqual([...lake.silt], [0, 0, 0, 0, 0]);
});

test('同一河系湿旱同步，不同流域能有相反异常。灾源按地区湿旱偏移且不重复改变总频次', () => {
    const { Geo, s, start, R, Hy, K, cfg } = world();
    Geo.pulse.dMoisture[2] = 1.8;
    const c = start();
    c.stage(40, stages, null, occupied, () => 0);
    const m = c.water.moisture;
    assert.ok(m[1] === m[2] && m[2] === m[3]);
    assert.ok((m[1] - 1) * (m[4] - 1) < 0);
    for (const [key, freq] of Object.entries(s.hazardFreq)) {
        freq.fill(0);
        if (key === 'flood' || key === 'drought') freq[1] = freq[4] = 1;
    }
    const sample = GeoSubstrate.disasterSampler(Geo, R, { K, Hy, cfg }, cfg.seed);
    const compare = (levels) => {
        const records = sample(0, 4000, undefined, levels);
        const count = (kind) => records.filter((e) => e.sourceRegion === 1 && e.dk === kind).length;
        return [records.length, count('flood'), count('drought')];
    };
    const wet = compare([1, 1.5, 1, 1, 0.5]),
        dry = compare([1, 0.5, 1, 1, 1.5]);
    assert.equal(wet[0], dry[0]);
    assert.ok(wet[1] > dry[1] && wet[2] < dry[2]);
});
test('实种稻田申请补灌，未种植地区不扣水，资源实际用量与下泄差额一致', () => {
    const { R, Geo, start } = world();
    const rice = ResourceRules.defaults().find((item) => item.id === 'rice');
    const run = (enabled) => {
        const renew = ResourceRules.renewableSupply(Geo, enabled ? [rice] : [], [], R);
        const climate = start();
        const people = () => 100000;
        climate.stage(0, stages, works, occupied, people, renew.irrigationDemand);
        const { water, budget } = climate;
        renew.update(0, 10, people, { water, stages });
        for (let r = 1; r <= 4; r++) near(water.irrigationFlow[r], renew.land.irrigationUsed[r]);
        return { budget, water, land: renew.land };
    };
    const planted = run(true),
        untouched = run(false);
    assert.ok(planted.land.cultivated[1] > 0 && planted.land.irrigationUsed[1] > 0);
    near(untouched.water.irrigationFlow[1], 0);
    near(untouched.budget.outflow[1] - planted.budget.outflow[1], planted.land.irrigationUsed[1]);
    assert.ok(untouched.water.drinkingFlow[2] > planted.water.drinkingFlow[2]);
    assert.equal(planted.land.irrigationUsed[4], 0);
    assert.ok(untouched.water.productionRel[1] > planted.water.productionRel[1]);
    assert.equal(untouched.water.productionRel[4], 0);
});
test('矿区不需先有农田才可取水，生态下泄和民用额度不再算作工业余水', () => {
    const { start, s } = world();
    s.irrigationRel.fill(0);
    const c = start();
    c.stage(0, stages, null, occupied, () => 1000);
    assert.equal(c.water.irrigationFlow[1], 0);
    assert.equal(c.water.irrigationRel[1], 0);
    assert.ok(c.water.productionRel[1] > 0);
    assert.equal(c.water.productionRel[4], 0);
});

test('湿地截沙减少本期冲淤并消耗蓄洪空间，三角洲滞留浅滩，停止侵蚀后逐步恢复', () => {
    const { Geo, s, start, Hy, R, K, cfg } = world(undefined, { marshAndDelta: true });
    const c = start();
    const wetland = Hy.wetland.slice(),
        delta = Hy.deltaSoft.slice();
    near(GeoSubstrate.intakes(s).wetland[2], 0.25);
    near(GeoSubstrate.intakes(s).delta[3], 0.5);
    const tick = (year) =>
        c.stage(
            year,
            stages,
            null,
            () => 0,
            () => 0
        );
    Geo.dynamic.erosion[1] = 0.16;
    tick(0);
    const buffer = c.floodBuffer[2],
        sand = c.silt[3];
    assert.ok(buffer > 0);
    near(c.floodBuffer[1] + c.floodBuffer[3], 0);
    tick(10);
    assert.ok(c.silt[2] < c.silt[3]);
    assert.ok(c.floodBuffer[2] < buffer);
    tick(20);
    assert.ok(c.silt[3] > sand);
    const clogged = c.floodBuffer[2];
    Geo.dynamic.erosion.fill(0);
    tick(30);
    const remnant = c.silt[3];
    assert.ok(remnant > 0);
    for (let year = 40; year <= 100; year += 10) tick(year);
    assert.ok(c.silt[3] > 0 && c.silt[3] < remnant);
    assert.ok(c.floodBuffer[2] > clogged && c.floodBuffer[2] < buffer);
    assert.deepEqual(Hy.wetland, wetland);
    assert.deepEqual(Hy.deltaSoft, delta);

    for (const [key, freq] of Object.entries(s.hazardFreq)) {
        freq.fill(0);
        if (key === 'flood' || key === 'drought') freq[2] = 1;
    }
    const sample = GeoSubstrate.disasterSampler(Geo, R, { K, Hy, cfg }, cfg.seed);
    const bare = sample(0, 1000, c.silt, c.water.moisture);
    const protectedArea = sample(0, 1000, c.silt, c.water.moisture, c.floodBuffer);
    assert.ok(bare.some((e) => e.dk === 'flood') && bare.some((e) => e.dk === 'drought'));
    assert.equal(protectedArea.length, bare.length);
    for (const [i, fact] of protectedArea.entries()) {
        near(fact.severity, fact.regionalSeverity[0]);
        near(fact.severity, bare[i].severity * (fact.dk === 'flood' ? 1 - c.floodBuffer[2] : 1));
    }
});

test('同一片近海按港口共享真实可达渔获，增加陆地不能凭空扩大海鱼储量', () => {
    const { Geo, R, s } = world(undefined, { sea: true });
    const area = GeoSubstrate.intakes(s).fishingArea;
    assert.ok(area[1] > 0);
    const fish = Ocean.fishery(
        Geo,
        Uint8Array.from(R.regionOf, (x) => Number(x > 0)),
        0
    );
    near(
        area.reduce((a, b) => a + b) * 0.31,
        fish.reduce((a, b) => a + b)
    );
    const run = () => {
        const item = ResourceRules.defaults().find((v) => v.id === 'seafish');
        const source = HumanRules.SPECIES.find((v) => v.id === 'seafish');
        const supply = ResourceRules.renewableSupply(Geo, [item], [source], R);
        return supply.update(0, 10, () => 100000).seafish;
    };
    const small = run();
    assert.ok(small.initial[1] > 0 && small.quantity[1] > 0);
    R.area[1] *= 10;
    const large = run();
    near(small.initial[1], large.initial[1]);
    near(small.quantity[1], large.quantity[1]);
    Geo.coarse.iceMonthMask.fill(4095);
    assert.equal(Ocean.fishingArea(Geo, 0, 5, () => 1)[1], 0);
});
test('寒暖期改变双向海路实航月份，独立湖道与常年海冰底图不变', () => {
    const { Geo, start } = world(undefined, { sea: true });
    const t = Geo.transport,
        original = t.openMonthMask.slice();
    const sea = t.mode.indexOf(5),
        lake = t.mode.indexOf(4);
    assert.ok(sea >= 0 && lake >= 0);
    assert.ok(original[sea] > 0 && original[sea] < 4095);
    Geo.pulse.dT[1] = -2;
    Geo.pulse.dT[2] = 2;
    const c = start();
    for (const [year, expected] of [
        [0, original[sea]],
        [10, 0],
        [20, 4095],
        [30, original[sea]]
    ]) {
        c.stage(year, stages, null, occupied, () => 1000);
        assert.equal(c.openMonths(sea), expected);
        assert.equal(c.openMonths(sea + 1), expected);
        assert.equal(c.openMonths(lake), 4095);
        const days = Navigation.sailingDays(t, sea, 0, 365, c.openMonths(sea));
        assert.equal(Number.isFinite(days), expected > 0);
    }
    assert.deepEqual(t.openMonthMask, original);
});
