'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/geology.js');
require('../site/engine/core/resource-rules.js');

const R = ResourceRules;
const items = R.defaults();
const item = (id) => items.find((x) => x.id === id);
const product = (...sources) => ({
    id: 'fantasy',
    label: HumanRules.SPECIES.find((s) => s.id === sources[0].species)?.label ?? '星纹石',
    magical: false,
    pricing: 'manual',
    annualYield: 25,
    anchorValue: 1,
    yieldRate: 100,
    rarity: 0,
    needs: { luxury: 70, tools: 30 },
    unit: '份',
    color: [0, 1, 2],
    description: '',
    sources
});
function context(patch = {}) {
    const data = {
        dominantRock: 2,
        secondaryRock: 3,
        pasturePotential: 0.8,
        openTerrainShare: 0.6,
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
        wetSeasonMask: 255,
        gddBase5: 4500,
        coldestMonthT: 7,
        frostFreeMonths: 10,
        marineFishPotential: 0,
        sustainableGwYield: 1,
        portCount: 0,
        ...patch
    };
    const values = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, [0, v]]));
    return { summary: { regionCount: 1, ...values }, species: HumanRules.SPECIES, seed: 721, region: 1 };
}
test('淡水 • 非河谷的浅井与外泄湖岸计入资源，保留自选生境和供水上限', () => {
    const fresh = item('freshwater');
    const dry = { riverWetMask: 0, floodplainShare: 0, irrigationRel: 0, gwWellAccess: 0, sustainableGwYield: 0 };
    const well = context({ ...dry, gwWellAccess: 1, sustainableGwYield: 4545.9, irrigationRel: 0.183 });
    const lake = context({ ...dry, irrigationRel: 0.106, riverAuxMask: 64 | 2 });
    assert.equal(R.evaluate(fresh, well).output, 100);
    assert.equal(R.evaluate(fresh, lake).output, 10.6);
    assert.equal(R.distribution(lake, [fresh], 'resources')[0], Math.fround(10.6));
    assert.equal(R.evaluate(fresh, { ...well, layer: 'seabed' }).output, 0);
    const valley = product({ ...R.source('fresh'), habitats: ['valley'] });
    assert.equal(R.evaluate(valley, well).output, 0);
    assert.equal(R.evaluate(valley, context({ ...dry, riverWetMask: 63 })).output, 50);
});
test('淡水 • 海岸、封闭湖与水源间距本身不能提供淡水', () => {
    for (const site of [
        {},
        { portCount: 1, marineFishPotential: 0.9, irrigationRel: 0.011 },
        { saltConcentration: 0.8, irrigationRel: 0.005, riverAuxMask: 8 }
    ]) {
        const c = context({
            riverWetMask: 0,
            floodplainShare: 0,
            irrigationRel: 0,
            gwWellAccess: 0,
            sustainableGwYield: 0,
            waterSpacingKm: 1,
            ...site
        });
        assert.equal(R.evaluate(item('freshwater'), c).potential, 0);
    }
});
test('淡水 • 重叠生境和多物品共享水量，干涸或停产的途径不占其他来源的产能', () => {
    const c = { ...context({ drinkingAccess: 1, drinkingFlow: 0.1, marineFishPotential: 0.8 }), population: 1000 };
    const water = item('freshwater');
    const route = (site) => ({ ...R.source('fresh'), habitats: [site] });
    const sites = R.validate({ ...water, sources: [route('plain'), route('valley')] });
    const single = R.evaluate(water, c).output;
    assert.ok(single > 0);
    assert.equal(R.evaluate(sites, c).output, single);
    const other = { ...water, id: 'spring', label: '泉水' };
    const split = R.distribution(c, [water, other], 'resources');
    assert.equal(split[0], split[1]);
    assert.equal(split[0] + split[1], Math.fround(single));
    for (const patch of [{ yieldRate: 0 }, { rarity: 100 }, { sources: [route('cave')] }, { eraRates: { 5: 0 } }]) {
        const options = { ...c, year: 1800, resources: [water, { ...other, ...patch }] };
        assert.equal(R.evaluate(water, options).output, R.evaluate(water, { ...c, year: 1800 }).output);
    }
    const salt = { ...R.source('saltern'), chance: 100, share: 60 };
    const mixed = R.validate({ ...water, sources: [R.source('fresh'), salt] });
    const saltern = R.evaluate({ ...water, sources: [salt] }, c).output;
    assert.ok(saltern > 0);
    assert.equal(R.evaluate(mixed, c).sources[1].output, saltern);
    const dry = { ...c, summary: { ...c.summary, drinkingFlow: [0, 0] } };
    assert.equal(R.evaluate(mixed, dry).output, saltern);
});
test('淡水 • 出产率、时代、实物年产同时提高仍按取水份额共用物理上限', () => {
    const flow = 0.113;
    const water = { ...item('freshwater'), yieldRate: 300, annualYield: 123, eraRates: { 5: 225 } };
    const intake = (share) => ({ ...R.source('fresh'), share });
    const goods = [
        { ...water, sources: [intake(60)] },
        { ...water, id: 'well', annualYield: 60, sources: [intake(90)] }
    ];
    for (const population of [2000, 13571, 5000000]) {
        const evaluate = R.evaluator({ ...context({ drinkingAccess: 1, drinkingFlow: flow }), population, year: 1800, resources: goods });
        const [river, well] = goods.map((x) => R.annual(x, evaluate(x).output, population));
        assert.ok(Math.abs(river / (river + well) - 0.4) < 1e-10);
        assert.ok(Math.abs(river + well - 86.4 * flow) < 1e-10);
    }
});
test('魔法造物标记独立于智慧程度或资源来源，复制和重新校验时保留', () => {
    for (const species of HumanRules.SPECIES) assert.equal(species.magical, species.id === 'windhoof');
    for (const resource of items) assert.equal(resource.magical, resource.id === 'mana' || resource.id === 'windhoof');
    const human = HumanRules.SPECIES[0];
    const cow = HumanRules.SPECIES.find((s) => s.id === 'cattle');
    const definitions = structuredClone([human, cow, item('wool')].map((x) => ({ ...x, magical: true })));
    assert.equal(HumanRules.species({ speciesLibraries: definitions.slice(0, 2) })[0].magical, true);
    assert.equal(HumanRules.validateLibrary(definitions[1], 'species').magical, true);
    assert.equal(R.validate(definitions[2]).magical, true);
    for (const magical of [undefined, 0, 'false']) {
        assert.throws(() => HumanRules.validateLibrary({ ...cow, magical }, 'species'), /魔法造物/);
        assert.throws(() => R.validate({ ...item('wool'), magical }), /魔法造物/);
    }
});

