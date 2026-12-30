'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');
loadEngine();

// 1、3 为两国都城，2 为矿区。矿点、人口、技术和通路一次只动一个条件。
function fixture(key = 'iron', sea = false, items, reserveClasses = [5], arid = 0) {
    const R = {
        nR: 3,
        off: [0, 0, 1, 3, 4],
        nbr: [2, 1, 3, 2],
        eid: [0, 0, 1, 1],
        edges: [
            { a: 1, b: 2, km: 96, sea },
            { a: 2, b: 3, km: 60, arid }
        ]
    };
    const each = (value) => reserveClasses.map(() => value);
    const d = {
        count: reserveClasses.length,
        regionId: each(2),
        resource: each(Geology.resources.indexOf(key)),
        origin: each(0),
        depthClass: each(0),
        grade: each(255),
        reserveClass: reserveClasses,
        extractionRisk: each(0),
        waterNeed: each(255),
        fuelNeed: each(255),
        materialKind: each(0)
    };
    const geo = {
        identity: { seed: 47, magicEnabled: false },
        deposits: d,
        regionSummary: {
            regionCount: 3,
            dominantRock: [0, 0, 1, 0],
            secondaryRock: [0, 0, 2, 0],
            gwWellAccess: [0, 0, 1, 0],
            irrigationRel: [0, 0, 0, 0],
            charcoalPotential: [0, 0, 1, 0]
        }
    };
    const market = HumanEconomy.strategicResources(geo, R, items);
    const states = [{ cap: 1 }, { cap: 3 }],
        owner = [-1, 0, 0, 1],
        stages = [0, 4, 4, 4],
        stress = [0, 0, 0, 0],
        famine = [0, 0, 0, 0];
    const lanes = [],
        // 满工矿点年产 1250；按当前矿产人均单位折算，两片合计对应未扣运损供应强度为 1 的人口规模。
        oreScale = 2 / ResourceRules.oreUnits(1000),
        pop = [0, 312500 * oreScale, 312500 * oreScale, 312500 * oreScale];
    function tick(year = 10, war = false, terminal = false, roadYear, elapsedYears = 0) {
        return market.update(
            year,
            states,
            owner,
            stages,
            (r) => pop[r],
            stress,
            famine,
            lanes,
            () => war,
            terminal,
            roadYear,
            undefined,
            undefined,
            elapsedYears
        );
    }
    return { d, geo, market, states, owner, stages, stress, famine, lanes, pop, tick };
}

function ore(id, edit = {}) {
    return {
        id,
        annualYield: 25,
        pricing: 'manual',
        anchorValue: 1,
        yieldRate: 100,
        rarity: 0,
        // 这组矿权对照以整个矿床为基准，不受默认开发份额调整影响。
        sources: [{ ...ResourceRules.source('vein'), mineral: 'iron', share: 100, ...edit }]
    };
}

test('矿床逐期开采，跨期耗尽按实际年均量限产，反复查看终年不会扣减储量', () => {
    const { tick, market, d, owner } = fixture('iron', false, [{ ...ore('meteor'), yieldRate: 500 }]);
    const first = tick(0, false, true, undefined, 10);
    assert.equal(first.stocks.meteor.initial[2], 2000000);
    assert.equal(first.stocks.meteor.remaining[2], 2000000);
    assert.equal(first.stocks.meteor.quantity[2], 6250);
    assert.ok(first.flows.length);
    for (let y = 10; y < 310; y += 10) tick(y, false, false, undefined, 10);
    // 历史抽样之间也扣减。易主不重置，运输和出口损耗不能另扣地下存量。
    owner[2] = 1;
    const quote = tick(310, true, true);
    assert.equal(quote.stocks.meteor.remaining[2], 62500);
    assert.equal(quote.production[2].meteor, 6250);
    assert.deepEqual(tick(310, true, true).stocks, quote.stocks);
    const last = tick(310, true, true, undefined, 15);
    assert.equal(last.stocks.meteor.quantity[2], 62500 / 15);
    assert.equal(last.production[2].meteor, 62500 / 15);
    assert.equal(last.stocks.meteor.remaining[2], 62500);
    const exhausted = tick(325, false, true);
    assert.equal(exhausted.stocks.meteor.remaining[2], 0);
    assert.equal(exhausted.stocks.meteor.quantity[2], 0);
    assert.equal(exhausted.production[2], undefined);
    assert.equal(exhausted.flows.length, 0);
    assert.equal(market.founding(2, 8, 0), 1);
    assert.equal(market.opportunity(0, 2), undefined);
    assert.equal(d.reserveClass[0], 5);
    assert.equal(first.stocks.meteor.remaining[2], 2000000);
});

