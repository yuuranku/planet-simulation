'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

const effectsAt = () => HumanRules.effects(null);
const road = (a, b) => ({ a, b, km: 80, rough: 0 });
function grain({
    year = 100,
    owner = [-1, 0, 1],
    edges = [road(1, 2)],
    roadYear = edges.map(() => 100),
    embargo = () => false,
    output = [0, 120, 60],
    routesAtSea = [],
    capture = true
} = {}) {
    return HumanEconomy.allocate({
        R: { nR: owner.length - 1, edges, weight: owner.map(() => 1) },
        human: { total: () => 100, view: () => [{ species: 0, population: 100 }] },
        species: [{ foodNeed: 1 }],
        popTotal: (owner.length - 1) * 100,
        stage: owner.map(() => 0),
        potentialAt: (r) => output[r],
        effectsAt,
        trade: { owner, roadYear, roadSpeed: 80, embargo, capture },
        routesAtSea,
        year
    });
}

test('粮运 • 同产量下物种食量差异会触发真实调粮，混居地区额外需求按人口和阶层计算', () => {
    const owner = [-1, 0, 1];
    const people = (ids) => ids.map((id) => HumanRules.SPECIES.find((s) => s.id === id));
    const human = {
        total: () => 100,
        view: (r) =>
            r === 1
                ? [
                      { species: 0, population: 75 },
                      { species: 1, population: 25 }
                  ]
                : [{ species: 2, population: 100 }]
    };
    const harvest = (species) =>
        HumanEconomy.allocate({
            R: { nR: 2, edges: [road(1, 2)], weight: [0, 1, 1] },
            human,
            species,
            popTotal: 200,
            stage: [0, 0, 0],
            potentialAt: () => 120,
            effectsAt: (_, g) => HumanRules.effects(species[g.species]),
            trade: { owner, roadYear: [1], roadSpeed: 80, embargo: () => false },
            year: 100
        });
    const mix = people(['human', 'dwarf', 'orc']);
    const food = harvest(mix);
    assert.deepEqual(harvest(people(['human', 'dwarf', 'human'])).flows, []);
    assert.equal(food.foodDemand[2], 131.25);
    assert.equal(food.flows.length, 1);
    assert.equal(food.foodAvailable[2], food.foodDemand[2]);
    const factors = TradeAtlas.factors(owner, human, mix, [{ fuel: 1.2 }]);
    assert.ok(Math.abs(factors.fuel[1] - (0.75 + 0.25 * 0.8) * 1.2) < 1e-6);
    assert.equal(factors.military[2], 1.25);
    assert.equal(factors.food, undefined);
});

test('粮运 • 跨境必须有已开通道路，敌对断交，本国仍能邻区调粮', () => {
    const before = grain({ year: 99 });
    assert.deepEqual(before.flows, []);
    assert.equal(before.foodAvailable[2], 60);
    const local = grain({ year: 99, owner: [-1, 0, 0] });
    assert.ok(local.foodImport[2] > 0);
    assert.deepEqual(local.domestic, [{ from: 1, to: 2, sent: local.foodExport[1], received: local.foodImport[2] }]);
    const blocked = grain({ embargo: () => true });
    assert.deepEqual(blocked.links, []);
    assert.deepEqual(blocked.foodImport, before.foodImport);
    const open = grain();
    assert.equal(open.links.length, 2);
    assert.equal(open.flows.length, 1);
    const f = open.flows[0];
    assert.equal(f.mode, 'road');
    assert.equal(f.good, '@food');
    assert.equal(f.edge, 0);
    assert.equal(f.days, 1);
    assert.equal(f.sent, open.foodExport[1]);
    assert.equal(f.received, open.foodImport[2]);
    assert.ok(f.sent > f.received && f.received > 0);
    assert.equal(f.sent - f.received, open.summary.loss);
    assert.ok(open.summary.unmet < before.summary.unmet);
    assert.ok(open.foodAvailable[1] >= open.foodDemand[1]);
    const interim = grain({ capture: false });
    assert.equal(interim.links, undefined);
    assert.deepEqual(interim.flows, open.flows);
    assert.deepEqual(interim.foodAvailable, open.foodAvailable);
});

test('粮运 • 国内有向中转只用自有余粮，不能越过未通车路或无主地', () => {
    const edges = [road(1, 2), road(2, 3)];
    const line = { owner: [-1, 0, 0, 0], output: [0, 120, 100, 60], edges };
    const food = grain(line);
    assert.ok(food.foodImport[3] > 0 && food.foodExport[1] > food.foodImport[3]);
    assert.equal(food.foodAvailable[2], 100);
    assert.deepEqual(food.flows, []);
    assert.deepEqual(food.domestic, [{ from: 1, to: 3, sent: food.foodExport[1], received: food.foodImport[3] }]);
    assert.deepEqual(grain({ ...line, capture: false }).foodAvailable, food.foodAvailable);
    assert.equal(grain({ ...line, roadYear: [99, 101] }).foodImport[3], 0);
    assert.equal(grain({ ...line, owner: [-1, -1, -1, -1] }).foodImport[3], 0);
    assert.equal(grain({ ...line, edges: [{ ...road(2, 1), oneWay: true }, edges[1]] }).foodImport[3], 0);
    const toll = grain({ ...line, edges: [{ ...edges[0], tollLaborHours: 4 }, edges[1]] });
    assert.ok(toll.importedLaborCost[3] > food.importedLaborCost[3]);
});