test('资源库 • 植物直接设在资源，木材覆盖所有林地，列出的动物可共同产肉和毛皮', () => {
    assert.ok(HumanRules.SPECIES.every((s) => s.kingdom !== 'plant'));
    for (const species of HumanRules.SPECIES) {
        const goods = items.filter((item) => item.sources.some((s) => s.species === species.id));
        if (!species.resourceEnabled || species.intelligent) {
            assert.deepEqual(goods, []);
        } else if (species.uses.includes('hunt')) {
            assert.deepEqual(
                goods.map((g) => g.id),
                ['meat', 'hides']
            );
            assert.ok(goods.every((g) => g.shared));
        } else {
            assert.deepEqual(
                goods.map((g) => g.label),
                [species.label]
            );
            assert.ok(goods[0].sources.every((s) => s.species === species.id));
            assert.equal(goods[0].magical, species.magical);
        }
    }
    assert.equal(item('rice').label, '水稻');
    assert.equal(item('tubers').label, '马铃薯');
    assert.equal(item('horses').label, '马');
    assert.equal(item('wool').label, '绵羊');
    assert.equal(item('honey').label, '蜜蜂');
    assert.equal(item('pearls').label, '珍珠贝');
    for (const id of ['oak', 'pine', 'deer']) assert.equal(item(id), undefined);
    for (const id of ['cattle', 'pig', 'goat', 'wool']) {
        const { food, clothing } = item(id).needs;
        assert.ok(food > 0 && clothing > 0);
    }
    const c = { ...context(), species: [] };
    for (const id of ['timber', 'rice', 'meat', 'hides']) assert.ok(R.evaluate(item(id), c).output > 0, id);
    const dense = R.evaluate(item('timber'), {
        ...c,
        summary: context({ primevalForest: 1, forestRegenRate: 0.053 }).summary
    });
    assert.ok(dense.output > R.evaluate(item('timber'), c).output);
    const customTree = { ...item('timber'), plant: { temperature: [-70, -45] } };
    assert.equal(R.evaluate(R.validate(customTree), c).output, 0);
    assert.throws(() => R.validate({ ...item('rice'), plant: { temperature: [35, -10] } }), /适温/);
    assert.throws(() => R.validate({ ...item('iron'), plant: { origin: 'single' } }), /植物/);
    const hunt = item('meat');
    const full = R.evaluate(hunt, context());
    const generic = R.evaluate({ ...hunt, sources: hunt.sources.filter((s) => !s.species) }, context());
    assert.equal(full.output, generic.output);
    assert.ok(R.contributions(hunt, full).get('deer') > 0);
    assert.equal(full.output, Math.round(full.sources.reduce((v, x) => v + x.output, 0) * 10) / 10);
    assert.deepEqual(full, R.evaluate(item('hides'), context()));
});
test('资源库 • 内置八种生产方式、二级产地与生物来源全部可用', () => {
    assert.equal(R.methods.length, 8);
    assert.equal(new Set(R.templates.map((t) => t.id)).size, 33);
    assert.deepEqual(R.validateAll(items), items);
    for (const method of R.methods)
        assert.equal(R.templates.filter((t) => t.method === method.id).length, method.id === 'gather' ? 5 : 4);
    for (const item of items) {
        const result = R.evaluate(item, context());
        assert.ok(Number.isFinite(result.output), item.label);
        for (const s of item.sources) {
            const t = R.templates.find((t) => t.id === s.template);
            if (['mine', 'water'].includes(t.method)) continue;
            if (s.species === '') {
                assert.ok(R.direct(s.template));
                continue;
            }
            const species = HumanRules.SPECIES.find((x) => x.id === s.species);
            assert.ok(species?.resourceEnabled && !species.intelligent && species.uses.includes(t.method), item.label);
            assert.ok(
                t.habitats.some((h) => species.habitats.includes(h)),
                item.label
            );
        }
    }
});
test('资源库 • 固定单价按物品的计量单位换算，年产根据实际指数与人口缩放', () => {
    for (const good of items) {
        assert.equal(good.pricing, 'manual');
        assert.ok(good.annualYield > 0);
        assert.equal(R.annual(good, 100, 1000), good.annualYield);
        assert.ok(good.anchorValue > 0);
    }
    // 校验真实分级定价阶梯：淡水 < 木材 < 主粮(1) < 食盐 < 茶 < 铁 < 金银宝石。
    assert.ok(item('freshwater').anchorValue < item('timber').anchorValue);
    assert.ok(item('timber').anchorValue < item('wheat').anchorValue);
    assert.equal(item('wheat').anchorValue, 1);
    assert.ok(item('wheat').anchorValue < item('salt').anchorValue);
    assert.ok(item('salt').anchorValue < item('tea').anchorValue);
    assert.ok(item('tea').anchorValue < item('iron').anchorValue);
    assert.ok(item('iron').anchorValue < item('precious').anchorValue);
    const wool = item('wool');
    assert.equal(R.annual(wool, 100, 1000), 25);
    assert.equal(R.annual(wool, 40, 500), 5);
    assert.equal(R.annual({ ...wool, annualYield: 12.5 }, 200, 2000), 50);
    assert.equal(R.annual(wool, 0, 1000), 0);
    assert.equal(R.annual(wool, 100, 0), 0);
    assert.equal(
        R.value(item('precious').anchorValue / wool.anchorValue, wool.anchorValue),
        R.value(1, item('precious').anchorValue)
    );
    assert.equal(R.value(0, 2), 0);
    assert.equal(R.value(1 / 3, 2), 0.666667);
    for (const n of [NaN, Infinity, -Infinity, '1']) {
        assert.throws(() => R.value(n, 1));
        assert.throws(() => R.value(1, n));
    }
    for (const n of [0, -1]) assert.throws(() => R.value(0, n));
});
test('资源库 • 单价最多四位小数，定价方式、单价与基准年产均为必填', () => {
    const good = item('wool');
    for (const anchorValue of [0.0001, 0.0003, 123.4567, 1000000])
        assert.equal(R.validate({ ...good, anchorValue }).anchorValue, anchorValue);
    for (const n of [undefined, NaN, -Infinity, Infinity, '1', 0, -1]) {
        assert.throws(() => R.validate({ ...good, annualYield: n }));
        assert.throws(() => R.validate({ ...good, anchorValue: n }));
    }
    for (const anchorValue of [0.00001, 1.12345, 1000000.0001])
        assert.throws(() => R.validate({ ...good, anchorValue }));
    for (const pricing of [undefined, true, 'other']) assert.throws(() => R.validate({ ...good, pricing }));
});
test('资源库 • 自动估价随稀缺和用途上升，切换到手动时保留填写的单价', () => {
    const staple = { ...item('wheat'), pricing: 'auto' };
    const estimate = (patch) => R.estimate({ ...staple, ...patch });
    assert.equal(estimate({}), 1);
    assert.ok(estimate({ rarity: 50 }) > 1);
    assert.ok(estimate({ yieldRate: 50 }) > 1);
    assert.ok(estimate({ annualYield: 50 }) < 1);
    assert.ok(estimate({ needs: { health: 100 } }) > 1);
    assert.ok(estimate({ needs: { health: 80, food: 20 } }) > estimate({ needs: { health: 100 } }));
    const scarce = R.validate({ ...staple, rarity: 100, yieldRate: 0, anchorValue: 4 });
    assert.equal(scarce.anchorValue, R.estimate(scarce));
    assert.ok(scarce.anchorValue > estimate({ rarity: 90 }) && scarce.anchorValue <= 1000000);
    const manual = R.validate({ ...scarce, pricing: 'manual', anchorValue: 0.1234, annualYield: 10 });
    assert.equal(manual.anchorValue, 0.1234);
    const [automatic] = R.validateAll([{ ...manual, pricing: 'auto' }]);
    assert.equal(automatic.anchorValue, R.estimate(manual));
    assert.deepEqual(R.validate(JSON.parse(JSON.stringify(automatic))), automatic);
});
test('资源库 • 常规用途按强度递减计价，运输和应急不抬价', () => {
    const quote = (needs, emergency) => {
        const config = { ...item('wheat'), pricing: 'auto', needs, emergency };
        const value = R.estimate(config);
        assert.equal(R.validate(config).anchorValue, value);
        return value;
    };
    const low = quote({ food: 1 });
    const medium = quote({ food: 50 });
    const high = quote({ food: 100 });
    assert.ok(low < medium && medium < high);
    assert.ok(medium - low > high - medium);
    const two = quote({ food: 100, clothing: 100 });
    const three = quote({ food: 100, clothing: 100, housing: 100 });
    assert.ok(two > high && three > two && three - two < two - high);
    assert.equal(quote({ food: 100, transport: 1 }), high);
    assert.equal(quote({ food: 100, transport: 100 }), high);
    assert.equal(quote({ food: 100, health: 90 }, { health: 10 }), high);
    assert.equal(quote({ food: 100, health: 90 }, { health: 100 }), high);
    const manual = { ...item('wool'), needs: { clothing: 100 }, yieldRate: 30, rarity: 88 };
    assert.equal(R.validate(manual).anchorValue, manual.anchorValue);
});
test('资源库 • 基准年产调整矿产及粮食供给，价格变更不增加物理产量', () => {
    const c = context();
    const geo = {
        identity: { seed: c.seed },
        regionSummary: c.summary,
        deposits: {
            count: 1,
            resource: [Geology.resources.indexOf('tin')],
            regionId: [1],
            depthClass: [1],
            origin: [0]
        }
    };
    const mineral = (patch) => R.miningPlan(geo, [{ ...item('tin'), ...patch }]).shares[0];
    const developed = item('tin').sources.find((s) => s.template === 'vein').share / 100;
    assert.equal(mineral({ annualYield: 50 }), 2 * developed);
    assert.equal(mineral({ annualYield: 50, yieldRate: 50 }), developed);
    assert.equal(mineral({ anchorValue: 99 }), developed);
    const food = (patch) => R.foodFactors(geo, [{ ...item('rice'), ...patch }], c.species);
    assert.equal(food({ anchorValue: 99 }), undefined);
    assert.ok(food({ annualYield: 50 }).total[1] > 1);
    assert.deepEqual(food({ annualYield: 50 }), food({ yieldRate: 200 }));
});
test('资源库 • 独立资源排他，同一次狩猎的共用成品共享条件，不得夹带非生物来源', () => {
    const cow = item('cattle');
    const [pasture, pen] = cow.sources;
    const milk = { ...cow, id: 'milk', label: '牛奶', sources: [pasture], needs: { food: 90 } };
    const horn = { ...cow, id: 'horn', label: '牛角', sources: [pen], needs: { tools: 40 } };
    assert.throws(() => R.validateAll([milk, horn]), /物种/);
    assert.throws(() => R.validateAll([cow, { ...cow, id: 'another-cow' }]), /物种/);
    const game = structuredClone(item('meat'));
    const hides = structuredClone(item('hides'));
    assert.deepEqual(R.validateAll([game, hides]), [game, hides]);
    hides.sources[0].share--;
    assert.throws(() => R.validateAll([game, hides]), /采收来源/);
    assert.throws(() => R.validate({ ...game, sources: [...game.sources, R.source('fresh')] }), /物种/);
    for (const other of [R.source('woodhunt', 'deer'), R.source('vein'), R.source('fresh')]) {
        assert.throws(() => R.validate({ ...cow, sources: [pasture, other] }), /物种/);
        assert.throws(() => R.validate({ ...cow, sources: [other, pasture] }), /物种/);
    }
});
test('资源库 • 关闭牛会停用其全部产路，鹿的产出和用途独立保留', () => {
    const [cow, deer] = R.validateAll([
        item('cattle'),
        { ...product(R.source('woodhunt', 'deer')), id: 'local-deer', needs: { food: 80, clothing: 50 } }
    ]);
    assert.equal(cow.unit, '头');
    assert.deepEqual(deer.needs, { food: 80, clothing: 50 });
    const c = context();
    const hunt = R.evaluate(deer, c);
    assert.ok(hunt.output > 0);
    assert.ok(R.evaluate(cow, c).sources.every((s) => s.output > 0));
    for (const patch of [
        { resourceEnabled: false },
        { intelligent: true },
        { uses: [] },
        { habitats: ['forest'] },
        { temperature: [-35, -20] }
    ]) {
        const species = c.species.map((p) => (p.id === 'cattle' ? { ...p, ...patch } : p));
        const result = R.evaluate(cow, { ...c, species });
        assert.equal(result.output, 0);
        assert.ok(result.sources.every((s) => s.output === 0));
        assert.deepEqual(R.evaluate(deer, { ...c, species }), hunt);
    }
    assert.equal(R.evaluate(cow, { ...c, species: [] }).output, 0);
});
test('资源库 • 畜牧按当地饲料、越冬与饮水等条件判定，缺圈舍仍有潜力', () => {
    const cattle = R.source('grassland', 'cattle');
    for (const [patch, reason] of [
        [{ pasturePotential: 0.21 }, '饲料'],
        [{ winterForage: 0.1 }, '越冬'],
        [{ openTerrainShare: 0.05 }, '开阔'],
        [{ gwWellAccess: 0, riverWetMask: 0, irrigationRel: 0, waterSpacingKm: 95 }, '饮水']
    ]) {
        const v = R.evaluate(product(cattle), context(patch));
        assert.equal(v.output, 0);
        assert.ok(v.sources[0].reason.includes(reason));
    }
    const pen = R.source('pen', 'cattle');
    const v = R.evaluate(product({ ...pen, pen: false }), context());
    assert.equal(v.output, 0);
    assert.ok(v.potential > 0);
    assert.match(v.sources[0].reason, /圈舍/);
    assert.ok(R.evaluate(product(pen), context()).output > 0);
    const slope = context({ arableSlopeShare: 0.32, openTerrainShare: 0.1 });
    assert.ok(R.evaluate(product(R.source('highland', 'goat')), slope).output > 0);
    assert.equal(R.evaluate(product(R.source('highland', 'horse')), slope).output, 0);
});
test('资源库 • 作物与产地组合各自的环境窗口，限制最严的条件生效，最适范围内可重叠', () => {
    const temp = { factor: 'growingTemp', min: 10, idealMin: 20, idealMax: 25, max: 30 };
    const altitude = { factor: 'elevation', min: 0, idealMin: 0, idealMax: 500, max: 1500 };
    const source = { ...R.source('dryland'), environment: [temp, altitude] };
    const grain = R.validate({ ...product(source), plant: { environment: [temp] } });
    assert.deepEqual(grain.sources[0].environment, source.environment);
    const read = (growingTemp, elevation, mask = 4095) => {
        const c = context({ growingTemp, elevation, growingSeasonMask: mask });
        c.species = [];
        return R.evaluate(grain, c).output;
    };
    const peak = read(21, 100);
    assert.ok(peak > 0);
    assert.equal(read(24, 500), peak);
    assert.ok(Math.abs(read(15, 1000) - peak * 0.5) <= 0.1);
    assert.equal(read(22, 1800), 0);
    assert.equal(read(32, 100), 0);
    assert.equal(read(20, 100, 0), 0);
    for (const environment of [
        [temp, temp],
        [{ ...temp, min: 22 }],
        [{ ...temp, max: Infinity }],
        [{ ...temp, factor: 'unknown' }],
        [{ ...altitude, min: -10 }]
    ]) {
        assert.throws(() => R.validate(product({ ...source, environment })));
    }
    for (const t of ['vein', 'fresh'])
        assert.throws(() => R.validate(product({ ...R.source(t), environment: [temp] })));
    assert.throws(() => R.validateEnvironment([{ ...temp, factor: 'irrigation' }], true));
});
test('专题图 • 暖湿水田和温凉旱地形成不同优势作物，同区兼种不改变独立产量', () => {
    const wet = context({ growingTemp: 28, seasonalWaterBalance: 100, wetSeasonMask: 4095, irrigationRel: 0.9 });
    const dry = context({ growingTemp: 15, seasonalWaterBalance: -300, wetSeasonMask: 63, irrigationRel: 0.1 });
    const crops = [item('rice'), item('wheat'), item('bean')];
    const [wetRice, wetWheat] = R.distribution(wet, crops, 'resources');
    const [dryRice, dryWheat] = R.distribution(dry, crops, 'resources');
    assert.ok(wetRice > wetWheat && dryWheat > dryRice);
    assert.ok(wetRice > dryRice && dryWheat > wetWheat);
    const shared = context({ growingTemp: 21, seasonalWaterBalance: -80, irrigationRel: 0.65 });
    const values = R.distribution(shared, crops, 'resources');
    assert.ok(values.every((v) => v > 0));
    assert.deepEqual(
        values,
        Float32Array.from(crops, (crop) => R.evaluate(crop, shared).output)
    );
});
test('专题图 • 冷凉针叶林与温带果园对冬季、排水和无霜期的响应不同', () => {
    const cold = context({
        growingTemp: 15,
        coldestMonthT: -18,
        growingSeasonMask: 255,
        frostFreeMonths: 4,
        gddBase5: 2100
    });
    const mild = context({ growingTemp: 20, coldestMonthT: 6, frostFreeMonths: 10 });
    const pine = product({ ...R.source('conifer'), chance: 100 });
    const orchard = { ...item('fruit'), sources: [item('fruit').sources[0]] };
    assert.ok(R.evaluate(pine, cold).output > R.evaluate(pine, mild).output);
    assert.ok(R.evaluate(orchard, mild).output > R.evaluate(orchard, cold).output);
    const flooded = context({ growingTemp: 20, coldestMonthT: 6, frostFreeMonths: 10, floodplainShare: 0.9 });
    assert.equal(R.evaluate(orchard, flooded).output, 0);
    const warm = context({ growingTemp: 23, coldestMonthT: 20 });
    assert.equal(R.evaluate(orchard, warm).output, 0);
    const custom = { ...orchard, id: 'warmfruit', plant: { environment: [] } };
    assert.ok(R.evaluate(custom, { ...warm, species: [] }).output > 0);
});
test('煤炭 • 古典能采露头和浅煤，深煤仍须工业开采能力', () => {
    const geo = {
        regionSummary: context({ charcoalPotential: 0.6 }).summary,
        deposits: {
            resource: [Geology.resources.indexOf('coal')],
            regionId: [1],
            depthClass: [0],
            grade: [200],
            reserveClass: [4],
            waterNeed: [0],
            fuelNeed: [0],
            extractionRisk: [0]
        }
    };
    for (const depth of [0, 1, 2, 3]) {
        geo.deposits.depthClass[0] = depth;
        assert.equal(Geology.extractable(geo, 0, 4, 1), 0);
        assert.equal(Geology.extractable(geo, 0, 5, 1) > 0, depth < 2);
        assert.ok(Geology.extractable(geo, 0, 8, 1) > 0);
    }
});
test('资源库 • 依照次岩性、矿床成因、井深和技术区分储量与产出', () => {
    const c = context();
    c.deposits = {
        count: 1,
        resource: [Geology.resources.indexOf('tin')],
        regionId: [1],
        grade: [255],
        depthClass: [2],
        origin: [0],
        reserveClass: [5],
        extractionRisk: [0]
    };
    const vein = { ...R.source('vein'), mineral: 'tin', rock: '3' };
    assert.ok(R.evaluate(product(vein), c).output > 0);
    assert.equal(R.evaluate(product({ ...vein, depth: 1 }), c).output, 0);
    assert.equal(R.evaluate(product({ ...vein, rock: '4' }), c).potential, 0);
    assert.equal(R.evaluate(product({ ...vein, template: 'placer' }), c).potential, 0);
    const early = R.evaluate(product(vein), { ...c, stage: 4 });
    assert.ok(early.potential > 0);
    assert.equal(early.output, 0);
    const geo = { identity: { seed: c.seed }, regionSummary: c.summary, deposits: c.deposits };
    const restricted = (minDepth, maxDepth, depth = 3) => R.validate(product({ ...vein, minDepth, maxDepth, depth }));
    for (const x of [restricted(0, 1), restricted(3, 3)]) {
        assert.equal(R.evaluate(x, c).potential, 0);
        assert.equal(R.miningPlan(geo, [x], 'survey').products[0], undefined);
        assert.equal(R.miningPlan(geo, [x]).shares[0], 0);
    }
    const unmined = restricted(2, 2, 1);
    assert.ok(R.miningPlan(geo, [unmined], 'survey').products[0]);
    assert.equal(R.miningPlan(geo, [unmined]).shares[0], 0);
    assert.equal(R.miningPlan(geo, [restricted(2, 2)]).shares[0], vein.share / 100);
    assert.throws(() => restricted(2, 1), /埋深/);
    assert.throws(() => restricted(-1, 3), /埋深/);
});
test('资源库 • 自定义物品按生产途径套用储量规则，恢复率可为小数或零', () => {
    for (const [id, expected] of [
        ['wildwood', [8, 3, true]],
        ['understory', [1, 40, false]],
        ['woodhunt', [0.8, 15, false]],
        ['shore', [2, 25, false]],
        ['grassland', [1, 30, false]]
    ]) {
        const { stockDensity, regenRate, localForest } = R.stockDefaults([R.source(id)]);
        assert.deepEqual([stockDensity, regenRate, localForest], expected);
    }
    const custom = product(R.source('dryland'), R.source('conifer'), R.source('wildwood'));
    assert.equal(R.stockDefaults(custom.sources).stockDensity, 8);
    const auto = R.validate(custom);
    assert.equal(auto.regenRate, undefined);
    assert.equal(auto.stockDensity, undefined);
    for (const regenRate of [0, 2.5, 100]) {
        const copy = R.validate({ ...auto, id: 'custom-copy', stockDensity: 15.75, regenRate });
        assert.equal(copy.stockDensity, 15.75);
        assert.equal(copy.regenRate, regenRate);
    }
    for (const bad of [-1, '1', Infinity, NaN, null]) {
        assert.throws(() => R.validate({ ...custom, stockDensity: bad }), /储量密度/);
        assert.throws(() => R.validate({ ...custom, regenRate: bad }), /年恢复率/);
    }
    assert.throws(() => R.validate({ ...custom, stockDensity: 0 }), /储量密度/);
    assert.throws(() => R.validate({ ...custom, regenRate: 100.1 }), /年恢复率/);
    for (const id of ['copper', 'salt', 'freshwater', 'rice']) {
        assert.equal(R.stockDefaults(item(id).sources), undefined);
        assert.throws(() => R.validate({ ...item(id), regenRate: 5 }), /只适用于/);
    }
});

