'use strict';
// Town domain adapter evidence: runtime rule town.storeys -> cfg.storeysScale -> town style resolveParams -> real town-worker skeleton hash changes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
global.self = global.window = global;
const R = path.join(__dirname, '..') + '/site/engine/';
require(R + 'core/mod-manifest.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military']) require(R + 'core/' + n + '.js');
const { Config } = global;
const ROOT = path.join(__dirname, '..');

function loadWorker(onPost) {
  const sandbox = { console, URL, performance, WebAssembly, setTimeout, clearTimeout, queueMicrotask };
  sandbox.self = sandbox;
  sandbox.location = { href: 'http://127.0.0.1/engine/town/town-worker.js' };
  sandbox.postMessage = (m) => onPost(m);
  const townDir = path.join(ROOT, 'site/engine/town');
  sandbox.importScripts = (...urls) => {
    for (const u of urls) {
      const clean = u.split('?')[0];
      const file = clean.startsWith('../') ? path.normalize(path.join(townDir, clean)) : path.join(townDir, clean);
      vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(townDir, 'town-worker.js'), 'utf8'), sandbox);
  return sandbox;
}
function mulberry(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function syntheticInput(seed) {
  const rnd = mulberry(seed);
  const n = 81, half = 1000, cell = 2 * half / (n - 1);
  const elevation = new Float32Array(n * n), land = new Float32Array(n * n), wetland = new Float32Array(n * n);
  const waterKind = new Uint8Array(n * n), freshLake = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * cell, y = -half + j * cell, k = j * n + i;
    let e = 160 + 60 * Math.sin(x / 420) * Math.cos(y / 380) + 30 * Math.sin((x + y) / 260) + rnd() * 3;
    e -= 45 * Math.exp(-Math.pow((y - 0.3 * x - 100) / 130, 2));
    elevation[k] = e; land[k] = 1;
  }
  return {
    schema: 'town-input-v1',
    key: { worldSeed: 12345, gridW: 180, gridH: 90, worldKey: 'harness', cityIndex: 0, year: 'present' },
    city: {
      name: '测试城', population: 9000, tier: 'town', type: '', capital: false, seat: false, era: 'preindustrial',
      lib: { id: 'harness-lib', label: '', cat: '', style: 0, plan: null }, naming: null, culture: null, religion: null, country: '测试国',
      realm: { form: '', formLabel: '', government: '', imperial: false, pop: 9000, area: 100, cities: 1, strength: 0.5 },
      wonders: [], wonderCity: null, microWorks: [], station: null, formerCapital: null, oasis: null, wonderSig: 'v3:|||||',
    },
    frame: { half, n, cell, originX: 10, originY: 10, metresX: 18000, metresY: 18000, latitude: 20, gx: 10, gy: 10, cellKm: 18 },
    region: { sigma: 40, relief: 120, mean: 160, gx: 0.001, gy: 0.0005, archipelago: false },
    elevation, land, waterKind, wetland, freshLake, rivers: [], roads: [],
    climate: { koppen: 'Cfa', koppenName: '', biome: 4, tempC: 15, precipMm: 900, snowLineM: 3000, snow: 0, veg: 0.5, agri: 0.6 },
    names: { rivers: [] }, derived: [], ancientGround: null,
  };
}
async function townHeights(storeysScale, cityOverrides) {
  const msgs = [];
  const worker = loadWorker((m) => msgs.push(m));
  const input = syntheticInput(7);
  if (storeysScale !== undefined) input.city.storeysScale = storeysScale;
  if (cityOverrides) Object.assign(input.city, cityOverrides);
  const axes = { culture: 'auto', material: 'auto', terrain: 'auto', kind: 'auto', plan: 'auto' };
  await worker.onmessage({ data: { type: 'skeleton', job: 1, input, axes, variant: 0 } });
  const err1 = msgs.find((m) => m.type === 'error');
  assert.ok(!err1, 'skeleton 报错: ' + (err1 && err1.message));
  const sk = msgs.find((m) => m.type === 'skeleton');
  assert.ok(sk && sk.skeleton.blocks.length > 0, 'skeleton 未返回街区');
  const ids = sk.skeleton.blocks.map((b, i) => b.id !== undefined ? b.id : i);
  msgs.length = 0;
  await worker.onmessage({ data: { type: 'detail', job: 1, ids } });
  const start = Date.now();
  while (Date.now() - start < 30000 && !msgs.some((m) => m.type === 'details' && m.pending === 0)) await new Promise((r) => setTimeout(r, 20));
  const err = msgs.find((m) => m.type === 'error');
  assert.ok(!err, 'detail 报错: ' + (err && err.message));
  let heights = 0, parts = 0, batches = 0;
  for (const m of msgs) if (m.type === 'details') { batches++; for (const d of m.details) { assert.ok(d && d.partH && typeof d.partH.length === 'number'); for (const h of d.partH) heights += h; parts += d.partH.length; } }
  assert.ok(batches > 0 && parts > 0, '应生成街区建筑细节');
  return { heights, parts };
}

