'use strict';
// Engineering/wonder POI option rules: runtime enum rules override cfg workScale/wonderDensity/wonderSurvival/wonderMyth alongside numeric multipliers.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
global.self = global.window = global;
const R = path.join(__dirname, '..') + '/site/engine/';
require(R + 'core/mod-manifest.js');
require(R + 'core/military.js');
require(R + 'app/config.js');
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-poi', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });

test('runtime works/wonders option rules reach cfg as strings and reject unknown options', () => {
  const state = Config.defaults();
  const base = Config.toCfg(state);
  assert.notEqual(base.workScale, 'grand');
  const cfg = Config.toCfg({ ...state, modRuntime: runtime({ 'works.scale': 'grand', 'wonders.density': 'rich', 'wonders.survivalMode': 'high', 'wonders.myth': 'realistic', 'works.frequency': '1.5', 'wonders.survival': '1.5' }) });
  assert.equal(cfg.workScale, 'grand');
  assert.equal(cfg.wonderDensity, 'rich');
  assert.equal(cfg.wonderSurvival, 'high');
  assert.equal(cfg.wonderMyth, 'realistic');
  assert.equal(cfg.projectFrequency, 1.5);
  assert.equal(cfg.wonderRetention, 1.5);
  const off = Config.toCfg({ ...state, modRuntime: runtime({ 'works.scale': 'off' }) });
  assert.equal(off.workScale, 'off');
  for (const bad of [{ 'works.scale': 'huge' }, { 'wonders.density': 'dense' }, { 'wonders.survivalMode': 'forever' }, { 'wonders.myth': 'scifi' }, { 'wonders.myth': '1' }]) {
    assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime(bad) }), /运行时规则值无效/);
  }
});
