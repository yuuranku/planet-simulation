'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const source = (file) => fs.readFileSync(path.join(__dirname, '../src/society', file), 'utf8');
const compile = (body) => transformSync(body, { loader: 'ts', target: 'es2022' }).code;

test('传播沿有向边复用接触值，人数、吸收词条、圣地和改宗按当期群组结算', () => {
    const G = {};
    vm.runInNewContext(compile(source('human-population.ts')), { self: G });
    const human = G.HumanPopulation.create(2, (c) => c);
    human.add(1, 0, 0, -1, 50);
    human.add(2, 0, 0, 0, 60);
    human.add(2, 1, 1, 1, 40);
    const cultures = [{ rate: 0.4 }, { rate: 0.3 }];
    let sampled = 0;
    G.HumanRules = { multiplier: (v) => 1 + v };
    G.HumanAnchors = {
        contact(_graph, from, to, _edge, culture, faith, pilgrimage) {
            sampled++;
            assert.deepEqual([from, to], [2, 1]);
            return culture.rate * faith.rate * (pilgrimage ? 2 : 1);
        }
    };
    const relCnt = new Float64Array(2);
    const holyOf = [-1, -1, -1];
    const ctx = {
        G,
        human,
        nR: 2,
        nRel: 2,
        relCnt,
        holyOf,
        RPol: { civ: [-1, 0, 0], rel: [-1, -1, -1], off: [0, 0, 1, 1], nbr: [2], eid: [0], edges: [{}] },
        RELS: [{ rate: 1 }, { rate: 0.5 }],
        relOn: [1, 1],
        rel: [-1, -1, -1],
        cult: [-1, 0, 0],
        sg: [0, 1, 0],
        owner: [-1, -1, -1],
        eSea: [0],
        humanMs: { cultureReligion: 0 },
        cultureDefPol: (c) => cultures[c],
        effectiveCulture: (_r, c) => cultures[c],
        groupEffects: (_r, g) => ({ religiousSpread: g.species }),
        regionEffects: () => ({ religiousResistance: 0 }),
        rndC: () => 1
    };
    const code = source('parts/polity/08-body.ts');
    const cr = code.slice(code.indexOf('const SPREAD_N:'), code.indexOf('const sg = new Int8Array'));
    const step = vm.runInNewContext(compile(cr) + '\nstepCR', ctx);
    function check(year, expected) {
        step(year, 0);
        assert.deepEqual(Array.from(relCnt), expected);
    }
    check(10, [0.6 * 0.4, 0.4 * 0.15 * 2]);
    human.adjust(2, 0, 0, 0, -20);
    check(20, [0.5 * 0.4, 0.5 * 0.15 * 2]);
    assert.equal(sampled, 2);
    cultures[0] = { rate: 0.2 };
    holyOf[2] = 1;
    check(30, [0.5 * 0.2, 0.5 * 0.3 * 2]);
    human.convert(2, 'religion', 0, 1, 1);
    check(40, [0.5 * 0.2 + 0.5 * 0.3 * 2, 0]);
    human.adjust(2, 0, 0, 0, -40);
    check(50, [0.3 * 2, 0]);
});
