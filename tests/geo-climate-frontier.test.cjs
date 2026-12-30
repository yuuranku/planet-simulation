'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');
loadEngine();

function basin(endYear = 503) {
    const n = Math.ceil(endYear / 10) + 1;
    const geo = {
        geoV: 2,
        identity: { W: 2, H: 2, cW: 2, cH: 2, magicEnabled: false },
        surface: { rockDisplay: [6, 1, 6, 1], regolithAndConfidence: [1, 1, 1, 1] },
        coarse: { gwSalinity: [0, 0, 0, 100] },
        dynamic: { erosion: new Float32Array(5), salinization: new Float32Array(5) },
        pulse: {
            endYear,
            dT: new Float32Array(n),
            dMoisture: new Float32Array(n),
            volcanicShock: new Float32Array(n),
            magicTrend: new Float32Array(n).fill(1)
        },
        transport: {
            arcCount: 3,
            openMonthMask: new Uint16Array(3).fill(4095),
            mode: [2, 2, 3],
            fromRegion: [1, 1, 1],
            toRegion: [3, 2, 4],
            minChannelDepthM: [2, 7, 20]
        }
    };
    const R = {
        nR: 4,
        regionOf: [1, 2, 3, 4],
        area: [0, 10, 10, 10, 10],
        center: [0, 0, 1, 2, 3],
        slope: [0, 0.25, 0, 0.25, 0],
        coast: [0, 0, 1, 0, 0],
        pasture: [0, 0.6, 0.2, 0.6, 0.2],
        weight: [0, 1, 1, 1, 1]
    };
    const summary = {
        arableSlopeShare: [0, 0, 0.6, 0, 1],
        growingSeasonMask: [0, 0, 4095, 0, 4095],
        wetSeasonMask: [0, 0, 4095, 0, 0],
        sustainableGwYield: [0, 0, 10, 0, 10],
        irrigationRel: [0, 0, 1, 0, 0],
        gwWellAccess: [0, 0, 1, 0, 0],
        riverWetMask: [0, 0, 4095, 0, 63],
        riverRegime: [0, 0, 1, 0, 5],
        meltShare: [0, 0, 1, 0, 0],
        hazardFreq: { flood: new Float32Array(5) },
        hazardExposure: { flood: new Float32Array(5) },
        waterSpacingKm: [0, 20, 10, 20, 160],
        seasonalWaterBalance: [0, 20, 120, 20, -510],
        pasturePotential: [0, 0.8, 0.4, 0.8, 0.4],
        coldestMonthT: [0, -35, 6, -35, 6],
        winterForage: [0, 0, 1, 0, 1],
        climateSens: [0, 1, 0.25, 1, 0.3],
        resPotential: { mana: [0, 1, 0, 1, 0] }
    };
    return { geo, R, summary, start: () => HistoryClimate.create(geo, summary, R, { down: [1, -1, 1, -1] }, 2, 2) };
}

const idle = new Uint8Array(5),
    farms = new Uint8Array(5).fill(5);
const occupied = () => 1;
test('同样的当期降雨，连旱比初旱更伤时令河和绿洲，复湿后逐步恢复', () => {
    const { geo, summary, start } = basin();
    // 两个地区同样干旱，二区由常流河、融雪和浅井共同补水，四区靠时令河。
    summary.seasonalWaterBalance[2] = -510;
    geo.pulse.dMoisture.fill(-1.8, 1, 6);
    geo.pulse.dMoisture.fill(1, 7, 12);
    const c = start();
    const record = (t) => {
        c.stage(t, farms, null, occupied);
        return [c.riverMonths[4], c.waterStress[4], c.dryDistance(2, 4, 100), c.founding(4), c.factor(4)];
    };
    const stable = record(0),
        first = record(10),
        long = record(50);
    assert.equal(stable[0], 6);
    assert.ok(long[0] < first[0] && first[0] < stable[0]);
    assert.ok(long[1] > first[1] && first[1] > 0 && c.waterStress[2] < c.waterStress[4]);
    assert.ok(long[2] > first[2] && long[2] <= 100);
    assert.ok(long[3] < first[3] && long[3] < c.founding(2));
    assert.ok(long[4] < stable[4]);
    assert.ok(c.riverMonths[2] >= 10);
    assert.ok(record(60)[1] > 0);
    const recovered = record(110);
    assert.deepEqual(recovered.slice(0, 4), stable.slice(0, 4));
    assert.deepEqual(summary.riverWetMask, [0, 0, 4095, 0, 63]);
    assert.equal(c.riverMonths[1], 0);
});

