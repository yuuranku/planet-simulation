'use strict';
// Real game shell smoke test (headless Chrome via CDP) against the built site/ tree.
const fs = require('node:fs');
const path = require('node:path');

const os = require('node:os');
const { spawn } = require('node:child_process');
const SITE = path.resolve(__dirname, '../site');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-browser-'));
const binary = path.join(temp, process.platform === 'win32' ? 'planet.exe' : 'planet');
const chrome =
    process.env.CHROME_BIN ||
    (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
(async () => {
    if (!globalThis.WebSocket) throw Error('浏览器集成测试需 Node 22 或更新版本');
    require('node:child_process').execFileSync('go', ['build', '-o', binary, './server-go'], {
        cwd: path.dirname(SITE)
    });
    const port = 18995;
    const probe = require('node:net').createServer();
    await new Promise((ok, no) => {
        probe.once('error', no);
        probe.listen(port, '127.0.0.1', ok);
    });
    await new Promise((ok) => probe.close(ok));
    fs.writeFileSync(path.join(temp, '本机端口.txt'), String(port));
    const server = spawn(binary, ['-site', SITE, '-no-browser', '-data-dir', path.join(temp, 'data')], {
        cwd: temp,
        stdio: 'ignore'
    });
    try {
        for (let i = 0; i < 100; i++) {
            await new Promise((r) => setTimeout(r, 100));
            if (server.exitCode !== null) throw Error('isolated server failed');
            if (fs.readFileSync(path.join(temp, '本机端口.txt'), 'utf8') !== String(port))
                throw Error('test port unavailable');
            if (
                await fetch('http://127.0.0.1:' + port + '/').then(
                    (r) => r.ok,
                    () => false
                )
            )
                break;
            if (i === 99) throw Error('Go server timeout');
        }
        const profile = path.join(temp, 'profile');
        let dbg;
        const proc = spawn(
            chrome,
            [
                '--headless=new',
                '--remote-debugging-port=0',
                '--user-data-dir=' + profile,
                '--no-first-run',
                '--no-default-browser-check',
                '--disable-extensions',
                '--disable-popup-blocking',
                '--disable-gpu',
                '--window-size=1366,900',
                'about:blank'
            ],
            { stdio: 'ignore' }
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
                        msg.params.exceptionDetails.text +
                            ' ' +
                            (msg.params.exceptionDetails.exception?.description || '')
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
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const until = async (expr, attempts = 120) => {
                for (let i = 0; i < attempts; i++) {
                    try {
                        if (await evaluate(expr)) return;
                    } catch {}
                    await wait(160);
                }
                throw Error('timeout ' + expr);
            };
            async function click(selector) {
                const p = await evaluate(
                    `(()=>{const b=document.querySelector('${selector}');const r=b.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:b.contains(document.elementFromPoint(x,y))}})()`
                );
                if (!p.hit) throw Error('button obscured ' + selector);
                for (const type of ['mousePressed', 'mouseReleased'])
                    await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
            }
            try {
                await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/index.html' });
                await until('document.querySelector("#openNativeMods")');
                await click('#openNativeMods');
                await until("document.querySelector('#engine').contentWindow.ModLaunch");
                const { zipSync, strToU8 } = require('fflate');
                const entries = ['shell', 'engine', 'globe', 'world', 'city', 'town', 'export'].map((context) => ({
                    context,
                    path: 'run.js'
                }));
                const css = 'app/home.css';
                const catalog = JSON.parse(fs.readFileSync(path.join(SITE, 'mod-catalog.json')));
                const date = 'engine/core/history/date.js';
                const original = fs.readFileSync(path.join(SITE, date), 'utf8');
                const first = original.replace('第 ', '公历 ');
                const second = original.replace('同月', '当月');
                const expectedDate = first.replace('同月', '当月');
                if (first === original || second === original) throw Error('date sample no longer matches');
                const rule = { target: date, baseSha256: catalog.files[date].sha256 };
                const other = zipSync({
                    'mod.json': strToU8(JSON.stringify({
                        schema: 3,
                        apiVersion: '3.0.0',
                        id: 'sample.month',
                        name: 'Month',
                        version: '1.0.0',
                        gameVersions: ['1.8.0.1'],
                        replace: [rule]
                    })),
                    ['override/' + date]: strToU8(second)
                });
                const firstPack = zipSync({
                    'mod.json': strToU8(
                        JSON.stringify({
                            schema: 3,
                            apiVersion: '3.0.0',
                            id: 'sample',
                            version: '1.0.0',
                            name: 'Demo',
                            gameVersions: ['1.8.0.1'],
                            add: ['run.js', 'data.txt'],
                            entries,
                            replace: [{ target: css, baseSha256: catalog.files[css].sha256 }, rule]
                        })
                    ),
                    ['override/' + date]: strToU8(first),
                    'override/app/home.css': strToU8(
                        fs.readFileSync(path.join(SITE, css), 'utf8') + '\n:root{--overlay-test:passed;}'
                    ),
                    'add/run.js': strToU8(
                        'if(self.document&&localStorage.getItem("testBroken"))throw Error("test-entry-failure");self.smoked=PlanetMods.resolveAsset("sample","data.txt");if(!self.document)postMessage("smoke-ok")'
                    ),
                    'add/data.txt': strToU8('yes')
                });
                await until("document.querySelector('#modCenter')?.open");
                if (await evaluate(`document.querySelector('#engine').contentWindow.performance.getEntriesByType('resource')
                    .some(item=>item.name.includes('mod-compat-worker.js'))`)) throw Error('eager compatibility worker');
                for (const pack of [firstPack, other]) await evaluate(
                    `(async()=>{const f=document.querySelector('#engine').contentWindow;window.confirm=f.confirm=()=>true;const file=document.querySelector('#modCenter [type=file]');const data=new DataTransfer();data.items.add(new File([new Uint8Array([${pack}])],'test.zip',{type:'application/zip'}));file.files=data.files;await file.onchange();const action=[...document.querySelectorAll('#modCenter article button')].find(b=>b.innerText==='加入'||b.innerText==='启用');if(!action)throw Error(document.querySelector('#modCenter footer').textContent);action.click();})()`
                );
                console.log('ui', await evaluate("document.querySelector('#mcStatus').innerText"));
                await click('#mcStart');
                await until("document.querySelector('.mod-launch-review[open] textarea')?.value.includes('run.js')");
                if (!(await evaluate("document.querySelector('.mod-launch-review textarea').value.includes('自动合成')")))
                    throw Error('missing merged contributors');
                await click('.mod-launch-review button:last-child');
                await wait(1100);
                console.log('after', await evaluate("document.querySelector('#modCenter footer')?.textContent"));
                await until('window.smoked');
                await until(`getComputedStyle(document.documentElement).getPropertyValue('--overlay-test')==='passed'`);
                console.log('css replacement ok');
                if ((await evaluate(`fetch("${date}").then(r=>r.text())`)) !== expectedDate)
                    throw Error('mounted JS differs from the two original edits');
                console.log('code merge and mounted bytes ok');
                console.log('shell', await evaluate('fetch(smoked).then(r=>r.text())'));
                await evaluate("document.querySelector('#openNativeMods').click()");
                await until(
                    "document.querySelector('#engine').contentWindow.smoked && document.querySelector('#engine').contentWindow.NativeMods"
                );
                console.log('engine', await evaluate('document.querySelector("#engine").contentWindow.location.href'));
                await evaluate(
                    `(async()=>{const f=document.querySelector('#engine').contentWindow;const g=f.document.createElement('iframe');g.id='testframe';f.document.body.append(g);await f.__modNavigate(f.__modMount,'globe',g)})()`
                );
                await until(
                    'document.querySelector("#engine").contentDocument.querySelector("#testframe").contentWindow.smoked'
                );
                console.log('globe ok');
                await evaluate(
                    `(async()=>{const f=document.querySelector('#engine').contentWindow;const g=f.document.createElement('iframe');g.id='citytest';f.document.body.append(g);await f.__modNavigate(f.__modMount,'citygen',g);if(new URL(g.contentWindow.location.href).searchParams.get('embed')!=='1') throw Error('missing embed')})()`
                );
                await send('ServiceWorker.enable');
                await send('ServiceWorker.stopAllWorkers');
                await wait(500);
                if ((await evaluate('fetch(smoked).then(r=>r.text())')) !== 'yes') throw Error('cold resume failed');
                console.log('citygen and SW cold resume ok');
                for (const path of [
                    'engine/core/worker.js',
                    'engine/citygen/assets/city-worker.js',
                    'engine/town/town-worker.js',
                    'engine/app/export-worker.js'
                ]) {
                    console.log(
                        path,
                        await evaluate(
                            `new Promise((ok,no)=>{const w=new Worker("${path}",{name:'challenge'});w.onmessage=e=>{if(e.data==='smoke-ok'){if("${path}"!=='engine/core/worker.js') setTimeout(()=>{w.terminate();ok(true)},500)}else if(e.data?.type==='planet-mod-world-ready'&&e.data.protocol===2&&e.data.mount===window.__modMount&&e.data.id==='challenge'){w.terminate();ok(true)}};w.onerror=e=>no(Error(e.message||'worker error'));setTimeout(()=>no(Error('worker timeout')),10000)})`
                        )
                    );
                }
                await until("document.querySelector('#engine').contentWindow.NativeMods");
                console.log(
                    'status',
                    await evaluate('document.querySelector("#engine").contentWindow.NativeMods.binding?.()')
                );
                if (process.env.MOD_FULL_WORLD === '1') {
                    const frame = "document.querySelector('#engine').contentWindow";
                    await click('#mcClose');
                    await evaluate(`(()=>{
                        const f=${frame},d=f.document,open=f.Wizard.open;
                        f.Wizard.open=(st,...args)=>{st.res=1088;st.seed=731993;return open(st,...args)};
                        d.querySelector('#homeCreate').click();
                        d.querySelector('[data-world-source="procedural"]').click();
                        const next=d.querySelector('#wizNext');
                        for(let i=0;i<20 && !next.textContent.includes('开始推演');i++)next.click();
                        if(!next.textContent.includes('开始推演'))throw Error('wizard stalled '+next.textContent);
                        next.click();
                    })()`);
                    const saved = `((f)=>f.app._lastSaveSucceeded && f.app.state?.codeMount?.codeKey===f.NativeMods.binding()?.codeKey && f.WorldStore.list().some(r=>r.key===f.app.worldKey()))(${frame})`;
                    await until(saved, 1500);
                    const key = await evaluate(frame + '.app.worldKey()');
                    console.log('generated and saved', key.length);
                    await evaluate('void window.__modVanilla()');
                    await until('location.pathname==="/" && !window.smoked && document.readyState==="complete"');
                    await click('#openNativeMods');
                    await until('document.querySelector("#modCenter")?.open');
                    await click('#mcStart');
                    await until("document.querySelector('.mod-launch-review[open]')");
                    await click('.mod-launch-review button:last-child');
                    await until('window.smoked && document.readyState==="complete"');
                    await click('#openNativeMods');
                    await until('document.querySelector("#modCenter")?.open');
                    await click('#mcClose');
                    await until(frame + '.WorldStore.list().some(r=>r.key===' + JSON.stringify(key) + ')');
                    if (!(await evaluate(frame + '.app.openWorldKey(' + JSON.stringify(key) + ')')))
                        throw Error('saved world unavailable');
                    await until(saved, 1500);
                    if (key !== (await evaluate(frame + '.app.worldKey()'))) throw Error('world identity drift');
                    console.log('reopened same world after remount');
                }
                const mountedURL = await evaluate('location.href');
                await evaluate('void window.__modVanilla()');
                await until('location.pathname==="/" && !window.smoked');
                console.log('vanilla ok');
                await send('Page.navigate', { url: mountedURL });
                await until('document.title==="模组启动中止" && !window.smoked');
                console.log('direct GET rejected');
                await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' });
                await until('document.querySelector("#openNativeMods")');
                await click('#openNativeMods');
                await until('document.querySelector("#modCenter")?.open');
                await evaluate('window.confirm=()=>false');
                await click('#mcStart');
                await until("document.querySelector('.mod-launch-review[open]')");
                await click('.mod-launch-review button:first-of-type');
                if (!(await evaluate('document.querySelector("#modCenter").open'))) throw Error('cancel closed wrong dialog');
                await until(
                    '!document.querySelector("#modCenter").inert && document.querySelector("#modCenter footer").textContent.includes("未启动")'
                );
                if (await evaluate('!!window.smoked')) throw Error('cancel ran package');
                console.log('trust cancellation ok');
                await evaluate("void (window.other=window.open('/','_blank'))");
                await until("window.other?.document.querySelector('#openNativeMods')");
                await evaluate("window.other.document.querySelector('#openNativeMods').click()");
                await until("window.other.document.querySelector('#modCenter')?.open");
                await evaluate(`(async()=>{
                    const lib=w=>w.document.querySelector('#engine').contentWindow.ModLibrary;
                    const a=lib(window),b=lib(window.other);
                    const before=await a.load(),stale=await b.load();
                    await a.commit(before,before.revision);
                    try{await b.commit(stale,stale.revision);throw Error('stale write succeeded')}
                    catch(e){if(!String(e).includes('其他窗口')) throw e}
                    if((await b.load()).revision!==before.revision+1) throw Error('lost update');
                    window.other.close();
                })()`);
                console.log('cross-window stale write rejected');
                await send('Page.reload');
                await until('document.querySelector("#openNativeMods") && !("other" in window) && document.readyState==="complete"');
                await click('#openNativeMods');
                await until('document.querySelector("#modCenter")?.open');
                await evaluate("localStorage.setItem('testBroken','1')");
                await click('#mcStart');
                await until("document.querySelector('.mod-launch-review[open]')");
                await click('.mod-launch-review button:last-child');
                await until('document.title==="模组启动中止" && !window.__modBoot?.ready && document.querySelector("details")?.textContent.includes("mods/sample/run.js") && !!document.querySelector("a[target=_top][href]")');
                await wait(300);
                if (await evaluate('!!window.smoked || !!document.querySelector("#engine")')) throw Error('failed script let game start');
                const expected = errors.findIndex((e) => e.includes('test-entry-failure'));
                if (expected < 0) throw Error('entry failure did not execute');
                errors.splice(expected, 1);
                console.log('failed entry blocked');
            } catch (e) {
                console.log(
                    await evaluate(
                        "[location.href,document.body?.innerText.slice(0,150),document.querySelector('#engine')?.contentDocument.body?.innerText.slice(0,130)]"
                    )
                );
                throw e;
            } finally {
                if (errors.length || logs.length) process.exitCode = 1;
                console.log(errors.slice(0, 4), logs.slice(0, 4));
                // Edge may relaunch under another PID on Windows. Close the test browser
                // through CDP so its profile is unlocked before removing the directory.
                if (ws.readyState === WebSocket.OPEN) {
                    const closed = new Promise(resolve => (ws.onclose = resolve));
                    ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
                    await Promise.race([closed, wait(2000)]);
                    ws.close();
                }
            }
        } finally {
            proc.kill();
        }
    } finally {
        server.kill();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
}).finally(async () => {
    // Only the directory allocated above belongs to this invocation.
    await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
        .catch((error) => console.warn('浏览器测试目录清理失败', error.code));
});
