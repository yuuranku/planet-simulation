'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const H = require('./helpers/mod-third-stage.cjs');
global.self = global.window = global;
const R = path.join(__dirname, '..', 'site', 'engine');
require(R + '/core/mod-manifest.js');
require(R + '/core/mod-api.js');
require(R + '/app/mod-worker.js');
require(R + '/app/mod-host.js');
const { ModManifest, ModApi, ModWorker, ModHost } = global;
const GAME = '1.7.0.5';
const world = (extra = {}) => ({ seed: 12345, res: 544, a: { era: 'B' }, cfg: { endYear: 1800 }, stats: { population: 100000 }, cities: [], countries: [], ...extra });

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
const workerPath = path.join(R, 'app', 'mod-worker.js');
function nodeWorkerFactory() {
  const script = [
    "const { parentPort } = require('node:worker_threads');",
    "const fs = require('node:fs'); const vm = require('node:vm');",
    "globalThis.addEventListener = (t, fn) => { if (t === 'message') parentPort.on('message', (data) => fn({ data })); };",
    "globalThis.postMessage = (m) => parentPort.postMessage(m);",
    'vm.runInThisContext(fs.readFileSync(' + JSON.stringify(workerPath) + ", 'utf8'));",
  ].join('\n');
  return () => {
    const worker = new Worker(script, { eval: true });
    const adapter = { onmessage: null, onerror: null, postMessage(m) { worker.postMessage(m); }, terminate() { worker.terminate(); } };
    worker.on('message', (data) => { if (adapter.onmessage) adapter.onmessage({ data }); });
    worker.on('error', (err) => { if (adapter.onerror) adapter.onerror({ message: String(err && err.message || err) }); });
    return adapter;
  };
}
function packFor(id, output, overrides = {}, opts = {}) {
  const bytes = H.makeWasm(output, opts);
  const decl = H.logicDecl(bytes, overrides);
  const mod = ModApi.validate(H.manifest(id, decl));
  return { mod, bytes, files: new Map([[decl.file, bytes]]) };
}
async function setup(mod, worldState) {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  await ModHost.installPackage(mod.mod ?? mod, mod.files);
  return worldState;
}

beforeEach(async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
});

test('capability registry is machine-readable and mirrors declarative rules', () => {
  const caps = ModApi.capabilities();
  assert.ok(caps.length > 40);
  assert.equal(new Set(caps.map((c) => c.id)).size, caps.length);
  for (const c of caps) for (const key of ['id', 'kind', 'input', 'output', 'unit', 'range', 'permission', 'lifecycle', 'cost', 'conflict', 'dependsOn', 'since', 'notes'])
    assert.ok(c[key] !== undefined, c.id + ' 缺少 ' + key);
  for (const id of ['read.world', 'write.rules', 'write.state', 'write.entity', 'write.terrain', 'write.registry', 'register.library', 'register.period', 'register.region', 'register.metric', 'render.panel', 'interact.action', 'advance.tick'])
    assert.ok(caps.some((c) => c.id === id), id);
  const ruleCaps = caps.filter((c) => c.id.startsWith('rule.'));
  assert.equal(ruleCaps.length, Object.keys(ModManifest.SCHEMA).length - 1);
  for (const cap of ruleCaps) assert.ok(ModManifest.describe(cap.id.slice(5)), cap.id);
});

test('schema 2 validation enforces versions, permissions, sizes and explicit fields', () => {
  const bytes = H.makeWasm({ ok: true });
  const good = H.manifest('demo.pkg', H.logicDecl(bytes));
  const parsed = ModApi.validate(good);
  assert.equal(parsed.schema, 2);
  assert.equal(parsed.logic[0].abi, 1);
  const bads = [
    { ...good, apiVersion: '9.9.9' },
    { ...good, logic: [{ ...good.logic[0], abi: 2 }] },
    { ...good, logic: [{ ...good.logic[0], permissions: ['root'] }] },
    { ...good, logic: [{ ...good.logic[0], bytes: 300000 }] },
    { ...good, logic: [{ ...good.logic[0], file: 'logic/../evil.wasm' }] },
    { ...good, logic: [{ ...good.logic[0], extra: 1 }] },
    { ...good, scripts: {} },
    { ...good, logic: Array.from({ length: 9 }, (_, i) => ({ ...good.logic[0], id: 'm' + i, file: 'logic/m' + i + '.wasm' })) },
    { ...good, logic: [] },
  ];
  for (const bad of bads) assert.throws(() => ModApi.validate(bad));
});

test('schema 2 ZIP verifies explicit files, lengths and SHA-256; old schema 1 path stays unchanged', async () => {
  const out = { state: { count: 1 } };
  const bytes = H.makeWasm(out);
  const decl = H.logicDecl(bytes);
  const m1 = H.manifest('zip.pkg', decl, { logic: [decl], name: '包' });
  const zip = H.makeZip({ 'mod.json': JSON.stringify(m1), [decl.file]: bytes });
  const opened = await ModApi.unpackWithFiles(new Uint8Array(zip));
  assert.equal(opened.mod.id, 'zip.pkg');
  assert.equal(opened.files.get(decl.file).length, bytes.length);
  assert.equal(ModApi.moduleBytes(opened.mod, 'fixture').length, bytes.length);
  // undeclared file
  const extraZip = H.makeZip({ 'mod.json': JSON.stringify(m1), [decl.file]: bytes, 'logic/evil.wasm': bytes });
  await assert.rejects(ModApi.unpackWithFiles(new Uint8Array(extraZip)), /未声明/);
  // tampered bytes
  const tampered = Buffer.from(bytes); tampered[tampered.length - 1] ^= 1;
  const badZip = H.makeZip({ 'mod.json': JSON.stringify(m1), [decl.file]: tampered });
  await assert.rejects(ModApi.unpackWithFiles(new Uint8Array(badZip)), /摘要|校验/);
  // length mismatch
  const m2 = H.manifest('len.pkg', { ...decl, bytes: decl.bytes + 1 });
  const badLen = H.makeZip({ 'mod.json': JSON.stringify(m2), [decl.file]: bytes });
  await assert.rejects(ModApi.unpackWithFiles(new Uint8Array(badLen)), /长度/);
  // schema 1 remains untouched
  const old = fs.readFileSync(path.join(__dirname, '..', 'docs/examples/theme/mod.json'));
  const oldParsed = await ModApi.unpack(new Uint8Array(old));
  assert.equal(oldParsed.schema, 1);
  assert.equal(ModManifest.validate(oldParsed).id, oldParsed.id);
});

