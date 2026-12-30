'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers/geo-run.cjs').loadEngine();

const catalog = ResourceRules.defaults();
const item = (id) => catalog.find((x) => x.id === id);
// 按 100% 时代倍率建立固定余量的调运样本，避免将技术差异算作运输损耗。
const referenceWater = { ...item('freshwater'), eraRates: {} };
// 常规跨海/陆运样本（用于验证通用商贸不变量；淡水本身实行短途陆运特设）。
const referenceCargo = { ...referenceWater, id: 'fabric', label: '织布', annualYield: 10, anchorValue: 2, needs: { clothing: 100 } };
const road = { from: 1, to: 2, mode: 'road', edge: 0, days: 4 };
const sea = { from: 1, to: 3, mode: 'sea', edge: -1, lane: 'sea1', days: 10 };
function near(a, b) {
    assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b);
}

// 一区终年有水，二区引水不足，三区无水，人口各一千。需求分为用水、医药等项目。
function districts(goods = [referenceWater]) {
    const input = {
        coldestMonthT: 12,
        irrigationRel: 0,
        riverWetMask: 0,
        floodplainShare: 0.15,
        arableSlopeShare: 0.8,
        primevalForest: 0.2,
        pasturePotential: 0.6,
        winterForage: 0.3,
        openTerrainShare: 0.45,
        waterSpacingKm: 80,
        gwWellAccess: 0,
        saltConcentration: 0,
        dominantRock: 2,
        secondaryRock: 1,
        growingSeasonMask: 4095,
        wetSeasonMask: 4095,
        gddBase5: 5000,
        iceMonthMask: 0,
        marineFishPotential: 0,
        portCount: 0
    };
    const summary = { regionCount: 3, ...Object.fromEntries(Object.entries(input).map(([k, v]) => [k, [0, v, v, v]])) };
    summary.irrigationRel = [0, 1, 0.5, 0];
    const geo = { regionSummary: summary, identity: { seed: 27, endYear: 1803 } };
    const cfg = { speciesLibraries: HumanRules.SPECIES, resourceLibraries: ResourceRules.validateAll(goods) };
    const population = [0, 1000, 1000, 1000],
        economy = { foodDemand: population, foodAfterFort: population, foodImport: [0, 0, 0, 0] };
    const snapshots = [{ offsets: [0, 0, 1, 2, 3], population: [1000, 1000, 1000] }];
    const world = { Geo: geo, cfg, Hc: { Pol: { human: { economy, snapshots } } } };
    const settle = (routes) => (economy.goodsTrade = ResourceBalance.trade({ geo, cfg, population, economy, routes }));
    const read = (r, id = 'water', layer = 'needs') => ResourceBalance.detail(world, r, layer, id);
    return { world, economy, settle, read };
}
test('跨国调运 • 出产率调节本地供给及可出口量，稀有度限制产地但不抹除需求', () => {
    const market = (patch) => districts([{ ...referenceCargo, ...patch }]);
    const normal = market({});
    const double = market({ yieldRate: 200 });
    near(double.read(1, 'clothing').supply, 2 * normal.read(1, 'clothing').supply);
    assert.ok(double.settle([sea])[0].sent > normal.settle([sea])[0].sent);
    for (const patch of [{ rarity: 100 }, { yieldRate: 0 }]) {
        const dry = market(patch);
        near(dry.read(1, 'clothing').supply, 0);
        near(dry.read(1, 'clothing').demand, 8);
        assert.deepEqual(dry.settle([sea]), []);
    }
});

test('年度资源账 • 同一实物单价对供需和贸易双方有效，单价不会增加运力或凭空产出', () => {
    const cargo = { ...referenceCargo, annualYield: 20, anchorValue: 0.2 };
    const base = districts([referenceCargo]);
    const { read, settle } = districts([cargo]);
    near(read(1, 'clothing').supply, 2 * base.read(1, 'clothing').supply);
    near(read(1, 'clothing').supplyValue, read(1, 'clothing').supply * 0.2);
    near(read(3, 'clothing').demandValue, read(3, 'clothing').demand * 0.2);
    const flows = settle([sea]);
    const frame = { owners: Int32Array.of(-1, 0, 0, 1), food: [], goods: flows, minerals: [] };
    const [sale] = TradeAtlas.settle(frame, [cargo]);
    near(sale.value, ResourceRules.value(read(3, 'clothing').goodsImport, 0.2));
    near(sale.value + sale.loss, ResourceRules.value(read(1, 'clothing').goodsExport, 0.2));
    near(read(3, 'clothing').shortageValue, ResourceRules.value(read(3, 'clothing').demand - read(3, 'clothing').met, 0.2));
    near(flows[0].sent, districts([{ ...cargo, anchorValue: 5 }]).settle([sea])[0].sent);
});

test('矿产 • 矿物强度按进口市场可达人口折算一次，进口和运输损耗使用同一单位', () => {
    const market = { owner: [-1, 0, 1, 1, -1], flows: [{ ...road, good: 'iron', sent: 1, received: 0.75 }] };
    const [record] = ResourceBalance.mineralShipments(market, [0, 500, 1000, 2000, 1000]);
    const reachableUnits = ResourceRules.oreUnits(3000);
    near(record.sent, reachableUnits);
    near(record.received, reachableUnits * 0.75);
    near(market.flows[0].received, 0.75);
});

