'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ctx = vm.createContext({});
ctx.self = ctx;
for (const name of ['noise-core', 'noise', 'human-rules', 'human-anchors', 'human-population', 'history/peoples']) {
    const file = path.join(__dirname, '../site/engine/core', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}

// 两国相邻，使用推演中的人口账本、迁徙路线、法师名额和人口普查。
function sample(groups, { wind = 75, neighbor = 75, enabled = true, stage = 2 } = {}) {
    const species = groups.map(([, magicAffinity], k) => ({
        ...ctx.HumanRules.SPECIES[k],
        ...(magicAffinity !== undefined && { magicAffinity })
    }));
    const speciesOf = (c) => c;
    const human = ctx.HumanPopulation.create(2, speciesOf);
    groups.forEach(([population], k) => human.add(1, k, k, 0, population));
    human.add(2, 0, 0, 0, 1000);
    const P = [0, 1].map((id) => ({ id, cap: id + 1, civ: 0, born: 0, died: null, coh: 1, republic: true }));
    const peoples = ctx.HistoryPeoples.create({
        h: { seed: 73 },
        R: {
            nR: 2, off: [0, 0, 1, 2], nbr: [2, 1], eid: [0, 0], weight: [0, 1, 1],
            edges: [{ km: 20 }], T: [0, 15, 15]
        },
        D: { IDEAS: [], ideaA: [], ideaBorn: [], ideaOrigins: [] },
        P, owner: [-1, 0, 1], human, species, speciesOf,
        origin: { founder: [-1, 0, 0], population: [0, human.total(1), human.total(2)] },
        stage: [0, stage, stage],
        magic: enabled && {
            mageDensity: 0.018, schools: [{ name: '测试风' }], school: () => 0, wind: (r) => r === 1 ? wind : neighbor,
            intensity: 2
        },
        cfg: { yearDays: 365.25, day: 24 }, carryOf: () => 100000,
        effectiveCulture: () => null, regionEffects: () => ({ tolerance: 1 }),
        unrest: [0, 0, 0], famine: [0, 0, 0], sync() {}, onMove() {}
    });
    for (const q of P) peoples.register(q);
    peoples.advance(50);
    peoples.census(50);
    return { human, peoples, P, count: (p = 0) => peoples.history(p).at(-1).mages };
}

test('50 与未指定使用同一法师密度，混居按居民天赋加权，不能绕过魔法开关、禁魔区和发展条件', () => {
    // 首期培养名额按原有 62% 入账，之后保留既有法师的 38%。
    const expected = (base) => Math.floor(Math.floor(base * 0.018) * 0.62);
    assert.equal(sample([[10000]]).count(), expected(10000));
    assert.equal(sample([[10000, 50]]).count(), expected(10000));
    assert.equal(sample([[10000, 100]]).count(), expected(20000));
    assert.equal(sample([[10000, 0]]).count(), 0);
    assert.equal(sample([[8000, 0], [2000, 100]]).count(), expected(4000));
    assert.equal(sample([[8000, 25], [2000, 100]]).count(), expected(8000));
    for (const options of [{ enabled: false }, { wind: 0 }, { stage: 1 }])
        assert.equal(sample([[10000, 100]], options).count(), 0);
});

test('逐风迁徙只带走可施法族群，法师与居民总数守恒，人口迁空后不残留法师', () => {
    const groups = [[8000, 0], [2000, 100]];
    const total = sample(groups).count();
    const { human, peoples, count } = sample(groups, { neighbor: 100 });
    const route = peoples.written(() => '邻国').find((e) => e.kind === 'mageMigration').route;
    assert.equal(route.species, 1);
    assert.ok(route.population > 0);
    assert.equal(count(1), route.population);
    assert.equal(count() + count(1), total);
    assert.equal(human.total(2), 1000 + route.population);
    assert.equal(human.total(1) + human.total(2), 11000);
    human.move(1, 2, 1, 1, 0, 2000 - route.population);
    peoples.advance(100);
    peoples.census(100);
    assert.equal(count(), 0);
    assert.ok(count(1) > route.population);
});
