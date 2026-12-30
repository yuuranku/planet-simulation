'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const run = require('./helpers/geo-balance.cjs');

test('24 对固定世界的百年轨迹、收束前规模、政体寿命、终局与人口健康度', async (t) => {
    const result = await run(24);
    t.diagnostic(JSON.stringify(result));
    const { prior, current } = result;
    assert.equal(result.count, 24);
    assert.ok(Math.abs(result.populationChange) <= 0.08, '总人口配对中位偏差超过 8%');
    assert.equal(current.series.length, 22);
    // 早期百年均值不足一国，以绝对偏差衡量。进入列国时代后约束相对偏差。
    current.series.forEach((n, i) => {
        assert.ok(Math.abs(n - prior.series[i]) <= Math.max(2, 0.25 * prior.series[i]), (i + 1) * 100 + ' 年国家数');
    });
    for (const key of ['before', 'life']) assert.ok(Math.abs(current[key] / prior[key] - 1) < 0.25, key);
    // 地理基座起源约束（草原限定起源）叠加 gv=2 灾害/逐水草避荒使游牧/农耕相对无灾害 gv=1 产生约 5%~6% 预期结构差，仍以 7% 门禁严控生态平衡。
    for (const key of ['agrarian', 'pastoral', 'maritime']) assert.ok(Math.abs(current[key] - prior[key]) < 0.07, key);
    assert.ok(current.before > current.quota && current.quota >= 16 && current.quota <= 17);
    assert.ok(current.onTarget >= 0.5 && current.onTarget >= prior.onTarget - 0.2);
    assert.ok(current.raids > 0 && current.migration > 0 && current.disasters > 0);
});

test('同一批 12 个世界的第 1000 至 1599 年，冷谷比暖峰出现更多逐水草避荒与袭掠', async (t) => {
    const { prior: warm, current: cold } = await run(12, true);
    t.diagnostic(JSON.stringify({ warm: [warm.migration, warm.raids], cold: [cold.migration, cold.raids] }));
    assert.ok(cold.migration > 2 * warm.migration + 1);
    assert.ok(cold.raids > 2 * warm.raids + 0.5);
});