test('粮运 • 高产稻区形成可调运余粮，无灌溉区不增产，单一产品停产仍有其他口粮', () => {
    const { world } = districts([item('rice')]);
    const factors = (patch) =>
        ResourceRules.foodFactors(world.Geo, [{ ...item('rice'), ...patch }], world.cfg.speciesLibraries);
    assert.equal(factors({}), undefined);
    const scarce = factors({ rarity: 100 });
    assert.ok(scarce.total[1] > 0 && scarce.total[1] < 1);
    assert.deepEqual(factors({ yieldRate: 0 }), scarce);
    const rich = factors({ yieldRate: 200 });
    assert.ok(rich.total[1] > rich.total[2] && rich.total[2] > 1);
    near(rich.total[3], 1);
    const harvest = (foodFactors) =>
        HumanEconomy.allocate({
            R: { nR: 3, edges: [{ a: 1, b: 3, km: 80, rough: 0 }], weight: [0, 1, 1, 1] },
            human: { total: () => 100, view: () => [{ species: 0, population: 100 }] },
            species: [{ foodNeed: 1 }],
            popTotal: 300,
            stage: [0, 0, 0, 0],
            potentialAt: (r) => (r === 3 ? 90 : 100),
            foodFactors,
            effectsAt: () => HumanRules.effects(null),
            trade: { owner: [-1, 0, 0, 1], roadYear: [1], roadSpeed: 80, embargo: () => false },
            year: 100
        });
    assert.deepEqual(harvest().flows, []);
    const result = harvest(rich);
    assert.ok(result.foodProduction[1] > 100);
    assert.ok(result.foodImport[3] > 0);
});

test('跨国调运 • 全部出口只用本区余量，路线按距离分配，到货扣除损耗并更新 A10', () => {
    const tight = districts([{ ...referenceCargo, annualYield: 12 }]);
    const ta = tight.read(1, 'clothing'),
        tb = tight.read(2, 'clothing'),
        tc = tight.read(3, 'clothing');
    near(ta.supply - ta.demand, 4);
    near(tb.demand - tb.supply, 2);
    near(tc.supply, 0);
    const shortRoad = { ...road, days: 2 };
    const flows = tight.settle([sea, shortRoad]);
    assert.deepEqual(flows, tight.settle([shortRoad, sea]));
    assert.deepEqual(
        flows.map((x) => [x.good, x.need, x.mode]),
        [
            ['fabric', 'clothing', 'road'],
            ['fabric', 'clothing', 'sea']
        ]
    );
    const [land, ship] = flows;
    assert.equal(ship.lane, 'sea1');
    near(land.sent + ship.sent, 4);
    for (const x of flows) assert.ok(x.received > 0 && x.received < x.sent);
    near(ta.supply - tight.read(1, 'clothing').supply, 4);
    near(tight.read(1, 'clothing').met, ta.met);
    near(tight.read(1, 'clothing').goodsExport, 4);
    near(tight.read(2, 'clothing').met - tb.met, land.received);
    near(tight.read(3, 'clothing').supply - tc.supply, ship.received);
    near(tight.read(2, 'fabric', 'goods').goodsImport, land.received);
    near(tight.read(3, '', 'needs').goodsImport, ship.received);
    assert.deepEqual(tight.settle([]), []);
    assert.deepEqual(tight.read(1, 'clothing'), ta);
    assert.deepEqual(tight.read(2, 'clothing'), tb);
    assert.deepEqual(
        tight.settle([
            { ...shortRoad, from: 2, to: 1 },
            { ...shortRoad, days: Infinity }
        ]),
        []
    );
    // 淡水短途特设：允许 ≤ 4.5 天短途陆路引水，禁止跨海与长途陆运。
    const waterTest = districts([referenceWater]);
    const waterFlows = waterTest.settle([sea, road, { ...road, to: 3, days: 8 }]);
    assert.equal(waterFlows.length, 1);
    assert.deepEqual([waterFlows[0].good, waterFlows[0].mode, waterFlows[0].to], ['freshwater', 'road', 2]);
});

