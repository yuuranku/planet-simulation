'use strict';

// 只在 __mods/ 下按票据启动。没有接管存量标签，也没有全站缓存。
const scope = new URL(self.registration.scope);
const base = new URL('../', scope);
const parents = new Map([
    ['shell', null],
    ['engine', 'shell'],
    ['globe', 'engine'],
    ['citygen', 'engine']
]);
const tickets = new Map();
const leases = new Map();
const mounts = new Map();
const lifetime = 30 * 60 * 1000;
const digest = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
let connection;
let catalog;
// Serialize lease renewal and revocation. Static reads remain parallel.
let writing = Promise.resolve();
function exclusive(fn) {
    const result = writing.then(fn);
    writing = result.catch(() => {});
    return result;
}
const revoked = new Set();

function check(ok) {
    if (!ok) throw new Error('模组挂载校验失败，请返回原版重新确认');
}

function validPath(path) {
    return (
        typeof path === 'string' &&
        path.normalize('NFC') === path &&
        !/[\\%?#:\p{Cc}\p{Cs}]/u.test(path) &&
        path.split('/').every((p) => p && p !== '.' && p !== '..')
    );
}

function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    return (
        '{' +
        Object.keys(value)
            .sort()
            .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
            .join(',') +
        '}'
    );
}

async function hash(value) {
    const data = value instanceof Blob ? await value.arrayBuffer() : encoder.encode(canonical(value));
    const sum = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, '0')).join('');
}

// 按已有版本打开，拒绝隐式建库。只允许向 lease/client 子空间写入。
function openLibrary() {
    if (!connection)
        connection = new Promise((resolve, reject) => {
            const req = indexedDB.open('planet-native-mods-1');
            req.onupgradeneeded = () => req.transaction.abort();
            req.onerror = () => {
                connection = null;
                reject(req.error);
            };
            req.onsuccess = () => {
                const db = req.result;
                db.onversionchange = db.onclose = () => {
                    connection = null;
                    db.close();
                };
                resolve(db);
            };
        });
    return connection;
}

async function record(key, lease) {
    const write = lease !== undefined;
    if (write) check(key.startsWith('lease/client/'));
    const db = await openLibrary();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('library', write ? 'readwrite' : 'readonly');
        const store = tx.objectStore('library');
        const request = !write ? store.get(key) : lease === null ? store.delete(key) : store.put(lease, key);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
    });
}

const CATALOG_CACHE = 'planet-mod-catalog-v1';
class CatalogError extends Error {}

async function verifyCatalog(data) {
    check(data && typeof data === 'object' && !Array.isArray(data));
    const { version, files, entries, build } = data;
    check(version === 1 && build === (await hash({ version, files, entries })));
    return data;
}

async function saveCatalogCache(data) {
    if (typeof caches === 'undefined') return;
    try {
        const cache = await caches.open(CATALOG_CACHE);
        const key = new URL('__catalog__/' + data.build, scope);
        await cache.put(
            key,
            new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } })
        );
        const keys = await cache.keys();
        if (keys.length > 4) {
            for (const old of keys.slice(0, keys.length - 4)) {
                if (old.url !== key.href) await cache.delete(old);
            }
        }
    } catch {
        /* Cache Storage 不可用时不影响在线运行 */
    }
}

async function loadCachedCatalog(expectedBuild) {
    if (typeof caches === 'undefined' || typeof expectedBuild !== 'string' || !digest.test(expectedBuild)) return null;
    try {
        const cache = await caches.open(CATALOG_CACHE);
        const hit = await cache.match(new URL('__catalog__/' + expectedBuild, scope));
        if (!hit) return null;
        const data = await verifyCatalog(await hit.json());
        return data.build === expectedBuild ? data : null;
    } catch {
        return null;
    }
}

async function loadCatalog(id) {
    let response, text;
    try {
        response = await fetch(new URL('mod-catalog.json', base), { cache: 'no-store', redirect: 'error' });
        if (response.ok) text = await response.text();
    } catch {
        // 只有网络中断才尝试离线恢复，不能用旧缓存掩盖线上目录损坏或撤下。
        const stored = await record('mount/' + id).catch(() => null);
        const cached = await loadCachedCatalog(stored?.build);
        if (cached) return cached;
        throw new CatalogError('无法读取模组资源目录，请检查网络或本机启动器。');
    }
    if (!response.ok) throw new CatalogError('模组资源目录读取失败（HTTP ' + response.status + '），请检查游戏文件。');
    let data;
    try {
        data = await verifyCatalog(JSON.parse(text));
    } catch {
        throw new CatalogError('模组资源目录校验失败，请检查游戏文件并重新启动。');
    }
    await saveCatalogCache(data);
    return data;
}

