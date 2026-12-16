'use strict';
// Population carrying-capacity adapter: runtime parameters -> Config.toCfg -> pure double-precision bounds used by Society.
const assert = require('node:assert/strict');
const test = require('node:test');
global.self = global.window = global;
const R = require('node:path').join(__dirname, '..', 'site/engine/');
require(R + 'core/mod-manifest.js');
require(R + 'core/population-capacity.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military']) require(R + 'core/' + n + '.js');
const { ModManifest, PopulationCapacity, Config } = global;
const state = Config.defaults();
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-pop', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });

test('runtime capacity parameters are validated, mapped to cfg and reach double-precision bounds up to 50 billion', () => {
  const rules = { 'population.capacityBaseline': '50', 'population.eraCap': '100000000000', 'population.capMax': '50000000000' };
  const parsed = ModManifest.validate({ schema: 1, id: 'pop.check', name: 'pop', version: '1.0.0', gameVersions: [Config.APP_VERSION], rules });
  assert.equal(parsed.rules['population.capMax'], '50000000000');
  const cfg = Config.toCfg({ ...state, modRuntime: runtime(rules) });
  assert.equal(cfg.capacityBaseline, 50);
  assert.equal(cfg.populationEraCap, 100000000000);
  assert.equal(cfg.populationCapMax, 50000000000);
  for (const bad of [
    { 'population.eraCap': '0' }, { 'population.eraCap': '1000000000001' }, { 'population.capMax': '-1' },
    { 'population.capacityBaseline': '0.01' }, { 'population.capacityBaseline': '1e3' }, { 'population.capacityBaseline': '2000' },
  ]) {
    assert.throws(() => ModManifest.validate({ schema: 1, id: 'bad.pop', name: 'bad', version: '1.0.0', gameVersions: [Config.APP_VERSION], rules: { ...rules, ...bad } }));
    assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ ...rules, ...bad }) }), /运行时规则值无效/);
  }
  // Raw range 1.5e10..2.5e10 with baseline 2 -> 3e10..5e10, below era cap 1e11.
  const big = PopulationCapacity.bounds(1.5e10, 2.5e10, { eraMax: 1e11, baseline: 2 });
  assert.equal(big.popMin, 30000000000);
  assert.equal(big.popMax, 50000000000);
  assert.ok(Number.isSafeInteger(big.popMax));
  // Era clamp keeps the original proportional minimum.
  const era = PopulationCapacity.bounds(3e9, 4e9, { eraMax: 9.5e8 });
  assert.equal(era.popMax, 950000000);
  assert.equal(era.popMin, Math.floor(3e9 * 9.5e8 / 4e9));
  // Absolute cap 5e10 with baseline 50 and era 1e11 -> both bounds end at 5e10.
  const capped = PopulationCapacity.bounds(3e9, 4e9, { eraMax: 1e11, baseline: 50, absoluteMax: 5e10 });
  assert.equal(capped.popMin, 5e10);
  assert.equal(capped.popMax, 5e10);
  // Values around 2^31 and 2^32 stay exact integers.
  const wide = PopulationCapacity.bounds(2147483648, 4294967296, { eraMax: 1e12 });
  assert.equal(wide.popMin, 2147483648);
  assert.equal(wide.popMax, 4294967296);
  // range mode is still limited by the carrying ceiling.
  const ranged = PopulationCapacity.bounds(1e9, 2.5e10, { popMode: 'range', popRange: [5e10, 6e10], eraMax: 1e12 });
  assert.equal(ranged.popMax, 2.5e10);
  assert.equal(ranged.popMin, 2.5e10);
  for (const bad of [
    () => PopulationCapacity.bounds(-1, 10, { eraMax: 1e9 }),
    () => PopulationCapacity.bounds(1, 2, { eraMax: 0 }),
    () => PopulationCapacity.bounds(1, 2, { eraMax: 1e12 + 1 }),
    () => PopulationCapacity.bounds(1, 2, { eraMax: 1e9, baseline: 0 }),
    () => PopulationCapacity.bounds(1, 2, { eraMax: 1e9, absoluteMax: -1 }),
    () => PopulationCapacity.bounds(NaN, 2, { eraMax: 1e9 }),
  ]) assert.throws(bad, /无效/);
});
