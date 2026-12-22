'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { createHash } = require('node:crypto');

const script = new vm.Script(
    transformSync(readFileSync(join(__dirname, '../src/ui/mod-launch.ts'), 'utf8'), {
        loader: 'ts'
    }).code
);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bytes = (text) => new TextEncoder().encode(text);
const original = bytes('let a = 0;\n');
const base = digest(original);

function fixture(reply, stored, failure) {
    const blobs = new Map();
    const files = {};
    const packages = ['alpha', 'beta'].map((name, i) => {
        const target = name + '.js';
        const body = bytes('let a = ' + (i + 1) + ';\n');
        const input = digest(body);
        blobs.set(input, new Blob([body]));
        files[target] = { sha256: base, size: original.length, mime: 'text/javascript', replaceable: true };
        return {
            manifest: { replace: [{ target, baseSha256: base }] },
            files: [{ path: 'override/' + target, digest: input, size: body.length }]
        };
    });
    const tasks = [];
    const stats = { starts: 0, terminations: 0 };
    class Worker {
        constructor() {
            stats.starts++;
            if (failure === 'constructor') throw Error('worker unavailable');
        }
        postMessage(task) {
            tasks.push(task.kind);
            if (failure === 'send') throw Error('send failed');
            if (failure === 'timeout') return;
            if (failure === 'load') return this.onerror();
            if (failure === 'clone') return this.onmessageerror();
            Promise.resolve(reply(task)).then((data) => this.onmessage({ data }));
        }
        terminate() {
            stats.terminations++;
        }
    }
    const context = vm.createContext({
        URL,
        Worker,
        crypto,
        TextEncoder,
        Blob,
        Uint8Array,
        setTimeout: (fn) => setTimeout(fn, failure === 'timeout' ? 1 : 2000),
        clearTimeout,
        parent: { location: new URL('https://game.test/'), __modCheck() {}, __modNavigate() {} },
        Config: { APP_VERSION: '1.7.11' },
        ModOverlay: {
            hash: (value) => digest(JSON.stringify(value)),
            digest,
            async plan([pkg], _catalog, _version, merge) {
                const path = pkg.manifest.replace[0].target;
                const output = await merge(path, base, [{ owner: path, base, output: pkg.files[0].digest }]);
                return {
                    codeKey: output,
                    plan: { targets: [{ path, original: base, output }], packages: [], entries: [] }
                };
            }
        },
        ModLibrary: {
            getUndo: () => stored,
            getBlob: (hash) => blobs.get(hash),
            async abort() {}
        },
        fetch: async (url) =>
            url.pathname.endsWith('mod-catalog.json')
                ? { ok: true, json: async () => ({ build: 'test', files, entries: {} }) }
                : { ok: true, arrayBuffer: async () => original.buffer }
    });
    script.runInContext(context);
    return { launch: context.ModLaunch, packages, blobs, files, tasks, stats };
}
const capture = (task) => ({
    ok: true,
    value: { input: task.input, base: task.base, edits: [[0, 1, 'let a = 0;\n']] }
});

test('Worker 启动、传输、响应和超时故障均结束整批，不逐项重建线程', async () => {
    for (const failure of [
        'constructor',
        'send',
        'load',
        'clone',
        'timeout',
        null,
        {},
        { ok: true, value: { edits: [] } },
        { ok: false, error: 7 }
    ]) {
        const f = fixture(() => failure, undefined, failure);
        const result = await f.launch.collectUndo(f.packages, f.blobs);
        assert.equal(f.stats.starts, 1);
        assert.equal(f.stats.terminations, failure === 'constructor' ? 0 : 1);
        assert.equal(result.records.size, 0);
        assert.match(result.missing.join(' '), /已停止本批/);
    }
});

test('单文件被拒绝不阻断其他文件保存升级资料', async () => {
    let first = true;
    const f = fixture((task) => {
        if (first) {
            first = false;
            return { ok: false, error: '差异超限' };
        }
        return capture(task);
    });
    const result = await f.launch.collectUndo(f.packages, f.blobs);
    assert.equal(result.records.size, 1);
    assert.match(result.missing.join(' '), /alpha\.js.*差异超限/);
    assert.equal(f.stats.starts, 1);
    assert.equal(f.stats.terminations, 1);
});