const types = new Map(
    Object.entries({
        html: 'text/html',
        js: 'text/javascript',
        css: 'text/css',
        json: 'application/json',
        wasm: 'application/wasm',
        svg: 'image/svg+xml',
        webp: 'image/webp',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        woff2: 'font/woff2',
        ttf: 'font/ttf',
        zip: 'application/zip',
        md: 'text/markdown',
        txt: 'text/plain'
    })
);

async function getBlob(file) {
    const blob = await record('blob/' + file.digest);
    check(blob instanceof Blob && blob.size === file.size);
    return blob;
}

async function loadMount(id, index) {
    const stored = await record('mount/' + id);
    check(stored && typeof stored === 'object' && !Array.isArray(stored));
    const { manifestDigest, ...body } = stored;
    const { codeKey, build, templateVersion, platform, files, packages } = body;
    check(body.mountId === id && platform === 'web' && templateVersion === 1);
    if (build !== index.build) throw new CatalogError('模组资源目录已更新，请刷新游戏后重新确认组合。');
    check(digest.test(codeKey) && (await hash([codeKey, build, templateVersion, platform])) === id);
    check(Array.isArray(files) && files.length <= 65536 && (await hash(body)) === manifestDigest);
    check(Array.isArray(packages) && packages.every((p) => p && typeof p.id === 'string' && p.id.length > 0));
    const owners = new Set(packages.map((p) => p.id));
    const table = new Map();
    const folded = new Set();
    const unique = new Map();
    for (const file of files) {
        const { path, size, source, mime } = file;
        check(validPath(path) && !folded.has(path.toLowerCase()) && digest.test(file.digest));
        check(Number.isSafeInteger(size) && size >= 0);
        folded.add(path.toLowerCase());
        if (source === 'add') {
            const parts = path.split('/');
            check(parts.length >= 3 && parts[0] === 'mods' && owners.has(parts[1]));
            const ext = /^[\s\S]+\.([^.]+)$/.exec(parts.at(-1))?.[1].toLowerCase();
            check(mime === (types.get(ext) ?? 'application/octet-stream'));
        } else {
            check(
                source === 'override' ||
                    (source === 'wrapped' && Object.values(index.entries).some((e) => e.path === path))
            );
            const original = index.files[path];
            check(original?.replaceable === true && mime === original.mime);
        }
        if (unique.has(file.digest)) check(unique.get(file.digest).size === size);
        unique.set(file.digest, file);
        table.set(path, file);
    }
    const items = unique.values();
    async function verify() {
        for (const file of items) check((await hash(await getBlob(file))) === file.digest);
    }
    await Promise.all([verify(), verify()]);
    return { table, manifestDigest, build };
}

// 冷启动时同一客户会并发请求多份资源。仅合并在途读取，强制复核始终走独立读。
async function sharedRead(pending, id, read) {
    if (pending.has(id)) return pending.get(id);
    const result = read(id);
    pending.set(id, result);
    try {
        return await result;
    } finally {
        pending.delete(id);
    }
}

const mounting = new Map();
function mount(id, refresh = false) {
    if (refresh || mounts.has(id)) return readMount(id, refresh);
    return sharedRead(mounting, id, readMount);
}

async function readMount(id, refresh) {
    check(digest.test(id));
    const index = refresh || !catalog ? await loadCatalog(id) : catalog;
    let data = mounts.get(id);
    if (refresh || !data) {
        data = await loadMount(id, index);
        if (catalog && catalog.build !== index.build) {
            const live = await self.clients.matchAll({ type: 'window' });
            for (const client of live) {
                if (client.url.startsWith(scope.href) && (await session(client.id, true).catch(() => null)))
                    throw new CatalogError('发行版本已变更，请关闭所有组合窗口后重新启动');
            }
            mounts.clear();
            tickets.clear();
            verifiedBodies.clear();
        }
        catalog = index;
        if (!mounts.has(id) && mounts.size >= 4) mounts.delete(mounts.keys().next().value);
        mounts.set(id, data);
    }
    check(data.build === index.build);
    return { ...data, index };
}

async function bind(id, lease) {
    check(id && !revoked.has(lease.generation));
    const value = { ...lease, expires: Date.now() + lifetime };
    await record('lease/client/' + id, value);
    leases.set(id, value);
}

const readingLeases = new Map();
async function readLease(id) {
    const lease = await record('lease/client/' + id);
    const client = await self.clients.get(id);
    check(lease && client && client.url.startsWith(scope.href + lease.mountId + '/'));
    return lease;
}

