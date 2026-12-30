'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/human-anchors.js');
require('../site/engine/core/military.js');
require('../site/engine/core/human-economy.js');

function campaign(o = {}) {
    const sea = !!o.sea;
    const R = {
        nR: 2,
        off: [0, 0, 1, 2],
        nbr: [2, 1],
        eid: [0, 0],
        edges: [{ a: 1, b: 2, km: o.km ?? 240, sea, river: o.river ?? 0 }],
        cx: [0, 1, 2],
        cy: [0, 1, 1]
    };
    const pop = [0, 200000, 30000];
    const human = {
        total: (r) => pop[r],
        view: (r) => [{ population: pop[r], species: 0, culture: 0, religion: 0 }],
        adjust(r, _s, _c, _f, n) {
            pop[r] += n;
            return n;
        }
    };
    const at = (value = 0) => [0, 0, value];
    const geo = {
        geoV: o.gv ?? 2,
        pulse: { dT: new Float32Array(11) },
        regionSummary: {
            iceMonthMask: [0, o.ice || 0, o.targetIce || 0],
            pasturePotential: [0, 1, 0],
            winterForage: [0, 1, 0],
            coldestMonthT: at(o.cold ?? 5),
            frostFreeMonths: at(o.frostFree ?? 12),
            hazardFreq: { blizzard: at(1) },
            hazardExposure: { flood: at(1) },
            waterSpacingKm: at(10),
            irrigationRel: at(o.irrigation),
            riverRegime: at(o.regime ?? 3),
            sedimentRisk: at(1),
            wetSeasonMask: at(o.wet),
            growingSeasonMask: at(4095)
        },
        transport: {
            arcCount: 2,
            mode: sea ? [5, 5] : [1, 1],
            fromRegion: [1, 2],
            toRegion: [2, 1],
            openMonthMask: [o.open ?? 4095, 4095],
            maxWaterGapKm: [o.gap || 0, 230]
        }
    };
    let rolls = 0;
    const military = Military.create({
        R,
        human,
        geo: o.omit ? undefined : geo,
        frontier: {
            pressure: [0, 1, 0],
            collapse: [0, Number(!!o.collapse), 0],
            waterStress: at(o.stress),
            dryDistance: (_a, _b, km) => Math.min(o.extra ?? 0, km)
        },
        species: [HumanRules.SPECIES[0]],
        effectsAt: () => ({}),
        cultureAt: () => null,
        random() {
            rolls++;
            return 0.5;
        }
    });
    const food = {
        foodAvailable: Float64Array.of(0, pop[1] + (o.surplus ?? 100000), pop[2] + 10000),
        foodDemand: Float64Array.from(pop),
        foodProduction: Float64Array.from(pop)
    };
    military.beginTick({ year: 100, food, owner: [-1, 0, 1], supply: Float64Array.of(0, HumanEconomy.armament(o), 0) });
    military.deploy([{ p: 0, cap: 1, stage: 3, sys: 'warband', horse: o.horse }]);
    const regular = military.frontierStrength(1),
        raid = military.frontierStrength(1, 0);
    const record = military.resolve({
        year: 100,
        source: 1,
        target: 2,
        edge: 0,
        attacker: 0,
        defender: 1,
        stage: 3,
        defenderStage: 3,
        objective: o.raid ? 'raid' : 'border',
        naval: sea ? { attacker: { ships: 80, mar: 1 }, defender: { ships: o.fleet || 0, mar: 1 } } : null
    });
    const before = record.year;
    military.refineYears(() => 97, { earliest: () => 90 });
    return { record, regular, raid, food, rolls, before, output: military.output() };
}

test('严冬风口、行军方向的绝水路程、悬河汛期只提高对应非战斗死亡', () => {
    const losses = (opts) => campaign(opts).record.forces.attacker.deaths;
    const base = losses({});
    const cold = losses({ cold: -30, frostFree: 6 });
    const arid = losses({ gap: 225 });
    const wet = losses({ river: 1, wet: 63 });
    assert.ok(cold.disease > base.disease);
    assert.ok(arid.starvation > base.starvation);
    const oasis = { gap: 15, irrigation: 1 };
    assert.equal(losses(oasis).starvation, 0);
    assert.ok(losses({ ...oasis, stress: 0.9, extra: 160 }).starvation > 0);
    assert.ok(wet.disease > losses({ river: 1, wet: 3 }).disease);
    assert.equal(cold.combat, base.combat);
    assert.equal(arid.disease, base.disease);
    assert.equal(base.starvation, 0);
    assert.equal(losses({ river: 1, wet: 4095, regime: 1 }).disease, base.disease);
    assert.equal(losses({ river: 0, wet: 4095 }).disease, base.disease);
});

