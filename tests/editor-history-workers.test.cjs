'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

// 从浏览器的 Worker 消息入口进入，允许在启动地区线程的间隙切换底稿。
const core = path.resolve(__dirname, '../site/engine/core');
global.self = global.window = global;
// 测试不渲染地图，避免渲染通道常驻测试进程。
global.MessageChannel = undefined;
global.location = { href: 'http://localhost/engine/core/worker.js' };
global.importScripts = (...urls) => {
    for (const url of urls) {
        const filename = path.join(core, url.split('?')[0]);
        vm.runInThisContext(fs.readFileSync(filename, 'utf8'), { filename });
    }
};
global.fetch = async () =>
    new Response(fs.readFileSync(path.join(core, '../app/terrain-analysis.wasm')), {
        headers: { 'Content-Type': 'application/wasm' }
    });
importScripts('../app/config.js', '../app/magic-settings.js', 'worker.js');

test('编辑世界 • 等待地区线程时清除底稿，拒收过期人文结果并允许新底稿重试', async (t) => {
    const doc = Creation.newDoc({ W: 128, H: 64, seed: 6060 });
    for (let i = 0; i < doc.terrain.length; i++) {
        const d = Math.hypot(((i % 128) - 64) / 44, (Math.floor(i / 128) - 32) / 20);
        if (d < 0.95) doc.terrain[i] = Math.round(180 + (1 - d) * 1400);
    }
    doc.modes.terrain = 'manual';
    const heightmap = Creation.heightmap(doc);
    const cfg = {
        ...Config.toCfg({ ...Config.defaults(), seed: doc.seed, res: 128, gv: 2 }),
        W: heightmap.width,
        H: heightmap.height,
        radius: 1600,
        countries: 6,
        endYear: 1803,
        era: 1,
        resourceLibraries: ResourceRules.defaults()
    };
    const replies = [];
    global.postMessage = (message) => {
        if (message.type !== 'creationProgress') replies.push(message);
    };
    const request = (id) =>
        global.onmessage({
            data: {
                type: 'creationHuman',
                id,
                cfg,
                bindNature: true,
                heightmap
            }
        });
    let proceed;
    const pool = t.mock.method(MarketWorkers, 'withPool', (_build, _width, generate) => {
        return new Promise((resolve) => {
            proceed = resolve;
        }).then(generate);
    });
    Noise.setCoastVersion(2);
    await request(1);
    assert.deepEqual(replies, []);
    assert.equal(pool.mock.callCount(), 1);
    assert.equal(Noise.coastVersionOf(), 2);
    await global.onmessage({ data: { type: 'creationClearTerrain', id: 2, key: '', close: true } });
    proceed();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(
        replies.map((m) => [m.type, m.id]),
        [
            ['creationClearTerrain', 2],
            ['error', 1]
        ]
    );
    assert.equal(replies[1].requestType, 'creationHuman');
    assert.match(replies[1].message, /地理底稿已切换/);
    assert.equal(Noise.coastVersionOf(), 2);
    await request(3);
    assert.equal(pool.mock.callCount(), 2);
    proceed();
    await new Promise((resolve) => setImmediate(resolve));
    const result = replies.at(-1);
    assert.equal(result.type, 'creationHuman', result.message);
    assert.equal(result.id, 3);
    assert.ok(result.natureRef.key);
    assert.ok(result.data.human.layers.country.length > 0);
    for (const table of [...Creation.LABELS.map((k) => Creation.TABLE[k]), 'cities']) {
        const rows = result.data[table];
        assert.ok(rows.length > 0, table);
        assert.ok(
            rows.every((row) => row.sourceIndex === null && row.creation == null),
            table
        );
    }
    assert.equal(Noise.coastVersionOf(), 2);
});