test('贸易修正 • 各用途中实际到货只加一次，出口扣发出量，切换三态不串色', () => {
    const { world, settle, read } = districts();
    world.cfg.speciesLibraries = [];
    const color = (phase, r = 2) => ResourceBalance.paint(world, 'needs', 'water', phase)(r);
    const before = color('before');
    const neutral = [231, 228, 216];
    assert.deepEqual(color('impact'), neutral);
    const [land] = settle([road]);
    const pre = ResourceBalance.detail(world, 2, 'needs', 'water', 'before');
    const post = read(2);
    near(pre.goodsImport, 0);
    near(pre.met, 12.5);
    near(post.met, pre.met + land.received);
    near(post.comparison.before, pre.met / pre.demand);
    near(post.comparison.after, post.met / post.demand);
    assert.deepEqual(pre.comparison, post.comparison);
    near(ResourceBalance.detail(world, 1, 'goods', 'freshwater', 'before').supply, read(1).supply + land.sent);
    const after = color('after');
    assert.notDeepEqual(after, before);
    assert.ok(color('impact')[0] < neutral[0]);
    assert.deepEqual(color('impact', 1), neutral);
    assert.deepEqual(color('impact', 3), neutral);
    // 贸易影响标注和着色必须取自同一份账，只标有变化的地区。
    world.P = { W: 6 };
    world.Hc.R = { nR: 3, center: [0, 0, 1, 2], cells: [0, 1, 1, 1] };
    world.Hc.regionF = [1, 1, 2, 2, 3, 3, 1, 1, 2, 2, 3, 3];
    const marks = DistributionLabels.zones(world, {
        topic: 'resources',
        balanceLayer: 'needs',
        distributionIds: ['water'],
        balanceTrade: 'impact'
    });
    assert.equal(marks.length, 1);
    assert.equal(marks[0].x, 2.5);
    assert.ok(marks[0].name.startsWith('+'));
    assert.ok(Math.abs(marks[0].value - (post.comparison.after - post.comparison.before) * 100) < 0.0001);
    assert.deepEqual(color('before'), before);
    assert.deepEqual(color(), after);
    assert.equal(ResourceBalance.paint(world, 'needs', 'food', 'impact')(0), undefined);
    settle([]);
    assert.deepEqual(color('impact'), neutral);
    assert.deepEqual(color(), before);
});

test('贸易修正 • 专用矿产使用锁定的市场账，出口还原发出量，进口仅扣实收量', () => {
    const U = ResourceRules.oreUnits(1000);
    const { world, economy } = districts([item('coal')]);
    const amounts = (n) => Geology.resources.map((key) => (key === 'coal' ? n : 0));
    const table = (stock, incoming, outgoing) => ({
        products: { coal: amounts(stock) },
        demand: amounts(1),
        importedProducts: { coal: amounts(incoming) },
        exportedProducts: { coal: amounts(outgoing) }
    });
    economy.mineralMarket = { owner: [-1, 0, 1, 2], markets: [table(0.6, 0, 0.4), table(0.3, 0.3, 0), table(0, 0, 0)] };
    const coal = (r, phase) => ResourceBalance.detail(world, r, 'goods', 'coal', phase);
    near(coal(1, 'before').supply, U);
    near(coal(1, 'after').supply, 0.6 * U);
    near(coal(2, 'before').supply, 0);
    near(coal(2, 'after').supply, 0.3 * U);
    near(coal(2, 'impact').comparison.after, 0.3);
    const paint = ResourceBalance.paint(world, 'goods', 'coal', 'impact');
    assert.deepEqual(paint(1), [184, 88, 66]);
    assert.deepEqual(paint(2), [25, 131, 125]);
    assert.deepEqual(paint(3), [231, 228, 216]);
});

test('跨国调运 • 需求倍率改变进口规模，口粮只计实际粮账，进口不再转口', () => {
    const { settle, read, economy, world } = districts([referenceCargo, item('wheat')]);
    economy.needFactors = { clothing: [1, 1, 0.7, 1], food: [1, 5, 2, 3] };
    const before = ResourceBalance.paint(world, 'needs', 'clothing')(2);
    near(read(2, 'clothing').needFactor, 0.7);
    near(read(2, 'clothing').demand, 5.6);
    near(read(2, 'food').demand, 30);
    const flows = settle([road, { ...sea, from: 2 }]);
    assert.equal(flows.length, 1);
    near(flows[0].received, 0.6);
    near(read(2, 'clothing').demand, read(2, 'clothing').met);
    assert.notDeepEqual(before, ResourceBalance.paint(world, 'needs', 'clothing')(2));
    economy.needFactors.clothing[1] = 1.5;
    assert.deepEqual(settle([road]), []);
    near(read(1, 'clothing').demand, 12);
});

test('跨国调运 • 多用途物品按用途分摊，不重复结算粮食与纯矿物', () => {
    const good = {
        ...referenceWater,
        id: 'dew',
        label: '凝露',
        annualYield: 50,
        needs: { health: 1, luxury: 1, food: 1 }
    };
    const { settle, read } = districts([good, item('iron')]);
    const market = read(1, 'dew', 'goods');
    const flows = settle([sea]);
    assert.deepEqual(
        flows.map((x) => x.need),
        ['health', 'luxury']
    );
    for (const flow of flows) {
        assert.equal(flow.good, 'dew');
        near(read(3, flow.need).goodsImport, flow.received);
    }
    const seller = read(1, 'dew', 'goods'),
        buyer = read(3, 'dew', 'goods');
    near(seller.goodsExport, market.supply - seller.supply);
    near(buyer.goodsImport, flows[0].received + flows[1].received);
    near(read(3, 'food').goodsImport, 0);
    near(read(3, 'iron', 'goods').goodsImport, 0);
});

