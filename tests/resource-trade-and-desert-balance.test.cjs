'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

const catalog = ResourceRules.defaults();
const byId = (id) => catalog.find((x) => x.id === id);

function makeSample(goods, irrigation = [0, 1, 0.4, 0]) {
    const base = {
        coldestMonthT: 12,
        irrigationRel: 0,
        riverWetMask: 0,
        floodplainShare: 0.15,
        arableSlopeShare: 0.8,
        primevalForest: 0.6,
        pasturePotential: 0.6,
        winterForage: 0.4,
        openTerrainShare: 0.5,
        waterSpacingKm: 40,
        gwWellAccess: 0,
        saltConcentration: 0,
        dominantRock: 2,
        secondaryRock: 1,
        growingSeasonMask: 4095,
        wetSeasonMask: 4095,
        gddBase5: 5000,
        iceMonthMask: 0,
        marineFishPotential: 0.5,
        portCount: 1
    };
    const summary = {
        regionCount: 3,
        ...Object.fromEntries(Object.entries(base).map(([k, v]) => [k, [0, v, v, v]]))
    };
    summary.irrigationRel = irrigation;
    const geo = { regionSummary: summary, identity: { seed: 91, endYear: 1803, magicEnabled: false } };
    const cfg = { speciesLibraries: HumanRules.SPECIES, resourceLibraries: ResourceRules.validateAll(goods) };
    const population = [0, 5000, 5000, 5000];
    const economy = { foodDemand: population, foodAfterFort: population, foodImport: [0, 0, 0, 0] };
    return {
        geo,
        cfg,
        population,
        economy,
        trade: (routes) => ResourceBalance.trade({ geo, cfg, population, economy, routes })
    };
}

test('淡水短途特设 • 仅允许短途陆路小额引水，禁止长途陆路与跨海大宗贩运', () => {
    const water = { ...byId('freshwater'), eraRates: {} };
    const sample = makeSample([water], [0, 1, 0, 0]);
    const nearLand = sample.trade([{ from: 1, to: 2, mode: 'road', edge: 0, days: 2.5 }]);
    assert.equal(nearLand.length, 1);
    assert.equal(nearLand[0].good, 'freshwater');
    assert.equal(nearLand[0].mode, 'road');
    assert.ok(nearLand[0].received > 0 && nearLand[0].received < nearLand[0].sent);
    // 超过 4.5 天陆路或任意海运均禁运淡水。
    assert.deepEqual(sample.trade([{ from: 1, to: 2, mode: 'road', edge: 0, days: 6 }]), []);
    assert.deepEqual(sample.trade([{ from: 1, to: 3, mode: 'sea', edge: -1, lane: 's1', days: 2 }]), []);
});

test('自定义物资 • 原木改名或改作制具仍受同样的荒漠与路程限制', () => {
    const haul = (id, needs, days, arid) => {
        const good = { ...byId('timber'), id, label: id, annualYield: 200, eraRates: {}, needs };
        const sample = makeSample([good], [0, 1, 0, 0]);
        sample.geo.regionSummary.primevalForest = [0, 1, 0, 0];
        return sample.trade([{ from: 1, to: 2, mode: 'road', edge: 0, days, arid }]).map(({ need, sent, received }) => ({
            need,
            sent,
            received
        }));
    };
    const uses = byId('timber').needs;
    const local = haul('timber', uses, 3, 0);
    assert.ok(local.some((flow) => flow.need === 'tools' && flow.received > 0));
    assert.deepEqual(haul('firwood', uses, 3, 0), local);
    for (const id of ['timber', 'firwood']) {
        assert.deepEqual(haul(id, uses, 3, 0.8), []);
        assert.deepEqual(haul(id, { tools: 100 }, 16, 0), []);
    }
});

