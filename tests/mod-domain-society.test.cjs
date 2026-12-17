'use strict';
// Society settlement/nomad/tribal target rules reach cfg fields consumed by Society parts and HistoryPolity options.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
global.self = global.window = global;
const R = path.join(__dirname, '..') + '/site/engine/';
require(R + 'core/mod-manifest.js');
require(R + 'core/military.js');
require(R + 'app/config.js');
const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-soc', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });

test('runtime society.townCount/nomadShare/tribalShare reach cfg and reject invalid values', () => {
  const state = Config.defaults();
  const cfg = Config.toCfg({ ...state, modRuntime: runtime({ 'society.townCount': '420', 'society.nomadShare': '0.35', 'society.tribalShare': '0.4' }) });
  assert.equal(cfg.towns, 420);
  assert.equal(cfg.nomadShare, 0.35);
  assert.equal(cfg.tribal, 0.4);
  const zero = Config.toCfg({ ...state, modRuntime: runtime({ 'society.nomadShare': '0', 'society.tribalShare': '0', 'society.townCount': '1' }) });
  assert.equal(zero.nomadShare, 0); assert.equal(zero.tribal, 0); assert.equal(zero.towns, 1);
  for (const bad of [{ 'society.townCount': '1.5' }, { 'society.townCount': '0' }, { 'society.townCount': '20001' }, { 'society.nomadShare': '1.2' }, { 'society.tribalShare': '-0.1' }, { 'society.nomadShare': 'abc' }]) {
    assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime(bad) }), /运行时规则值无效/);
  }
});