test('自定义同矿双商品按原矿权分储量，跨时代只调年产，停采和余年各自记账', () => {
    const fast = {
        ...ore('azure'),
        eraRates: { 5: 0, 6: 500 },
        sources: [ore('a', { share: 50 }).sources[0], ore('b', { share: 25 }).sources[0]]
    };
    const { tick } = fixture('iron', false, [fast, ore('amber', { share: 25 })]);
    const before = tick(3490, true, true, undefined, 10);
    assert.equal(before.stocks.azure.initial[2], 1500000);
    assert.equal(before.stocks.amber.initial[2], 500000);
    assert.equal(before.stocks.azure.quantity[2], 0);
    assert.equal(before.stocks.amber.quantity[2], 312.5);
    for (let y = 3500; y < 3810; y += 10) tick(y, true, false, undefined, 10);
    const end = tick(3810, true, true, undefined, 15);
    assert.equal(end.stocks.azure.remaining[2], 46875);
    assert.equal(end.stocks.azure.quantity[2], 3125);
    const after = tick(3825, true, true);
    assert.equal(after.stocks.azure.remaining[2], 0);
    assert.equal(after.stocks.amber.remaining[2], 500000 - 335 * 312.5);
    assert.deepEqual({ ...after.production[2] }, { amber: 312.5 });
});

test('未开发和隔绝矿床保留实物量，全零份额按商品均分', () => {
    const closed = fixture('iron', false, [ore('a', { share: 0 }), ore('b', { share: 0 })]);
    const report = closed.tick(10, false, true, undefined, 10);
    assert.equal(report.stocks.a.remaining[2], 1000000);
    assert.equal(report.stocks.b.remaining[2], 1000000);
    assert.equal(report.stocks.a.quantity[2], 0);
    const isolated = fixture('iron', true, [ore('custom')]);
    isolated.tick(10, false, false, undefined, 10);
    assert.equal(isolated.tick(20, false, true).stocks.custom.remaining[2], 2000000);
});

test('同区不同矿床独立消耗，浅小矿耗尽后不再挤占大矿劳动力', () => {
    const { tick, pop } = fixture('iron', false, [ore('metal')], [1, 5]);
    pop[2] = 2500;
    const opening = tick(0, true, true).stocks.metal;
    assert.equal(opening.initial[2], 60000 + 2000000);
    assert.ok(Math.abs(opening.quantity[2] - 625 * (1 + Math.sqrt(1 / 5))) < 1e-9);
    for (let y = 0; y < 220; y += 10) tick(y, true, false, undefined, 10);
    const after = tick(220, true, true).stocks.metal;
    assert.equal(after.remaining[2], 2000000 - 625 * 220);
    assert.equal(after.quantity[2], 1250);
});

