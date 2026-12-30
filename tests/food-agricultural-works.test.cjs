'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../site/engine/data/works.js');
require('../site/engine/core/human-rules.js');
require('../site/engine/core/human-anchors.js');
require('../site/engine/core/human-economy.js');
require('../site/engine/core/history/works-sim.js');
require('../site/engine/core/history/apply.js');

function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 0.0001, actual + ' ≠ ' + expected);
}
function village() {
    const R = { nR: 2, regionOf: [1, 2], edges: [], weight: [0, 1, 1], basin: [0, 1, 2] };
    const geo = {
        geoV: 2,
        identity: { W: 4, H: 2, cW: 2, cH: 1 },
        surface: { marineClass: new Uint8Array(8) },
        springs: { count: 1, cell: [0], kind: [2], flow: [40] },
        canals: { count: 0 },
        rivers: { count: 1, regime: [3] }
    };
    const fullTerrain = {
        P: { elev: new Float32Array(8).fill(55) },
        Hy: { rivers: { cells: [0], offs: [0, 1], pts: [0, 0, 70, 0, 0, 0, 0] } }
    };
    const sim = HistoryWorksSim.create({ R, h: { seed: 1, histV: 4, W: 2, H: 1 }, opt: { geo, fullTerrain } });
    function add(proto, state = 'build') {
        const seq = sim.exportRaw().length + 1;
        const segment = {
            builderP: 0,
            ownerNow: 0,
            state,
            targetDone: 50,
            regions: [1],
            edges: [],
            log: [],
            sourceId: 's' + seq
        };
        sim.exportRaw().push({ seq, proto, segs: [segment] });
        return segment;
    }
    function harvest(year, capacity = 500, foodFactors) {
        sim.finish(year, [0, 0, 0], () => {});
        return HumanEconomy.allocate({
            R,
            year,
            popTotal: 200,
            stage: [0, 0, 0],
            species: [{ foodNeed: 1 }],
            human: { total: () => 100, view: () => [{ species: 0, population: 100 }] },
            potentialAt: (r, k = sim.carryK[r]) => capacity * k,
            beforeFarm: sim.beforeFarm,
            foodFactors,
            effectsAt: () => ({ foodOutput: 0, foodNeed: 0, laborCost: 0, tradeCapacity: 0, tradeLoss: 0 })
        });
    }
    return { sim, add, harvest };
}
test('农业工程 • 施工期不增产，完工后受益限本区，土地与劳力上限不重复计奖', () => {
    const { sim, add, harvest } = village();
    add('work-irrigation');
    const prior = harvest(49.99);
    near(prior.foodProduction[1], 120);
    near(prior.farmBonus[1], 0);
    const live = harvest(50);
    near(live.foodProduction[1], 120 * 1.22);
    near(live.foodProduction[2], 120);
    near(live.farmBonus[1], 0.22);
    assert.deepEqual(sim.farmNames()[1], ['灌溉渠系']);
    near(live.unitCost[1] * 1.22, prior.unitCost[1]);
    const scarce = harvest(50, 50);
    near(scarce.foodProduction[1], 50 * 1.22);
    near(scarce.foodAvailable[1], 50 * 1.22);
    near(scarce.summary.unmet, 100 - 61 + 100 - 50);
});
test('农业工程 • 耕地和劳力分别受限时，只增加实收种植粮，不放大渔猎和生计粮', () => {
    const { add, harvest } = village();
    add('work-irrigation');
    for (const capacity of [50, 500]) {
        const base = Math.min(120, capacity);
        for (const crops of [0, 0.25, 0.8]) {
            const live = harvest(50, capacity, { total: [0, 0.8, 0.8], crops: [0, crops, crops] });
            near(live.cropFood[1], base * crops);
            near(live.foodProduction[1], base * (0.8 + 0.22 * crops));
            near(live.foodProduction[2], base * 0.8);
        }
    }
});
test('农业工程 • 同类按最强一段，失修衰减，决口停产，修复恢复；各类合计有上限', () => {
    const { sim, add, harvest } = village();
    const first = add('work-qanat', 'active');
    const next = add('work-qanat', 'active');
    near(harvest(60).farmBonus[1], 0.18);
    first.state = 'decay';
    next.state = 'breach';
    near(harvest(80).farmBonus[1], 0.18 * 0.45);
    first.state = 'ruin';
    near(harvest(100).farmBonus[1], 0);
    next.state = 'active';
    near(harvest(120).farmBonus[1], 0.18);
    add('work-polder', 'active');
    add('work-terraces', 'active');
    const rich = harvest(140);
    near(rich.farmBonus[1], 0.45);
    assert.equal(sim.farmNames()[1].length, 3);
    near(rich.foodProduction[1], 120 * 1.45);
});