test('候选城邦受当地洪泛暴露和供水稳定度影响，单项风险不否决建国', () => {
    const { summary, start } = basin();
    const score = () => {
        const c = start();
        c.stage(0, idle, null, occupied);
        return c.founding(2);
    };
    const safe = score();
    summary.hazardFreq.flood[2] = 1;
    assert.equal(score(), safe);
    summary.hazardExposure.flood[2] = 1;
    const exposed = score();
    summary.gwWellAccess[2] = summary.irrigationRel[2] = 0;
    assert.ok(safe > exposed && exposed > score() && score() > 0.75);
});

test('逐十年承载重设，非整十年末段与冷暖截断后各区时间均值仍为一', () => {
    for (const E of [3, 300, 503, 4999]) {
        const { geo, start } = basin(E);
        for (const key of ['dT', 'dMoisture']) {
            const seq = geo.pulse[key];
            for (let i = 0; i < seq.length; i++) seq[i] = Math.sin(i * 0.36) * (key === 'dT' ? 12 : -7) - 0.5;
        }
        const climate = start(),
            area = new Float64Array(5);
        for (let y = 0; y < E; y += 10) {
            climate.stage(y, idle, null, occupied);
            for (let r = 1; r <= 4; r++) {
                const k = climate.factor(r);
                assert.ok(k >= 0.82 - 1e-12 && k <= 1.1 + 1e-12);
                area[r] += k * Math.min(10, E - y);
            }
        }
        climate.stage(E, idle, null, occupied);
        for (let r = 1; r <= 4; r++) {
            assert.ok(Math.abs(area[r] / E - 1) < 1e-10);
            assert.ok(Number.isFinite(climate.factor(r)));
        }
    }
});

test('本期工程只作用于此后退化，梯田和休耕减蚀，浅溪也向下游输沙，闭流取水灌溉累盐', () => {
    const { geo, start } = basin(),
        c = start(),
        { erosion, salinization } = geo.dynamic;
    const projects = { terraceK: [0, 1, 0, 0, 0], irrigationK: [0, 0, 1, 0, 1] };
    for (let y = 0; y <= 100; y += 10) c.stage(y, farms, null, occupied);
    assert.equal(erosion[1], erosion[3]);
    assert.ok(erosion[1] > 0);
    assert.equal(salinization[4], 0);
    const demand = () => 0.00005;
    const upstream = Math.fround(erosion[1] + erosion[3]); // 两支汇流，3 → 2 没有航道。
    c.stage(110, farms, projects, occupied, () => 200, demand);
    assert.deepEqual([...c.silt], [0, 0, upstream, 0, 0]);
    for (let y = 120; y <= 380; y += 10) c.stage(y, farms, projects, occupied, () => 200, demand);
    assert.ok(erosion[1] < erosion[3] && salinization[4] > 0);
    assert.equal(salinization[2], 0);
    assert.equal(erosion[4], 0);
    const before = [erosion[3], salinization[4]];
    for (let y = 390; y <= 500; y += 10) c.stage(y, idle, null, () => 0);
    assert.ok(erosion[3] < before[0] && salinization[4] < before[1]);
});

test('魔潮、火山冬与土地退化分层，承载护栏保留大灾变', () => {
    const { geo, summary, start } = basin();
    geo.identity.magicEnabled = true;
    summary.resPotential.mana[3] = 80; // 多矿床潜力可以远大于一，魔潮响应不应随矿床数无界放大。
    geo.pulse.magicTrend[1] = 1.8;
    geo.pulse.magicTrend[3] = 0.16;
    geo.pulse.volcanicShock[0] = 1;
    const c = start();
    c.base[1] = 0.5;
    c.stage(0, idle, null, occupied);
    assert.ok(Math.abs(c.factor(1) - 1) < 1e-12);
    c.stage(10, idle, null, occupied);
    assert.ok(Math.abs(c.factor(1) - 1.036 * 0.87) < 1e-6);
    assert.ok(Math.abs(c.factor(2) - 0.87) < 1e-6);
    assert.equal(c.balance(1, 0.29, 0.9), 0.325);
    assert.equal(c.balance(1, 0.06, 1), 0.06);
    assert.equal(c.balance(1, 0.01, 1), 0.05);
    c.stage(20, idle, null, occupied);
    assert.ok(Math.abs(c.factor(1) - 1) < 1e-12);
    c.stage(30, idle, null, occupied);
    assert.ok(Math.abs(c.factor(3) - (1 - 0.84 * 0.045)) < 1e-6);
});

