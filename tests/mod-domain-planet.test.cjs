'use strict';
// Planet/society physical parameter rules: runtime rules -> cfg fields -> real Planet/Climate pipeline differs for the same seed.
const assert = require('node:assert/strict');
const test = require('node:test');
global.self = global.window = global;
const R = require('node:path').join(__dirname, '..', 'site/engine/');
require(R + 'core/mod-manifest.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military', 'terrain-coast', 'planet', 'climate-normals', 'climate', 'soil', 'hydro'])
  require(R + 'core/' + n + '.js');
Hydro.bindPriorityFloodFallback();
Hydro.bindRunoffFallback();
const state = Config.defaults();
state.seed = 602423356;
state.res = 360;
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-planet', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });
function arrayDigest(value) {
  const parts = [];
  for (const key of Object.keys(value).sort()) {
    const v = value[key];
    if (ArrayBuffer.isView(v) && typeof v.length === 'number') {
      let h = 0;
      for (let i = 0; i < v.length; i += Math.max(1, Math.floor(v.length / 512))) h = (Math.imul(h, 31) + Number(v[i]) * 1000 | 0) | 0;
      parts.push(key + ':' + v.length + ':' + h);
    }
  }
  return parts.join('|');
}

test('runtime planet/society rules override cfg physical parameters and change the real generated climate', () => {
  const rules = {
    'planet.rotationHours': '30', 'planet.yearDays': '400', 'planet.axialTilt': '30', 'planet.solarConstant': '1500',
    'planet.landFraction': '0.5', 'planet.tectonicActivity': '1.5', 'society.countryCount': '42', 'society.cultureCount': '12',
    'society.languageCount': '9', 'society.religionCount': '5',
  };
  const baseCfg = Config.toCfg(state);
  const cfg = Config.toCfg({ ...state, modRuntime: runtime(rules) });
  assert.equal(cfg.day, 30); assert.equal(cfg.yearDays, 400); assert.equal(cfg.tilt, 30); assert.equal(cfg.flux, 1500);
  assert.equal(cfg.land, 0.5); assert.equal(cfg.activity, 1.5); assert.equal(cfg.countries, 42); assert.equal(cfg.cultures, 12);
  assert.equal(cfg.languages, 9); assert.equal(cfg.religions, 5);
  assert.notEqual(cfg.flux, baseCfg.flux);
  const P0 = Planet.build(baseCfg, () => {}), P1 = Planet.build(cfg, () => {});
  assert.equal(P1.W, P0.W); assert.equal(P1.H, P0.H);
  const D0 = Climate.derive(P0, Climate.simulate(P0, baseCfg, () => {}), baseCfg, () => {});
  const D1 = Climate.derive(P1, Climate.simulate(P1, cfg, () => {}), cfg, () => {});
  assert.notEqual(arrayDigest(D0), arrayDigest(D1), '物理参数覆盖应改变同种子真实气候派生结果');
  assert.ok(Number.isFinite(D1.Tann[0]));
  for (const bad of [{ 'planet.solarConstant': '9999' }, { 'planet.yearDays': '0' }, { 'society.countryCount': '1.5' }, { 'planet.landFraction': '0.99' }]) {
    assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ ...rules, ...bad }) }), /运行时规则值无效/);
  }
  const few = Config.toCfg({ ...state, modRuntime: runtime({ 'planet.plateCount': '4' }) });
  assert.equal(few.plates, 4);
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ 'planet.plateCount': '1.5' }) }), /运行时规则值无效/);
  const many = Config.toCfg({ ...state, modRuntime: runtime({ 'planet.plateCount': '24', 'geology.plateSpeed': '2' }) });
  assert.equal(many.plates, 24); assert.equal(many.plateSpeed, 2);
  const P2 = Planet.build(few, () => {}), P3 = Planet.build(many, () => {});
  const D2 = Climate.derive(P2, Climate.simulate(P2, few, () => {}), few, () => {}), D3 = Climate.derive(P3, Climate.simulate(P3, many, () => {}), many, () => {});
  assert.notEqual(arrayDigest(D2), arrayDigest(D3), '板块数量/速度覆盖应改变同种子真实地形/气候派生');
});
