"use strict";
// Hydro.simulate 全链路冒烟：星球→气候→水文在合成 cfg 上完整跑通。
// 背景：径流累积抽 Rust 内核时 section 3 的解构丢了 order/nOrd，
// 后续节引用未定义变量会抛 ReferenceError；此测试钉住全路径不抛错。
const assert = require("node:assert/strict");
const test = require("node:test");
global.self = global.window = global;
const R = require("node:path").join(__dirname, "..", "site/engine/");
require(R + "app/config.js");
for (const n of ["noise-core", "noise", "military", "terrain-coast", "planet", "climate-normals", "climate", "soil", "hydro"])
  require(R + "core/" + n + ".js");
Hydro.bindPriorityFloodFallback();
Hydro.bindRunoffFallback();
const state = Config.defaults();
state.seed = 602423356;
state.res = 360;
const cfg = Config.toCfg(state);
const planet = Planet.build(cfg, () => {});
const weather = Climate.simulate(planet, cfg, () => {});
const derived = Climate.derive(planet, weather, cfg, () => {});

test("Hydro.simulate 全路径跑通且水系非空（JS 兜底）", () => {
  const hydro = Hydro.simulate(planet, derived, cfg, () => {});
  assert.ok(hydro && hydro.q, "返回流量场");
  let wet = 0, rivers = 0;
  for (let i = 0; i < hydro.q.length; i++) { if (hydro.q[i] > 0) wet++; if (hydro.stream && hydro.stream[i]) rivers++; }
  assert.ok(wet > 0, "有径流格");
  assert.ok(hydro.down && hydro.down.length === hydro.q.length, "下游方向场完整");
});

test('same seed: a mod changes the river threshold without changing upstream runoff', () => {
  require(R + 'core/mod-manifest.js');
  const baseline = Hydro.simulate(planet, derived, cfg, () => {});
  const pack = { schema:1, id:'river.test', version:'1.0.0', name:'river',
    gameVersions:[Config.APP_VERSION], rules:{'water.channelThreshold':'2'} };
  const changed = Config.toCfg({...state,modSnapshot:[pack]});
  const other = Hydro.simulate(planet, derived, changed, () => {});
  assert.equal(other.qth,baseline.qth*2);
  assert.deepEqual(other.q,baseline.q);
  assert.equal(Config.toCfg(state).channelThreshold,undefined);
});
