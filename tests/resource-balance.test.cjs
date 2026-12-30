'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/geology.js');
require('../site/engine/core/resource-rules.js');
require('../site/engine/core/resource-balance.js');
require('../site/engine/core/market-workers.js');
const regionalWorkers = require('./helpers/regional-workers.cjs');

const B = ResourceBalance,
    R = ResourceRules;
const builtins = R.defaults();
const item = (id) => builtins.find((x) => x.id === id);
// 自定义样本只借用淡水的取用条件，按 100% 时代倍率核对实物分配。
const referenceWater = { ...item('freshwater'), eraRates: {} };
// 一区有两个族群，二区无人。平原全季有水，取水产量指数为 100，便于核对每一笔分摊。
function world(
    items = [],
    { people = 1000, cold = 10, guards = 0, foodImport = 0, foodAfterFort = people, mineralMarket } = {}
) {
    const values = {
        coldestMonthT: cold,
        irrigationRel: 1,
        riverWetMask: 4095,
        floodplainShare: 0.3,
        arableSlopeShare: 1,
        primevalForest: 0.3,
        forestRegenRate: 0.025,
        pasturePotential: 0.5,
        winterForage: 0.3,
        openTerrainShare: 0.5,
        waterSpacingKm: 12,
        gwWellAccess: 0.7,
        saltConcentration: 0,
        dominantRock: 3,
        secondaryRock: 2,
        growingSeasonMask: 4095,
        wetSeasonMask: 4095,
        gddBase5: 5000,
        iceMonthMask: 0,
        marineFishPotential: 0,
        portCount: 0
    };
    const summary = { regionCount: 2, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, [0, v, 0]])) };
    const economy = {
        foodDemand: [0, people, 0],
        foodAfterFort: [0, foodAfterFort, 0],
        foodImport: [0, foodImport, 0],
        guards: [0, guards, 0],
        mineralMarket
    };
    return {
        Geo: { regionSummary: summary, identity: { seed: 2, endYear: 4000 } },
        cfg: { resourceLibraries: R.validateAll(items), speciesLibraries: HumanRules.SPECIES },
        Hc: {
            Pol: {
                human: { economy, snapshots: [{ offsets: [0, 0, 2, 2], population: [people * 0.6, people * 0.4] }] }
            }
        }
    };
}
const sum = (rows, key) => rows.reduce((s, row) => s + row[key], 0);
function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≠ ' + expected);
}
function conserved(row) {
    for (const k of ['supply', 'demand', 'met', 'foodImport', 'mineralHome', 'mineralImport']) {
        near(sum(row.breakdown, k), row[k]);
    }
    assert.ok(row.met >= 0 && row.met <= Math.min(row.demand, row.supply) + 1e-8);
}
function localOutput(w, product) {
    return R.evaluate(product, {
        region: 1,
        seed: w.Geo.identity.seed,
        summary: w.Geo.regionSummary,
        species: w.cfg.speciesLibraries,
        ...R.timing(w.Geo, w.cfg.speciesLibraries, 1, w.Hc, w.cfg.resourceLibraries)
    }).output;
}
test('供需 • 自定义鹿作为独立资源供食用和制衣，两项合计不超过同一份猎获量', () => {
    const product = {
        ...item('meat'),
        id: 'deer',
        label: '鹿',
        shared: false,
        annualYield: 25,
        needs: { food: 100, clothing: 55 },
        sources: [R.source('woodhunt', 'deer'), R.source('steppe', 'deer'), R.source('alpine', 'deer')]
    };
    const w = world([product]);
    const deer = B.detail(w, 1, 'goods', 'deer');
    const food = B.detail(w, 1, 'needs', 'food');
    const clothing = B.detail(w, 1, 'needs', 'clothing');
    assert.deepEqual(deer.breakdown.map((part) => part.id).sort(), ['clothing', 'food']);
    assert.ok(food.met > 0 && clothing.met > 0);
    near(deer.supply, R.annual(product, localOutput(w, product), deer.population));
    near(food.met + clothing.met, deer.met);
    near(food.supply + clothing.supply, deer.supply);
    for (const row of [deer, food, clothing]) conserved(row);
});
test('供需 • 未单列树种时森林仍出产木材供燃烧，无林地保留真实燃料缺口', () => {
    function localForest(cover) {
        const w = world([item('timber')]);
        delete w.cfg.speciesLibraries;
        w.Geo.regionSummary.primevalForest[1] = cover;
        w.Geo.regionSummary.forestRegenRate[1] = cover * 0.05;
        return w;
    }
    const forest = localForest(0.9);
    const wood = B.detail(forest, 1, 'goods', 'timber');
    const fuel = B.detail(forest, 1, 'needs', 'fuel');
    assert.ok(wood.supply > 0 && fuel.met > 0);
    near(wood.breakdown.find((part) => part.id === 'fuel').met, fuel.met);
    conserved(wood);
    conserved(fuel);
    const bare = localForest(0);
    near(B.detail(bare, 1, 'goods', 'timber').supply, 0);
    const shortage = B.detail(bare, 1, 'needs', 'fuel');
    near(shortage.demand, fuel.demand);
    near(shortage.met, 0);
});
test('供需 • 默认肉与毛皮由同批猎获分别产出，合计只记一份猎获量', () => {
    const meat = item('meat');
    const fur = item('hides');
    assert.deepEqual(meat.sources, fur.sources);
    const w = world([meat, fur]);
    w.cfg.speciesLibraries = HumanRules.SPECIES.filter((species) => species.id === 'deer');
    const catchRate = localOutput(w, meat);
    assert.ok(catchRate > 0);
    near(localOutput(w, fur), catchRate);
    const food = B.detail(w, 1, 'goods', meat.id);
    const hides = B.detail(w, 1, 'goods', fur.id);
    near(food.supply, (catchRate * 17) / 100);
    near(hides.supply, (catchRate * 8) / 100);
    near(food.supply + hides.supply, (catchRate * 25) / 100);
    conserved(food);
    conserved(hides);
});
test('供需 • 自定义物品的多维权重只分一次，需求和物品明细相互对应', () => {
    const custom = { ...referenceWater, id: 'dew', label: '灵露', needs: { water: 3, health: 1 } };
    const w = world([custom]);
    const goods = B.detail(w, 1, 'goods', 'dew');
    const water = B.detail(w, 1, 'needs', 'water');
    const health = B.detail(w, 1, 'needs', 'health');
    assert.equal(goods.population, 1000);
    near(goods.supply, 25);
    near(water.met, 20);
    near(health.met, 4);
    near(goods.met, 24);
    near(water.supply + health.supply, 25);
    near(goods.demand, 20 + 4);
    assert.equal(water.breakdown[0].label, custom.label);
    assert.equal(goods.breakdown.find((x) => x.id === 'water').label, water.label);
    for (const row of [goods, water, health, B.detail(w, 1, 'needs')]) conserved(row);
    assert.ok(health.supply > health.met && water.supply > water.met);
    assert.notDeepEqual(B.paint(w, 'needs', 'water')(1), B.paint(w, 'needs', 'health')(1));
    assert.notDeepEqual(B.paint(w, 'goods', 'dew')(1), B.paint(w, 'needs', 'health')(1));
});
test('供需 • 80 和 50 同时参与正常用途，需求封顶后余额可转用，两种来源也按优先级互补', () => {
    const beam = { ...referenceWater, id: 'wood', annualYield: 8, needs: { fuel: 80, housing: 50 } };
    const w = world([beam]);
    const fuel = B.detail(w, 1, 'needs', 'fuel');
    const housing = B.detail(w, 1, 'needs', 'housing');
    assert.ok(fuel.met > housing.met && housing.met > 0);
    near(fuel.met + housing.met, 8);
    const a = { ...beam, needs: { tools: 80 } };
    const b = { ...beam, id: 'stone', needs: { tools: 50 } };
    const tools = B.detail(world([a, b]), 1, 'needs', 'tools');
    near(tools.met, 7);
    near(tools.breakdown[0].met / tools.breakdown[1].met, 80 / 50);
    const brick = { ...beam, id: 'brick', annualYield: 10, needs: { housing: 50 } };
    const both = world([brick, { ...beam, annualYield: 9 }]);
    near(B.detail(both, 1, 'needs', 'housing').met, 10);
    near(B.detail(both, 1, 'needs', 'fuel').met, 9);
});
test('供需 • 林产的可食部分只在口粮及进口仍有缺口时救急，受实物余额和可食上限双重限制', () => {
    const bundle = {
        ...referenceWater,
        id: 'bundle',
        annualYield: 30,
        needs: { fuel: 80, housing: 50, food: 1 },
        emergency: { food: 10 }
    };
    const grain = { ...referenceWater, id: 'grain', needs: { food: 100 } };
    const forest = world([bundle]);
    const order = { food: [{ from: 1, to: 2, sent: 100, received: 90 }] };
    assert.deepEqual(B.foodBasket(forest.Geo, forest.cfg, order, [0, 1000, 0], forest.Hc.Pol.human.economy), {});
    for (const [annualYield, expected] of [
        [40, 0],
        [28, 2],
        [8, 3]
    ]) {
        const w = world([bundle, { ...grain, annualYield }]);
        const goods = B.detail(w, 1, 'goods', bundle.id);
        near(goods.breakdown.find((x) => x.id === 'food').met, expected);
        near(goods.met, 19 + expected);
        near(goods.supply, 30);
        conserved(goods);
        const food = B.detail(w, 1, 'needs', 'food');
        near(food.demand, 30);
        near(food.met, Math.min(annualYield, 30) + expected);
        conserved(food);
    }
    const imported = world([bundle, grain], { foodImport: 1000 });
    near(B.detail(imported, 1, 'goods', bundle.id).met, 19);
    const famine = world([{ ...bundle, annualYield: 20 }, grain], { foodAfterFort: 0 });
    near(B.detail(famine, 1, 'needs', 'food').met, 1);
    near(B.detail(famine, 1, 'goods', bundle.id).met, 20);
    assert.equal(R.foodFactors(famine.Geo, [{ ...bundle, rarity: 100 }], []), undefined);
    assert.deepEqual(R.validate(JSON.parse(JSON.stringify(bundle))).emergency, bundle.emergency);
    for (const emergency of [{ food: 0 }, { food: 101 }, { food: 2.5 }, { health: 5 }, bundle.needs]) {
        assert.throws(() => R.validate({ ...bundle, emergency }));
    }
});
test('供需 • 满足率在同一区间内连续设色，原分档阈值两侧没有跳色', () => {
    const color = (n) => B.paint(world([item('rice')], { foodAfterFort: n, foodImport: n }), 'needs', 'food')(1);
    assert.notDeepEqual(color(680), color(810));
    for (const ratio of [650, 980, 1050]) {
        const left = color(ratio - 1),
            right = color(ratio + 1);
        assert.ok(left.every((x, k) => Math.abs(x - right[k]) < 1));
    }
});
test('供需 • 无供给仍保留居民需求，寒冷、人口、驻军只改变对应项', () => {
    const base = world();
    const demand = (w, id) => B.detail(w, 1, 'needs', id).demand;
    assert.equal(demand(base), 100);
    const open = B.detail(base, 1, 'needs', 'water');
    assert.equal(open.demand, 20);
    assert.deepEqual(open.breakdown, []);
    assert.equal(open.supply, 0);
    assert.equal(open.met, 0);
    assert.equal(demand(world([], { people: 2000 })), 200);
    const winter = world([], { cold: -20 }),
        fort = world([], { guards: 200 });
    assert.ok(demand(winter, 'clothing') > demand(base, 'clothing'));
    assert.ok(demand(winter, 'fuel') > demand(base, 'fuel'));
    assert.equal(demand(winter, 'water'), demand(base, 'water'));
    assert.equal(demand(fort, 'military') - demand(base, 'military'), 5);
    assert.equal(demand(fort, 'food'), demand(base, 'food'));
});
test('供需 • 进口口粮归入食物明细一次，驻防后可用量限制总供应', () => {
    // 选择有充足收成的样本，检验驻防扣减，不依赖特定版本的农作物适生区。
    const harvest = ['rice', 'wheat'].map((id) => ({ ...item(id), annualYield: 100 }));
    const w = world(harvest, { foodImport: 300, foodAfterFort: 800 });
    const fromFarm = (market, received) => {
        market.Hc.Pol.human.economy.trade = {
            frames: [
                {
                    food: [{ from: 2, to: 1, sent: received * 1.1, received }],
                    foodMix: { 2: [{ good: 'rice', amount: 0.03 }] }
                }
            ]
        };
    };
    fromFarm(w, 300);
    const food = B.detail(w, 1, 'needs', 'food');
    near(food.demand, 30);
    near(food.foodImport, 9);
    near(food.supply, 24);
    near(food.met, 24);
    conserved(food);
    const rice = B.detail(w, 1, 'goods', 'rice');
    const wheat = B.detail(w, 1, 'goods', 'wheat');
    near(rice.foodImport, 9);
    near(wheat.foodImport, 0);
    near(rice.supply + wheat.supply, 24);
    const limited = world([item('rice')], { foodImport: 500, foodAfterFort: 200 });
    fromFarm(limited, 500);
    near(B.detail(limited, 1, 'goods', 'rice').foodImport, 6);
});
test('供需 • 国内与进口矿分账，同矿种多物品不复制市场供需', () => {
    const U = ResourceRules.oreUnits(1000);
    const ore = (n) => Geology.resources.map((k) => (k === 'iron' ? n : 0));
    const market = {
        demand: ore(8),
        products: { iron: ore(4), steel: ore(2) },
        importedProducts: { iron: ore(1), steel: ore(2) }
    };
    const mineralMarket = { owner: [0, 1, 0], markets: [null, market] };
    const steel = { ...item('iron'), id: 'steel', label: '精铁', needs: { tools: 3, military: 1 } };
    const w = world([item('iron'), steel], { mineralMarket });
    const main = B.detail(w, 1, 'needs');
    const iron = B.detail(w, 1, 'goods', 'iron'),
        refined = B.detail(w, 1, 'goods', 'steel');
    for (const row of [main, iron, refined]) conserved(row);
    near(main.mineralHome, 3 * U);
    near(main.mineralImport, 3 * U);
    near(main.supply, 6 * U);
    near(main.demand, 100 + 8 * U);
    near(iron.demand + refined.demand, 8 * U);
    near(iron.supply + refined.supply, 6 * U);
    near(refined.mineralImport, 2 * U);
    near(refined.mineralHome, 0);
    near(refined.breakdown.find((x) => x.id === 'military').supply, 0.5 * U);
    near(B.detail(world([item('iron'), steel], { people: 500, mineralMarket }), 1, 'needs').supply, 3 * U);
});
test('供需 • 柴有余但专用煤不足时，单列无法替代的缺口', () => {
    const U = ResourceRules.oreUnits(1000);
    const ore = (n) => Geology.resources.map((key) => (key === 'coal' ? n : 0));
    const m = { demand: ore(1), products: {}, importedProducts: {} };
    const mineralMarket = { owner: [-1, 0, -1], markets: [m] };
    const wood = { ...referenceWater, id: 'wood', annualYield: 25, needs: { fuel: 80 } };
    const w = world([wood, item('coal')], { mineralMarket });
    const fuel = B.detail(w, 1, 'needs', 'fuel');
    assert.ok(fuel.supply > fuel.demand);
    near(fuel.mineralShortfall, 0.9 * U);
    near(fuel.demand - fuel.met, fuel.mineralShortfall);
    near(B.detail(w, 1, 'goods', 'coal').mineralShortfall, U);
    near(B.detail(w, 1, 'goods', 'wood').mineralShortfall, 0);
});
test('供需 • 石料专用部分不能重复消费，剩余石料能在当地补营建和工具', () => {
    // 按物理实物量折算市场强度（2 / U 对应每千人 2 单位专用需求、16 单位供给）。
    const scale = 2 / ResourceRules.oreUnits(1000);
    const ore = (n) => Geology.resources.map((key) => (key === 'stone' ? n * scale : 0));
    const m = { demand: ore(1), products: { stone: ore(8) }, importedProducts: { stone: ore(2) } };
    const w = world([item('stone')], { mineralMarket: { owner: [0, 1, 0], markets: [null, m] } });
    const stone = B.detail(w, 1, 'goods', 'stone');
    near(stone.supply, 16);
    near(stone.mineralHome, 12);
    near(stone.mineralImport, 4);
    near(stone.met, 16);
    near(B.detail(w, 1, 'needs', 'housing').met, 10 + 2 * 0.85);
    near(B.detail(w, 1, 'needs', 'tools').met, 4 + 2 * 0.15);
    near(B.detail(w, 1, 'needs').demand, 102);
    conserved(stone);
});
test('供需 • 石材或煤的余量能替代已分配的木材，腾出木材补燃料或营建', () => {
    const scale = 2 / ResourceRules.oreUnits(1000);
    for (const [id, use, need, timber] of [
        ['stone', 'housing', 10, 9],
        ['coal', 'fuel', 9, 10]
    ]) {
        const ore = (n) => Geology.resources.map((key) => (key === id ? n * scale : 0));
        // 矿物共 14，其中进口 4、专用需求 2。木材恰够补足另一用途。
        const m = { demand: ore(1), products: { [id]: ore(7) }, importedProducts: { [id]: ore(2) } };
        const mineralMarket = { owner: [-1, 0, -1], markets: [m] };
        const mineral = { ...item(id), needs: { [use]: 50 } };
        const wood = { ...referenceWater, id: 'wood', annualYield: timber, needs: { fuel: 80, housing: 50 } };
        const w = world([wood, mineral], { mineralMarket });
        const stock = B.detail(w, 1, 'goods', id);
        const lumber = B.detail(w, 1, 'goods', wood.id);
        near(stock.mineralHome, 10);
        near(stock.mineralImport, 4);
        near(stock.supply, 14);
        near(stock.met, need + 2);
        near(lumber.supply, timber);
        near(lumber.met, timber);
        near(lumber.breakdown.find((row) => row.id === use).met, 0);
        for (const category of ['fuel', 'housing']) {
            const detail = B.detail(w, 1, 'needs', category);
            near(detail.met, detail.demand);
            conserved(detail);
        }
        conserved(stock);
        conserved(lumber);
        const exports = B.trade({
            geo: w.Geo,
            cfg: w.cfg,
            economy: w.Hc.Pol.human.economy,
            population: [0, 1000, 1000],
            routes: [{ from: 1, to: 2, days: 1, edge: 0, mode: 'road' }]
        });
        assert.deepEqual(exports, []);
    }
});
test('供需 • 总览按所选视图拆分，无人区和未知编号不着色', () => {
    const w = world([item('freshwater')]);
    const goods = B.detail(w, 1, 'goods');
    assert.deepEqual(
        goods.breakdown.map((x) => x.id),
        ['freshwater']
    );
    assert.equal(B.detail(w, 1, 'needs').breakdown.length, R.needs.length);
    for (const layer of ['goods', 'needs']) {
        for (const r of [0, 2, 3]) {
            assert.equal(B.detail(w, r, layer), null);
            assert.equal(B.paint(w, layer)(r), undefined);
        }
        assert.equal(B.detail(w, 1, layer, 'unknown'), null);
        assert.equal(B.paint(w, layer, 'unknown')(1), undefined);
    }
});