// 冷启动按父链复核到根。不能仅凭旧收据、地址或 lease 继承会话。
async function session(id, force = false) {
    check(id);
    let leaf;
    const seen = new Set();
    while (id) {
        check(!seen.has(id) && seen.size < 12);
        seen.add(id);
        const lease = force ? await readLease(id) : leases.get(id) ?? (await sharedRead(readingLeases, id, readLease));
        check(lease.expires > Date.now() && !revoked.has(lease.generation));
        leaf ??= lease;
        check(
            lease.rootId === leaf.rootId &&
                lease.generation === leaf.generation &&
                lease.manifestDigest === leaf.manifestDigest &&
                lease.mountId === leaf.mountId
        );
        if (force && lease.expires < Date.now() + lifetime / 3) await bind(id, lease);
        else leases.set(id, lease);
        if (!lease.parentId) check(id === leaf.rootId && lease.context === 'shell');
        id = lease.parentId;
    }
    return leaf;
}

async function authorize(id, mountId, refresh = false) {
    const lease = await session(id, refresh);
    check(lease.mountId === mountId);
    try {
        const data = await mount(mountId, refresh);
        check(data.manifestDigest === lease.manifestDigest);
        return { lease, data };
    } catch (error) {
        await notifyInvalid(lease.rootId);
        throw error;
    }
}

async function notifyInvalid(root) {
    if (root) (await self.clients.get(root))?.postMessage({ type: 'mod-invalid' });
}

async function message({ source, data }) {
    check(source?.type === 'window' && source.id);
    const { mountId, context, type } = data;
    if (type === 'mod-protocol') return { protocol: 2 };
    if (data.protocol !== undefined) check(data.protocol === 2);
    if (type === 'mod-keepalive') {
        // An open world can run for hours without fetching a single new tile or script.
        const root = await session(source.id, true);
        check(root.rootId === source.id && root.mountId === mountId);
        const live = await self.clients.matchAll({ type: 'all' });
        const ids = new Set(live.map((c) => c.id));
        for (const [id, value] of leases) if (!ids.has(id) || value.expires <= Date.now()) leases.delete(id);
        for (const client of live) {
            if (client.id === source.id || !client.url.startsWith(scope.href + mountId + '/')) continue;
            const child = await record('lease/client/' + client.id);
            if (child?.rootId === source.id && child.generation === root.generation && child.expires > Date.now())
                await session(client.id, true).catch(() => {});
        }
        return { ok: true };
    }
    if (type === 'mod-revoke' || type === 'mod-resume') {
        const lease = await session(source.id, true);
        if (type === 'mod-resume') {
            check((await mount(lease.mountId, true)).manifestDigest === lease.manifestDigest);
        } else {
            check(lease.rootId === source.id);
            revoked.add(lease.generation);
            if (revoked.size > 1024) revoked.delete(revoked.values().next().value);
            for (const [key, p] of tickets)
                if (p.from === source.id || p.generation === lease.generation) tickets.delete(key);
            leases.delete(source.id);
            await record('lease/client/' + source.id, null);
            for (const client of await self.clients.matchAll({ type: 'all' })) {
                const child = leases.get(client.id) || (await record('lease/client/' + client.id));
                if (child?.rootId === source.id) {
                    leases.delete(client.id);
                    await record('lease/client/' + client.id, null);
                    client.postMessage({ type: 'mod-revoked' });
                }
            }
        }
        return { ok: true };
    }
    check(type === 'mod-ticket' && parents.has(context));
    let current;
    if (context === 'shell') {
        const url = new URL(source.url);
        check(url.origin === base.origin && [base.pathname, base.pathname + 'index.html'].includes(url.pathname));
        check(source.frameType === 'top-level' || source.frameType === 'auxiliary');
        current = await mount(mountId, true);
    } else {
        const { lease, data } = await authorize(source.id, mountId);
        check(lease.context === parents.get(context));
        current = data;
    }
    const entry =
        context === 'citygen' && current.index.files['engine/citygen/index.html']
            ? { path: 'engine/citygen/index.html', kind: 'html' }
            : current.index.entries[context];
    check(entry && entry.kind === 'html');
    for (const [key, pending] of tickets) {
        if (pending.expires <= Date.now() || (pending.from === source.id && pending.context === context))
            tickets.delete(key);
    }
    check(tickets.size < 128);
    const ticket = crypto.randomUUID();
    tickets.set(ticket, {
        from: source.id,
        generation: leases.get(source.id)?.generation,
        context,
        mountId,
        path: entry.path,
        manifestDigest: current.manifestDigest,
        expires: Date.now() + 30000
    });
    return { ticket, path: entry.path, wrapped: current.table.get(entry.path)?.source === 'wrapped' };
}