test('跨国调运 • 零产地区保留工具和营建缺口，任一合适的替代品均可补缺，不能再出口应急消耗', () => {
    const timber = {
        ...referenceWater,
        id: 'timber',
        annualYield: 22,
        needs: { tools: 50, housing: 80, food: 1 },
        emergency: { food: 10 }
    };
    const idle = { ...referenceWater, id: 'other', yieldRate: 0, needs: { tools: 100, housing: 100 } };
    const { read, settle } = districts([timber, idle]);
    near(read(3, 'tools').demand, 7);
    near(read(3, 'housing').demand, 10);
    near(read(3, 'tools').met + read(3, 'housing').met, 0);
    near(read(1, 'food').met, 2.2);
    const deliveries = settle([sea, { ...sea, lane: 'second' }]);
    assert.equal(deliveries.length, 2);
    near(
        deliveries.reduce((n, flow) => n + flow.sent, 0),
        22 - 17 - 2.2
    );
    for (const flow of deliveries) {
        assert.equal(flow.good, 'timber');
        assert.ok(flow.received > 0 && flow.received < flow.sent);
        near(read(3, flow.need).met, flow.received);
    }
    near(read(3, 'tools').demand + read(3, 'housing').demand, 17);
    near(read(1, 'timber', 'goods').supply, 19.2);
    near(read(1, 'timber', 'goods').met, 19.2);
    const surplus = districts([{ ...timber, annualYield: 70 }, idle]);
    surplus.economy.needFactors = { tools: [1, 1, 1, 0.5], housing: [1, 1, 1, 0] };
    surplus.settle([sea]);
    near(surplus.read(3, 'tools').met, 3.5);
    near(surplus.read(3, 'tools').demand, 3.5);
});
// 中间区恰好自给，物品只能由一区产出，按线路直接交给三区，不能在二区复制或转卖。
function corridor(product, owner, edges, routesAtSea = []) {
    const { world, economy, read } = districts([product]);
    const population = economy.foodDemand;
    const food = HumanEconomy.allocate({
        R: { nR: 3, weight: [0, 1, 1, 1], edges },
        human: { total: () => 1000, view: () => [{ species: 0, population: 1000 }] },
        species: [{ foodNeed: 1 }],
        popTotal: 3000,
        stage: [0, 0, 0, 0],
        potentialAt: () => 1000,
        effectsAt: () => HumanRules.effects(null),
        trade: { owner, roadYear: edges.map(() => 1), roadSpeed: 80, embargo: () => false, capture: true },
        routesAtSea,
        year: 1803
    });
    const frame = TradeAtlas.record(world.Geo, world.cfg, 1803, owner, population, food, {}, undefined, population);
    economy.goodsTrade = frame.goods;
    economy.trade = { frames: [frame], links: food.links, domesticLinks: food.domesticLinks };
    return { flows: frame.goods, rows: TradeAtlas.settle(frame, [product]), read };
}

test('通商 • 国内两段调运与跨境集散均记真实产销区，接驳路运力只用一次', () => {
    const fabric = { ...referenceCargo, annualYield: 16 };
    const first = { a: 1, b: 2, km: 12, oneWay: true };
    const last = { a: 2, b: 3, km: 12, oneWay: true };
    const home = [-1, 0, 0, 0], abroad = [-1, 0, 0, 1];
    const domestic = corridor(fabric, home, [first, last]);
    assert.equal(domestic.rows.length, 0);
    assert.equal(domestic.flows.length, 1);
    const [f] = domestic.flows;
    assert.deepEqual([f.from, f.to], [1, 3]);
    assert.ok(f.sent > f.received && f.received > 0);
    near(domestic.read(1, 'clothing').supply, 16 - f.sent);
    near(domestic.read(2, 'clothing').supply, 8);
    near(domestic.read(3, 'clothing').met, f.received);
    for (const owner of [home, abroad]) {
        assert.deepEqual(corridor(fabric, owner, [last]).flows, []);
        assert.deepEqual(corridor(fabric, owner, [{ ...first, a: 2, b: 1 }, last]).flows, []);
        const twice = corridor(fabric, owner, [first, last, last]);
        near(twice.flows.reduce((n, lot) => n + lot.sent, 0), f.sent);
        near(twice.read(3, 'clothing').met, f.received);
    }
    assert.deepEqual(corridor(fabric, [-1, -1, -1, -1], [first, last]).flows, []);
    assert.equal(corridor(fabric, abroad, [first, last]).rows.length, 1);
});

test('通商 • 国内及跨境接驳按逐段货类约束，荒漠禁大宗、河运不冒充引水公路', () => {
    const timber = { ...referenceCargo, id: 'timber', annualYield: 18, anchorValue: .7, needs: { fuel: 100 } };
    const water = { ...referenceWater, annualYield: 44 };
    const first = { a: 1, b: 2, km: 12 }, last = { a: 2, b: 3, km: 12 };
    const river = { a: 1, b: 2, year: 1, lane: 'river0', start: { founded: 1 }, end: { founded: 1 }, oneWay: true, days: 1 };
    for (const owner of [[-1, 0, 0, 0], [-1, 0, 0, 1]]) {
        assert.ok(corridor(timber, owner, [first, last]).read(3, 'fuel').met > 0);
        assert.deepEqual(corridor(timber, owner, [{ ...first, arid: .6 }, last]).flows, []);
        assert.ok(corridor(water, owner, [first, last]).read(3, 'water').met > 0);
        assert.deepEqual(corridor(water, owner, [last], [river]).flows, []);
        // 开通一条更快但该货类走不了的线路，不能抹掉原先可用的线路。
        const dry = { ...first, arid: .6, km: 5 };
        assert.deepEqual(corridor(timber, owner, [first, last, dry]).flows, corridor(timber, owner, [first, last]).flows);
        assert.deepEqual(corridor(water, owner, [first, last], [{ ...river, days: .1 }]).flows,
            corridor(water, owner, [first, last]).flows);
    }
});

