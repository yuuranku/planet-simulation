'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();
const script = fs.readFileSync(path.resolve(__dirname, '../site/engine/app/creation-studio.js'), 'utf8');

function editor() {
    const d = Creation.newDoc({ W: 64, H: 32, seed: 42 });
    Creation.ensureHuman(d);
    d.human.land.fill(1);
    d.countries.push({ id: 1, name: '北国', institutionOverride: { base: 'county', size: 125 } });
    d.provinces.push({ id: 2, name: '西州', country: 1 });
    d.cities.push({ id: 3, name: '河口', x: 8, y: 8, pop: 4073 });
    const ctx = vm.createContext({
        Creation,
        Config,
        GeoAtlas,
        Hydro,
        Render,
        console,
        structuredClone,
        AtlasViewport: { android: false, compactLandscape: { matches: false } },
        setTimeout: () => 1,
        clearTimeout() {},
        matchMedia: () => ({ matches: false })
    });
    ctx.window = ctx.self = ctx;
    // 数字框的未完成输入会返回空 value。保留实际 change 回调与撤销栈，只替换画布和面板渲染。
    vm.runInContext(
        script.replace(
            'G.Studio =',
            `
        G.start = d => {
            S = freshState(d);
            S.opened = on = true;
            S.step = 'province';
            S.sel.country = 1;
            S.sel.province = 2;
            S.city = 3;
            ui = { bar: { querySelector: () => null } };
            const notices = [];
            toast = text => notices.push(text);
            saveBadge = renderSteps = () => {};
            renderPanel = () => { throw Error('失焦时重建面板会吞掉用户对下一控件的点击'); };
            return { S, onChange, notices };
        };
        G.Studio =`
        ),
        ctx
    );
    const { S, onChange, notices } = ctx.start(d);
    function change(dataset, value, badInput = false) {
        const target = {
            dataset,
            value,
            validity: { badInput },
            valueAsNumber: value === '' ? NaN : Number(value),
            hasAttribute: () => false
        };
        onChange({ target });
        return target.value;
    }
    return { d, S, notices, change };
}

test('未完成的数字输入不能清除城市人口或辖区粒度，主动清空仍恢复自动估算', () => {
    const { d, S, notices, change } = editor();
    const pop = { city: 'pop' },
        size = { instField: 'size' };
    assert.equal(Number(change(pop, '', true)), 4073);
    assert.equal(Number(change(size, '', true)), 125);
    assert.equal(d.cities[0].pop, 4073);
    assert.equal(d.countries[0].institutionOverride.size, 125);
    assert.equal(notices.length, 2);
    for (const invalid of ['-1', '2.5', '1000000001']) assert.equal(Number(change(pop, invalid)), 4073);
    assert.equal(S.undo.length, 0);
    assert.equal(S.dirty, false);
    change(pop, '1000000000');
    assert.equal(d.cities[0].pop, 1_000_000_000);
    change(pop, '0');
    assert.equal(d.cities[0].pop, 0);
    change(pop, '');
    change(size, '');
    assert.equal(d.cities[0].pop, undefined);
    assert.equal(d.countries[0].institutionOverride.size, undefined);
    assert.equal(S.undo.length, 4);
});

test('失焦时提交国省属性，保留下一控件和对应的撤销记录', () => {
    const { d, S, change } = editor();
    change({ instField: 'name' }, '  议政厅  ');
    change({ instTerm: 'major' }, '郡');
    change({ instField: 'size' }, '110');
    change({ provAttr: 'holderOverride' }, '  郭氏  ');
    const inst = d.countries[0].institutionOverride;
    assert.equal(inst.name, '议政厅');
    assert.equal(inst.terms.major, '郡');
    assert.equal(inst.size, 110);
    assert.equal(d.provinces[0].holderOverride, '郭氏');
    assert.equal(S.pending, true);
    assert.equal(S.undo.length, 4);
    Creation.applyRecord(d, S.undo.at(-1), -1);
    assert.equal(d.provinces[0].holderOverride, undefined);
});
