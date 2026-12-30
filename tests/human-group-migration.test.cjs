'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const source = (file) => fs.readFileSync(path.join(__dirname, '../src/society', file), 'utf8');
const compile = (body) => transformSync(body, { loader: 'ts', target: 'es2022' }).code;
const self = {};
vm.runInNewContext(compile(source('human-population.ts')), { self });

test('占优认同按维度合并不同组，刚好一半时以较小编号破局', () => {
    const human = self.HumanPopulation.create(2, (c) => (c < 0 ? 1 : 0));
    const dominant = () => ['species', 'culture', 'religion'].map((key) => human.dominant(1, key));
    assert.deepEqual(dominant(), [-1, -1, -1]);
    human.add(1, 0, 3, 2, 50);
    human.add(1, 1, -2, 1, 30);
    human.add(1, 1, -2, 4, 20);
    // 同一文化分两种信仰，不能只取最大的联合组。
    assert.deepEqual(dominant(), [0, -2, 2]);
    human.move(1, 2, 1, -2, 4, 1);
    assert.deepEqual(dominant(), [0, 3, 2]);
    human.adjust(1, 1, -2, 4, 2);
    assert.deepEqual(dominant(), [1, -2, 2]);
    human.convert(1, 'religion', 1, 1, 4);
    assert.deepEqual(dominant(), [1, -2, 1]);
    assert.equal(human.total(1), 101);
});

test('超大人口减员后的并列按当前各组人数判定，不受此前的累计误差影响', () => {
    const human = self.HumanPopulation.create(1, (c) => c);
    human.add(1, 3, 3, 4, Number.MAX_SAFE_INTEGER);
    human.add(1, 1, 1, 1, 2);
    human.adjust(1, 3, 3, 4, 2 - Number.MAX_SAFE_INTEGER);
    assert.equal(human.dominant(1, 'culture'), 1);
});

function migrationFixture() {
    const human = self.HumanPopulation.create(4, () => 0);
    const log = [],
        effects = [],
        routes = [];
    const owner = [-1, 0, 0, 0, 0];
    const ctx = {
        G: {
            HumanRules: {
                combine(species, culture, religion) {
                    effects.push([species, culture, religion]);
                    return { birthRate: 0, deathRate: 0 };
                },
                multiplier: (v) => 1 + v
            },
            HumanAnchors: {
                migration(s, _R, a, b, _edge, def, rights) {
                    routes.push([a, b, s, def, !!rights]);
                    const preferred = s === 0 && a === 1 ? 3 : 4;
                    const cost = (b === preferred ? 10 : 100) + (rights ? 3 : 0) + (def?.cost ?? 0);
                    return { viable: true, cost, days: cost, risk: 0, reason: '陆路' };
                }
            }
        },
        RPol: { off: [0, 0, 2, 4, 4, 4], nbr: [3, 4, 3, 4], eid: [0, 0, 0, 0], edges: [{ km: 5 }] },
        owner,
        nR: 4,
        human,
        species: [0, 1],
        RELS: ['信仰'],
        effectiveCulture: () => null,
        habitat: [
            [0, 0, 0, 1, 1],
            [0, 0, 0, 1, 1]
        ],
        carryOf: () => 50000,
        migrationRoutes: new Map(),
        humanMigration: log,
        geoClimatePol: { frontier() {}, dryDistance: () => 0, pull: () => 0, flight: () => 0, collapse: [] },
        allocateFoodPol: () => ({ foodDemand: [0, 0, 0, 0, 0], foodAvailable: [0, 0, 0, 0, 0] }),
        applyPlagues() {},
        peoples: { advance() {} },
        sync() {},
        opt: {},
        supplyPol: null,
        geoSummaryPol: null,
        disasterPressurePol: null,
        unrest: [],
        famine: [],
        cityIn: [[], [], [], [], []],
        firstWinter: null,
        lastHumanTick: 0,
        lastFood: null,
        humanMs: { food: 0, population: 0 },
        births: 0,
        deaths: 0,
        migrated: 0
    };
    // 使用推演中的效果合并与完整的人口步，仅固定外部地理、粮账和移动成本。
    const code = source('parts/polity/08-body.ts');
    const effectsCode = code.slice(code.indexOf('const bundles ='), code.indexOf('function regionEffects('));
    const stepCode = code.slice(code.indexOf('const migrationMinimum ='), code.indexOf('function creole('));
    const step = vm.runInNewContext(compile(effectsCode + stepCode) + '\nstepHuman', ctx);
    return { human, step, ctx, owner, log, effects, routes };
}

