'use strict';
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const test = require('node:test');
const run = promisify(execFile);
const probe = path.join(__dirname, 'helpers/geo-memory.cjs');

// 对照 G1 验收时以同种子、同尺寸、同空闲 GC 口径测得的 main@efce2b8 常驻字节。
const previous = { 1088: 192493895, 1632: 374062876, 2176: 625721034, 2720: 941639685 };
const concurrency = Math.min(os.availableParallelism(), Math.max(1, Math.floor(os.freemem() / 2 ** 32)));
test('四档真实 Worker 生成、发布与压缩快照基准', { concurrency }, async (t) => {
    await Promise.all(
        Object.entries(previous)
            .reverse()
            .map(([width, baseline]) =>
                t.test(width + '×' + Number(width) / 2, async (t) => {
                    const { stdout } = await run(process.execPath, ['--expose-gc', probe, width]);
                    const m = JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
                    t.diagnostic(JSON.stringify({ ...m, deltaBytes: m.residentBytes - baseline }));
                    assert.equal(m.res, Number(width));
                    if (m.res === 2720) assert.ok(m.residentBytes - baseline <= 21_200_000, '最大档常驻数组净增超限');
                    assert.ok(m.generateMs > m.geoMs && m.geoMs > 0 && m.writeMs > 0 && m.readMs > 0);
                    assert.equal(m.floatCount, 1);
                    assert.equal(m.floatBytes, 4 * m.res * (m.res / 2));
                    assert.ok(m.residentBytes > m.geoBytes && m.geoBytes >= 4 * m.res * (m.res / 2));
                    assert.ok(m.geoMessageBytes > 0 && m.geoMessageBytes < 512 * 1024, '地理摘要不应传递大图层');
                    assert.ok(m.readyBytes > m.readyBuffers && m.readyBuffers > m.geoMessageBuffers);
                })
            )
    );
});
