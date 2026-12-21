'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { IDBFactory, IDBObjectStore } = require('fake-indexeddb');
const { transformSync } = require('esbuild');
const vm = require('node:vm');
const scripts = ['world-store', 'mod-library'].map(
    (name) =>
        new vm.Script(
            transformSync(readFileSync(require.resolve('../src/ui/' + name + '.ts'), 'utf8'), {
                loader: 'ts',
                target: 'es2022'
            }).code
        )
);
const name = 'planet-native-mods-1';
function page(indexedDB = new IDBFactory(), env = {}) {
    const scope = vm.createContext({ indexedDB, Blob, crypto, structuredClone, DOMException, ...env });
    scope.window = scope;
    for (const script of scripts) script.runInContext(scope);
    return { lib: scope.ModLibrary, open: (v = 0) => scope.WorldStore.openDb(name, v, 'library'), indexedDB };
}
const sha = (text) => createHash('sha256').update(text).digest('hex');
function pkg(version = '1.0.0', text = 'hello') {
    const meta = { id: 'test', version };
    return {
        manifest: { ...meta, schema: 3 },
        ref: { ...meta, content: sha(version + text) },
        files: [{ path: 'add/a.js', digest: sha(text), size: text.length }]
    };
}
const stage = (lib, job = 'a', text = 'hello') => lib.stage(job, sha(text), new Blob([text]));
const data = (state, ...packages) => ({
    ...state,
    codePackages: packages,
    profiles: [{ name: 'A', order: packages.length ? ['test@' + packages[0].ref.version] : [] }]
});
const request = (q) =>
    new Promise((resolve, reject) => {
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
    });
