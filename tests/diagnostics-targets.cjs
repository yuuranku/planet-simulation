'use strict';
// Isolated browser storage and real private file handles. No player files are accessed.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const source = fs.readFileSync('site/engine/app/main.js', 'utf8');
const start = source.indexOf('const fileHandleKey ='), end = source.indexOf('function download(blob', start);
assert.ok(start >= 0 && end > start);
const body = source.slice(start, end);
async function tab(context) {
    const p = await context.newPage();
    await p.goto('http://127.0.0.1:18778/');
    await p.evaluate(async body => {
        const root = await navigator.storage.getDirectory();
        const handles = {};
        for (const name of ['A', 'B', 'C']) handles[name] = await root.getFileHandle(name + '.zip', { create: true });
        const db = await new Promise((resolve, reject) => {
            const q = indexedDB.open('planet-forge-files', 1);
            q.onupgradeneeded = () => q.result.createObjectStore('h');
            q.onsuccess = () => resolve(q.result);
            q.onerror = () => reject(q.error);
        });
        let value = '', choice = 'B', picks = 0, failPut = false;
        const nativeLocks = navigator.locks;
        const downloads = [];
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
            if (failPut && this.name === 'h') throw new DOMException('fixture', 'DataCloneError');
            return put.apply(this, args);
        };
        window.showSaveFilePicker = async () => {
            picks++;
            if (choice === 'error') throw new DOMException('fixture', 'SecurityError');
            if (choice === 'cancel') throw new DOMException('fixture', 'AbortError');
            return handles[choice];
        };
        const scope = {
            G: { HumanRules: { VERSION: 'r' }, WorldStore: { openDb: async () => db },
                BuiltinEarth: { matches: () => false }, WorldPackage: { encode: async () => new Blob([value]) } },
            VER: 'v', stateOf() {}, currentRecord: () => true, RESTORE_NOTE: '', APP_VER: '1.7.11',
            diagnosticsMain: { begin: () => 1, log() {}, finish() {} }, renderFileInfo() {}, toastMain() {},
            download: () => downloads.push(value)
        };
        const { files, exportWorld } = new Function(...Object.keys(scope), body + '\nreturn {files,exportWorld};')(...Object.values(scope));
        const rec = { key: 'sample', engineVersion: 'v', rulesVersion: 'r', state: {} };
        window.fixture = {
            async seed() {
                const w = await handles.A.createWritable(); await w.write('original-A'); await w.close();
                await files.locked(rec, () => files.setLocked(rec, handles.A));
            },
            async save(mode, target, text, fail = false) {
                choice = target; value = text; failPut = fail;
                await exportWorld(rec, mode === 'as' ? 'saveAs' : undefined);
                failPut = false;
                return { picks, downloads };
            },
            async imported(withHandle, fail = false) {
                failPut = fail;
                const rev = await files.prepareImport(rec);
                if (withHandle) await files.bindImported(rec, handles.B, rev);
                failPut = false;
            },
            disableLocks() { Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }); },
            restoreLocks() { Object.defineProperty(navigator, 'locks', { value: nativeLocks, configurable: true }); },
            async contents() {
                return Promise.all(['A', 'B', 'C'].map(async n => (await handles[n].getFile()).text()));
            }
        };
    }, body);
    return p;
}
(async () => {
    const browser = await chromium.launch({ channel: process.env.DIAG_BROWSER || 'msedge', headless: true });
    try {
        for (const scenario of ['picker-error', 'picker-cancel', 'cancel-after-other-tab', 'import-fail', 'import-no-handle', 'two-tabs', 'no-locks']) {
            const c = await browser.newContext();
            await c.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8">' }));
            const first = await tab(c);
            await first.evaluate(() => fixture.seed());
            if (scenario === 'picker-error') {
                await first.evaluate(() => fixture.save('as', 'error', 'download-B'));
                const result = await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.deepEqual(result.downloads, ['download-B']);
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', '', 'later']);
            } else if (scenario === 'picker-cancel') {
                const cancelled = await first.evaluate(() => fixture.save('as', 'cancel', 'unused'));
                const saved = await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.equal(saved.picks, cancelled.picks);
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['later', '', '']);
            } else if (scenario === 'cancel-after-other-tab') {
                const second = await tab(c);
                await second.evaluate(() => fixture.save('as', 'B', 'new-B'));
                await first.evaluate(() => fixture.save('as', 'cancel', 'unused'));
                await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', 'new-B', 'later']);
            } else if (scenario.startsWith('import')) {
                await first.evaluate(fail => fixture.imported(fail, fail), scenario === 'import-fail');
                await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', '', 'later']);
            } else if (scenario === 'no-locks') {
                await first.evaluate(() => fixture.disableLocks());
                await first.evaluate(() => fixture.imported(true));
                const saved = await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.deepEqual(saved.downloads, ['later']);
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', '', '']);
                await first.evaluate(() => fixture.restoreLocks());
                await first.evaluate(() => fixture.save('normal', 'C', 'after-restore'));
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', '', 'after-restore']);
            } else {
                const second = await tab(c);
                await second.evaluate(() => fixture.save('as', 'B', 'new-B'));
                await first.evaluate(() => fixture.save('normal', 'C', 'later'));
                assert.deepEqual(await first.evaluate(() => fixture.contents()), ['original-A', 'new-B', 'later']);
            }
            console.log('PASS', scenario);
            await c.close();
        }
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
