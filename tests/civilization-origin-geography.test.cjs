'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

const HUMAN_PRESETS = [
    { id: 'historical-chinese', label: '农耕文明', weight: 25, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] },
    { id: 'realistic-01', label: '城镇联盟', weight: 20, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] },
    { id: 'historical-latin', label: '海邦', weight: 15, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] },
    { id: 'realistic-04', label: '草原诸部', weight: 15, mode: 'nomad', settlement: 60, founding: 90, exclusive: false, faiths: [] },
    { id: 'realistic-07', label: '河谷诸国', weight: 15, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] },
    { id: 'historical-gaelic', label: '高地氏族', weight: 10, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] }
];

const FOREST_BIOMES = new Set([2, 4, 5, 10, 11, 13]);

function makeCustomLib(id, label, cat) {
    return {
        id,
        label,
        cat,
        mode: 'custom',
        n: {
            states: [`${label}甲`, `${label}乙`, `${label}丙`, `${label}丁`],
            provinces: [`${label}州`, `${label}郡`, `${label}府`, `${label}部`],
            cities: [`${label}城`, `${label}邑`, `${label}镇`, `${label}堡`],
            mountains: [`${label}山`],
            rivers: [`${label}河`],
            lakes: [`${label}湖`],
            seas: [`${label}海`],
            regions: [`${label}地`]
        },
        t: {
            monarchy: ['王国'],
            empire: ['帝国'],
            republic: ['共和国'],
            cityRepublic: ['城邦'],
            nomadic: ['汗国'],
            chiefdom: ['酋邦'],
            league: ['联盟']
        },
        c: { prefixes: ['新', '东', '西'], roots: ['安', '宁', '康', '平'], suffixes: ['川', '原', '海', '峰'] }
    };
}

function assertOriginValid(world, labelPrefix = '') {
    const h = world.Cv.hist;
    const { cultures } = world.Cv;
    const { civType, ancient } = world.Hc.D;
    assert.ok(cultures.length > 0, `${labelPrefix} 应至少生成一个文明`);
    cultures.forEach((c, idx) => {
        if (c.ancient != null) return;
        const cell = h.civSeeds[idx].cell;
        const tp = civType[idx];
        const b = h.biome[cell];
        const elev = h.e[cell];
        const slope = h.slopeN[cell];
        const coast = h.oceanCoast[cell];
        const pot = h.pot[cell];
        const pasture = h.grazing[cell] / 255;
        const newW = h.newW[cell];
        const tag = `${labelPrefix} 文明#${idx}(${c.name}, sub=${c.subsistence}, tp=${tp}, biome=${b}, elev=${Math.round(elev)}, slope=${slope.toFixed(3)}, coast=${coast}, pot=${pot.toFixed(2)}, past=${pasture.toFixed(2)})`;
        if (newW) {
            assert.equal(c.subsistence, 'new-world', `${tag} 新大陆应维持 new-world`);
            assert.equal(tp, 'new-world', `${tag} dawn.civType 应维持 new-world`);
            return;
        }
        if (tp === 'pastoral') {
            assert.ok(!FOREST_BIOMES.has(b), `${tag} 游牧文明不能起源于森林群系`);
            assert.ok(pasture >= 0.35, `${tag} 游牧文明起源地牧草潜势不足`);
        }
        if (tp === 'maritime') {
            assert.equal(coast, 1, `${tag} 海洋文明必须起源于沿海`);
        }
        if (tp === 'highland') {
            assert.ok(elev >= 650 || slope >= 0.04, `${tag} 山地文明必须起源于山地/高原`);
        }
        if (tp === 'agrarian') {
            assert.ok(pot >= 0.22, `${tag} 农耕文明起源地农业潜力不足`);
        }
    });
    for (const a of ancient) {
        assert.notEqual(a.type, 'pastoral', `${labelPrefix} 大河摇篮古文明 ${a.name} 不能是游牧类型`);
        assert.notEqual(a.libObj?.cat, 'pastoral', `${labelPrefix} 大河摇篮古文明 ${a.name} 不能选用游牧文化库`);
    }
}

