'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
for (const name of [
    'contract',
    'geom',
    'rng',
    'archipelago-shelf',
    'civic-prefabs',
    'building-traditions',
    'building-materials',
    'styles',
    'government',
    'fortify'
]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/town', name + '.js'), 'utf8'), town);
}

function plan(year, extra = {}, culture = { wall: 'none' }) {
    const city = {
        population: 5200,
        tier: 'town',
        era: year < 4450 ? 'medieval' : year < 4780 ? 'preindustrial' : 'industrial',
        realm: { form: 'kingdom' },
        lib: { id: 'port', plan: { plan: 'organic', ...culture } },
        wallHistory: { medieval: year >= 4450 ? 5200 : 0, preindustrial: year >= 4780 ? 5200 : 0 },
        ...extra
    };
    const input = { key: { worldSeed: 271, gridW: 180, cityIndex: 0, year }, city };
    const axes = { culture: 'west', material: 'wood', terrain: 'plain' };
    const p = town.resolveParams(axes, input, 0);
    return town.resolveCity(input, {}, axes, p, { fine: { kind: [1] } }, town.rng(p.seed));
}

test('同一旧城跨越中世纪和前工业时代边界，已有城防延续，港口依岸筑墙', () => {
    for (const year of [4449, 4450, 4779, 4780]) {
        assert.equal(plan(year).wall, 'follow');
        const port = plan(year, { type: 'port' }, { wall: 'rect' });
        assert.equal(port.kind, 'port');
        assert.equal(port.wall, 'follow');
    }
});

test('古村后起、新港与有前工业城防的旧城按各自历史判断', () => {
    const late = { wallHistory: { medieval: 0, preindustrial: 5200 } };
    assert.equal(plan(4780, late, { wall: 'follow' }).wall, 'follow');
    assert.equal(plan(4780, late).wall, 'none');
    for (const prior of [0, 350]) {
        const recent = { wallHistory: { medieval: prior, preindustrial: prior } };
        assert.equal(plan(4450, recent).wall, 'none');
        assert.equal(plan(4780, recent, { wall: 'follow' }).wall, 'none');
        assert.equal(plan(4780, { ...recent, type: 'port' }, { wall: 'follow' }).wall, 'none');
    }
});

test('无编年资料沿用文化规制，魔法城和奇观城遵循专门形制', () => {
    const unknown = { wallHistory: undefined };
    assert.equal(plan(4780, unknown, { wall: 'follow' }).wall, 'follow');
    assert.equal(plan(4780, unknown, { wall: 'none' }).wall, 'none');
    const late = { wallHistory: { medieval: 0, preindustrial: 0 } };
    assert.equal(plan(4780, { ...late, magicCity: { key: 'ward' } }).wall, 'bastion');
    assert.equal(plan(4780, { ...late, wonderCity: { proto: 'city-round' } }).wall, 'round');
    assert.equal(plan(4780, { magicCity: { key: 'cloud' } }).wall, 'none');
    assert.equal(plan(4780, { wonderCity: { proto: 'city-reef' } }).wall, 'none');
});

test('小聚落和营地不补造城墙，旧都与关塞保留独立城防', () => {
    for (const year of [4450, 4780]) {
        for (const city of [
            { population: 300 },
            { population: 300, seat: true },
            { realm: { form: 'nomadic' } },
            { realm: { form: 'primitive' } },
            { realm: { form: 'tribal' } }
        ]) {
            const cp = plan(year, city);
            assert.equal(cp.wall, 'none');
            assert.equal(cp.moat, 'none');
        }
        assert.notEqual(plan(year, { formerCapital: { history: '旧都' }, wallHistory: undefined }).wall, 'none');
        assert.notEqual(plan(year, { type: 'fort', wallHistory: undefined }).wall, 'none');
        assert.equal(plan(year, { wonderCity: { proto: 'city-canal' } }).wall, 'none');
    }
});

test('各时代保留自定义城墙、无墙和筑城门槛', () => {
    for (const year of [4449, 4450, 4780]) {
        const republic = { realm: { form: 'cityRepublic' }, wallHistory: { medieval: 1800, preindustrial: 1800 } };
        assert.equal(plan(year, { ...republic, population: 1800 }).wall, 'follow');
        assert.equal(plan(year, { ...republic, population: 300 }).wall, 'none');
        for (const city of [{}, { realm: { form: 'cityRepublic' } }]) {
            assert.equal(plan(year, city, { custom: true, wall: 'none' }).wall, 'none');
            assert.equal(plan(year, city, { custom: true, wall: 'rect' }).wall, 'rect');
            assert.equal(plan(year, city, { custom: true, wall: 'rect', wallFrom: 6000 }).wall, 'none');
        }
    }
});