test('跨境接驳 • 同一需求的重货过不去，轻货仍能送到腹地且独享可用运力', () => {
    const kit = { ...referenceCargo, id: 'kit', needs: { housing: 100 }, annualYield: 25 };
    const logs = { ...kit, id: 'logs', anchorValue: 0.7 };
    function deliver(goods, days, arid, portDemand = 0) {
        const { world, economy } = districts(goods);
        world.Geo.regionSummary.irrigationRel[2] = 0;
        economy.needFactors = { housing: [1, 1, portDemand, 1] };
        return ResourceBalance.trade({
            geo: world.Geo, cfg: world.cfg, economy, population: economy.foodDemand,
            routes: [road], domesticRoutes: [{ ...road, from: 2, to: 3, edge: 1, days, arid }]
        });
    }
    for (const [days, arid] of [[2, 0.8], [7, 0]]) {
        const allowed = deliver([kit], days, arid);
        assert.equal(allowed.length, 1);
        assert.equal(allowed[0].to, 3);
        assert.deepEqual(deliver([logs], days, arid), []);
        assert.deepEqual(deliver([logs, kit], days, arid), allowed);
        assert.deepEqual(deliver([kit, logs], days, arid), allowed);

        // 口岸本身也缺货时，原木只送口岸。调换资源顺序不能让轻货占去口岸订单后腹地断供。
        const both = deliver([kit, logs], days, arid, 0.1);
        assert.deepEqual(both, deliver([logs, kit], days, arid, 0.1));
        near(both.find(flow => flow.to === 2 && flow.good === 'logs').received, 1);
        assert.ok(both.some(flow => flow.to === 3 && flow.good === 'kit' && flow.received > 0));
    }
    const open = deliver([kit, logs], 2, 0);
    assert.deepEqual(new Set(open.map(flow => flow.good)), new Set(['kit', 'logs']));
    assert.ok(open.every(flow => flow.received > 0 && flow.received < flow.sent));
});

test('通商 • 两国腹地通过口岸调运各类货物，单向路、禁运和通车年对粮食与普通货统一生效', () => {
    const owners = Int32Array.of(-1, 0, 0, 1, 1);
    const edge = (a, b) => ({ a, b, km: 80, rough: 0, oneWay: true });
    const open = [edge(1, 2), edge(2, 3), edge(3, 4)];
    function transport(edges, roadYear = [1, 1, 1], embargo = false, routesAtSea = []) {
        return HumanEconomy.allocate({
            R: { nR: 4, edges, weight: owners.map(() => 1) },
            human: { total: () => 1000, view: () => [{ species: 0, population: 1000 }] },
            species: [{ foodNeed: 1 }],
            popTotal: 4000,
            stage: owners.map(() => 0),
            potentialAt: (r) => [0, 1200, 1000, 1000, 600][r],
            effectsAt: () => HumanRules.effects(null),
            trade: { owner: owners, roadYear, roadSpeed: 80, embargo: () => embargo, capture: true },
            year: 100,
            routesAtSea
        });
    }
    const product = { ...referenceWater, id: 'stock', annualYield: 52, needs: { fuel: 80, housing: 50, tools: 30 } };
    const { world, economy, read } = districts([product]);
    const summary = world.Geo.regionSummary;
    summary.regionCount = 4;
    for (const v of Object.values(summary)) if (Array.isArray(v)) v.push(v[3]);
    // 两个口岸恰好自足。产地和缺口在各自腹地。
    summary.irrigationRel = [0, 1, 0.5, 0.5, 0];
    const population = Float64Array.of(0, 1000, 1000, 1000, 1000);
    const census = world.Hc.Pol.human.snapshots[0];
    census.offsets.push(4);
    census.population.push(1000);
    const settle = (food) => {
        Object.assign(economy, {
            foodDemand: food.foodDemand,
            foodImport: food.foodImport,
            foodAfterFort: food.foodAvailable
        });
        const frame = TradeAtlas.record(
            world.Geo,
            world.cfg,
            100,
            owners,
            population,
            food,
            {},
            undefined,
            food.foodAvailable
        );
        economy.trade = { frames: [frame], links: food.links, domesticLinks: food.domesticLinks };
        economy.goodsTrade = frame.goods;
        return frame.goods;
    };
    for (const cut of [
        transport([edge(2, 1), ...open.slice(1)]),
        transport([...open.slice(0, 2), edge(4, 3)]),
        transport(open, [101, 1, 1]),
        transport(open, [1, 1, 101]),
        transport(open, [1, 1, 1], true)
    ]) {
        assert.deepEqual(cut.flows, []);
        assert.deepEqual(settle(cut), []);
    }
    const seaLane = {
        a: 2,
        b: 3,
        days: 6,
        lane: 'sea4',
        year: 80,
        oneWay: true,
        start: { founded: 10 },
        end: { founded: 5 }
    };
    const onlyFeeders = [open[0], open[2]];
    const port = transport(onlyFeeders, [1, 1], false, [seaLane]);
    for (const food of [transport(open), port]) {
        const flows = settle(food);
        assert.equal(flows.length, 3);
        const expected = food === port ? 'sea' : 'road';
        for (const f of flows) {
            assert.deepEqual([f.from, f.to, f.mode, f.days], [1, 4, expected, food === port ? 8 : 3]);
            assert.ok(f.sent > f.received && f.received > 0);
            near(read(1, f.need).goodsExport, f.sent);
            near(read(4, f.need).goodsImport, f.received);
            near(read(4, f.need).met, f.received);
            near(read(2, f.need).goodsExport + read(3, f.need).goodsImport, 0);
        }
        const rows = TradeAtlas.settle(economy.trade.frames[0], [product]).filter((r) => r.group === 'goods');
        assert.equal(rows.length, 3);
        assert.ok(rows.every((r) => r.from === 0 && r.to === 1 && r.mode === expected));
        TradeAtlas.refresh(world.Geo, world.cfg, economy, population);
        assert.deepEqual(economy.goodsTrade, flows);
    }
    assert.deepEqual(settle(transport(onlyFeeders, [1, 1], false, [{ ...seaLane, year: 101 }])), []);
});

