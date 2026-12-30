'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.HumanRules = { multiplier: () => 1 };
globalThis.HumanAnchors = { travelDays: () => 2 };
require('../site/engine/core/military.js');

function fixture() {
    const R = {
        nR: 4,
        off: [0, 0, 2, 5, 7, 8],
        nbr: [2, 3, 1, 3, 4, 1, 2, 2],
        eid: [0, 1, 0, 2, 3, 1, 2, 3],
        edges: [
            [1, 2],
            [1, 3],
            [2, 3],
            [2, 4]
        ].map(([a, b]) => ({ a, b, km: 10, rough: 0 })),
        cx: [0, 1, 2, 2, 3],
        cy: [0, 1, 1, 2, 1]
    };
    const owner = [-1, 0, 1, 0, 2];
    const group = (population, species = 0, culture = -1, religion = 0) => ({ population, species, culture, religion });
    const groups = [
        [],
        [group(40000), group(10000, 1), group(20000, 0, 1), group(15000, 0, 1, 1)],
        [group(70000)],
        [group(50000)],
        [group(60000)]
    ];
    const matches = (g, s, c, f) => g.species === s && g.culture === c && g.religion === f;
    const draws = [],
        deaths = [],
        adjustments = [];
    const human = {
        total: (r) => groups[r].reduce((total, g) => total + g.population, 0),
        // 同一轮迁徙、改宗后人口组可能被重建。模拟每次读取都会返回新对象。
        view: (r) => groups[r].map((g) => ({ ...g })),
        adjust(r, s, c, f, n) {
            adjustments.push([r, -n]);
            const g = groups[r].find((g) => matches(g, s, c, f));
            g.population += n;
            return n;
        }
    };
    const army = Military.create({
        R,
        human,
        species: [{ foodNeed: 1 }, { foodNeed: 1 }],
        effectsAt: () => ({}),
        cultureAt: () => null,
        onDeaths(n, g, cause) {
            deaths.push([g.source, n, cause]);
        },
        random() {
            const v = ((draws.length * 17 + 13) % 43) / 43;
            draws.push(v);
            return v;
        }
    });
    const food = {
        foodAvailable: new Float64Array(5).fill(300000),
        foodProduction: new Float64Array(5).fill(200000),
        foodDemand: new Float64Array(5).fill(100000)
    };
    function deploy(year) {
        army.beginTick({ year, owner, food });
        army.deploy(['standing', 'feudal', 'levy'].map((sys, p) => ({ p, sys, stage: 6, cap: [3, 2, 4][p] })));
    }
    function resolve(year) {
        return army.resolve({
            year,
            attacker: 0,
            defender: 1,
            source: 1,
            target: 2,
            edge: 0,
            stage: 6,
            defenderStage: 6,
            cohesion: 0.75,
            defenderCohesion: 0.67,
            allies: { attacker: [{ p: 2, source: 4, stage: 5, cohesion: 0.8, edge: 3 }] }
        });
    }
    return { army, deploy, resolve, draws, deaths, adjustments };
}

