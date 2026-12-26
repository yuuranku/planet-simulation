'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const esbuild = require('esbuild');
function setup() {
    const src = fs.readFileSync('src/ui/parts/main/03-body.ts', 'utf8');
    const start = src.indexOf('const fileHandleKey ='), end = src.indexOf('function download(blob', start);
    assert.ok(start >= 0 && end > start);
    const body = esbuild.transformSync(src.slice(start, end), { loader: 'ts' }).code;
    const stored = new Map(), writes = [], downloads = [], events = [];
    let failPut = false, failDelete = false, picker = async () => b;
    const handle = name => ({
        name, queryPermission: async () => 'granted',
        createWritable: async () => ({ write: async blob => writes.push([name, await blob.text()]), close: async () => {} })
    });
    const a = handle('A'), b = handle('B');
    const db = { transaction() {
        const tx = { objectStore: () => ({
            get: k => ({ result: stored.get(k) }),
            delete: k => { if (failDelete) throw Error('delete'); stored.delete(k); return { result: undefined }; },
            put: (v, k) => { if (failPut) throw Error('put'); stored.set(k, v); return { result: k }; }
        }) };
        setImmediate(() => tx.oncomplete?.());
        return tx;
    } };
    const scope = {
        G: { HumanRules: { VERSION: 'r' }, WorldStore: { openDb: async () => db },
            BuiltinEarth: { matches: () => false }, WorldPackage: { encode: async () => new Blob(['world']) } },
        VER: 'v', stateOf() {}, currentRecord: () => true, RESTORE_NOTE: '', APP_VER: '1.7.11',
        navigator: { locks: { request: async (_, fn) => fn() } }, crypto: require('node:crypto').webcrypto,
        diagnosticsMain: { begin: () => 1, log: c => events.push(c), finish() {} },
        window: { showSaveFilePicker: () => picker() }, renderFileInfo() {}, toastMain() {},
        download() { downloads.push(true); }
    };
    const { files, exportWorld } = new Function(...Object.keys(scope), body + '\nreturn {files,exportWorld};')(...Object.values(scope));
    const rec = { key: 'sample', engineVersion: 'v', rulesVersion: 'r', state: {} };
    return { files, exportWorld, rec, a, b, writes, downloads, events,
        failPut: () => { failPut = true; }, failDelete: () => { failDelete = true; },
        picker: fn => { picker = fn; }, seed: () => files.locked(rec, () => files.setLocked(rec, a)) };
}
test('选择器异常降级下载后普通保存重新选择位置', async () => {
    const x = setup(); await x.seed();
    x.picker(async () => { throw new DOMException('fixture', 'SecurityError'); });
    await x.exportWorld(x.rec, 'saveAs');
    assert.equal(x.downloads.length, 1);
    x.picker(async () => x.b);
    await x.exportWorld(x.rec);
    assert.deepEqual(x.writes.map(w => w[0]), ['B']);
});
test('新关联失败后不会覆盖旧文件', async () => {
    const x = setup(); await x.seed(); x.failPut();
    await x.exportWorld(x.rec, 'saveAs'); await x.exportWorld(x.rec);
    assert.deepEqual(x.writes.map(w => w[0]), ['B', 'B']);
});
test('解除关联失败时停止保存', async () => {
    const x = setup(); await x.seed(); x.failDelete();
    assert.equal(await x.exportWorld(x.rec, 'saveAs'), false);
    assert.deepEqual(x.writes, []);
});
test('导入无句柄或关联失败时旧位置失效，过期导入不能重绑', async () => {
    const x = setup(); await x.seed();
    const revision = await x.files.prepareImport(x.rec);
    await x.files.locked(x.rec, () => x.files.invalidate(x.rec));
    assert.equal(await x.files.bindImported(x.rec, x.b, revision), null);
    await x.exportWorld(x.rec);
    assert.deepEqual(x.writes.map(w => w[0]), ['B']);
});