test('跨国矿运 • 开路前无出口，开路后按物品份额记账，港口兴废和禁运影响航线', () => {
    const R = { nR: 2, off: [0, 0, 1, 2], nbr: [2, 1], eid: [0, 0], edges: [{ a: 1, b: 2, km: 140 }] };
    const k = Geology.resources.indexOf('iron');
    const geo = {
        identity: { seed: 27 },
        deposits: {
            count: 1,
            regionId: [1],
            resource: [k],
            origin: [0],
            depthClass: [0],
            grade: [255],
            reserveClass: [5],
            extractionRisk: [0],
            waterNeed: [255],
            fuelNeed: [255],
            materialKind: [0]
        },
        regionSummary: {
            regionCount: 2,
            dominantRock: [0, 1, 0],
            secondaryRock: [0, 2, 0],
            gwWellAccess: [0, 1, 0],
            irrigationRel: [0, 1, 0],
            charcoalPotential: [0, 1, 0]
        }
    };
    // 两种商品合用一座矿，按满产测试真实余量，避免在国内需求尚未满足时断言应当出口。
    const iron = { ...item('iron'), eraRates: {} };
    const market = HumanEconomy.strategicResources(geo, R, [iron, { ...iron, id: 'alloy' }]);
    const states = [{ cap: 1 }, { cap: 2 }],
        lanes = [];
    function at(year, block = false) {
        return market.update(
            year,
            states,
            [-1, 0, 1],
            [0, 4, 4],
            () => 5000,
            [0, 0, 0],
            [0, 0, 0],
            lanes,
            () => block,
            true,
            [100],
            70
        );
    }
    assert.deepEqual(at(99).flows, []);
    const report = at(100);
    assert.equal(report.flows.length, 2);
    for (const x of report.flows) {
        assert.deepEqual([x.mode, x.edge, x.from, x.to], ['road', 0, 1, 2]);
        near(report.markets[1].importedProducts[x.good][k], x.received);
        assert.ok(x.sent > x.received);
    }
    near(report.flows[0].sent, report.flows[1].sent);
    lanes.push({
        a: 1,
        b: 2,
        lane: 'sea0',
        daysAt: () => 4,
        year: 55,
        start: { founded: 10 },
        end: { founded: 60, ruined: 80 }
    });
    assert.deepEqual(at(59).flows, []);
    const seaOnly = at(60);
    assert.equal(seaOnly.flows.length, 2);
    assert.ok(seaOnly.flows.every((f) => f.mode === 'sea' && f.lane === 'sea0'));
    assert.deepEqual(at(80).flows, []);
    assert.deepEqual(at(75, true).flows, []);
    assert.deepEqual(at(100, true).flows, []);
});