self.addEventListener('message', (event) => {
    const port = event.ports[0];
    event.waitUntil(
        exclusive(() => message(event)).then(
            (result) => port?.postMessage(result),
            (error) => port?.postMessage({
                error: error instanceof CatalogError ? error.message : '模组会话已失效或资源不完整，请返回原版重新确认'
            })
        )
    );
});

async function navigate(event, mountId, path) {
    const { request, resultingClientId: id, clientId } = event;
    check(request.method === 'POST' && id && !request.headers.has('Range'));
    const form = await request.formData();
    const ticket = form.get('ticket');
    const pending = tickets.get(ticket);
    check(pending && pending.mountId === mountId && pending.path === path && pending.expires > Date.now());
    const { context, from, manifestDigest } = pending;
    const root = context === 'shell';
    check(request.destination === (root ? 'document' : 'iframe') && (!clientId || clientId === from));
    // 核销和所有同步断言之间不能 await，防止并行提交重复使用同一票据。
    tickets.delete(ticket);
    const data = await mount(mountId);
    check(data.manifestDigest === manifestDigest);
    const issuer = await self.clients.get(from);
    check(issuer && issuer.type === 'window');
    const parent = root ? null : await session(from, true);
    if (root) check([base.pathname, base.pathname + 'index.html'].includes(new URL(issuer.url).pathname));
    else check(parent.generation === pending.generation);
    if (parent)
        check(
            parent.context === parents.get(context) &&
                parent.mountId === mountId &&
                parent.manifestDigest === manifestDigest
        );
    await bind(id, {
        context,
        mountId,
        manifestDigest,
        parentId: root ? null : from,
        rootId: parent?.rootId ?? id,
        generation: parent?.generation ?? crypto.randomUUID()
    });
    return data;
}

function partial(range, size) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (!match || (!match[1] && !match[2])) return null;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    return start <= end ? { start, end } : null;
}

