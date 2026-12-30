'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

test('同种子只中和建国水文权重，建国时间或选址、国家格局、人口迁移与战役随之改变', () => {
    // 这个样本有候选政权接近建国门槛。权重变化不保证所有种子都会越过门槛。
    const run = () => generate(602430500, 2, { countries: 48, endYear: 1803 });
    const actual = run();
    const create = HistoryClimate.create;
    let neutral,
        favored = 0,
        constrained = 0;
    try {
        // 保留矿产对选址的作用，水文也继续影响承载力、灾害和迁徙，仅中和建国时的水文系数。
        HistoryClimate.create = (...args) => {
            const climate = create(...args);
            const founding = climate.founding;
            climate.founding = (r) => {
                const weight = founding(r);
                if (weight > 1) favored++;
                if (weight < 1) constrained++;
                return 1;
            };
            return climate;
        };
        neutral = run();
    } finally {
        HistoryClimate.create = create;
    }

    assert.ok(favored > 0 && constrained > 0);
    assert.deepEqual(neutral.cfg, actual.cfg);
    assert.deepEqual(neutral.Hc.R.center, actual.Hc.R.center);
    assert.deepEqual(neutral.Geo.regionSummary, actual.Geo.regionSummary);
    // 排除有前身的继承政权和起义军，首都取建国时的位置，避免把后来的迁都当成建国差异。
    const foundations = ({ Pol, R }) =>
        Pol.polities
            .filter((p) => p.peakN > 0 && !p.parents.length && !p.rtype)
            .map((p) => [p.born, R.center[p.caps[0][2]]]);
    assert.notDeepEqual(foundations(actual.Hc), foundations(neutral.Hc));
    const capitals = ({ Pol, R }) => Pol.end.countries.map((c) => R.center[c.capRegion]).sort((a, b) => a - b);
    assert.notDeepEqual(capitals(actual.Hc), capitals(neutral.Hc));
    const a = actual.Hc.Pol,
        b = neutral.Hc.Pol;
    const states = ({ Pol, D }) =>
        Pol.polities.filter(
            (p) => p.peakN > 0 && (!p.rtype || (p.rebelUntil != null && p.rebelUntil < (p.died ?? D.E)))
        ).length;
    assert.notEqual(states(actual.Hc), states(neutral.Hc));
    assert.notEqual(a.human.ledger.migrated, b.human.ledger.migrated);
    // 两条历史可能恰好有相同的战役总数。分别核对交战路线和实际动员，不能仅靠日期变化通过。
    const conflicts = (pol) =>
        pol.military.campaigns.map((c) => [c.source, c.target, c.attacker, c.defender, c.objective]);
    const mobilization = (pol) =>
        pol.military.campaigns.filter((c) => c.forces).map((c) => c.forces.attacker.mobilized);
    assert.notDeepEqual(conflicts(a), conflicts(b));
    assert.notDeepEqual(mobilization(a), mobilization(b));
});