test('地理起源评估器严格区分草原、海洋、山地、农耕、密林与荒漠门槛', () => {
    const base = {
        newWorld: false,
        biome: 3,
        kop: 6,
        elevM: 350,
        eN: 0.05,
        slopeN: 0.01,
        localReliefM: 80,
        oceanCoast: false,
        seaIce: false,
        portScore: 0,
        fisheryScore: 0,
        coastalExposure: 0,
        pot: 0.32,
        soilQuality: 0.65,
        waterSupply: 0.3,
        rainfed: 0.25,
        riverOrder: 0,
        alluvialOrLoess: false,
        floodplain: false,
        pasture: 0.72,
        localPasture: 0.68,
        steppeNeighbors: 9,
        woodland: 0.02,
        canopy: 0,
        mountainRock: false,
        mineScore: 0
    };
    const steppe = HumanAnchors.evaluateOriginGeography(base);
    assert.ok(steppe.fit.pastoral > 0.6);
    assert.equal(steppe.natural, 'pastoral');
    assert.equal(steppe.fit.maritime, 0);
    assert.equal(steppe.fit.highland, 0);

    const forest = HumanAnchors.evaluateOriginGeography({ ...base, biome: 4, kop: 11, pasture: 0.05, localPasture: 0.08, woodland: 0.65, pot: 0.75, rainfed: 0.7 });
    assert.equal(forest.fit.pastoral, 0);
    assert.ok(forest.fit.agrarian > 0.5);

    const desert = HumanAnchors.evaluateOriginGeography({ ...base, biome: 8, kop: 3, pasture: 0.12, localPasture: 0.1, soilQuality: 0.2, waterSupply: 0.05, rainfed: 0.05, pot: 0.05, steppeNeighbors: 0 });
    assert.equal(desert.fit.pastoral, 0);
    assert.equal(desert.fit.agrarian, 0);

    const port = HumanAnchors.evaluateOriginGeography({ ...base, biome: 6, kop: 7, oceanCoast: true, portScore: 0.85, fisheryScore: 0.7, coastalExposure: 0.65, pasture: 0.15, localPasture: 0.15, steppeNeighbors: 0, pot: 0.48, rainfed: 0.45 });
    assert.equal(port.fit.pastoral, 0);
    assert.ok(port.fit.maritime > 0.7);
    assert.equal(port.natural, 'maritime');

    const mountain = HumanAnchors.evaluateOriginGeography({ ...base, biome: 14, kop: 12, elevM: 1850, eN: 0.28, slopeN: 0.06, localReliefM: 920, pasture: 0.2, localPasture: 0.2, steppeNeighbors: 0, mountainRock: true, mineScore: 0.7 });
    assert.equal(mountain.fit.pastoral, 0);
    assert.ok(mountain.fit.highland > 0.7);
    assert.equal(mountain.natural, 'highland');

    const wetFarm = HumanAnchors.evaluateOriginGeography({ ...base, biome: 4, kop: 11, elevM: 80, eN: 0.01, slopeN: 0.005, pot: 0.92, soilQuality: 0.95, waterSupply: 0.85, rainfed: 0.8, riverOrder: 4, alluvialOrLoess: true, floodplain: true, pasture: 0.18, localPasture: 0.2, steppeNeighbors: 0 });
    assert.equal(wetFarm.fit.pastoral, 0);
    assert.equal(wetFarm.natural, 'agrarian');
});

test('默认世界（含 UI 人类默认倾向）多种子文明起源严格符合地理基座', () => {
    const human = { ...HumanRules.SPECIES[0], cultures: HUMAN_PRESETS };
    for (const seed of [1001, 2024, 602430498, 602423356]) {
        const world = generate(seed, 2, { speciesLibraries: [human], radius: 4800 }, false, true);
        assertOriginValid(world, `seed=${seed}`);
    }
});

