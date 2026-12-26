'use strict';
// Opt-in integration suite. Run against a local test site with an empty Playwright context.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
    path = require('node:path');
const { chromium } = require('playwright-core');
const { parse, describe } = require('../scripts/read-diagnostics.cjs');
const { unzipSync } = require('fflate');
const origin = 'http://127.0.0.1:18971';
const output = path.resolve('.local/diagnostics-review', process.env.DIAG_RUN || 'current');
fs.mkdirSync(output, { recursive: true });
const external = [];
async function isolated(browser) {
    const c = await browser.newContext({ acceptDownloads: true });
    await c.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) {
            external.push(url.protocol);
            return route.abort();
        }
        if (url.pathname === '/fixture')
            return route.fulfill({
                contentType: 'text/html',
                body: '<!doctype html><meta charset="utf-8"><script src="/app/diagnostics-build.js"></script><script src="/app/diagnostics.js"></script><button data-diagnostics>帮助与反馈</button>'
            });
        return route.continue();
    });
    return c;
}
async function fixture(c, init) {
    const p = await c.newPage();
    if (init) await p.addInitScript(init);
    await p.goto(origin + '/fixture');
    await p.click('[data-diagnostics]');
    await p.waitForFunction(() => !document.querySelector('#diag-space').textContent.includes('正在读取'));
    return p;
}
async function save(p, tag, button = '#diag-export') {
    const pending = p.waitForEvent('download', { timeout: 8000 });
    await p.click(button);
    const d = await pending;
    assert.match(d.suggestedFilename(), /^planet-diagnostics-.*\.zip$/);
    const file = path.join(output, tag + '-' + d.suggestedFilename());
    await d.saveAs(file);
    const data = fs.readFileSync(file);
    const raw = Object.values(unzipSync(data))
        .map((v) => Buffer.from(v).toString())
        .join('\n');
    assert.doesNotMatch(raw, /TEST_TOKEN|WORLD_SECRET|SHARE_KEY|FAKE_SAVE|Users\\|https?:\/\/|Cookie=/);
    const text = describe(data, '.local/symbols');
    fs.writeFileSync(file + '.txt', text);
    console.log(tag, path.basename(file), data.length);
    return { ...parse(data), text };
}
async function records(p) {
    return p.evaluate(async () => {
        const db = await new Promise((resolve) => {
            const r = indexedDB.open('planet-diagnostics-v1');
            r.onsuccess = () => resolve(r.result);
        });
        const values = await Promise.all(
            ['sessions', 'events'].map(
                (store) =>
                    new Promise((resolve) => {
                        const r = db.transaction(store).objectStore(store).getAll();
                        r.onsuccess = () => resolve(r.result);
                    })
            )
        );
        db.close();
        return values;
    });
}
async function smoke(b) {
    const c = await isolated(b),
        p = await c.newPage();
    await p.addInitScript(() => {
        if (location.pathname === '/engine/index.html')
            window.Worker = class {
                constructor() {
                    throw new TypeError('TEST_TOKEN C:\\Users\\WORLD_SECRET');
                }
            };
    });
    await p.goto(origin + '/');
    await p.waitForSelector('#diag-notice');
    await p.locator('#home [data-diagnostics]').click();
    const result = await save(p, 'main');
    assert.match(result.text, /→ src\/ui\/parts\/main\/01-body.ts:\d+/);
    assert.match(result.text, /→ src\/ui\/parts\/main\/03-body.ts:\d+/);
    await p.screenshot({ path: path.join(output, 'panel.png') });
    await c.close();
}
async function workerMessage(b) {
    const c = await isolated(b),
        p = await c.newPage();
    await p.addInitScript(() => {
        if (location.pathname !== '/engine/index.html') return;
        const Native = window.Worker;
        window.Worker = class extends Native {
            constructor(url, options) {
                super(url, options);
                if (String(url).includes('core/worker.js')) window.simulation = this;
            }
        };
    });
    await p.goto(origin + '/');
    await p.waitForSelector('#engineState.on');
    const frame = p.frames().find((f) => f.url().includes('/engine/index'));
    await frame.evaluate(() => window.simulation.onmessageerror(new MessageEvent('messageerror')));
    await p.click('#home [data-diagnostics]');
    const report = await save(p, 'message');
    assert.ok(report.rows.some((r) => r.code === 'WORKER_MESSAGE_ERROR' && r.contextId.startsWith('worker-')));
    await c.close();
}
async function persisted(b) {
    const c = await isolated(b),
        p = await fixture(c);
    await p.evaluate(() => PlanetDiagnostics.log('JS_UNCAUGHT', 0, new Error('WORLD_SECRET')));
    await p.waitForTimeout(400);
    await p.close();
    const editor = await c.newPage();
    await editor.goto(origin + '/app/diagnostics.css');
    await editor.evaluate(async () => {
        const db = await new Promise((resolve) => {
            const req = indexedDB.open('planet-diagnostics-v1');
            req.onsuccess = () => resolve(req.result);
        });
        const tx = db.transaction('events', 'readwrite'),
            store = tx.objectStore('events'),
            cursor = store.openCursor();
        cursor.onsuccess = () => {
            const item = cursor.result;
            const rows = item.value;
            for (const r of rows) {
                r.details = 'WORLD_SECRET';
                r.errorType = 'TEST_TOKEN';
                r.frames = [{ script: 'https://example.invalid/app/site.js', line: 1, column: 1 }];
            }
            item.update(rows);
        };
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
    });
    await editor.close();
    const reopened = await fixture(c);
    const report = await save(reopened, 'rechecked');
    assert.ok(report.rows.some((r) => r.code === 'JS_UNCAUGHT' && r.errorType === 'unknown' && !r.frames.length));
    await c.close();
}
async function missing(b) {
    const c = await isolated(b),
        p = await c.newPage();
    await p.route('**/engine/app/main.js*', (route) => route.abort());
    await p.goto(origin + '/');
    await p.waitForSelector('#diag-notice');
    const result = await save(p, 'missing', '#diag-notice button:first-child');
    assert.ok(result.rows.some((r) => r.code === 'ASSET_LOAD_FAILED' && r.asset === 'engine/app/main.js'));
    await c.close();
}
async function lifecycle(b) {
    const c = await isolated(b);
    let p = await fixture(c);
    await p.evaluate(() => {
        window.PlanetDiagnostics.begin('GENERATION_STARTED');
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await p.waitForTimeout(250);
    const another = await fixture(c);
    assert.equal(await another.locator('#diag-notice').count(), 0);
    await another.close();
    await p.reload();
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#diag-notice').count(), 0);
    await p.close();
    // Suppress normal exit signals; this simulates an interrupted operation, not a native crash.
    p = await fixture(c, () => {
        for (const type of ['pagehide', 'visibilitychange'])
            window.addEventListener(type, (e) => e.stopImmediatePropagation(), true);
        Object.defineProperty(document, 'hidden', { value: false });
    });
    await p.evaluate(() => {
        const op = PlanetDiagnostics.begin('GENERATION_STARTED');
        PlanetDiagnostics.worker().log('GENERATION_PROGRESS', op, undefined, 40);
    });
    await p.waitForTimeout(400);
    const [catalog] = await records(p);
    const active = catalog.find((s) => s.active && s.state === 'visible');
    assert.ok(active);
    await p.close();
    p = await c.newPage();
    await p.route('**/diagnostics-build.js', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: 'window.PlanetBuild={version:"2.0.0"}' })
    );
    await p.goto(origin + '/fixture');
    const report = await save(p, 'interruption', '#diag-notice button:first-child');
    assert.equal(report.kind, 'interruption');
    assert.equal(report.m.sessionId, active.id);
    assert.equal(report.m.build.version, active.build.version);
    assert.equal(report.rows.at(-1).progress, 40);
    await p.reload();
    await p.waitForTimeout(350);
    assert.equal(await p.locator('#diag-notice').count(), 0);
    assert.equal((await records(p))[0].filter((h) => h.incident === 'interruption').length, 1);
    await c.close();
}
async function privacy(b) {
    const c = await isolated(b),
        p = await fixture(c);
    await p.evaluate(() => {
        PlanetDiagnostics.log('WORLD_SECRET');
        const err = {
            name: 'TEST_TOKEN',
            message: 'Cookie=TEST_TOKEN',
            stack:
                'C:\\Users\\TEST_TOKEN\n at foo (https://example.invalid/app/site.js:1:1)\n at foo (' +
                location.origin +
                '/app/site.js?key=SHARE_KEY:10:12)',
            world: 'WORLD_SECRET',
            save: 'FAKE_SAVE'
        };
        window.dispatchEvent(new ErrorEvent('error', { error: err }));
        Promise.reject(new Error('TEST_TOKEN'));
        PlanetDiagnostics.log(
            'JS_UNCAUGHT',
            0,
            new Proxy(
                {},
                {
                    get() {
                        throw Error('TEST_TOKEN');
                    }
                }
            )
        );
        const el = document.createElement('script');
        el.src = '/app/site.js?key=SHARE_KEY';
        el.dispatchEvent(new Event('error'));
        const img = document.createElement('img');
        document.body.append(img);
        img.dispatchEvent(new Event('error'));
    });
    await p.waitForTimeout(350);
    await p.click('#diag-freeze');
    const before = await save(p, 'privacy');
    for (const code of ['JS_UNCAUGHT', 'PROMISE_UNHANDLED', 'ASSET_LOAD_FAILED'])
        assert.ok(before.rows.some((r) => r.code === code));
    assert.equal(before.rows.find((r) => r.code === 'JS_UNCAUGHT').frames.length, 1);
    assert.doesNotMatch(JSON.stringify(await records(p)), /TEST_TOKEN|WORLD_SECRET|SHARE_KEY|FAKE_SAVE/);
    await p.evaluate(() => {
        for (let i = 0; i < 400; i++) PlanetDiagnostics.log('COMMAND_DONE');
    });
    const frozen = await save(p, 'frozen');
    assert.deepEqual(frozen.rows, before.rows);
    await p.selectOption('#diag-panel select', 'current');
    const ms = await p.evaluate(() => {
        const e = new TypeError('TEST_TOKEN'),
            start = performance.now();
        for (let i = 0; i < 10000; i++) PlanetDiagnostics.log('PROMISE_UNHANDLED', 0, e);
        return performance.now() - start;
    });
    await p.waitForTimeout(2200);
    await p.click('#diag-freeze');
    const timing = await p.evaluate(() => {
        const heap = performance.memory?.usedJSHeapSize;
        const t = performance.now();
        document.querySelector('#diag-export').click();
        return { ms: performance.now() - t, heapDelta: performance.memory?.usedJSHeapSize - heap };
    });
    const storm = await save(p, 'storm');
    assert.equal(storm.rows.length, 300);
    assert.ok(storm.rows.some((r) => r.count === 10000 && r.lastAt >= r.at));
    assert.ok(storm.m.dropped > 0);
    assert.ok(storm.rows.every((r) => Buffer.byteLength(JSON.stringify(r)) <= 4096));
    const [heads, lists] = await records(p);
    console.log('storm', JSON.stringify({ ms, timing, logicalBytes: heads[0].size, dropped: storm.m.dropped }));
    assert.equal(lists[0].length, 300);
    await p.evaluate(() => {
        localStorage.setItem('TEST_SETTING', 'unchanged');
        for (const name of ['TEST_WORLD', 'TEST_DRAFT']) {
            const r = indexedDB.open(name, 1);
            r.onupgradeneeded = () => r.result.createObjectStore('data').put('TEST_TOKEN', 'key');
        }
    });
    await p.click('#diag-pause');
    p.once('dialog', (d) => d.accept());
    await p.click('#diag-clear');
    await p.waitForTimeout(300);
    assert.equal((await records(p))[0].length, 0);
    await p.reload();
    await p.click('[data-diagnostics]');
    await p.waitForSelector('#diag-pause:has-text("恢复记录")');
    assert.equal((await records(p))[0].length, 0);
    assert.deepEqual(
        await p.evaluate(async () => [
            localStorage.getItem('TEST_SETTING'),
            ...(await Promise.all(
                ['TEST_WORLD', 'TEST_DRAFT'].map(
                    (name) =>
                        new Promise((resolve) => {
                            const r = indexedDB.open(name);
                            r.onsuccess = () => {
                                const q = r.result.transaction('data').objectStore('data').get('key');
                                q.onsuccess = () => resolve(q.result);
                            };
                        })
                )
            ))
        ]),
        ['unchanged', 'TEST_TOKEN', 'TEST_TOKEN']
    );
    await c.close();
}