test('粮运 • 两侧腹地依已通车路集散，出粮、到粮记在实际产销区，重复通道不能突破可运上限', () => {
    const line = {
        owner: [-1, 0, 0, 1, 1],
        output: [0, 120, 100, 100, 60],
        edges: [road(1, 2), road(2, 3), road(3, 4)]
    };
    const connected = grain(line);
    const f = connected.flows[0];
    assert.equal(f.from, 2);
    assert.equal(f.to, 3);
    assert.equal(f.days, 3);
    assert.ok(f.sent > 0 && f.received > 0);
    assert.deepEqual(f.lots, [{ from: 1, to: 4, sent: f.sent, received: f.received }]);
    assert.equal(connected.foodExport[1], f.sent);
    assert.equal(connected.foodImport[4], f.received);
    assert.equal(connected.foodExport[2], 0);
    assert.equal(connected.foodImport[3], 0);
    assert.equal(grain({ ...line, roadYear: [101, 100, 100] }).flows.length, 0);
    assert.equal(grain({ ...line, roadYear: [100, 100, 101] }).flows.length, 0);
    const multiple = grain({ ...line, edges: [...line.edges, road(2, 3)] });
    assert.deepEqual(multiple.foodImport, connected.foodImport);
    const shortage = grain({ ...line, output: [0, 120, 65, 100, 60] });
    assert.deepEqual(shortage.flows, []);
});

test('粮运 • 余粮国的边地有实际缺口才能进口，一国同一期不会买进再卖出', () => {
    const isolated = {
        owner: [-1, 0, 0, 1, 1, 2],
        output: [0, 120, 97, 120, 90, 50],
        edges: [road(1, 4), road(3, 2), road(3, 5)]
    };
    const withShortage = grain(isolated);
    // 第三国短缺最严重，优先得到第二国的粮。第二国一旦出口，不能再从第一国进口。
    assert.deepEqual(
        withShortage.flows.map((f) => [f.from, f.to]),
        [[3, 5]]
    );
    const noShortage = grain({ ...isolated, output: [0, 120, 100, 120, 100, 100] });
    assert.deepEqual(noShortage.flows, []);
    // 只有局部短缺时，优先补缺口较大的第四区，且两国不能互相对倒。
    const border = grain({ ...isolated, output: [0, 120, 97, 120, 90, 100] });
    assert.deepEqual(
        border.flows.map((f) => [f.from, f.to]),
        [[1, 4]]
    );
    assert.equal(border.foodAvailable[4], 100);
    assert.equal(border.foodImport[2], 0);
    assert.ok(border.foodAvailable[1] + border.foodAvailable[2] >= 200);
});

test('粮运 • 普通港随通航年、方向、封冻和港镇存续变化，不需要远古港镇标记', () => {
    const ports = (months) => {
        const h = { settlements: [{}, {}], seaLanes: [{ sa: 0, sb: 1, oneWay: true }] };
        const C = {
            cities: [
                { idx: 0, r: 1, founded: 1 },
                { idx: 1, r: 2, founded: 1, ruined: 120 }
            ],
            lanes: [{ id: 'sea0', kind: 'sea', km: 200, sa: 0, sb: 1, year: 80, forward: 0, reverse: -1 }]
        };
        const geo = {
            geoV: 3,
            transport: {
                arcCount: 1,
                fromRegion: [1],
                toRegion: [2],
                openMonthMask: [months],
                daysByEraSeason: new Float32Array(20).fill(6)
            }
        };
        const tech = { NN: 3, Y: [], ideaA: [], NAV: -1, STEAM: -1 };
        return { edges: [], routesAtSea: HumanEconomy.harborRoutes(h, C, 90, geo, tech, 360) };
    };
    const sea = ports(4095);
    const active = grain(sea);
    assert.equal(active.flows.length, 1);
    assert.equal(active.flows[0].lane, 'sea0');
    assert.equal(active.flows[0].mode, 'sea');
    assert.equal(active.links.length, 1);
    assert.ok(active.flows[0].received > 0);
    assert.equal(grain({ ...sea, year: 79 }).flows.length, 0);
    assert.equal(grain({ ...sea, year: 120 }).flows.length, 0);
    assert.equal(grain({ ...sea, output: [0, 60, 120] }).flows.length, 0);
    assert.equal(grain({ ...sea, embargo: () => true }).flows.length, 0);
    assert.equal(grain(ports(0)).flows.length, 0);
});