test('自定义文化库（倾向留空与 * 通配）同样受地理基座约束', () => {
    const customLibs = [
        makeCustomLib('c-agr', '禾邦', 'agrarian'),
        makeCustomLib('c-pas', '牧部', 'pastoral'),
        makeCustomLib('c-mar', '潮城', 'maritime'),
        makeCustomLib('c-hig', '岩堡', 'highland')
    ];
    const ids = customLibs.map((l) => l.id);
    for (const cultures of [
        [],
        [{ id: '*', label: '随地而生', weight: 100, mode: 'settled', settlement: 100, founding: 100, exclusive: false, faiths: [] }]
    ]) {
        const species = { ...HumanRules.SPECIES[0], cultures };
        const world = generate(602430498, 2, {
            radius: 4800,
            cultureSelection: [],
            customLibraries: customLibs,
            speciesLibraries: [species]
        }, false, true);
        assert.ok(world.Cv.cultures.every((c) => ids.includes(c.libraryId)), '应仅使用启用的自定义文化库');
        assertOriginValid(world, `custom-libs(${cultures.length ? 'wildcard' : 'empty'})`);
    }
});

test('自定义物种混合倾向与特化单生计倾向均按地理生境落子并支持无匹配优雅回退', () => {
    const customLibs = [
        makeCustomLib('mix-agr', '田民', 'agrarian'),
        makeCustomLib('mix-pas', '骑部', 'pastoral'),
        makeCustomLib('mix-mar', '舟人', 'maritime'),
        makeCustomLib('mix-hig', '岳民', 'highland')
    ];
    const rule = (id, label, weight, mode = 'settled') => ({
        id,
        label,
        weight,
        mode,
        settlement: 100,
        founding: 100,
        exclusive: false,
        faiths: []
    });
    const mixed = {
        ...HumanRules.SPECIES[0],
        id: 'custom-mixed',
        label: '自定义混居族',
        cultures: [
            rule('mix-agr', '田民', 30),
            rule('mix-pas', '骑部', 30, 'nomad'),
            rule('mix-mar', '舟人', 25),
            rule('mix-hig', '岳民', 15)
        ]
    };
    const mixedWorld = generate(602430498, 2, {
        radius: 4800,
        cultureSelection: [],
        customLibraries: customLibs,
        speciesLibraries: [mixed]
    }, false, true);
    assertOriginValid(mixedWorld, 'custom-mixed');

    // 特化单生计自定义物种：纯海洋族与纯山地族应主动落子于对应真实地理生境
    const seaFolk = {
        ...HumanRules.SPECIES[0],
        id: 'custom-sea',
        label: '海裔',
        cultures: [rule('mix-mar', '舟人', 100)]
    };
    const seaWorld = generate(1001, 2, {
        radius: 4800,
        cultureSelection: [],
        customLibraries: [customLibs[2]],
        speciesLibraries: [seaFolk]
    }, false, true);
    assert.ok(seaWorld.Cv.cultures.every((c, idx) => seaWorld.Cv.hist.newW[seaWorld.Cv.hist.civSeeds[idx].cell] || seaWorld.Cv.hist.oceanCoast[seaWorld.Cv.hist.civSeeds[idx].cell] === 1));

    const hillFolk = {
        ...HumanRules.SPECIES[0],
        id: 'custom-hill',
        label: '岩裔',
        cultures: [rule('mix-hig', '岳民', 100)]
    };
    const hillWorld = generate(1001, 2, {
        radius: 4800,
        cultureSelection: [],
        customLibraries: [customLibs[3]],
        speciesLibraries: [hillFolk]
    }, false, true);
    assert.ok(hillWorld.Cv.cultures.length > 0);
    assert.ok(hillWorld.Cv.cultures.some((_c, idx) => {
        const cell = hillWorld.Cv.hist.civSeeds[idx].cell;
        return hillWorld.Cv.hist.e[cell] >= 650 || hillWorld.Cv.hist.slopeN[cell] >= 0.032;
    }), '山地特化自定义物种应优先起源于山地或高原');

    // 无匹配生境时的优雅软回退（纯游牧自定义物种放在无草原岛屿也不抛错）
    const nomadOnly = {
        ...HumanRules.SPECIES[0],
        id: 'custom-nomad',
        label: '牧裔',
        cultures: [rule('mix-pas', '骑部', 100, 'nomad')]
    };
    const fallbackWorld = generate(1001, 2, {
        radius: 1600,
        cultureSelection: [],
        customLibraries: [customLibs[1]],
        speciesLibraries: [nomadOnly]
    }, false, true);
    assert.ok(fallbackWorld.Cv.cultures.length > 0);
});