test('逐期结算 • 已有的生计粮先抵缺口，只有实粮不足才动用林产品的可食部分', () => {
    const bundle = {
        ...referenceWater,
        id: 'brushwood',
        annualYield: 30,
        needs: { fuel: 80, housing: 50, food: 1 },
        emergency: { food: 10 }
    };
    const grain = { ...referenceWater, id: 'millet', annualYield: 8, needs: { food: 100 } };
    for (const available of [1100, 1000, 950, 550, 0]) {
        const w = world([bundle, grain], { foodAfterFort: available });
        const economy = w.Hc.Pol.human.economy;
        economy.foodProduction = [0, available, 0];
        const supply = B.supply(3);
        const flows = B.trade({ geo: w.Geo, cfg: w.cfg, population: [0, 1000, 0], economy, routes: [], supply });
        assert.equal(flows.length, 0);
        const gap = Math.max(0, 1000 - available);
        const relief = Math.min(gap, 100);
        near(supply.relief[1], relief);
        const food = B.detail(w, 1, 'needs', 'food');
        near(food.demand, 30);
        near(food.met, (1000 - gap + relief) * B.foodPerPerson);
        near(food.supply, (available + relief) * B.foodPerPerson);
        const product = B.detail(w, 1, 'goods', bundle.id);
        near(product.supply, 30);
        near(product.met, 19 + relief * B.foodPerPerson);
        conserved(food);
        conserved(product);
    }
});

