'use strict';
// Runtime event log: emit intent validation, bounded history, snapshot visibility and rollback via runtime backups.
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
const { ModApi, ModWorker, ModHost } = global;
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
test('event emit validates, persists in runtime, is visible in snapshot, bounded to 128 and restored by backups', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const bytes = H.makeWasm({ intents: [{ op: 'emit', target: 'event', type: 'harvest.good', subject: '省:青州', message: '丰收', year: 1800, data: { yield: 1.2 } }] });
  const decl = H.logicDecl(bytes, { permissions: ['read', 'write'], phases: ['world.edit'] });
  const mod = ModApi.validate(H.manifest('ev.pkg', decl));
  await ModHost.installPackage(mod, new Map([[decl.file, bytes]]));
  const w = { seed: 12345, res: 544, a: { era: 'B' }, cfg: { endYear: 1800 }, stats: { population: 100000 }, cities: [], countries: [] };
  await ModHost.bindModule(w, mod, 'fixture');
  await ModHost.grant(w, mod, 'fixture', 'read'); await ModHost.grant(w, mod, 'fixture', 'write');
  const r = await ModHost.run({ world: w, mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.ok(r.dirty.includes('events'));
  let events = ModHost.listEvents(w);
  assert.equal(events.length, 1);
  assert.equal(events[0].modId, 'ev.pkg'); assert.equal(events[0].type, 'harvest.good'); assert.equal(events[0].subject, '省:青州'); assert.equal(events[0].message, '丰收'); assert.equal(events[0].year, 1800); assert.deepEqual(events[0].data, { yield: 1.2 });
  assert.equal(typeof events[0].at, 'number'); assert.ok(events[0].id.startsWith('ev-'));
  assert.equal(ModHost.snapshot(w, true).events.length, 1);
  assert.equal(ModHost.snapshot(w, false), null);
  // invalid emits leave the runtime untouched
  const before = JSON.stringify(w.modRuntime);
  const apply = (intent) => { const out = ModHost.validateOutput({ intents: [intent] }, decl, false); return ModHost.applyOutput(w, mod, decl, out, w.modRuntime.revision, new Set(['write'])); };
  const bads = [
    { op: 'clear', target: 'event' },
    { op: 'emit', target: 'event', type: 'BadUpper' },
    { op: 'emit', target: 'event', type: 'a.b', message: 'x'.repeat(201) },
    { op: 'emit', target: 'event', type: 'a.b', data: [1, 2] },
    { op: 'emit', target: 'event', type: 'a.b', data: { t: 'x'.repeat(2100) } },
    { op: 'emit', target: 'event', type: 'a.b', year: 1.5 },
    { op: 'emit', target: 'event', type: 'a.b', subject: 'x'.repeat(97) },
  ];
  for (const intent of bads) assert.throws(() => apply(intent), (e) => e.code === 'BAD_INTENT');
  assert.equal(JSON.stringify(w.modRuntime), before);
  // bounded ring keeps the newest 128 events in emit order
  const backupBefore = await ModHost.backupRuntime(w, '一条事件时');
  for (let i = 0; i < 129; i++) apply({ op: 'emit', target: 'event', type: 'ev.' + i });
  events = ModHost.listEvents(w);
  assert.equal(events.length, 128);
  assert.equal(events[0].type, 'ev.1');
  assert.equal(events[127].type, 'ev.128');
  assert.equal(ModHost.snapshot(w, true).events.length, 64, '只读快照最多暴露最近 64 条');
  // backup/restore rolls the event log back with the runtime
  await ModHost.restoreBackup(w, backupBefore.id);
  assert.equal(ModHost.listEvents(w).length, 1);
  assert.equal(ModHost.listEvents(w)[0].type, 'harvest.good');
});