test('仅本机损坏记录且基线匹配可重建，导入、旧原版或 Worker 异常均不降级', async () => {
    const input = digest(bytes('let a = 1;\n')),
        key = input + '/' + base;
    const record = { input, base, edits: [] };
    for (const mode of ['repair', 'stale', 'import', 'outage']) {
        const f = fixture(
            (task) =>
                task.kind === 'capture' ? capture(task) : mode === 'outage' ? null : { ok: false, error: '摘要不匹配' },
            record
        );
        if (mode === 'stale') f.files['alpha.js'].sha256 = 'changed';
        const records = mode === 'import' ? new Map([[key, record]]) : undefined;
        const result = await f.launch.collectUndo(f.packages, f.blobs, records, new Set([key]));
        if (mode === 'repair') {
            assert.deepEqual(f.tasks, ['restore', 'capture']);
            assert.equal(result.records.get(key).edits.length, 1);
        } else {
            assert.deepEqual(f.tasks, ['restore']);
            assert.equal(result.records.size, 0);
            assert.ok(result.missing.length);
        }
        if (mode === 'import') await assert.rejects(f.launch.verifyUndo(f.packages, f.blobs, records), /摘要不匹配/);
    }
});

test('有效的本机记录在保存时仅核验，导出时仍包含完整资料', async () => {
    const input = digest(bytes('let a = 1;\n'));
    const record = { input, base, edits: [] };
    const f = fixture(() => ({ ok: true, value: original }), record);
    const items = f.packages.slice(0, 1);
    const key = input + '/' + base;
    const save = await f.launch.collectUndo(items, f.blobs, undefined, new Set([key]));
    assert.equal(save.records.size, 0);
    assert.equal(save.missing.length, 0);
    assert.equal((await f.launch.collectUndo(items, f.blobs)).records.get(key), record);
    assert.deepEqual(f.tasks, ['restore', 'restore']);
});

test('两个路径共享摘要对，只有一份可用原文时，两种顺序都只捕获一次', async () => {
    for (const reverse of [false, true]) {
        for (const stale of [{ sha256: 'changed' }, { replaceable: false }, { size: 524289 }]) {
            const f = fixture(capture);
            const [a, b] = f.packages;
            b.files[0].digest = a.files[0].digest;
            Object.assign(f.files['alpha.js'], stale);
            const result = await f.launch.collectUndo(reverse ? [b, a] : [a, b], f.blobs);
            assert.equal(result.records.size, 1);
            assert.equal(result.missing.length, 0);
            assert.deepEqual(f.tasks, ['capture']);
        }
    }
});

test('非标准本机记录经还原验证后，保存和导出只保留可导回的字段', async () => {
    const input = digest(bytes('let a = 1;\n'));
    const key = input + '/' + base;
    const record = { input, base, edits: [[0, 1, 'let a = 0;\n']] };
    const f = fixture(() => ({ ok: true, value: original }), { ...record, extra: 1 });
    f.files['alpha.js'].sha256 = 'changed';
    for (const include of [new Set([key]), undefined]) {
        const result = await f.launch.collectUndo(f.packages.slice(0, 1), f.blobs, undefined, include);
        assert.deepEqual(structuredClone(result.records.get(key)), record);
    }
    assert.deepEqual(f.tasks, ['restore', 'restore']);
});

test('组合结果变化与包列表不一致均阻止启动，并给出不同提示', async () => {
    const f = fixture((task) => ({ ok: true, value: task.sources[0].modified }));
    const items = f.packages.slice(0, 1);
    await assert.rejects(f.launch.start(items, 1, { codeKey: 'old', packages: [] }), /模组包和顺序相同.*游戏构建/);
    await assert.rejects(f.launch.start(items, 1, { codeKey: 'old', packages: [{}] }), /本地内容不一致/);
});

test('慢预览后返回不覆盖最近一次结果，缓存命中仍检查输入字节', async () => {
    let proceed, started;
    const gate = new Promise((ok) => {
        proceed = ok;
    });
    const waiting = new Promise((ok) => {
        started = ok;
    });
    const f = fixture(async (task) => {
        const source = task.sources[0];
        if (source.owner === 'alpha.js') {
            started();
            await gate;
        }
        return { ok: true, value: source.modified };
    });
    const [a, b] = f.packages;
    const earlier = f.launch.preview([a], f.blobs);
    await waiting;
    await f.launch.preview([b], f.blobs);
    proceed();
    await earlier;
    await f.launch.preview([b], f.blobs);
    assert.deepEqual(f.tasks, ['merge', 'merge']);
    assert.equal(f.stats.terminations, 2);
    f.blobs.set(b.files[0].digest, new Blob(['changed']));
    await assert.rejects(f.launch.preview([b], f.blobs), /暂存摘要不匹配/);
});