test('逐期结算 • 居民用火先于炉料，同一批燃料只扣一次，无产地仍有缺口', () => {
    for (const annualYield of [0, 5, 9, 14, 25]) {
        const wood = { ...referenceWater, id: 'logs', needs: { fuel: 100 }, annualYield: annualYield || 1, yieldRate: annualYield ? 100 : 0 };
        const mineralMarket = { markets: [], owner: [-1, -1, -1], fuelDemand: [0, 10, 0] };
        const w = world([wood], { mineralMarket });
        const economy = w.Hc.Pol.human.economy;
        const supply = B.supply(3);
        B.trade({ geo: w.Geo, cfg: w.cfg, population: [0, 1000, 0], economy, routes: [], supply });
        const fuel = B.detail(w, 1, 'needs', 'fuel');
        near(fuel.demand, 19);
        near(fuel.met, Math.min(19, annualYield));
        assert.ok(Math.abs(supply.fuelGap[1] - Math.max(0, (9 - annualYield) / 9)) < 1e-6);
        near(supply.furnace[1], Math.max(0, Math.min(10, annualYield - 9)));
        near(fuel.met, Math.min(9, annualYield) + supply.furnace[1]);
    }
});

test('迁空区不会从上一轮继承应急口粮、炉料或短缺', () => {
    const w = world([item('freshwater')]);
    const supply = B.supply(3);
    for (const series of Object.values(supply)) series.fill(1);
    B.trade({ geo: w.Geo, cfg: w.cfg, population: [0, 0, 0], economy: w.Hc.Pol.human.economy, routes: [], supply });
    for (const series of Object.values(supply)) assert.deepEqual([...series], [0, 0, 0]);
});

