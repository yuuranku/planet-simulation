// Scope is limited to __mods/; the normal game and recovery page stay outside.
'use strict';
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const scope = self.registration.scope,
    store = caches.open('planet-code-v1');
const mounts = new Map();
async function matches(bytes, digest) {
    const raw = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(raw, (x) => x.toString(16).padStart(2, '0')).join('') === digest;
}
async function load(key) {
    const cache = await store;
    const res = await cache.match(scope + 'manifest-' + key);
    if (!res) return null;
    const raw = await res.text();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))), (v) =>
        v.toString(16).padStart(2, '0')
    ).join('');
    if (key !== hash) return null;
    const lock = JSON.parse(raw),
        catalog = await cache.match(scope + 'blob-' + lock.base);
    if (!catalog) return null;
    const bytes = await catalog.arrayBuffer();
    if (!(await matches(bytes, lock.base))) return null;
    const files = new Map(Object.entries(JSON.parse(new TextDecoder().decode(bytes))));
    for (const [path, h] of lock.files) files.set(path, h);
    mounts.set(key, files);
    return files;
}
async function respond(request, key, path) {
    const files = mounts.get(key) || (await load(key));
    if (!files) return new Response('组合不可用，请从原版管理器重新启用。', { status: 409 });
    const digest = files.get(path);
    if (!digest) return new Response(null, { status: 404 });
    const cache = await store;
    let content = await cache.match(scope + 'blob-' + digest);
    if (!content) return new Response('本地资源丢失 ' + path, { status: 410 });
    const bytes = await content.arrayBuffer();
    if (!(await matches(bytes, digest))) {
        await cache.delete(scope + 'blob-' + digest);
        return new Response('缓存损坏，请重新启用组合 ' + path, { status: 409 });
    }
    content = new Response(bytes);
    const ext = path.split('.').pop().toLowerCase();
    const type =
        {
            html: 'text/html; charset=utf-8',
            js: 'text/javascript',
            mjs: 'text/javascript',
            css: 'text/css',
            json: 'application/json',
            wasm: 'application/wasm',
            svg: 'image/svg+xml',
            png: 'image/png',
            webp: 'image/webp',
            jpg: 'image/jpeg',
            jpeg: 'image/jpeg',
            gif: 'image/gif',
            woff2: 'font/woff2',
            woff: 'font/woff',
            ttf: 'font/ttf',
            mp3: 'audio/mpeg',
            ogg: 'audio/ogg',
            wav: 'audio/wav',
            mp4: 'video/mp4',
            webm: 'video/webm',
            txt: 'text/plain',
            ico: 'image/x-icon',
            webmanifest: 'application/manifest+json'
        }[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
    const range = request.headers.get('Range')?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
        const blob = await content.blob(),
            start = Number(range[1]),
            end = range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
        if (start > end) return new Response(null, { status: 416 });
        headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + blob.size;
        return new Response(blob.slice(start, end + 1), { status: 206, headers });
    }
    return new Response(request.method === 'HEAD' ? null : content.body, { headers });
}
self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (!url.href.startsWith(scope)) return;
    const match = url.href
        .slice(scope.length)
        .split(/[?#]/)[0]
        .match(/^([a-f0-9]{64})\/(.*)$/);
    if (!match) return;
    e.respondWith(
        (async () => {
            let response;
            try {
                response = await respond(e.request, match[1], decodeURIComponent(match[2] || 'index.html'));
            } catch {
                response = new Response('无法读取代码组合', { status: 409 });
            }
            if (e.request.mode === 'navigate' && e.request.destination === 'document' && !response.ok)
                return Response.redirect(new URL('../mods.html#recover', scope).href, 302);
            return response;
        })()
    );
});
