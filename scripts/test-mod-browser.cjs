'use strict';
// Real game shell smoke test (headless Chrome via CDP) against the built site/ tree.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { spawn } = require('node:child_process');
const REPO = path.resolve(__dirname, '..');
const SITE = path.join(REPO, 'site');
const assert = require('node:assert/strict');
const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json'
};
const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(SITE, p));
    if (!file.startsWith(path.normalize(SITE) + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
    }
    fs.readFile(file, (err, data) => {
        if (err) {
            res.writeHead(404, { 'content-type': 'text/plain' });
            res.end('not found');
            return;
        }
        res.writeHead(200, {
            'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
            'cache-control': 'no-store'
        });
        res.end(data);
    });
});
(async () => {
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const port = server.address().port;
    const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-shell-'));
    let dbg = 0;
    const proc = spawn(
        chrome,
        [
            '--headless=new',
            '--remote-debugging-port=' + dbg,
            '--user-data-dir=' + profile,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-extensions',
            '--disable-gpu',
            '--window-size=1366,900',
            'about:blank'
        ],
        { stdio: 'ignore', windowsHide: true }
    );
    try {
        let target = null;
        for (let i = 0; i < 80 && !target; i++) {
            await new Promise((ok) => setTimeout(ok, 250));
            try {
                dbg = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
                const list = await fetch('http://127.0.0.1:' + dbg + '/json/list').then((r) => r.json());
                target = list.find((t) => t.type === 'page');
            } catch {
                /* retry */
            }
        }
        if (!target) throw new Error('no CDP target');
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((ok, no) => {
            ws.onopen = ok;
            ws.onerror = no;
        });
        let id = 0;
        const pending = new Map();
        const errors = [];
        const logs = [];
        ws.onmessage = (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.id && pending.has(msg.id)) {
                const { ok, no } = pending.get(msg.id);
                pending.delete(msg.id);
                msg.error ? no(new Error(JSON.stringify(msg.error))) : ok(msg.result);
                return;
            }
            if (msg.method === 'Runtime.exceptionThrown')
                errors.push(
                    msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || '')
                );
            if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
                logs.push(msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
        };
        const send = (method, params = {}) =>
            new Promise((ok, no) => {
                const mid = ++id;
                pending.set(mid, { ok, no });
                ws.send(JSON.stringify({ id: mid, method, params }));
            });
        const evaluate = async (expression) => {
            const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
            if (r.exceptionDetails)
                throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
            return r.result.value;
        };
        await send('Runtime.enable');
        await send('Page.enable');
        await (async function () {
            const root = 'http://127.0.0.1:' + port + '/';
            await send('Page.navigate', { url: root + 'mods.html' });
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            await sleep(1600);
            const paths = ['shell', 'engine', 'world', 'city', 'town', 'export', 'editor', 'save', 'image', 'analysis'];
            const files = paths.map((name) => ({ op: 'add', target: 'mods/test/' + name + '.js', file: name + '.js' }));
            const entries = paths.map((context, i) => ({ context, phase: 'ready', path: files[i].target }));
            const payload = Object.fromEntries(
                paths.map((name) => [
                    name + '.js',
                    name === 'world'
                        ? "PlanetMods.on('geography',({P,cfg})=>{cfg.systemState.land=P.W;});PlanetMods.on('history.stage',({year,cfg})=>{cfg.systemState.lastYear=year;});"
                        : name === 'engine'
                          ? "PlanetMods.on('config',({cfg})=>{cfg.endYear=5300;cfg.systemState.ok=true;});globalThis.loaded=true;"
                          : name === 'shell'
                            ? 'globalThis.loaded=true;'
                            : 'postMessage({loaded:PlanetMods.key});'
                ])
            );

            const catalog = require('../site/mod-catalog.json');
            const data = (name) => fs.readFileSync(path.join(SITE, name));
            const replace = (target, bytes) => {
                const file = 'asset-' + files.length;
                files.push({ op: 'replace', file, target, baseSha256: catalog.files[target] });
                payload[file] = bytes;
            };
            // Exercise replacement of an internal formula without a host-side parameter.
            const society = data('engine/core/society.js').toString('utf8');
            assert.ok(society.includes('total += support[i];'));
            replace(
                'engine/core/society.js',
                Buffer.from(
                    society
                        .replace(
                            'total += support[i];',
                            `
                if (support[i] > 0 && T[i] > 0 && Pr[i] > 300) {
                    cfg.systemState.suitable = (cfg.systemState.suitable || 0) + 1;
                    cfg.systemState.gain = (cfg.systemState.gain || 0) + support[i] * 0.1;
                    support[i] *= 1.1;
                } else cfg.systemState.other = (cfg.systemState.other || 0) + 1;
                total += support[i];`
                        )
                        .replace(
                            'const popTotal = (popMin + popMax) / 2;',
                            `
                cfg.systemState.cap = capMax;
                cfg.systemState.baseCap = Math.ceil((total - cfg.systemState.gain) * idealDensity * 1.25 * (cfg.capacityBaseline ?? 1));
                const popTotal = (popMin + popMax) / 2;`
                        )
                )
            );
            replace('app/site.css', Buffer.concat([data('app/site.css'), Buffer.from('\n:root{--mod-test:ok}')]));
            replace(
                'entry-init.js',
                Buffer.concat([data('entry-init.js'), Buffer.from('\nglobalThis.replaced=true;')])
            );
            replace('engine/app/compo-ancient.png', data('engine/app/compo-magic.png'));
            replace('app/fonts/hei/atlas-hei-400-1.woff2', data('app/fonts/hei/atlas-hei-400-2.woff2'));
            const wasm = data('engine/app/terrain-analysis.wasm');
            replace('engine/app/terrain-analysis.wasm', Buffer.concat([wasm, Buffer.from([0, 2, 1, 97])]));
            files.push({ op: 'add', target: 'mods/test/audio.wav', file: 'audio.wav' });
            payload['audio.wav'] = Buffer.from(
                '524946462600000057415645666d74201000000001000100401f0000401f00000100080064617461020000008080',
                'hex'
            );
            const zip = require('./mod-zip.cjs').makeZip({
                'mod.json': JSON.stringify({
                    schema: 3,
                    apiVersion: '2.0.0',
                    name: 'test',
                    version: '1.0.0',
                    gameVersions: [catalog.game],
                    id: 'test.world',
                    files,
                    entries
                }),
                ...payload
            });
            await evaluate(
                "window.confirm=()=>true;let dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('" +
                    zip.toString('base64') +
                    "'),c=>c.charCodeAt(0))],'mod.zip'));const inp=document.querySelector('input');inp.files=dt.files;inp.dispatchEvent(new Event('change'));true"
            );
            for (let i = 0; i < 80 && !(await evaluate("!!document.querySelector('article button')")); i++)
                await sleep(100);
            const roundTrip = async () => {
                const pause = () => new Promise((r) => setTimeout(r, 50));
                const click = (id) => document.getElementById(id).click();
                const toggle = () => document.querySelector('article button').click();
                toggle();
                await pause();
                const original = HTMLAnchorElement.prototype.click;
                let exported;
                HTMLAnchorElement.prototype.click = function () {
                    exported = fetch(this.href).then((r) => r.blob());
                };
                click('exportSet');
                for (let i = 0; i < 100 && !exported; i++) await pause();
                HTMLAnchorElement.prototype.click = original;
                if (!exported) throw Error('组合导出超时');
                const blob = await exported;
                toggle();
                await pause();
                document.querySelectorAll('article button')[1].click();
                for (let i = 0; i < 100 && document.querySelector('article'); i++) await pause();
                if (document.querySelector('article')) throw Error('移除失败');
                const files = new DataTransfer();
                files.items.add(new File([blob], 'test.planetmods'));
                const input = document.querySelector('input');
                input.files = files.files;
                input.dispatchEvent(new Event('change'));
                for (let i = 0; i < 100 && !document.querySelector('article'); i++) await pause();
                return document.getElementById('status').textContent;
            };
            assert.match(await evaluate('(' + roundTrip.toString() + ')()'), /已还原 1/);
            console.log('PASS · 组合导出、移除、重新导入');
            await evaluate("document.getElementById('launch').click()");
            for (let i = 0; i < 180; i++) {
                await sleep(500);
                if (await evaluate("location.pathname.includes('/__mods/')")) break;
            }
            await sleep(6000);
            const probe = async () => {
                const g = document.querySelector('#engine').contentWindow;
                const load = async (p) => {
                    const r = await fetch(p);
                    if (!r.ok) throw Error(p);
                    return r;
                };
                const png = await createImageBitmap(await (await load('engine/app/compo-ancient.png')).blob());
                const font = await new FontFace('probe', 'url(app/fonts/hei/atlas-hei-400-1.woff2)').load();
                const sound = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(
                    await (await load('mods/test/audio.wav')).arrayBuffer()
                );
                const binary = await WebAssembly.compileStreaming(load('engine/app/terrain-analysis.wasm'));
                const threads = await Promise.all(
                    [
                        'citygen/assets/city-worker',
                        'town/town-worker',
                        'app/export-worker',
                        'app/creation-coast-worker',
                        'app/creation-save-worker',
                        'app/image-import-worker',
                        'app/creation-analysis-worker'
                    ].map(
                        (p) =>
                            new Promise((ok, no) => {
                                const w = new Worker('engine/' + p + '.js');
                                const t = setTimeout(() => {
                                    w.terminate();
                                    no(Error('timeout ' + p));
                                }, 15000);
                                w.onmessage = (e) => {
                                    if (e.data.loaded) {
                                        clearTimeout(t);
                                        w.terminate();
                                        ok(e.data.loaded);
                                    }
                                };
                                w.onerror = (e) => no(Error(p + ': ' + e.message));
                            })
                    )
                );
                return {
                    key: PlanetMods.key,
                    loaded: loaded && g.loaded && replaced && g.PlanetMods.key === PlanetMods.key,
                    year: g.Config.toCfg(g.Config.defaults()).endYear,
                    threads: threads.filter((x) => x === PlanetMods.key).length,
                    css: getComputedStyle(document.documentElement).getPropertyValue('--mod-test').trim(),
                    assets:
                        font.status === 'loaded' &&
                        png.width > 0 &&
                        sound.length > 0 &&
                        WebAssembly.Module.customSections(binary, 'a').length > 0
                };
            };
            const result = await evaluate('(' + probe.toString() + ')()');
            console.log(result);
            assert.ok(
                result.loaded && result.assets && result.threads === 7 && result.year === 5300 && result.css === 'ok'
            );
            if (process.argv.includes('world')) {
                const create = async () => {
                    const g = document.querySelector('#engine').contentWindow;
                    g.Wizard.open = (s, c) => {
                        s.res = 1088;
                        s.seed = 251021;
                        c(s);
                    };
                    g.document.querySelector('#homeCreate').click();
                    for (let i = 0; i < 800; i++) {
                        await new Promise((r) => setTimeout(r, 500));
                        if (g.app._lastSaveSucceeded)
                            return {
                                key: g.app.state.codeMount,
                                state: g.app.state.systemResult,
                                record: g.WorldStore.list().find(
                                    (r) => !r.builtin && r.key === g.Config.encode(g.app.state)
                                )?.state?.systemResult
                            };
                    }
                    throw Error(g.document.body.innerText.slice(-300));
                };
                const world = await evaluate('(' + create.toString() + ')()');
                console.log(world);
                assert.equal(result.key, world.key);
                assert.equal(world.state.land, 1088);
                assert.equal(world.state.lastYear, 5300);
                assert.deepEqual(world.state, world.record);
                assert.ok(world.state.cap > world.state.baseCap && world.state.suitable > 0 && world.state.other > 0);
                const earth = await evaluate(`(() => {
                    const g = document.querySelector('#engine').contentWindow;
                    const stock = g.BuiltinEarth.state();
                    const key = g.Config.encode(stock);
                    const modded = g.Config.encode({...stock,codeMount:PlanetMods.key});
                    return !stock.codeMount && key === g.BuiltinEarth.record.key && key !== modded && modded.includes(PlanetMods.key);
                })()`);
                assert.ok(earth);
                console.log('PASS · 承载公式、适生条件与地球存档键隔离');
            }
            await send('Network.enable');
            await send('Network.emulateNetworkConditions', {
                offline: true,
                latency: 0,
                downloadThroughput: -1,
                uploadThroughput: -1
            });
            await send('Page.reload');
            await sleep(6000);
            assert.equal(await evaluate('window.PlanetMods?.key'), result.key);
            await send('Network.emulateNetworkConditions', {
                offline: false,
                latency: 0,
                downloadThroughput: -1,
                uploadThroughput: -1
            });
            await send('Page.navigate', { url: root + 'index.html' });
            await sleep(4500);
            assert.equal(await evaluate('!!window.PlanetMods||!!window.replaced'), false);
            await send('Page.navigate', { url: root + 'mods.html' });
            await sleep(1500);
            await evaluate("window.confirm=()=>true;document.querySelector('#history button').click()");
            await sleep(6000);
            assert.equal(await evaluate('window.PlanetMods?.key'), result.key);
            if (process.argv.includes('world')) {
                const restored = await evaluate(
                    `document.querySelector('#engine').contentWindow.WorldStore.list().find(r=>r.state?.codeMount===PlanetMods.key)?.state.systemResult`
                );
                assert.ok(restored?.cap > restored?.baseCap && restored.lastYear === 5300);
                console.log('PASS · 原版回到原组合后重读保存结果');
            }
            assert.deepEqual(errors, []);
            assert.deepEqual(logs, []);
            console.log('PASS · 组合、资源、线程、离线重载与原版回切');
        })();
        ws.close();
    } finally {
        proc.kill();
        server.close();
    }
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