test('矿床只采一次，按实际匹配的商品分配，出口扣除运输损耗，封锁后只保留国内供应', () => {
    const k = Geology.resources.indexOf('iron');
    const source = fixture('iron', false, [
        ore('steel'),
        ore('alloy', { mineral: '', share: 50 }),
        ore('wrong', { rock: '3' })
    ]);
    assert.equal(source.tick(), undefined);
    const report = source.tick(20, false, true);
    assert.deepEqual([...report.owner], [-1, 0, 0, 1]);
    const [home, away] = [report.markets[0], report.markets[1]];
    const open = fixture('iron', false, [ore('steel')]).tick(20, false, true);
    assert.equal(open.markets[0].domestic[k], home.domestic[k]);
    assert.equal(open.markets[1].imported[k], away.imported[k]);
    assert.equal(home.domestic[k], home.demand[k]);
    assert.ok(away.imported[k] > 0);
    assert.equal(away.demand[k], 0.75);
    assert.equal(home.products.wrong, undefined);
    for (const m of [home, away]) {
        assert.ok(Math.abs(m.products.steel[k] - 2 * m.products.alloy[k]) < 1e-10);
        assert.ok(Math.abs(m.products.steel[k] + m.products.alloy[k] - m.domestic[k] - m.imported[k]) < 1e-10);
    }
    assert.deepEqual(away.importedProducts.steel, away.products.steel);
    const blocked = source.tick(30, true, true);
    assert.equal(blocked.markets[1].imported[k], 0);
    const seller = source.pop[1] + source.pop[2],
        buyer = source.pop[3];
    assert.ok((blocked.markets[0].domestic[k] - home.domestic[k]) * seller > away.imported[k] * buyer);
    assert.equal(blocked.markets[0].exportedProducts, undefined);
    assert.equal(away.exportedProducts, undefined);
    assert.deepEqual(Object.keys(home.exportedProducts).sort(), ['alloy', 'steel']);
    for (const id of ['steel', 'alloy']) {
        const sent = home.exportedProducts[id][k];
        const received = away.importedProducts[id][k];
        const flow = report.flows.find((f) => f.good === id);
        assert.ok(Math.abs(sent * seller - flow.sent * buyer) < 1e-10);
        assert.equal(received, flow.received);
        assert.ok(flow.sent > flow.received);
        // 按发出量还原出口国贸易前库存，进口国只扣净到货。两地分别与封锁时的供应对照。
        assert.ok(Math.abs(home.products[id][k] + sent - blocked.markets[0].products[id][k]) < 1e-10);
        assert.equal(away.products[id][k] - received, blocked.markets[1].products[id]?.[k] ?? 0);
    }
    const half = fixture('iron', false, [ore('steel', { share: 50 })]).tick(30, true, true);
    assert.equal(half.markets[0].domestic[k], blocked.markets[0].domestic[k] / 2);
});

test('矿运 • 新开沙漠短路不应排挤石材原本可用的水路，普通陆路仍可优先', () => {
    const stone = {
        ...ResourceRules.defaults().find((item) => item.id === 'stone'),
        eraRates: {},
        sources: [{ ...ResourceRules.source('vein'), mineral: 'stone', share: 100 }]
    };
    function routes(arid) {
        const f = fixture('stone', false, [stone], [5], arid);
        const port = { founded: 1 };
        f.lanes.push({ a: 1, b: 3, days: 45, lane: 'sea0', oneWay: true, start: port, end: port, year: 1 });
        return [Infinity, 0].map((date) => f.tick(50, false, true, [0, date]).flows);
    }
    const [sea, desert] = routes(.6);
    assert.ok(sea.length === 1 && sea[0].mode === 'sea' && sea[0].received > 0);
    assert.deepEqual(desert, sea);
    const [, plain] = routes(0);
    assert.ok(plain.length === 1 && plain[0].mode === 'road' && plain[0].received > sea[0].received);
});

test('先留足国内矿需，小国仅进口缺口并按运损反算出货，无人或未通路不交易', () => {
    const k = Geology.resources.indexOf('iron');
    const low = fixture('iron', false, [{ ...ore('steel'), yieldRate: 75 }]).tick(10, false, true);
    assert.ok(low.markets[0].domestic[k] > 0 && low.markets[0].domestic[k] < low.markets[0].demand[k]);
    assert.equal(low.flows.length, 0);
    const source = fixture('iron', false, [ore('steel')]);
    const oreScale = 2 / ResourceRules.oreUnits(1000);
    source.pop[3] = 62500 * oreScale;
    const roads = [1, 20];
    assert.equal(source.tick(10, false, true, roads).flows.length, 0);
    const report = source.tick(20, false, true, roads);
    const [home, away] = [report.markets[0], report.markets[1]];
    assert.ok(home.domestic[k] > home.demand[k]);
    assert.ok(Math.abs(away.imported[k] - away.demand[k]) < 1e-10);
    const [flow] = report.flows;
    assert.ok(Math.abs(flow.sent - flow.received * (1 + flow.days / 44)) < 1e-10);
    assert.ok(Math.abs(flow.sent - 10 * home.exportedProducts.steel[k]) < 1e-10);
    source.pop[3] = 0;
    assert.equal(source.tick(30, false, true, roads).flows.length, 0);
});