function atlas() {
    const series = (v) => Float64Array.of(0, v, v);
    const economy = {
        foodProduction: series(100),
        cropFood: series(100),
        foodAvailable: series(97),
        foodAfterFort: series(92),
        foodDemand: series(110),
        foodImport: series(3),
        foodExport: series(6),
        unitCost: series(100),
        farmBonus: series(0),
        farmGain: series(0),
        farmWorks: {},
        summary: { unmet: 26 }
    };
    const human = { economy, snapshots: [{ localFood: { available: series(95) }, year: 80 }] };
    const Hc = { Pol: { human }, D: { E: 100 } },
        world = { Cv: { works: [] } };
    global.HistoryWorksGeo = { equipHarbor() {} };
    function rebuild(wonders, works = []) {
        global.HistoryWonders = {
            build() {
                world.Cv.works.push(...works);
                return { wonders };
            }
        };
        HistoryApply.rebuildWondersOnly(world, Hc, 1);
        return human.economy;
    }
    return { rebuild, human, economy };
}
test('农业奇观 • 只修正竣工后的终年当地供粮，重摇、损毁不重复加成，既往账本不变', () => {
    const { rebuild, human, economy } = atlas();
    const w = { proto: 'garden-floating', name: '南湾浮园', r: 1, done: 90, now: 'whole' };
    const ledger = rebuild([w, w]);
    near(ledger.foodProduction[1], 114);
    near(ledger.foodAvailable[1], 111);
    near(ledger.foodAfterFort[1], 106);
    near(ledger.summary.unmet, 13);
    near(ledger.farmGain[1], 14);
    near(ledger.farmBonus[1], 0.14);
    assert.deepEqual(ledger.farmWorks[1], [w.name]);
    assert.deepEqual(ledger.foodImport, economy.foodImport);
    assert.deepEqual(ledger.foodExport, economy.foodExport);
    near(ledger.foodProduction[2], 100);
    assert.deepEqual(rebuild([w]), ledger);
    near(rebuild([{ ...w, now: 'hurt' }]).farmGain[1], 14 * 0.45);
    for (const patch of [
        { done: 101 },
        { done: null },
        { now: 'ruin' },
        { now: 'lost' },
        { now: 'build' },
        { now: 'unfinished' }
    ]) {
        assert.deepEqual(rebuild([{ ...w, ...patch }]), economy);
    }
    assert.equal(human.snapshots[0].localFood.available[1], 95);
});
test('农业奇观 • 无种植粮的地区保持原账，混合来源只给种植部分加成', () => {
    const { rebuild, economy } = atlas();
    const wonder = { proto: 'garden-floating', name: '南湾浮园', r: 1, done: 90, now: 'whole' };
    economy.cropFood[1] = 0;
    assert.equal(rebuild([wonder]), economy);
    economy.cropFood[1] = 25;
    const live = rebuild([wonder]);
    near(live.foodProduction[1], 103.5);
    near(live.farmGain[1], 3.5);
    near(live.summary.unmet, 22.5);
    assert.deepEqual(rebuild([wonder]), live);
    assert.deepEqual(rebuild([]), economy);
});
test('农业奇观 • 重摇后仅同步同年的民用粮账，驻军粮、应急粮各计一次', () => {
    const { rebuild, human, economy } = atlas();
    const prior = structuredClone(human.snapshots[0]);
    economy.supply = { relief: Float64Array.of(0, 1, 2) };
    human.snapshots.push({ year: 100, ...HumanEconomy.snapshotFood(100, economy) });
    const initial = human.snapshots.at(-1);
    const w = { proto: 'garden-floating', name: '南湾浮园', r: 1, done: 90, now: 'whole' };
    rebuild([w]);
    const latest = human.snapshots.at(-1);
    near(latest.localFood.available[1], 107);
    near(latest.localFood.available[2], 94);
    near(latest.food.unmet, 19);
    assert.equal(latest.localFood.sampleYear, 100);
    assert.deepEqual(human.snapshots[0], prior);
    rebuild([]);
    assert.deepEqual(human.snapshots.at(-1), initial);
});

