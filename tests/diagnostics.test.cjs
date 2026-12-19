'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zipSync, strToU8 } = require('fflate');
const fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const { parse, describe, symbols } = require('../scripts/read-diagnostics.cjs');
const { codes } = require('../src/diagnostics-schema.json');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const base = {};
vm.runInNewContext(read('site/app/diagnostics-build.js'), base);
const build = { ...base.PlanetBuild, channel: 'web', payloadSha256: null };
const sessionId = 'a123456789012345';
const at = '2026-12-19T00:00:00.000Z';
function event(code, seq = 1) {
    const [module, outcome] = codes[code];
    const error = outcome === 'failed';
    return {
        code,
        sessionId,
        at,
        seq,
        contextId: 'engine-' + sessionId,
        elapsedMs: seq,
        operationId: 1,
        schemaVersion: 1,
        lastAt: at,
        count: 1,
        module,
        outcome,
        level: error ? 'error' : 'info',
        ...(error ? { errorType: 'TypeError', frames: [], errorId: 1 } : {})
    };
}
function archive(change = {}, manifest = {}) {
    const files = {
        '报告摘要.txt': 'ignored',
        'runtime.jsonl': JSON.stringify(event('WORLD_WRITE_CLOSED')),
        'manifest.json': JSON.stringify({
            format: 'planet-diagnostics',
            schemaVersion: 1,
            sessionId,
            reportId: '12345678-ab',
            focus: 1,
            dropped: 0,
            omitted: 0,
            at,
            build,
            ...manifest
        }),
        'errors.jsonl': JSON.stringify(event('WORLD_LINK_PUT_FAILED', 2)),
        'incidents.json': JSON.stringify([{ kind: 'error', at, operationId: 1 }]),
        ...change
    };
    return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
}
test('离线解析按操作重建写入和关联回执，不执行或打印外部文本', () => {
    const text = describe(archive({ '报告摘要.txt': '\x1b[31mTEST_TOKEN' }));
    assert.match(text, /未匹配构建/);
    assert.match(text, /首次失败 .*WORLD_LINK_PUT_FAILED/);
    assert.match(text, /WORLD_WRITE_CLOSED.*\n.*WORLD_LINK_PUT_FAILED/);
    assert.doesNotMatch(text, /TEST_TOKEN/);
});
test('拒绝截断、伪造长度、重复文件、路径、加密、CRC 错误与超大解压', () => {
    const good = archive(),
        duplicate = Buffer.from(good);
    for (let i = 0; (i = duplicate.indexOf('manifest.json', i)) >= 0; i += 13) duplicate.write('errors.jsonlX', i);
    const changed = Buffer.from(good);
    changed[changed.readUInt16LE(26) + 30] ^= 1;
    const encrypted = Buffer.from(good);
    encrypted[6] |= 1;
    const dup = Buffer.from(good);
    for (let i = 0; (i = dup.indexOf('incidents.json', i)) >= 0; i += 14) dup.write('runtime.jsonlX', i);
    // Equal-width names with a real duplicate local and central filename.
    const extra = Buffer.from(good);
    for (let i = 0; (i = extra.indexOf('manifest.json', i)) >= 0; i += 13) extra.write('runtime.jsonl', i);
    const small = archive({ 'runtime.jsonl': 'x'.repeat(2000000) });
    small.writeUInt32LE(1, small.indexOf('runtime.jsonl') - 8);
    small.writeUInt32LE(1, small.lastIndexOf('runtime.jsonl') - 22);
    for (const file of [
        good.subarray(0, -1),
        duplicate,
        dup,
        extra,
        changed,
        encrypted,
        small,
        archive({ '../foo': 'x' }),
        archive({ 'errors.jsonl': 'x'.repeat(1500000) })
    ])
        assert.throws(() => parse(file));
});
test('拒绝错误模式、未知码、超行数和外部栈帧', () => {
    for (const input of [
        archive({}, { format: 'planet-world' }),
        archive({}, { schemaVersion: 99 }),
        archive({
            'runtime.jsonl': Array(301)
                .fill(JSON.stringify(event('APP_BOOT')))
                .join('\n')
        }),
        archive({ 'errors.jsonl': JSON.stringify({ ...event('JS_UNCAUGHT'), code: 'constructor' }) }),
        archive({
            'errors.jsonl': JSON.stringify({
                ...event('JS_UNCAUGHT'),
                frames: [{ script: 'https://example.invalid/', line: 1, column: 1 }]
            })
        }),
        archive({ 'incidents.json': '[{"kind":"confirmed"}]' })
    ])
        assert.throws(() => parse(input));
});
const dir = path.join(root, '.local/symbols', build.buildId);
test('已拼接 main.js 首尾段与压缩 globe 实际生成位置映射回已知源码', () => {
    const lookup = symbols(dir, build);
    assert.ok(lookup);
    for (const [script, needle, source, original] of [
        [
            'engine/app/main.js',
            'new Worker("core/worker.js',
            'src/ui/parts/main/01-body.ts',
            "new Worker('core/worker.js"
        ],
        ['engine/app/main.js', 'function writeHandle', 'src/ui/parts/main/03-body.ts', 'function writeHandle'],
        ['engine/globe/globe-bundle.js', '"globe-world-name"', 'src/globe/entry.js', "'globe-world-name'"]
    ]) {
        const text = read('site/' + script);
        assert.ok(text.includes(needle), needle);
        const prefix = text.slice(0, text.indexOf(needle)).split('\n');
        const frame = { script, line: prefix.length, column: prefix.at(-1).length + 1 };
        const src = read(source);
        assert.ok(src.includes(original));
        assert.ok(
            lookup(frame)?.startsWith(source + ':' + src.slice(0, src.indexOf(original)).split('\n').length + ':'),
            lookup(frame)
        );
    }
});
test('同版本不同构建、提交、载荷或损坏索引一律拒配', () => {
    const index = require(path.join(dir, 'index.json'));
    assert.ok(symbols(dir, { ...build, channel: 'desktop-zip', payloadSha256: index.payloadSha256 }));
    for (const mismatch of [
        { buildId: 'a'.repeat(64) },
        { commit: 'b'.repeat(40) },
        { payloadSha256: 'c'.repeat(64) },
        { stamp: '1711r0' },
        { channel: 'desktop-single' }
    ])
        assert.equal(symbols(dir, { ...build, ...mismatch }), undefined);
});
test('诊断构建与玩家载荷分离，禁止发布源码映射', () => {
    const files = require('../scripts/payload-info.cjs').listPayloadFiles(path.join(root, 'site'));
    assert.ok(files.includes('app/diagnostics.js'));
    assert.ok(!files.some((f) => f.endsWith('.map')));
    for (const name of ['engine/app/main.js', 'engine/globe/globe-bundle.js'])
        assert.doesNotMatch(read('site/' + name), /\/\/# sourceMappingURL=/);
});