test('资源库 • 物品出产率和稀有度默认为原产量及全部合适产区，导入严格校验范围', () => {
    assert.ok(items.every((x) => x.yieldRate === 100 && x.rarity === 0));
    for (const [key, max] of [
        ['yieldRate', 500],
        ['rarity', 100]
    ]) {
        for (const value of [0, max]) assert.equal(R.validate({ ...item('cattle'), [key]: value })[key], value);
        for (const value of [-1, max + 1, 1.5, NaN, undefined, '50', Infinity])
            assert.throws(() => R.validateAll([{ ...item('cattle'), [key]: value }]));
    }
});
test('资源库 • 多个来源先分摊地区产能再换算出产率，物种天然适生不受生产倍率影响', () => {
    const c = { ...context({ pasturePotential: 0.9 }), capacity: 60 };
    const cow = c.species.findIndex((s) => s.id === 'cattle');
    const base = product(R.source('grassland', 'cattle'), R.source('pen', 'cattle'));
    for (const yieldRate of [0, 25, 100, 250, 500]) {
        const good = { ...base, yieldRate };
        const v = R.evaluate(good, c);
        assert.equal(v.output, 0.6 * yieldRate);
        assert.equal(v.potential, yieldRate);
        assert.equal(
            v.sources.reduce((n, s) => n + s.output, 0),
            v.output
        );
        assert.equal(R.distribution(c, [good], 'resources')[0], v.output);
        assert.equal(R.distribution(c, [good], 'biodiversity')[cow], R.distribution(c, [], 'biodiversity')[cow]);
    }
});
test('资源库 • 稀有度按物品和地区固定抽取，跨来源、矿床与专题图一致，加大时只减少产区', () => {
    const c = context();
    c.deposits = {
        count: 2,
        resource: Array(2).fill(Geology.resources.indexOf('tin')),
        regionId: [1, 1],
        grade: [255, 255],
        depthClass: [0, 0],
        origin: [0, 1],
        reserveClass: [5, 5],
        extractionRisk: [0, 0]
    };
    // 固定两条途径的出现率，只检验同一物品的稀有度抽样。
    const good = R.validate(
        product(
            { ...R.source('vein'), mineral: 'tin', chance: 100 },
            { ...R.source('placer'), mineral: 'tin', chance: 100 }
        )
    );
    const counts = [0, 0, 0, 0];
    for (let seed = 1; seed <= 100; seed++) {
        const geo = { identity: { seed }, regionSummary: c.summary, deposits: c.deposits };
        const region = { ...c, seed };
        let available = true;
        for (const [i, rarity] of [0, 25, 75, 100].entries()) {
            const x = { ...good, rarity };
            const value = R.evaluate(x, region);
            if (!available) assert.equal(value.output, 0);
            available = value.output > 0;
            counts[i] += Number(available);
            assert.ok(value.sources.every((s) => s.output > 0 === available));
            assert.ok(R.miningPlan(geo, [x]).shares.every((share) => share > 0 === available));
            assert.equal(R.distribution(region, [x], 'resources')[0], value.output);
            assert.equal(R.evaluate({ ...x, label: '改名', sources: [x.sources[0]] }, region).output > 0, available);
        }
    }
    assert.equal(counts[0], 100);
    assert.equal(counts[3], 0);
    assert.ok(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > counts[3]);
});
test('资源库 • 同种子下相邻编号物品有各自的产区，调换顺序不重新抽取', () => {
    const c = context();
    const n = 100;
    for (const [key, values] of Object.entries(c.summary)) {
        if (key !== 'regionCount') c.summary[key] = new Array(n + 1).fill(values[1]);
    }
    c.summary.regionCount = n;
    const a = { ...item('freshwater'), id: 'custom_1', rarity: 50 };
    const b = { ...a, id: 'custom_2', label: '山泉' };
    let distinct = 0;
    for (let region = 1; region <= n; region++) {
        const read = (goods) => R.distribution({ ...c, region }, goods, 'resources');
        const scores = read([a, b]);
        assert.deepEqual(scores, read([b, a]).reverse());
        if (scores[0] !== scores[1]) distinct++;
    }
    assert.ok(distinct > 25 && distinct < 75);
});
test('资源库 • 同一物品可经多种途径取得，按比例分摊地区产能', () => {
    const a = { ...R.source('grassland', 'cattle'), chance: 100, share: 100 },
        b = { ...R.source('pen', 'cattle'), chance: 100, share: 50 };
    const x = R.validate(product(a, b));
    // 牧草多于秸秆，两处饲料潜力一致，开发份额为二比一。
    const v = R.evaluate(x, { ...context({ pasturePotential: 0.9 }), capacity: 60 });
    assert.equal(v.output, 60);
    assert.deepEqual(
        v.sources.map((s) => s.output),
        [40, 20]
    );
    const y = R.validate(product({ ...a, chance: 50 }));
    const c = context();
    assert.deepEqual(R.evaluate(y, c), R.evaluate({ ...y, label: '改名', id: 'another' }, c));
    assert.equal(R.evaluate(product({ ...a, chance: 0 }), c).output, 0);
    assert.equal(R.evaluate(product(a), { ...c, layer: 'cave' }).output, 0);
    const cave = product(R.source('cavern', 'mushroom'));
    assert.equal(R.evaluate(cave, c).output, 0);
    assert.ok(R.evaluate(cave, { ...c, layer: 'cave' }).output > 0);
});
test('专题图 • 资源色标唯一，实际产出与逐项查询一致，顺序随资源库', () => {
    assert.equal(new Set(items.map((x) => x.color.join(','))).size, items.length);
    const c = { ...context(), capacity: 35 };
    const reversed = [...items].reverse();
    const v = R.distribution(c, reversed, 'resources');
    assert.ok(v instanceof Float32Array);
    assert.deepEqual(
        v,
        Float32Array.from(reversed, (x) => R.evaluate(x, c).output)
    );
    assert.ok(v.some((x) => x > 0));
    assert.ok(v.every((x) => x <= 35));
    assert.ok(R.distribution({ ...c, capacity: 0 }, items, 'resources').every((x) => x === 0));
    assert.deepEqual(R.distribution({ ...c, region: 0 }, items, 'resources'), new Float32Array(items.length));
});
test('专题图 • 智慧人口依区块实况，无关联产出的非智慧物种按自然分布', () => {
    const c = context();
    const get = (id) => c.species.find((s) => s.id === id);
    const species = [get('human'), get('cattle'), get('dragon')];
    const local = { ...c, species };
    const fit = R.distribution(local, [], 'biodiversity');
    assert.ok(fit instanceof Float32Array);
    assert.ok(fit[0] > 0 && fit[1] > 0);
    const populationShares = new Map([['human', 0.8]]);
    const measured = R.distribution(
        { ...local, populationShares, species: [species[0], { ...species[1], resourceEnabled: false }, species[2]] },
        items,
        'biodiversity'
    );
    assert.deepEqual([...measured], [80, fit[1], 0]);
    assert.equal(
        R.distribution({ ...local, species: [{ ...species[1], temperature: [-20, 1] }] }, [], 'biodiversity')[0],
        0
    );
});
test('专题图 • 同一物种可兼用狩猎与畜牧，产能只分摊一次，生产限制不改变天然分布', () => {
    const c = { ...context(), capacity: 36 };
    const index = c.species.findIndex((s) => s.id === 'deer');
    c.species = c.species.map((s) => (s.id === 'deer' ? { ...s, uses: ['hunt', 'herd'] } : s));
    const deer = R.validate({
        ...product(R.source('woodhunt', 'deer')),
        sources: ['woodhunt', 'grassland'].map((id) => ({ ...R.source(id, 'deer'), chance: 100, share: 100 }))
    });
    const sampled = R.evaluate(deer, c);
    assert.ok(sampled.sources.every((route) => route.output > 0));
    assert.equal(sampled.output, c.capacity);
    assert.deepEqual([...R.contributions(deer, sampled)], [['deer', sampled.output]]);
    assert.equal(R.distribution(c, [deer], 'resources')[0], sampled.output);
    const score = (ctx, items) => R.distribution(ctx, items, 'biodiversity')[index];
    assert.equal(score(c, [deer]), score(c, []));
    assert.equal(score({ ...c, capacity: 0 }, [deer]), score(c, []));
    assert.equal(score(c, [product({ ...R.source('pen', 'deer'), pen: false })]), score(c, []));
    assert.ok(score(c, []) > 0);
});
test('种植 • 肥力只折算种植途径，不重复调整口粮承载或改变天然分布', () => {
    const site = { growingTemp: 21, arableSlopeShare: 0.63, irrigationRel: 0.65, seasonalWaterBalance: -80 };
    const rich = context({ ...site, cropSoilFactor: 1 });
    const poor = context({ ...site, cropSoilFactor: 0.5 });
    const crops = ['rice', 'wheat', 'tea', 'fruit'].map(item);
    for (const crop of crops) {
        for (const source of crop.sources) {
            const isolated = { ...crop, sources: [{ ...source, chance: 100 }] };
            const high = R.evaluate(isolated, rich).output;
            const low = R.evaluate(isolated, poor).output;
            const ratio = source.template === 'understory' ? 1 : 0.5;
            assert.ok(high > 0, source.template);
            assert.ok(Math.abs(low - high * ratio) < 0.06, source.template); // 产量保留一位小数
            assert.equal(R.distribution(poor, [isolated], 'resources')[0], Math.fround(low));
        }
    }
    for (const id of ['cattle', 'timber', 'freshwater']) assert.deepEqual(R.evaluate(item(id), rich), R.evaluate(item(id), poor));
    assert.deepEqual(R.distribution(rich, items, 'biodiversity'), R.distribution(poor, items, 'biodiversity'));
    const staple = { ...item('wheat'), yieldRate: 150 };
    const food = (c) => R.foodFactors({ identity: { seed: c.seed }, regionSummary: c.summary }, [staple], c.species);
    assert.ok(food(rich).total[1] > 1);
    assert.deepEqual(food(rich), food(poor));
});
test('专题图 • 农业工程提高粮食产量，天然适生与畜牧产量不变', () => {
    const c = context({ arableSlopeShare: 0.63 });
    const withWorks = { ...c, farmBonus: 0.15 };
    const wheat = item('wheat');
    const idx = c.species.findIndex((s) => s.id === 'deer');
    assert.ok(idx >= 0);
    const before = R.evaluate(wheat, c);
    const after = R.evaluate(wheat, withWorks);
    assert.ok(before.output > 0 && after.output > before.output);
    assert.equal(R.distribution(withWorks, items, 'biodiversity')[idx], R.distribution(c, [], 'biodiversity')[idx]);
    assert.equal(R.distribution(withWorks, [wheat], 'resources')[0], Math.fround(after.output));
    assert.deepEqual(R.evaluate(item('cattle'), withWorks), R.evaluate(item('cattle'), c));
});
test('专题图 • 河鱼、海鱼按通水和海冰判定，海底与地表分层', () => {
    const species = ['riverfish', 'seafish'].map((id) => HumanRules.SPECIES.find((s) => s.id === id));
    function scores(env, layer = 'surface') {
        return [...R.distribution({ ...context(env), species, layer }, [], 'biodiversity')];
    }
    const inland = scores({});
    assert.ok(inland[0] > 90 && inland[1] === 0);
    const wildlife = species.map((s) => ({ ...s, resourceEnabled: false, uses: [] }));
    assert.deepEqual([...R.distribution({ ...context({}), species: wildlife }, [], 'biodiversity')], inland);
    const shore = { riverWetMask: 0, floodplainShare: 0, irrigationRel: 0.15, gwWellAccess: 1 };
    assert.equal(scores(shore)[0], 0);
    assert.ok(scores({ ...shore, riverAuxMask: 128 })[0] > 0);
    const coast = { riverWetMask: 0, floodplainShare: 0, marineFishPotential: 0.75 };
    const coastal = scores(coast);
    assert.ok(coastal[0] === 0 && coastal[1] > 60 && coastal[1] <= 75);
    assert.deepEqual(scores({ ...coast, iceMonthMask: 4095 }), [0, 0]);
    assert.deepEqual(scores(coast, 'seabed'), [0, 75]);
    // 统一捕捞投入，让通水与海冰决定可捕捞量。
    const fisheries = species.map(({ id }) => ({
        ...item(id),
        sources: item(id).sources.map((s) => ({ ...s, chance: 100, share: 100 }))
    }));
    const catchAt = (env) => [...R.distribution(context(env), fisheries, 'resources')];
    assert.deepEqual(catchAt({}), [Math.fround(R.evaluate(fisheries[0], context()).output), 0]);
    assert.deepEqual(catchAt(coast), [0, Math.fround(R.evaluate(fisheries[1], context(coast)).output)]);
    assert.ok(catchAt({})[0] > 90 && catchAt(coast)[1] > 60);
    assert.deepEqual(catchAt({ ...coast, iceMonthMask: 4095 }), [0, 0]);
});
test('资源库 • 十类需求按用途权重分配，导入不强制凑成百分比', () => {
    const expected = [
        'food',
        'water',
        'clothing',
        'housing',
        'fuel',
        'tools',
        'transport',
        'military',
        'health',
        'luxury'
    ];
    assert.deepEqual(
        R.needs.map((x) => x.id),
        expected
    );
    assert.ok(R.needs.every((x) => x.label && x.description));
    assert.deepEqual(new Set(items.flatMap((x) => Object.keys(x.needs))), new Set(expected));
    for (const x of items) assert.ok(Object.keys(x.needs).length, x.label);
    assert.ok(item('iron').needs.tools > item('iron').needs.military);
    assert.ok(item('salt').needs.food > item('salt').needs.health);
    const custom = product(R.source('vein'));
    custom.needs = { tools: 1, military: 100, health: 91 };
    const [imported] = R.validateAll(JSON.parse(JSON.stringify([custom])));
    assert.deepEqual(imported.needs, custom.needs);
    const own = R.validate(custom);
    own.needs.tools = 32;
    assert.equal(custom.needs.tools, 1);
    const defaults = R.defaults();
    defaults.find((x) => x.id === 'salt').needs.food = 1;
    assert.equal(R.defaults().find((x) => x.id === 'salt').needs.food, item('salt').needs.food);
    const { needs, ...missing } = custom;
    assert.throws(() => R.validate(missing), /用途/);
    for (const bad of [
        null,
        {},
        [],
        ['fuel'],
        { food: 0 },
        { fuel: 101 },
        { tools: 0.5 },
        { health: -3 },
        { tools: true },
        { water: '2' },
        { fuel: NaN },
        { luxury: Infinity },
        { ...needs, unlisted: 4 },
        JSON.parse('{"__proto__":2}')
    ]) {
        assert.throws(() => R.validateAll([{ ...custom, needs: bad }]));
    }
});
test('资源库 • 矿床按地理、深度与来源分配，多个产品共享同一处开采上限', () => {
    const { summary, seed } = context();
    const index = Geology.resources.indexOf('tin');
    const geo = {
        identity: { seed },
        regionSummary: summary,
        surface: { rockDisplay: [3, 3, 3, 3] },
        deposits: {
            count: 4,
            headCell: [0, 1, 2, 3],
            regionId: [1, 1, 1, 0],
            resource: [index, index, index, index],
            depthClass: [0, 2, 0, 0],
            origin: [0, 0, 1, 0]
        }
    };
    const a = { ...R.source('vein'), mineral: 'tin', rock: '3', share: 30, depth: 1 };
    const b = { ...a, share: 90, depth: 2, habitats: ['plain'] };
    const c = { ...a, template: 'placer', share: 25 };
    const { enabled, shares, products } = R.miningPlan(geo, [product(a, c), { ...product(b), id: 'custom' }]);
    assert.equal(enabled[index], 1);
    assert.equal(
        enabled.reduce((a, b) => a + b),
        1
    );
    assert.deepEqual([...shares], [1, 0.9, 0.25, 0]);
    assert.deepEqual(products[0], [
        { id: 'fantasy', share: 30, claim: 30 },
        { id: 'custom', share: 90, claim: 90 }
    ]);
    assert.deepEqual(products[1], [{ id: 'custom', share: 90, claim: 90 }]);
    assert.deepEqual(products[2], [{ id: 'fantasy', share: 25, claim: 25 }]);
    assert.equal(products[3], undefined);
    const scaled = { ...product(a), yieldRate: 200, eraRates: { 5: 0, 6: 150 } };
    assert.deepEqual(R.miningPlan(geo, [scaled], 'survey').products[0], [{ id: 'fantasy', share: 0, claim: 30 }]);
    assert.equal(R.miningPlan(geo, [scaled], 'extraction', 5).products[0], undefined);
    assert.deepEqual(R.miningPlan(geo, [scaled], 'extraction', 6).products[0], [{ id: 'fantasy', share: 90, claim: 30 }]);
    for (const bad of [{ share: 0 }, { chance: 0 }, { rock: '4' }, { habitats: ['coast'] }, { mineral: 'iron' }]) {
        const p = R.miningPlan(geo, [product({ ...a, ...bad })]);
        assert.ok(!p.shares.some(Boolean));
        assert.ok(!p.products.some(Boolean));
    }
    assert.ok(!R.miningPlan(geo, []).enabled.some(Boolean));
});
test('资源库 • 仅对符合成因的矿种分摊需求，备选途径不重复计入', () => {
    assert.deepEqual(
        R.mineralsFor('placer').map((x) => x.id),
        ['tin', 'precious']
    );
    assert.deepEqual(
        R.mineralsFor('weathered').map((x) => x.id),
        ['salt', 'iron']
    );
    const a = product({ ...R.source('vein'), share: 60 }, { ...R.source('placer'), share: 40 });
    const b = product({ ...R.source('vein'), mineral: 'tin', chance: 20, share: 100 });
    const table = R.mineralShares([a, b]);
    const at = (key) => table.map((row) => row[Geology.resources.indexOf(key)]);
    assert.deepEqual(at('tin'), [0.75, 0.25]);
    assert.deepEqual(at('salt'), [0, 0]);
    assert.deepEqual(at('oil'), [0, 0]);
    assert.deepEqual(at('iron'), [1, 0]);
    assert.throws(() => R.validate(product({ ...R.source('vein'), mineral: 'coal' })), /成因/);
    const { enabled } = R.miningPlan({ regionSummary: null, deposits: { count: 0 } }, [product(R.source('placer'))]);
    assert.deepEqual(
        Geology.resources.filter((_, k) => enabled[k]),
        ['tin', 'precious']
    );
});
test('资源库 • 拒绝无效引用、重复产地及非法数值，允许清空启用列表', () => {
    const s = R.source('grassland', 'cattle');
    for (const bad of [
        { template: 'none' },
        { species: '' },
        { habitats: ['bad'] },
        { chance: -1 },
        { winter: 101 },
        { open: NaN },
        { rock: '2' }
    ]) {
        assert.throws(() => R.validate(product({ ...s, ...bad })));
    }
    assert.throws(() => R.validate(product(s, { ...s, habitats: ['plain'] })), /重复/);
    assert.throws(() => R.validateAll([product(s), product(R.source('vein'))]), /重复/);
    assert.deepEqual(R.validateAll([]), []);
});

