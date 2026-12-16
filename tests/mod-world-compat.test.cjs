'use strict';
// World package round trip and old-client compatibility with state.modRuntime + schema-1 snapshot.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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
const { Config, HumanRules, ModApi, ModHost, ModManifest } = global;
const wpCtx = vm.createContext({ Blob, DataView, TextDecoder, TextEncoder, Uint8Array, URL, queueMicrotask, console, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(R, 'app', 'world-package.js'), 'utf8'), wpCtx);
const { WorldPackage } = wpCtx;

test('world package keeps modRuntime and schema-1 snapshot; Config.toCfg consumes runtime rule and validateState stays compatible', async () => {
  const state = Config.defaults();
  state.seed = 602423356;
  const legacy = { schema: 1, id: 'legacy.yield', name: 'legacy', version: '1.0.0', gameVersions: [Config.APP_VERSION], rules: { 'agriculture.yield': '1.5' } };
  state.modSnapshot = [legacy];
  state.libs = { ids: [], custom: [{ id: 'test.culture', label: '测试文化', cat: 'agrarian', mode: 'realistic', n: { states: ['阿'] } }] };
  state.rlibs = { ids: [], custom: [{ id: 'test.religion', label: '测试宗教', mode: 'realistic', type: 'polytheist', spread: 'ethnic', names: { faiths: ['天神教'] } }] };
  state.slibs = { libraries: HumanRules.SPECIES.slice(0, 1) };
  assert.equal(Config.toCfg(state).foodMultiplier, 1.5);
  // Runtime package writes agriculture.yield and persisted state over the same world.
  const bytes = H.makeWasm({ state: { persisted: true }, intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2.5' }] });
  const decl = H.logicDecl(bytes, { permissions: ['read', 'write', 'persist'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest('compat.pkg', decl, { gameVersions: [Config.APP_VERSION] }));
  await ModHost.useMemoryStores();
  await ModHost.installPackage(mod, new Map([[decl.file, bytes]]));
  ModHost.setWorkerFactory(() => {
    const w = {
      onmessage: null, onerror: null,
      postMessage(msg) {
        setImmediate(() => {
          try { const output = global.ModWorker.execute(msg.moduleBytes, msg.input, msg.limits); if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: true, output } }); }
          catch (e) { if (w.onmessage) w.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: false, error: { code: e.code || 'ERR', message: e.message } } }); }
        });
      },
      terminate() {},
    };
    return w;
  });
  for (const p of ['read', 'write', 'persist']) await ModHost.grant(state, mod, 'fixture', p);
  const result = await ModHost.run({ world: state, mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(result.revision, 1);
  assert.equal(state.modRuntime.rules['agriculture.yield'], '2.5');
  // Schema-1 snapshot still restores unchanged and is not rewritten by runtime writes.
  assert.equal(ModManifest.restore(state.modSnapshot)['agriculture.yield'], '1.5');
  // Runtime wins in toCfg; old state validation with the extra optional field passes.
  const cfg = Config.toCfg(state);
  assert.equal(cfg.foodMultiplier, 2.5);
  const cloned = JSON.parse(JSON.stringify(state));
  assert.doesNotThrow(() => Config.validateState(cloned));
  // Real world package round trip through zipped manifest.
  const file = await WorldPackage.encode({ engineVersion: Config.VERSION, rulesVersion: HumanRules.VERSION, state, people: [], markers: [], names: {} }, {});
  let checked = false;
  const restored = await WorldPackage.decode(file, {
    engineVersion: Config.VERSION, rulesVersion: HumanRules.VERSION, assets: {}, validatePeople() {},
    validateState(s) {
      Config.validateState(s);
      assert.equal(s.modRuntime.rules['agriculture.yield'], '2.5');
      assert.equal(s.modRuntime.modules['compat.pkg@1.0.0#fixture'].state.persisted, true);
      assert.equal(s.modSnapshot[0].id, 'legacy.yield');
      checked = true;
    },
  });
  assert.ok(checked);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.state.modRuntime)), JSON.parse(JSON.stringify(state.modRuntime)));
  // A world without modRuntime remains valid and produces no runtime fields.
  const oldWorld = JSON.parse(JSON.stringify(state));
  delete oldWorld.modRuntime;
  delete oldWorld.modSnapshot;
  assert.doesNotThrow(() => Config.validateState(oldWorld));
  assert.equal(Config.toCfg(oldWorld).foodMultiplier, undefined);
});

test('Config accepts a world snapshot containing schema 2 packages alongside schema 1', () => {
  const state = Config.defaults();
  state.libs = { ids: [], custom: [{ id: 'test.culture', label: '测试文化', cat: 'agrarian', mode: 'realistic', n: { states: ['阿'] } }] };
  state.rlibs = { ids: [], custom: [{ id: 'test.religion', label: '测试宗教', mode: 'realistic', type: 'polytheist', spread: 'ethnic', names: { faiths: ['天神教'] } }] };
  state.slibs = { libraries: HumanRules.SPECIES.slice(0, 1) };
  const legacy = { schema: 1, id: 'legacy.one', name: 'legacy', version: '1.0.0', gameVersions: [Config.APP_VERSION], rules: { 'agriculture.yield': '1.5' } };
  const bytes = H.makeWasm({ ok: 1 });
  const decl = H.logicDecl(bytes);
  const logicPkg = ModApi.validate(H.manifest('logic.two', decl, { gameVersions: [Config.APP_VERSION], rules: { 'agriculture.yield': '2.5' }, loadAfter: ['legacy.one'] }));
  state.modSnapshot = [legacy, JSON.parse(JSON.stringify(logicPkg))];
  assert.doesNotThrow(() => Config.validateState(JSON.parse(JSON.stringify(state))));
  const cfg = Config.toCfg(state);
  assert.equal(cfg.foodMultiplier, 2.5);
});
