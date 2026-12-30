'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const read = (part) => fs.readFileSync(path.join(__dirname, '../src/society/parts/polity', part + '-body.ts'), 'utf8');
const rules = read('03');
const kinds = rules.slice(rules.indexOf('const steppeOrLooseAt ='), rules.indexOf('const pastureFit ='));
const counters = read('04').split('const owner =')[0];
const source = transformSync(kinds + counters, { loader: 'ts', target: 'es2022' }).code;

function setup(places) {
    const PPol = places.map((place, id) => ({ id, cap: id, ...place }));
    const ctx = {
        PPol,
        inQuota: (q) => !q.overseas,
        isNW: (r) => !!PPol[r].overseas,
        looseAt: (q) => q.loose,
        nomadAt: (q) => q.nomad,
        stageAtPol: (r) => PPol[r].stage ?? 3,
        bigCity: (r) => PPol[r].city ?? -1,
        curY: 2200,
        convStart: 1900,
        convFrom: 4,
        fadedFrom: 2,
        FREE_CAP: 40,
        totalLimit: 4,
        convCurve: (_, goal) => goal,
        targetAt: () => 3,
        fadedGoalAt: () => 1
    };
    const api = vm.runInNewContext(source + '\n({trackCountry, countrySlots, looseSlots, splitSlots, solidN})', ctx);
    for (const p of PPol) api.trackCountry(p, 1);
    return { ...api, PPol, ctx };
}

test('定居政权和部落共同占用总数，新大陆与尚未独立的起义区不重复扣减', () => {
    const s = setup([{}, {}, { stage: 1 }, { nomad: true }, { overseas: true }, { rebel: true, target: 0 }]);
    assert.equal(s.solidN(), 2);
    assert.equal(s.splitSlots(1), 0);
    assert.equal(s.countrySlots(), 0);
    assert.equal(s.looseSlots(), 0);
    s.trackCountry(s.PPol[3], -1);
    assert.equal(s.countrySlots(), 1);
    assert.equal(s.looseSlots(), 0);
    s.trackCountry(s.PPol[0], -1);
    assert.equal(s.countrySlots(), 1);
    s.trackCountry(s.PPol[5], -1);
    assert.equal(s.countrySlots(), 2);
    assert.equal(s.splitSlots(1), 1);
});

test('已有城邑的低阶段首都计入定居政权，部落只在本类和总量都有空位时获准分立', () => {
    const s = setup([{ stage: 1, city: 0 }, { stage: 2, republic: true }, {}]);
    assert.equal(s.solidN(), 3);
    assert.equal(s.splitSlots(), 0);
    assert.equal(s.looseSlots(), 1);
    const state = { id: 3, cap: 3 };
    s.PPol.push(state);
    s.trackCountry(state, 1);
    assert.equal(s.looseSlots(), 0);
    s.ctx.convFrom = -1;
    s.ctx.curY = 100;
    s.ctx.targetAt = () => s.ctx.FREE_CAP;
    assert.equal(s.splitSlots(3), 3);
});
