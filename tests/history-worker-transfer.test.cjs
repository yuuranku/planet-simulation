'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const v8 = require('node:v8');

// 1.7.0 起的历史传输协议（见 worker.js 的 history / historyCampaign 处理）：
// 首开只发时间线地图所需数据 —— military.campaigns 只发 campaignBrief 摘要
// （id 与双方 forces、motion 扁平时间线等，不带完整 timeline/battle 细节），
// effects 不再发送（置 undefined），armies 照常分片；完整战役按 historyId 用
// historyCampaign 消息单独取。本测试按此协议验收，完整性断言改在 historyCampaign 一侧。

function sample() {
  return {
    version: 23, regionOf: Uint16Array.from([1, 2, 3]), lanes: [], events: [{ text: '世界历史', year: 100 }],
    military: {
      version: 1,
      campaigns: Array.from({ length: 90 }, (_, n) => ({
        id: `campaign-${n}`, attacker: 0, defender: 1, source: 1, target: 2,
        startTime: n * 10, resultTime: n * 10 + 5, endTime: n * 10 + 6, objective: 'border', status: 'won',
        forces: { attacker: { mobilized: 100 + n, deaths: { combat: n } }, defender: { mobilized: 50, deaths: { combat: 1 } } },
        route: { kind: 'land', points: [[0, 0], [1, 1]] }, control: { to: 0 },
        timeline: Array.from({ length: 12 }, (_, time) => ({
          at: time, phase: `阶段${n}-${time}`,
          attacker: { progress: time / 12, active: true }, defender: { progress: 0, active: time < 6 },
          note: 'x'.repeat(300)
        }))
      })),
      effects: Array.from({ length: 70 }, (_, id) => ({ id, count: id * 2 })),
      armies: Array.from({ length: 70 }, (_, p) => ({ p, history: [[p, p * 10]] }))
    }
  };
}

function harness(history, options = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../site/engine/core/worker.js'), 'utf8');
  const marker = 'let world = null, atlas = null, RWor = null, preparedCurrent = null, rollbackCurrent = null;';
  assert.ok(source.includes(marker), 'worker world 声明标记已变更，请同步 harness 注入方式');
  const messages = [];
  let chunkCount = 0;
  const context = {
    __history: history, importScripts() {}, setTimeout, clearTimeout, URL,
    location: { href: 'http://localhost/site/engine/core/worker.js' },
    Creation: { natureConfigKey: () => '' },
    Hydro: { bindPriorityFlood() {} }, AtlasCoastField: { bind() {} },
    fetch: () => Promise.resolve(),
    WebAssembly: { instantiateStreaming: async () => ({ instance: {} }) }
  };
  context.self = context;
  context.postMessage = message => {
    if (message.type === 'historyChunk' && options.failChunk && ++chunkCount === options.failChunk) {
      options.failChunk = 0;
      throw new Error('simulated chunk failure');
    }
    if (v8.serialize(message).byteLength > 120000) throw new Error('simulated single-message limit');
    messages.push(structuredClone(message));
  };
  vm.runInNewContext(source.replace(marker, 'let world = { history: __history, Hc: {}, Hy: {} }, atlas = null, R = null, preparedCurrent = null, rollbackCurrent = null;'), context, { filename: 'worker.js' });
  return {
    // worker 的 onmessage 先 await WASM 内核就绪再分发，始终是异步的，调用方必须 await。
    send: message => context.onmessage({ data: message }),
    take: () => messages.shift(),
    count: () => messages.length
  };
}

async function receive(worker, id) {
  let result;
  for (let n = 0; n < 10000; n++) {
    const msg = worker.take();
    assert.ok(msg, 'worker must send a response');
    assert.equal(msg.id, id);
    if (msg.type === 'error') return { error: msg };
    if (msg.type === 'historyStart') {
      result = msg.data;
      assert.deepEqual(result.military.campaigns, []);
      assert.deepEqual(result.military.armies, []);
      assert.equal(result.military.effects, undefined);
      assert.equal(typeof result.military.historyId, 'number');
      result.military.campaigns = [];
      result.military.armies = [];
    }
    else if (msg.type === 'historyChunk') result.military[msg.key].push(...msg.data);
    else if (msg.type === 'history') { assert.equal(msg.done, true); return { data: result }; }
    else assert.fail(`unexpected response ${msg.type}`);
    await worker.send({ type: 'historyNext', id });
  }
  assert.fail('history stream did not finish');
}

