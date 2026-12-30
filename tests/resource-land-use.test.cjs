'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/geology.js');
require('../site/engine/core/history/regions.js');
require('../site/engine/core/resource-rules.js');

const R = ResourceRules;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, actual + ' ≠ ' + expected);
const row = (value) => Float32Array.of(0, value);
const source = (template, species = '') => ({ ...R.source(template, species), share: 100, chance: 100 });
const item = (id, ...sources) => ({
    id,
    label: id,
    color: [51, 44, 20],
    magical: false,
    pricing: 'manual',
    unit: '份',
    description: '',
    anchorValue: 1,
    annualYield: 25,
    yieldRate: 100,
    rarity: 0,
    needs: { food: 100 },
    sources
});
const crop = (template) => item(template, source(template));
const species = (id, method, habitat) => ({
    id,
    intelligent: false,
    resourceEnabled: true,
    uses: [method],
    habitats: [habitat]
});
const water = (patch = {}) => ({
    drinkingFlow: row(3),
    irrigationFlow: row(1),
    irrigationRel: row(0.8),
    moisture: row(1),
    ...patch
});
function terrain(patch = {}, regionCount = 1) {
    const data = {
        dominantRock: 2,
        secondaryRock: 3,
        pasturePotential: 0.8,
        openTerrainShare: 0.7,
        arableSlopeShare: 0.85,
        winterForage: 0.5,
        livestockDiseaseBarrier: 0.1,
        waterSpacingKm: 25,
        gwWellAccess: 0.7,
        saltConcentration: 0,
        iceMonthMask: 0,
        riverWetMask: 4095,
        floodplainShare: 0.2,
        irrigationRel: 0.8,
        primevalForest: 0.4,
        forestRegenRate: 0.02,
        growingSeasonMask: 4095,
        wetSeasonMask: 63,
        gddBase5: 4500,
        coldestMonthT: 7,
        frostFreeMonths: 10,
        drinkingFlow: 3,
        drinkingAccess: 1,
        marineFishPotential: 0.8,
        sustainableGwYield: 1,
        portCount: 1,
        ...patch
    };
    return {
        regionCount,
        ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, new Float32Array(regionCount + 1).fill(v)]))
    };
}
function world(items, animals = [], patch = {}, area = 100) {
    const catalog = R.validateAll(items);
    const summary = terrain(patch);
    const geo = { identity: { seed: 721, endYear: 4250 }, regionSummary: summary };
    const graph = { area: row(area) };
    const sim = R.renewableSupply(geo, catalog, animals, graph);
    const base = { region: 1, summary, seed: geo.identity.seed, species: animals, resources: catalog };
    function step({ year = 4000, years = 0, population = 1000, stage = 6, flow = water(), farmBonus = 0 } = {}) {
        const period = { year, stages: row(stage), water: flow, land: sim.land, R: graph };
        period.stocks = sim.update(year, years, () => population, period);
        const time = R.timing(geo, animals, 1, period, catalog);
        const ctx = { ...base, population, ...time, farmBonus };
        const results = catalog.map((product) => R.evaluate(product, ctx));
        for (const [i, product] of catalog.entries()) {
            if (product.sources.some((s) => s.template === 'fresh')) continue;
            const natural = R.evaluate(product, { ...base, population, year, stage });
            close(results[i].potential, natural.potential);
            close(
                R.realizedOutput(
                    product,
                    natural.sources.map((s) => s.output),
                    1,
                    time,
                    farmBonus
                ),
                results[i].output
            );
            const stock = period.stocks[product.id];
            if (stock) close(stock.quantity[1], R.annual(product, R.stockPortion(product, results[i]), population));
        }
        return {
            results,
            land: sim.land,
            time,
            ctx,
            stocks: period.stocks,
            food: R.foodFactors(geo, catalog, animals, period)?.total[1]
        };
    }
    return { step, base, geo, catalog, irrigationDemand: sim.irrigationDemand };
}
test('水田、旱地和果园共用有限地块，兼种不改变自然潜力，排序和停产不改可用面积', () => {
    const crops = ['paddy', 'dryland', 'orchard'].map(crop);
    const { step, base, catalog } = world(crops);
    const { results, land, ctx } = step();
    assert.ok(results.every((x) => x.output > 0 && x.output < x.potential));
    close(
        results.reduce((sum, p) => sum + p.output, 0),
        100
    );
    close(land.cultivated[1], 0.03);
    assert.ok(land.cultivated[1] + land.forest[1] + land.pasture[1] <= 1);
    const actual = R.distribution(ctx, catalog, 'resources');
    const natural = R.distribution(base, catalog, 'resources');
    for (const [i, x] of results.entries()) {
        close(actual[i], x.output);
        assert.ok(actual[i] < natural[i]);
        close(R.distribution(ctx, [catalog[i]], 'resources')[0], actual[i]);
    }
    const inactive = { ...crop('dryland'), id: 'silent', yieldRate: 0 };
    const alternate = world([inactive, ...crops.slice().reverse()]).step();
    assert.deepEqual(alternate.results.slice(1).reverse(), results);
    const crowded = step({ population: 60000 });
    assert.ok(crowded.land.cultivated[1] < 1);
    assert.ok(crowded.results[0].output < results[0].output);
    assert.ok(step({ stage: 1 }).results[0].output < results[0].output);
    assert.equal(step({ population: 0 }).land.cultivated[1], 0);
});
test('补灌遵守本期实物水量，断流后保留雨养旱作，缺水会传到口粮而非改写原生适生度', () => {
    const { step, base } = world([crop('paddy'), crop('dryland')]);
    const wet = step();
    const partial = step({ flow: water({ irrigationFlow: row(0.001) }) });
    assert.ok(partial.land.irrigationUsed[1] > 0 && partial.land.irrigationUsed[1] <= row(0.001)[1]);
    assert.ok(partial.land.irrigated[1] < partial.land.cultivated[1]);
    const dry = step({ flow: water({ irrigationFlow: row(0), moisture: row(0.5) }) });
    assert.equal(dry.results[0].output, 0);
    assert.ok(dry.results[1].output > 0 && dry.results[1].output < wet.results[1].output);
    assert.ok(dry.food < partial.food && partial.food < wet.food);
    assert.equal(base.summary.drinkingFlow[1], 3);
    assert.equal(dry.land.irrigationUsed[1], 0);
    const middle = step({ flow: water({ irrigationRel: row(0.4) }) });
    close(middle.results[0].output, wet.results[0].output / 2);
});
test('同等劳力和技术的名义口粮只算一块地，缺水、非粮占用和停产仍会减产', () => {
    const staple = { ...crop('dryland'), sources: [R.source('dryland')] };
    const crops = [staple, { ...staple, id: 'other' }, { ...staple, id: 'extra' }];
    const { step } = world(crops);
    close(step({ stage: 1 }).food, 1);
    close(step({ stage: 6 }).food, 1);
    const fabric = { ...crop('orchard'), id: 'fabric', needs: { clothing: 100 } };
    assert.ok(world([...crops, fabric]).step().food < 1);
    const paused = { ...crop('paddy'), eraRates: { [R.eraFor(4000)]: 0 } };
    const dry = world([paused]);
    assert.equal(dry.irrigationDemand(4000, 1, 1000, 6, 1), 0);
    assert.equal(dry.step().results[0].output, 0);
    assert.ok(dry.step().food < 1);
});
test('口粮按区分摊海河渔获，逐期读取各渔场库存、耕地与时代产率', () => {
    const summary = terrain({}, 2);
    summary.portCount[2] = 0;
    summary.marineFishPotential[2] = 0;
    const geo = { identity: { seed: 721 }, regionSummary: summary };
    const animals = [species('carp', 'fish', 'valley'), species('cod', 'fish', 'coast')];
    const fish = { ...item('fish', source('inland', 'carp'), source('shore', 'cod')), shared: true };
    const rice = { ...crop('paddy'), eraRates: { [R.eraFor(4000)]: 80 } };
    const items = R.validateAll([fish, rice]);
    const fraction = (x) => new Float32Array(3).fill(x);
    const factors = (year, inland, shore, paddy) =>
        R.foodFactors(geo, items, animals, {
            year,
            stages: fraction(6),
            land: { paddy: fraction(paddy) },
            stocks: { fish: { bySource: [fraction(inland), fraction(shore)] } }
        });
    // 1 区海河兼有，2 区仅有内陆渔场。
    const full = factors(4000, 1, 1, 1);
    const first = structuredClone(full);
    const inland = factors(4000, 1, 0, 1);
    const shore = factors(4000, 0, 1, 1);
    assert.ok(inland.total[1] < full.total[1] && shore.total[1] < full.total[1]);
    assert.equal(inland.total[2], full.total[2]);
    assert.equal(shore.total[2], full.crops[2]);
    assert.deepEqual(inland.crops, full.crops);
    assert.equal(factors(4000, 1, 1, 0).crops[1], 0);
    const later = factors(4500, 1, 1, 1);
    close(later.crops[1] * 0.8, full.crops[1]);
    assert.deepEqual(full, first);
    assert.deepEqual(factors(4000, 1, 1, 1), first);
});
test('不同商品共用当期饮水断面，停水不抹掉同一物品的海岸制盐来源，能从终年历史读取', () => {
    const { step, geo, catalog } = world([
        item('freshwater', source('fresh')),
        item('salt', source('fresh'), source('saltern'))
    ]);
    const low = step({ flow: water({ drinkingFlow: row(0.02) }) });
    const drawn = low.results.reduce(
        (total, result, i) => total + R.annual(catalog[i], result.sources[0].output, 1000),
        0
    );
    assert.ok(drawn > 0 && drawn <= 0.02 * 86.4 + 1e-6);
    const dry = step({ flow: water({ drinkingFlow: row(0) }) });
    assert.equal(dry.results[0].output, 0);
    assert.equal(dry.results[1].sources[0].output, 0);
    assert.ok(dry.results[1].sources[1].output > 0);
    const economy = { resourceStocks: dry.stocks, land: dry.land, water: dry.time.water };
    const restored = R.timing(geo, [], 1, { Pol: { human: { economy } } }, catalog);
    assert.equal(restored.water, economy.water);
    assert.equal(restored.land, economy.land);
});
test('岩盐耗尽后仍能制盐、临河汲水，混合物资的预计产量不叠加矿产两次', () => {
    const rock = { ...source('stratum'), mineral: 'salt' };
    const aqueduct = source('fresh');
    const saltern = source('saltern');
    const deposits = {
        count: 1,
        regionId: [1],
        resource: [Geology.resources.indexOf('salt')],
        grade: [255],
        depthClass: [0],
        origin: [0],
        reserveClass: [5],
        extractionRisk: [0]
    };
    const exhausted = { initial: row(1500), remaining: row(0), quantity: row(0) };
    for (const sources of [
        [rock, saltern, aqueduct],
        [saltern, rock, aqueduct],
        [saltern, aqueduct, rock]
    ]) {
        const [good] = R.validateAll([item('salt', ...sources)]);
        const natural = R.nonMining(good);
        const context = {
            region: 1,
            summary: terrain(),
            population: 1000,
            seed: 721,
            stage: 6,
            year: 4000,
            species: [],
            deposits,
            water: water(),
            stocks: R.combineStocks(undefined, { salt: exhausted }),
            resources: [good]
        };
        const live = R.evaluate(good, context);
        const projected = R.evaluate(natural, context);
        close(live.output, projected.output);
        assert.ok(projected.sources.every((x) => x.output > 0));
        assert.equal(live.sources[good.sources.findIndex((s) => s.template === 'stratum')].output, 0);
        close(
            R.realizedOutput(
                natural,
                projected.sources.map((s) => s.output),
                1,
                context
            ),
            projected.output
        );
        const stopped = R.evaluate(good, { ...context, water: water({ drinkingFlow: row(0) }) });
        assert.ok(stopped.output > 0 && stopped.output < live.output);
    }
});
test('同编号合账只累加实物，恢复与分途径实现率不随矿藏耗尽而归零', () => {
    const wild = {
        initial: row(100),
        remaining: row(30),
        quantity: row(12),
        regeneration: row(3),
        realized: row(0.6),
        bySource: [row(0.1), row(0.9)]
    };
    const mineral = { initial: row(200), remaining: row(0), quantity: row(8) };
    const merged = R.combineStocks({ parcel: wild }, { parcel: mineral });
    assert.deepEqual(
        ['initial', 'remaining', 'quantity', 'regeneration'].map((k) => merged.parcel[k][1]),
        [300, 30, 20, 3]
    );
    assert.equal(merged.parcel.realized, wild.realized);
    assert.equal(merged.parcel.bySource, wild.bySource);
    assert.equal(wild.quantity[1], 12);
    assert.equal(mineral.quantity[1], 8);
    // 验证拆分前后两组来源的索引，不改变编辑器允许的来源组合。
    const bundle = item('parcel', source('vein'), source('wildwood'), source('inland', 'fish'));
    const time = { year: 4000, stage: 6, stocks: merged };
    close(R.realizedOutput(bundle, [70, 20, 5], 1, time), 6.5);
    close(R.realizedOutput(R.nonMining(bundle), [20, 5], 1, time), 6.5);
    assert.equal(R.combineStocks({ parcel: wild }).parcel, wild);
    assert.deepEqual(R.combineStocks(), {});
});
test('开垦和砍伐改变同一份活立木，弃耕逐渐恢复，终年查询不预扣', () => {
    const wood = { ...item('cedar', source('wildwood')), stockDensity: 1, regenRate: 2 };
    const { step } = world([crop('dryland'), wood], [], { primevalForest: 1, forestRegenRate: 0.053 });
    const settled = step({ population: 20000, years: 10 });
    assert.ok(settled.land.forest[1] < 1 && settled.land.cultivated[1] > 0);
    close(settled.land.forest[1], settled.stocks.cedar.remaining[1] / settled.stocks.cedar.initial[1]);
    const cleared = settled.land.forest[1];
    const abandoned = step({ population: 0, years: 10, year: 4010 });
    const young = abandoned.land.forest[1];
    assert.ok(young < cleared);
    assert.equal(abandoned.land.cultivated[1], 0);
    const grown = step({ population: 0, year: 4020 }).land.forest[1];
    assert.ok(grown > young && grown < 1);
    close(step({ population: 0, year: 4020 }).land.forest[1], grown);
});
test('同一物品可来自耕作、放牧和狩猎，干旱与过牧限制采收，畜群不会独占全部草场', () => {
    const goat = species('ram', 'herd', 'plain'),
        deer = species('hart', 'hunt', 'forest');
    const mixed = {
        ...item('bundle', source('dryland'), source('grassland', 'ram'), source('woodhunt', 'hart')),
        shared: true
    };
    const { step } = world([mixed], [goat, deer]);
    const wet = step();
    const increased = step({ farmBonus: 0.25 }).results[0];
    close(increased.sources[0].output, 1.25 * wet.results[0].sources[0].output);
    assert.deepEqual(increased.sources.slice(1), wet.results[0].sources.slice(1));
    const dry = step({ population: 20000, flow: water({ moisture: row(0.5) }), years: 10 });
    assert.ok(wet.results[0].sources.every((x) => x.output > 0));
    assert.ok(dry.results[0].sources[1].output < wet.results[0].sources[1].output);
    const pasture = step({ population: 0, years: 30, year: 4010 }).land.pasture[1];
    assert.ok(step({ population: 0, year: 4040 }).land.pasture[1] > pasture);
});
test('水田绝收后没有秸秆可喂养牲畜，停水不腾出已经播种的田地', () => {
    const herd = species('ram', 'herd', 'plain');
    const { step } = world([crop('paddy'), item('flock', source('grassland', 'ram'))], [herd], {
        arableSlopeShare: 1,
        primevalForest: 0,
        irrigationRel: 1
    });
    const farm = (flow) =>
        step({ population: 100000, flow: water({ irrigationRel: row(1), irrigationFlow: row(flow) }) });
    const wet = farm(10);
    close(wet.land.cultivated[1], 1);
    assert.ok(wet.results.every((x) => x.output > 0));
    const dry = farm(0);
    close(dry.land.cultivated[1], 1);
    assert.ok(dry.results.every((x) => x.output === 0));
});
test('同一海域多种鱼共享承载量，内陆渔场单独恢复', () => {
    const sea = species('mullet', 'fish', 'coast'),
        cod = species('cod', 'fish', 'coast'),
        lake = species('carp', 'fish', 'valley');
    const products = [
        item('coast', source('shore', sea.id)),
        item('cod', source('shore', cod.id)),
        item('carp', source('inland', lake.id))
    ];
    const mono = world([products[0]], [sea]).step();
    const { step } = world(products, [sea, cod, lake]);
    const schools = step({ years: 10 });
    close(schools.stocks.coast.initial[1] + schools.stocks.cod.initial[1], mono.stocks.coast.initial[1]);
    close(schools.results[0].output + schools.results[1].output, mono.results[0].output);
    const dry = step({ year: 4010, flow: water({ moisture: row(0.5) }) });
    assert.ok(dry.results[2].output < schools.results[2].output);
    close(dry.results[0].output, schools.results[0].output);
});
test('停捕鱼种保留自然存量，不占另一鱼种的捕捞工时，也不能挪用其存量', () => {
    const sea = species('mullet', 'fish', 'coast'),
        cod = species('cod', 'fish', 'coast');
    const product = { ...item('coast', source('shore', sea.id)), regenRate: 0 };
    const closed = { ...item('cod', source('shore', cod.id)), yieldRate: 0 };
    const mono = world([product], [sea]).step().stocks.coast;
    const { step } = world([product, closed], [sea, cod]);
    const { coast, cod: resting } = step({ years: 1 }).stocks;
    close(coast.initial[1] + resting.initial[1], mono.initial[1]);
    close(coast.quantity[1], mono.quantity[1]);
    close(resting.quantity[1], 0);
    const left = coast.remaining[1] - coast.quantity[1];
    const take = step({ year: 4001, years: 10 }).stocks;
    close(take.coast.quantity[1] * 10, left);
    const last = step({ year: 4011 }).stocks;
    close(last.coast.remaining[1], 0);
    close(last.cod.remaining[1], last.cod.initial[1]);
});