test('地区并行分配 • 分批复用跨期不串账，逐区短缺与跨境发运完全一致', async (t) => {
    let delivered = 0;
    const lanes = regionalWorkers(t, data => {
        if (typeof data === 'number') delivered += data;
    });
    const size = 1249;
    const bundle = { ...referenceWater, id: 'bundle', annualYield: 70, needs: { fuel: 80, housing: 50, food: 1 }, emergency: { food: 10 } };
    const w = world([bundle, referenceWater, item('coal')]);
    const { Geo: geo, cfg, Hc } = w;
    const economy = Hc.Pol.human.economy;
    const array = fn => Float64Array.from({ length: size }, (_, r) => fn(r));
    for (const [key, col] of Object.entries(geo.regionSummary)) {
        if (Array.isArray(col)) geo.regionSummary[key] = array(r => r % 3 ? col[1] : 0);
    }
    geo.regionSummary.regionCount = size - 1;
    const ore = n => Geology.resources.map(id => id === 'coal' ? n : 0);
    economy.mineralMarket = {
        owner: array(r => r % 5 ? 0 : -1),
        markets: [{ demand: ore(1), products: { coal: ore(3) }, importedProducts: {} }],
        fuelDemand: array(r => r % 9)
    };
    const routes = [{ from: 1, to: 3, days: 1, edge: 1, mode: 'road' }, { from: 2, to: 6, days: 2, edge: 2, mode: 'sea' }];
    function simulate() {
        return [11, 4, 2].map(k => {
            const population = array(r => r % k ? 1000 + r : 0);
            economy.foodDemand = population;
            economy.guards = array(r => r % 2);
            economy.foodImport = array(() => 0);
            economy.foodAfterFort = economy.foodProduction = array(r => population[r] * (r % 2 ? 0.8 : 1));
            const supply = B.supply(size);
            const flows = B.trade({ geo, cfg, economy, population, routes, supply });
            return { flows, supply };
        });
    }
    global.crossOriginIsolated = false;
    const expected = simulate();
    assert.ok(expected[0].flows.length > 0);
    assert.ok(expected[0].supply.relief.some(n => n > 0));
    await MarketWorkers.withPool('test', 1632, () => { assert.equal(lanes.size, 0); });
    global.crossOriginIsolated = true;
    await MarketWorkers.withPool('test', 1632, () => {
        assert.equal(lanes.size, MarketWorkers.workerCount(1632));
        assert.deepEqual(simulate(), expected);
    });
    assert.equal(lanes.size, 0);
    const regions = [11, 4, 2].reduce((sum, k) => sum + size - 1 - Math.floor((size - 1) / k), 0);
    assert.equal(delivered, regions);
    // 已接收数批后再中断，整期按原顺序重算，不能累加部分已结算的账目。
    await MarketWorkers.withPool('test', 1632, () => {
        const [worker] = lanes;
        const send = worker.postMessage.bind(worker);
        let batches = 0;
        worker.postMessage = data => {
            if (typeof data === 'number' && ++batches === 2) throw Error('断开地区分配线程');
            send(data);
        };
        assert.deepEqual(simulate(), expected);
        assert.equal(batches, 2);
        assert.equal(lanes.size, 0);
    });
    await assert.rejects(MarketWorkers.withPool('test', 640, () => { throw Error('取消推演'); }), /取消推演/);
    assert.equal(lanes.size, 0);
});

