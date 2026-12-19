// Only run on an isolated local Python test server, never against a user data backend.
const { chromium } = require('playwright-core'),
    fs = require('fs'),
    assert = require('node:assert/strict');
const { parse } = require('../scripts/read-diagnostics.cjs');
(async () => {
    fs.mkdirSync('.local/diagnostics-review', { recursive: true });
    const b = await chromium.launch({
        channel: process.env.DIAG_BROWSER || 'msedge',
        headless: true,
        args: ['--enable-unsafe-swiftshader']
    });
    try {
        for (const enabled of [true, false]) {
            const c = await b.newContext({ acceptDownloads: true });
            const foreign = [];
            await c.route('**/*', (r) => {
                if (r.request().url().startsWith('http://127.0.0.1:18971/')) return r.continue();
                foreign.push(r.request().url().split(':')[0]);
                return r.abort();
            });
            const p = await c.newPage();
            p.on('pageerror', (e) => console.log(e.message.slice(0, 160)));
            await p.goto('http://127.0.0.1:18971/');
            await p.waitForFunction(() => document.querySelector('#engineState').classList.contains('on'), null, {
                timeout: 15000
            });
            console.log('Ready', enabled);
            const f = p.frames().find((f) => f.url().includes('/engine/index'));
            if (!enabled) {
                await p.locator('#home [data-diagnostics]').click();
                await p.click('#diag-pause');
                await p.click('#diag-close');
            }
            await f.evaluate(() => {
                const defaults = Config.defaults;
                Config.defaults = () => ({ ...defaults(), res: 1088 });
            });
            await p.click('[data-create=procedural]');
            await f.waitForSelector('#wizNext:visible', { timeout: 5000 });
            for (let i = 0; i < 20; i++) {
                const n = f.locator('#wizNext');
                if ((await n.innerText()) === '开始推演') break;
                await n.click({ timeout: 2500 });
            }
            console.log(await f.locator('#wizNext').innerText());
            await f.locator('.seedin').fill('660037932', { timeout: 3000 });
            const t = Date.now();
            await f.locator('#wizNext').click();
            await f.waitForFunction(() => window.app?.data?.stats, null, { timeout: 600000 });
            console.log(
                'Generation',
                enabled,
                Date.now() - t,
                await f.evaluate(() => [app.data.W, app.data.H, app.data.stats.countries, app.data.info.ms])
            );
            await p.waitForTimeout(2500);
            const metrics = await p.evaluate(async () => {
                const db = await new Promise((resolve) => {
                    const r = indexedDB.open('planet-diagnostics-v1');
                    r.onsuccess = () => resolve(r.result);
                });
                const [head, events] = await Promise.all(
                    ['sessions', 'events'].map(
                        (name) =>
                            new Promise((resolve) => {
                                const r = db.transaction(name).objectStore(name).getAll();
                                r.onsuccess = () => resolve(r.result[0]);
                            })
                    )
                );
                db.close();
                const start = performance.now();
                PlanetDiagnostics.show();
                const previewMs = performance.now() - start;
                const t = performance.now();
                document.querySelector('#diag-export').click();
                const exportMs = performance.now() - t;
                document.querySelector('#diag-close').click();
                return { logicalBytes: head?.size || 0, events: events?.length || 0, previewMs, exportMs };
            });
            console.log('metrics', enabled, metrics);
            await p.mouse.move(650, 320);
            await p.mouse.wheel(0, -240);
            if (enabled) {
                await p.screenshot({ path: '.local/map.png' });
                for (const mode of ['cancel', 'write', 'link', 'ok']) {
                    await f.evaluate((mode) => {
                        window.showSaveFilePicker = async () => {
                            if (mode === 'cancel') throw new DOMException('mock', 'AbortError');
                            const h = await (
                                await navigator.storage.getDirectory()
                            ).getFileHandle('TEST_TOKEN.planet.zip', { create: true });
                            if (mode === 'ok') return h;
                            return {
                                name: 'TEST_TOKEN',
                                createWritable: async () => {
                                    if (mode === 'write') throw new DOMException('TEST_TOKEN', 'QuotaExceededError');
                                    return h.createWritable();
                                }
                            };
                        };
                        document.querySelector('#menu [data-act=saveAs]').click();
                    }, mode);
                    await p.waitForTimeout(1700);
                    console.log('保存测试', mode);
                }
            }
            await f.evaluate(() => document.querySelector('#menu [data-diagnostics]').click());
            await p.waitForSelector('#diag-panel[open]');
            const d = p.waitForEvent('download');
            await p.click('#diag-export');
            const dl = await d;
            const file = '.local/diagnostics-review/world-' + enabled + '-' + dl.suggestedFilename();
            await dl.saveAs(file);
            const data = fs.readFileSync(file);
            const report = parse(data);
            fs.writeFileSync(
                file + '.txt',
                require('../scripts/read-diagnostics.cjs').describe(data, '.local/symbols')
            );
            assert.deepEqual(foreign, []);
            const raw = Object.values(require('fflate').unzipSync(data))
                .map((buf) => Buffer.from(buf).toString())
                .join('');
            assert.doesNotMatch(raw, /TEST_TOKEN|660037932/);
            if (enabled) {
                const failure = report.rows.find((r) => r.code === 'WORLD_LINK_PUT_FAILED');
                assert.ok(failure);
                const steps = report.rows.filter((r) => r.operationId === failure.operationId).map((r) => r.code);
                assert.deepEqual(steps, [
                    'WORLD_SAVE_STARTED',
                    'WORLD_ENCODING',
                    'WORLD_ENCODED',
                    'WORLD_PICK',
                    'WORLD_PERMISSION',
                    'WORLD_WRITE',
                    'WORLD_CLOSING',
                    'WORLD_WRITE_CLOSED',
                    'WORLD_LINK_PUT_FAILED',
                    'WORLD_REFRESH'
                ]);
                const cancel = report.rows.find((r) => r.code === 'WORLD_SAVE_CANCELLED');
                assert.ok(
                    cancel && !report.rows.some((r) => r.operationId === cancel.operationId && r.level === 'error')
                );
            }
            console.log(report.rows.map((x) => x.code).join(' '), foreign);
            if (enabled) {
                for (let code of [
                    'WORLD_LINKED',
                    'WORLD_SAVE_CANCELLED',
                    'WORLD_WRITE_FAILED',
                    'WORLD_LINK_PUT_FAILED',
                    'WORLD_REFRESH'
                ])
                    assert(
                        report.rows.some((r) => r.code === code),
                        code
                    );
            }
            await c.close();
        }
    } finally {
        await b.close();
    }
})();
