'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const source = (file) => fs.readFileSync(path.join(__dirname, '../src/society', file), 'utf8');
const js = (code) => transformSync(code, { loader: 'ts', target: 'es2022' }).code;
const self = {};
vm.runInNewContext(js(source('human-population.ts')), { self });

// 直接取推演中的结算段，在真实人口账本上按可控的生死期望逐轮核对。
const polity = source('parts/polity/08-body.ts');
const vitals = polity.slice(polity.indexOf('const vitalCarry ='), polity.indexOf('function stepHuman('));
const settle = vm.runInNewContext(js(vitals) + '\nsettleVitals');
const census = () => self.HumanPopulation.create(2, (culture) => culture);

test('小人口组保留不足一人的出生与死亡，逐轮守恒且可复现', () => {
    function run() {
        const human = census();
        human.add(1, 0, 0, 0, 5);
        let births = 0,
            deaths = 0;
        const history = [];
        for (let i = 1; i <= 100; i++) {
            const group = human.view(1)[0];
            const { born, dead } = settle(group, 0.2, 0.1);
            births += born;
            deaths += dead;
            human.adjust(1, 0, 0, 0, born - dead);
            assert.equal(births, Math.floor(i / 5));
            assert.equal(deaths, Math.floor(i / 10));
            assert.equal(human.total(1), 5 + births - deaths);
            history.push(human.total(1));
        }
        assert.equal(history.at(-1), 15);
        return history;
    }
    assert.deepEqual(run(), run());
});

test('同区不同组、同组不同区各自积累，普查和迁移只计整人', () => {
    const human = census();
    human.add(1, 0, 0, 0, 20);
    human.add(1, 0, 0, 1, 20);
    human.add(2, 0, 0, 0, 20);
    const [a, b] = human.view(1);
    const [c] = human.view(2);
    assert.equal(settle(a, 0.8, 0).born, 0);
    assert.equal(settle(b, 0.4, 0).born, 0);
    assert.equal(settle(c, 0.4, 0).born, 0);
    assert.equal(human.move(1, 2, 0, 0, 0, 5), 5);
    assert.deepEqual(Array.from(human.snapshot(1).population), [15, 20, 25]);
    assert.equal(settle(a, 0.2, 0).born, 1);
    assert.equal(settle(b, 0.2, 0).born, 0);
    assert.equal(settle(c, 0.2, 0).born, 0);
});

test('死亡不超过本组现有人口与当期新生儿，清空再迁入不继承旧余数', () => {
    const human = census();
    human.add(1, 0, 0, 0, 2);
    const [old] = human.view(1);
    const { born, dead } = settle(old, 1.75, 10.9);
    assert.equal(born, 1);
    assert.equal(dead, 3);
    assert.equal(human.adjust(1, 0, 0, 0, born - dead), -2);
    assert.equal(human.groupCount(1), 0);
    human.add(2, 0, 0, 0, 3);
    human.move(2, 1, 0, 0, 0, 3);
    const fresh = settle(human.view(1)[0], 0.5, 0.5);
    assert.equal(fresh.born, 0);
    assert.equal(fresh.dead, 0);
});
