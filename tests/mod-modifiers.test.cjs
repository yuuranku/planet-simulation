'use strict';
// Runtime modifiers: intent validation, transactional storage, snapshot visibility, world-scoped cfg consumption and year windows.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const H = require('./helpers/mod-third-stage.cjs');
global.self = global.window = global;
const R = path.join(__dirname, '..', 'site', 'engine');
require(R + '/core/mod-manifest.js');
require(R + '/core/mod-api.js');
require(R + '/app/mod-worker.js');
require(R + '/app/mod-host.js');
require(R + '/core/military.js');
require(R + '/app/config.js');
const { ModApi, ModWorker, ModHost, Config } = global;
function directWorkerFactory() {
  return () => {
    const adapter = {
      onmessage: null, onerror: null, terminated: false,
      postMessage(msg) {
        setImmediate(() => {
          try {
            const output = ModWorker.execute(msg.moduleBytes, msg.input, msg.limits);
            if (adapter.onmessage) adapter.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: true, output } });
          } catch (e) {
            if (adapter.onmessage) adapter.onmessage({ data: { type: 'result', jobId: msg.jobId, ok: false, error: { code: e.code || 'ERR', message: e.message } } });
          }
        });
      },
      terminate() { adapter.terminated = true; },
    };
    return adapter;
  };
}
function packFor(id, output) {
  const bytes = H.makeWasm(output);
  const decl = H.logicDecl(bytes, { permissions: ['read', 'write', 'persist'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest(id, decl));
  return { mod, decl, files: new Map([[decl.file, bytes]]) };
}
const world = () => ({ seed: 12345, res: 544, a: { era: 'B' }, cfg: { endYear: 1800 }, stats: { population: 100000 }, cities: [], countries: [] });

test('world modifiers layer on runtime rules in cfg build with modes, scopes and year windows; storage is transactional and removable', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const state = Config.defaults();
  state.seed = 12345; state.res = 360;
  const baseYear = Config.toCfg(state).endYear;
  assert.equal(typeof baseYear, 'number');
  const p = packFor('mods.pkg', { state: {}, intents: [
    { op: 'set', target: 'rules', key: 'agriculture.yield', value: '1.2' },
    { op: 'set', target: 'modifier', id: 'frost', key: 'agriculture.yield', mode: 'multiply', value: 0.5, scope: 'world' },
    { op: 'set', target: 'modifier', id: 'warm', key: 'agriculture.yield', mode: 'add', value: 0.3, scope: 'world', fromYear: baseYear - 10, untilYear: baseYear + 10 },
    { op: 'set', target: 'modifier', id: 'local', key: 'town.storeys', mode: 'set', value: 9, scope: 'country', scopeId: 'country:aurora' },
    { op: 'set', target: 'modifier', id: 'cap', key: 'agriculture.yield', mode: 'min', value: 0.65, scope: 'world' },
    { op: 'set', target: 'modifier', id: 'floor', key: 'agriculture.yield', mode: 'max', value: 0.2, scope: 'world' },
  ] });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  await ModHost.bindModule(w, p.mod, 'fixture');
  await ModHost.grant(w, p.mod, 'fixture', 'read'); await ModHost.grant(w, p.mod, 'fixture', 'write'); await ModHost.grant(w, p.mod, 'fixture', 'persist');
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  const cfg = Config.toCfg({ ...state, modRuntime: w.modRuntime });
  // 1.2 * 0.5 = .6, +.3 = .9, country-scoped ignored for world cfg, min .65, max .2 => .65
  assert.ok(Math.abs(cfg.foodMultiplier - 0.65) < 1e-12, 'got ' + cfg.foodMultiplier);
  assert.equal(cfg.modifiers.length, 5);
  const snap = ModHost.snapshot(w, true);
  assert.equal(snap.modifiers.length, 5);
  assert.equal(snap.modifiers[0].modId, 'mods.pkg');
  assert.equal(ModHost.snapshot(w, false), null);
  // Start the warm window after the world's end year: it no longer applies => .6 then min .65/max .2 => .6
  const futureRt = JSON.parse(JSON.stringify(w.modRuntime));
  const warmRec = futureRt.modifiers.find((m) => m.id === 'warm'); warmRec.fromYear = baseYear + 1; warmRec.untilYear = baseYear + 20;
  const future = Config.toCfg({ ...state, modRuntime: futureRt });
  assert.ok(Math.abs(future.foodMultiplier - 0.6) < 1e-12, 'future got ' + future.foodMultiplier);
  // Transactional validation failures leave the world untouched
  const before = JSON.stringify(w.modRuntime);
  const bad = (intent) => { const out = ModHost.validateOutput({ intents: [intent] }, p.decl, false); assert.throws(() => ModHost.applyOutput(w, p.mod, p.decl, out, w.modRuntime.revision, new Set(['write']))); };
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'wonders.myth', mode: 'multiply', value: 0.5 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'power', value: 2 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 2e9 });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, scope: 'country' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, scope: 'country', scopeId: 'aurora' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'town.grid', mode: 'multiply', value: 2, scope: 'city', scopeId: '青州' });
  bad({ op: 'set', target: 'modifier', id: 'x', key: 'agriculture.yield', mode: 'add', value: 1, fromYear: 10, untilYear: 5 });
  bad({ op: 'remove', target: 'modifier', id: 'nope' });
  assert.equal(JSON.stringify(w.modRuntime), before, '失败的事务不改动世界');
  // Remove own modifier; second removal is MISSING_MODIFIER
  const rm = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'modifier', id: 'warm' }] }, p.decl, false);
  ModHost.applyOutput(w, p.mod, p.decl, rm, w.modRuntime.revision, new Set(['write']));
  assert.equal(ModHost.snapshot(w, true).modifiers.some((m) => m.id === 'warm'), false);
  const again = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'modifier', id: 'warm' }] }, p.decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, p.decl, again, w.modRuntime.revision, new Set(['write'])), (e) => e.code === 'MISSING_MODIFIER');
});

test('reject corrupted runtime records before replacing the world', async () => {
    const w = world();
    const payload = ModHost.runtimeExport(w);
    const before = structuredClone(w);
    for (const records of [{events:[null]}, {modifiers:[{id:'bad'}]}, {events:Array(129).fill({})}]) {
        const runtime = {...payload.runtime, ...records};
        await assert.rejects(ModHost.runtimeImport(w, {...payload, runtime}), e => e.code === 'CORRUPT_RUNTIME');
        assert.deepEqual(w, before);
        assert.equal((await ModHost.diagnose({...w, modRuntime:runtime})).ok, false);
    }
});

test('default world accepts set and multiplier without an explicit rule and rejects invalid effective values', async () => {
    const st=Config.defaults();
    const runtime=ModHost.runtimeExport(st).runtime;
    runtime.modifiers=['population.capacityBaseline','agriculture.yield','town.storeys'].map((key,i)=>({
        key,id:'m'+i,modId:'audit.defaults',scope:'world',mode:i?'multiply':'set',value:2
    }));
    const cfg=Config.toCfg({...st,modRuntime:runtime});
    assert.deepEqual([cfg.capacityBaseline,cfg.foodMultiplier,cfg.storeysScale],[2,2,2]);
    runtime.rules['planet.plateCount']='12';
    runtime.modifiers[0]={...runtime.modifiers[0],key:'planet.plateCount',value:-1.5};
    assert.throws(()=>Config.toCfg({...st,modRuntime:runtime}),/修正后/);
    await assert.rejects(ModHost.runtimeImport(st,{format:1,runtime}),{code:'CORRUPT_RUNTIME'});
    assert.equal(st.modRuntime,undefined);
});
