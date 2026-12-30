'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('./helpers/geo-run.cjs');
engine.loadEngine();

const monarchy = () => ({ regime: 'monarchy', livelihood: 'agrarian' });
const state = () => ({ born: 0, died: null });
function census(stage, institutions = monarchy, trade = false) {
    const polities = [state(), state()];
    const food = {
        foodDemand: [0, 1000, 500],
        flows: trade ? [{ good: '@food', from: 1, to: 2, sent: 120, received: 90 }] : []
    };
    const needs = HumanPopulation.recordStrata(
        polities,
        [-1, 0, 1],
        [0, stage, stage],
        { total: () => 10003 },
        food,
        250,
        institutions
    );
    assert.deepEqual(needs[0], polities[0].strata[0].needs);
    return polities.map((q) => q.strata[0]);
}

test('阶层按发展阶段、制度和粮运强度分化，人数守恒，粮食需求不重复加权', () => {
    const [early] = census(1);
    const [late] = census(8);
    const [central] = census(6, () => ({ regime: 'central', livelihood: 'agrarian' }));
    const [feudal] = census(6, () => ({ regime: 'feudal', livelihood: 'agrarian' }));
    const [seller, buyer] = census(8, monarchy, true);
    for (const sample of [early, late, central, feudal, seller, buyer]) {
        assert.ok(sample.counts.every((n) => Number.isInteger(n) && n >= 0));
        assert.equal(
            sample.counts.reduce((a, b) => a + b),
            sample.population
        );
        assert.equal(sample.needs.food, 1);
        assert.equal(Object.keys(sample.needs).length, ResourceRules.needs.length);
    }
    assert.ok(early.counts[0] > late.counts[0] && early.counts[2] < late.counts[2]);
    assert.ok(feudal.counts[1] > central.counts[1] && central.counts[5] > feudal.counts[5]);
    assert.equal(seller.trade, 0.12);
    assert.equal(buyer.trade, 0.18);
    assert.ok(seller.counts[3] > late.counts[3] && buyer.counts[3] > seller.counts[3]);
    assert.ok(seller.needs.transport > late.needs.transport);
    assert.ok(early.needs.luxury < late.needs.luxury && early.needs.tools < late.needs.tools);
});

test('阶层按人口加权，叛军辖区计入母国，境内调运不计为外贸，首帧不会覆盖往年记录', () => {
    const polities = [state(), { ...state(), rebel: true, target: 0 }, state(), { born: 250, died: null }];
    const human = { total: (r) => [0, 1, 3, 0, 1][r] };
    const food = {
        foodDemand: [0, 1, 3, 0, 1],
        flows: [{ good: '@food', from: 1, to: 2, sent: 1, received: 1 }]
    };
    function sample(year, mode = 'census') {
        return HumanPopulation.recordStrata(
            polities,
            [-1, 0, 1, 2, 3],
            [0, 0, 8, 3, 2],
            human,
            food,
            year,
            monarchy,
            mode
        );
    }
    const needs = sample(200);
    assert.deepEqual(needs[0], needs[1]);
    const first = polities[0].strata[0];
    assert.equal(first.population, 4);
    assert.equal(first.stage, 6);
    assert.equal(first.trade, 0);
    assert.equal(polities[1].strata, undefined);
    assert.equal(polities[2].strata, undefined);
    assert.equal(polities[3].strata, undefined);
    const current = sample(250, 'current');
    assert.ok(current[3].tools > 0);
    assert.equal(polities[3].strata, undefined);
    assert.equal(polities[0].strata.length, 1);
    sample(260, 'first');
    sample(270, 'first');
    sample(300);
    assert.deepEqual(
        polities[0].strata.map((s) => s.year),
        [200, 300]
    );
    assert.deepEqual(
        polities[3].strata.map((s) => s.year),
        [260, 300]
    );
    assert.equal(
        polities[3].strata[0].counts.reduce((a, b) => a + b),
        1
    );
});

test('历史政权分期保存社会阶层，国家档案采用终年同一份人口账', () => {
    const world = engine.generate(419, 3, {}, false, true);
    const { polities, E } = world.history;
    assert.ok(polities.some((q) => q.strata?.length > 1));
    for (const q of polities) {
        const records = q.strata || [];
        for (const [i, sample] of records.entries()) {
            assert.ok(sample.year >= q.born && sample.year <= E);
            if (i) assert.ok(sample.year > records[i - 1].year);
            assert.equal(
                sample.counts.reduce((a, b) => a + b),
                sample.population
            );
            assert.deepEqual(sample.needs, HumanPopulation.strataNeeds(sample));
        }
    }
    assert.ok(world.Cv.countries.length);
    for (const k of world.Cv.countries) {
        assert.equal(k.strata.year, E);
        assert.equal(k.strata.population, k.pop);
        assert.deepEqual(k.strata, polities[k.fromHistory].strata.at(-1));
    }
});