test('runtime town.storeys reaches cfg and changes real town-worker building heights', { timeout: 180000 }, async () => {
  const state = Config.defaults();
  const runtime = (rules) => ({ format: 1, revision: 1, worldId: 'w-town', modules: {}, rules, libraries: [], periods: [], regions: [], metrics: [] });
  const baseCfg = Config.toCfg(state);
  const cfg = Config.toCfg({ ...state, modRuntime: runtime({ 'town.storeys': '1.8' }) });
  assert.equal(baseCfg.storeysScale, undefined);
  assert.equal(cfg.storeysScale, 1.8);
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime({ 'town.storeys': '9' }) }), /运行时规则值无效/);
  const base = await townHeights(undefined);
  const scaled = await townHeights(cfg.storeysScale);
  assert.ok(scaled.heights > base.heights, '楼层倍率 1.8 应提高真实街区建筑总高度');
  assert.ok(scaled.parts >= base.parts, '建筑部件数量不应减少');
  const same = await townHeights(1);
  assert.deepEqual(same, base, '倍率为 1 时保持原版输出');
  const denseCfg = Config.toCfg({ ...state, modRuntime: runtime({ 'town.density': '1.6' }) });
  assert.equal(denseCfg.builtDensity, 1.6);
  const dense = await townHeights(undefined, { builtDensity: denseCfg.builtDensity });
  assert.notDeepEqual(dense, base, '城镇密度规则应改变真实 town-worker 输出');
  const layoutCfg = Config.toCfg({ ...state, modRuntime: runtime({ 'town.blockLength': '1.3', 'town.blockDepth': '0.8', 'town.grid': '0.7' }) });
  assert.equal(layoutCfg.blockLength, 1.3);
  assert.equal(layoutCfg.blockDepth, 0.8);
  assert.equal(layoutCfg.gridWeight, 0.7);
  const layout = await townHeights(undefined, { blockLength: layoutCfg.blockLength, blockDepth: layoutCfg.blockDepth, gridWeight: layoutCfg.gridWeight });
  assert.notDeepEqual(layout, base, '街区尺度与路网权重规则应改变真实 town-worker 输出');
  const detailCfg = Config.toCfg({ ...state, modRuntime: runtime({ 'town.coverage': '1.4', 'town.lotFront': '0.7' }) });
  assert.equal(detailCfg.coverageScale, 1.4);
  assert.equal(detailCfg.lotFrontScale, 0.7);
  const detail = await townHeights(undefined, { coverageScale: detailCfg.coverageScale, lotFrontScale: detailCfg.lotFrontScale });
  assert.notDeepEqual(detail, base, '覆盖率与临街面宽规则应改变真实 town-worker 输出');
});