test('单一起源沿适生区推进，新大陆原生种不得跨出原大陆，开发份额不改变自然分布', () => {
    require('../site/engine/core/history/regions.js');
    const c = context({ primevalForest: 0.85 });
    const summary = { regionCount: 4 };
    for (const [key, values] of Object.entries(c.summary)) {
        if (Array.isArray(values)) summary[key] = Array(5).fill(values[1]);
    }
    const deer = { ...c.species.find((s) => s.id === 'deer'), origin: 'single', habitats: ['forest'] };
    const species = [deer];
    const route = { ...R.source('woodhunt', deer.id), share: 50, chance: 100 };
    const venison = { ...product(R.source('woodhunt', 'deer')), sources: [route] };
    const geo = { identity: { seed: c.seed, endYear: 4600 }, regionSummary: summary };
    const graph = {
        Heap: HistoryRegions.Heap,
        newW: [0, 0, 0, 0, 0],
        off: [0, 0, 1, 3, 5, 6],
        nbr: [2, 1, 3, 2, 4, 3],
        eid: [0, 0, 1, 1, 2, 2],
        edges: [{ km: 80 }, { km: 80 }, { km: 80 }]
    };
    const times = (g) => R.timing(geo, species, 1, { R: g }).arrivals.get(deer.id);
    const open = times(graph);
    const home = open.indexOf(0);
    assert.equal(open.filter((year) => year === 0).length, 1);
    assert.ok(open.slice(1).every(Number.isFinite));
    const adjacent = home === 4 ? 3 : home + 1;
    const local = (year) => ({
        ...c,
        summary,
        region: adjacent,
        species,
        ...R.timing(geo, species, adjacent, { R: graph, year })
    });
    const before = local(open[adjacent] - 1);
    const after = local(open[adjacent]);
    const found = (ctx) => R.distribution(ctx, [], 'biodiversity')[0];
    assert.equal(found(before), 0);
    assert.ok(found(after) > 0);
    assert.equal(R.evaluate(venison, before).output, 0);
    assert.ok(R.evaluate(venison, after).output > 0);
    assert.ok(found({ ...before, species: [{ ...deer, origin: 'multiple' }] }) > 0);
    assert.equal(R.evaluate({ ...venison, yieldRate: 0 }, after).output, 0);
    assert.equal(found(after), found(local(4800)));
    summary.landmassId = [0, 1, 1, 1, 1];
    summary.landmassId[home] = 2;
    const island = { ...graph, newW: graph.newW.slice() };
    island.newW[home] = 1;
    assert.equal(times(island)[home], 0);
    assert.equal(times(island)[adjacent], Infinity);
    const distant = { ...graph, newW: graph.newW.slice() };
    distant.newW[adjacent] = 1;
    assert.ok(times(distant)[adjacent] > 4450);
    assert.deepEqual(times({ ...graph }), open);
});