test('富矿装备加成归属控制国，贫矿无加成，铁煤魔晶合计受限', () => {
    const forces = (opts) => campaign(opts).record.forces;
    const base = forces({});
    for (const k of ['iron', 'coal', 'mana']) {
        assert.equal(forces({ [k]: 0.2 }).attacker.equipment, base.attacker.equipment);
        const rich = forces({ [k]: 1 });
        assert.ok(rich.attacker.equipment > base.attacker.equipment);
        assert.equal(rich.defender.equipment, base.defender.equipment);
    }
    assert.ok(forces({ iron: 1, coal: 1, mana: 1 }).attacker.equipment <= 1.091 * base.attacker.equipment);
});

test('出港月二次校验不回拨初算年或易手月，封航全年不动员，败军提前撤回', () => {
    const july = 1 << 6;
    for (const opts of [{ ice: 4095 ^ july }, { targetIce: 4095 ^ july }, { open: july }]) {
        const { record: c, before, output } = campaign({ sea: true, ...opts });
        assert.equal(before, 100);
        assert.equal(c.status, 'won');
        assert.equal(c.resultTime, 97);
        assert.equal(c.events.find((e) => e.type === 'occupation').at, 97);
        assert.equal(c.events.find((e) => e.type === 'march').month, 7);
        assert.ok(c.naval.stagingDays > 0);
        assert.equal(output.effects[0].startYear, c.startTime);
        assert.ok(c.events.every((e, i) => !i || c.events[i - 1].at <= e.at));
        assert.ok(c.timeline.every((e, i) => !i || c.timeline[i - 1].at <= e.at));
    }
    const failed = campaign({ sea: true, open: july, fleet: 1000 }).record;
    assert.equal(failed.status, 'failed');
    assert.equal(failed.events.find((e) => e.type === 'march').month, 7);
    assert.ok(failed.resultTime < 97);
    const blocked = campaign({ sea: true, ice: 4095 });
    assert.equal(blocked.record.reason, 'unreachable');
    assert.equal(blocked.output.summary.mobilized, 0);
    assert.equal(blocked.rolls, 0);
});

test('短程骑袭单独估兵，实际动员受余粮、马匹、距离与连灾崩解约束', () => {
    const raid = { raid: true, surplus: 2000 };
    const walk = campaign(raid);
    const cavalry = campaign({ ...raid, horse: true });
    assert.equal(walk.raid, walk.regular);
    assert.equal(cavalry.regular, walk.regular);
    assert.ok(cavalry.raid > cavalry.regular);
    assert.ok(cavalry.record.forces.attacker.mobilized > walk.record.forces.attacker.mobilized);
    assert.ok(cavalry.food.foodAvailable[1] >= cavalry.food.foodDemand[1]);
    for (const o of [{ collapse: true }, { km: 960 }]) {
        const constrained = campaign({ ...raid, ...o, horse: true });
        assert.equal(constrained.raid, constrained.regular);
        assert.equal(
            constrained.record.forces.attacker.mobilized,
            campaign({ ...raid, ...o }).record.forces.attacker.mobilized
        );
    }
    const empty = campaign({ raid: true, horse: true, surplus: 0 });
    assert.equal(empty.raid, 0);
    assert.equal(empty.record.forces.attacker.mobilized, 0);
});

test('gv=1 与不传地理参数的征兵、损耗、战报和随机流完全一致', () => {
    for (const sea of [true, false]) {
        const opts = { sea, gv: 1, gap: 300, ice: 4095, cold: -35, frostFree: 0, iron: 1, horse: true, raid: true };
        assert.deepEqual(campaign(opts), campaign({ ...opts, omit: true }));
    }
});