test('mixed resolution orders dependencies and reports cycles across schemas', () => {
  const bytes = H.makeWasm({ ok: 1 });
  const a = H.manifest('mod.a', H.logicDecl(bytes), { requires: { 'mod.b': '*' }, loadAfter: ['mod.b'] });
  const b = { schema: 1, id: 'mod.b', name: 'b', version: '1.0.0', gameVersions: [GAME] };
  assert.deepEqual(ModApi.resolve([a, b], GAME).map((m) => m.id), ['mod.b', 'mod.a']);
  const cycA = H.manifest('cyc.a', H.logicDecl(bytes), { loadAfter: ['cyc.b'] });
  const cycB = H.manifest('cyc.b', H.logicDecl(bytes), { loadAfter: ['cyc.a'] });
  assert.throws(() => ModApi.resolve([cycA, cycB], GAME), /循环依赖/);
  const analyzed = ModApi.analyze([b, a], GAME);
  assert.equal(analyzed.modules.length, 1);
  assert.equal(analyzed.modules[0].modId, 'mod.a');
  const sysMod = ModApi.validate(H.manifest('sys.pkg', H.logicDecl(H.makeWasm({ ok: 1 })), { scope: 'world', system: [{ key: 'double', label: '双倍', op: 'multiply', a: 'population', b: 2 }] }));
  const projected = ModApi.evaluatePackages([sysMod]);
  const rows = ModManifest.evaluate(projected, { stats: { population: 100 } }, 0);
  assert.equal(rows[0].values[0], 200);
});

test('schema probe routes logic packages to the runtime dialog and keeps schema 1 in the manager', async () => {
  const bytes = H.makeWasm({ ok: 1 });
  const decl = H.logicDecl(bytes);
  const zip = H.makeZip({ 'mod.json': JSON.stringify(H.manifest('probe.pkg', decl)), [decl.file]: bytes });
  assert.equal(await ModApi.packageSchema(new Uint8Array(zip)), 2);
  assert.equal(await ModApi.packageSchema(new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'docs/examples/theme/mod.json')))), 1);
  const oldZip = H.makeZip({ 'mod.json': JSON.stringify({ schema: 1, id: 'old.pkg', name: 'old', version: '1.0.0', gameVersions: [GAME] }) });
  assert.equal(await ModApi.packageSchema(new Uint8Array(oldZip)), 1);
});

test('worker policy rejects imports, unbounded memory, extra exports and invalid output pointers', () => {
  assert.ok(WebAssembly.validate(H.makeWasm({ ok: true })));
  const ok = ModWorker.execute(H.makeWasm({ hello: 42 }), { input: 1 });
  assert.deepEqual(ok, { hello: 42 });
  assert.throws(() => ModWorker.execute(H.makeWasm({ ok: true }, { imports: true }), {}), (e) => e.code === 'WASM_IMPORT');
  assert.throws(() => ModWorker.execute(H.makeWasm({ ok: true }, { noMax: true }), {}), (e) => e.code === 'WASM_MEMORY');
  assert.throws(() => ModWorker.execute(H.makeWasm({ ok: true }, { extraExport: true }), {}), (e) => e.code === 'WASM_EXPORT');
  assert.throws(() => ModWorker.execute(H.makeWasm('not json at all'), {}), (e) => e.code === 'BAD_JSON');
  assert.throws(() => ModWorker.execute(H.makeWasm({ ok: true }, { badPointer: true }), {}), (e) => e.code === 'OUT_OF_BOUNDS');
  assert.throws(() => ModWorker.execute(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]), {}), (e) => e.code === 'WASM_MEMORY' || e.code === 'WASM_EXPORT');
});

test('rules write requires explicit write grant, commits once and rejects stale revisions', async () => {
  const p = packFor('rules.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2.5' }] });
  const w = await setup(p, world());
  const before = JSON.stringify(w);
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  assert.equal(JSON.stringify(w), before);
  await ModHost.grant(w, p.mod, 'fixture', 'read');
  await ModHost.grant(w, p.mod, 'fixture', 'write');
  const first = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(first.revision, 1);
  assert.equal(w.modRuntime.rules['agriculture.yield'], '2.5');
  assert.ok(first.dirty.includes('rules'));
  const second = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(second.revision, 2);
  const decl = p.mod.logic[0];
  const output = ModHost.validateOutput({ intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '3' }] }, decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, output, 1, new Set(['write'])), (e) => e.code === 'STALE_REVISION');
  assert.equal(w.modRuntime.revision, 2);
  const removeOut = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'rules', key: 'agriculture.yield' }] }, decl, false);
  const removedRule = ModHost.applyOutput(w, p.mod, decl, removeOut, w.modRuntime.revision, new Set(['write']));
  assert.equal(removedRule.revision, 3);
  assert.equal(w.modRuntime.rules['agriculture.yield'], undefined);
  assert.ok((await ModHost.listGrants(w, p.mod, 'fixture')).includes('write'));
  const revokedAll = await ModHost.revokeAll(w, p.mod, 'fixture');
  assert.ok(revokedAll.includes('read') && revokedAll.includes('write'));
  assert.equal((await ModHost.listGrants(w, p.mod, 'fixture')).length, 0);
  await ModHost.revoke(w, p.mod, 'fixture', 'write');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  assert.equal(w.modRuntime.revision, 3);
});