test('迁徙按出发地、种族和文化共用行程，国界和当轮气候变化独立生效', () => {
    const { human, step, ctx, owner, log, effects, routes } = migrationFixture();
    // 同地不同信仰两组、同地不同种族、同种族不同出发地。
    for (const [r, s, f] of [
        [1, 0, -1],
        [1, 0, 0],
        [1, 1, -1],
        [2, 0, 0]
    ])
        human.add(r, s, -1, f, 10000);
    let dry = 0;
    ctx.geoClimatePol.dryDistance = () => dry;
    step(10);
    assert.equal(routes.length, 6, '同一出发地同种族的两个信仰组共用两条道路');
    assert.deepEqual(effects, [
        [0, null, null],
        [0, null, '信仰'],
        [1, null, null]
    ]);
    assert.deepEqual(log.map((m) => [m.from, m.species, m.to]).sort(), [
        [1, 0, 3],
        [1, 0, 3],
        [1, 1, 4],
        [2, 0, 4]
    ]);
    owner[3] = 1;
    dry = 100;
    step(20);
    assert.equal(routes.length, 9, '只新增通往 3 的三条越境路线');
    assert.equal(log.find((m) => m.year === 20 && m.to === 3).costDays, 13 * 1.35);
    dry = 0;
    step(25);
    assert.equal(log.find((m) => m.year === 25 && m.to === 3).costDays, 13, '复湿后不沿用枯水加价');
    owner[3] = 0;
    step(30);
    assert.equal(routes.length, 9);
    assert.equal(log.find((m) => m.year === 30 && m.to === 3).costDays, 10);
    const def = { cost: 2 };
    human.convert(1, 'culture', 0, 1);
    ctx.effectiveCulture = (r, c) => (r === 1 && c === 0 ? def : null);
    step(40);
    assert.equal(routes.length, 11);
    assert.equal(log.find((m) => m.year === 40 && m.to === 3).costDays, 12);
    assert.deepEqual(effects.slice(-2), [
        [0, def, null],
        [0, def, '信仰']
    ]);
    ctx.RELS.push('新教派');
    human.convert(1, 'religion', 1, 1, 0);
    step(50);
    assert.equal(routes.length, 11, '教派分立不改变常年行程');
    assert.deepEqual(effects.at(-1), [0, def, '新教派']);
});

test('全部改宗合并连续来源组，迁走再加入的联合组排在末尾', () => {
    const human = self.HumanPopulation.create(2, () => 0);
    for (const [c, r, n] of [
        [4, 1, 10],
        [3, 2, 30],
        [4, 2, 20],
        [5, 3, 40]
    ])
        human.add(1, 0, c, r, n);
    assert.equal(human.convert(1, 'religion', 2, 1), 50);
    const order = () => Array.from(human.view(1), (g) => [g.culture, g.religion, g.population]);
    assert.deepEqual(order(), [
        [3, 2, 30],
        [4, 2, 30],
        [5, 2, 40]
    ]);
    human.move(1, 2, 0, 4, 2, 30);
    human.move(2, 1, 0, 4, 2, 30);
    assert.deepEqual(order(), [
        [3, 2, 30],
        [5, 2, 40],
        [4, 2, 30]
    ]);
    assert.equal(human.convert(1, 'culture', 6, 1), 100);
    assert.deepEqual(order(), [[6, 2, 100]]);
    assert.deepEqual(Array.from(human.snapshot(20).offsets), [0, 0, 1, 1]);
});

test('孤立聚落的多个微型组同轮消失，不跳过前移的组', () => {
    const { human, step, ctx } = migrationFixture();
    for (let i = 0; i < 3; i++) human.add(1, 0, -1, i, 1);
    ctx.cityIn[1] = [0];
    ctx.CPol = { cities: [{}] };
    ctx.alivePol = () => true;
    ctx.famine[1] = ctx.unrest[1] = 1;
    ctx.allocateFoodPol = () => ({ foodDemand: [0, 3, 0, 0, 0], foodAvailable: [0, 0, 0, 0, 0] });
    for (let year = 1; year <= 24; year++) step(year);
    assert.equal(human.groupCount(1), 3);
    step(25);
    assert.equal(human.total(1), 0);
    assert.equal(ctx.deaths, 3);
});

test('同规模同路径的迁徙按原组序保留前四条，白灾迁出另记，人口账包含全部组', () => {
    const { human, step, ctx, log } = migrationFixture();
    ctx.RELS = Array.from({ length: 6 }, (_, i) => '信仰' + i);
    for (const faith of [5, 2, 0, 4, 3, 1]) human.add(1, 0, -1, faith, 1000);
    human.add(2, 0, -1, 0, 800);
    ctx.geoClimatePol.flight = (from) => (from === 2 ? 0.5 : 0);
    ctx.geoClimatePol.blizzardCause = () => ({ eventId: 'storm' });
    const events = [];
    ctx.ev = (_year, kind, e) => events.push([kind, e.population]);
    step(10);
    assert.equal(human.total(3), 42);
    assert.equal(human.total(4), 6);
    assert.equal(ctx.migrated, 48);
    assert.equal(log[0].reason, '白灾避荒');
    assert.deepEqual(events, [['pastureFlight', log[0].displaced]]);
    assert.deepEqual(
        log.slice(1).map((m) => m.religion),
        [5, 2, 0, 4]
    );
});

test('越冬目的地独立于普通迁徙得分，跨轮枯水加价按当期气候计算', () => {
    const { human, step, ctx, log } = migrationFixture();
    human.add(1, 0, -1, 0, 1000);
    ctx.habitat[0][1] = 1;
    ctx.RPol.weight = [0, 1, 1, 1, 1];
    ctx.capK = [];
    ctx.bigCity = () => -1;
    ctx.CPol = { cities: [] };
    ctx.opt.magic = {
        start() {},
        winter: () => ({ city: 0, r: 1, rate: 0.02, moved: 0, destinations: new Map() }),
        recordWinter() {}
    };
    ctx.geoClimatePol.dryDistance = () => 100;
    step(1);
    assert.equal(log[0].reason, '冰缘越冬');
    assert.equal(log[0].costDays, 13.5);
    assert.equal(human.total(3), 20);
    ctx.geoClimatePol.dryDistance = () => 0;
    step(2);
    assert.equal(log[1].costDays, 10);
});
