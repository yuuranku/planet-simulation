'use strict';
// Run against the isolated Python test server. The world is generated in a fresh browser context.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { unzipSync } = require('fflate');
const { parse, describe } = require('../scripts/read-diagnostics.cjs');
const origin = 'http://127.0.0.1:18971';
const output = path.resolve('.local/diagnostics-review', process.env.DIAG_RUN || 'round4');
(async () => {
    fs.mkdirSync(output, { recursive: true });
    const browser = await chromium.launch({
        channel: process.env.DIAG_BROWSER || 'msedge', headless: true,
        args: ['--enable-unsafe-swiftshader']
    });
    try {
        const context = await browser.newContext({ acceptDownloads: true });
        const external = [];
        await context.route('**/*', route => {
            if (route.request().url().startsWith(origin + '/')) return route.continue();
            external.push(route.request().url().split(':')[0]);
            return route.abort();
        });
        await context.addInitScript(() => {
            Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
        });
        const page = await context.newPage();
        await page.goto(origin + '/');
        await page.waitForSelector('#engineState.on', { timeout: 60000 });
        const frame = page.frames().find(f => f.url().includes('/engine/index'));
        assert.ok(frame);
        await page.evaluate(() => PlanetDiagnostics.show());
        await page.waitForFunction(() => !document.querySelector('#diag-space')?.textContent.includes('正在读取'));
        await page.click('#diag-close');
        await frame.evaluate(async () => {
            const st = { ...Config.defaults(), seed: 660037932, res: 1088 };
            await Promise.all([Home.loadBuiltin(), RelLib.load()]);
            st.libs = Home.snapshot();
            st.rlibs = RelLib.snapshot();
            st.slibs = SpeciesLib.snapshot();
            Config.validateState(st);
            const zip = await WorldPackage.encode({
                key: Config.encode(st), engineVersion: Config.VERSION, rulesVersion: HumanRules.VERSION,
                state: st, name: 'Review', people: []
            }, WorldAssets);
            const original = Home.loadBuiltin;
            Home.loadBuiltin = async function () {
                Home.loadBuiltin = original;
                throw new Error('Controlled generation failure');
            };
            window.showSaveFilePicker = async () => { throw new Error('Unexpected file picker'); };
            const data = new DataTransfer();
            window.reviewImportFile = new File([zip], 'review.planet.zip', { type: 'application/zip' });
            data.items.add(window.reviewImportFile);
            const input = document.querySelector('#importFile');
            input.files = data.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await frame.waitForSelector('#generationErrorActions button', { timeout: 30000 });
        await page.waitForTimeout(1000);
        const beforeRetry = await page.evaluate(async () => {
            const db = await new Promise(resolve => {
                const q = indexedDB.open('planet-diagnostics-v1');
                q.onsuccess = () => resolve(q.result);
            });
            const rows = await new Promise(resolve => {
                const q = db.transaction('events').objectStore('events').getAll();
                q.onsuccess = () => resolve(q.result.flat());
            });
            db.close();
            return rows.filter(r => r.module === 'import').map(r => [r.operationId, r.code]);
        });
        assert.ok(beforeRetry.some(r => r[1] === 'IMPORT_FAILED'));
        // Import retries must reacquire the world lock by selecting the original file again.
        await frame.evaluate(() => {
            const data = new DataTransfer();
            data.items.add(window.reviewImportFile);
            const input = document.querySelector('#importFile');
            input.files = data.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await frame.waitForFunction(() => {
            const actions = document.querySelector('#generationErrorActions');
            return actions?.style.display === 'none' || window.app?.data?.stats;
        }, null, { timeout: 60000 });
        const outcome = await frame.waitForFunction(() => {
            if (window.app?.data?.stats) return 'ready';
            const title = document.querySelector('#progTitle');
            const progress = document.querySelector('#progress');
            if (title?.textContent === '世界推演失败' && !progress.hidden)
                return 'failed: ' + document.querySelector('#progNote')?.textContent;
            return false;
        }, null, { timeout: 300000 });
        const state = await outcome.jsonValue();
        assert.equal(state, 'ready');
        const rows = await page.evaluate(async () => {
            const db = await new Promise(resolve => {
                const q = indexedDB.open('planet-diagnostics-v1');
                q.onsuccess = () => resolve(q.result);
            });
            const result = await new Promise(resolve => {
                const q = db.transaction('events').objectStore('events').getAll();
                q.onsuccess = () => resolve(q.result.flat());
            });
            db.close();
            return result.filter(r => r.module === 'import').map(r => [r.operationId, r.code]);
        });
        let imports = rows;
        for (let attempt = 0; attempt < 60 && !imports.some(r => r[1] === 'IMPORT_DONE'); attempt++) {
            await page.waitForTimeout(500);
            imports = await page.evaluate(async () => {
                const db = await new Promise(resolve => {
                    const q = indexedDB.open('planet-diagnostics-v1');
                    q.onsuccess = () => resolve(q.result);
                });
                const result = await new Promise(resolve => {
                    const q = db.transaction('events').objectStore('events').getAll();
                    q.onsuccess = () => resolve(q.result.flat());
                });
                db.close();
                return result.filter(r => r.module === 'import').map(r => [r.operationId, r.code]);
            });
        }
        const finalRows = imports;
        console.log('Persisted imports', finalRows);
        const failed = finalRows.find(r => r[1] === 'IMPORT_FAILED');
        const done = finalRows.find(r => r[1] === 'IMPORT_DONE');
        assert.ok(failed && done);
        assert.notEqual(failed[0], done[0]);
        for (const id of [failed[0], done[0]])
            assert.equal(finalRows.filter(r => r[0] === id && ['IMPORT_FAILED', 'IMPORT_DONE'].includes(r[1])).length, 1);
        const worldDownload = page.waitForEvent('download', { timeout: 30000 });
        await frame.evaluate(() => document.querySelector('#menu [data-act=export]').click());
        const world = await worldDownload;
        const worldPath = path.join(output, 'world-' + world.suggestedFilename());
        await world.saveAs(worldPath);
        assert.ok(Object.keys(unzipSync(fs.readFileSync(worldPath))).length);
        await page.waitForTimeout(500);
        await page.evaluate(() => {
            PlanetDiagnostics.show();
            document.querySelector('#diag-freeze').click();
        });
        const diagnosticDownload = page.waitForEvent('download', { timeout: 10000 });
        await page.click('#diag-export');
        const diagnostic = await diagnosticDownload;
        const file = path.join(output, 'retry-' + diagnostic.suggestedFilename());
        await diagnostic.saveAs(file);
        const data = fs.readFileSync(file);
        const report = parse(data);
        assert.ok(report.rows.some(r => r.code === 'WORLD_DOWNLOAD'));
        fs.writeFileSync(file + '.offline.txt', describe(data, '.local/symbols'));
        fs.writeFileSync(path.join(output, 'retry-events.json'), JSON.stringify(finalRows, null, 2));
        // Exercise the upstream full-pack path against the same world.
        const packInfo = await frame.evaluate(async () => {
            const pack = await app.exportWorldPack();
            const schema = await WorldPackage.peekSchema(pack.blob);
            const data = new DataTransfer();
            data.items.add(new File([pack.blob], 'review.planet-pack.zip', { type: 'application/zip' }));
            const input = document.querySelector('#importFile');
            input.files = data.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            return { schema, size: pack.blob.size };
        });
        assert.equal(packInfo.schema, 'planet-world-pack');
        assert.ok(packInfo.size > 0);
        await frame.waitForFunction(() => window.app?.data?.info?.fromWorldPack, null, { timeout: 120000 });
        let packEvents = [];
        for (let attempt = 0; attempt < 60; attempt++) {
            packEvents = await page.evaluate(async () => {
                const db = await new Promise(resolve => {
                    const q = indexedDB.open('planet-diagnostics-v1');
                    q.onsuccess = () => resolve(q.result);
                });
                const rows = await new Promise(resolve => {
                    const q = db.transaction('events').objectStore('events').getAll();
                    q.onsuccess = () => resolve(q.result.flat());
                });
                db.close();
                return rows.filter(r => r.module === 'import').map(r => [r.operationId, r.code]);
            });
            if (packEvents.filter(r => r[1] === 'IMPORT_DONE').length >= 2) break;
            await page.waitForTimeout(500);
        }
        assert.equal(packEvents.filter(r => r[1] === 'IMPORT_DONE').length, 2);
        assert.equal(packEvents.filter(r => r[1] === 'IMPORT_FAILED').length, 1);
        fs.writeFileSync(path.join(output, 'pack-import-events.json'), JSON.stringify(packEvents, null, 2));
        console.log('PASS full world pack export and import', packInfo, packEvents);
        assert.deepEqual(external, []);
        console.log('PASS valid import without Web Locks, retry operation IDs, independent ZIP download', finalRows);
        await context.close();
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