async function fetchCampaign(worker, historyId, campaignId, requestId) {
  await worker.send({ type: 'historyCampaign', id: requestId, historyId, campaignId });
  const msg = worker.take();
  assert.ok(msg, 'worker must answer historyCampaign');
  assert.equal(msg.id, requestId);
  if (msg.type === 'error') return { error: msg };
  assert.equal(msg.type, 'historyCampaign');
  return { data: msg.data };
}

test('campaign briefs stream exactly, full report is fetched by historyId, and the stream can be requested again', async () => {
  const original = sample(), snapshot = structuredClone(original), worker = harness(original);
  assert.ok(v8.serialize({ type: 'history', id: 1, data: original }).byteLength > 120000);
  for (const id of [1, 2]) {
    await worker.send({ type: 'history', id });
    const { data } = await receive(worker, id);
    // 摘要：字段与兵力对齐、motion 为扁平时间线、不含完整 timeline 的 note
    assert.equal(data.military.campaigns.length, 90);
    for (let n = 0; n < 90; n++) {
      const brief = data.military.campaigns[n], full = snapshot.military.campaigns[n];
      assert.equal(brief.id, full.id);
      assert.equal(brief.attacker, full.attacker);
      assert.equal(brief.status, full.status);
      assert.deepEqual(brief.forces, { attacker: full.forces.attacker, defender: full.forces.defender });
      assert.equal(brief.timeline, undefined);
      assert.equal(brief.motion.length, full.timeline.length * 6);
      assert.deepEqual(brief.motion.slice(0, 6), [0, full.timeline[0].phase, 0, true, 0, true]);
      if (n === 0) assert.ok(!('note' in brief));
    }
    assert.deepEqual(data.military.armies, snapshot.military.armies);
    assert.equal(data.version, snapshot.version);
    assert.deepEqual(data.events, snapshot.events);
    // 完整军报按 historyId 单独取回，与原始对象逐字段一致
    const full = await fetchCampaign(worker, data.military.historyId, 'campaign-3', 90 + id);
    assert.deepEqual(full.data, snapshot.military.campaigns[3]);
    assert.deepEqual(original, snapshot);
  }
  // historyId 对不上（世界已切换）时拒绝发完整军报
  const refused = await fetchCampaign(worker, 424242, 'campaign-3', 99);
  assert.match(refused.error.message, /世界已切换/);
});

test('empty military lists and cancelled requests do not block subsequent requests', async () => {
  const empty = sample();
  for (const key of ['campaigns', 'effects', 'armies']) empty.military[key] = [];
  const worker = harness(empty);
  await worker.send({ type: 'history', id: 1 });
  assert.equal(worker.take().type, 'historyStart');
  await worker.send({ type: 'historyCancel', id: 1 });
  await worker.send({ type: 'historyNext', id: 1 });
  assert.equal(worker.count(), 0);
  await worker.send({ type: 'history', id: 2 });
  const { data } = await receive(worker, 2);
  assert.deepEqual(data.military.campaigns, []);
  assert.deepEqual(data.military.armies, []);
  assert.equal(data.military.effects, undefined);
  assert.equal(data.version, empty.version);
});

test('failed batch reports the request error, preserves history and allows retry', async () => {
  const original = sample(), snapshot = structuredClone(original), worker = harness(original, { failChunk: 2 });
  await worker.send({ type: 'history', id: 1 });
  const { error } = await receive(worker, 1);
  assert.equal(error.requestType, 'history');
  assert.match(error.message, /simulated chunk failure/);
  assert.deepEqual(original, snapshot);
  await worker.send({ type: 'history', id: 2 });
  const { data } = await receive(worker, 2);
  assert.equal(data.military.campaigns.length, 90);
  assert.deepEqual(data.military.campaigns[7].forces, snapshot.military.campaigns[7].forces);
  assert.deepEqual(original, snapshot);
});
