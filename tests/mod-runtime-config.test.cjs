'use strict';
// Same-seed A/B: a runtime transaction writes state.modRuntime.rules and the real hydro solver consumes it.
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
const runtime = { format: 1, revision: 1, worldId: 'w-ab', modules: {}, rules: { 'water.channelThreshold': '2' }, libraries: [], periods: [], regions: [], metrics: [] };

test('runtime rule changes the real hydro threshold without changing upstream runoff', () => {
  const baselineCfg = Config.toCfg(state);
  const planet = Planet.build(baselineCfg, () => {});
  const weather = Climate.simulate(planet, baselineCfg, () => {});
  const derived = Climate.derive(planet, weather, baselineCfg, () => {});
  const baseline = Hydro.simulate(planet, derived, baselineCfg, () => {});
  const changedCfg = Config.toCfg({ ...state, modRuntime: runtime });
  assert.equal(changedCfg.channelThreshold, 2);
  assert.equal(baselineCfg.channelThreshold, undefined);
  const changed = Hydro.simulate(planet, derived, changedCfg, () => {});
  assert.equal(changed.qth, baseline.qth * 2);
  assert.deepEqual(changed.q, baseline.q);
  assert.throws(() => Config.toCfg({ ...state, modRuntime: { ...runtime, rules: { 'water.channelThreshold': '99' } } }), /运行时规则值无效/);
});