test('两邻国同缺矿时先补近邻，远邻只分剩余出口量', () => {
    const { owner, states, pop, tick } = fixture('iron', false, [ore('steel')]);
    const k = Geology.resources.indexOf('iron');
    // 三地各为一国。2 号矿区到 3 号邻国为 60 km，到 1 号邻国为 96 km。
    states[0].cap = 2;
    states.push({ cap: 1 });
    owner[1] = 2;
    const oreScale = 2 / ResourceRules.oreUnits(1000);
    pop[2] = 625000 * oreScale;
    pop[1] = pop[3] = 125000 * oreScale;
    const report = tick(20, false, true);
    const [home, near, far] = [report.markets[0], report.markets[1], report.markets[2]];
    assert.deepEqual(
        report.flows.map((f) => f.to),
        [3, 1]
    );
    assert.ok(Math.abs(near.imported[k] - near.demand[k]) < 1e-10);
    assert.ok(far.imported[k] > 0 && far.imported[k] < far.demand[k]);
    assert.equal(home.domestic[k], home.demand[k]);
    const sent = report.flows.reduce((sum, f) => sum + pop[f.to] * f.sent, 0);
    assert.ok(Math.abs(sent - pop[2] * home.exportedProducts.steel[k]) < 1e-10 * pop[2]);
});

test('飞地向都城运矿的单向航线不能反向调矿出口，港口直送也须方向正确', () => {
    const { lanes, tick } = fixture('iron', true, [ore('steel')]);
    const lane = { year: 1, start: { founded: 1 }, end: { founded: 1 }, a: 2, b: 1, daysAt: () => 3, oneWay: true };
    lanes.push(lane);
    const closed = tick(10, false, true);
    assert.ok(closed.markets[0].products.steel);
    assert.equal(closed.owner[2], -1);
    assert.equal(closed.flows.length, 0);
    lanes.push({ ...lane, a: 3, b: 1 });
    assert.equal(tick(20, false, true).flows.length, 0);
    lanes.push({ ...lane, a: 1, b: 3 });
    const [flow] = tick(30, false, true).flows;
    assert.deepEqual([flow.from, flow.to, flow.mode], [1, 3, 'sea']);
});

test('同一矿床按矿权分摊后各自增产，出产率或稀有度令本地断供时保留市场需求', () => {
    const k = Geology.resources.indexOf('iron');
    const markets = (items, war = true) => fixture('iron', false, items).tick(20, war, true).markets;
    const baseline = markets([ore('steel')])[0].domestic[k];
    const shared = markets([{ ...ore('steel'), yieldRate: 300 }, ore('alloy')])[0];
    assert.ok(baseline > 0);
    assert.ok(Math.abs(shared.products.steel[k] - 1.5 * baseline) < 1e-10);
    assert.ok(Math.abs(shared.products.alloy[k] - 0.5 * baseline) < 1e-10);
    assert.ok(markets([{ ...ore('steel'), yieldRate: 200 }], false)[1].imported[k] > 0);
    for (const patch of [{ rarity: 100 }, { yieldRate: 0 }]) {
        const result = markets([{ ...ore('steel'), ...patch }], false);
        assert.equal(result[0].domestic[k], 0);
        assert.equal(result[1].imported[k], 0);
        assert.equal(result[1].demand[k], 0.75);
    }
});

test('关闭开采来源、技术未到、无矿和矿路中断分别影响市场需求与可达供给', () => {
    const k = Geology.resources.indexOf('iron');
    for (const items of [[], [ore('metal', { share: 0 })], [ore('metal', { chance: 0 })]]) {
        const disabled = fixture('iron', false, items);
        const result = disabled.tick(10, false, true);
        assert.equal(disabled.market.founding(2, 8, 0), 1);
        assert.equal(disabled.market.opportunity(1, 2), undefined);
        assert.equal(result.markets[0].demand[k], 0);
        assert.equal(result.markets[0].domestic[k], 0);
        assert.equal(result.markets[1].imported[k], 0);
    }
    const isolated = fixture('iron', true, [ore('metal')]);
    isolated.stages[3] = 3;
    const closed = isolated.tick(10, false, true);
    assert.equal(closed.markets[0].demand[k], 0.75);
    assert.equal(closed.markets[1].demand[k], 0);
    assert.equal(closed.owner[2], -1);
    assert.equal(closed.markets[0].domestic[k], 0);
    const other = fixture('copper', false, [ore('metal')]).tick(10, false, true);
    assert.equal(other.markets[0].demand[k], 0.75);
    assert.equal(other.markets[0].domestic[k], 0);
});

