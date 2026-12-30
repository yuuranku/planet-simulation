'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const G = {
    HumanRules: { VERSION: 1 },
    Military: { validateRules: () => ({}) },
    BuiltinEarth: { record: { key: 'earth' } }
};
vm.runInNewContext(fs.readFileSync(require.resolve('../site/engine/app/config.js'), 'utf8'), {
    window: G,
    URLSearchParams
});
const C = G.Config;
const state = C.defaults();
const ref = { id: 'sample', version: '1.0.0', content: 'a'.repeat(64) };
const binding = { codeKey: '1'.repeat(64), packages: [ref] };
test('世界和瓦片按完整代码摘要隔离，个人地球固定键保持原样', () => {
    const earth = { ...state, earthReference: true };
    assert.equal(C.isPersonalEarthSlot(earth), true);
    assert.equal(C.encode(earth), 'earth');
    assert.equal(C.toCfg(state).codeKey, undefined);
    for (const s of [state, earth]) {
        const a = { ...s, codeMount: binding };
        const b = { ...s, codeMount: { ...binding, codeKey: '1'.repeat(63) + '2' } };
        assert.equal(C.isPersonalEarthSlot(a), false);
        assert.notEqual(C.encode(a), C.encode(s));
        assert.notEqual(C.encode(a), C.encode(b));
        assert.notEqual(C.tileKey(a), C.tileKey(b));
        assert.equal(C.toCfg(a).codeKey, binding.codeKey);
        const hint = C.decode('#' + C.encode(a));
        assert.equal(!!hint.earthReference, !!s.earthReference);
        assert.equal(hint.requiresCode, binding.codeKey);
        assert.equal(hint.codeMount, undefined);
        assert.throws(() => C.validateState(hint), /本机世界/);
        assert.equal(C.decode(C.encode(a) + '&code=v1.' + binding.codeKey), null);
    }
});
test('损坏引用、重复 ID、未知挂载字段以及不完整链接不能激活代码', () => {
    C.validateCodeMount(binding);
    for (const item of [
        null,
        {},
        { ...binding, mountId: binding.codeKey },
        { ...binding, packages: [] },
        { ...binding, packages: [ref, ref] },
        ...['id', 'content', 'version'].map((k) => ({ ...binding, packages: [{ ...ref, [k]: '!!' }] }))
    ]) {
        assert.throws(() => C.validateCodeMount(item));
        assert.throws(() => C.validateState({ ...state, codeMount: item }), /代码/);
    }
    for (const key of ['code=bad', 'earth=1', 'code=', 'code=v2.' + binding.codeKey])
        assert.equal(C.decode(C.encode(state) + '&' + key), null);
});

test('地球底图标志只接受布尔值', () => {
    for (const earthReference of ['false', 1, {}, [], null]) {
        assert.throws(() => C.validateState({...state, earthReference}), /地球底图标记/);
    }
});

test('代码模组地球的快照属于副本目录，不占用个人地球的固定槽', () => {
    const main = fs.readFileSync(require.resolve('../site/engine/app/main.js'), 'utf8');
    const code = main.slice(main.indexOf('const POLITY_CACHE_MAIN'), main.indexOf('async function generate('));
    const signature = vm.runInNewContext(code + '\nearthSignatureFor', { G, VER: 'engine' });
    const earth = { ...state, earthReference: true, res: 2176 };
    const cfg = { geoV: 2 };
    const local = signature(earth, cfg, 'survey');
    assert.ok(local.startsWith('earth-personal|gv=2&gs=4:'));
    assert.ok(local.endsWith('|polity=12:survey'));
    assert.equal(signature(state, cfg, 'survey'), undefined);
    assert.equal(signature(earth, cfg), undefined);
    const copy = { ...earth, codeMount: binding };
    const key = signature(copy, cfg, 'survey');
    assert.equal(key.split('|')[0], [C.encode(copy), 'engine', 1].join('\0'));
    assert.notEqual(key, signature({ ...copy, codeMount: { ...binding, codeKey: '4'.repeat(64) } }, cfg, 'survey'));
    assert.notEqual(key, signature(copy, cfg, 'other'));
    assert.notEqual(key, signature(copy, { geoV: 1 }, 'survey'));
});