test('深域独立采收区按有效面积恢复，休采、重读终年与跨时代均不重复计量', () => {
    const fish = species('cod', 'fish', 'seabed');
    const product = { ...item('catch', source('seafloor', fish.id)), stockDensity: 1, regenRate: 10 };
    const summary = terrain({ marineFishPotential: 1 }, 2);
    const ledger = R.naturalHarvest({ summary, species: [fish], seed: 31, layer: 'seabed' }, [product], [0, 10, 40]);
    const stock = ledger.stocks.catch;
    const read = (region, year, span, people = 1000) => {
        ledger.collect(region, year, span, people);
        return [stock.remaining[region], stock.quantity[region], stock.regeneration[region]];
    };
    assert.deepEqual(read(1, 3499, 1), [10, 10, 1]);
    assert.deepEqual(read(2, 3500, 1), [40, 25, 4]);
    assert.deepEqual(read(1, 3500, 4, 0), [1, 0, 1]);
    assert.deepEqual(read(1, 3504, 0), [5, 5, 1]);
    assert.deepEqual(read(1, 3504, 0), [5, 5, 1]);
    assert.deepEqual(read(2, 3501, 0), [19, 19, 4]);
});

test('沿岸捕捞共用实际渔场，扩大内陆面积不增加海鱼储量，冰期只扣一次', () => {
    const fish = species('mullet', 'fish', 'coast');
    const product = item('coast', source('shore', fish.id));
    const original = global.GeoSubstrate;
    let area = 10;
    global.GeoSubstrate = { intakes: () => ({ fishingArea: row(area) }) };
    try {
        const run = (land) => world([product], [fish], { iceMonthMask: 63 }, land).step();
        close(run(100).stocks.coast.initial[1], 20);
        close(run(9000).stocks.coast.initial[1], 20);
        area = 0;
        assert.equal(run(100).results[0].output, 0);
    } finally {
        global.GeoSubstrate = original;
    }
});
test('陆生物种单一起源跨海时受陆桥与隔离成本影响，新大陆物种仍不外传', () => {
    const summary = { ...terrain({}, 2), landmassId: [0, 1, 2] };
    const graph = {
        Heap: HistoryRegions.Heap,
        newW: [0, 0, 0],
        off: [0, 0, 1, 2],
        nbr: [2, 1],
        eid: [0, 0],
        edges: [{ km: 80, sea: 1 }]
    };
    const animals = [{ ...species('deer', 'hunt', 'forest'), origin: 'single' }];
    const times = (bridge, cost, Rgraph = graph) => {
        const isolation = { fromLandmass: [1], toLandmass: [2], landBridgePotential: [bridge], isolationCost: [cost] };
        return R.timing({ regionSummary: summary, identity: { seed: 721, endYear: 4000 }, isolation }, animals, 1, {
            R: Rgraph
        }).arrivals.get('deer');
    };
    const near = times(1, 5);
    const other = 3 - near.indexOf(0);
    assert.ok(near[other] > 0 && near[other] < times(0, 5)[other] && near[other] < times(1, 320)[other]);
    assert.equal(times(1, 5, { ...graph, newW: [0, 1, 1] })[other], Infinity);
});
