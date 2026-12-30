// Loaded in both documents. Tickets must be requested by the actual parent frame.
(() => {
    'use strict';
    const match = /\/__mods\/([a-f0-9]{64})\//.exec(location.pathname);
    // 两个入口都加载同一脚本。沿用页面的构建戳，让原版升级后首次挂载直接安装对应版本。
    const script = new URL(document.currentScript.src);
    const base = match
        ? new URL(location.pathname.slice(0, match.index + 1), location.origin)
        : new URL('../', script);
    const paths = {
        shell: 'index.html',
        engine: 'engine/index.html',
        globe: 'engine/globe/globe.html',
        citygen: 'engine/citygen/index.html'
    };
    const native = !!window.AndroidDownload;
    const unavailable = '本环境不支持代码组合，请使用本机启动器或 HTTPS。';
    async function active() {
        if (!navigator.serviceWorker) throw Error(unavailable);
        if (match) {
            const worker = navigator.serviceWorker.controller;
            if (!worker) throw Error('模组会话已失效，请返回原版');
            return worker;
        }
        const url = new URL('__mods/sw.js', base);
        url.search = script.search;
        const reg = await navigator.serviceWorker.register(url, { updateViaCache: 'none' });
        // 更新时旧 worker 仍可用。先等新版本自动激活，避免误用旧协议。
        const sw = reg.installing || reg.waiting || reg.active;
        if (!sw) throw Error(unavailable);
        if (sw.state !== 'activated')
            await new Promise((resolve, reject) => {
                let waiting;
                const timer = setTimeout(() => finish(Error('模组挂载服务启动超时')), 15000);
                function finish(error) {
                    sw.removeEventListener('statechange', check);
                    clearTimeout(timer);
                    clearTimeout(waiting);
                    if (error) reject(error);
                    else resolve();
                }
                function check() {
                    if (sw.state === 'activated') return finish();
                    if (sw.state === 'redundant') return finish(Error(unavailable));
                    if (sw.state === 'installed' && !waiting) {
                        waiting = setTimeout(() => {
                            if (reg.waiting === sw && reg.active && reg.active !== sw && sw.state === 'installed')
                                finish(Error('模组服务正在升级，请关闭其他模组窗口后重新启动'));
                        }, 1500);
                    }
                }
                sw.addEventListener('statechange', check);
                check();
            });
        return sw;
    }
    async function request(type, mountId, context) {
        const worker = await active();
        return new Promise((resolve, reject) => {
            const channel = new MessageChannel();
            const timer = setTimeout(
                () => {
                    channel.port1.close();
                    reject(Error('等待模组挂载超时'));
                },
                type === 'mod-ticket' && context === 'shell' ? 120000 : 30000
            );
            channel.port1.onmessage = ({ data }) => {
                clearTimeout(timer);
                channel.port1.close();
                if (data.error) reject(Error(data.error));
                else resolve(data);
            };
            worker.postMessage({ type, mountId, context, protocol: 2 }, [channel.port2]);
        });
    }
    window.__modCheck = async () => {
        if ((await request('mod-protocol')).protocol !== 2) throw Error('模组服务需要更新，请关闭旧窗口');
    };
    const attempts = new WeakMap();
    function waitForTarget(target, frame, id, context, submit, wrapped = false) {
        return new Promise((resolve, reject) => {
            const attempt = crypto.randomUUID();
            if (frame) target.searchParams.set('modRequest', attempt);
            const key = frame || window;
            attempts.set(key, attempt);
            const event = frame ? 'load' : 'pagehide';
            const timer = setTimeout(() => finish(Error('模组导航超时，请重试 ' + context)), 45000);
            function finish(error) {
                clearTimeout(timer);
                key.removeEventListener(event, loaded);
                if (error) reject(error);
                else resolve();
            }
            function loaded() {
                if (attempts.get(key) !== attempt) return finish(Error('已切换导航任务'));
                if (!frame) return finish();
                try {
                    const child = frame.contentWindow;
                    if (child.location.href === 'about:blank') return;
                    if (new URL(child.location.href).searchParams.get('modRequest') !== attempt) return;
                    const boot = child.__modBoot;
                    if (
                        child.location.pathname !== target.pathname ||
                        child.document.title === '模组启动中止' ||
                        (wrapped && !boot) ||
                        (boot &&
                            (!boot.ready || boot.mountId !== id || boot.context !== context || boot.protocol !== 2))
                    )
                        throw Error('模组入口未就绪 ' + context + ' ' + (boot?.error || ''));
                    finish();
                } catch (error) {
                    finish(error);
                }
            }
            key.addEventListener(event, loaded);
            try {
                submit();
            } catch (e) {
                finish(e);
            }
        });
    }
    window.__modNavigate = async (id, context, frame, hash = '') => {
        if (!/^[a-f0-9]{64}$/.test(id) || !Object.hasOwn(paths, context) || (hash && (typeof hash !== 'string' || !/^#[^#\r\n]+$/.test(hash))))
            throw Error('无效的组合入口');
        const target = new URL('__mods/' + id + '/' + paths[context], base);
        if (context === 'citygen') target.search = '?embed=1';
        target.hash = hash;
        if (native && frame) {
            const wrapped = Boolean(
                window.__modWrappedPaths?.has(paths[context]) ||
                window.parent?.__modWrappedPaths?.has(paths[context])
            );
            return waitForTarget(target, frame, id, context, () => {
                frame.src = target.href;
            }, wrapped);
        }
        const { ticket, path, wrapped } = await request('mod-ticket', id, context);
        if (!ticket || path !== paths[context]) throw Error('模组入口目录不一致，请更新游戏');
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = target.href;
        if (frame) {
            if (!frame.isConnected || !frame.contentWindow) throw Error('目标窗口已关闭');
            if (!frame.name) frame.name = 'mod-' + crypto.randomUUID();
            frame.contentWindow.name = frame.name;
            form.target = frame.name;
        }
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'ticket';
        input.value = ticket;
        form.append(input);
        document.body.append(form);
        try {
            return await waitForTarget(target, frame, id, context, () => {
                form.action = target.href;
                form.submit();
            }, wrapped);
        } finally {
            form.remove();
        }
    };
    window.__modMount = match?.[1];
    if (window !== top) return;
    window.__modVanilla = async () => {
        if (native) {
            location.href = 'planetmods://vanilla';
            return;
        }
        if (match) await request('mod-revoke', match[1]).catch(() => {});
        location.replace(base.href);
    };
    if (!match || native) return;
    function recover() {
        window.__modExpired = true;
        if (document.hidden || document.getElementById('modRecovery')) return;
        const notice = document.createElement('dialog');
        notice.id = 'modRecovery';
        notice.textContent = '模组会话无法续期，资源可能已更新。请先备份未保存的世界，再返回原版重新启动。';
        const close = document.createElement('button');
        close.textContent = '先备份';
        close.onclick = () => notice.remove();
        notice.addEventListener('close', () => notice.remove());
        const exit = document.createElement('button');
        exit.textContent = '返回原版';
        exit.onclick = window.__modVanilla;
        notice.append(close, exit);
        document.body.append(notice);
        notice.showModal();
    }
    const renew = () => request('mod-keepalive', match[1]).catch(recover);
    setInterval(renew, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) window.__modExpired ? recover() : void renew();
    });
    addEventListener('pageshow', (event) => {
        if (event.persisted) request('mod-resume', match[1]).catch(recover);
    });
    navigator.serviceWorker?.addEventListener('message', (event) => {
        if (event.data?.type === 'mod-invalid') recover();
        if (event.data?.type === 'mod-revoked') location.replace(base.href);
    });
})();