test('粮运 • 单一起源只从已传播的产地装运，跨境集散和国内调剂按实到品种记账，停产时代不再冒名出口', () => {
    const rice = item('rice');
    const { world, economy, read } = districts([
        {
            ...rice,
            plant: { ...rice.plant, origin: 'single' },
            eraRates: { 6: 0 },
            sources: rice.sources.map((s) => ({ ...s, chance: 100 }))
        }
    ]);
    const { Geo, cfg } = world;
    Geo.regionSummary.irrigationRel.fill(1);
    cfg.speciesLibraries = [];
    // 三个同样宜种、但稻种尚未互通的地区。货运可由腹地集货经过口岸。
    const R = { newW: [0, 0, 0, 0], off: [0, 0, 0, 0, 0], Heap: HistoryRegions.Heap };
    world.Hc.R = R;
    const arrival = ResourceRules.timing(Geo, cfg.speciesLibraries, 1, { R }, cfg.resourceLibraries).arrivals.get(
        '@plant:rice'
    );
    const home = arrival.indexOf(0);
    assert.ok(home > 0);
    const port = (home % 3) + 1,
        to = 6 - home - port;
    const owners = Int32Array.of(-1, 0, 0, 0);
    owners[to] = 1;
    const population = Float64Array.of(0, 1000, 1000, 1000);
    const route = { ...sea, from: port, to, good: '@food', sent: 110, received: 100 };
    const record = (from, year) => {
        Geo.identity.endYear = year;
        const food = {
            ...economy,
            links: [],
            farmBonus: [0, 0, 0, 0],
            flows: [{ ...route, lots: [{ from, to, sent: 110, received: 100 }] }],
            domestic: [{ from: home, to: port, sent: 40, received: 35 }]
        };
        const frame = TradeAtlas.record(
            Geo,
            cfg,
            year,
            owners,
            population,
            food,
            {},
            undefined,
            economy.foodAfterFort,
            undefined,
            { R, stages: [0, 5, 5, 5] }
        );
        economy.trade = { frames: [frame], links: [] };
        return TradeAtlas.settle(frame, cfg.resourceLibraries);
    };
    economy.foodImport[to] = 100;
    economy.foodImport[port] = 35;
    const [sale] = record(home, 3400);
    assert.equal(sale.good, 'rice');
    near(sale.quantity, 3);
    near(read(to, 'rice', 'goods').foodImport, 3);
    near(read(port, 'rice', 'goods').foodImport, 1.05);
    near(read(to, 'rice', 'goods').supply, 3);
    near(read(port, 'rice', 'goods').supply, 1.05);
    const pre = (r, layer, id) => ResourceBalance.detail(world, r, layer, id, 'before');
    near(pre(to, 'goods', 'rice').foodImport, 0);
    near(pre(port, 'goods', 'rice').foodImport, 1.05);
    near(pre(home, 'goods', 'rice').foodExport, read(home, 'rice', 'goods').foodExport - 3.3);
    near(pre(to, 'needs', 'food').met, read(to, 'food').met - 3);
    near(pre(port, 'needs', 'food').met, read(port, 'food').met);
    // 口岸自身没有稻种。没有可指认的货品时保留原粮账和运损。
    for (const [origin, year] of [
        [port, 3400],
        [home, 3500]
    ]) {
        const [other] = record(origin, year);
        assert.equal(other.good, '@food');
        near(other.quantity, 100);
        near(other.loss, 10);
        near(read(to, 'rice', 'goods').foodImport, 0);
        near(read(to, 'food').foodImport, 3);
    }
});

test('粮运 • 兼用实物按发出量扣库存，不足部分保留生计粮，运损不并入到货', () => {
    const grain = { ...referenceWater, id: 'mixed', annualYield: 1, needs: { food: 100, clothing: 100 } };
    const { world, economy, read } = districts([grain]);
    const food = {
        ...economy,
        links: [],
        flows: [{ ...sea, sent: 100, received: 90, good: '@food' }]
    };
    economy.foodImport[3] = 90;
    const frame = TradeAtlas.record(
        world.Geo,
        world.cfg,
        1803,
        Int32Array.of(-1, 0, 0, 1),
        Float64Array.of(0, 1000, 1000, 1000),
        food,
        {},
        undefined,
        economy.foodAfterFort
    );
    economy.trade = { frames: [frame], links: [] };
    const rows = TradeAtlas.settle(frame, world.cfg.resourceLibraries);
    const product = rows.find((row) => row.good === 'mixed');
    const generic = rows.find((row) => row.good === '@food');
    near(product.quantity, 0.45);
    near(product.quantity + generic.quantity * ResourceBalance.foodPerPerson, 2.7);
    near(read(1, 'mixed', 'goods').supply, 0.5);
    near(read(1, 'mixed', 'goods').foodExport, 0.5);
    near(read(1, 'food').foodExport, 3);
    near(read(3, 'mixed', 'goods').foodImport, 0.45);
    near(read(3, 'food').foodImport, 2.7);
});

test('粮运 • 外运只动用口粮和未分配余额，不挤占兼用物品已承担的本地需求', () => {
    const dual = { ...referenceWater, id: 'dual', annualYield: 8, needs: { food: 50, clothing: 80 } };
    const staple = { ...referenceWater, id: 'staple', annualYield: 40, needs: { food: 100 } };
    const { world, economy, read } = districts([dual, staple]);
    const population = Float64Array.of(0, 1000, 1000, 1000);
    economy.foodProduction = [0, 1400, 1000, 700];
    economy.foodImport[3] = 300;
    const frame = TradeAtlas.record(
        world.Geo,
        world.cfg,
        1803,
        Int32Array.of(-1, 0, 0, 1),
        population,
        { ...economy, links: [], flows: [{ ...sea, sent: 400, received: 300, good: '@food' }] },
        {},
        undefined,
        economy.foodAfterFort
    );
    economy.trade = { frames: [frame], links: [] };
    const clothing = read(1, 'clothing');
    near(clothing.comparison.before, 1);
    near(clothing.comparison.after, 1);
    near(read(1, 'dual', 'goods').foodExport, 0);
    near(read(1, 'dual', 'goods').met, 8);
    near(read(1, 'food').met, 30);
    near(read(1, 'food').foodExport, 12);
    near(read(3, 'food').foodImport, 9);
    near(read(1, 'staple', 'goods').supply + read(1, 'staple', 'goods').foodExport, 40);
});