test('自定义矿随历史扣减，终年人口账本只记录一次可达市场，产品合计与各矿种净供应一致', () => {
    const resourceLibraries = ResourceRules.defaults().map((item) =>
        item.id === 'copper' ? { ...item, id: 'ocean_blue', label: '星蓝矿', yieldRate: 200 } : item
    );
    const w = generate(602423356, 3, { resourceLibraries, countries: 16, endYear: 1803 });
    const { Pol, R } = w.Hc;
    const { owner, markets, stocks, production } = Pol.human.economy.mineralMarket;
    assert.ok(stocks.ocean_blue.remaining.some((q, r) => q < stocks.ocean_blue.initial[r]));
    assert.ok(
        Pol.polities.some((p) =>
            p.resourceStocks?.some((s) => s.year < 1803 && s.rows.some((row) => row.id === 'ocean_blue' && row.quantity > 0))
        )
    );
    for (const [id, stock] of Object.entries(stocks)) {
        for (let r = 1; r <= R.nR; r++) {
            assert.ok(stock.remaining[r] >= 0 && stock.remaining[r] <= stock.initial[r]);
            assert.ok(stock.quantity[r] <= stock.remaining[r]);
            assert.equal(stock.quantity[r], production[r]?.[id] ?? 0);
        }
    }
    assert.equal(owner.length, R.nR + 1);
    assert.ok(owner.some((p) => p >= 0));
    for (let r = 1; r <= R.nR; r++) if (owner[r] >= 0) assert.equal(owner[r], Pol.end.owner[r]);
    for (const m of Object.values(markets)) {
        for (let k = 0; k < Geology.resources.length; k++) {
            const total = Object.values(m.products).reduce((n, v) => n + v[k], 0);
            const imports = Object.values(m.importedProducts).reduce((n, v) => n + v[k], 0);
            assert.ok(Math.abs(total - m.domestic[k] - m.imported[k]) < 1e-8);
            assert.ok(Math.abs(imports - m.imported[k]) < 1e-8);
        }
    }
});

test('矿藏受当地技术、井深、工料与魔法条件约束，建国权重不借用后世技术', () => {
    const { d, geo, market, stages, tick, states } = fixture('oil');
    tick();
    assert.equal(states[0].minerals, undefined);
    assert.equal(market.founding(2, 4, 0), 1);
    assert.ok(market.founding(2, 8, 0) > 1);
    assert.equal(market.opportunity(1, 2), undefined);
    stages.fill(8);
    tick(20);
    assert.equal(states[0].minerals[0][1], 1 << Geology.resources.indexOf('oil'));
    d.resource[0] = Geology.resources.indexOf('iron');
    d.depthClass[0] = 2;
    assert.equal(Geology.extractable(geo, 0, 7, 1), 0);
    assert.ok(Geology.extractable(geo, 0, 8, 1) > 0);
    d.resource[0] = Geology.resources.indexOf('mana');
    d.materialKind[0] = 4;
    assert.equal(Geology.extractable(geo, 0, 8, 1), 0);
    geo.identity.magicEnabled = true;
    assert.ok(Geology.extractable(geo, 0, 8, 1) > 0);
    d.materialKind[0] = 5;
    assert.equal(Geology.extractable(geo, 0, 8, 1), 0);
});

test('铜锡合炼、硝硫配伍有原料短板；前工业阶段不提前得到火药和油气', () => {
    const boost = HumanEconomy.armament;
    assert.equal(boost({ copper: 1 }), 0);
    assert.ok(boost({ copper: 1, tin: 0.6 }) > 0);
    assert.equal(boost({ nitrate: 1 }), 0);
    assert.ok(boost({ nitrate: 0.6, sulfur: 1 }) > 0);
    assert.equal(boost({ iron: 1, coal: 1, oil: 1, precious: 1, nitrate: 1, sulfur: 1, mana: 1 }), 0.09);
    for (const [key, stage] of [
        ['sulfur', 7],
        ['nitrate', 7],
        ['oil', 8]
    ]) {
        const { geo } = fixture(key);
        assert.equal(Geology.extractable(geo, 0, stage - 1, 1), 0);
        assert.ok(Geology.extractable(geo, 0, stage, 1) > 0);
    }
});

