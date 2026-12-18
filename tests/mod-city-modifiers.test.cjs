'use strict';
// City-scoped modifiers reach the real CityInput town-input builder (applyCityModifiers is called in buildAt before town-worker input).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
global.self = global.window = global;
const R = path.join(__dirname, '..') + '/site/engine/';
require(R + 'core/mod-manifest.js');
require(R + 'core/military.js');
require(R + 'app/config.js');
require(R + 'core/city-input.js');
const { Config, CityInput } = global;
const runtime = (modifiers) => ({ format: 1, revision: 1, worldId: 'w-city', modules: {}, rules: {}, libraries: [], periods: [], regions: [], metrics: [], modifiers });

test('city-scoped modifiers in cfg.modifiers transform only the named city town scales with modes and year windows', () => {
  assert.equal(typeof CityInput.applyCityModifiers, 'function');
  const modifiers = [
    { id: 'd', modId: 'm', key: 'town.density', mode: 'multiply', value: 1.5, scope: 'city', scopeId: '青州' },
    { id: 's', modId: 'm', key: 'town.storeys', mode: 'add', value: 1, scope: 'city', scopeId: '青州' },
    { id: 'c', modId: 'm', key: 'town.coverage', mode: 'min', value: 0.8, scope: 'city', scopeId: '青州' },
    { id: 'l', modId: 'm', key: 'town.lotFront', mode: 'max', value: 1.3, scope: 'city', scopeId: '青州' },
    { id: 'b', modId: 'm', key: 'town.blockLength', mode: 'set', value: 1.7, scope: 'city', scopeId: '青州' },
    { id: 'p', modId: 'm', key: 'town.blockDepth', mode: 'multiply', value: 0.5, scope: 'city', scopeId: '青州' },
    { id: 'g', modId: 'm', key: 'town.grid', mode: 'multiply', value: 2, scope: 'city', scopeId: '青州' },
    { id: 'other', modId: 'm', key: 'town.density', mode: 'set', value: 9, scope: 'city', scopeId: '别城' },
    { id: 'country', modId: 'm', key: 'town.density', mode: 'set', value: 9, scope: 'country', scopeId: '青州' },
    { id: 'countryReal', modId: 'm', key: 'town.storeys', mode: 'multiply', value: 2, scope: 'country', scopeId: '大夏' },
    { id: 'countryOther', modId: 'm', key: 'town.coverage', mode: 'set', value: 0.1, scope: 'country', scopeId: '北戎' },
    { id: 'provinceReal', modId: 'm', key: 'town.blockDepth', mode: 'add', value: 0.2, scope: 'province', scopeId: '青州府' },
    { id: 'provinceOther', modId: 'm', key: 'town.blockLength', mode: 'set', value: 9, scope: 'province', scopeId: '河朔府' },
    { id: 'future', modId: 'm', key: 'town.storeys', mode: 'multiply', value: 2, scope: 'city', scopeId: '青州', fromYear: 1900 },
    { id: 'past', modId: 'm', key: 'town.lotFront', mode: 'set', value: 0.1, scope: 'city', scopeId: '青州', untilYear: 1700 },
  ];
  const state = Config.defaults();
  const cfg = Config.toCfg({ ...state, modRuntime: runtime(modifiers) });
  assert.equal(cfg.modifiers.length, modifiers.length);
  assert.equal(cfg.foodMultiplier, Config.toCfg(state).foodMultiplier, 'city-scoped modifiers do not alter world cfg fields');
  const city = { builtDensity: 1, blockLength: 1.2, blockDepth: 0.6, storeysScale: 1.5, coverageScale: 1, lotFrontScale: 1 };
  CityInput.applyCityModifiers(city, cfg.modifiers, '青州', 1800, '大夏', '青州府');
  assert.equal(city.builtDensity, 1.5);
  assert.equal(city.storeysScale, 3, 'city and country modifiers respect the storey limit');
  assert.equal(city.coverageScale, 0.8);
  assert.equal(city.lotFrontScale, 1.3);
  assert.equal(city.blockLength, 1.7);
  assert.ok(Math.abs(city.blockDepth - 0.85) < 1e-12, '街区纵深先限制到 0.65，再叠加省级 0.2');
  assert.equal(city.gridWeight, undefined, 'unsupported town.grid modifier is ignored for city scope');
  const other = { builtDensity: 1, storeysScale: 1.5, lotFrontScale: 1 };
  CityInput.applyCityModifiers(other, cfg.modifiers, '别城', 1800, '大夏', '河朔府');
  assert.equal(other.builtDensity, 2);
  assert.equal(other.storeysScale, 3, '同属大夏的另一座城继承国家作用域楼层倍率，但不受青州城市作用域影响');
  assert.equal(other.lotFrontScale, 1);
  assert.equal(other.blockLength, 1.8, '河朔府省级 town.blockLength set 作用于该省城市');
  assert.equal(city.blockLength, 1.7, '河朔府省级修正不覆盖青州府城市');
  const empty = {};
  CityInput.applyCityModifiers(empty, [{ key: 'town.coverage', mode: 'multiply', value: 0.75, scope: 'city', scopeId: '空城' }], '空城', 1800);
  assert.equal(empty.coverageScale, 0.75, 'missing base scale defaults to 1');
});

test('configuration replaces untrusted limits with the declared history and city ranges', () => {
  const modifiers = ['history.birthRate','town.density'].map((key,i)=>({
    key, scope:i?'city':'world', scopeId:'test', mode:'multiply', value:10, min:-999, max:999
  }));
  const cfg = Config.toCfg({...Config.defaults(), modRuntime:runtime(modifiers)});
  assert.deepEqual(cfg.modifiers.map(({min,max})=>[min,max]), [[0,1.5],[0.5,2]]);
  assert.equal(modifiers[0].max,999);
});