test('时代修正与世界年份同步，保留当地技术限制，停产不抹除矿床和适生度', () => {
    const c = context();
    const eraRates = { 5: 0, 6: 50, 7: 100, 8: 150 };
    assert.deepEqual([1800, 3499, 3500, 4449, 4450, 4779, 4780].map(R.eraFor), [5, 5, 6, 6, 7, 7, 8]);
    const water = { ...item('freshwater'), eraRates };
    const at = (year) => R.evaluate(water, { ...c, stage: 2, year });
    assert.equal(at(3000).output, 0);
    assert.equal(at(3000).potential, at(4800).potential);
    assert.ok(at(3800).output > 0);
    assert.equal(at(4800).output, 3 * at(3800).output);
    const deposits = {
        count: 1,
        resource: [Geology.resources.indexOf('tin')],
        regionId: [1],
        depthClass: [1],
        origin: [0],
        grade: [200],
        reserveClass: [4],
        extractionRisk: [0]
    };
    const geo = { identity: { seed: c.seed }, regionSummary: c.summary, deposits };
    const tin = { ...item('tin'), eraRates };
    const share = (year) => R.miningPlan(geo, [tin], 'extraction', R.eraFor(year)).shares[0];
    assert.equal(share(3300), 0);
    assert.ok(share(3700) > 0);
    assert.equal(share(3700) * 2, share(4500));
    assert.ok(R.miningPlan(geo, [tin], 'survey').products[0]);
    assert.equal(R.evaluate(tin, { ...c, year: 4800, stage: 0, deposits }).output, 0);
    assert.throws(() => R.validate({ ...tin, eraRates: { 6: 501 } }));
    assert.throws(() => R.validate({ ...tin, eraRates: { 1: 99 } }));
});

