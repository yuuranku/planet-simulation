'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');

const script = readFileSync(join(__dirname, '../site/__mods/sw.js'), 'utf8');
const base = 'https://game.test/atlas/demo/';
const scope = base + '__mods/';
const hash = (value) =>
    createHash('sha256')
        .update(
            typeof value === 'string'
                ? value
                : JSON.stringify(value, (_, v) =>
                      v && typeof v === 'object' && !Array.isArray(v)
                          ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
                          : v
                  )
        )
        .digest('hex');

// 只模拟浏览器事件和 IDB 读写边界，运行实际 SW 源文件。真实导航由浏览器联调覆盖。
function fixture() {
    const html = { mime: 'text/html', replaceable: true };
    const index = {
        version: 1,
        files: {
            'index.html': html,
            'earth.bin': { size: 8, mime: 'application/octet-stream', sha256: hash('original') },
            'engine/index.html': html,
            'engine/globe/globe.html': html,
            'engine/worker.js': { mime: 'text/javascript', replaceable: true },
            'app/site.js': { mime: 'text/javascript', replaceable: false },
            'engine/图.css': { mime: 'text/css', replaceable: true }
        },
        entries: {
            shell: { kind: 'html', path: 'index.html' },
            engine: { kind: 'html', path: 'engine/index.html' },
            globe: { kind: 'html', path: 'engine/globe/globe.html' }
        }
    };
    index.build = hash(index);
    const codeKey = hash('plan');
    const mountId = hash([codeKey, index.build, 1, 'web']);
    const root = scope + mountId + '/';
    const records = new Map();
    const reads = [];
    const digests = [];
    const countedCrypto = {
        randomUUID: () => crypto.randomUUID(),
        subtle: { digest(algorithm, data) {
            digests.push(data.byteLength);
            return crypto.subtle.digest(algorithm, data);
        } }
    };
    const network = [];
    const clients = new Map();
    const notices = [];
    const files = [];
    function add(path, mime, source, content) {
        const digest = hash(content);
        records.set('blob/' + digest, new Blob([content]));
        files.push({ path, mime, source, digest, size: Buffer.byteLength(content) });
    }
    add('engine/index.html', 'text/html', 'wrapped', '<title>已包装</title>');
    add('engine/worker.js', 'text/javascript', 'override', 'run();');
    add('mods/demo/data.txt', 'text/plain', 'add', '0123456789');
    const receipt = {
        codeKey,
        mountId,
        templateVersion: 1,
        build: index.build,
        platform: 'web',
        files,
        packages: [{ id: 'demo' }]
    };
    function publish() {
        records.set('mount/' + mountId, { ...receipt, manifestDigest: hash(receipt) });
    }
    publish();
    const db = {
        transaction(name, mode) {
            assert.equal(name, 'library');
            const tx = {
                objectStore: () => ({
                    get(key) {
                        reads.push(key);
                        return { result: structuredClone(records.get(key)) };
                    },
                    put(value, key) {
                        assert.equal(mode, 'readwrite');
                        assert.match(key, /^lease\/client\//);
                        records.set(key, structuredClone(value));
                        return {};
                    },
                    delete(key) {
                        assert.match(key, /^lease\/client\//);
                        records.delete(key);
                        return {};
                    }
                })
            };
            queueMicrotask(() => tx.oncomplete());
            return tx;
        }
    };
    const indexedDB = {
        open(name) {
            assert.equal(name, 'planet-native-mods-1');
            const req = { result: db };
            queueMicrotask(() => req.onsuccess());
            return req;
        }
    };
    const handlers = {};
    // Cache Storage 和 IndexedDB 都跨 SW 重启保留，网络响应则可随时改变。
    const catalog = { fetch: () => Response.json(index), cache: new Map() };
    const caches = {
        open: async () => ({
            match: async (key) => catalog.cache.get(key.href)?.clone(),
            put: async (key, response) => catalog.cache.set(key.href, response),
            keys: async () => Array.from(catalog.cache.keys(), (url) => ({ url })),
            delete: async (key) => catalog.cache.delete(key.url)
        })
    };
    function restart() {
        const self = {
            registration: { scope },
            addEventListener: (event, fn) => (handlers[event] = fn),
            clients: { get: async (id) => clients.get(id), matchAll: async () => [...clients.values()] }
        };
        const fetch = async (url, opts) => {
            network.push([url.href, opts]);
            if (url.href === base + 'mod-catalog.json') return catalog.fetch();
            return new Response(opts.method === 'HEAD' ? null : 'original', {
                headers: { 'Content-Encoding': 'br', 'Content-Length': '2', 'X-Tag': 'ok' }
            });
        };
        vm.runInNewContext(script, {
            self, crypto: countedCrypto, TextEncoder, URL, Blob, Headers, Response, fetch, indexedDB, caches
        });
    }
    restart();
    function client(id, url, type = 'window') {
        clients.set(id, {
            id,
            url,
            type,
            frameType: id === 'home' ? 'top-level' : 'nested',
            postMessage: (m) => notices.push([id, m.type])
        });
    }
    client('home', base + '?foo=1');
    async function message(id, context, type = 'mod-ticket') {
        let response, wait;
        handlers.message({
            source: clients.get(id),
            ports: [{ postMessage: (m) => (response = m) }],
            data: { type, context, mountId },
            waitUntil: (p) => (wait = p)
        });
        await wait;
        return response;
    }
    function get(path, clientId = 's', options = {}) {
        let response;
        const request = {
            url: new URL(path, root).href,
            mode: 'same-origin',
            destination: '',
            method: 'GET',
            ...options,
            headers: new Headers(options.headers)
        };
        handlers.fetch({ request, clientId, resultingClientId: options.next, respondWith: (p) => (response = p) });
        return response;
    }
    async function post(path, ticket, next = 's', destination = 'document') {
        const res = await get(path, '', {
            mode: 'navigate',
            method: 'POST',
            destination,
            next,
            formData: async () => new URLSearchParams({ ticket })
        });
        if (res.ok) client(next, root + path);
        return res;
    }
    async function launch() {
        const { ticket } = await message('home', 'shell');
        assert.ok(ticket);
        assert.equal((await post('index.html', ticket)).status, 200);
    }
    return {
        get,
        post,
        client,
        message,
        launch,
        restart,
        records,
        network,
        notices,
        clients,
        files,
        reads,
        digests,
        root,
        index,
        catalog,
        publish
    };
}

async function launched() {
    const f = fixture();
    await f.launch();
    return f;
}

test('子路径下的顶层、具名 iframe 和嵌套地球仅凭一次性 POST 启动', async () => {
    const f = fixture();
    const { get, message, network, post } = f;
    assert.equal(get(base + 'index.html'), undefined);
    assert.equal(get('https://other.test/__mods/'), undefined);
    const recovery = await get('index.html', '', { mode: 'navigate' });
    assert.equal(recovery.status, 403);
    assert.match(await recovery.text(), /href="\/atlas\/demo\/"/);
    assert.equal(network.length, 0);
    assert.ok((await message('home', 'engine')).error);
    const { ticket } = await message('home', 'shell');
    assert.equal((await post('engine/index.html', ticket)).status, 403);
    const responses = await Promise.all([post('index.html', ticket), post('index.html', ticket)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 403]);
    assert.equal(network[1][0], base);
    assert.equal(network[1][1].method, 'GET');
    assert.ok((await message('s', 'globe')).error);
    const engine = await message('s', 'engine');
    assert.equal((await post('engine/index.html', engine.ticket, 'e')).status, 403);
    const page = await post('engine/index.html', engine.ticket, 'e', 'iframe');
    assert.equal(await page.text(), '<title>已包装</title>');
    const globe = await message('e', 'globe');
    assert.equal((await post('engine/globe/globe.html', globe.ticket, 'g', 'iframe')).status, 200);
    assert.equal(network.length, 3);
});

test('Worker 派生授权，冷恢复必须复核父链，不能复制票据或跨挂载使用', async () => {
    const f = await launched();
    const path = 'engine/worker.js';
    assert.equal((await f.get(path, 'unknown')).status, 403);
    assert.equal((await f.get(path, 's', { destination: 'worker' })).status, 403);
    const worker = await f.get(path, 's', { destination: 'worker', next: 'w' });
    assert.equal(await worker.text(), 'run();');
    f.client('w', f.root + path, 'worker');
    const { ticket } = await f.message('s', 'engine');
    f.restart();
    assert.equal((await f.post('engine/index.html', ticket, 'e', 'iframe')).status, 403);
    assert.equal((await f.get('mods/demo/data.txt', 'w')).status, 200);
    assert.equal((await f.get(scope + hash('else') + '/' + path, 'w')).status, 403);
    f.clients.delete('s');
    f.restart();
    assert.equal((await f.get(path, 'w')).status, 403);
});

test('HEAD 不读正文，Range 支持首尾及越界，差分丢失绝不回源', async () => {
    const f = await launched();
    const path = 'mods/demo/data.txt';
    f.reads.length = 0;
    const head = await f.get(path, 's', { method: 'HEAD' });
    assert.equal(head.headers.get('Content-Length'), '10');
    assert.equal(head.body, null);
    for (const range of ['bytes=0-1', 'bytes=80-90']) {
        const r = await f.get(path, 's', { method: 'HEAD', headers: { Range: range } });
        assert.equal(r.status, 200);
        assert.equal(r.headers.get('Content-Length'), '10');
        assert.equal(r.headers.get('Content-Range'), null);
        assert.equal(r.body, null);
    }
    assert.equal(f.reads.length, 0);
    for (const [range, text] of [
        ['0-1', '01'],
        ['-3', '789'],
        ['7-', '789'],
        ['8-25', '89']
    ]) {
        const r = await f.get(path, 's', { headers: { Range: 'bytes=' + range } });
        assert.equal(r.status, 206);
        assert.equal(await r.text(), text);
    }
    for (const range of ['-0', '8-3', '10-', '1-2,4-5', '-']) {
        const r = await f.get(path, 's', { headers: { Range: 'bytes=' + range } });
        assert.equal(r.status, 416);
        assert.equal(r.headers.get('Content-Length'), '0');
        assert.equal(r.headers.get('Content-Range'), 'bytes */10');
    }
    f.records.delete('blob/' + f.files[2].digest);
    assert.equal((await f.get(path)).status, 403);
    assert.equal(f.network.length, 2);
});

test('回源保持虚拟基址、查询串和条件头，忽略解压前长度，拒绝未登记路径', async () => {
    const f = await launched();
    const r = await f.get('engine/图.css?v=2', 's', { headers: { 'If-None-Match': '"tag"' } });
    assert.equal(r.url, '');
    assert.equal(r.headers.get('X-Tag'), 'ok');
    assert.equal(r.headers.has('Content-Encoding'), false);
    assert.equal(r.headers.has('Content-Length'), false);
    const [url, opts] = f.network.at(-1);
    assert.equal(url, base + 'engine/%E5%9B%BE.css?v=2');
    assert.equal(opts.headers.get('If-None-Match'), '"tag"');
    for (const path of ['engine%2Fworker.js', '%255c', 'engine//worker.js', 'engine/%3Fbad']) {
        assert.equal((await f.get(path)).status, 403);
    }
    assert.equal((await f.get('no-file')).status, 404);
    assert.equal(f.network.length, 3);
});

test('恢复时拒绝目录或收据漂移、篡改脚本和越权路径', async () => {
    for (const mutate of [
        (f) => (f.index.build = hash('new')),
        (f) => f.records.set('blob/' + f.files[1].digest, new Blob(['bad();'])),
        (f) => (f.files[1].path = 'engine/no.js'),
        (f) => {
            f.files[1].path = 'app/site.js';
            f.publish();
        },
        (f) => {
            f.files[1].mime = 'text/plain';
            f.publish();
        },
        (f) => {
            f.files[2].path = 'mods/demo/../data.txt';
            f.publish();
        }
    ]) {
        const f = fixture();
        mutate(f);
        assert.ok((await f.message('home', 'shell')).error);
        assert.equal(f.network.length, 1);
    }
});

test('在线目录损坏或 HTTP 请求失败时不使用旧缓存签发票据，已运行窗口不被误伤', async () => {
    const f = await launched();
    const updated = { version: 1, files: { ...f.index.files, 'new.css': { mime: 'text/css' } }, entries: f.index.entries };
    for (const [fetch, reason] of [
        [() => new Response(null, { status: 404 }), /模组资源目录.*HTTP 404/],
        [() => new Response('{'), /模组资源目录校验失败/],
        [() => Response.json({ ...f.index, build: hash('other') }), /模组资源目录校验失败/],
        [() => Response.json({ ...updated, build: hash(updated) }), /模组资源目录已更新/]
    ]) {
        f.catalog.fetch = fetch;
        const reply = await f.message('home', 'shell');
        assert.match(reply.error, reason);
        assert.equal(reply.ticket, undefined);
        assert.equal((await f.get('mods/demo/data.txt')).status, 200);
        assert.deepEqual(f.notices, []);
    }
});

test('离线冷恢复只信任与收据构建一致且重新校验通过的缓存目录', async () => {
    const f = await launched();
    const key = scope + '__catalog__/' + f.index.build;
    assert.ok(f.catalog.cache.has(key));
    f.catalog.fetch = async () => {
        throw new TypeError('offline');
    };
    f.restart();
    assert.equal(await (await f.get('mods/demo/data.txt')).text(), '0123456789');
    const other = { ...f.index, files: {} };
    delete other.build;
    for (const invalid of [
        { ...f.index, files: {} },
        { ...other, build: hash(other) }
    ]) {
        f.catalog.cache.set(key, Response.json(invalid));
        f.restart();
        assert.equal((await f.get('mods/demo/data.txt')).status, 403);
        assert.deepEqual(f.notices.pop(), ['s', 'mod-invalid']);
    }
});

test('长时间无请求时仅根窗口能续期，已过期的授权不能复活', async () => {
    const f = await launched();
    const { ticket } = await f.message('s', 'engine');
    await f.post('engine/index.html', ticket, 'e', 'iframe');
    const lease = 'lease/client/e';
    f.records.get(lease).expires = Date.now() + 30000;
    assert.ok((await f.message('s', null, 'mod-keepalive')).ok);
    assert.ok(f.records.get(lease).expires > Date.now() + 600000);
    assert.ok((await f.message('e', null, 'mod-keepalive')).error);
    f.records.get(lease).expires = Date.now() - 1;
    assert.ok((await f.message('s', null, 'mod-keepalive')).ok);
    f.restart();
    assert.equal((await f.get('engine/worker.js', 'e')).status, 403);
});

test('BFCache 复核与根窗口撤销令关联窗口失效', async () => {
    const f = await launched();
    assert.ok((await f.message('s', null, 'mod-resume')).ok);
    const { ticket } = await f.message('s', 'engine');
    await f.post('engine/index.html', ticket, 'e', 'iframe');
    assert.ok((await f.message('s', null, 'mod-revoke')).ok);
    assert.deepEqual(f.notices, [['e', 'mod-revoked']]);
    assert.equal((await f.get('engine/worker.js', 'e')).status, 403);
    f.restart();
    assert.equal((await f.get('engine/worker.js', 'e')).status, 403);
});

test('旧 If-Range、列表条件请求、等长损坏和失败的另一窗口均有明确结果', async () => {
    const f = await launched();
    const file = f.files[2];
    assert.equal((await f.get(file.path, 's', { headers: { Range: 'bytes=0-1', 'If-Range': '"old"' } })).status, 200);
    for (const value of ['*', '"old", W/"' + file.digest + '"']) {
        assert.equal((await f.get(file.path, 's', { headers: { 'If-None-Match': value } })).status, 304);
    }
    f.index.build = 'wrong';
    assert.ok((await f.message('home', 'shell')).error);
    assert.equal((await f.get(file.path)).status, 200);
    f.records.set('blob/' + file.digest, new Blob(['9876543210']));
    assert.equal((await f.get(file.path)).status, 403);
});
test('票据核销必须保持签发窗口存活', async () => {
    const f = await launched();
    const { ticket } = await f.message('s', 'engine');
    f.clients.delete('s');
    assert.equal((await f.post('engine/index.html', ticket, 'e', 'iframe')).status, 403);
});

test('原版分块复用已验证字节和同一 ETag', async () => {
    const f = await launched();
    const etag = (await f.get('earth.bin')).headers.get('ETag');
    assert.equal(etag, '"' + hash('original') + '"');
    for (const start of [0, 2, 4]) {
        const r = await f.get('earth.bin', 's', { headers: { Range: 'bytes=' + start + '-', 'If-Range': etag } });
        assert.equal(r.status, 206);
        assert.equal(await r.text(), 'original'.slice(start));
    }
    assert.equal(f.network.filter(([url]) => url.endsWith('earth.bin')).length, 1);
});

test('冷恢复并发只校验一轮，小范围读取仍能发现内容损坏', async () => {
    const f = await launched();
    f.restart();
    f.reads.length = f.network.length = 0;
    const responses = await Promise.all(Array.from({ length: 12 }, () => f.get('engine/worker.js')));
    assert.ok(responses.every((r) => r.status === 200));
    assert.equal(f.network.length, 1);
    assert.equal(f.reads.filter(k => k.startsWith('mount/')).length, 1);
    assert.equal(f.reads.filter(k => k === 'lease/client/s').length, 1);
    const file = f.files[2];
    assert.equal(f.reads.filter(k => k === 'blob/' + file.digest).length, 1);
    f.digests.length = 0;
    const read = () => f.get(file.path, 's', { headers: { Range: 'bytes=1-1' } });
    for (let n = 0; n < 5; n++) assert.equal(await (await read()).text(), '1');
    assert.deepEqual(f.digests, [10]);
    f.records.set('blob/' + file.digest, new Blob(['9876543210']));
    for(const cold of [false,true]){
        if(cold)f.restart();
        f.notices.length=0;
        assert.equal((await read()).status, 403);
        assert.deepEqual(f.notices,[['s','mod-invalid']]);
    }
});

test('旧服务仍激活时等待新版本安装，只有持续等待才提示关闭其他窗口', async () => {
    const nav = readFileSync(join(__dirname, '../site/app/mod-navigation.js'), 'utf8');
    const location = new URL(base);
    const active = new Function('location','URL','window','navigator','document','setTimeout','clearTimeout',
        nav.slice(nav.indexOf('    const match'),nav.indexOf('    async function request(')) + '\nreturn active;');
    for (const state of ['activated','installed','redundant']) {
        const sw = new EventTarget();
        sw.state = 'installing';
        const reg = { active:{state:'activated'}, installing:sw };
        let registered;
        const serviceWorker = { register: async (url) => { registered = url.href; return reg; } };
        const document = { currentScript: { src: new URL('app/mod-navigation.js?v=123456', base).href } };
        const timers = new Map();
        const pending = active(location, URL, {}, {serviceWorker}, document, (fn,n)=>{timers.set(n,fn);return n;}, n=>timers.delete(n))();
        await Promise.resolve();
        assert.equal(registered, new URL('__mods/sw.js?v=123456', base).href);
        assert.equal(timers.has(1500), false);
        reg.installing = null;
        reg.waiting = sw;
        sw.state = 'installed';
        sw.dispatchEvent(new Event('statechange'));
        if (state === 'installed') {
            timers.get(1500)();
            await assert.rejects(pending,/关闭其他模组窗口/);
        } else {
            reg.waiting = null;
            sw.state = state;
            sw.dispatchEvent(new Event('statechange'));
            if (state === 'activated') assert.equal(await pending,sw);
            else await assert.rejects(pending,/不支持/);
        }
        assert.equal(timers.size,0);
    }
});
