(function () {
    'use strict';
    const $ = (k) => document.getElementById(k),
        api = globalThis.ModLayer,
        base = new URL('__mods/', location.href);
    const native = globalThis.AndroidModFiles;
    const packages = new Map(),
        active = [],
        persist = 'planet-code-selection-v1';
    const url = (key) => new URL(key, base).href;
    let cache,
        busy = false;
    function message(s) {
        $('status').textContent = s;
    }
    function button(title, task) {
        const b = document.createElement('button');
        b.textContent = title;
        b.onclick = () => action(task);
        return b;
    }
    async function action(task) {
        if (busy) return;
        busy = true;
        try {
            await task();
        } catch (e) {
            message('未完成 · ' + e.message);
        } finally {
            busy = false;
        }
    }
    function render() {
        $('items').replaceChildren();
        const sorted = [...active, ...[...packages.keys()].filter((k) => !active.includes(k))];
        for (const k of sorted) {
            const p = packages.get(k),
                row = document.createElement('article'),
                info = document.createElement('div'),
                i = active.indexOf(k);
            info.textContent =
                (i >= 0 ? i + 1 + ' · ' : '') +
                p.meta.name +
                '  ' +
                p.meta.id +
                '@' +
                p.meta.version +
                '  · ' +
                k.slice(0, 10);
            row.append(
                info,
                button(i >= 0 ? '禁用' : '启用', () => {
                    if (i < 0) active.push(k);
                    else active.splice(i, 1);
                    render();
                })
            );
            if (i > 0)
                row.append(
                    button('上移', () => {
                        active.splice(i, 1);
                        active.splice(i - 1, 0, k);
                        render();
                    })
                );
            if (i < 0)
                row.append(
                    button('移除', async () => {
                        await locked(() => cache.delete(url('package-' + k)));
                        packages.delete(k);
                        render();
                    })
                );
            row.append(
                button('导出', async () => {
                    saveBlob(await checkedPackage(k), p.meta.id + '-' + p.meta.version + '.zip');
                })
            );
            $('items').append(row);
        }
        localStorage.setItem(persist, JSON.stringify(active));
    }
    async function activate() {
        if (native) return;
        if (!navigator.serviceWorker) throw Error('需要 HTTPS 或 localhost 和 Service Worker 支持');
        const registration = await navigator.serviceWorker.register('__mods/sw.js', {
            scope: './__mods/',
            updateViaCache: 'none'
        });
        const w = registration.installing || registration.waiting || registration.active;
        if (!w) throw Error('无法注册加载器');
        if (w.state !== 'activated')
            await new Promise((ok, no) => {
                const timer = setTimeout(() => no(Error('加载器启动超时')), 15000);
                w.addEventListener('statechange', () => {
                    if (['activated', 'redundant'].includes(w.state)) {
                        clearTimeout(timer);
                        if (w.state === 'activated') ok();
                        else no(Error('加载器更新失败'));
                    }
                });
            });
    }
    async function get(name) {
        const r = await fetch(name, { cache: 'no-store' });
        if (!r.ok) throw Error('无法读取 ' + name);
        return new Uint8Array(await r.arrayBuffer());
    }
    async function put(digest, bytes) {
        if (native) {
            if (!native.has(digest)) {
                for (let i = 0; i < Math.max(1, bytes.length); i += 24576) {
                    if (!native.write(digest, i, btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)))))
                        throw Error('本地资源写入失败');
                }
                if (!native.finish(digest)) throw Error('本地摘要不符');
            }
        } else await cache.put(url('blob-' + digest), new Response(bytes));
    }
    const locked = (task) => (navigator.locks ? navigator.locks.request('planet-code-install-v1', task) : task());
    // Only remove unfinished writes. Historical mounts remain roots, even after package removal.
    async function reclaimOrphans() {
        if (native || !navigator.locks) return;
        const keys = await cache.keys();
        const live = new Set();
        for (const key of keys) {
            if (!key.url.startsWith(url('manifest-'))) continue;
            const text = await (await cache.match(key)).text();
            if (key.url !== url('manifest-' + (await api.hash(text)))) return;
            const lock = JSON.parse(text);
            if (lock.resolver !== 1) return;
            if (!live.has(lock.base)) {
                const catalog = await cache.match(url('blob-' + lock.base));
                if (!catalog) return;
                const data = await catalog.text();
                if ((await api.hash(data)) !== lock.base) return;
                for (const digest of Object.values(JSON.parse(data))) live.add(digest);
            }
            live.add(lock.base);
            for (const [, digest] of lock.files) if (digest) live.add(digest);
        }
        const prefix = url('blob-');
        for (const key of keys) {
            if (!key.url.startsWith(prefix)) continue;
            const digest = key.url.slice(prefix.length);
            if (/^[a-f0-9]{64}$/.test(digest) && !live.has(digest)) await cache.delete(key);
        }
    }
    async function install() {
        if (!active.length) throw Error('请先启用一个代码包，或返回原版');
        if (active.length > 128) throw Error('同一组合最多 128 个包');
        const catalog = JSON.parse(new TextDecoder().decode(await get('mod-catalog.json')));
        const result = await api.resolve(await Promise.all(active.map(readPackage)), catalog, async (name) => {
            if (native && name.endsWith('.html')) {
                const data = native.original(name);
                if (!data) throw Error('缺少原始页面 ' + name);
                return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
            }
            return get(name);
        });
        const { key, lock, output } = result;
        const summary =
            lock.packages.map(([id, v]) => id + '@' + v).join(' → ') +
            '\n' +
            Object.entries(result.owners)
                .map(([p, ids]) => p + ' ← ' + ids.join(' + '))
                .join('\n');
        message(summary);
        if (
            localStorage.getItem('planet-code-' + key) !== JSON.stringify(lock) &&
            !confirm(
                '将运行第三方代码，具有同源存储、网络及可用原生接口的访问能力。请先备份存档。只启动你信任的代码。\n' +
                    summary.slice(0, 800)
            )
        )
            return;
        await activate();

        if (!native) {
            await put(lock.base, JSON.stringify(catalog.files));
            const tasks = Object.entries(catalog.files).filter(([name]) => !output.has(name));
            let done = 0;
            await Promise.all(
                Array.from({ length: 6 }, async () => {
                    while (tasks.length) {
                        const [name, digest] = tasks.pop();
                        const existing = await cache.match(url('blob-' + digest));
                        if (!existing || (await api.hash(await existing.arrayBuffer())) !== digest) {
                            const bytes = await get(name);
                            if ((await api.hash(bytes)) !== digest) throw Error('游戏基线过期 ' + name);
                            await put(digest, bytes);
                        }
                        if (++done % 20 === 0) message('正在准备离线资源 ' + done + ' / ' + (done + tasks.length));
                    }
                })
            );
        }
        for (const [name, digest] of lock.files) {
            if (digest) await put(digest, output.get(name));
        }
        if (native) {
            if (!native.mount(key, JSON.stringify(lock))) throw Error('Android 组合挂载失败');
        } else await cache.put(url('manifest-' + key), new Response(JSON.stringify(lock)));
        localStorage.setItem('planet-code-' + key, JSON.stringify(lock));
        message('已准备完成\n' + summary);
        location.assign(url(key + '/index.html'));
    }
    async function readPackage(key) {
        const cached = await cache.match(url('package-' + key));
        if (!cached) throw Error('缺少安装包 ' + key);
        const pkg = await api.unpack(new Uint8Array(await cached.arrayBuffer()));
        if (pkg.digest !== key) throw Error('安装包摘要不符 ' + key);
        return pkg;
    }
    async function remember(bytes) {
        const p = await api.unpack(bytes);
        await cache.put(url('package-' + p.digest), new Response(bytes));
        packages.set(p.digest, { meta: p.meta });
        return p.meta.name;
    }
    function saveBlob(blob, name) {
        const a = document.createElement('a');
        a.download = name;
        a.href = URL.createObjectURL(blob);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    async function checkedPackage(key) {
        const cached = await cache.match(url('package-' + key));
        if (!cached) throw Error('找不到 ' + key);
        const blob = await cached.blob();
        if ((await api.hash(await blob.arrayBuffer())) !== key)
            throw Error('安装包摘要不符，请重新导入原包或完整组合 ' + key);
        return blob;
    }
    async function exportSet() {
        if (!active.length) throw Error('请先启用代码包');
        if (active.length > 128) throw Error('同一组合最多 128 个包');
        const parts = [],
            list = [];
        for (const key of active) {
            const blob = await checkedPackage(key);
            parts.push(blob);
            list.push([key, blob.size]);
        }
        const header = new TextEncoder().encode(JSON.stringify({ format: 'planet-code-1', list }));
        const size = new DataView(new ArrayBuffer(4));
        size.setUint32(0, header.length);
        saveBlob(new Blob([size, header, ...parts], { type: 'application/octet-stream' }), 'planet-mods.planetmods');
    }
    async function importSet(file) {
        if (file.size < 4) throw Error('组合文件不完整');
        const n = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
        if (n > 65536) throw Error('组合文件头过大');
        const head = JSON.parse(await file.slice(4, 4 + n).text());
        if (head.format !== 'planet-code-1' || !Array.isArray(head.list) || !head.list.length || head.list.length > 128)
            throw Error('代码组合格式无效');
        let pos = 4 + n;
        const selected = new Set(),
            validated = [];
        for (const [key, length] of head.list) {
            if (!Number.isSafeInteger(length) || length < 1 || length > 134217728 || selected.has(key))
                throw Error('无效包长度或重复包');
            const blob = file.slice(pos, pos + length);
            const p = await api.unpack(new Uint8Array(await blob.arrayBuffer()));
            if (p.digest !== key) throw Error('组合中的安装包摘要不符');
            selected.add(key);
            validated.push({ key, meta: p.meta, blob });
            pos += length;
        }
        if (pos !== file.size) throw Error('组合长度不符');
        // Publish the selection only once every package is durable.
        const written = [];
        try {
            for (const { key, blob } of validated) {
                const existing = await cache.match(url('package-' + key));
                if (existing && (await api.hash(await existing.arrayBuffer())) === key) continue;
                await cache.put(url('package-' + key), new Response(blob));
                // A repaired pre-existing package must survive rollback of an unrelated addition.
                if (!existing) written.push(key);
            }
            localStorage.setItem(persist, JSON.stringify([...selected]));
        } catch (error) {
            await Promise.allSettled(written.map((key) => cache.delete(url('package-' + key))));
            throw error;
        }
        for (const { key, meta } of validated) packages.set(key, { meta });
        active.splice(0, active.length, ...selected);
        render();
        message('已还原 ' + active.length + ' 个代码包。请检查后启动。');
    }
    async function init() {
        if (!globalThis.caches) throw Error('本机缺少 Cache Storage 支持，请检查安全上下文');
        cache = await caches.open('planet-code-v1');
        for (const req of await cache.keys()) {
            if (!req.url.startsWith(url('package-'))) continue;
            try {
                const p = await api.unpack(new Uint8Array(await (await cache.match(req)).arrayBuffer()));
                if (req.url === url('package-' + p.digest)) packages.set(p.digest, { meta: p.meta });
            } catch (e) {
                message('无法读取旧包 ' + e.message);
            }
        }
        let prior;
        try {
            prior = JSON.parse(localStorage.getItem(persist) || '[]');
        } catch {
            prior = null;
        }
        if (Array.isArray(prior) && prior.every((k) => packages.has(k))) active.push(...new Set(prior));
        else message('上次选择不完整，已停用全部代码包。请重新导入缺失的包后再启用。');
        render();
        $('import').onchange = () =>
            action(async () => {
                const files = Array.from($('import').files);
                $('import').value = '';
                for (const f of files) {
                    if (f.name.toLowerCase().endsWith('.planetmods')) {
                        await locked(() => importSet(f));
                        continue;
                    }
                    if (f.size > 134217728) throw Error('单包不能超过 128 MiB');
                    const name = await locked(async () => remember(new Uint8Array(await f.arrayBuffer())));
                    message('已导入 ' + name + '，请启用后启动。');
                    render();
                }
            });
        $('exportSet').onclick = () => action(exportSet);
        $('launch').onclick = () => action(() => locked(install));
        if (!native && navigator.locks) void locked(reclaimOrphans).catch(() => {});
        if (location.hash === '#recover') message('代码组合缺失或损坏。请重新导入原包并启动，或返回原版游戏。');
        for (const k of Object.keys(localStorage).filter((s) => /^planet-code-[a-f0-9]{64}$/.test(s))) {
            const key = k.slice('planet-code-'.length);
            const raw = localStorage.getItem(k);
            if (!raw || (await api.hash(raw)) !== key) continue;
            const lock = JSON.parse(raw);
            $('history').append(
                button(key.slice(0, 12) + ' · ' + lock.packages.map((p) => p[0] + '@' + p[1]).join(' → '), async () => {
                    if (!confirm('重新加载已信任的代码组合 ' + key + '？')) return;
                    await activate();
                    location.assign(url(key + '/index.html'));
                })
            );
        }
    }
    init().catch((e) => message(e.message));
})();