test('两半球的冷谷牧区均偏向温和有余粮的邻区，连年白灾内溃，复苏后压力消退', () => {
    const { geo, start } = basin();
    geo.pulse.dT.fill(-6, 0, 5);
    const c = start();
    const food = { foodAvailable: [0, 90, 180, 90, 100], foodDemand: [0, 100, 100, 100, 100] };
    const deficit = new Float64Array([0, 0.1, 0, 0.1, 0]);
    for (let y = 0; y < 30; y += 10) {
        c.stage(y, idle, null, occupied);
        const previous = c.pull(1, 2);
        c.frontier(deficit, food, idle);
        assert.ok(c.pull(1, 2) > previous);
        assert.equal(c.pull(1, 2), c.pull(3, 2));
        assert.equal(c.pull(1, 3), 0);
        assert.equal(c.pull(2, 1), 0);
        assert.equal(c.collapse[1], 0);
    }
    assert.ok(c.pull(1, 2) > 0.18);
    deficit[1] = 0.6;
    food.foodAvailable[1] = 40;
    for (let y = 30; y < 50; y += 10) {
        c.stage(y, idle, null, occupied);
        c.frontier(deficit, food, [0, 0.6, 0, 0, 0]);
        assert.equal(c.collapse[1], Number(y === 40));
    }
    food.foodAvailable.fill(150);
    for (let y = 50; y < 200; y += 10) {
        c.stage(y, idle, null, occupied);
        c.frontier(new Float64Array(5), food, idle);
    }
    assert.equal(c.collapse[1], 0);
    assert.ok(c.pressure[1] < 0.001);
});

function whiteWinter(id = 'd_0_blizzard_0', strength = 0.9) {
    return {
        dk: 'blizzard',
        eventId: id,
        sourceRegion: 1,
        affectedRegions: [1, 2, 3],
        regionalSeverity: [strength, strength / 2, strength / 3],
        occurredAt: 0.92,
        severity: strength
    };
}

test('上轮真实白灾只影响受灾游牧社会，按余粮与越冬草场缓冲，实际粮账不重复扣减', () => {
    const run = (stock, forage, ruler) => {
        const { start, summary } = basin();
        summary.winterForage[1] = forage;
        const c = start();
        const food = { foodAvailable: [0, stock, 175, 95, 100], foodDemand: [0, 100, 100, 100, 100] };
        const before = structuredClone(food);
        c.stage(0, idle, null, occupied);
        c.recordBlizzard(1, 0, whiteWinter(), 0.9);
        c.recordBlizzard(1, 0, whiteWinter('weaker', 0.2), 0.2);
        c.recordBlizzard(2, 1, whiteWinter(), 0.45);
        c.recordBlizzard(3, 1, { ...whiteWinter(), dk: 'flood' }, 1);
        assert.equal(c.blizzardCause(1), undefined);
        c.stage(10, idle, null, occupied);
        c.frontier(new Float64Array(5), food, idle, (r) => (r === 1 ? ruler : 1));
        assert.equal(c.blizzardCause(2), undefined);
        assert.equal(c.blizzardCause(3), undefined);
        assert.deepEqual(food, before);
        return { c, food };
    };
    const { c, food } = run(100, 0, 0);
    const cause = c.blizzardCause(1);
    assert.equal(cause.sourceEventId, 'd_0_blizzard_0');
    assert.equal(cause.sourceYear, 0);
    assert.ok(cause.forageLoss > 0.5);
    assert.ok(c.flight(1, 2) > 0 && c.flight(1, 2) <= c.pull(1, 2));
    assert.ok(c.raid(1, 2, true) >= 0.18, '有余粮的农耕邻邦可成为劫粮目标');
    assert.equal(c.raid(1, 2, false), 0);
    assert.equal(c.raid(1, 4, true), 0, '刚够自给的邻邦没有余粮可掠');
    assert.ok(run(100, 1, 0).c.blizzardCause(1).forageLoss < cause.forageLoss);
    assert.ok(run(175, 0, 0).c.blizzardCause(1).forageLoss < cause.forageLoss);
    assert.equal(run(100, 0, 1).c.blizzardCause(1), undefined, '易主后不把原部族受灾算给新政权');
    assert.equal(run(100, 0, -1).c.blizzardCause(1), undefined);
    c.stage(20, idle, null, occupied);
    c.frontier(new Float64Array(5), food, idle, () => 0);
    assert.equal(c.blizzardCause(1), undefined);
    assert.equal(c.flight(1, 2), 0, '压力可衰减延续，新的迁徙不能冒用上一次灾害的编号');
});

