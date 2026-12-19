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
                        await cache.delete(url('package-' + k));
                        packages.delete(k);
                        render();
                    })
                );
            row.append(
                button('导出', async () => {
                    const a = document.createElement('a');
                    a.download = p.meta.id + '-' + p.meta.version + '.zip';
                    a.href = URL.createObjectURL(await (await cache.match(url('package-' + k))).blob());
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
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
    async function install() {
        if (!active.length) throw Error('请先启用一个代码包，或返回原版');
        const catalog = JSON.parse(new TextDecoder().decode(await get('mod-catalog.json')));
        const result = await api.resolve(
            active.map((k) => packages.get(k)),
            catalog,
            async (name) => {
                if (native && name.endsWith('.html')) {
                    const data = native.original(name);
                    if (!data) throw Error('缺少原始页面 ' + name);
                    return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
                }
                return get(name);
            }
        );
        const { key, lock, output } = result;
        const summary =
            lock.packages.map(([id, v]) => id + '@' + v).join(' → ') +
            '\n' +
            Object.entries(result.owners)
                .map(([p, ids]) => p + ' ← ' + ids.join(' + '))
                .join('\n');
        message(summary);
        if (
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
                        if (!existing) {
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
    async function init() {
        if (!globalThis.caches) throw Error('本机缺少 Cache Storage 支持，请检查安全上下文');
        cache = await caches.open('planet-code-v1');
        for (const req of await cache.keys()) {
            if (!req.url.startsWith(url('package-'))) continue;
            try {
                const p = await api.unpack(new Uint8Array(await (await cache.match(req)).arrayBuffer()));
                if (req.url === url('package-' + p.digest)) packages.set(p.digest, p);
            } catch (e) {
                message('无法读取旧包 ' + e.message);
            }
        }
        const prior = JSON.parse(localStorage.getItem(persist) || '[]');
        active.push(...prior.filter((k) => packages.has(k)));
        render();
        $('import').onchange = () =>
            action(async () => {
                const files = Array.from($('import').files);
                $('import').value = '';
                for (const f of files) {
                    if (f.size > 134217728) throw Error('单包不能超过 128 MiB');
                    const data = new Uint8Array(await f.arrayBuffer()),
                        p = await api.unpack(data);
                    await cache.put(url('package-' + p.digest), new Response(data));
                    packages.set(p.digest, p);
                    message('已导入 ' + p.meta.name + '，请启用后启动。');
                    render();
                }
            });
        $('launch').onclick = () => action(install);
        for (const k of Object.keys(localStorage).filter((s) => /^planet-code-[a-f0-9]{64}$/.test(s))) {
            const key = k.slice('planet-code-'.length);
            const lock = JSON.parse(localStorage.getItem(k));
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