test('自然存量 • 自定义林产按当地面积和适生度形成，十年步和余年与逐年结算一致', () => {
    const c = context({ primevalForest: 1, forestRegenRate: 0.053 });
    const geo = { identity: { seed: c.seed, endYear: 36 }, regionSummary: c.summary };
    const source = { ...R.source('wildwood', ''), chance: 100, share: 100 };
    const wood = R.validate({
        ...product(source),
        id: 'customwood',
        label: '雪杉',
        stockDensity: 1,
        regenRate: 2.5
    });
    const start = (item) => R.renewableSupply(geo, [item], [], { area: [0, 100] });
    const record = (simulation, year, years, people) => {
        const s = simulation.update(year, years, () => people)[wood.id];
        return [s.initial[1], s.remaining[1], s.quantity[1], s.regeneration[1]];
    };
    const run = start(wood);
    assert.deepEqual(record(run, 0, 10, 1000), [100, 100, 12.25, 2.5]);
    assert.deepEqual(record(run, 10, 10, 1000), [100, 2.5, 2.5, 2.5]);
    assert.deepEqual(record(run, 20, 10, 0), [100, 2.5, 0, 2.5]);
    assert.deepEqual(record(run, 30, 6, 0), [100, 27.5, 0, 2.5]);
    assert.deepEqual(record(run, 36, 0, 1000), [100, 42.5, 25, 2.5]);
    const annual = start(wood);
    for (let year = 0; year < 36; year++) record(annual, year, 1, year < 20 ? 1000 : 0);
    assert.deepEqual(record(run, 36, 0, 1000), record(annual, 36, 0, 1000));
    assert.deepEqual(record(run, 36, 100, 0), [100, 42.5, 0, 0.575]);
    assert.deepEqual(record(run, 136, 0, 0), [100, 100, 0, 0]);
    const idle = start({ ...wood, yieldRate: 0 });
    assert.deepEqual(record(idle, 0, 10, 1000), [100, 100, 0, 0]);
    const closed = start({ ...wood, regenRate: 0, stockDensity: 7.65 });
    assert.equal(record(closed, 0, 0, 0.1)[3], 0);
    const noRegen = start({ ...wood, regenRate: 0 });
    assert.deepEqual(record(noRegen, 0, 10, 1000), [100, 100, 10, 0]);
    assert.deepEqual(record(noRegen, 10, 0, 1000), [100, 0, 0, 0]);
    assert.equal(R.evaluate(wood, { ...c, stocks: noRegen.stocks }).output, 0);
    assert.equal(R.evaluate(wood, c).output, 100);
    const { regenRate, ...automatic } = wood;
    assert.ok(Math.abs(record(start(automatic), 0, 1, 1000)[3] - 5.3) < 1e-9);
});