async function limits(b) {
    const c = await isolated(b);
    const p = await fixture(c);
    await p.evaluate(async () => {
        const req = indexedDB.open('planet-diagnostics-v1');
        const db = await new Promise((resolve) => (req.onsuccess = () => resolve(req.result)));
        const tx = db.transaction(['sessions', 'events'], 'readwrite');
        for (let i = 1; i <= 13; i++) {
            const id = i.toString().padStart(16, '0');
            tx.objectStore('sessions').put(
                {
                    id,
                    touched: Date.now() - (i === 1 ? 8 * 86400000 : i * 1000),
                    size: 3000,
                    incident: 'error',
                    state: 'closed',
                    active: 0,
                    build: {}
                },
                id
            );
            tx.objectStore('events').put([], id);
        }
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
    });
    await p.reload();
    await p.waitForTimeout(350);
    let [heads] = await records(p);
    assert.equal(heads.length, 10);
    assert.equal(heads.filter((s) => s.incident !== 'none').length, 5);
    assert.ok(!heads.some((s) => s.id === '0000000000000001'));
    await p.evaluate(async () => {
        const req = indexedDB.open('planet-diagnostics-v1');
        const db = await new Promise((resolve) => (req.onsuccess = () => resolve(req.result)));
        const tx = db.transaction('sessions', 'readwrite'),
            store = tx.objectStore('sessions'),
            query = store.getAll();
        query.onsuccess = () => query.result.forEach((h) => store.put({ ...h, size: 1024 * 1024 }, h.id));
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
    });
    await p.reload();
    await p.waitForTimeout(350);
    [heads] = await records(p);
    assert.ok(heads.length <= 5 && heads.reduce((n, h) => n + h.size, 0) <= 5242880);
    await c.close();
}
async function fallback(b) {
    for (const fail of ['locked', 'quota', 'unavailable']) {
        const c = await isolated(b);
        await c.addInitScript((mode) => {
            if (mode === 'locked')
                IDBFactory.prototype.open = () => {
                    const req = {};
                    setTimeout(() => req.onblocked(), 10);
                    return req;
                };
            if (mode === 'quota')
                IDBObjectStore.prototype.put = () => {
                    throw new DOMException('TEST_TOKEN', 'QuotaExceededError');
                };
            if (mode === 'unavailable')
                Object.defineProperty(window, 'indexedDB', {
                    get() {
                        throw new Error('TEST_TOKEN');
                    }
                });
        }, fail);
        const p = await fixture(c);
        assert.match(await p.locator('#diag-space').textContent(), /记录已暂停/);
        await p.click('#diag-freeze');
        const summary = await p.locator('#diag-panel textarea').inputValue();
        if (fail === 'locked')
            await p.evaluate(() => {
                TextEncoder.prototype.encode = () => {
                    throw Error('TEST_TOKEN');
                };
            });
        else
            await p.evaluate(() => {
                HTMLAnchorElement.prototype.click = () => {
                    throw new DOMException('cancel', 'AbortError');
                };
            });
        await p.click('#diag-export');
        assert.match(await p.locator('[role=status]').textContent(), /记录仍保留/);
        assert.equal(await p.locator('#diag-panel textarea').inputValue(), summary);
        await c.close();
    }
}
async function globe(b) {
    const c = await isolated(b),
        p = await fixture(c);
    await p.evaluate(() => {
        const f = document.createElement('iframe');
        f.src = '/engine/globe/globe.html';
        document.body.append(f);
        window.addEventListener('message', (e) => {
            if (e.source === f.contentWindow && e.data?.type === 'globe-loaded')
                f.contentWindow.postMessage({ type: 'globe-world', cfg: null }, location.origin);
        });
    });
    await p.waitForTimeout(1500);
    await p.click('#diag-close');
    await p.click('[data-diagnostics]');
    const out = await save(p, 'globe');
    assert.match(out.text, /→ src\/globe\/entry.js:\d+/);
    await c.close();
}
async function webgl(b) {
    const c = await isolated(b),
        p = await fixture(c);
    const status = await p.evaluate(
        () =>
            new Promise((resolve) => {
                const f = document.createElement('iframe');
                f.src = '/engine/globe/globe.html';
                document.body.append(f);
                window.addEventListener('message', async (e) => {
                    if (e.source !== f.contentWindow) return;
                    if (e.data?.type === 'globe-loaded') {
                        const canvas = document.createElement('canvas');
                        canvas.width = 64;
                        canvas.height = 32;
                        const albedo = await createImageBitmap(canvas),
                            water = await createImageBitmap(canvas);
                        f.contentWindow.postMessage(
                            {
                                type: 'globe-world',
                                cfg: { seed: 12, radius: 6371, day: 24, yearDays: 365, tilt: 23, moons: 'none' },
                                albedo,
                                water,
                                themes: {},
                                places: [],
                                name: 'WORLD_SECRET'
                            },
                            location.origin,
                            [albedo, water]
                        );
                    }
                    if (e.data?.type === 'globe-error') resolve('failed');
                    if (e.data?.type === 'globe-ready') {
                        const canvas = f.contentDocument.querySelector('#globe canvas');
                        const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
                        canvas.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 300));
                        canvas.addEventListener('webglcontextrestored', () => resolve('restored'));
                        ext.loseContext();
                    }
                });
                setTimeout(() => resolve('timeout'), 24000);
            })
    );
    await p.click('#diag-close');
    await p.click('[data-diagnostics]');
    const out = await save(p, 'webgl');
    assert.equal(status, 'restored');
    assert.ok(out.rows.some((r) => r.code === 'GLOBE_CONTEXT_RESTORED' && r.causeId));
    await c.close();
}
async function wasm(b) {
    const c = await isolated(b);
    const p = await fixture(c);
    await p.route('**/terrain-analysis.wasm*', (r) => r.abort());
    await p.addScriptTag({ url: '/engine/app/terrain-analysis.js?build=1711diag4' });
    await p.evaluate(async () => {
        await TerrainAnalysis.ready();
        TerrainAnalysis.analyze({ W: 31, H: 17, terrain: new Float32Array(527) });
    });
    await p.click('#diag-close');
    await p.click('[data-diagnostics]');
    const out = await save(p, 'wasm');
    assert.ok(out.rows.some((r) => r.code === 'WASM_LOAD_FAILED'));
    assert.ok(out.rows.some((r) => r.code === 'JS_RETRY_OK' && r.causeId));
    await c.close();
}
async function reviewControls(b) {
    const c = await isolated(b);
    let p = await fixture(c);
    await p.evaluate(() => PlanetDiagnostics.log('JS_UNCAUGHT', 0, new TypeError('WORLD_SECRET')));
    await p.click('#diag-freeze');
    const manual = await save(p, 'manual-error');
    assert.match(manual.text, /JS_UNCAUGHT TypeError/);
    assert.match(await p.locator('textarea').inputValue(), /JS_UNCAUGHT/);
    await p.waitForTimeout(350);
    await p.close();
    p = await fixture(c, () => {
        Object.defineProperty(window, 'indexedDB', { get() { throw new Error('blocked'); } });
    });
    await p.click('#diag-pause');
    await p.click('#diag-pause');
    await p.close();
    p = await fixture(c, () => {
        Object.defineProperty(window, 'indexedDB', { get() { throw new Error('blocked'); } });
    });
    assert.equal(await p.locator('#diag-pause').textContent(), '恢复记录');
    await p.evaluate(() => PlanetDiagnostics.log('JS_UNCAUGHT', 0, new Error('WORLD_SECRET')));
    await p.click('#diag-freeze');
    const paused = await save(p, 'paused-blocked');
    assert.equal(paused.rows.length, 0);
    p.once('dialog', d => d.accept());
    await p.click('#diag-clear');
    assert.match(await p.locator('[role=status]').textContent(), /尚未清空/);
    await p.close();
    p = await fixture(c);
    assert.equal(await p.locator('#diag-previous').isDisabled(), true);
    assert.equal(await p.locator('#diag-pause').textContent(), '恢复记录');
    await p.click('#diag-pause'); // resume after the pending clear has been applied
    await p.waitForTimeout(200);
    const other = await fixture(c);
    await other.evaluate(() => PlanetDiagnostics.begin('WORLD_SAVE_STARTED'));
    await other.waitForTimeout(350);
    const [before] = await records(other);
    assert.ok(before.some(h => h.active));
    await p.click('#diag-pause');
    await other.waitForTimeout(250);
    const [headers] = await records(other);
    assert.ok(headers.every(h => !h.active));
    await c.close();
}
async function reviewPrivacyConflict(b) {
    const c = await isolated(b);
    let p = await fixture(c);
    await p.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (key.endsWith('-control')) throw new DOMException('fixture', 'QuotaExceededError');
            return set.call(this, key, value);
        };
    });
    await p.click('#diag-pause');
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#diag-pause').textContent(), '恢复记录');
    const prefs = await p.evaluate(() => new Promise((resolve, reject) => {
        const q = indexedDB.open('planet-diagnostics-v1');
        q.onerror = () => reject(q.error);
        q.onsuccess = () => {
            const r = q.result.transaction('settings').objectStore('settings').get('preferences');
            r.onsuccess = () => { q.result.close(); resolve(r.result); };
            r.onerror = () => reject(r.error);
        };
    }));
    assert.equal(prefs.paused, true);
    await p.close();
    p = await fixture(c, () => {
        Object.defineProperty(window, 'indexedDB', { get() { throw Error('blocked'); } });
    });
    await p.evaluate(() => PlanetDiagnostics.log('JS_UNCAUGHT', 0, new TypeError('WORLD_SECRET')));
    await p.click('#diag-freeze');
    assert.equal((await save(p, 'conflict')).rows.length, 0);
    await c.close();
}
async function reviewImport(b) {
    const c = await isolated(b), p = await c.newPage();
    await p.goto(origin + '/');
    await p.waitForSelector('#engineState.on');
    const frame = p.frames().find(f => f.url().includes('/engine/index'));
    assert.ok(frame);
    await frame.locator('#importFile').setInputFiles({ name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('invalid zip') });
    await p.waitForTimeout(500);
    await p.evaluate(() => PlanetDiagnostics.show());
    const out = await save(p, 'bad-import');
    const events = out.rows.filter(r => r.module === 'import');
    assert.ok(events.some(r => r.code === 'IMPORT_FAILED'));
    assert.ok(!events.some(r => r.code === 'IMPORT_DONE'));
    await c.close();
}
async function reviewInterruptions(b) {
    for (const code of ['GENERATION_STARTED', 'WORLD_SAVE_STARTED', 'IMPORT_STARTED', 'GLOBE_INIT',
        'GLOBE_RUNNING', 'MAP_LOAD_STARTED', 'IMAGE_EXPORT_STARTED', 'CITY_STARTED',
        'STUDIO_STARTED', 'DRAFT_STARTED', 'LIBRARY_STARTED']) {
        const c = await isolated(b);
        let p = await fixture(c, () => {
            for (const type of ['pagehide', 'visibilitychange'])
                window.addEventListener(type, e => e.stopImmediatePropagation(), true);
            Object.defineProperty(document, 'hidden', { value: false });
        });
        await p.evaluate(code => PlanetDiagnostics.begin(code), code);
        await p.waitForTimeout(350);
        await p.close();
        p = await c.newPage();
        await p.goto(origin + '/fixture');
        await p.waitForSelector('#diag-notice');
        const out = await save(p, 'interrupted-' + code, '#diag-notice button:first-child');
        assert.equal(out.kind, 'interruption');
        assert.ok(out.rows.some(r => r.code === code));
        await p.close();
        p = await fixture(c);
        await p.click('#diag-previous');
        assert.equal((await save(p, 'previous-' + code)).kind, 'none');
        await c.close();
    }
}
async function compact(b) {
    const c = await isolated(b),
        p = await c.newPage();
    for (const [width, height] of [
        [390, 844],
        [760, 360]
    ]) {
        await p.setViewportSize({ width, height });
        await p.goto(origin + '/');
        await p.click('#home [data-diagnostics]', { timeout: 4500 });
        await p.waitForSelector('#diag-export');
        assert.ok(await p.locator('#diag-panel').evaluate((el) => el.scrollWidth <= el.clientWidth));
        await p.screenshot({ path: path.join(output, 'panel-' + width + '.png') });
        await p.click('#diag-close');
    }
    await c.close();
}
async function manual(b) {
    const c = await isolated(b),
        p = await c.newPage();
    await p.goto(origin + '/');
    await p.waitForSelector('#engineState.on');
    await c.setOffline(true);
    await p.click('#home [data-diagnostics]');
    await p.click('#diag-freeze');
    const out = await save(p, 'manual');
    assert.equal(out.kind, 'manual');
    assert.ok(out.rows.every((r) => r.level !== 'error'));
    await c.close();
}
(async () => {
    const b = await chromium.launch({
        channel: process.env.DIAG_BROWSER || 'msedge',
        headless: true,
        args: ['--enable-unsafe-swiftshader']
    });
    try {
        console.log(b.version());
        for (const run of [
            reviewControls,
            reviewPrivacyConflict,
            reviewImport,
            reviewInterruptions,
            smoke,
            missing,
            workerMessage,
            persisted,
            globe,
            webgl,
            lifecycle,
            compact,
            manual,
            wasm,
            privacy,
            limits,
            fallback
        ]) {
            if (process.argv.length > 2 && !process.argv.includes(run.name)) continue;
            await run(b);
            console.log('PASS', run.name);
        }
        assert.deepEqual(external, []);
    } finally {
        await b.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
