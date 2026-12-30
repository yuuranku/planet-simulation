'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');
const example = require('../docs/examples/riverlands/mod.json');

loadEngine();
require('../site/engine/core/mod-manifest.js');

const mod = (rules) => ModManifest.validate({ ...example, rules });
const rates = (percent) => Object.fromEntries(Object.keys(example.rules).map((key) => [key, percent]));
const config = (rules) => Config.toCfg({ ...Config.defaults(), modSnapshot: [mod(rules)] });

test('地理基座按整数百分比校验，规则进入世界与自然预览的缓存键', () => {
    const state = Config.defaults();
    const clean = Config.toCfg(state);
    assert.equal(clean.geoMods, undefined);
    const custom = {
        ...state,
        modSnapshot: [
            mod(example.rules),
            ModManifest.validate({
                ...example,
                id: 'example.dry',
                loadAfter: [example.id],
                rules: { 'geo.recharge': '50' }
            })
        ]
    };
    const restored = JSON.parse(JSON.stringify(custom));
    const cfg = Config.toCfg(restored);
    assert.equal(cfg.geoMods['geo.recharge'], 0.5);
    assert.equal(cfg.geoMods['geo.productivity'], 1.35);
    assert.equal(cfg.modVisuals['geo.recharge'], undefined);
    assert.notEqual(Config.encode(custom), Config.encode(state));
    assert.equal(Config.encode(restored), Config.encode(custom));
    assert.notEqual(Creation.natureConfigKey(clean), Creation.natureConfigKey(cfg));
    assert.equal(config({ 'geo.recharge': 300 }).geoMods['geo.recharge'], 3);
    for (const x of [-1, 301, '0.5', 1.2, null, true, '100%', {}, [100]])
        assert.throws(() => mod({ 'geo.recharge': x }));
    assert.throws(() => mod({ 'geo.unknown': 100 }));
});

test('地理模组改变实际生成结果，100% 保留原值，读档核对地理规则', () => {
    const { geoMods } = config(example.rules);
    const w = generate(602423356, 2, { geoMods });
    const original = w.Geo;
    assert.ok(GeoSubstrate.validateSnapshotGeo(w));
    assert.equal(GeoSubstrate.validateSnapshotGeo({ ...w, cfg: { ...w.cfg, geoMods: undefined } }), false);
    const build = (geoMods, geoEdits) => GeoSubstrate.buildWorldGeo({ ...w, geoEdits }, { ...w.cfg, geoMods });
    const plain = build(undefined);
    const neutral = build(config(rates(100)).geoMods);
    for (const field of ['surface', 'coarse', 'deposits', 'rivers', 'springs'])
        assert.deepEqual(neutral[field], plain[field]);
    const zero = config(rates(0)).geoMods;
    const off = build(zero);
    for (const values of [
        off.coarse.gwRecharge,
        off.coarse.upwSeason,
        off.rivers.sedimentLoad,
        off.surface.flood,
        ...Object.values(off.coarse.hazard)
    ])
        assert.ok(!values.some(Boolean));
    assert.ok(!off.surface.marineClass.some((x) => x >> 4));
    assert.ok(original.coarse.gwRecharge.some(Boolean));
    assert.ok(original.coarse.upwSeason.some(Boolean));
    assert.ok(original.rivers.sedimentLoad.some(Boolean));
    assert.notDeepEqual(original.coarse.hazard, plain.coarse.hazard);
    assert.notDeepEqual(original.coarse.res.iron, plain.coarse.res.iron);
    assert.notDeepEqual(original.surface.marineClass, plain.surface.marineClass);
    assert.notDeepEqual(build({ 'geo.volcanicRock': 0 }).surface.rockDisplay, plain.surface.rockDisplay);
    const cell = w.P.elev.findIndex((v, i) => v > 0 && !w.Hy.lake?.[i] && !plain.surface.marineClass[i]);
    assert.ok(cell >= 0);
    const painted = build(zero, {
        geoRockIdx: Int32Array.of(cell),
        geoRockVal: Uint8Array.of(6),
        geoOreIdx: Int32Array.of(cell),
        geoOreKind: Uint8Array.of(3),
        geoOreGrade: Uint8Array.of(224),
        geoSpringIdx: Int32Array.of(cell),
        geoSpringFlow: Uint16Array.of(33000),
        geoWadiAnchors: new Float32Array(),
        geoWadiMode: new Uint8Array()
    });
    assert.equal(painted.surface.rockDisplay[cell] & 15, 6);
    assert.ok(painted.springs.cell.includes(cell));
    assert.ok(painted.deposits.headCell.some((i, j) => i === cell && painted.deposits.grade[j] === 224));
});
