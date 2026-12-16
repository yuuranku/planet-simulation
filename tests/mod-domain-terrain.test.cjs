'use strict';
// Terrain domain adapter evidence: runtime terrain patch -> Config.toCfg -> real Planet/Climate/Hydro pipeline.
const assert = require('node:assert/strict');
const test = require('node:test');
global.self = global.window = global;
const R = require('node:path').join(__dirname, '..', 'site/engine/');
require(R + 'core/mod-manifest.js');
require(R + 'app/config.js');
for (const n of ['noise-core', 'noise', 'military', 'terrain-coast', 'terrain-patches', 'planet', 'climate-normals', 'climate', 'soil', 'hydro'])
  require(R + 'core/' + n + '.js');
Hydro.bindPriorityFloodFallback();
Hydro.bindRunoffFallback();
const state = Config.defaults();
state.seed = 602423356;
state.res = 360;
const runtime = (patches) => ({ format: 1, revision: 1, worldId: 'w-terrain', modules: {}, rules: {}, libraries: [], periods: [], regions: [], metrics: [], terrainPatches: patches });

function arrayDigest(value) {
  const parts = [];
  for (const key of Object.keys(value).sort()) {
    const v = value[key];
    if (ArrayBuffer.isView(v) && typeof v.length === 'number') {
      let h = 0;
      for (let i = 0; i < v.length; i += Math.max(1, Math.floor(v.length / 512))) h = (Math.imul(h, 31) + Number(v[i]) * 1000 | 0) | 0;
      parts.push(key + ':' + v.length + ':' + h);
    }
  }
  return parts.join('|');
}

test('runtime terrain patch changes real elevation, coast-derived climate and hydro downstream', () => {
  const baseCfg = Config.toCfg(state);
  const P0 = Planet.build(baseCfg, () => {});
  const W = P0.W, H = P0.H;
  let target = -1;
  for (let i = 0; i < P0.elev.length; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (P0.elev[i] > 500 && P0.elev[i] < 3000 && x > 80 && x < W - 80 && y > 60 && y < H - 60) { target = i; break; }
  }
  assert.ok(target >= 0, '应找到可测试的陆地区域');
  const cx = target % W, cy = Math.floor(target / W), radius = 8, delta = 1200;
  const baseElev = P0.elev[target];
  const far = Math.max(0, target - 40 * W);
  const baseFar = P0.elev[far];
  const cfg = Config.toCfg({ ...state, modRuntime: runtime([{ owner: 'test.mod', id: 'hill', x: cx, y: cy, radius, delta }]) });
  assert.deepEqual(JSON.parse(JSON.stringify(cfg.terrainPatches)), [{ x: cx, y: cy, radius, delta }]);
  const P1 = Planet.build(cfg, () => {});
  const changed = TerrainPatches.apply(P1, cfg.terrainPatches);
  assert.ok(changed > 0);
  assert.ok(Math.abs(P1.elev[target] - (baseElev + delta)) < 1, '中心高程应叠加 delta');
  assert.equal(P1.elev[far], baseFar, '远离补丁的格不变');
  assert.ok(Math.abs(P1.elev[target] - baseElev) > 1000);
  // Downstream real solvers: climate derive and hydro depend on patched elevation.
  const baseWeather = Climate.simulate(P0, baseCfg, () => {});
  const baseDerived = Climate.derive(P0, baseWeather, baseCfg, () => {});
  const baseHydro = Hydro.simulate(P0, baseDerived, baseCfg, () => {});
  const weather = Climate.simulate(P1, cfg, () => {});
  const derived = Climate.derive(P1, weather, cfg, () => {});
  const hydro = Hydro.simulate(P1, derived, cfg, () => {});
  assert.notEqual(arrayDigest(baseDerived), arrayDigest(derived), '地形补丁应改变真实气候派生结果');
  assert.notEqual(arrayDigest(baseHydro.q ? { q: baseHydro.q } : {}), arrayDigest(hydro.q ? { q: hydro.q } : {}), '地形补丁应改变真实水文径流');
  assert.ok(Number.isFinite(P1.elev[target]) && Number.isFinite(hydro.q[target]));
  // Validation failures are rejected before touching real world data.
  assert.throws(() => Config.toCfg({ ...state, modRuntime: runtime([{ owner: 't', id: 'a', x: cx, y: cy, radius, delta: 5000 }]) }), /高度变化/);
  assert.throws(() => TerrainPatches.validate([{ x: cx, y: cy, radius: 0, delta: 100 }]), /半径/);
  assert.throws(() => TerrainPatches.validate([{ x: cx, y: cy, radius: 2, delta: 100, extra: 1 }]), /未知字段/);
  assert.throws(() => TerrainPatches.validate([{ x: cx, y: cy, radius: 2, delta: 100 }, { x: cx, y: cy, radius: 2, delta: 200 }]), /重复/);
  assert.throws(() => TerrainPatches.apply(P1, [{ x: W + 1, y: 0, radius: 2, delta: 100 }]), /超出地图范围/);
});
