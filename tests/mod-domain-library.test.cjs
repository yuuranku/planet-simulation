'use strict';
// Library registration through ModHost transactions reaches Config.toCfg customLibraries and validates by HumanRules.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const H = require('./helpers/mod-third-stage.cjs');
global.self = global.window = global;
const R = path.join(__dirname, '..', 'site', 'engine');
require(R + '/core/human-rules.js');
require(R + '/core/mod-manifest.js');
require(R + '/core/mod-api.js');
require(R + '/app/config.js');
for (const n of ['noise-core', 'noise', 'military']) require(R + '/core/' + n + '.js');
require(R + '/app/mod-worker.js');
require(R + '/app/mod-host.js');
const { Config, HumanRules, ModApi, ModHost, ModWorker } = global;

test('library intent validates with HumanRules, merges into runtime customLibraries and supports remove', async () => {
  const entry = { kind: 'culture', id: 'test.runtime-culture', label: '运行时文化', cat: 'agrarian', mode: 'realistic', n: { states: ['阿'] } };
  const bytes = H.makeWasm({ intents: [{ op: 'set', target: 'library', entry }] });
  const decl = H.logicDecl(bytes, { permissions: ['read', 'register'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest('lib.pkg', decl, { gameVersions: [Config.APP_VERSION] }));
  const state = Config.defaults();
  await ModHost.useMemoryStores();
  await ModHost.installPackage(mod, new Map([[decl.file, bytes]]));
  ModHost.setWorkerFactory(() => {
    const w = {
      onmessage: null, onerror: null,
      postMessage(msg) {
        setImmediate(() => {
          try { const output = ModWorker.execute(msg.moduleBytes, msg.input, msg.limits); if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: true, output } }); }
          catch (e) { if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: false, error: { code: e.code || 'ERR', message: e.message } } }); }
        });
      },
      terminate() {},
    };
    return w;
  });
  await assert.rejects(ModHost.run({ world: state, mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  await ModHost.grant(state, mod, 'fixture', 'register');
  const r = await ModHost.run({ world: state, mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.ok(r.dirty.includes('libraries'));
  assert.equal(state.modRuntime.libraries.length, 1);
  assert.doesNotThrow(() => HumanRules.validateLibrary(state.modRuntime.libraries[0], 'culture'));
  const cfg = Config.toCfg(state);
  assert.ok(cfg.customLibraries.some((c) => c.id === 'test.runtime-culture'));
  // Re-running the same intent conflicts instead of duplicating the ID; world stays unchanged.
  const rev = state.modRuntime.revision;
  await assert.rejects(ModHost.run({ world: state, mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'CONFLICT');
  assert.equal(state.modRuntime.revision, rev);
  assert.equal(state.modRuntime.libraries.length, 1);
  // Remove intent drops the runtime library and toCfg no longer injects it.
  const removeOutput = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'library', kind: 'culture', id: 'test.runtime-culture' }] }, decl, false);
  const removed = ModHost.applyOutput(state, mod, decl, removeOutput, state.modRuntime.revision, new Set(['register']));
  assert.equal(removed.revision, rev + 1);
  assert.equal(state.modRuntime.libraries.length, 0);
  const after = Config.toCfg(state);
  assert.ok(!(after.customLibraries ?? []).some((c) => c.id === 'test.runtime-culture'));
  // Removing a missing runtime library reports MISSING_LIBRARY.
  assert.throws(() => ModHost.applyOutput(state, mod, decl, removeOutput, state.modRuntime.revision, new Set(['register'])), (e) => e.code === 'MISSING_LIBRARY');
});

test('species and religion runtime libraries validate, merge into cfg and are resolved by HumanRules.species', async () => {
  const species = {
    kind: 'species', id: 'test.runtime-person', label: '测试族', color: [120, 150, 200], spaces: ['surface', 'cave'],
    temperature: [0, 30], mountainMobility: 1, foodNeed: 1, traits: [],
    life: { maturity: 14, oldAge: 60, maximum: 90, infantMortality: 0.1, adultMortality: 0.02, oldAgeMortality: 0.2 },
  };
  const religion = { kind: 'religion', id: 'test.religion-two', label: '测试宗教', mode: 'realistic', type: 'polytheist', spread: 'ethnic', names: { faiths: ['天神教'] } };
  const bytes = H.makeWasm({ intents: [{ op: 'set', target: 'library', entry: species }, { op: 'set', target: 'library', entry: religion }] });
  const decl = H.logicDecl(bytes, { permissions: ['register'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest('lib2.pkg', decl, { gameVersions: [Config.APP_VERSION] }));
  const state = Config.defaults();
  await ModHost.useMemoryStores();
  await ModHost.installPackage(mod, new Map([[decl.file, bytes]]));
  ModHost.setWorkerFactory(() => {
    const w = {
      onmessage: null, onerror: null,
      postMessage(msg) {
        setImmediate(() => {
          try { const output = ModWorker.execute(msg.moduleBytes, msg.input, msg.limits); if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: true, output } }); }
          catch (e) { if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: false, error: { code: e.code || 'ERR', message: e.message } } }); }
        });
      },
      terminate() {},
    };
    return w;
  });
  await ModHost.grant(state, mod, 'fixture', 'register');
  await ModHost.run({ world: state, mod, moduleId: 'fixture', phase: 'world.edit' });
  const cfg = Config.toCfg(state);
  assert.ok(cfg.speciesLibraries.some((s) => s.id === 'test.runtime-person'));
  assert.ok(cfg.customReligions.some((r) => r.id === 'test.religion-two'));
  assert.doesNotThrow(() => HumanRules.validateLibrary(cfg.customReligions.find((r) => r.id === 'test.religion-two'), 'religion'));
  const surface = HumanRules.species(cfg), seabed = HumanRules.species(cfg, 'seabed');
  assert.ok(surface.some((s) => s.id === 'test.runtime-person'));
  assert.ok(!seabed.some((s) => s.id === 'test.runtime-person'));
});
