'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { inject } = require('../android/prepare-mod-assets.cjs');

function environment() {
    // Exercise the actual bridge in isolation. Native callbacks and timers are controlled by this test.
    const source = fs.readFileSync(path.join(__dirname, '../src/ui/mod-launch.ts'), 'utf8');
    const start = source.indexOf('function transfer(');
    const end = source.indexOf('let busy = false;', start);
    assert.ok(start >= 0 && end > start);
    const { code } = transformSync(source.slice(start, end), { loader: 'ts' });
    const host = { location: {} };
    const timers = new Map();
    const window = {
        setTimeout(fn, delay) {
            timers.set(delay, fn);
            return delay;
        }
    };
    const blob = new Blob([new Uint8Array(65539)]);
    const receipt = { files: [{ digest: 'test', size: blob.size }] };
    let reads = 0;
    const L = {
        async getBlob() {
            reads++;
            return blob;
        }
    };
    const ctx = { host, window, L, btoa, crypto, clearTimeout: (id) => timers.delete(id) };
    vm.runInNewContext(code, ctx);
    const run = (publish = async () => {}) => ctx.transfer(receipt, '', publish);
    return { host, timers, run, reads: () => reads };
}

test('unclaimed transfer releases busy and stale callback cannot affect replacement', async () => {
    const { run, timers, host } = environment();
    const pending = run();
    const old = host.__planetModTransfer;
    timers.get(15000)();
    await assert.rejects(pending, /未接收/);
    assert.equal(host.__planetModTransfer, undefined);
    const next = run();
    const bridge = host.__planetModTransfer;
    assert.notEqual(old.job, bridge.job);
    assert.equal(old.accept(), null);
    assert.equal(old.complete(), false);
    old.cancel('stale');
    assert.equal(bridge.accept(), bridge.job);
    bridge.cancel('取消测试');
    await assert.rejects(next, /取消测试/);
    assert.equal(timers.size, 0);
});

test('one verified Blob per file, offset retry reuses chunk and EOF releases on ack', async () => {
    const { run, host, reads } = environment();
    const result = run();
    const bridge = host.__planetModTransfer;
    assert.equal(bridge.accept(), bridge.job);
    assert.equal(bridge.accept(), null);
    const first = bridge.next(0, 0);
    assert.equal(first.state, 'pending');
    await new Promise(setImmediate);
    assert.equal(bridge.next(0, 0), first);
    assert.equal(first.length, 65536);
    assert.equal(bridge.next(0, 1).state, 'error');
    const second = bridge.next(0, first.length);
    await new Promise(setImmediate);
    assert.equal(second.length, 3);
    assert.equal(bridge.next(0, first.length + second.length).state, 'eof');
    assert.equal(reads(), 1);
    assert.equal(bridge.complete(), true);
    await new Promise(setImmediate);
    assert.equal(bridge.committed(), true);
    assert.equal(host.__planetModTransfer, bridge);
    assert.equal(bridge.ack(), true);
    await result;
    assert.equal(host.__planetModTransfer, undefined);
});

test('submission is irreversible, single-use and remains exclusive until native ACK', async () => {
    const { run, host } = environment();
    let release;
    const result = run(
        () =>
            new Promise((resolve) => {
                release = resolve;
            })
    );
    const bridge = host.__planetModTransfer;
    bridge.accept();
    assert.equal(bridge.complete(), true);
    assert.equal(bridge.cancel('too late'), false);
    assert.equal(bridge.complete(), false);
    assert.equal(bridge.ack(), false);
    await assert.rejects(run(), /正在进行/);
    release();
    await new Promise(setImmediate);
    await assert.rejects(run(), /正在进行/);
    assert.equal(bridge.ack(), true);
    await result;
});

test('template injection requires a real head and allows namespaced scripts and comments', () => {
    const prefix = '<!doctype html><html lang="zh-CN"><head>';
    const slot = '<script src="/native-download.js"></script>';
    assert.equal(inject(prefix), prefix + slot);
    assert.throws(() => inject('<!--' + prefix + '-->'));
    assert.throws(() => inject(prefix + slot));
    assert.throws(() => inject(prefix + "<script src='/native-download.js?v=1'></script>"));
    const body = '<!--' + slot + '--><script src="mods/demo/native-download.js"></script>native-download.js';
    assert.equal(inject(prefix + body), prefix + slot + body);
});

test('Android accepts optional language and ignores raw text without masking a second bridge', () => {
    const slot = '<script src="/native-download.js"></script>';
    const body = "<script data-doc='example src=/native-download.js '>if(a<b){} // don't <head>" + 'x'.repeat(70000) + "</SCRIPT><style>/* <head> */</style>人口 < 100 don't <'";
    for (const prefix of ['<!doctype html><html><head>', '\uFEFF<!doctype html><html lang="zh-Hans"><head>']) {
        assert.equal(inject(prefix + body), prefix + slot + body);
        assert.throws(() => inject(prefix + body + '<head>'));
        assert.throws(() => inject(prefix + body + slot));
        assert.throws(() => inject(prefix + "<'<script data-x='>' src='/native-download.js'></script>"));
    }
    assert.throws(() => inject('<!doctype html><html lang=""><head>'));
    assert.throws(() => inject(' '.repeat(4000) + '<!doctype html><html><head>'));
});

test('短注释和异常结束符不能隐藏重复下载桥或 head', () => {
    const head = '<!doctype html><html><head>';
    for (const end of ['<!-->', '<!--->', '<!-- note --!>', '<!---->']) {
        for (const tag of ['<head>', '<script src="/native-download.js"></script>'])
            assert.throws(() => inject(head + end + tag), /下载槽/);
    }
    assert.doesNotThrow(() => inject(head + '<!-- <head> --!><title>test</title>'));
});

test('Android 在复制网页前检查兼容 Worker', () => {
    const gradle = fs.readFileSync(path.join(__dirname, '../android/build.gradle'), 'utf8');
    const required = gradle.slice(gradle.indexOf('def required ='), gradle.indexOf('def missing = required'));
    assert.ok(required.includes("'engine/core/mod-compat-worker.js'"));
});

test('Android 构建只允许 build 子目录，Windows 盘符大小写不影响检查', () => {
    const { prepare } = require('../android/prepare-mod-assets.cjs');
    const root = path.resolve(__dirname, '../android/build');
    for (const outside of [root, path.dirname(root), root + '-other', path.join(root,'../site')])
        assert.throws(() => prepare(outside), /构建副本/);
    if (process.platform === 'win32' && /^[A-Za-z]:/.test(root)) {
        const drive = root[0] === root[0].toLowerCase() ? root[0].toUpperCase() : root[0].toLowerCase();
        const missing = path.join(drive + root.slice(1), 'missing-' + process.pid + '-' + Date.now());
        assert.throws(() => prepare(missing), { code: 'ENOENT' });
    }
});