test('地区生产 • 物种抵达当年、年份回退与时代变化都按当前年份重算', (t) => {
    const { Geo: geo, cfg } = world([item('goat')]);
    geo.regionSummary.livestockDiseaseBarrier = new Float32Array(3);
    const [goat] = cfg.resourceLibraries;
    const species = cfg.speciesLibraries.map((s) => (s.id === 'goat' ? { ...s, origin: 'single' } : s));
    const arrivals = new Map([
        ['goat', Float64Array.of(0, 3020)],
        ['cow', Float64Array.of(0, 3090)]
    ]);
    const table = {
        summary: geo.regionSummary,
        seed: geo.identity.seed,
        species,
        fresh: [],
        goods: [{ item: goat, local: goat, fresh: false }],
        time: { stage: 4, year: 3000, arrivals },
        population: Float64Array.of(0, 2000),
        stages: Float64Array.of(0, 4),
        bonus: new Float64Array(2),
        output: new Float64Array(2)
    };
    const fresh = structuredClone(table);
    const scans = t.mock.method(arrivals, 'values');
    const solve = B.productionSolver(table, 0, 1);
    for (const [year, stage, n] of [
        [3000, 4, 1],
        [3010, 4, 1],
        [3020, 4, 2],
        [3021, 4, 2],
        [3022, 5, 3],
        [3100, 5, 4],
        [3700, 5, 5],
        [3018, 5, 6],
        [3020, 5, 7]
    ]) {
        table.stages[1] = fresh.stages[1] = stage;
        solve(year);
        B.productionSolver(fresh, 0, 1)(year);
        assert.equal(table.output[1], fresh.output[1], String(year));
        assert.equal(table.output[1] > 0, year >= 3020);
        assert.equal(scans.mock.callCount(), n);
    }
});

