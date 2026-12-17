'use strict';
// Event-driven dispatch: emitted events are delivered to subscribed modules in phase event.handle; bounded to 64 deliveries per cascade.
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
function pack(id, output, overrides) {
  const bytes = H.makeWasm(output);
  const decl = H.logicDecl(bytes, overrides);
  const mod = ModApi.validate(H.manifest(id, decl));
  return { mod, bytes, files: new Map([[decl.file, bytes]]) };
}
const newWorld = () => ({ seed: 12345, res: 544, a: { era: 'B' }, cfg: { endYear: 1800 }, stats: { population: 100000 }, cities: [], countries: [] });

test('emitted events dispatch to subscribed modules with event.handle and ack events are recorded', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const pub = pack('dispatch.pub', { intents: [{ op: 'emit', target: 'event', type: 'ping.hit' }] }, { permissions: ['read', 'write'], phases: ['world.edit'] });
  const sub = pack('dispatch.sub', { state: { handled: 1 }, subscriptions: ['ping.hit'], intents: [{ op: 'emit', target: 'event', type: 'ack.done' }] }, { permissions: ['read', 'write', 'persist'], phases: ['world.edit', 'event.handle'] });
  await ModHost.installPackage(pub.mod, pub.files);
  await ModHost.installPackage(sub.mod, sub.files);
  const w = newWorld();
  for (const p of [pub, sub]) await ModHost.bindModule(w, p.mod, 'fixture');
  for (const perm of ['read', 'write']) await ModHost.grant(w, pub.mod, 'fixture', perm);
  for (const perm of ['read', 'write', 'persist']) await ModHost.grant(w, sub.mod, 'fixture', perm);
  const subRun = await ModHost.run({ world: w, mod: sub.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.ok(subRun.dirty.includes('subscriptions'));
  assert.deepEqual(w.modRuntime.modules['dispatch.sub@1.0.0#fixture'].subs, ['ping.hit']);
  const beforeEvents = ModHost.listEvents(w);
  assert.deepEqual(beforeEvents.map((e) => e.type), ['ack.done']);
  const revBefore = w.modRuntime.revision;
  const pubRun = await ModHost.run({ world: w, mod: pub.mod, moduleId: 'fixture', phase: 'world.edit' });
  // publisher commit + subscriber event.handle commit
  assert.equal(pubRun.revision, revBefore + 1);
  assert.equal(w.modRuntime.revision, revBefore + 2, '订阅者在同一事件级联中提交一次');
  const events = ModHost.listEvents(w);
  assert.deepEqual(events.map((e) => e.type), ['ack.done', 'ping.hit', 'ack.done']);
  assert.equal(events[1].modId, 'dispatch.pub');
  assert.equal(events[2].modId, 'dispatch.sub');
  assert.deepEqual(w.modRuntime.modules['dispatch.sub@1.0.0#fixture'].state, { handled: 1 });
});

test('self-subscribed event loop is bounded to 64 deliveries per cascade', { timeout: 20000 }, async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const loop = pack('dispatch.loop', { state: { loops: 1 }, subscriptions: ['*'], intents: [{ op: 'emit', target: 'event', type: 'loop.ping' }] }, { permissions: ['read', 'write', 'persist'], phases: ['world.edit', 'event.handle'] });
  await ModHost.installPackage(loop.mod, loop.files);
  const w = newWorld();
  await ModHost.bindModule(w, loop.mod, 'fixture');
  for (const perm of ['read', 'write', 'persist']) await ModHost.grant(w, loop.mod, 'fixture', perm);
  const r = await ModHost.run({ world: w, mod: loop.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(r.revision, 2);
  assert.equal(w.modRuntime.revision, 66, '1 次初始提交 + 64 次受控派发');
  assert.equal(ModHost.listEvents(w).length, 65);
  assert.ok(ModHost.listEvents(w).every((e) => e.type === 'loop.ping'));
});
