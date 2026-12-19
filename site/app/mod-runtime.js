(function (G) {
    'use strict';
    const root = location.href.match(/^.*\/__mods\/([a-f0-9]{64})\//);
    if (!root || G.PlanetMods) return;
    const listeners = new Map(),
        systems = new Map(),
        collections = new Map();
    function on(stage, fn) {
        if (typeof fn !== 'function') throw Error('扩展需要回调函数');
        if (!listeners.has(stage)) listeners.set(stage, new Set());
        const list = listeners.get(stage);
        const listener = (args) => fn(args);
        list.add(listener);
        return () => list.delete(listener);
    }
    function run(stage, context) {
        for (const fn of listeners.get(stage) ?? []) {
            const result = fn(context);
            if (result?.then) throw Error(stage + ' 阶段只接受同步计算');
        }
    }
    function register(kind, id, value) {
        if (!collections.has(kind)) collections.set(kind, new Map());
        const bag = collections.get(kind);
        if (bag.has(id)) throw Error('扩展 ID 重复 ' + kind + '/' + id);
        bag.set(id, value);
        return () => bag.get(id) === value && bag.delete(id);
    }
    function registerSystem(id, hooks) {
        if (systems.has(id)) throw Error('系统已存在 ' + id);
        const entries = Object.entries(hooks);
        if (entries.some(([, fn]) => typeof fn !== 'function')) throw Error('系统需要回调函数');
        const off = entries.map(([key, fn]) => on(key, fn));
        systems.set(id, off);
        return () => {
            if (systems.get(id) !== off) return;
            off.forEach((f) => f());
            systems.delete(id);
        };
    }
    const api = {
        key: root[1],
        resolveAsset: (path) => new URL(path, root[0]).href,
        on,
        run,
        registerSystem,
        register,
        entries: (kind) => [...(collections.get(kind) ?? [])],
        registerStage: on,
        registerRenderer: (id, value) => api.registerLayer(id, value),
        registerContent: (id, value) => register('content', id, value),
        registerPanel(id, render) {
            if (!G.document || typeof render !== 'function') throw Error('面板需要页面和绘制函数');
            const remove = register('panel', id, render);
            const box = G.document.createElement('dialog'),
                close = G.document.createElement('button'),
                body = G.document.createElement('section');
            close.textContent = '关闭';
            close.onclick = () => box.close();
            box.append(close, body);
            const open = (data) => {
                if (!box.isConnected) G.document.body.append(box);
                body.replaceChildren();
                render(body, data);
                if (!box.open) box.showModal();
            };
            open.dispose = () => {
                box.remove();
                remove();
            };
            return open;
        },
        registerLayer: (id, value) => {
            if (typeof value !== 'function') throw Error('图层需要绘制函数');
            const remove = register('layer', id, value),
                off = on('map.draw', (args) => {
                    args.ctx.save();
                    try {
                        value(args);
                    } finally {
                        args.ctx.restore();
                    }
                });
            return () => {
                off();
                remove();
            };
        }
    };
    Object.defineProperty(G, 'PlanetMods', { value: Object.freeze(api) });
    if (G.document)
        G.addEventListener('DOMContentLoaded', () => run('page.ready', { document: G.document }), { once: true });
})(globalThis);