test('同轮按区块、种族、文明、宗教累计征兵，战报合并分驻常备军并保留援军', () => {
    const { army, deploy, resolve, draws } = fixture();
    deploy(100);
    const battle = resolve(100);
    assert.equal(battle.status, 'won');
    assert.deepEqual(draws, [13 / 43]);
    const { attacker, defender } = battle.forces;
    assert.deepEqual(attacker.comp, [
        ['levy', 3564, 'f'],
        ['army', 1128, 's'],
        ['militia', 270, 'f'],
        ['retinue', 25, 's']
    ]);
    assert.deepEqual(defender.comp, [
        ['levy', 2708, 'g'],
        ['knight', 406, 'g'],
        ['retinue', 89, 's']
    ]);
    // 都城和边区的两支常备军来自同一批居民。同一来源合并，其他人口组各自保留。
    const standing = attacker.groups.filter((g) => g.unit === 'army');
    assert.deepEqual(
        standing.map((g) => [g.source, g.species, g.culture, g.religion, g.mobilized, g.deaths.combat]),
        [
            [1, 0, -1, 0, 335, 11],
            [1, 1, -1, 0, 83, 2],
            [1, 0, 1, 0, 167, 5],
            [1, 0, 1, 1, 125, 3],
            [3, 0, -1, 0, 418, 13]
        ]
    );
    assert.deepEqual(
        attacker.groups.filter((g) => g.ally === 2).map((g) => g.mobilized),
        [3564, 25]
    );
    const effect = army.output().effects[0];
    assert.deepEqual(effect.regions, [1, 2, 3, 4]);
    assert.deepEqual(
        effect.exposure.map((row) => row.region),
        effect.regions
    );
    assert.equal(effect.consequences.deaths, 688);
    // 再次试探达不到成战门槛，应回退本次征用，但保留第一场占用的兵源。
    const available = () => [1, 2, 3, 4].map((r) => army.frontierStrength(r));
    const after = available();
    assert.equal(resolve(100).minor, true);
    assert.deepEqual(available(), after);
    assert.deepEqual(draws, [13 / 43]);
    assert.equal(army.output().campaigns.length, 1);
    army.endTick();
    deploy(110);
    assert.equal(resolve(110).forces.attacker.mobilized, 4977);
});

test('战损按参战组依次扣除战死、病亡和饿死，零伤亡仍通知人口账本', () => {
    const { deploy, resolve, deaths, adjustments } = fixture();
    deploy(100);
    const battle = resolve(100);
    assert.ok(deaths.some(([, n]) => n === 0));
    assert.deepEqual(
        deaths.map(([r, n]) => [r, n]),
        adjustments
    );
    for (let i = 0; i < deaths.length; i += 3)
        assert.deepEqual(
            deaths.slice(i, i + 3).map(([, , cause]) => cause),
            ['combat', 'disease', 'starvation']
        );
    assert.equal(deaths.length, 60);
    for (const start of [battle.timeline[0], battle.events[0]]) {
        const { year, month, day } = start;
        assert.deepEqual([year, month, day], [99, 9, 4]);
    }
});

test('兵源和边防驻点同分时按编号选取，排除海邻并合并都城驻兵', () => {
    const nR = 25,
        owner = new Int32Array(nR + 1);
    owner[nR] = 1;
    const R = { nR, off: [0, 0], edges: [], nbr: [], eid: [] };
    for (let a = 1; a < nR; a++) {
        R.nbr.push(nR);
        R.eid.push(R.edges.length);
        R.edges.push({ a, b: nR, sea: a === 1, km: 10 });
        R.off.push(R.edges.length);
    }
    R.off.push(R.edges.length);
    const total = (r) => (r === 21 || r === 22 ? 200000 : 100000);
    const army = Military.create({
        R,
        human: { total, view: (r) => [{ population: total(r), species: 0, culture: 0, religion: 0 }] },
        species: [{ foodNeed: 1 }],
        effectsAt: () => ({}),
        cultureAt: () => null,
        random: () => assert.fail('布防不应抽签')
    });
    const food = {
        foodAvailable: new Float64Array(nR + 1).fill(600000),
        foodProduction: new Float64Array(nR + 1).fill(300000),
        foodDemand: new Float64Array(nR + 1).fill(100000)
    };
    army.beginTick({ year: 100, food, owner });
    army.deploy([{ p: 0, sys: 'standing', cap: 2, stage: 6 }]);
    const supplies = Array.from(food.militaryExtra, (n, r) => [r, n]).filter(([, n]) => n);
    assert.deepEqual(supplies, [
        [1, 1300],
        [2, 1300],
        [21, 2600],
        [22, 2600]
    ]);
    assert.deepEqual(army.output().armies[0].log, [
        [
            100,
            'standing',
            31199,
            [
                [2, 16365, 'army'],
                [21, 7417, 'army'],
                [22, 7417, 'army']
            ]
        ]
    ]);
});
