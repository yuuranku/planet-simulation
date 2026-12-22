'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { zipSync, strToU8 } = require('fflate');
const { transformSync } = require('esbuild');

const source = readFileSync(require.resolve('../src/mod-archive.ts'), 'utf8');
new Function(transformSync(source, { loader: 'ts', target: 'es2022' }).code)();
const { inspect, readEntry, parseJSON, checkPath } = globalThis.ModArchive;

function zip(files, level = 6) {
    return Buffer.from(
        zipSync(
            Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])),
            { level }
        )
    );
}
const root = { 'mod.json': '{"schema":3}' };
const blob = (data) => new Blob([data]);
const pack = (files) => blob(zip({ ...root, ...files }));

test('清单 JSON 检查转义等价键、Unicode 和数值，字符串内标记无副作用', async () => {
    const ok = [
        { a: '"a": { 1e999', b: '🌍' },
        { a: 1, b: 2 }
    ];
    assert.deepEqual(parseJSON('\uFEFF' + JSON.stringify(ok)), ok);
    assert.throws(() => parseJSON('{"a":{"b":2,"\\u0062" :1}}'), /重复键 b/);
    assert.throws(() => parseJSON('{"a":1e999}'), /有限/);
    assert.throws(() => parseJSON('"\\ud800"'), /Unicode/);
    await assert.rejects(inspect(pack({ 'mod.json': '{"schema":1,"schema":3}' })), /mod.json.*重复/);
    await assert.rejects(inspect(pack({ 'mod.json': Uint8Array.of(255) })), /UTF-8/);
});
test('保留 schema 1 原始 JSON 与旧 ZIP 的容量、目录限制，未知版本不降级', async () => {
    const json = '{"schema":1}';
    const raw = await inspect(blob(json));
    assert.equal(raw.kind, 'schema1');
    assert.deepEqual(await readEntry(raw, 'mod.json'), strToU8(json));
    assert.equal((await inspect(pack({ 'mod.json': json, 'rules.json': '{}' }))).kind, 'schema1');
    await assert.rejects(inspect(pack({ 'mod.json': json, 'add/x.js': 'x' })), /schema 1/);
    await assert.rejects(inspect(pack({ 'mod.json': json, 'x.json': ' '.repeat(65537) })), /容量/);
    await assert.rejects(inspect(pack({ 'mod.json': '{"schema":2}' })), /schema/);
    await assert.rejects(inspect(blob(root['mod.json'])), /schema/);
    assert.equal((await inspect(pack({'mod.json':json,'profile.json':'{"accent":"#ff8800"}'}))).kind,'schema1');
    await assert.rejects(inspect(pack({ 'profile.json': '{}' })), /根目录/);
    await assert.rejects(inspect(pack({ 'x.js': 'x' })), /add/);
});
test('存储和 deflate 模式读取 UTF-8 路径，过滤目录，索引不能伪造，不执行脚本', async () => {
    const code = 'throw Error("forbidden")';
    for (const level of [0, 6]) {
        const files = { ...root, 'add/': '', 'add/🌍.js': code, 'override/x.bin': Uint8Array.of(255, 3) };
        const index = await inspect(blob(zip(files, level)));
        assert.equal(index.kind, 'schema3');
        assert.deepEqual(
            index.entries.map((e) => e.path),
            ['mod.json', 'add/🌍.js', 'override/x.bin']
        );
        assert.equal(
            index.expandedSize,
            index.entries.reduce((n, e) => n + e.size, 0)
        );
        assert.deepEqual(await readEntry(index, 'add/🌍.js'), strToU8(code));
        assert.deepEqual(await readEntry(index, 'override/x.bin'), files['override/x.bin']);
        await assert.rejects(readEntry({ ...index }, 'mod.json'), /索引/);
        await assert.rejects(readEntry(index, 'add/'), /不存在/);
    }
});
test('拒绝路径歧义、目录冲突和链接', async () => {
    for (const path of [
        '',
        '../x',
        'a/./b',
        '/a',
        'a//b',
        'a/',
        'a\\b',
        'x:y',
        'x?y',
        'a%2Fb',
        'x#y',
        'x\0',
        '\u0085',
        'e\u0301',
        '\udaff'
    ])
        assert.throws(() => checkPath(path), /路径/);
    for (const path of ['add/a/X', 'add/A/y', 'add/a', 'add/a/x/'])
        await assert.rejects(inspect(pack({ 'add/a/x': '', [path]: '' })), /冲突/);
    const linked = zip(root);
    linked.writeUInt32LE(0xa1ff0000, linked.readUInt32LE(linked.length - 6) + 38);
    await assert.rejects(inspect(blob(linked)), /链接/);
});
test('只在读取正文时核对 CRC 和实际解压长度，先拦截超限目录、篡改本地头', async () => {
    for (const [field, value, error] of [
        [16, 0, /CRC/],
        [24, 2, /超限/],
        [24, 100001, /长度/],
        [24, 67108865, /容量/]
    ]) {
        const data = zip({ 'add/data': 'a'.repeat(100000), ...root });
        const dir = data.readUInt32LE(data.length - 6);
        data.writeUInt32LE(value, dir + field);
        data.writeUInt32LE(value, field - 2);
        if (value > 67108864) await assert.rejects(inspect(blob(data)), error);
        else {
            const index = await inspect(blob(data));
            await assert.rejects(readEntry(index, 'add/data'), error);
        }
    }
    const invalid = zip(root);
    invalid[30] ^= 1;
    await assert.rejects(inspect(blob(invalid)), /文件头/);
    await assert.rejects(inspect(pack({ 'mod.json': ' '.repeat(1048577) })), /1 MiB/);
});
test('组合只允许一层按摘要命名的 schema 3 ZIP', async () => {
    const path = 'packages/' + 'a'.repeat(64) + '.zip';
    const profile = { 'profile.json': '{"profile":2}' };
    const inner = zip(root),
        outer = zip({ ...profile, [path]: inner });
    const index = await inspect(blob(outer));
    assert.equal(index.kind, 'profile');
    assert.deepEqual(Buffer.from(await readEntry(index, path)), inner);
    await assert.rejects(inspect(blob(zip({ ...profile, 'packages/x.zip': inner }))), /digest/);
    const nested = await inspect(blob(zip({ ...profile, [path]: outer })));
    await assert.rejects(readEntry(nested, path), /一层/);
});
test('恢复资料只能放入新版组合清单，数量受限且 ZIP 不接受额外附件', async () => {
    const profile = (version, undo, extras = {}) =>
        inspect(blob(zip({ 'profile.json': JSON.stringify({ profile: version, undo }), ...extras })));
    const r = { input: 'a'.repeat(64), base: 'b'.repeat(64), edits: [[1, 0, 'text']] };
    assert.equal((await profile(3, [r])).kind, 'profile');
    await assert.rejects(profile(2, [r]), /不支持恢复资料/);
    await assert.rejects(profile(4, [r]), /不支持的组合版本/);
    for (const records of [undefined, [], Array(257).fill(r)]) await assert.rejects(profile(3, records), /恢复资料数量/);
    await assert.rejects(profile(3, [r], { 'undo.json': '[]' }), /digest/);
});