test('矿权易手与封锁改变两国军备和矿区吸引力；缺水、灾损与无人采矿阻断供应', () => {
    const { market, owner, states, tick, stress, famine, pop } = fixture();
    tick();
    const exporterEquipment = market.equipment[1];
    const traded = market.equipment[3];
    assert.ok(traded > 0 && traded < market.equipment[1]);
    assert.ok(states[1].minerals[0][2]);
    assert.equal(market.opportunity(0, 2), undefined);
    const interest = market.opportunity(1, 2)?.score ?? 0;
    tick(20);
    assert.equal(states[1].minerals.length, 1);
    tick(30, true);
    assert.equal(market.equipment[3], 0);
    assert.ok(market.opportunity(1, 2).score > interest);
    assert.equal(market.opportunity(1, 2).key, 'iron');
    const full = market.equipment[1];
    assert.equal(exporterEquipment, full, '卖掉余量不应削弱本国满额装备');
    famine[2] = 1;
    tick(40, true);
    assert.ok(market.equipment[1] < full);
    famine[2] = 0;
    owner[2] = 1;
    tick(50, true);
    assert.equal(market.equipment[1], 0);
    assert.ok(market.equipment[3] > 0);
    assert.ok(market.capacity(1, 3) > 0);
    stress[2] = 1;
    tick(60, true);
    assert.equal(market.equipment[3], 0);
    stress[2] = 0;
    pop[2] = 0;
    tick(70, true);
    assert.equal(market.equipment[3], 0);
});

test('隔海飞地不能直接运矿，逆向航路、未开港、港毁和封航均不可用', () => {
    const { market, lanes, tick } = fixture('iron', true);
    const start = { founded: 15 },
        end = { founded: 12 };
    const lane = { year: 10, start, end, a: 1, b: 2, daysAt: () => 3, oneWay: true };
    lanes.push(lane);
    tick(20);
    assert.equal(market.equipment[1], 0);
    lane.a = 2;
    lane.b = 1;
    tick(14);
    assert.equal(market.equipment[1], 0);
    tick(20);
    assert.ok(market.equipment[1] > 0);
    end.ruined = 25;
    tick(25);
    assert.equal(market.equipment[1], 0);
    end.ruined = null;
    lane.daysAt = () => Infinity;
    tick(30);
    assert.equal(market.equipment[1], 0);
});

test('真实世界中战役目标可追溯到目标区矿床，供给按年份入档，前期不借未来石油', () => {
    const w = generate(602423356, 2, { countries: 16, endYear: 1803 });
    const { Pol } = w.Hc,
        d = w.Geo.deposits;
    const fought = Pol.military.campaigns.filter((c) => c.resourceGoal);
    assert.ok(fought.length);
    for (const c of fought) {
        assert.ok(c.battle && ['city', 'border'].includes(c.objective));
        assert.ok(d.regionId.some((r, i) => r === c.target && Geology.resources[d.resource[i]] === c.resourceGoal));
    }
    const records = Pol.polities.flatMap((q) => q.minerals || []);
    assert.ok(records.some((a) => a[2]) && records.some((a) => a[3]));
    assert.ok(records.every((a) => !((a[1] | a[2]) & (1 << Geology.resources.indexOf('oil')))));
    for (const q of Pol.polities)
        if (q.minerals) assert.ok(q.minerals.every((e, i, rows) => !i || e[0] > rows[i - 1][0]));
    assert.ok(w.Cv.countries.some((k) => k.minerals));
    for (const k of w.Cv.countries) assert.deepEqual(k.minerals, Pol.polities[k.fromHistory].minerals?.at(-1));
});

