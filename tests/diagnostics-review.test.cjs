'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const esbuild = require('esbuild');
function setup(failure) {
    const src = fs.readFileSync('src/ui/parts/main/03-body.ts', 'utf8');
    const start = src.indexOf('const fileHandleKey ='), end = src.indexOf('function download(blob', start);
    assert.ok(start >= 0 && end > start);
    const body = esbuild.transformSync(src.slice(start, end), { loader: 'ts' }).code;
    const writes = [], events = [], messages = [], stored = new Map();
    const handle = id => ({
        name: id + '.planet.zip',
        queryPermission: async () => 'granted',
        createWritable: async () => ({
            write: async blob => { writes.push([id, await blob.text()]); },
            close: async () => {}
        })
    });
    const a = handle('A'), b = handle('B');
    const key = 'sample\0v\0r';
    stored.set(key, a);
    const db = { transaction() {
        const tx = { objectStore: () => ({
            get: k => ({ result: stored.get(k) }),
            delete: k => {
                if (failure === 'unlink') throw new Error('delete failed');
                stored.delete(k);
                return { result: undefined };
            },
            put: (h, k) => {
                if (failure === 'link') throw new DOMException('controlled', 'DataCloneError');
                stored.set(k, h);
                return { result: k };
            }
        }) };
        setImmediate(() => tx.oncomplete?.());
        return tx;
    } };
    const scope = {
        G: { HumanRules: { VERSION: 'r' }, WorldStore: { openDb: async () => db },
            BuiltinEarth: { matches: () => false }, WorldPackage: { encode: async () => new Blob(['world']) } },
        VER: 'v', stateOf() {}, RESTORE_NOTE: '', APP_VER: '1.7.11',
        diagnosticsMain: { begin: () => 1, log: c => events.push(c), finish() {} },
        window: { showSaveFilePicker: async () => b }, renderFileInfo() {},
        toastMain: s => messages.push(s), download() { writes.push(['download']); }
    };
    const save = new Function(...Object.keys(scope), body + '\nreturn exportWorld;')(...Object.values(scope));
    return { save, writes, events, messages, rec: { key: 'sample', engineVersion: 'v', rulesVersion: 'r', state: {} } };
}
test('新位置写入成功但关联失败后不再覆盖旧文件', async () => {
    const x = setup('link');
    await x.save(x.rec, 'saveAs');
    await x.save(x.rec);
    assert.deepEqual(x.writes.map(w => w[0]), ['B', 'B']);
    assert.ok(x.events.includes('WORLD_LINK_PUT_FAILED'));
});
test('无法解除旧关联时不写入新文件', async () => {
    const x = setup('unlink');
    assert.equal(await x.save(x.rec, 'saveAs'), false);
    assert.deepEqual(x.writes, []);
    assert.ok(x.messages.some(m => m.includes('无法解除旧保存位置')));
});
test('新关联成功后普通保存更新新文件', async () => {
    const x = setup();
    await x.save(x.rec, 'saveAs');
    await x.save(x.rec);
    assert.deepEqual(x.writes.map(w => w[0]), ['B', 'B']);
});

