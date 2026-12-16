'use strict';
// Domain adapter evidence: runtime rule -> Config.toCfg -> real climate pipeline differs from baseline.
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
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-climate', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });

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

test('runtime climate.tropicalEdge reaches the real climate simulation and changes derived fields', () => {
  const baseCfg = Config.toCfg(state);
  const cfg = Config.toCfg({ ...state, modRuntime: runtime({ 'climate.tropicalEdge': '18' }) });
  assert.equal(baseCfg.tropicalEdge, undefined);
  assert.equal(cfg.tropicalEdge, 18);
  const planet = Planet.build(baseCfg, () => {});
  const baseWeather = Climate.simulate(planet, baseCfg, () => {});
  const baseDerived = Climate.derive(planet, baseWeather, baseCfg, () => {});
  const weather = Climate.simulate(planet, cfg, () => {});
  const derived = Climate.derive(planet, weather, cfg, () => {});
  const a = arrayDigest(baseDerived), b = arrayDigest(derived);
  assert.ok(a.length > 0, '气候派生结果应包含数值数组');
  assert.notEqual(a, b, '不同 tropicalEdge 应改变真实气候派生结果');
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ 'climate.tropicalEdge': '99' }) }), /运行时规则值无效/);
});