// 同一矿区、不同矿种和自定义商品。第一国有矿，第二国靠通路进口。
function miningDistrict(key, rate, settled = true, population = [0, 1000, 1000, 0], substitutes = []) {
    const source = item(key).sources.find((s) => s.mineral === key);
    const good = {
        ...item(key),
        id: 'sample',
        label: '当地原料',
        sources: [{ ...source, chance: 100, share: 100 }],
        needs: { housing: 60, tools: 40 },
        yieldRate: rate,
        eraRates: {}
    };
    const { world, economy } = districts([good, ...substitutes]);
    world.Hc.Pol.human.snapshots[0].population = population.slice(1);
    const geo = world.Geo;
    geo.regionSummary.charcoalPotential = [0, 1, 1, 1];
    const k = Geology.resources.indexOf(key);
    geo.deposits = {
        count: 1,
        regionId: [1],
        resource: [k],
        origin: [0],
        depthClass: [0],
        grade: [255],
        reserveClass: [5],
        extractionRisk: [0],
        waterNeed: [0],
        fuelNeed: [0],
        materialKind: [0]
    };
    const R = { nR: 3, off: [0, 0, 1, 2, 2], nbr: [2, 1], eid: [0, 0], edges: [{ a: 1, b: 2, km: 90 }] };
    const network = HumanEconomy.strategicResources(geo, R, world.cfg.resourceLibraries);
    const report = network.update(
        1803,
        [{ cap: 1 }, { cap: 2 }],
        [-1, 0, 1, -1],
        [0, 5, 5, 5],
        (r) => population[r],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [],
        () => false,
        true,
        [100],
        70,
        { cfg: world.cfg, population, economy, settled: () => settled }
    );
    economy.mineralMarket = report;
    return {
        world,
        report,
        k,
        produced: report.production[1]?.sample ?? 0,
        shipments: ResourceBalance.mineralShipments(report, population)
    };
}

test('高价矿出口 • 有替代品须实际供应，停产和数量不足时不能挤走本地用料', () => {
    const alternative = { ...referenceCargo, needs: { tools: 100 } };
    for (const units of [0, 2, 20]) {
        const substitute = { ...alternative, annualYield: units || 25, yieldRate: units ? 100 : 0 };
        const { world, produced, shipments } = miningDistrict('copper', 3, true, undefined, [substitute]);
        assert.ok(world.cfg.resourceLibraries[0].anchorValue >= 2.5);
        near(produced, 15);
        assert.equal(shipments.length, units === 20 ? 1 : 0);
        for (const need of ['housing', 'tools']) {
            const before = ResourceBalance.detail(world, 1, 'needs', need, 'before');
            const after = ResourceBalance.detail(world, 1, 'needs', need, 'after');
            near(after.met, before.met);
        }
    }
});

test('矿运 • 改名的多用途商品先满足国内专用和普通需求，产量不足时不抢民用余料', () => {
    const strategicNeed = 0.75 * ResourceRules.oreUnits(1000);
    for (const key of ['copper', 'iron', 'stone', 'coal']) {
        const limited = miningDistrict(key, 3);
        near(limited.produced, 15);
        assert.equal(limited.shipments.length, 0);
        const { world, report, k, produced, shipments } = miningDistrict(key, 4);
        near(produced, 20);
        assert.equal(shipments.length, 1);
        // 进口国缺口按战略满额 × 运损折算，且绝不超过出口国扣除国内战略与民用(17)后的余量。
        assert.ok(shipments[0].received <= strategicNeed + 1e-8 && shipments[0].received > 0);
        assert.ok(shipments[0].sent <= produced - 17 - strategicNeed + 1e-8);
        assert.ok(shipments[0].sent > shipments[0].received);
        near(produced, report.markets[0].domestic[k] * ResourceRules.oreUnits(1000) + shipments[0].sent);
        for (const need of ['housing', 'tools']) {
            const before = ResourceBalance.detail(world, 1, 'needs', need, 'before');
            const after = ResourceBalance.detail(world, 1, 'needs', need, 'after');
            near(after.met, before.met);
            near(after.met, after.demand);
        }
    }
});
test('实际采矿 • 矿区有矿但缺人不能开工，季节营地低于常住聚落，满工后人口不再放大产量', () => {
    const measure = (p, settled = true) => miningDistrict('copper', 100, settled, [0, p, 1000, 0]).produced;
    near(measure(0), 0);
    assert.ok(measure(500) < measure(1000));
    assert.ok(measure(1000, false) < measure(1000));
    near(measure(2500), measure(250000));
});

test('接驳 • 改短已有路径仍按首次发现顺序调运，不同口岸独立搜索且保留原路段', () => {
    const links = [
        [1, 2, 9], [1, 3, 2], [1, 4, 4], [3, 2, 2], [4, 2, 0], [2, 5, 20], [5, 6, 0.1], [2, 1, 0]
    ].map(([from, to, days], edge) => ({ from, to, days, edge, mode: 'road' }));
    const outbound = ResourceBalance.feederRoads(links, false);
    const inbound = ResourceBalance.feederRoads(links, true);
    const first = outbound(1);
    assert.deepEqual(first.map(s => [s.r, s.days]), [[1, 0], [3, 2], [2, 4], [4, 4], [5, 24]]);
    assert.deepEqual(outbound(5).map(s => s.r), [5, 6]);
    assert.deepEqual(inbound(5).map(s => s.r), [5, 2, 4, 3, 1]);
    for (const path of [outbound(1).at(-1), inbound(5).at(-1)]) {
        assert.equal(path.legs.length, 3);
        assert.equal(path.legs[0], links[1]);
        assert.equal(path.legs[1], links[3]);
        assert.equal(path.legs[2], links[5]);
    }
});