test('只禁跨境矿产互市，保持矿表、地形与国内开采，历史结算能独立改变', () => {
    const run = () => generate(602434069, 2, { countries: 16, endYear: 2103 });
    const normal = run(),
        build = HumanEconomy.strategicResources;
    let closed;
    try {
        HumanEconomy.strategicResources = (...args) => {
            const network = build(...args),
                update = network.update;
            network.update = (year, states, owner, stages, pop, stress, famine, lanes, embargo, ...transport) =>
                update(year, states, owner, stages, pop, stress, famine, lanes, () => true, ...transport);
            return network;
        };
        closed = run();
    } finally {
        HumanEconomy.strategicResources = build;
    }
    assert.deepEqual(normal.Geo.deposits, closed.Geo.deposits);
    assert.deepEqual(normal.Hc.R.center, closed.Hc.R.center);
    const records = (w) => w.Hc.Pol.polities.flatMap((q) => q.minerals || []);
    assert.ok(records(normal).some((x) => x[2]));
    assert.ok(records(closed).some((x) => x[1]) && records(closed).every((x) => !x[2]));
    const a = normal.Hc.Pol,
        b = closed.Hc.Pol;
    assert.notEqual(a.human.ledger.migrated, b.human.ledger.migrated);
    // 禁运可以改变同一场战役的装备和损失，而两条历史的战役总数仍可相同。
    const forces = (pol) =>
        pol.military.campaigns.flatMap((c) => (c.forces ? [c.forces.attacker, c.forces.defender] : []));
    const equipment = (pol) => forces(pol).map((f) => f.equipment);
    const casualties = (pol) => forces(pol).reduce((total, f) => total + f.deaths.combat, 0);
    assert.notDeepEqual(equipment(a), equipment(b));
    assert.notEqual(casualties(a), casualties(b));
    for (const e of a.campaignEvents.filter((e) => e.mine)) {
        const c = a.military.campaigns.find((c) => c.id === e.mine.campaign);
        assert.equal(c.resourceGoal, e.mine.key);
        assert.equal(c.target, e.mine.r);
        assert.ok(e.text.includes(Geology.names[e.mine.key]));
    }
});

test('矿业的开发份额与世界年份相乘，停采后需求和下一时代的矿权都保留', () => {
    const k = Geology.resources.indexOf('iron');
    const share = ResourceRules.source('vein').share;
    assert.ok(share > 0 && share < 100);
    const full = fixture('iron', false, [ore('steel')]).tick(3200, true, true).markets[0].domestic[k];
    const mine = { ...ore('steel', { share }), eraRates: { 5: 0, 6: 50, 8: 120 } };
    const sample = fixture('iron', false, [mine]);
    const market = (y) => sample.tick(y, true, true).markets[0];
    const early = market(3200);
    assert.equal(early.domestic[k], 0);
    assert.ok(early.demand[k] > 0);
    for (const [year, factor] of [
        [3500, 0.5],
        [4450, 1],
        [4780, 1.2]
    ]) {
        assert.ok(Math.abs(market(year).domestic[k] - ((full * share) / 100) * factor) < 1e-10);
    }
});

test('采冶 • 同区两种商品共用已备妥的炉料，晚期技术不能凭空补足燃料或水', () => {
    const items = [ore('left'), ore('right')];
    const { market, states, owner, pop, stress, famine, lanes } = fixture('iron', false, items);
    const quote = (available, water = 1) => {
        const frame = {
            cfg: { resourceLibraries: items },
            population: pop,
            period: { water: { productionRel: [0, 0, water, 0] } },
            furnace: [0, 0, available, 0]
        };
        return market.update(
            4500, states, owner, [0, 8, 8, 8], (r) => pop[r], stress, famine, lanes,
            () => true, true, undefined, undefined, frame
        );
    };
    const empty = quote(0);
    const needed = empty.fuelDemand[2];
    assert.ok(needed > 0);
    const half = quote(needed / 2), full = quote(needed);
    const output = (q) => q.production[2].left + q.production[2].right;
    assert.ok(output(empty) < output(half) && output(half) < output(full));
    assert.equal(output(full), output(quote(2 * needed)));
    assert.equal(needed, output(full) / ResourceRules.baseYield);
    assert.equal(quote(needed, 0).production[2], undefined);
    assert.equal(half.production[2].left, half.production[2].right);
    assert.deepEqual(empty.stocks.left.remaining, full.stocks.left.remaining);
});