async function put(db, key, value) {
    const tx = db.transaction('library', 'readwrite');
    tx.objectStore('library').put(value, key);
    await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
    });
}
test('旧库读取和声明式保存仍为 v1，升级串行等待旧连接，其他窗口按真实版本打开', async () => {
    const { lib, open, indexedDB } = page();
    const old = await lib.load();
    old.packages.push({ id: 'plain', version: '1.0.0' });
    old.profiles[0].order.push('plain@1.0.0');
    await lib.commit(old, 0);
    const first = await open();
    assert.equal(first.version, 1);
    const [a, b] = await Promise.all([open(2), open()]);
    assert.equal(a, b);
    assert.equal(a.version, 2);
    assert.throws(() => first.transaction('library'), { name: 'InvalidStateError' });
    assert.equal((await page(indexedDB).lib.load()).revision, 1);
    assert.equal((await lib.load()).profiles[0].order[0], 'plain@1.0.0');
    await assert.rejects(open(1), { name: 'VersionError' });
    await assert.rejects(request(indexedDB.open(name, 1)), { name: 'VersionError' });
});
test('升级被旧窗口阻塞后提示关闭，迟到连接不会污染重试', async () => {
    const { lib, open, indexedDB } = page();
    await lib.load();
    const blocker = await request(indexedDB.open(name, 1));
    try {
        await assert.rejects(stage(lib), /关闭其他/);
    } finally {
        blocker.close();
    }
    await stage(lib);
    assert.equal((await open()).version, 2);
    assert.equal((await lib.load()).revision, 0);
});
test('多版本独立锁定、重装复用、回滚、跨版本冲突保护', async () => {
    const { lib } = page();
    const a = pkg(),
        b = pkg('1.1.0');
    await stage(lib);
    const draft = data(await lib.load(), a, a, b);
    draft.profiles.push({ name: 'B', order: ['test@1.1.0'] });
    const one = await lib.commit(draft, 0, 'a');
    assert.equal(one.codePackages.length, 2);
    assert.equal(one.profiles[0].pins.test, a.ref.content);
    assert.equal(one.profiles[1].pins.test, b.ref.content);
    one.profiles[1].order[0] = 'test@1.0.0';
    const two = await lib.commit(one, 1);
    assert.equal(two.profiles[1].pins.test, a.ref.content);
    await assert.rejects(lib.commit(data(two, pkg('1.0.0', 'changed')), 2), /同版本/);
    await assert.rejects(lib.commit({ ...two, packages: [{ id: 'test', version: '2.0.0' }] }, 2), /冲突/);
    await assert.rejects(lib.commit(data(two, pkg('2.0.0', 'missing')), 2), /暂存/);
    assert.equal((await lib.load()).revision, 2);
    assert.equal((await lib.lookup(a.ref.content)).ref.version, '1.0.0');
});
test('不同窗口同一 revision 只有一次写入，配额错误与组合导入失败均保持旧数据', async (t) => {
    const { lib, indexedDB } = page();
    const other = page(indexedDB).lib;
    const draft = await lib.load();
    const results = await Promise.allSettled([lib.commit(draft, 0), other.commit(draft, 0)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(results.find((r) => r.status === 'rejected').reason.message, /草稿/);
    await stage(lib);
    const next = data(await lib.load(), pkg());
    const save = IDBObjectStore.prototype.put;
    const spy = t.mock.method(IDBObjectStore.prototype, 'put', function (value, key) {
        if (key === 'data') throw new DOMException('quota', 'QuotaExceededError');
        return save.call(this, value, key);
    });
    await assert.rejects(lib.commit(next, 1, 'a'), { name: 'QuotaExceededError' });
    spy.mock.restore();
    assert.equal((await lib.load()).revision, 1);
    assert.equal((await lib.commit(next, 1, 'a')).revision, 2);
});
test('暂存块验证实际摘要，取消只释放自身任务，预览不删除', async () => {
    const { lib, indexedDB } = page();
    const other = page(indexedDB).lib;
    await assert.rejects(lib.stage('a', sha('wrong'), new Blob(['hello'])), /摘要/);
    await stage(lib);
    await stage(other, 'b');
    await assert.rejects(other.abort('a'), /其他窗口/);
    await lib.abort('a');
    assert.equal((await lib.collect([], true)).count, 0);
    await other.abort('b');
    assert.equal((await lib.collect([], false)).bytes, 5);
    assert.equal(await (await lib.getBlob(sha('hello'))).text(), 'hello');
    assert.equal((await lib.collect([], true)).count, 1);
    await assert.rejects(lib.getBlob(sha('hello')), /缺失/);
});
test('发布 CAS、不可变收据、活动租约和旧档均保护文件，解除最后引用才可回收', async () => {
    const { lib, open } = page();
    const a = pkg();
    await stage(lib);
    const one = await lib.commit(data(await lib.load(), a), 0, 'a');
    const item = { mountId: sha('mount'), manifestDigest: sha('manifest'), packages: [a.ref], files: a.files };
    await assert.rejects(lib.publish(item, 0, 'p'), /刷新/);
    await lib.publish(item, 1, 'p');
    await lib.publish(item, 1, 'p');
    await assert.rejects(lib.publish({ ...item, manifestDigest: sha('wrong') }, 1, 'p'), /不一致/);
    const db = await open();
    const lease = { mountId: item.mountId, expires: Date.now() + 60000 };
    await put(db, 'lease/client/1', lease);
    await lib.commit(data(one), 1);
    assert.equal((await lib.collect([], true)).count, 0);
    assert.equal((await lib.receipt(item.mountId)).manifestDigest, item.manifestDigest);
    await put(db, 'lease/navigation/' + item.mountId, { mountId: item.mountId, expires: 0 });
    await put(db, 'lease/client/1', { ...lease, expires: 0 });
    assert.equal((await lib.collect([a.ref.content], true)).count, 0);
    assert.equal(await lib.receipt(item.mountId), undefined);
    assert.equal((await lib.lookup(a.ref.content)).ref.id, 'test');
    assert.equal((await lib.collect([], true)).count, 1);
    assert.equal(await lib.lookup(a.ref.content), undefined);
});
test('损坏数据不覆盖，不按名称或最新版本修复错误 pins', async () => {
    const { lib, open } = page();
    await stage(lib);
    const valid = await lib.commit(data(await lib.load(), pkg()), 0, 'a');
    const db = await open();
    await put(db, 'blob/' + sha('hello'), new Blob(['wrong']));
    await assert.rejects(lib.getBlob(sha('hello')), /损坏/);
    await stage(lib, 'repair');
    assert.equal(await (await lib.getBlob(sha('hello'))).text(), 'hello');
    valid.profiles[0].pins.test = sha('bad');
    await put(db, 'data', valid);
    await assert.rejects(lib.load(), /版本锁/);
    await assert.rejects(lib.commit(valid, 1), /版本锁/);
    await assert.rejects(lib.collect([], true), /版本锁/);
});

test('取消的任务不能借另一任务的同摘要块完成提交，过期后解除引用', async () => {
    const { lib, open } = page();
    await stage(lib, 'one');
    await stage(lib, 'two');
    await lib.abort('one');
    await assert.rejects(lib.commit(data(await lib.load(), pkg()), 0, 'one'), /取消/);
    const db = await open();
    const job = await request(db.transaction('library').objectStore('library').get('job/two'));
    await put(db, 'job/two', { ...job, expires: 0 });
    await assert.rejects(lib.commit(data(await lib.load(), pkg()), 0, 'two'), /过期/);
    assert.equal((await lib.collect([], true)).count, 1);
});
test('发布包装文件随任务提交，失败重试可复用，读取不会暴露未发布的挂载', async () => {
    const { lib, open } = page();
    const a = pkg();
    await stage(lib);
    await lib.commit(data(await lib.load(), a), 0, 'a');
    await stage(lib, 'wrap', 'wrapped');
    const item = {
        mountId: sha('mount'),
        manifestDigest: sha('receipt'),
        packages: [a.ref],
        files: [{ path: 'index.html', digest: sha('wrapped'), size: 7 }]
    };
    await assert.rejects(lib.publish(item, 0, 'wrap'), /刷新/);
    assert.equal(await lib.receipt(item.mountId), undefined);
    assert.equal((await lib.collect([], true)).count, 0);
    await lib.publish(item, 1, 'wrap');
    assert.equal((await lib.receipt(item.mountId)).files[0].digest, sha('wrapped'));
    assert.equal((await lib.collect([], true)).count, 0);
    await lib.publish(item, 1, 'repeat');
    await put(await open(), 'lease/navigation/' + item.mountId, { mountId: item.mountId, expires: 0 });
    assert.equal((await lib.collect([item.mountId], true)).count, 0);
    assert.equal((await lib.collect([], true)).bytes, 7);
});

async function publishAndroid(lib) {
    const a = pkg();
    await stage(lib);
    await lib.commit(data(await lib.load(), a), 0, 'a');
    const item = {
        platform: 'android',
        mountId: sha('android'),
        manifestDigest: sha('receipt'),
        packages: [a.ref],
        files: a.files
    };
    await lib.publish(item, 1, 'launch');
    return item;
}

test('Android 无 Web Locks 时保守保留超出导航期限的收据', async () => {
    const { lib, open } = page();
    const item = await publishAndroid(lib);
    await put(await open(), 'lease/navigation/' + item.mountId, { mountId: item.mountId, expires: 0 });
    await lib.collect([], true);
    assert.equal((await lib.receipt(item.mountId)).manifestDigest, item.manifestDigest);
});

// Node 20/22 没有 worker_threads.locks。只模拟本模块需要的共享持有和无等待排它请求。
function sharedLocks() {
    let readers = 0;
    return {
        async request(name, opts, fn) {
            if (opts.mode === 'shared') {
                readers++;
                try {
                    return await fn({ name });
                } finally {
                    readers--;
                }
            }
            assert.equal(opts.ifAvailable, true);
            return fn(readers ? null : { name });
        }
    };
}
const nativeLocks = require('node:worker_threads').locks;
for (const [label, locks] of [['跨版本替身', sharedLocks()], ...(nativeLocks ? [['原生', nativeLocks]] : [])])
    test('Android 长会话锁阻止其他窗口回收，离开后允许清理 · ' + label, async () => {
        const indexedDB = new IDBFactory();
        let hide;
        const { lib, open } = page(indexedDB, {
            navigator: { locks },
            addEventListener(type, fn) {
                if (type === 'pagehide') hide = fn;
            }
        });
        const other = page(indexedDB, { navigator: { locks } }).lib;
        const item = await publishAndroid(lib);
        await lib.holdAndroidSession();
        await put(await open(), 'lease/navigation/' + item.mountId, { mountId: item.mountId, expires: 0 });
        await other.collect([], true);
        assert.equal((await other.receipt(item.mountId)).manifestDigest, item.manifestDigest);
        hide({ persisted: false });
        await new Promise((resolve) => setImmediate(resolve));
        await other.collect([], true);
        assert.equal(await other.receipt(item.mountId), undefined);
    });

test('旧库的非当前损坏组合可保留、改名并逐项修复，坏库元数据可只读导出', async () => {
    const { open, lib } = page(),
        db = await open();
    const old = await lib.load();
    old.packages = [
        { id: 'a', version: '1.0.0' },
        { id: 'a', version: '2.0.0' }
    ];
    old.profiles.push({ name: '旧组合', order: ['a@1.0.0', 'a@2.0.0', 'missing@1.0.0'] });
    await put(db, 'data', old);
    const next = await lib.commit(await lib.load(), 0);
    assert.deepEqual(next.profiles[1].order, old.profiles[1].order);
    next.current = 1;
    await assert.rejects(lib.commit(next, 1), /一个版本/);
    next.profiles[1].order = ['a@1.0.0'];
    await lib.commit(next, 1);
    await put(db, 'data', { format: 7 });
    await assert.rejects(lib.load(), /格式/);
    assert.deepEqual(await lib.raw(), { format: 7 });
});
test('缺失的禁用包不阻塞改名，历史版本提前拒绝，清理复核 revision', async () => {
    const { open, lib } = page(),
        a = pkg();
    const blocks = new Map([[sha('hello'), new Blob(['hello'])]]);
    const state = await lib.commit(data(await lib.load(), a), 0, undefined, blocks);
    const db = await open();
    await request(
        db
            .transaction('library', 'readwrite')
            .objectStore('library')
            .delete('blob/' + sha('hello'))
    );
    state.profiles[0].order = [];
    state.profiles[0].name = '空组合';
    const saved = await lib.commit(state, 1);
    assert.equal(saved.revision, 2);
    await assert.rejects(lib.collect([], true, 1), /刷新/);
    await lib.commit(data(saved), 2);
    await assert.rejects(lib.checkVersions([pkg('1.0.0', 'changed').ref]), /历史内容/);
});

test('大批恢复资料查缺限制并发且保留键顺序', async (t) => {
    const { lib } = page();
    const count = IDBObjectStore.prototype.count;
    let active = 0, peak = 0;
    t.mock.method(IDBObjectStore.prototype, 'count', function (key) {
        const request = count.call(this, key);
        peak = Math.max(peak, ++active);
        request.addEventListener('success', () => active--);
        return request;
    });
    const keys = new Set(Array.from({ length: 128 }, (_, i) => sha(String(i)) + '/' + sha('original')));
    assert.deepEqual([...await lib.missingUndo(keys)], [...keys]);
    assert.ok(peak > 0 && peak <= 8);
});

test('恢复资料与原包原子写入，重复安装只补资料，世界归档与在途任务保留最后的引用', async (t) => {
    const { lib } = page();
    const input = sha('hello'), base = sha('original'), pair = input + '/' + base;
    const a = pkg();
    a.files[0].path = 'override/a.js';
    a.manifest.replace = [{ target: 'a.js', baseSha256: base }];
    const draft = data(await lib.load(), a);
    const blocks = new Map([[input, new Blob(['hello'])]]);
    const undo = { input, base, edits: [[0, 1, 'original']] };
    const records = new Map([[pair, undo], [input + '/' + input, { input, base: input, edits: [] }]]);
    assert.deepEqual([...lib.undoKeys([a, a])], [pair]);
    assert.deepEqual([...(await lib.missingUndo(lib.undoKeys([a])))], [pair]);
    const put = IDBObjectStore.prototype.put;
    const spy = t.mock.method(IDBObjectStore.prototype, 'put', function (value, k) {
        if (k === 'data') throw new DOMException('quota', 'QuotaExceededError');
        return put.call(this, value, k);
    });
    await assert.rejects(lib.commit(draft, 0, undefined, blocks, records), { name: 'QuotaExceededError' });
    spy.mock.restore();
    assert.equal(await lib.getUndo(input, base), undefined);
    await assert.rejects(lib.getBlob(input), /缺失/);
    const saved = await lib.commit(draft, 0, undefined, blocks);
    const restored = await lib.commit(saved, 1, undefined, undefined, records);
    assert.equal((await lib.missingUndo(lib.undoKeys([a]))).size, 0);
    assert.equal(await lib.getUndo(input, input), undefined);
    assert.deepEqual(await lib.getUndo(input, base), undo);
    await lib.commit(data(restored), 2);
    assert.equal((await lib.collect([a.ref.content], true)).undoCount, 0);
    assert.deepEqual(await lib.getUndo(input, base), undo);
    await stage(lib);
    assert.equal((await lib.collect([], true)).undoCount, 0);
    assert.deepEqual(await lib.getUndo(input, base), undo);
    await lib.abort('a');
    assert.equal((await lib.collect([], false)).undoCount, 1);
    assert.deepEqual(await lib.getUndo(input, base), undo);
    assert.equal((await lib.collect([], true)).undoCount, 1);
    assert.equal((await lib.collect([], false)).undoCount, 0);
    assert.equal(await lib.getUndo(input, base), undefined);
});