test('荒漠阻隔与货物分层 • 荒漠高阻断重贱建材与长途粮运，高值轻货仍可通商队且海运运力显著高于陆运', () => {
    const { plant: _pt, ...timberBase } = byId('timber');
    const { plant: _pt2, ...teaBase } = byId('tea');
    const timber = { ...timberBase, id: 'timber', eraRates: {}, sources: [{ ...ResourceRules.source('fresh') }], annualYield: 80 };
    const tea = { ...teaBase, id: 'tea', eraRates: {}, sources: [{ ...ResourceRules.source('fresh') }], annualYield: 60 };
    const sample = makeSample([timber, tea], [0, 1, 0, 0]);

    // 高荒漠陆路（arid = 0.85, days = 16）：木材等重贱建材禁运，高值茶叶商队仍可通行。
    const desertFlows = sample.trade([{ from: 1, to: 2, mode: 'road', edge: 0, days: 16, arid: 0.85 }]);
    assert.ok(desertFlows.some((f) => f.good === 'tea'), '高值轻货应允许穿越荒漠商路');
    assert.ok(!desertFlows.some((f) => f.good === 'timber'), '重贱建材不得穿越高荒漠陆路');

    // 同等 12 天航程、需求充足(衣着需求 40)下，海运单线实际送达量显著大于陆运。
    const cloth = { ...tea, id: 'cloth', label: '布匹', needs: { clothing: 100 }, annualYield: 80 };
    const landOnly = makeSample([cloth], [0, 1, 0, 0]).trade([{ from: 1, to: 2, mode: 'road', edge: 0, days: 12, arid: 0 }]);
    const seaOnly = makeSample([cloth], [0, 1, 0, 0]).trade([{ from: 1, to: 2, mode: 'sea', edge: -1, lane: 's2', days: 12 }]);
    const landQty = landOnly.reduce((s, f) => s + f.received, 0);
    const seaQty = seaOnly.reduce((s, f) => s + f.received, 0);
    assert.ok(seaQty > landQty * 2.5, `海运送达量(${seaQty})应显著高于同程陆运(${landQty})`);

    // 粮食跨荒漠长途（arid = 0.85, days = 14）被拦截，但短途普通陆路可通。
    const grainRun = (km, arid) =>
        HumanEconomy.allocate({
            R: { nR: 2, edges: [{ a: 1, b: 2, km, rough: 0, arid }], weight: [0, 1, 1] },
            human: { total: () => 500, view: () => [{ species: 0, population: 500 }] },
            species: [{ foodNeed: 1 }],
            popTotal: 1000,
            stage: [0, 4, 4],
            potentialAt: (r) => (r === 1 ? 800 : 300),
            effectsAt: () => HumanRules.effects(null),
            trade: { owner: [-1, 0, 1], roadYear: [1], roadSpeed: 32, embargo: () => false },
            year: 200
        });
    assert.equal(grainRun(320, 0.85).flows.length, 0, '长途跨荒漠不得大规模运粮');
    assert.equal(grainRun(96, 0).flows.length, 1, '短途非荒漠陆路应正常运粮');
});

test('风蹄兽魔法造物 • 默认标记 magical=true，非魔法世界物种库自动剔除', () => {
    const sp = HumanRules.SPECIES.find((s) => s.id === 'windhoof');
    const res = byId('windhoof');
    assert.equal(sp?.magical, true);
    assert.equal(res?.magical, true);
    const nonMagic = Config.worldLibraries({
        slibs: { libraries: HumanRules.SPECIES },
        resourceLib: { libraries: ResourceRules.defaults() },
        magic: false
    });
    assert.ok(!nonMagic.speciesLibraries.some((s) => s.id === 'windhoof'));
    assert.ok(!nonMagic.resourceLibraries.some((r) => r.id === 'windhoof'));
    const magicOn = Config.worldLibraries({
        slibs: { libraries: HumanRules.SPECIES },
        resourceLib: { libraries: ResourceRules.defaults() },
        magic: true
    });
    assert.ok(magicOn.speciesLibraries.some((s) => s.id === 'windhoof'));
    assert.ok(magicOn.resourceLibraries.some((r) => r.id === 'windhoof'));
});

