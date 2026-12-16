'use strict';
// Mapping coverage: runtime rules across domains land on the cfg fields consumed by existing algorithms.
const assert = require('node:assert/strict');
const test = require('node:test');
global.self = global.window = global;
const R = require('node:path').join(__dirname, '..', 'site/engine/');
require(R + 'core/mod-manifest.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military']) require(R + 'core/' + n + '.js');
const state = Config.defaults();
const base = Config.toCfg(state);
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-map', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });
// [runtime rule key, probe value, cfg field, baseline cfg value]
const cases = [
  ['geology.plateSpeed', '1.5', 'plateSpeed', undefined],
  ['climate.tropicalEdge', '18', 'tropicalEdge', undefined],
  ['climate.polarEdge', '50', 'polarEdge', undefined],
  ['water.channelThreshold', '2', 'channelThreshold', undefined],
  ['agriculture.soilExponent', '1.2', 'soilExponent', undefined],
  ['agriculture.irrigation', '1.3', 'irrigationGain', undefined],
  ['agriculture.yield', '2.5', 'foodMultiplier', undefined],
  ['population.foodDaily', '2400', 'foodDaily', base.foodDaily],
  ['population.habitatExponent', '1.1', 'habitatExponent', undefined],
  ['cities.urbanShare', '0.3', 'urbanShare', undefined],
  ['cities.capitalWeight', '2.5', 'capitalWeight', undefined],
  ['cities.metroWeight', '4', 'metroWeight', undefined],
  ['cities.townWeight', '1.5', 'townWeight', undefined],
  ['town.density', '1.4', 'builtDensity', undefined],
  ['town.blockLength', '1.2', 'blockLength', undefined],
  ['town.blockDepth', '1.1', 'blockDepth', undefined],
  ['town.grid', '0.5', 'gridWeight', undefined],
  ['politics.empireSize', '20', 'empireSize', undefined],
  ['politics.republicStage', '5', 'republicStage', undefined],
  ['history.birthRate', '1.1', 'birthMultiplier', undefined],
  ['history.unrest', '1.1', 'unrestThreshold', undefined],
  ['history.revolt', '0.8', 'revoltMultiplier', undefined],
  ['history.famine', '0.7', 'famineMultiplier', undefined],
  ['history.policyInterval', '50', 'policyInterval', undefined],
  ['culture.assimilation', '1.4', 'assimilationMultiplier', undefined],
  ['religion.spread', '1.3', 'spreadMultiplier', undefined],
  ['works.frequency', '1.5', 'projectFrequency', undefined],
  ['works.duration', '1.2', 'projectDuration', undefined],
  ['works.burden', '0.9', 'projectBurden', undefined],
  ['wonders.frequency', '1.5', 'wonderFrequency', undefined],
  ['wonders.survival', '1.2', 'wonderRetention', undefined],
  ['roads.level', '2', 'transport', 1],
  ['settlement.floodPenalty', '0.4', 'floodPenalty', undefined],
];
const rules = Object.fromEntries(cases.map(([k, v]) => [k, v]));
test('all mapped runtime rule domains reach their cfg fields through Config.toCfg', () => {
  const cfg = Config.toCfg({ ...state, modRuntime: runtime(rules) });
  for (const [key, value, field, baseline] of cases) {
    assert.equal(cfg[field], Number(value), key + ' -> ' + field);
    if (baseline !== undefined) assert.equal(base[field], baseline, '基线 ' + field);
  }
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ ...rules, 'politics.empireSize': '1.5' }) }), /运行时规则值无效/);
});
