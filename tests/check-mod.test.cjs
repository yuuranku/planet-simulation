'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { unzipSync } = require('fflate');

const cli = path.join(__dirname, '../docs/check-mod.cjs');
const script = 'throw new Error("不应执行作者脚本")';

function setup(t) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-cli-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const local = (...parts) => path.join(cwd, ...parts);

    function run(expected, ...args) {
        const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
        assert.equal(status, expected, [args.join(' '), stdout, stderr].join('\n'));
        return expected ? stderr : stdout;
    }

    function source(id, extra = {}) {
        const manifest = {
            schema: 3,
            apiVersion: '3.0.0',
            id,
            name: id,
            version: '1.0.0',
            gameVersions: ['1.8.0.1'],
            add: ['js/main.js'],
            entries: [{ context: 'world', path: 'js/main.js' }],
            ...extra
        };
        fs.mkdirSync(local(id, 'add/js'), { recursive: true });
        fs.writeFileSync(local(id, 'mod.json'), JSON.stringify(manifest));
        fs.writeFileSync(local(id, 'add/js/main.js'), script);
    }

    return { local, run, source };
}

test('legacy invocation keeps Schema 1 checks and the input size limit', (t) => {
    const { run, local } = setup(t);
    assert.match(run(0, path.join(__dirname, '../docs/examples/theme/mod.json')), /通过 .*example\.jade/);
    fs.writeFileSync(local('big.json'), Buffer.alloc(524289));
    assert.match(run(1, 'big.json'), /big\.json.*512 KiB/);
    assert.match(run(1, 'pack'), /用法/);
});

test('pack is repeatable, preserves script bytes and never overwrites an existing file', (t) => {
    const { run, local, source } = setup(t);
    source('example.base');
    run(0, 'pack', 'example.base', 'one.zip');
    run(0, 'pack', 'example.base', 'two.zip');
    const zip = fs.readFileSync(local('one.zip'));
    assert.deepEqual(fs.readFileSync(local('two.zip')), zip);
    const entries = unzipSync(zip);
    assert.deepEqual(Object.keys(entries), ['add/js/main.js', 'mod.json']);
    assert.equal(Buffer.from(entries['add/js/main.js']).toString(), script);
    fs.writeFileSync(local('two.zip'), 'original');
    run(1, 'pack', 'example.base', 'two.zip');
    assert.equal(fs.readFileSync(local('two.zip'), 'utf8'), 'original');
});

test('pack validates the actual ZIP and rejects undeclared files and links before writing', (t) => {
    const { run, local, source } = setup(t);
    source('example.invalid');
    const extra = local('example.invalid/add/extra.js');
    fs.writeFileSync(extra, script);
    assert.match(run(1, 'pack', 'example.invalid', 'bad.zip'), /extra\.js/);
    assert.ok(!fs.existsSync(local('bad.zip')));
    fs.unlinkSync(extra);
    fs.symlinkSync(local('example.invalid/add/js'), local('example.invalid/add/link'), 'junction');
    assert.match(run(1, 'pack', 'example.invalid', 'bad.zip'), /链接.*link/);
    assert.ok(!fs.existsSync(local('bad.zip')));
});

test('pack allows external dependencies, validation resolves them and conflicts checks the whole set', (t) => {
    const { run, source } = setup(t);
    source('example.child', { requires: { 'example.base': '*' }, conflicts: ['example.other'] });
    source('example.base');
    source('example.other');
    for (const name of ['child', 'base', 'other']) run(0, 'pack', 'example.' + name, name + '.zip');

    const missing = run(1, 'conflicts', 'absent-one.zip', 'absent-two.zip');
    assert.match(missing, /absent-one/);
    assert.match(missing, /absent-two/);
    assert.match(run(1, 'validate', 'child.zip'), /example\.base/);
    const valid = run(0, 'validate', 'child.zip', 'base.zip');
    assert.match(valid, /example\.base → example\.child/);
    assert.match(valid, /codeKey [0-9a-f]{64}/);
    const report = run(0, 'conflicts', 'base.zip', 'child.zip');
    assert.ok(report.endsWith(valid));
    assert.match(report, /example\.child 依赖 .*example\.base/);
    const error = run(1, 'conflicts', 'other.zip', 'base.zip', 'child.zip');
    assert.match(error, /example\.child/);
    assert.match(error, /example\.other/);
});

test('conflicts reports the replacement owner and rejects competing writes against the real catalog', (t) => {
    const { run, local, source } = setup(t);
    const target = 'engine/core/society.js';
    const baseSha256 = require('../site/mod-catalog.json').files[target].sha256;
    for (const id of ['first', 'second']) {
        source(id, { replace: [{ target, baseSha256 }] });
        const file = local(id, 'override', target);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '// ' + id);
        run(0, 'pack', id, id + '.zip');
    }
    assert.ok(run(0, 'conflicts', 'first.zip').includes('first 覆盖 ' + target));
    const error = run(1, 'conflicts', 'first.zip', 'second.zip');
    assert.ok(error.includes(target));
    assert.match(error, /first.*second/);
});

test('conflicts reports the actual merged digest and refuses a stale ZIP without recovery data', (t) => {
    const { run, local, source } = setup(t);
    const target = 'engine/core/history/date.js';
    const baseSha256 = require('../site/mod-catalog.json').files[target].sha256;
    const original = fs.readFileSync(path.join(__dirname, '../site', target), 'utf8');
    const first = original.replace('第 ', '公历 ');
    const second = original.replace('同月', '当月');
    assert.notEqual(first, original);
    assert.notEqual(second, original);
    for (const [id, bytes, base] of [
        ['first', first, baseSha256],
        ['second', second, baseSha256],
        ['stale', first, '1'.repeat(64)]
    ]) {
        source(id, { replace: [{ target, baseSha256: base }] });
        const file = local(id, 'override', target);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, bytes);
        run(0, 'pack', id, id + '.zip');
    }
    const expected = require('node:crypto').createHash('sha256').update(first.replace('同月', '当月')).digest('hex');
    const report = run(0, 'conflicts', 'first.zip', 'second.zip');
    assert.ok(report.includes('first + second 覆盖 ' + target + ' ' + expected), report);
    assert.match(run(1, 'validate', 'stale.zip'), /stale.*恢复资料.*111111/);
});

test('无显式入口的世界 Worker 也需要有效 UTF-8', (t) => {
    const { run, local, source } = setup(t);
    const target = 'engine/core/worker.js';
    const baseSha256 = require('../site/mod-catalog.json').files[target].sha256;
    source('direct', { entries: [], replace: [{ target, baseSha256 }] });
    const file = local('direct', 'override', target);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from([255]));
    run(0, 'pack', 'direct', 'direct.zip');
    for (const command of ['validate', 'conflicts']) assert.match(run(1, command, 'direct.zip'), /worker.js.*UTF-8/);
});