test('农业奇观 • 伴生引水渡槽须在同区且已通水，与本体不重复计奖', () => {
    const { rebuild } = atlas();
    const w = { proto: 'palace-hanging', name: '西山悬园', r: 1, done: 60, now: 'whole', companionWorks: ['a'] };
    const seg = { now: 'active', regions: [1], done: 95 };
    const run = (patch) =>
        rebuild([w], [{ id: 'a', proto: 'work-aqueduct', geom: 'micro', segs: [{ ...seg, ...patch }] }]);
    near(run({}).farmGain[1], 10);
    near(run({ regions: [2] }).farmGain[1], 6);
    near(run({ done: 105 }).farmGain[1], 6);
    near(run({ now: 'ruin' }).farmGain[1], 6);
    near(rebuild([{ ...w, proto: 'tower-clock' }]).farmGain[1], 0);
    const bridge = { ...w, proto: 'bridge-covered', name: '邯郸廊桥', traits: [{ id: 'tr-hydro-lift' }] };
    near(rebuild([bridge]).farmGain[1], 4);
    assert.deepEqual(rebuild([bridge]).farmWorks[1], ['邯郸廊桥（巧械汲水）']);
    const bath = { ...w, proto: 'arena-baths', name: '东园大浴场' };
    assert.deepEqual(rebuild([bath], [{ id: 'a', proto: 'work-aqueduct', geom: 'micro', segs: [seg] }]).farmWorks[1], [
        '东园大浴场（引水渡槽）'
    ]);
    near(
        rebuild([
            { ...w, proto: 'city-aqueduct' },
            { ...w, proto: 'city-peak' }
        ]).farmGain[1],
        18
    );
});

test('真实世界 • 终年各区粮产、进出与驻军账守恒，重摇同样奇观后各区增产不变', () => {
    const run = require('./helpers/geo-run.cjs');
    run.loadEngine();
    const world = run.generate(
        62414,
        2,
        {
            // 这张图的原始奇观不增产，第二次重摇有两处生效。覆盖往返还原和重复重摇。
            countries: 16,
            endYear: 4600,
            workScale: 'grand',
            wonderDensity: 'rich',
            wonderSurvival: 'high',
            speciesLibraries: HumanRules.SPECIES.filter((s) => !s.intelligent || s.id === 'human'),
            resourceLibraries: ResourceRules.defaults()
        },
        false,
        true
    );
    const { human } = world.Hc.Pol;
    function ledger({ farmGain, farmWorks, foodAvailable, foodProduction, summary }) {
        return structuredClone({ farmGain, farmWorks, foodAvailable, foodProduction, summary });
    }
    const original = ledger(human.economy);
    assert.equal(human.economy.beforeWonders, undefined);
    HistoryApply.rebuildWondersOnly(world, world.Hc, 2);
    const e = human.economy;
    const improved = ledger(e);
    assert.ok(e.farmGain.some((v, r) => v > original.farmGain[r]));
    assert.ok(Object.keys(e.beforeWonders.regions).length > 0);
    let unmet = 0;
    for (let r = 1; r < e.foodProduction.length; r++) {
        const gain = e.farmGain[r],
            bonus = e.farmBonus[r],
            produced = e.foodProduction[r];
        assert.ok(gain >= 0 && gain <= produced && bonus >= 0 && bonus <= 0.45);
        if (gain > 0) assert.ok(e.farmWorks[r].length > 0);
        near(e.cropFood[r] * bonus, gain);
        assert.ok(e.cropFood[r] <= produced - gain + 1e-6);
        near(produced + e.foodImport[r] - e.foodExport[r] - e.militaryExtra[r], e.foodAvailable[r]);
        unmet += Math.max(0, e.foodDemand[r] - e.foodAvailable[r]);
    }
    near(e.summary.unmet, unmet);
    HistoryApply.rebuildWondersOnly(world, world.Hc, 2);
    assert.deepEqual(ledger(human.economy), improved);
    HistoryApply.rebuildWondersOnly(world, world.Hc, 0);
    assert.equal(human.economy.beforeWonders, undefined);
    assert.deepEqual(ledger(human.economy), original);
});
