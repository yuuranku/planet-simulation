'use strict';
// Soil domain adapter evidence: runtime fertility multiplier reaches real Soil.compute/coarseFertility used by Society.
const assert = require('node:assert/strict');
const test = require('node:test');
global.self = global.window = global;
const R = require('node:path').join(__dirname, '..', 'site/engine/');
require(R + 'core/mod-manifest.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military', 'terrain-coast', 'terrain-patches', 'planet', 'climate-normals', 'climate', 'soil', 'hydro'])
  require(R + 'core/' + n + '.js');
Hydro.bindPriorityFloodFallback();
Hydro.bindRunoffFallback();
const state = Config.defaults();
state.seed = 602423356;
state.res = 360;
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-soil', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [], terrainPatches: [] });

test('runtime soil.fertilityMultiplier changes real soil fertility and its coarse societal projection', () => {
  const baseCfg = Config.toCfg(state);
  const cfg = Config.toCfg({ ...state, modRuntime: runtime({ 'soil.fertilityMultiplier': '2' }) });
  assert.equal(cfg.fertilityMultiplier, 2);
  assert.equal(baseCfg.fertilityMultiplier, undefined);
  const P = Planet.build(baseCfg, () => {});
  const Cl = Climate.derive(P, Climate.simulate(P, baseCfg, () => {}), baseCfg, () => {});
  const Hy = Hydro.simulate(P, Cl, baseCfg, () => {});
  const cw = P.W / 2, ch = P.H / 2;
  const base = Soil.coarseFertility({ P, Cl, Hy, cfg: baseCfg }, cw, ch);
  const doubled = Soil.coarseFertility({ P, Cl, Hy, cfg }, cw, ch);
  // Full-resolution soil fertility doubles (clamped to 1) for every non-zero, non-saturated cell.
  const rawBase = Soil.of({ P, Cl, Hy, cfg: baseCfg }), rawDouble = Soil.of({ P, Cl, Hy, cfg });
  let exactCells = 0;
  for (let i = 0; i < rawBase.fert.length; i++) {
    const before = rawBase.fert[i] / 255, after = rawDouble.fert[i] / 255;
    if (before <= 0) continue;
    if (before < 0.45) {
      assert.ok(Math.abs(after - before * 2) <= 2 / 255 + 1e-9, '未触顶格肥力应约翻倍');
      exactCells++;
    } else {
      assert.ok(after >= before, '高肥力只允许上升');
    }
  }
  assert.ok(exactCells > 1000, '应有足够未触顶土壤格');
  let changed = 0, increased = 0, samples = 0;
  for (let i = 0; i < base.length; i++) {
    if (base[i] <= 0 || base[i] >= 1) continue;
    samples++;
    if (doubled[i] !== base[i]) changed++;
    if (doubled[i] > base[i]) increased++;
  }
  assert.ok(samples > 100);
  assert.ok(changed > samples * 0.8);
  assert.ok(increased > samples * 0.8);
  // Cache key includes the multiplier: asking again with the baseline cfg must not return the doubled cache.
  const again = Soil.coarseFertility({ P, Cl, Hy, cfg: baseCfg }, cw, ch);
  assert.deepEqual(Array.from(again), Array.from(base));
  assert.deepEqual(Array.from(Soil.of({ P, Cl, Hy, cfg: baseCfg }).fert), Array.from(rawBase.fert));
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ 'soil.fertilityMultiplier': '9' }) }), /运行时规则值无效/);
});