test('自然存量 • 耕作与采集共存，采空只影响采集、供需与口粮，不改写环境', () => {
    const c = context({ primevalForest: 1, forestRegenRate: 0.053 });
    const geo = { identity: { seed: c.seed, endYear: 10 }, regionSummary: c.summary };
    const sources = ['dryland', 'understory'].map((t) => ({ ...R.source(t, ''), chance: 100, share: 30 }));
    const fruit = R.validate({
        ...product(...sources),
        id: 'wildfruit',
        label: '野果',
        needs: { food: 100 },
        stockDensity: 0.1,
        regenRate: 0
    });
    const items = [fruit];
    const run = R.renewableSupply(geo, items, [], { area: [0, 10] });
    const before = R.evaluate(fruit, c);
    const food = () => R.foodFactors(geo, items, [], { year: 10, stocks: run.stocks }).total[1];
    const full = food();
    run.update(0, 10, () => 1000);
    const stocks = run.update(10, 0, () => 1000);
    const after = R.evaluate(fruit, { ...c, stocks });
    assert.ok(before.sources.every((s) => s.output > 0));
    assert.equal(after.sources[1].output, 0);
    assert.equal(after.sources[0].output, before.sources[0].output);
    assert.equal(after.potential, before.potential);
    assert.ok(food() < full);
});

