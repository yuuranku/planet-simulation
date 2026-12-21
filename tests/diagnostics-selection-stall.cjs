'use strict';
// Headless integration test, empty browser profiles, real Help UI and downloaded ZIP.
// Run after build:all with playwright-core available and Microsoft Edge installed.
const assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path');
const http = require('node:http'),
    { chromium } = require('playwright-core');
const { parse } = require('../scripts/read-diagnostics.cjs');
const site = path.resolve(process.env.DIAG_SITE || 'site');
const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css',
    '.wasm': 'application/wasm',
    '.json': 'application/json'
};
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const file = path.resolve(site, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404);
        return res.end();
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res);
});
async function help(p) {
    await p.locator('[data-diagnostics]:visible').first().click();
    await p.waitForFunction(() => /KiB/.test(document.querySelector('#diag-space')?.textContent || ''));
}
async function zip(p, tag) {
    const event = p.waitForEvent('download');
    await p.locator('#diag-export').click();
    const d = await event;
    assert.match(d.suggestedFilename(), /^planet-diagnostics-.*\.zip$/);
    const file = await d.path(),
        data = fs.readFileSync(file);
    if (process.env.DIAG_EVIDENCE) {
        fs.mkdirSync(process.env.DIAG_EVIDENCE, { recursive: true });
        fs.writeFileSync(path.join(process.env.DIAG_EVIDENCE, tag + '.zip'), data);
        if (tag === 'current-error')
            await p
                .locator('#diag-panel')
                .screenshot({ path: path.join(process.env.DIAG_EVIDENCE, 'help-current.png') });
    }
    return parse(data);
}
async function scenario(name, fn) {
    const c = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
    try {
        await c.route('**/*', (route) =>
            new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
        );
        const p = await c.newPage();
        p.setDefaultTimeout(8000);
        await fn(p);
        console.log('PASS', name);
    } catch (e) {
        console.error('FAIL', name, e.message);
        process.exitCode = 1;
    } finally {
        await c.close();
    }
}
async function previousSession(p, withError) {
    await p.goto(origin);
    await help(p);
    const old = await zip(p, 'old');
    await p.locator('#diag-close').click();
    // Let the healthy boot record commit before reopening the actual user shell.
    await p.waitForTimeout(500);
    await p.reload();
    await help(p);
    await p.waitForSelector('#diag-previous:enabled');
    await p.locator('#diag-close').click();
    if (withError) await p.evaluate(() => PlanetDiagnostics.log('JS_UNCAUGHT', 0, new TypeError('synthetic')));
    await help(p);
    const out = await zip(p, withError ? 'current-error' : 'current-clean');
    assert.notEqual(out.m.sessionId, old.m.sessionId, 'Help exported previous rather than current session');
    assert.equal(
        out.rows.some((r) => r.code === 'JS_UNCAUGHT'),
        withError
    );
    assert.equal(await p.locator('#diag-panel select').inputValue(), 'current');
    await p.locator('#diag-previous').click();
    assert.equal((await zip(p, 'explicit-previous')).m.sessionId, old.m.sessionId);
    if (withError) {
        await p.locator('#diag-close').click();
        await help(p);
        assert.equal((await zip(p, 'reopen-current')).m.sessionId, out.m.sessionId);
    }
}
// Advance only the recorder's real heartbeat; no 2-minute wait or sleeping-tab false positive.
// Use a consistent wall clock for both timestamps and guard periods.
async function clock(p) {
    await p.addInitScript(() => {
        if (window !== top) return;
        const Date0 = Date,
            interval = window.setInterval;
        let offset = 0,
            beat;
        class TestDate extends Date0 {
            constructor(...a) {
                if (a.length) super(...a);
                else super(Date0.now() + offset);
            }
            static now() {
                return Date0.now() + offset;
            }
        }
        window.Date = TestDate;
        window.setInterval = function (fn, ms, ...args) {
            if (ms === 2000 && /\/diagnostics\.js(?:\?|$)/.test(document.currentScript?.src || '')) beat = fn;
            return interval.call(window, fn, ms, ...args);
        };
        window.advanceHeartbeat = (n) => {
            if (!beat || !document.hasFocus() || document.hidden || document.querySelector('dialog[open]'))
                throw Error('not an active foreground heartbeat');
            for (let j = 0; j < n; j++) {
                offset += 2000;
                beat();
            }
        };
    });
    await p.goto(origin);
    await p.bringToFront();
    await help(p);
    await p.locator('#diag-close').click();
}
async function operation(p, code) {
    await clock(p);
    const op = await p.evaluate((code) => {
        // A real generation can finish immediately before a user opens either tool.
        const seed = PlanetDiagnostics.begin('GENERATION_STARTED');
        PlanetDiagnostics.log('GENERATION_READY', seed);
        const op = PlanetDiagnostics.begin(code);
        window.advanceHeartbeat(62);
        if (code === 'GENERATION_STARTED') PlanetDiagnostics.log('GENERATION_PROGRESS', op, undefined, 50);
        return op;
    }, code);
    await help(p);
    const data = await zip(p, code);
    const seen = (c) => data.rows.filter((r) => r.operationId === op && r.code === c).reduce((n, r) => n + r.count, 0);
    assert.equal(seen('WORKER_SLOW'), Number(code === 'GENERATION_STARTED'), 'incorrect slow-worker diagnosis');
    assert.equal(seen('STALL_RECOVERED'), Number(code === 'GENERATION_STARTED'), 'incorrect recovery diagnosis');
}
async function realTool(p, code) {
    await clock(p);
    await p.waitForSelector('#engineState.on');
    if (code === 'STUDIO_STARTED') {
        const f = p.frames().find((f) => f.url().includes('/engine/index.html'));
        assert.ok(f, 'engine frame');
        await f.evaluate(() => Studio.blank({ ...Config.defaults(), res: 256 }, 'Synthetic fixture'));
        await f.waitForFunction(() => Studio.isOpen && document.body.classList.contains('ed-on'));
    } else {
        await p.evaluate(
            () =>
                new Promise((resolve, reject) => {
                    const f = document.createElement('iframe');
                    const timer = setTimeout(() => reject(Error('real WebGL globe not ready')), 30000);
                    const listen = async (e) => {
                        if (e.source !== f.contentWindow) return;
                        if (e.data?.type === 'globe-loaded') {
                            const q = document.createElement('canvas');
                            q.width = 64;
                            q.height = 32;
                            const albedo = await createImageBitmap(q),
                                water = await createImageBitmap(q);
                            f.contentWindow.postMessage(
                                {
                                    type: 'globe-world',
                                    cfg: { seed: 12, radius: 6371, day: 24, yearDays: 365, tilt: 23, moons: 'none' },
                                    albedo,
                                    water,
                                    themes: {},
                                    places: [],
                                    name: 'Synthetic'
                                },
                                location.origin,
                                [albedo, water]
                            );
                        } else if (e.data?.type === 'globe-ready' || e.data?.type === 'globe-error') {
                            clearTimeout(timer);
                            window.removeEventListener('message', listen);
                            if (e.data.type === 'globe-error') reject(Error('WebGL globe failed'));
                            else resolve();
                        }
                    };
                    window.addEventListener('message', listen);
                    f.src = '/engine/globe/globe.html';
                    document.body.append(f);
                })
        );
    }
    // Assert genuine action hook before advancing time, and read the real report after.
    await p.evaluate(() => PlanetDiagnostics.show());
    const start = await zip(p, 'real-start-' + code);
    const row = start.rows.find((r) => r.code === code);
    assert.ok(row, 'actual tool did not emit start');
    await p.locator('#diag-close').click();
    await p.evaluate(() => window.advanceHeartbeat(62));
    await p.evaluate(() => PlanetDiagnostics.show());
    const end = await zip(p, 'real-end-' + code);
    assert.ok(!end.rows.some((r) => r.operationId === row.operationId && r.code === 'WORKER_SLOW'));
}
async function overlap(p) {
    await clock(p);
    const [g, v] = await p.evaluate(() => {
        const g = PlanetDiagnostics.begin('GENERATION_STARTED');
        window.advanceHeartbeat(30);
        PlanetDiagnostics.log('GENERATION_PROGRESS', g, undefined, 5);
        const v = PlanetDiagnostics.begin('GLOBE_RUNNING');
        window.advanceHeartbeat(62);
        PlanetDiagnostics.log('GENERATION_READY', g);
        return [g, v];
    });
    await help(p);
    const r = (await zip(p, 'overlap')).rows;
    assert.equal(r.filter((e) => e.operationId === g && e.code === 'WORKER_SLOW').length, 1);
    assert.equal(r.filter((e) => e.operationId === g && e.code === 'STALL_RECOVERED').length, 1);
    assert.equal(r.filter((e) => e.operationId === v && e.code === 'WORKER_SLOW').length, 0);
}

let browser, origin;
(async () => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({
        channel: process.env.DIAG_BROWSER || 'msedge',
        headless: true,
        args: ['--enable-unsafe-swiftshader']
    });
    console.log('Edge', browser.version());
    await scenario('clean history cannot silently replace current healthy session', (p) => previousSession(p, false));
    await scenario('current error by default, manual history still exportable', (p) => previousSession(p, true));
    for (const code of ['GLOBE_RUNNING', 'STUDIO_STARTED', 'GENERATION_STARTED'])
        await scenario(code, (p) => operation(p, code));
    await scenario('generation alongside long-running foreground tool', overlap);
    // The compatibility overlay has the recorder and feedback UI, not PR #45's engine instrumentation.
    if (!process.env.DIAG_RECORDER_ONLY)
        for (const code of ['GLOBE_RUNNING', 'STUDIO_STARTED'])
            await scenario('actual tool: ' + code, (p) => realTool(p, code));
})()
    .catch((e) => {
        console.error(e);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (browser) await browser.close();
        server.closeAllConnections();
        server.close();
    });