test('矿产分层自留 • 金银宝石低于满额即可商业出口，主战铁矿满额自留不削弱本国军备', () => {
    const oreScale = 2 / ResourceRules.oreUnits(1000);
    const runKey = (key, yieldRate) => {
        const R = {
            nR: 3,
            off: [0, 0, 1, 3, 4],
            nbr: [2, 1, 3, 2],
            eid: [0, 0, 1, 1],
            edges: [
                { a: 1, b: 2, km: 60 },
                { a: 2, b: 3, km: 60 }
            ]
        };
        const k = Geology.resources.indexOf(key);
        const geo = {
            identity: { seed: 47, magicEnabled: false },
            deposits: {
                count: 1,
                regionId: [2],
                resource: [k],
                origin: [0],
                depthClass: [0],
                grade: [255],
                reserveClass: [5],
                extractionRisk: [0],
                waterNeed: [0],
                fuelNeed: [0],
                materialKind: [0]
            },
            regionSummary: {
                regionCount: 3,
                dominantRock: [0, 0, 1, 0],
                secondaryRock: [0, 0, 2, 0],
                gwWellAccess: [0, 0, 1, 0],
                irrigationRel: [0, 0, 0, 0],
                charcoalPotential: [0, 0, 1, 0]
            }
        };
        const good = {
            id: key,
            annualYield: 25,
            pricing: 'manual',
            anchorValue: byId(key).anchorValue,
            yieldRate,
            rarity: 0,
            sources: [{ ...ResourceRules.source('vein'), mineral: key, share: 100 }]
        };
        const market = HumanEconomy.strategicResources(geo, R, [good]);
        const pop = [0, 312500 * oreScale, 312500 * oreScale, 312500 * oreScale];
        return market.update(
            20,
            [{ cap: 1 }, { cap: 3 }],
            [-1, 0, 0, 1],
            [0, 5, 5, 5],
            (r) => pop[r],
            [0, 0, 0, 0],
            [0, 0, 0, 0],
            [],
            () => false,
            true
        );
    };
    // 产量在 0.50 附近（高于金银商业底线 0.18，但低于战略满额 0.75）：
    const goldMid = runKey('precious', 50);
    const ironMid = runKey('iron', 50);
    assert.ok(goldMid.flows.length > 0, '金银宝石低于满额仍应产生商业出口');
    assert.equal(ironMid.flows.length, 0, '主战铁矿低于满额应留供本国军备不出口');
});

test('端到端世界校验 • 真荒漠主导政权不得称帝，全球贸易无淡水霸榜且不含非魔法风蹄兽', () => {
    const libs = Config.worldLibraries({
        slibs: { libraries: HumanRules.SPECIES },
        resourceLib: { libraries: ResourceRules.defaults() },
        magic: false
    });
    const w = generate(602423356, 2, { ...libs, countries: 24, endYear: 2600 });
    const { Pol, R } = w.Hc;
    // 1. 真荒漠主导（arid > 0.5 且无大河占比 >= 60%）的定居国家不得称帝。
    for (const c of Pol.end.countries) {
        if (c.loose) continue;
        let desertN = 0;
        for (let r = 1; r <= R.nR; r++) {
            if (Pol.end.owner[r] !== c.p) continue;
            if (R.arid[r] > 0.5 && !(R.river[r] > 0.2)) desertN++;
        }
        if (c.n > 0 && desertN / c.n >= 0.6) {
            assert.equal(c.imperial, false, `真荒漠主导定居国家 ${c.name} 不应称帝`);
        }
    }
    // 2. 终年贸易账：淡水绝不霸榜（< 5%），非魔法世界不含 windhoof。
    const latest = Pol.human.economy.trade?.frames.at(-1);
    if (latest) {
        const settled = TradeAtlas.settle(latest, w.cfg.resourceLibraries);
        const total = settled.reduce((s, x) => s + x.value, 0);
        const waterVal = settled.filter((x) => x.good === 'freshwater').reduce((s, x) => s + x.value, 0);
        if (total > 0) {
            assert.ok(waterVal / total < 0.05, `淡水贸易占比(${(waterVal / total) * 100}%)过高`);
        }
        assert.ok(!settled.some((x) => x.good === 'windhoof'), '非魔法世界贸易不应出现风蹄兽');
    }
});
