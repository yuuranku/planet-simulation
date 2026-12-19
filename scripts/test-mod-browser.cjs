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
            const storageStart = await evaluate('(async()=> (await navigator.storage.estimate()).usage)()');
            const paths = ['shell', 'engine', 'world', 'city', 'town', 'export', 'editor', 'save', 'image', 'analysis'];
            const files = paths.map((name) => ({ op: 'add', target: 'mods/test/' + name + '.js', file: name + '.js' }));
            const entries = paths.map((context, i) => ({ context, phase: 'ready', path: files[i].target }));
            const payload = Object.fromEntries(
                paths.map((name) => [
                    name + '.js',
                    name === 'world'
                        ? "PlanetMods.on('geography',({P,cfg})=>{cfg.systemState.land=P.W;});PlanetMods.on('history.stage',({year,cfg})=>{cfg.systemState.lastYear=year;});"
                        : name === 'engine'
                          ? "PlanetMods.on('config',({cfg})=>{cfg.endYear=5300;cfg.systemState.ok=true;});globalThis.loaded=true;PlanetMods.registerLayer('fixture',({ctx})=>{globalThis.drawCount=(globalThis.drawCount||0)+1;ctx.fillRect(1,1,2,2)});"
                          : name === 'shell'
                            ? 'globalThis.loaded=true;'
                            : 'postMessage({loaded:PlanetMods.key});'
                ])
            );

            payload['engine.js'] += `
                PlanetMods.on('export.draw',({ctx,output,width,height,state})=>{
                    if(output!=='png'||state.systemResult?.project?.final!==260)return;
                    globalThis.exportCalls=(globalThis.exportCalls||0)+1;
                    ctx.fillStyle='#4b19da';
                    ctx.fillRect(0,0,4,4);
                    ctx.fillRect(width-4,height-4,4,4);
                });
            `;
            payload['world.js'] += `
                // Synthetic reclamation project. Turn a shallow marine cell into land before climate and rivers.
                PlanetMods.on('terrain',({P,cfg})=>{
                    const w=P.W;
                    for(let y=Math.floor(P.H/3)*2;y<P.H-4;y+=2) {
                        for(let x=2;x<w-4;x+=2) {
                            const i=y*w+x;
                            const cells=[i,i+1,i+w,i+w+1];
                            if(!cells.every(j=>P.elev[j]<=0&&P.elev[j]>-1000)) continue;
                            cfg.systemState.project={cell:i,previous:P.elev[i],societyCell:y/2*(w/2)+x/2};
                            for(const j of cells) P.elev[j]=120;
                            return;
                        }
                    }
                    throw Error('no site');
                });
                PlanetMods.on('geography',({P,Cl,Hy,cfg})=>{
                    const p=cfg.systemState.project;
                    p.height=P.elev[p.cell];
                    p.dry=!Hy.lake[p.cell];
                    p.temperature=Cl.Tann[p.cell];
                });
                PlanetMods.on('history.terrain',({year,cfg,rebuild,terrain,owner,human,regions})=>{
                    const p=cfg.systemState.project;
                    if(year<3000||p.year!==undefined) return;
                    p.year=year;
                    const previous=owner.slice();
                    const oldFlow=terrain.Hy.down;
                    const oldSoil=Soil.of(terrain);
                    try { rebuild(elev=>{elev[p.cell]=NaN;}); }
                    catch (e) {p.badEditRejected=terrain.P.elev[p.cell]===120 && terrain.Hy.down===oldFlow;}
                    const census=Array.from({length:regions.cells.length-1},(_,i)=>human.total(i+1));
                    p.noChange=rebuild(()=>{});
                    p.changed=rebuild(elev=>{
                        for(const j of [p.cell,p.cell+1,p.cell+terrain.P.W,p.cell+terrain.P.W+1]) elev[j]+=140;
                    });
                    p.newFlow=oldFlow!==terrain.Hy.down;
                    p.newSoil=oldSoil!==Soil.of(terrain);
                    p.newTemp=terrain.Cl.Tann[p.cell];
                    p.preserved=previous.every((value,i)=>value===owner[i])&&census.every((value,i)=>value===human.total(i+1));
                    p.after=terrain.P.elev[p.cell];
                });
                PlanetMods.on('history.complete',({Cv,cfg,P})=>{
                    cfg.systemState.project.final=P.elev[cfg.systemState.project.cell];
                    const p=cfg.systemState.project;
                    p.land=!!Cv.land[p.societyCell];
                });
            `;
            payload['city.js'] += `
                PlanetMods.on('city.plan', ({generated, cityPlan}) => {
                    const factor = [1,0.8,0.6][generated.culture.civilizationId % 3];
                    for (const b of cityPlan.buildings) {
                        const center = b.points[0];
                        b.points = b.points.map(p => ({
                            column:center.column+(p.column-center.column)*factor,
                            row:center.row+(p.row-center.row)*factor
                        }));
                    }
                });
            `;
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
                const cache = await caches.open('planet-code-v1');
                const req = (await cache.keys()).find((r) => r.url.includes('/package-'));
                const bytes = await (await cache.match(req)).arrayBuffer();
                await cache.put(req, new Response('damaged'));
                const status = () => document.getElementById('status').textContent;
                click('exportSet');
                for (let i = 0; i < 100 && !status().includes('摘要不符'); i++) await pause();
                if (!status().includes('摘要不符')) throw Error('已损坏的安装包仍可导出');
                const retry = new DataTransfer();
                retry.items.add(new File([blob], 'restore.planetmods'));
                input.files = retry.files;
                input.dispatchEvent(new Event('change'));
                for (let i = 0; i < 100 && !status().includes('已还原'); i++) await pause();
                const restored = await (await cache.match(req)).arrayBuffer();
                if (restored.byteLength !== bytes.byteLength || (await ModLayer.hash(restored)) !== (await ModLayer.hash(bytes)))
                    throw Error('完整组合未修复损坏的本地安装包 ' + status() + ' ' + restored.byteLength);
                return status();
            };
            assert.match(await evaluate('(' + roundTrip.toString() + ')()'), /已还原 1/);
            console.log('PASS · 组合导出、移除、重新导入、损坏拒绝与修复');
            const firstLaunch = Date.now();
            await evaluate("document.getElementById('launch').click()");
            for (let i = 0; i < 180; i++) {
                await sleep(500);
                if (await evaluate("location.pathname.includes('/__mods/')")) break;
            }
            await sleep(6000);
            console.log(
                '首次启动至页面加载完成 ms',
                (await evaluate(
                    'performance.timeOrigin + performance.getEntriesByType("navigation")[0].loadEventEnd'
                )) - firstLaunch
            );
            console.log(
                '存储增量 bytes',
                (await evaluate('(async()=> (await navigator.storage.estimate()).usage)()')) - storageStart
            );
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
            const cityProbe = async ({ recipe, context }) => {
                const worker = new Worker('engine/citygen/assets/city-worker.js');
                try {
                    const run = (id) =>
                        new Promise((ok, no) => {
                            const timer = setTimeout(() => no(Error('city timeout')), 60000);
                            worker.onerror = (e) => no(Error(e.message));
                            worker.onmessage = ({ data }) => {
                                if (data.id !== id) return;
                                clearTimeout(timer);
                                if (data.error) return no(Error(data.error));
                                const buildings = data.cityPlan.buildings;
                                const pts = buildings[0].points;
                                ok([
                                    buildings.length,
                                    Math.hypot(pts[1].row - pts[0].row, pts[1].column - pts[0].column)
                                ]);
                            };
                            recipe.culture.civilizationId = id;
                            worker.postMessage({ id, recipe, siteContext: context, seed: 42 });
                        });
                    return [await run(6), await run(7), await run(8), await run(7)];
                } finally {
                    worker.terminate();
                }
            };
            const cities = await evaluate(
                '(' + cityProbe.toString() + ')(' + JSON.stringify(require('../tests/mod-city-input.cjs')()) + ')'
            );
            console.log('City geometry', cities);
            assert.deepEqual(cities[1], cities[3]);
            assert.ok(cities[0][1] > cities[1][1] && cities[1][1] > cities[2][1]);
            let initial;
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
                        const toast = g.document.querySelector('#toast');
                        if (toast && !toast.hidden && /失败|错误|异常|工程将淹没|不可用/.test(toast.textContent))
                            throw Error(toast.textContent);
                        if (g.app._lastSaveSucceeded && g.drawCount > 0)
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
                const startWorld = Date.now();
                const world = await evaluate('(' + create.toString() + ')()');
                console.log('创建至保存且完成首绘 ms', Date.now() - startWorld);
                initial = world.state;
                console.log(world);
                const backup = async () => {
                    const g = document.querySelector('#engine').contentWindow;
                    const rec = g.app.recordOf(g.Config.encode(g.app.state));
                    const state = structuredClone(rec.state);
                    await g.PlanetMods.writeAsset(state, 'test.world', 'grid', new g.Uint8Array([1, 2, 3, 4]));
                    const blob = await g.WorldPackage.encode(
                        { ...rec, state, people: [], markers: [], customLabels: [], names: {}, exported: Date.now() },
                        g.WorldAssets,
                        null
                    );
                    await g.WorldAssets.del(state.codeAssets['test.world/grid'].hash);
                    const restored = await g.WorldPackage.decode(blob, {
                        engineVersion: g.Config.VERSION,
                        rulesVersion: g.HumanRules.VERSION,
                        assets: g.WorldAssets,
                        validateState: g.Config.validateState,
                        validatePeople: () => {}
                    });
                    const grid = await g.PlanetMods.readAsset(restored.state, 'test.world', 'grid');
                    if (!grid || new Uint8Array(await grid.arrayBuffer()).join() !== '1,2,3,4')
                        throw Error('资源恢复失败');
                    return { mount: restored.state.codeMount, state: restored.state.systemResult, draws: g.drawCount };
                };
                const saved = await evaluate('(' + backup.toString() + ')()');
                assert.deepEqual(saved.state, initial);
                assert.equal(saved.mount, result.key);
                assert.ok(saved.draws > 0);
                console.log('PASS · 世界 ZIP 编解码与地图图层', saved.draws);
                assert.equal(result.key, world.key);
                assert.equal(world.state.land, 1088);
                const project = world.state.project;
                assert.ok(
                    project.previous <= 0 &&
                        project.height === 120 &&
                        project.dry &&
                        Number.isFinite(project.temperature) &&
                        project.land &&
                        project.noChange === 0 &&
                        project.year >= 3000 &&
                        project.year < 5300 &&
                        project.changed === 4 &&
                        project.after === 260 &&
                        project.final === 260 &&
                        project.badEditRejected &&
                        project.newSoil &&
                        Number.isFinite(project.newTemp) &&
                        project.newFlow &&
                        project.preserved
                );
                assert.equal(world.state.lastYear, 5300);
                assert.deepEqual(world.state, world.record);
                assert.ok(world.state.cap > world.state.baseCap && world.state.suitable > 0 && world.state.other > 0);
                const zoom = async () => {
                    const g = document.querySelector('#engine').contentWindow;
                    const map = g.app.map;
                    const before = g.drawCount;
                    const times = [];
                    let peak = 0;
                    const previous = map.zoomRel();
                    let last = performance.now();
                    for (let i = 0; i < 90; i++) {
                        if (i % 9 === 0) map.zoomAt(map.vw / 2, map.vh / 2, i % 18 === 0 ? 1.6 : 1 / 1.6, 120);
                        await new Promise((r) => requestAnimationFrame(r));
                        const now = performance.now();
                        times.push(now - last);
                        last = now;
                        peak = Math.max(peak, performance.memory?.usedJSHeapSize || 0);
                    }
                    times.sort((a, b) => a - b);
                    return {
                        draws: g.drawCount - before,
                        previous,
                        end: map.zoomRel(),
                        p50: times[45],
                        p95: times[85],
                        over50: times.filter((x) => x > 50).length,
                        peakHeap: peak
                    };
                };
                const metrics = await evaluate('(' + zoom.toString() + ')()');
                console.log('缩放 90 帧', metrics);
                assert.ok(metrics.draws > 0);
                const exportMap = async () => {
                    const g = document.querySelector('#engine').contentWindow;
                    const link = g.HTMLAnchorElement.prototype;
                    const old = link.click;
                    let captured;
                    try {
                        link.click = function () {
                            if (this.download.endsWith('.png')) captured = g.fetch(this.href).then((r) => r.blob());
                        };
                        g.ExportStudio.open();
                        const s = g.ExportStudio._state();
                        s.tab = 'topics';
                        s.topics.picked = new g.Set(['terrain']);
                        s.topics.m = 2;
                        s.topics.format = 'png';
                        const begin = performance.now();
                        g.document.querySelector('[data-xp="go"]').click();
                        for (let i = 0; i < 600 && !captured; i++) await new Promise((r) => setTimeout(r, 100));
                        if (!captured)
                            throw Error('export timeout ' + g.document.querySelector('.xp-status').textContent);
                        const blob = await captured;
                        const ms = performance.now() - begin;
                        const img = await createImageBitmap(blob);
                        const c = document.createElement('canvas');
                        c.width = 2;
                        c.height = 1;
                        const ctx = c.getContext('2d');
                        ctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
                        ctx.drawImage(img, img.width - 1, img.height - 1, 1, 1, 1, 0, 1, 1);
                        const result = {
                            ms,
                            width: img.width,
                            height: img.height,
                            bytes: blob.size,
                            calls: g.exportCalls,
                            pixels: [...ctx.getImageData(0, 0, 2, 1).data]
                        };
                        img.close();
                        return result;
                    } finally {
                        link.click = old;
                        g.document.querySelector('[data-xp="close"]')?.click();
                    }
                };
                const exported = await evaluate('(' + exportMap.toString() + ')()');
                console.log('PNG', exported);
                assert.equal(exported.width, 2176);
                assert.ok(exported.calls > 1);
                assert.deepEqual(exported.pixels, [75, 25, 218, 255, 75, 25, 218, 255]);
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
            console.log('离线重载 ms', await evaluate('performance.getEntriesByType("navigation")[0].loadEventEnd'));
            await send('Network.emulateNetworkConditions', {
                offline: false,
                latency: 0,
                downloadThroughput: -1,
                uploadThroughput: -1
            });
            await send('Page.navigate', { url: root + 'index.html' });
            await sleep(4500);
            assert.equal(await evaluate('!!window.PlanetMods||!!window.replaced'), false);
            if (initial) {
                const open = await evaluate(`(()=>{
                    const g=document.querySelector('#engine').contentWindow;
                    g.confirm=()=>true;
                    const record=g.WorldStore.list().find(r=>r.state?.codeMount);
                    return g.app.openWorldKey(record.key,{});
                })()`);
                assert.equal(open, true);
                await sleep(6000);
                assert.equal(await evaluate('window.PlanetMods?.key'), result.key);
                const reopened = await evaluate(`(async()=>{
                    const g=document.querySelector('#engine').contentWindow;
                    for(let i=0;i<800;i++){
                        if(g.app?.data && g.drawCount) return g.app.state.systemResult;
                        await new Promise(r=>setTimeout(r,500));
                    }
                    throw Error(g.document.body.innerText.slice(-400));
                })()`);
                assert.deepEqual(reopened, initial);
                console.log('PASS · 从原版打开模组存档，切换组合并重现计算结果');
            }
            await evaluate(`(async()=>{
                const cache=await caches.open('planet-code-v1');
                await cache.put(PlanetMods.resolveAsset('../blob-'+'0'.repeat(64)),new Response('incomplete'));
            })()`);
            await send('Page.navigate', { url: root + 'mods.html' });
            await sleep(1500);
            assert.equal(
                await evaluate(
                    `(async()=>!!await (await caches.open('planet-code-v1')).match('__mods/blob-'+'0'.repeat(64)))()`
                ),
                false
            );
            console.log('PASS · 回收未完成安装遗留的内容块');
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
            // Damage only this temporary profile's mounted entry. Stock pages must still be reachable.
            await evaluate(`(async()=>{
                const key=PlanetMods.key;
                const lock=JSON.parse(localStorage.getItem('planet-code-'+key));
                const digest=lock.files.find(([path])=>path==='index.html')[1];
                const cache=await caches.open('planet-code-v1');
                await cache.put(PlanetMods.resolveAsset('../blob-'+digest),new Response('broken'));
                return true;
            })()`);
            await send('Page.reload');
            await sleep(2500);
            assert.ok(await evaluate("location.pathname.endsWith('/mods.html')&&location.hash==='#recover'"));
            await evaluate("window.confirm=()=>true;document.getElementById('launch').click()");
            for (let i = 0; i < 180; i++) {
                await sleep(500);
                if (await evaluate('!!window.PlanetMods')) break;
            }
            assert.equal(await evaluate('window.PlanetMods?.key'), result.key);
            console.log('PASS · 入口损坏自动进入救援页，重新启用恢复原组合');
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