test('invalid intents leave world untouched and duplicate writes conflict', async () => {
  const p = packFor('bad.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '999' }] });
  const w = await setup(p, world());
  for (const perm of ['read', 'write']) await ModHost.grant(w, p.mod, 'fixture', perm);
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'INVALID_INTENT');
  assert.equal(w.modRuntime, undefined);
  const dup = packFor('dup.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }, { op: 'set', target: 'rules', key: 'agriculture.yield', value: '3' }] });
  await setup(dup, w);
  for (const perm of ['read', 'write']) await ModHost.grant(w, dup.mod, 'fixture', perm);
  await assert.rejects(ModHost.run({ world: w, mod: dup.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'CONFLICT');
  assert.equal(w.modRuntime, undefined);
});

test('state, entities, panel, action and tick are namespaced, persisted and never auto-advanced', async () => {
  const output = {
    state: { counter: 7 },
    intents: [{ op: 'set', target: 'entity', collection: 'towers', id: 't1', value: { level: 3 } }],
    panel: { title: '测试面板', rows: [{ label: '数量', value: '1' }], actions: [{ id: 'boost', label: '推进' }] },
  };
  const p = packFor('state.pkg', output);
  const w = await setup(p, world());
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.afterCreate' }), (e) => e.code === 'PERMISSION');
  for (const perm of ['read', 'write', 'persist', 'render', 'interact', 'advance']) await ModHost.grant(w, p.mod, 'fixture', perm);
  const r = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.afterCreate' });
  const ms = w.modRuntime.modules['state.pkg@1.0.0#fixture'];
  assert.deepEqual(ms.state, { counter: 7 });
  assert.deepEqual(ms.entities.towers.t1, { level: 3 });
  assert.deepEqual(ModHost.ownEntities(w, p.mod, 'fixture').towers.t1, { level: 3 });
  assert.equal(ms.panel.title, '测试面板');
  assert.ok(r.dirty.includes('state') && r.dirty.includes('entities'));
  const tick1 = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 1 });
  assert.equal(tick1.revision, 2);
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 1 }), (e) => e.code === 'STALE_TICK');
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 2 });
  // world export carries state, not grants: a fresh host store cannot run without re-authorization
  const exported = JSON.parse(JSON.stringify(w));
  const snapshot = ModHost.checkpoint(w);
  assert.equal(snapshot.revision, 3);
  await ModHost.useMemoryStores();
  await ModHost.installPackage(p.mod, p.files);
  await assert.rejects(ModHost.run({ world: exported, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 3 }), (e) => e.code === 'PERMISSION');
  assert.deepEqual(exported.modRuntime.modules['state.pkg@1.0.0#fixture'].state, { counter: 7 });
  assert.equal(exported.modRuntime.modules['state.pkg@1.0.0#fixture'].tick, 2);
  const rt = ModHost.runtimeExport(w);
  assert.equal(rt.format, 1);
  const empty = world({ seed: 999 });
  const wrong = ModHost.runtimeExport(w);
  await assert.rejects(ModHost.runtimeImport(empty, wrong), (e) => e.code === 'WRONG_WORLD');
  await assert.rejects(ModHost.runtimeImport(empty, { format: 1, runtime: { format: 1, worldId: ModHost.worldId(empty), revision: 0, modules: [], rules: {}, libraries: [], periods: [], regions: [], metrics: [] } }), (e) => e.code === 'CORRUPT_RUNTIME');
});

test('bound module runs its declared world.afterCreate phase once after full grants; missing package skips', async () => {
  const p = packFor('auto.pkg', { state: { auto: 1 }, intents: [{ op: 'set', target: 'entity', collection: 'marks', id: 'a1', value: { ok: true } }] }, { permissions: ['read', 'write', 'persist'] });
  const w = world();
  await ModHost.useMemoryStores();
  await ModHost.installPackage(p.mod, p.files);
  await ModHost.bindModule(w, p.mod, 'fixture');
  let r = await ModHost.runAuto(w, 'world.afterCreate');
  assert.equal(r.ran.length, 0);
  assert.equal(r.skipped[0].reason, 'PERMISSION');
  assert.equal(w.modRuntime.revision, 1);
  for (const perm of ['read', 'write', 'persist']) await ModHost.grant(w, p.mod, 'fixture', perm);
  r = await ModHost.runAuto(w, 'world.afterCreate');
  assert.deepEqual(r.ran, ['auto.pkg@1.0.0#fixture']);
  const after = w.modRuntime.revision;
  assert.equal(w.modRuntime.modules['auto.pkg@1.0.0#fixture'].state.auto, 1);
  assert.equal(w.modRuntime.autoRuns['auto.pkg@1.0.0#fixture|world.afterCreate'], true);
  r = await ModHost.runAuto(w, 'world.afterCreate');
  assert.equal(r.ran.length, 0);
  assert.equal(w.modRuntime.revision, after);
  assert.equal(r.skipped[0].reason, 'ALREADY_RAN');
  r = await ModHost.runAuto(w, 'world.export');
  assert.deepEqual(r.ran, ['auto.pkg@1.0.0#fixture']);
  assert.equal(w.modRuntime.autoRuns['auto.pkg@1.0.0#fixture|world.export'], true);
  r = await ModHost.runAuto(w, 'world.export');
  assert.equal(r.ran.length, 0);
  await assert.rejects(ModHost.runAuto(w, 'tick'), (e) => e.code === 'BAD_PHASE');
  const w2 = world({ seed: 777 });
  await ModHost.useMemoryStores();
  await ModHost.bindModule(w2, p.mod, 'fixture');
  r = await ModHost.runAuto(w2, 'world.afterCreate');
  assert.equal(r.skipped[0].reason, 'MISSING_PACKAGE');
  assert.equal(w2.modRuntime.modules['auto.pkg@1.0.0#fixture'], undefined);
  await ModHost.installPackage(p.mod, p.files);
  assert.equal(await ModHost.uninstallPackage(p.mod), true);
  assert.equal(await ModHost.uninstallPackage(p.mod), false);
  assert.ok(!(await ModHost.packages()).some((m) => m.id === 'auto.pkg'));
  assert.equal(w2.modRuntime.modules['auto.pkg@1.0.0#fixture'], undefined);
});