test('列国年产量 • 每期跨核结算与逐区计算完全一致，迁空与重新定居均不带入旧库存', async (t) => {
    const size = 609;
    const vector = (v, T = Float64Array) => new T(size).fill(v);
    const mixed = {
        ...referenceWater, id: 'well_ore', needs: { water: 40, food: 60 }, rarity: 39,
        sources: [...referenceWater.sources, ...item('coal').sources]
    };
    const { Geo: geo, cfg } = world([referenceWater, mixed, item('goat'), item('wheat'), item('coal')]);
    const g = geo.regionSummary;
    for (const [key, col] of Object.entries(g)) if (Array.isArray(col)) g[key] = vector(col[1]);
    g.regionCount = size - 1;
    g.hazardFreq = { drought: vector(0.1, Float32Array) };
    g.resPotential = { coal: vector(0.1, Float32Array) };
    g.drinkingAccess = vector(1, Float32Array);
    g.drinkingFlow = vector(120, Float32Array);
    g.livestockDiseaseBarrier = vector(0);
    cfg.speciesLibraries = cfg.speciesLibraries.map((s) => s.id === 'goat' ? { ...s, origin: 'single' } : s);
    const stock = {
        initial: vector(100), quantity: vector(20), remaining: vector(50), realized: vector(0.6),
        bySource: [vector(0.25), vector(0.75)]
    };
    require('../site/engine/core/history/regions.js');
    const graph = { off: new Int32Array(size + 1), newW: vector(0), Heap: HistoryRegions.Heap };
    const land = { paddy: vector(0.7, Float32Array), rainfed: vector(0.4, Float32Array), forest: vector(0.1, Float32Array) };
    const water = { drinkingFlow: vector(100, Float32Array), moisture: vector(0.5, Float32Array) };
    const stages = vector(2, Int8Array);
    const stocks = { goat: stock };
    const population = vector(2000);
    population[0] = 0;
    const farm = vector(0.25);
    const items = cfg.resourceLibraries;
    const food = Array.from({ length: 300 }, (_, i) => ({ from: i + 1, to: i + 301, sent: 3, received: 2 }));
    function simulate() {
        const results = [];
        for (const [i, year] of [1100, 2200, 3200, 4103].entries()) {
            if (i === 0) cfg.resourceLibraries = items;
            if (i === 3) cfg.resourceLibraries = [...items].reverse();
            population[1] = i === 1 ? 0 : 1550 + i;
            water.drinkingFlow = vector(i === 2 ? 0.000001 : 120, Float32Array);
            land.rainfed.fill(i / 5);
            stock.realized.fill((i + 1) / 5);
            stock.bySource[0] = vector((i + 1) / 6);
            stock.bySource[1].fill((4 - i) / 5);
            stages.fill(i + 1);
            farm.fill(i / 10);
            const input = { R: graph, year, stages, water, land, stocks };
            const finish = B.startPeriod(geo, cfg, input, population, farm);
            const period = finish();
            const annual = Array.from({ length: size - 1 }, (_, r) => Array.from(period.annual(r + 1)));
            const economy = { foodDemand: population, foodAfterFort: population, foodImport: vector(0), farmBonus: farm };
            const record = { food };
            const mix = B.foodBasket(geo, cfg, record, population, economy, period);
            results.push({ annual, mix });
        }
        return results;
    }
    const inputs = [];
    let periods = 0, batches = 0, disconnect = false;
    const lanes = regionalWorkers(t, data => {
        if (data.table) inputs.push(data.table);
        if (typeof data === 'number') batches++;
        if (data.year && ++periods === 2 && disconnect) throw Error('一个线程已接收任务，另一个线程断开');
    });
    global.crossOriginIsolated = true;
    const expected = simulate();
    assert.ok(expected[0].annual[0][0] > 0);
    assert.ok(expected[1].annual[0].every(value => value === 0));
    assert.equal(expected[1].mix[1], undefined);
    assert.ok(expected[2].annual[0][0] > 0 && expected[2].annual[0][0] < expected[0].annual[0][0]);
    const width = 1632;
    await MarketWorkers.withPool('test', width, () => {
        assert.ok(lanes.size >= 2);
        assert.deepEqual(simulate(), expected);
        assert.equal(inputs.length, lanes.size * 2);
        for (const { summary, time } of inputs) {
            const { land, water, stocks, arrivals } = time;
            assert.ok(!('hazardFreq' in summary) && !('resPotential' in summary));
            assert.ok(arrivals.has('goat'));
            for (const col of arrivals.values()) assert.ok(col.buffer instanceof SharedArrayBuffer);
            for (const col of stocks.goat.bySource) assert.ok(col.buffer instanceof SharedArrayBuffer);
            assert.deepEqual(Object.keys(land).sort(), ['paddy', 'rainfed']);
            assert.deepEqual(Object.keys(water), ['drinkingFlow']);
            assert.deepEqual(Object.keys(stocks.goat).sort(), ['bySource', 'realized', 'remaining']);
        }
        assert.equal(periods, lanes.size * 4);
        assert.ok(batches > 0);
    });
    assert.equal(lanes.size, 0);
    const warnings = t.mock.method(console, 'warn', () => {});
    periods = 0;
    disconnect = true;
    await MarketWorkers.withPool('test', width, () => {
        assert.deepEqual(simulate(), expected);
        assert.equal(periods, 2);
        assert.equal(lanes.size, 0);
    });
    disconnect = false;
    await MarketWorkers.withPool('test', width, () => {
        const Shared = global.SharedArrayBuffer;
        global.SharedArrayBuffer = class { constructor() { throw RangeError('无法分配共享列'); } };
        try {
            assert.deepEqual(simulate(), expected);
            assert.equal(lanes.size, 0);
        } finally {
            global.SharedArrayBuffer = Shared;
        }
    });
    // 有些宿主暴露了 Atomics.wait，但运行时不允许阻塞。第一个线程不回包，强制进入等待分支。
    await MarketWorkers.withPool('test', width, () => {
        const [worker] = lanes;
        const send = worker.postMessage.bind(worker);
        worker.postMessage = data => {
            if (data.year === undefined) send(data);
        };
        const wait = t.mock.method(Atomics, 'wait', () => { throw new TypeError('当前宿主不允许阻塞'); });
        try {
            assert.deepEqual(simulate(), expected);
            assert.equal(lanes.size, 0);
            assert.equal(wait.mock.callCount(), 1);
        } finally {
            wait.mock.restore();
        }
    });
    assert.equal(warnings.mock.callCount(), 3);
});