function harvestFixture(list, species = []) {
    const c = context({ primevalForest: 1, forestRegenRate: 0.053 });
    const geo = { identity: { seed: c.seed, endYear: 3526 }, regionSummary: c.summary };
    const sim = R.renewableSupply(geo, R.validateAll(list), species, { area: [0, 100] });
    return (year, years, people = 1000) => {
        const stocks = sim.update(year, years, () => people);
        return Object.fromEntries(list.map((good) => {
            const stock = stocks[good.id];
            const view = R.evaluate(good, { ...c, year, species, stocks });
            const projected = R.annual(good, R.stockPortion(good, view), people);
            assert.ok(Math.abs(projected - stock.quantity[1]) < 1e-8, good.label);
            if (years <= 1) assert.ok(stock.quantity[1] <= stock.remaining[1] + 1e-8);
            return [good.id, ['initial', 'remaining', 'quantity', 'regeneration'].map((key) => stock[key][1])];
        }));
    };
}

test('共享林地 • 增加自定义木材不增加储量、年产或恢复，跨时代只扣一次', () => {
    const route = { ...R.source('wildwood'), chance: 100, share: 100 };
    const woods = ['cedar', 'fir', 'oak'].map((id) => ({
        ...product(route), id, stockDensity: 1, regenRate: 2.5
    }));
    const single = harvestFixture([woods[0]]);
    const many = harvestFixture(woods);
    const sum = (rows) => rows.reduce((a, b) => a.map((v, i) => v + b[i]));
    for (const args of [[3499, 1], [3500, 9], [3509, 10], [3519, 7, 0], [3526, 0], [3526, 0]]) {
        const { cedar } = single(...args);
        const batch = many(...args);
        assert.deepEqual(batch.oak, batch.fir);
        assert.ok(sum(Object.values(batch)).every((v, i) => Math.abs(v - cedar[i]) < 1e-8));
    }
    const closed = { ...woods[1], eraRates: { 5: 0 } };
    const limited = harvestFixture([closed, woods[0], { ...woods[2], rarity: 100 }]);
    assert.deepEqual(limited(3499, 1).cedar, [100, 100, 25, 2.5]);
    const next = limited(3500, 1);
    assert.deepEqual(next.oak, [0, 0, 0, 0]);
    assert.deepEqual(sum(Object.values(next)), [100, 77.5, 25, 2.5]);
});

test('共享林地 • 不同途径和单位按林地面积结算，独立的林下采集不占采伐量', () => {
    const make = (type, unit, stockDensity) => ({
        ...product({ ...R.source(type), chance: 100, share: 100 }),
        id: type, unit, stockDensity, regenRate: 0
    });
    const log = make('wildwood', '方', 4);
    const stick = make('riparian', '捆', 2);
    const berry = make('understory', '筐', 1);
    const run = harvestFixture([stick, berry, log]);
    const first = run(0, 1);
    const next = run(1, 1);
    const area = (r, k) => r.wildwood[k] / 4 + r.riparian[k] / 2;
    assert.ok(first.riparian[2] > 0 && first.wildwood[2] > 0);
    assert.ok(Math.abs(area(first, 0) - 100) < 1e-8);
    assert.ok(Math.abs(area(next, 1) + area(first, 2) - 100) < 1e-8);
    assert.deepEqual(first.understory, harvestFixture([berry])(0, 1).understory);
    const reversed = harvestFixture([log, berry, stick]);
    reversed(0, 1);
    assert.deepEqual(next, reversed(1, 1));
});

test('同批猎获 • 单独取肉、肉皮联产与追加自定义产物消耗相同，恢复和耗尽同步', () => {
    const game = ['meat', 'hides'].map((id) => ({
        ...item(id), sources: [{ ...R.source('woodhunt'), chance: 100, share: 100 }], eraRates: {}, regenRate: 0
    }));
    const bone = { ...game[1], id: 'bone', label: '兽骨', unit: '根', yieldRate: 50 };
    const solo = harvestFixture([game[0]]);
    const both = harvestFixture(game);
    const all = harvestFixture([bone, ...game]);
    for (let year = 0; year < 5; year++) {
        const { meat } = solo(year, 1);
        const pair = both(year, 1);
        const extra = all(year, 1);
        assert.deepEqual(pair.meat, meat);
        assert.deepEqual(extra.meat, meat);
        assert.deepEqual(extra.hides, pair.hides);
        const animals = Math.max(0, 80 - year * 25);
        assert.ok(Math.abs(meat[1] / 0.68 - animals) < 1e-8);
        assert.ok(Math.abs(pair.hides[1] / 0.32 - animals) < 1e-8);
        assert.ok(Math.abs(extra.bone[2] - Math.min(25, animals) * 0.16) < 1e-8);
        assert.ok(Math.abs(meat[2] / 17 - pair.hides[2] / 8) < 1e-8);
    }
    const growing = harvestFixture(game.map((g) => ({ ...g, regenRate: 10 })));
    const { meat, hides } = growing(0, 10);
    assert.ok(Math.abs(meat[3] / 0.68 - 8) < 1e-8 && Math.abs(hides[3] / 0.32 - 8) < 1e-8);
    const last = growing(10, 0);
    assert.ok(Math.abs(last.meat[1] / 0.68 - 8) < 1e-8 && Math.abs(last.hides[1] / 0.32 - 8) < 1e-8);
});

test('同批猎获 • 两种具名动物独立，合并来源的成品逐个按实际猎获量结算', () => {
    const species = ['deer', 'boar'].map(id => ({
        id, habitats: ['forest'], intelligent: false, resourceEnabled: true, uses: ['hunt']
    }));
    const [deer, boar] = species.map(({ id }) => ({ ...R.source('woodhunt', id), chance: 100, share: 50 }));
    const make = (id, ...sources) => ({ ...product(...sources), id, shared: true, regenRate: 0 });
    const venison = { ...make('venison', deer), stockDensity: 0.1 };
    const pork = make('pork', boar);
    const pelts = make('pelts', deer, boar);
    const alone = harvestFixture([pork], species);
    const together = harvestFixture([venison, pork, pelts], species);
    for (const year of [0, 1, 2]) {
        const row = together(year, 1);
        assert.deepEqual(row.pork, alone(year, 1).pork);
        assert.ok(Math.abs(row.pelts[2] - row.venison[2] - row.pork[2]) < 1e-8);
        assert.ok(row.pork[2] > 0);
        if (year) assert.equal(row.venison[2], 0);
    }

    // 在通用猎物里同时列出两种动物，也不能让鹿群枯竭连带耗尽野猪。
    const wild = { ...R.source('woodhunt'), chance: 100, share: 50 };
    const game = make('game', wild, deer, boar);
    const generic = harvestFixture([make('game', wild)])(0, 1).game;
    const listed = harvestFixture([game], species)(0, 1).game;
    assert.ok(listed.every((value, i) => Math.abs(value - generic[i]) < 1e-8));
    const local = harvestFixture([game, venison, pork], species);
    const first = local(0, 1);
    const next = local(1, 0);
    assert.equal(next.venison[1], 0);
    assert.ok(next.pork[2] > 0);
    assert.ok(Math.abs(next.pork[1] + first.pork[2] - first.pork[1]) < 1e-8);
});
