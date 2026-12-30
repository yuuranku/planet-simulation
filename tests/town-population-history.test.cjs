'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const source = fs.readFileSync(path.join(__dirname, '../src/sim/city-input.ts'), 'utf8');
const self = {
    Noise: { coastSurface: () => 50, surface: () => 50 },
    Climate: { KOPPEN: [['Cfa', '湿润亚热带']] }
};
vm.runInNewContext(transformSync(source, { loader: 'ts', target: 'es2022' }).code, { self, performance });

function scene() {
    const W = 32,
        H = 16;
    const field = (value) => new Float32Array(W * H).fill(value);
    const city = { name: '河湾镇', x: 8.5, y: 8.5, type: 'market', pop: 420 };
    // 现世第 0 城对应历史第 1 行。最后一档 100–103 年，和常规十年间隔不同。
    const C = {
        E: 103,
        cities: [
            { idx: -1, founded: 0, ruined: 75, lost: true, peakPop: 7900, x: 9.5, y: 8 },
            { idx: 0, founded: 12, peakPop: 90000 }
        ],
        popStepF: 10,
        popNF: 12,
        popF: Float32Array.from([...new Array(12).fill(7900), 0, 0, 8000, 4700, 60, 120, 320, 390, 510, 600, 250, 210])
    };
    const world = {
        P: { W, H, elev: field(50) },
        Cl: {
            koppen: field(0),
            biome: field(7),
            Tann: field(20),
            Pann: field(900),
            snowLine: field(3200),
            snow: field(0),
            veg: field(150)
        },
        Hc: { C, D: { E: C.E } },
        Hy: {},
        Cv: { W: W / 2, H: H / 2, era: 'preindustrial', cities: [city], roads: {} },
        surveyedSites: true,
        cfg: { seed: 857575817, radius: 1600, endYear: C.E }
    };
    return { world, C, city, read: (year) => self.CityInput.build(world, null, 0, 'qa', year) };
}

test('住宅读取对应城市的近期人口，现世用实际居民，末段按真实终年取样', () => {
    const { world, read } = scene();
    const before = structuredClone(world);
    const present = read();
    assert.equal(present.key.year, 'present');
    assert.equal(present.city.population, 420);
    assert.deepEqual({ ...present.city.housingHistory }, { recent: 600, prior: 510, age: 91 });
    assert.equal(read(102).city.population, 250);
    assert.equal(read(103).city.population, 210);
    assert.deepEqual(world, before);
});

test('历史年不读未来峰值，城址与聚落编号不因切换年份而改变', () => {
    const { C, city, read } = scene();
    const past = read(87);
    assert.deepEqual([past.key.cityIndex, past.key.year], [0, 87]);
    assert.deepEqual([past.frame.originX, past.frame.originY], [city.x, city.y]);
    assert.equal(past.city.population, 510);
    assert.deepEqual({ ...past.city.housingHistory }, { recent: 4700, prior: 320, age: 75 });
    C.popF.fill(90000, C.popNF + 9);
    city.pop = 90000;
    assert.deepEqual(read(87).city, past.city);
    assert.ok(read(87).frame.half < read().frame.half);
});

test('建城前和毁弃后没有住户，新城没有早期档时按当年人口计算', () => {
    const { read, C } = scene();
    C.cities[1].ruined = 75;
    for (const year of [11, 75]) {
        const { city } = read(year);
        assert.equal(city.population, 0);
        assert.ok(!('housingHistory' in city));
    }
    assert.deepEqual({ ...read(30).city.housingHistory }, { recent: 8000, prior: 4700, age: 18 });
});

test('无对应编年行、缺采样时不借用相邻城市的历史', () => {
    const { read, C, city } = scene();
    C.cities[1].idx = 9;
    assert.equal(read().city.population, city.pop);
    assert.ok(!('housingHistory' in read().city));
    C.cities[1].idx = 0;
    delete C.popF;
    assert.ok(!('housingHistory' in read().city));
});

test('城内奇观跟随城镇人口，独立遗址仍以毁弃前规模生成遗迹', () => {
    const { world } = scene();
    world.Cv.wonders = [{ id: 'gate', city: 0, proto: 'arch', name: '凯旋门', bp: 'arch' }];
    const input = self.CityInput.buildWonder(world, null, 'gate', 87, 'qa');
    assert.equal(input.city.population, 510);
    assert.equal(input.city.wonders[0].id, 'gate');
    assert.equal(input.city.housingHistory.recent, 4700);
    world.Cv.heritage = [{ id: 7, city: -1, historicCity: 0, name: '旧都', kind: 'city' }];
    world.Hc.D.ancient = [];
    const ruins = self.CityInput.buildHeritage(world, null, 7, 'qa');
    assert.equal(ruins.city.population, 7900);
    assert.equal(ruins.city.heritage.ruined, 75);
    assert.ok(!('housingHistory' in ruins.city));
});

test('城防只继承建城之后、时代边界之前已有的人口规模', () => {
    const { C, read } = scene();
    C.E = 4795;
    C.popNF = 481;
    C.popF = new Float32Array(2 * C.popNF).fill(5100);
    C.popF[C.popNF + 444] = 4600;
    C.popF[C.popNF + 477] = 8200;
    assert.deepEqual({ ...read(4449).city.wallHistory }, { medieval: 0, preindustrial: 0 });
    assert.deepEqual({ ...read(4450).city.wallHistory }, { medieval: 4600, preindustrial: 0 });
    assert.deepEqual({ ...read(4779).city.wallHistory }, { medieval: 4600, preindustrial: 0 });
    assert.deepEqual({ ...read(4780).city.wallHistory }, { medieval: 4600, preindustrial: 8200 });
    C.cities[1].founded = 4451;
    assert.deepEqual({ ...read().city.wallHistory }, { medieval: 0, preindustrial: 8200 });
    C.cities[1].founded = 4781;
    assert.deepEqual({ ...read().city.wallHistory }, { medieval: 0, preindustrial: 0 });
});

test('城内奇观按年读取落成、修复、废墟、旧址和再发现，切换年份不改存档', () => {
    const { world, read } = scene();
    const log = [
        [21, 'build'],
        [32, 'whole'],
        [45, 'hurt'],
        [52, 'fix'],
        [65, 'ruin'],
        [76, 'lost'],
        [91, 'rediscover']
    ];
    world.Cv.wonders = [{ id: 'archive', city: 0, proto: 'market-grain', start: 21, done: 32, now: 'ruin', log }];
    const before = structuredClone(world);
    const state = (year) => read(year).city.wonders[0]?.now;
    assert.equal(state(19), undefined);
    assert.equal(state(26), 'build');
    assert.equal(state(33), 'whole');
    assert.equal(state(49), 'hurt');
    assert.equal(state(52), 'whole');
    assert.equal(state(65), 'ruin');
    assert.equal(state(90), 'lost');
    assert.equal(state(91), 'ruin');
    assert.equal(state(), 'ruin');
    assert.notEqual(read(76).city.wonderSig, read(65).city.wonderSig);
    assert.equal(state(47), 'hurt');
    assert.deepEqual(world, before);
});