test('explicit module checkpoint restores state and tick, then resumes; tamper and wrong world are rejected', async () => {
  const p = packFor('ckpt.pkg', { state: { n: 1 } });
  const w = await setup(p, world());
  for (const perm of ['advance', 'persist']) await ModHost.grant(w, p.mod, 'fixture', perm);
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 1 });
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 2 });
  const key = 'ckpt.pkg@1.0.0#fixture';
  const saved = ModHost.exportCheckpoint(w, key);
  assert.equal(saved.tick, 2);
  assert.equal(saved.checksum.length, 16);
  const tick3 = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 3 });
  assert.equal(tick3.revision, 3);
  const restored = await ModHost.importCheckpoint(w, p.mod, 'fixture', saved);
  assert.equal(restored.tick, 2);
  assert.equal(w.modRuntime.modules[key].tick, 2);
  assert.deepEqual(w.modRuntime.modules[key].state, { n: 1 });
  // after rollback the same tick can be computed again, with a new world revision
  const resumed = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'tick', tick: 3 });
  assert.equal(resumed.revision, restored.revision + 1);
  const tampered = { ...saved, state: { n: 99 } };
  await assert.rejects(ModHost.importCheckpoint(w, p.mod, 'fixture', tampered), (e) => e.code === 'CHECKPOINT_INVALID');
  const otherWorld = world({ seed: 999 });
  await assert.rejects(ModHost.importCheckpoint(otherWorld, p.mod, 'fixture', JSON.parse(JSON.stringify(saved))), (e) => e.code === 'WRONG_WORLD');
});