test('连遭白灾且断粮的牧区只能避荒，不能在内溃后继续对外袭掠', () => {
    const c = basin().start();
    const food = { foodAvailable: [0, 40, 175, 80, 100], foodDemand: [0, 100, 100, 100, 100] };
    for (let year = 0; year <= 10; year += 10) {
        c.recordBlizzard(1, 0, whiteWinter('d_' + year + '_blizzard_0'), 0.95);
        c.stage(year + 10, idle, null, occupied);
        c.frontier(Float64Array.of(0, 0.6, 0, 0.2, 0), food, idle, () => 0);
    }
    assert.equal(c.collapse[1], 1);
    assert.ok(c.pull(1, 2) > 0);
    assert.equal(c.raid(1, 2, true), 0);
});

test('完整推演中的白灾、减员、避荒及实际出兵按同一灾害编号追溯，战役定月不得回拨到灾前', () => {
    // 强制牧区连续遭遇冬末暴雪。只控制灾害事实和草场暴露，不指定国界、迁徙路线或出兵结果。
    const sampler = GeoSubstrate.disasterSampler;
    GeoSubstrate.disasterSampler = (geo, R) => {
        const cells = [];
        for (let r = 1; r <= R.nR; r++)
            if (R.pasture[r] >= 0.45) {
                cells.push(r);
                geo.regionSummary.hazardExposure.blizzard[r] = 1;
                geo.regionSummary.winterForage[r] = 0;
            }
        return (year) =>
            year < 700 || year > 2250 || !cells.length
                ? []
                : [
                      {
                          eventId: 'winter_' + year,
                          dk: 'blizzard',
                          sourceRegion: cells[0],
                          affectedRegions: cells,
                          regionalSeverity: cells.map(() => 1),
                          occurredAt: year + 11 / 12,
                          severity: 1
                      }
                  ];
    };
    let w;
    try {
        w = generate(602423356, 2, { countries: 16, endYear: 2300 });
    } finally {
        GeoSubstrate.disasterSampler = sampler;
    }
    const { Pol, R } = w.Hc;
    const storms = new Map(
        Pol.events.filter((e) => e.kind === 'disaster' && e.dk === 'blizzard').map((e) => [e.eventId, e])
    );
    const deaths = new Map();
    const shocks = Pol.human.shocks;
    for (let i = 0; i < shocks.dead.length; i++) {
        const id = shocks.eventId[i];
        if (storms.has(id)) deaths.set(id, (deaths.get(id) || 0) + shocks.dead[i]);
    }
    for (const [id, storm] of storms) assert.equal(deaths.get(id) || 0, storm.dead || 0);
    const moved = new Map();
    const route = (e) => [e.sourceEventId, e.from, e.to].join('/');
    for (const m of Pol.human.migration)
        if (m.sourceEventId) {
            assert.ok(m.displaced > 0 && m.displaced <= m.population);
            assert.equal(m.reason, '白灾避荒');
            moved.set(route(m), (moved.get(route(m)) || 0) + m.displaced);
        }
    const campaigns = new Map(Pol.military.campaigns.filter((c) => c.sourceEventId).map((c) => [c.id, c]));
    assert.ok(storms.size > 0 && moved.size > 0 && campaigns.size > 0);
    assert.ok(campaigns.size < moved.size, '灾后不能一律出兵');
    for (const e of Pol.events) {
        if (e.kind !== 'pastureFlight' && e.kind !== 'pastureRaid') continue;
        const storm = storms.get(e.sourceEventId);
        assert.ok(storm.affectedRegions.includes(e.from));
        assert.ok(e.year > storm.occurredAt && e.forageLoss > 0 && e.forageLoss <= 1);
        assert.match(e.text, /白灾/);
        let land = false;
        for (let k = R.off[e.from]; k < R.off[e.from + 1]; k++)
            if (R.nbr[k] === e.to && !R.edges[R.eid[k]].sea) land = true;
        assert.ok(land);
        if (e.kind === 'pastureFlight') {
            assert.equal(e.population, moved.get(route(e)));
            assert.equal(e.year, e.sourceYear + 10);
            moved.delete(route(e));
        } else {
            const campaign = campaigns.get(e.campaignId);
            assert.equal(campaign.sourceEventId, e.sourceEventId);
            assert.equal(campaign.objective, 'raid');
            assert.equal(campaign.source, e.from);
            assert.equal(campaign.target, e.to);
            assert.ok(campaign.battle && campaign.startTime > storm.occurredAt);
            assert.equal(e.year, HistoryDate.ceil(campaign.startTime));
            assert.ok(e.q >= 0 && R.pasture[e.to] < 0.45);
            campaigns.delete(e.campaignId);
        }
    }
    assert.equal(moved.size, 0);
    assert.equal(campaigns.size, 0);
});