async function changed(request, file, verified) {
    const { mime, size, digest } = file;
    const etag = '"' + digest + '"';
    const headers = new Headers({
        'Content-Type': mime,
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
        ETag: etag
    });
    if (
        request.headers
            .get('If-None-Match')
            ?.split(',')
            .some((v) => v.trim() === '*' || v.trim().replace(/^W\//, '') === etag)
    )
        return new Response(null, { status: 304, headers });
    const validator = request.headers.get('If-Range');
    const range = request.method === 'HEAD' || (validator && validator !== etag) ? null : request.headers.get('Range');
    let span;
    if (range !== null) {
        span = partial(range, size);
        if (!span) {
            headers.set('Content-Range', 'bytes */' + size);
            headers.set('Content-Length', '0');
            return new Response(null, { status: 416, headers });
        }
        headers.set('Content-Range', 'bytes ' + span.start + '-' + span.end + '/' + size);
    }
    headers.set('Content-Length', String(span ? span.end - span.start + 1 : size));
    let body = null;
    if (request.method !== 'HEAD') {
        body = verified || (await getBlob(file));
        if (!verified && span && span.end - span.start < 1024 * 1024 && file.size <= budget) {
            // Recheck the requested bytes against live storage, including on cache hits.
            const live = body;
            body = await cachedBody(file.digest, file.size, async () => live);
            if (live !== body) {
                const bytes = (blob) => blob.slice(span.start, span.end + 1).arrayBuffer();
                const [a, b] = await Promise.all([bytes(live), bytes(body)]);
                const expected = new Uint8Array(b);
                check(new Uint8Array(a).every((byte, i) => byte === expected[i]));
            }
        } else if (!verified) check((await hash(body)) === file.digest);
        if (span) body = body.slice(span.start, span.end + 1);
    }
    return new Response(body, { status: span ? 206 : 200, headers });
}

// Reuse verified immutable bytes for repeated range reads, including concurrent requests.
const verifiedBodies = new Map();
const budget = 48 * 1024 * 1024;
async function indexedBody(url, file) {
    return cachedBody(file.sha256, file.size, async () => {
        const response = await fetch(url, { method: 'GET', redirect: 'error', cache: 'no-store' });
        check(response.status === 200);
        return response.blob();
    });
}

async function cachedBody(key, size, read) {
    const hit = verifiedBodies.get(key);
    if (hit) {
        verifiedBodies.delete(key);
        verifiedBodies.set(key, hit);
        return hit.body;
    }
    const body = (async () => {
        const blob = await read();
        check(blob.size === size && (await hash(blob)) === key);
        return blob;
    })();
    if (size <= budget) {
        let used = size;
        for (const item of verifiedBodies.values()) used += item.size;
        while (used > budget || verifiedBodies.size >= 128) {
            const oldest = verifiedBodies.keys().next().value;
            used -= verifiedBodies.get(oldest).size;
            verifiedBodies.delete(oldest);
        }
        verifiedBodies.set(key, { body, size });
    }
    try {
        return await body;
    } catch (error) {
        if (verifiedBodies.get(key)?.body === body) verifiedBodies.delete(key);
        throw error;
    }
}

async function original(request, path, file) {
    const url = new URL(
        path
            .split('/')
            .map(encodeURIComponent)
            .join('/')
            .replace(/(^|\/)index\.html$/, '$1./'),
        base
    );
    url.search = new URL(request.url).search;
    if (file.sha256) {
        const body = request.method === 'HEAD' ? null : await indexedBody(url, file);
        return changed(request, { ...file, digest: file.sha256 }, body);
    }
    const headers = new Headers();
    for (const key of ['Range', 'If-Range', 'If-Modified-Since', 'If-None-Match', 'Accept']) {
        if (request.method === 'HEAD' && (key === 'Range' || key === 'If-Range')) continue;
        if (request.mode === 'navigate' && (key === 'If-Modified-Since' || key === 'If-None-Match')) continue;
        if (request.headers.has(key)) headers.set(key, request.headers.get(key));
    }
    const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
    const response = await fetch(url, { method, headers, redirect: 'error' });
    if (request.mode === 'navigate') check(response.ok);
    if (response.type === 'opaque' || response.type === 'opaqueredirect' || response.status < 200 || response.status > 599) {
        return response;
    }
    // 新建响应以保留虚拟基址。Fetch 流已经解压，不能转发编码后的长度。
    const out = new Headers(response.headers);
    if (out.has('Content-Encoding')) {
        out.delete('Content-Encoding');
        out.delete('Content-Length');
    }
    if (!out.has('Cross-Origin-Resource-Policy')) out.set('Cross-Origin-Resource-Policy', 'same-origin');
    const needIsolation =
        request.mode === 'navigate' ||
        request.destination === 'worker' ||
        request.destination === 'sharedworker';
    if (needIsolation) {
        if (!out.has('Cross-Origin-Opener-Policy')) out.set('Cross-Origin-Opener-Policy', 'same-origin');
        if (!out.has('Cross-Origin-Embedder-Policy')) out.set('Cross-Origin-Embedder-Policy', 'require-corp');
    }
    const nullBody =
        method === 'HEAD' ||
        response.status === 101 ||
        response.status === 204 ||
        response.status === 205 ||
        response.status === 304;
    return new Response(nullBody ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: out
    });
}

async function serve(event, url) {
    const { request, clientId, resultingClientId } = event;
    const [id, ...segments] = url.pathname.slice(scope.pathname.length).split('/');
    check(digest.test(id) && segments.length && !/%2f/i.test(url.pathname));
    const path = decodeURIComponent(segments.join('/')) || 'index.html';
    check(validPath(path));
    let data;
    if (request.mode === 'navigate') {
        data = await exclusive(() => navigate(event, id, path));
    } else {
        check(['GET', 'HEAD'].includes(request.method));
        const approved = await authorize(clientId, id);
        data = approved.data;
        if (request.destination === 'worker') {
            check(resultingClientId && resultingClientId !== clientId && request.method === 'GET');
            await exclusive(() =>
                bind(resultingClientId, { ...approved.lease, parentId: clientId, context: 'worker' })
            );
        }
    }
    try {
        if (data.table.has(path)) return await changed(request, data.table.get(path));
        if (!Object.hasOwn(data.index.files, path)) return new Response(null, { status: 404 });
        return await original(request, path, data.index.files[path]);
    } catch (error) {
        await notifyInvalid(leases.get(clientId)?.rootId);
        throw error;
    }
}

function recovery() {
    return new Response(
        '<!doctype html><meta charset="utf-8"><title>模组启动中止</title>' +
            '<p>当前组合未获授权、已失效或资源不可用。请检查连接并重新确认。</p>' +
            '<a target="_top" href="' +
            base.pathname +
            '">返回原版</a>',
        {
            status: 403,
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'Content-Security-Policy': "default-src 'none'",
                'Cross-Origin-Opener-Policy': 'same-origin',
                'Cross-Origin-Embedder-Policy': 'require-corp',
                'Cross-Origin-Resource-Policy': 'same-origin'
            }
        }
    );
}

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
    event.respondWith(
        serve(event, url).catch(() =>
            event.request.mode === 'navigate' ? recovery() : new Response(null, { status: 403 })
        )
    );
});