test('矿物报价 • 不同批次先后完成时仍按国家原区序核对余量，失败重算不叠加报价', async (t) => {
    const size = 611;
    const { Geo: geo, cfg } = world([item('stone')]);
    const g = geo.regionSummary;
    for (const [key, column] of Object.entries(g))
        if (Array.isArray(column)) g[key] = new Float64Array(size).fill(column[1]);
    g.regionCount = size - 1;
    // 次序与区号无关，每个区至多出现一次。有空区，各地需求和人口也不同。
    const regions = Array.from({ length: size - 1 }, (_, i) => (i * 137) % (size - 1) + 1);
    const population = Float64Array.from({ length: size }, (_, r) => r % 11 ? 100 + r * 2.91 : 0);
    const housing = Float64Array.from(population, (_, r) => (r % 9) / 7);
    const economy = {
        foodDemand: population, foodAfterFort: population, foodImport: new Float64Array(size), needFactors: { housing }
    };
    const ore = n => Geology.resources.map(key => key === 'stone' ? n / R.oreUnits(1000) : 0);
    function quote() {
        const market = { demand: ore(2), products: { stone: ore(29) }, importedProducts: { stone: ore(1) } };
        const snapshot = { owner: new Int32Array(size), markets: [market] };
        const amounts = B.mineralOffers(geo, { cfg, population, economy }, snapshot, market, regions);
        return { amounts, weights: market.exportWeights };
    }
    let batches = 0, fail = false;
    const lanes = regionalWorkers(t, data => {
        if (typeof data === 'number' && ++batches === 4 && fail) throw Error('报价中断');
    });
    global.crossOriginIsolated = true;
    const expected = quote();
    assert.ok(expected.amounts.stone.some(n => n > 0));
    assert.notEqual(expected.weights.stone[1], expected.weights.stone[2]);
    assert.equal(expected.weights.stone[11], undefined);
    await MarketWorkers.withPool('test', 512, () => {
        assert.deepEqual(quote(), expected);
        assert.ok(batches > 4);
    });
    const warnings = t.mock.method(console, 'warn', () => {});
    batches = 0;
    fail = true;
    await MarketWorkers.withPool('test', 512, () => {
        assert.deepEqual(quote(), expected);
        assert.equal(lanes.size, 0);
    });
    assert.equal(batches, 4);
    assert.equal(warnings.mock.callCount(), 1);
});
