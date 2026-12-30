'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.HumanRules = { multiplier: () => 1 };
globalThis.HumanAnchors = { travelDays: () => 2 };
require('../site/engine/core/military.js');

// 两个小国连同援军不足千人。第五区须经两程续征，第六区的大国加入才够真正开战。
function fixture(account) {
    const pop = [0, 3200, 3000, 1800, 1200, 200, 52000];
    const owner = [-1, 0, 1, 2, 0, 0, 3];
    const R = {
        nR: 6,
        off: [0, 0, 2, 5, 6, 8, 9, 10],
        nbr: [2, 4, 1, 3, 6, 2, 1, 5, 4, 2],
        eid: [0, 2, 0, 1, 4, 1, 2, 3, 3, 4],
        edges: [
            [1, 2],
            [2, 3],
            [1, 4],
            [4, 5],
            [2, 6]
        ].map(([a, b]) => ({ a, b, km: 10, rough: 0 })),
        cx: [0, 1, 2, 3, 4, 5, 6],
        cy: [0, 1, 1, 1, 1, 1, 1]
    };
    const food = {
        foodAvailable: Float64Array.from(pop, (p) => p * 1.71),
        foodProduction: Float64Array.from(pop, (p) => p * 1.33),
        foodDemand: Float64Array.from(pop)
    };
    const visits = [],
        draws = [];
    const m = Military.create({
        R,
        human: {
            total: (r) => pop[r],
            view: (r) => [{ population: pop[r], species: 0, culture: 0, religion: 0 }],
            adjust(r, _s, _c, _f, n) {
                pop[r] += n;
                return n;
            }
        },
        species: [{ foodNeed: 1 }],
        effectsAt(r) {
            visits.push(r);
            return {};
        },
        cultureAt: () => null,
        random() {
            const n = ((draws.length * 19 + 17) % 47) / 47;
            draws.push(n);
            return n;
        }
    });
    m.beginTick({ year: 100, food, owner, account });
    m.deploy(['feudal', 'merc', 'standing', 'levy'].map((sys, p) => ({ p, cap: [1, 2, 3, 6][p], stage: 5, sys })));
    visits.length = 0;
    const snapshot = () =>
        structuredClone({
            draws,
            food,
            pop,
            output: m.output(),
            strength: [1, 2, 3, 4, 5, 6].map((r) => m.frontierStrength(r))
        });
    function resolve(major) {
        const allies = [{ source: 3, p: 2, stage: 5, cohesion: 0.8, edge: 1 }];
        if (major) allies.push({ source: 6, p: 3, stage: 5, cohesion: 0.7, edge: 4 });
        return m.resolve({
            year: 100,
            attacker: 0,
            defender: 1,
            source: 1,
            target: 2,
            edge: 0,
            stage: 5,
            defenderStage: 5,
            cohesion: 0.7,
            defenderCohesion: 0.7,
            city: { walls: true, pop: 2600, capital: true, i: 0 },
            allies: { attacker: allies }
        });
    }
    return { snapshot, resolve, visits };
}

for (const account of [true, false]) {
    test('反复撤回征兵应保留军粮、兵源与常备军，不改变下一场战役和随机序列，记账=' + account, () => {
        const probe = fixture(account),
            control = fixture(account);
        const initial = control.snapshot();
        assert.ok(initial.food.militaryExtra[1] > 0);
        for (let i = 0; i < 3; i++) {
            assert.equal(probe.resolve(false).minor, true);
            assert.deepEqual(probe.snapshot(), initial);
        }
        assert.ok(probe.visits.includes(5), '二程续征');
        assert.ok(probe.visits.includes(3), '邻国援军');
        const result = probe.resolve(true);
        assert.ok(result.battle);
        assert.ok(result.forces.defender.standing > 0);
        assert.deepEqual(result, control.resolve(true));
        assert.deepEqual(probe.snapshot(), control.snapshot());
        assert.ok(probe.snapshot().draws.length > 0);
    });
}
