'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const run = require('./helpers/geo-run.cjs');
const regionalWorkers = require('./helpers/regional-workers.cjs');

run.loadEngine();

test('固定种子的列国演变保留战事、起义、宗藩和联姻的先后次序', () => {
    // 180006 版完整推演的基准。末年特意取非整十年，覆盖最后一轮的结算。
    const world = run.generate(
        362986652,
        2,
        {
            W: 192,
            H: 96,
            radius: 2100,
            countries: 11,
            cultures: 6,
            era: 2,
            endYear: 3603
        },
        false,
        true
    );
    const pol = world.Hc.Pol;
    const kinds = new Set(pol.events.map((e) => e.kind));
    for (const kind of ['sack', 'revolt', 'protectorate', 'vassalFree', 'vassalAnnex', 'union'])
        assert.ok(kinds.has(kind), kind);
    // 同一终局可有不同过程。核对全程政权、领土流水、战役及每轮人口和经济记录。
    assert.equal(run.digest({ Hc: pol }), 'fb1e25ddc9bc9aa0bec968296091ba477dd7905d08d1fff08e36cdd479fb6109');
});

test('列国演变 • 多核地区生产和交易与原版的逐轮完整账本一致', async (t) => {
    let tables = 0,
        periods = 0,
        rows = 0;
    const lanes = regionalWorkers(t, (data) => {
        if (data.table) tables++;
        if (data.year) periods++;
        if (typeof data === 'number') rows += data;
    });
    global.crossOriginIsolated = true;
    const cfg = {
        W: 512,
        H: 256,
        radius: 2200,
        countries: 18,
        cultures: 5,
        era: 1,
        endYear: 1237,
        resourceLibraries: ResourceRules.defaults(),
        speciesLibraries: HumanRules.SPECIES
    };
    await MarketWorkers.withPool('test', cfg.W, () => {
        assert.ok(lanes.size >= 2);
        const world = run.generate(128096, 2, cfg, false, true);
        const pol = world.Hc.Pol;
        assert.equal(tables, lanes.size);
        assert.ok(periods > 100 * lanes.size);
        assert.ok(rows > 100000);
        assert.equal(pol.events.length, 281);
        assert.equal(pol.human.economy.trade.frames.length, 9);
        // 180006 在不启动任何子线程时生成。比较包括非普查年的状态转移、末年零年步和事件排序。
        assert.equal(run.digest({ Hc: pol }), 'dd2f23250be2741b209171b7fa82daf99ce9b37f8dd36eb9869154ec1dd73a73');
    });
    assert.equal(lanes.size, 0);
});