test('declarative registrations validate ranges and overlaps', async () => {
  const period = { from: 100, until: 200, target: 'history.birthRate', value: 0.8, label: '阶段' };
  const region = { target: 'agriculture', field: 'temperature', low: 5, high: 20, factor: 1.2, offset: 0 };
  const metric = { scope: 'world', system: [{ key: 'double', label: '双倍', op: 'multiply', a: 'population', b: 2 }] };
  const good = packFor('register.pkg', { intents: [
    { op: 'set', target: 'period', entry: period },
    { op: 'set', target: 'region', entry: region },
    { op: 'set', target: 'metric', scope: 'world', system: metric.system },
  ] });
  const w = await setup(good, world());
  for (const perm of ['read', 'register']) await ModHost.grant(w, good.mod, 'fixture', perm);
  const r = await ModHost.run({ world: w, mod: good.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.deepEqual([...r.dirty].sort(), ['metrics', 'periods', 'regions']);
  assert.equal(w.modRuntime.periods.length, 1);
  assert.equal(w.modRuntime.regions.length, 1);
  assert.equal(w.modRuntime.metrics[0].modId, 'register.pkg');
  const derived = ModHost.deriveMetrics(w, { stats: { population: 1000 } });
  assert.equal(derived.length, 1);
  assert.equal(derived[0].scope, 'world');
  assert.deepEqual(derived[0].labels, ['双倍']);
  assert.equal(derived[0].rows[0].values[0], 2000);
  const metricPacks = ModApi.metricPackages(w);
  assert.equal(metricPacks.length, 1);
  assert.equal(ModManifest.evaluate(metricPacks, { stats: { population: 1000 } }, 0)[0].values[0], 2000);
  const overlap = packFor('overlap.pkg', { intents: [{ op: 'set', target: 'period', entry: { ...period, from: 150, until: 250 } }] });
  await setup(overlap, w);
  for (const perm of ['read', 'register']) await ModHost.grant(w, overlap.mod, 'fixture', perm);
  await assert.rejects(ModHost.run({ world: w, mod: overlap.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'CONFLICT');
  const badRegion = packFor('region.pkg', { intents: [{ op: 'set', target: 'region', entry: { ...region, factor: 9 } }] });
  await setup(badRegion, w);
  for (const perm of ['read', 'register']) await ModHost.grant(w, badRegion.mod, 'fixture', perm);
  await assert.rejects(ModHost.run({ world: w, mod: badRegion.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'INVALID_INTENT');
  assert.equal(w.modRuntime.revision, r.revision);
  const declGood = good.mod.logic[0];
  const removedMetric = ModHost.applyOutput(w, good.mod, declGood, ModHost.validateOutput({ intents: [{ op: 'remove', target: 'metric' }] }, declGood, false), w.modRuntime.revision, new Set(['register']));
  assert.equal(removedMetric.revision, r.revision + 1);
  assert.equal(w.modRuntime.metrics.length, 0);
  assert.equal(ModHost.deriveMetrics(w, { stats: { population: 1000 } }).length, 0);
  assert.equal(ModApi.metricPackages(w).length, 0);
});

test('snapshot projects a computed world view: stats, collections, cities and merged rules, gated by read', async () => {
  const legacy = { schema: 1, id: 'legacy.snap', name: 'legacy', version: '1.0.0', gameVersions: [GAME], rules: { 'agriculture.yield': '1.5' } };
  const p = packFor('snap.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }] }, { permissions: ['read', 'write'], phases: ['world.edit'] });
  const w = await setup(p, world({ modSnapshot: [legacy] }));
  for (const perm of ['read', 'write']) await ModHost.grant(w, p.mod, 'fixture', perm);
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  const view = {
    stats: { population: 123456, countries: 7, provinces: 21, settlements: 88, nonNumeric: 'ignored' },
    cities: [{ x: 1, y: 2, pop: 50, name: '甲城' }, { x: 3, y: 4, pop: 60 }],
    countries: [{ pop: 100, area: 9, name: 'C' }],
    cultures: [{ name: '文化A' }, { name: '文化B' }],
    religions: [{ name: '宗教C' }],
    wonders: [],
  };
  const snap = ModHost.snapshot(w, true, view);
  assert.equal(snap.stats.population, 123456);
  assert.equal(snap.stats.provinces, 21);
  assert.equal(snap.stats.nonNumeric, undefined);
  assert.equal(snap.cities.length, 2);
  assert.equal(snap.cities[0].name, '甲城');
  assert.equal(snap.countries[0].area, 9);
  assert.equal(snap.collections.cultures.count, 2);
  assert.deepEqual(snap.collections.cultures.names, ['文化A', '文化B']);
  assert.equal(snap.collections.religions.count, 1);
  assert.equal(snap.rules['agriculture.yield'], '2');
  assert.equal(ModHost.snapshot(w, false, view), null);
});

test('grants and bindings are isolated per world; the same module must be authorized separately', async () => {
  const p = packFor('world.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }] }, { permissions: ['read', 'write'], phases: ['world.edit'] });
  const w1 = await setup(p, world({ seed: 111 }));
  const w2 = world({ seed: 222 });
  await ModHost.installPackage(p.mod, p.files);
  for (const perm of ['read', 'write']) await ModHost.grant(w1, p.mod, 'fixture', perm);
  assert.deepEqual(await ModHost.listGrants(w1, p.mod, 'fixture'), ['read', 'write']);
  assert.deepEqual(await ModHost.listGrants(w2, p.mod, 'fixture'), []);
  await assert.rejects(ModHost.run({ world: w2, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  assert.equal(w2.modRuntime, undefined);
  await ModHost.bindModule(w2, p.mod, 'fixture');
  for (const perm of ['read', 'write']) await ModHost.grant(w2, p.mod, 'fixture', perm);
  const r2 = await ModHost.run({ world: w2, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(r2.revision, 2);
  const r1 = await ModHost.run({ world: w1, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(r1.revision, 1);
  await ModHost.revokeAll(w1, p.mod, 'fixture');
  assert.deepEqual(await ModHost.listGrants(w2, p.mod, 'fixture'), ['read', 'write']);
});

test('no worker thread starts for init, bind or grants; only an authorized run spawns one', async () => {
  await ModHost.useMemoryStores();
  let spawned = 0;
  const direct = directWorkerFactory();
  ModHost.setWorkerFactory(() => { spawned++; return direct(); });
  const p = packFor('spawn.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }] }, { permissions: ['write'], phases: ['world.edit'] });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  await ModHost.bindModule(w, p.mod, 'fixture');
  assert.equal(spawned, 0, '安装与绑定不应启动逻辑线程');
  await ModHost.grant(w, p.mod, 'fixture', 'write');
  assert.equal(spawned, 0, '授权本身不应启动逻辑线程');
  const r = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(r.revision, 2);
  assert.equal(spawned, 1, '一次授权运行只启动一个专用线程');
});

test('declared actions need interact permission and undeclared phases are rejected before execution', async () => {
  const p = packFor('act.pkg', { panel: { title: '菜单', rows: [], actions: [{ id: 'go', label: '执行' }], notice: '这是一条受控提示', table: { columns: ['列A', '列B'], rows: [['x', '1'], ['y', '2']] }, fields: [
    { id: 'amount', label: '数量', type: 'number', default: 1 },
    { id: 'mode', label: '模式', type: 'select', options: ['a', 'b'], default: 'a' },
    { id: 'note', label: '备注', type: 'text' },
  ] } });
  const w = await setup(p, world());
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go' }), (e) => e.code === 'PERMISSION');
  await ModHost.grant(w, p.mod, 'fixture', 'interact');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go' }), (e) => e.code === 'UNDECLARED_ACTION');
  assert.equal(w.modRuntime, undefined);
  await ModHost.grant(w, p.mod, 'fixture', 'render');
  const published = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(published.revision, 1);
  assert.equal(published.panel.actions[0].id, 'go');
  assert.equal(published.panel.notice, '这是一条受控提示');
  assert.deepEqual(published.panel.table, { columns: ['列A', '列B'], rows: [['x', '1'], ['y', '2']] });
  assert.throws(() => ModHost.validateOutput({ panel: { title: 't', rows: [], table: { columns: ['a'], rows: [['1', '2']] } } }, p.mod.logic[0], true), (e) => e.code === 'BAD_PANEL');
  await ModHost.revoke(w, p.mod, 'fixture', 'render');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  assert.equal(w.modRuntime.revision, 1);
  await ModHost.grant(w, p.mod, 'fixture', 'render');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go', inputs: { amount: 'x' } }), (e) => e.code === 'INVALID_INPUT');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go', inputs: { zzz: 1 } }), (e) => e.code === 'INVALID_INPUT');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go', inputs: { mode: 'c' } }), (e) => e.code === 'INVALID_INPUT');
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', inputs: { amount: 1 } }), (e) => e.code === 'BAD_INPUTS');
  assert.equal(w.modRuntime.revision, 1);
  const ok = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit', action: 'go', inputs: { amount: 3, mode: 'b', note: 'hi' } });
  assert.equal(ok.revision, 2);
  const decl = { ...p.mod.logic[0], phases: ['world.edit'] };
  const limited = ModApi.validate(H.manifest('phase.pkg', decl));
  await ModHost.installPackage(limited, new Map([[decl.file, p.bytes]]));
  await ModHost.grant(w, limited, 'fixture', 'render');
  await assert.rejects(ModHost.run({ world: w, mod: limited, moduleId: 'fixture', phase: 'world.afterCreate' }), (e) => e.code === 'PHASE');
  assert.equal(w.modRuntime.revision, 2);
});

test('terrain patch intent requires write grant, validates bounds, overwrites by id and supports remove', async () => {
  const patch = { x: 10, y: 20, radius: 8, delta: 500 };
  const p = packFor('terrain.pkg', { intents: [{ op: 'set', target: 'terrain', id: 'hill1', patch }] }, { permissions: ['read', 'write'], phases: ['world.edit'] });
  const w = await setup(p, world());
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'PERMISSION');
  for (const perm of ['read', 'write']) await ModHost.grant(w, p.mod, 'fixture', perm);
  const r1 = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(r1.revision, 1);
  assert.ok(r1.dirty.includes('terrain'));
  assert.deepEqual(w.modRuntime.terrainPatches, [{ owner: 'terrain.pkg@1.0.0#fixture', id: 'hill1', ...patch }]);
  await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(w.modRuntime.terrainPatches.length, 1);
  const decl = p.mod.logic[0];
  const bad = ModHost.validateOutput({ intents: [{ op: 'set', target: 'terrain', id: 'x', patch: { ...patch, delta: 5000 } }] }, decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, bad, w.modRuntime.revision, new Set(['write'])), (e) => e.code === 'INVALID_INTENT');
  const outOfBounds = ModHost.validateOutput({ intents: [{ op: 'set', target: 'terrain', id: 'x', patch: { ...patch, x: 600 } }] }, decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, outOfBounds, w.modRuntime.revision, new Set(['write'])), (e) => e.code === 'INVALID_INTENT');
  assert.equal(w.modRuntime.terrainPatches.length, 1);
  const remove = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'terrain', id: 'hill1' }] }, decl, false);
  const removed = ModHost.applyOutput(w, p.mod, decl, remove, w.modRuntime.revision, new Set(['write']));
  assert.equal(w.modRuntime.terrainPatches.length, 0);
  assert.equal(removed.revision, 3);
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, remove, w.modRuntime.revision, new Set(['write'])), (e) => e.code === 'MISSING_PATCH');
});

test('state migration runs the new module state.migrate phase with persist grant and moves state to the new version key', async () => {
  const oldP = packFor('mig.pkg', { state: { v: 1 } }, { stateSchema: 1, phases: ['world.edit'] });
  const w = await setup(oldP, world());
  await ModHost.grant(w, oldP.mod, 'fixture', 'persist');
  await ModHost.run({ world: w, mod: oldP.mod, moduleId: 'fixture', phase: 'world.edit' });
  const oldKey = 'mig.pkg@1.0.0#fixture';
  assert.deepEqual(w.modRuntime.modules[oldKey].state, { v: 1 });
  const bytes2 = H.makeWasm({ state: { v: 2 } });
  const decl2 = H.logicDecl(bytes2, { stateSchema: 2, phases: ['state.migrate', 'world.edit'] });
  const newMod = ModApi.validate({ ...H.manifest('mig.pkg', decl2), version: '2.0.0' });
  await ModHost.installPackage(newMod, new Map([[decl2.file, bytes2]]));
  const before = JSON.stringify(w);
  await assert.rejects(ModHost.migrateModule(w, oldP.mod, newMod, 'fixture'), (e) => e.code === 'PERMISSION');
  assert.equal(JSON.stringify(w), before);
  await ModHost.grant(w, newMod, 'fixture', 'persist');
  const migrated = await ModHost.migrateModule(w, oldP.mod, newMod, 'fixture');
  assert.equal(migrated.fromStateSchema, 1);
  assert.equal(migrated.toStateSchema, 2);
  assert.equal(w.modRuntime.modules[oldKey], undefined);
  const newKey = 'mig.pkg@2.0.0#fixture';
  assert.equal(w.modRuntime.modules[newKey].stateSchema, 2);
  assert.deepEqual(w.modRuntime.modules[newKey].state, { v: 2 });
  // the migrated module can run under its new key
  const next = await ModHost.run({ world: w, mod: newMod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(next.revision, migrated.revision + 1);
  // same schema does not migrate
  const same = packFor('mig.same', { state: { v: 3 } }, { stateSchema: 1 });
  const bytesSame = H.makeWasm({ state: { v: 4 } });
  const declSame = H.logicDecl(bytesSame, { stateSchema: 1, phases: ['state.migrate'] });
  const same2Mod = ModApi.validate({ ...H.manifest('mig.same', declSame), version: '2.0.0' });
  const w2 = await setup(same, world({ seed: 42 }));
  await ModHost.installPackage(same2Mod, new Map([[declSame.file, bytesSame]]));
  await ModHost.grant(w2, same2Mod, 'fixture', 'persist');
  await assert.rejects(ModHost.migrateModule(w2, same.mod, same2Mod, 'fixture'), (e) => e.code === 'NO_MIGRATION');
});

test('public registry definitions are namespaced, visible in read snapshots and removable', async () => {
  const p = packFor('reg.pkg', { intents: [{ op: 'set', target: 'registry', collection: 'techs', id: 'steam', value: { cost: 10, tier: 2 } }] }, { permissions: ['read', 'register'], phases: ['world.edit'] });
  const w = await setup(p, world());
  for (const perm of ['read', 'register']) await ModHost.grant(w, p.mod, 'fixture', perm);
  const r = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.ok(r.dirty.includes('registry'));
  const snap = ModHost.snapshot(w, true);
  assert.deepEqual(snap.registries['reg.pkg'].techs.steam, { cost: 10, tier: 2 });
  const decl = p.mod.logic[0];
  const bad = ModHost.validateOutput({ intents: [{ op: 'set', target: 'registry', collection: 'techs', id: 'big', value: { note: 'x'.repeat(3000) } }] }, decl, false);
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, bad, w.modRuntime.revision, new Set(['register'])), (e) => e.code === 'INVALID_INTENT');
  const remove = ModHost.validateOutput({ intents: [{ op: 'remove', target: 'registry', collection: 'techs', id: 'steam' }] }, decl, false);
  ModHost.applyOutput(w, p.mod, decl, remove, w.modRuntime.revision, new Set(['register']));
  assert.deepEqual(ModHost.snapshot(w, true).registries['reg.pkg'], {});
  assert.throws(() => ModHost.applyOutput(w, p.mod, decl, remove, w.modRuntime.revision, new Set(['register'])), (e) => e.code === 'MISSING_REGISTRY');
  assert.equal(ModHost.snapshot(w, false), null);
});

test('runtime backups snapshot before every run, restore rolls back runtime state, delete works and retention keeps 8', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const p = packFor('bak.pkg', { state: { n: 1 }, intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }] }, { permissions: ['read', 'write', 'persist'], phases: ['world.edit'] });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  await ModHost.bindModule(w, p.mod, 'fixture');
  for (const perm of ['read', 'write', 'persist']) await ModHost.grant(w, p.mod, 'fixture', perm);
  const r1 = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  assert.equal(w.modRuntime.rules['agriculture.yield'], '2');
  let list = await ModHost.listBackups(w);
  assert.equal(list.length, 1);
  assert.ok(list[0].label.includes('运行前'));
  assert.equal(list[0].revision, 1, '自动备份保存的是运行前（绑定后）修订');
  const manual = await ModHost.backupRuntime(w, '里程碑');
  assert.equal(manual.revision, r1.revision);
  const r2 = await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  list = await ModHost.listBackups(w);
  assert.equal(list.length, 3);
  assert.equal(list[0].label, '自动 · 运行前 world.edit');
  assert.equal(list[0].revision, r1.revision);
  const oldest = list[list.length - 1];
  const restored = await ModHost.restoreBackup(w, oldest.id);
  assert.equal(restored.revision, 1);
  assert.equal(w.modRuntime.revision, 1);
  assert.equal(w.modRuntime.rules['agriculture.yield'], undefined);
  assert.equal(w.modRuntime.modules['bak.pkg@1.0.0#fixture'], undefined);
  const afterRestore = await ModHost.listBackups(w);
  assert.ok(afterRestore.some((b) => b.label === '自动 · 恢复前' && b.revision === r2.revision), '恢复前自动保留当前状态');
  await assert.rejects(ModHost.restoreBackup(w, 'bk-nope'), (e) => e.code === 'BACKUP_MISSING');
  await ModHost.deleteBackup(w, manual.id);
  await assert.rejects(ModHost.deleteBackup(w, manual.id), (e) => e.code === 'BACKUP_MISSING');
  await assert.rejects(ModHost.backupRuntime(w, ''), (e) => e.code === 'BAD_LABEL');
  for (let i = 0; i < 9; i++) await ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' });
  const final = await ModHost.listBackups(w);
  assert.equal(final.length, 8, '备份上限 8 条，超限优先清理最旧自动备份');
  assert.equal(final[0].revision, 9, '最新备份是最后一次运行前的状态');
  assert.equal(ModHost.overlayOf(w).revision, 10);
});

test('diagnose reports permission gaps, healthy bindings and missing packages', async () => {
  await ModHost.useMemoryStores();
  ModHost.setWorkerFactory(directWorkerFactory());
  const p = packFor('diag.pkg', { intents: [{ op: 'set', target: 'rules', key: 'agriculture.yield', value: '2' }] }, { permissions: ['read', 'write'], phases: ['world.edit'] });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  await ModHost.bindModule(w, p.mod, 'fixture');
  let d = await ModHost.diagnose(w);
  assert.equal(d.ok, false);
  assert.ok(d.issues.some((i) => i.code === 'PERMISSION'));
  await ModHost.grant(w, p.mod, 'fixture', 'read');
  await ModHost.grant(w, p.mod, 'fixture', 'write');
  d = await ModHost.diagnose(w);
  assert.equal(d.ok, true);
  assert.equal(d.summary.bound, 1);
  await ModHost.uninstallPackage(p.mod);
  d = await ModHost.diagnose(w);
  assert.ok(d.issues.some((i) => i.code === 'MISSING_PACKAGE'));
  assert.equal(d.summary.bound, 1);
});

test('dedicated worker watchdog terminates an infinite loop and leaves world unchanged', { timeout: 10000 }, async () => {
  ModHost.setWorkerFactory(nodeWorkerFactory());
  const p = packFor('loop.pkg', { state: { x: 1 } }, {}, { infiniteLoop: true });
  await ModHost.installPackage(p.mod, p.files);
  const w = world();
  for (const perm of ['read', 'persist']) await ModHost.grant(w, p.mod, 'fixture', perm);
  const started = Date.now();
  await assert.rejects(ModHost.run({ world: w, mod: p.mod, moduleId: 'fixture', phase: 'world.edit' }), (e) => e.code === 'TIMEOUT');
  assert.ok(Date.now() - started >= 1000);
  assert.equal(w.modRuntime, undefined);
});

test('1.7.11 resolves and executes a schema 2 snapshot with declarative rules', async () => {
    const p = packFor('audit.mixed', { state: { count: 1 } });
    const mod = ModApi.validate({ ...p.mod, gameVersions: ['1.7.11'], rules: { 'agriculture.yield': '1.5' } });
    const w = await setup({ ...p, mod }, world({ modSnapshot: ModApi.resolve([mod], '1.7.11') }));
    await ModHost.grant(w, mod, 'fixture', 'persist');
    assert.equal(ModHost.snapshot(w,true).rules['agriculture.yield'], '1.5');
    await ModHost.run({world:w, mod, moduleId:'fixture', phase:'world.edit'});
    assert.equal(Object.values(w.modRuntime.modules)[0].state.count, 1);
});

test('failed IndexedDB writes do not publish permissions or packages and opening is shared', async t => {
    const prior = global.indexedDB;
    t.after(async () => {
        global.indexedDB = prior;
        await ModHost.useMemoryStores();
    });
    let opens = 0;
    global.indexedDB = {
        open() {
            opens++;
            const req = { result: { transaction() {
                const tx = { objectStore: () => ({
                    get() {
                        const request = { result: undefined };
                        queueMicrotask(() => request.onsuccess());
                        return request;
                    },
                    openCursor() {
                        const cursor = { result: null };
                        queueMicrotask(() => cursor.onsuccess());
                        return cursor;
                    },
                    put() { queueMicrotask(() => tx.onabort()); }
                }) };
                return tx;
            } } };
            queueMicrotask(() => req.onsuccess());
            return req;
        }
    };
    await Promise.all([ModHost.useIndexedDb(), ModHost.useIndexedDb()]);
    assert.equal(opens, 1);
    const p = packFor('test.idb', {}), w = world();
    await assert.rejects(ModHost.grant(w,p.mod,'fixture','write'), e => e.code === 'IDB');
    assert.equal(await ModHost.hasGrant(w,p.mod,'fixture','write'), false);
    await assert.rejects(ModHost.installPackage(p.mod,p.files), e => e.code === 'IDB');
    assert.equal((await ModHost.packages()).length, 0);
});

test('runtime import rejects malformed entries and equal-revision replacements atomically', async () => {
    const w = world(), base = ModHost.runtimeExport(w);
    for (const bad of [{bindings:[null]}, {terrainPatches:[null]}, {rules:{workScale:'grand'}},
        {modules:{x:{tick:1,state:{},entities:{}}}}]) {
        await assert.rejects(ModHost.runtimeImport(w, {...base,runtime:{...base.runtime,...bad}}), {code:'CORRUPT_RUNTIME'});
        assert.equal(w.modRuntime, undefined);
    }
    base.runtime.revision = 2;
    await ModHost.runtimeImport(w,base);
    await ModHost.runtimeImport(w,base);
    const previous = structuredClone(w);
    base.runtime.rules['agriculture.yield'] = '2';
    await assert.rejects(ModHost.runtimeImport(w,base), {code:'CONFLICT'});
    assert.deepEqual(w,previous);
});

test('restore refuses to discard the only rollback point when all eight slots are manual', async () => {
    const w = world();
    for (let i=0; i<8; i++) await ModHost.backupRuntime(w, 'manual'+i);
    const saved = await ModHost.listBackups(w);
    const p = packFor('audit.restore', {});
    await ModHost.bindModule(w,p.mod,'fixture');
    const previous = structuredClone(w);
    await assert.rejects(ModHost.restoreBackup(w,saved[0].id), {code:'BACKUP_FULL'});
    assert.deepEqual(w,previous);
    assert.deepEqual(await ModHost.listBackups(w),saved);
});

test('in-flight persistence grant revoked before worker output cannot commit', async () => {
    const p = packFor('audit.revoke',{state:{x:1}});
    const w = await setup(p,world());
    await ModHost.grant(w,p.mod,'fixture','persist');
    const make = directWorkerFactory();
    ModHost.setWorkerFactory(() => {
        const worker = make();
        const send = worker.postMessage.bind(worker);
        worker.postMessage = async msg => {
            await ModHost.revoke(w,p.mod,'fixture','persist');
            send(msg);
        };
        return worker;
    });
    await assert.rejects(ModHost.run({world:w,mod:p.mod,moduleId:'fixture',phase:'world.edit'}),{code:'PERMISSION'});
    assert.equal(w.modRuntime,undefined);
});

test('unsupported worlds, non-simulation rules and missing event handling fail before commit', async () => {
    for (const [out,code] of [
        [{intents:[{target:'terrain',op:'set',id:'test',patch:{x:1,y:1,radius:1,delta:1}}]},'BAD_INTENT'],
        [{intents:[{target:'rules',op:'set',key:'workScale',value:'grand'}]},'BAD_INTENT'],
        [{subscriptions:['test.ping']},'PERMISSION']
    ]) {
        const p = packFor('audit.intent',out), w = await setup(p,world({earthReference:true}));
        await ModHost.grant(w,p.mod,'fixture','write');
        await assert.rejects(ModHost.run({world:w,mod:p.mod,moduleId:'fixture',phase:'world.edit'}),{code});
        assert.equal(w.modRuntime,undefined);
    }
});

test('large shared event history cannot block an independent reader', async () => {
    const emitter = packFor('fixture.source', { intents: Array.from({length:8}, () => ({
        op:'emit', target:'event', type:'fixture.log', data:{note:'测'.repeat(540)}
    })) });
    const w = await setup(emitter,world());
    await ModHost.grant(w,emitter.mod,'fixture','write');
    for(let i=0;i<6;i++) await ModHost.run({world:w,mod:emitter.mod,moduleId:'fixture',phase:'world.edit'});
    assert.ok(Buffer.byteLength(JSON.stringify(ModHost.snapshot(w,true))) > 65536);
    const reader=packFor('fixture.reader',{});
    await ModHost.installPackage(reader.mod,reader.files);
    await ModHost.grant(w,reader.mod,'fixture','read');
    const make=directWorkerFactory();
    let sent;
    ModHost.setWorkerFactory(()=>{
        const worker=make(), send=worker.postMessage.bind(worker);
        worker.postMessage=msg=>{sent=msg.input;send(msg);};
        return worker;
    });
    await ModHost.run({world:w,mod:reader.mod,moduleId:'fixture',phase:'world.edit'});
    assert.ok(Buffer.byteLength(JSON.stringify(sent)) <= 48 * 1024);
    assert.equal(sent.world.events.length + sent.world.omitted.events,48);
    assert.equal(sent.world.events.at(-1).id,w.modRuntime.events.at(-1).id);
    assert.equal(w.modRuntime.events.length,48);
    assert.equal(ModApi.LIMITS.MAX_INPUT_BYTES,ModWorker.LIMITS.MAX_INPUT_BYTES);
});

test('local authority stays with the local record and cannot travel with a cloned world', async () => {
    const w=world(), p=packFor('audit.local',{});
    await setup(p,w);
    const saved=ModHost.localKey(w);
    await ModHost.grant(w,p.mod,'fixture','read');
    await ModHost.backupRuntime(w);
    const clone=structuredClone(w);
    assert.equal(await ModHost.hasGrant(clone,p.mod,'fixture','read'),false);
    assert.equal((await ModHost.listBackups(clone)).length,0);
    const reopened=structuredClone(w);
    ModHost.localKey(reopened,saved);
    assert.equal(await ModHost.hasGrant(reopened,p.mod,'fixture','read'),true);
    assert.equal((await ModHost.listBackups(reopened)).length,1);
    assert.ok(!JSON.stringify(ModHost.runtimeExport(w)).includes(saved));
});

test('sibling modules cannot overwrite or remove each other’s patches, modifiers or metrics', async () => {
    const base=packFor('audit.siblings',{}), first=base.mod.logic[0];
    const mod=ModApi.validate({...base.mod,logic:[first,{...first,id:'second',file:'logic/second.wasm'}]});
    const w=world();
    for(const [index,decl] of mod.logic.entries()) {
        const intents=[
            {target:'modifier',op:'set',id:'x',key:'agriculture.yield',mode:'set',value:1+index},
            {target:'terrain',op:'set',id:'x',patch:{x:index+1,y:1,radius:1,delta:10}},
            {target:'metric',op:'set',scope:'world',system:[{key:'double',label:'double',op:'multiply',a:'population',b:2}]}
        ];
        ModHost.applyOutput(w,mod,decl,ModHost.validateOutput({intents},decl,false),index,new Set(['write','register']));
    }
    for(const field of ['modifiers','terrainPatches','metrics']) assert.equal(w.modRuntime[field].length,2);
    assert.equal(new Set(ModApi.metricPackages(w).map(p=>p.id)).size,2);
    const intents=['modifier','terrain','metric'].map(target=>({target,op:'remove',id:'x'}));
    ModHost.applyOutput(w,mod,first,ModHost.validateOutput({intents},first,false),2,new Set(['write','register']));
    for(const field of ['modifiers','terrainPatches','metrics']) assert.equal(w.modRuntime[field].length,1);
    assert.equal(w.modRuntime.modifiers[0].value,2);
});

test('concurrent manual backups keep both records and staged package validation has no side effects', async () => {
  await ModHost.useMemoryStores();
  const w = world(), p = packFor('audit.stage', { state: { a: 1 } });
  await Promise.all(['one', 'two'].map(label => ModHost.backupRuntime(w, label)));
  assert.deepEqual((await ModHost.listBackups(w)).map(r => r.label).sort(), ['one', 'two']);
  const item = await ModHost.preparePackage(p.mod, p.files);
  assert.equal(item.files.size, 1);
  await assert.rejects(ModHost.preparePackage(p.mod, new Map([['logic/fixture.wasm', new Uint8Array(1)]])), e => e.code === 'DIGEST_MISMATCH');
  assert.equal((await ModHost.packages()).length, 0);
});
