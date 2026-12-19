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
    // Output blobs belong to a saved world. Never insert raw bytes into the JSON state.
    function assetSlot(state, owner, name) {
        if (!G.WorldAssets || state?.codeMount !== root[1]) throw Error('仅能在当前组合的引擎页面访问世界资源');
        if (
            typeof owner !== 'string' ||
            !/^[a-z][a-z0-9.-]{0,63}$/.test(owner) ||
            typeof name !== 'string' ||
            !/^[a-zA-Z0-9._-]{1,96}$/.test(name)
        )
            throw Error('模组资源标识无效');
        return owner + '/' + name;
    }
    async function writeAsset(state, owner, name, data) {
        const slot = assetSlot(state, owner, name);
        if (!(data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data)))
            throw Error('需要二进制数据');
        const blob = new Blob([data], { type: 'application/octet-stream' });
        const { hash, byteLength, mime } = await G.WorldAssets.put(blob);
        assetSlot(state, owner, name);
        state.codeAssets = { ...state.codeAssets, [slot]: { hash, byteLength, mime } };
        return hash;
    }
    async function readAsset(state, owner, name) {
        const slot = assetSlot(state, owner, name);
        const ref = state.codeAssets?.[slot];
        if (!ref) return null;
        const blob = await G.WorldAssets.get(ref.hash);
        if (blob.size !== ref.byteLength) throw Error('模组资源长度不符');
        return blob;
    }
    function unlinkAsset(state, owner, name) {
        const slot = assetSlot(state, owner, name);
        if (!state.codeAssets?.[slot]) return false;
        const next = { ...state.codeAssets };
        delete next[slot];
        if (Object.keys(next).length) state.codeAssets = next;
        else delete state.codeAssets;
        return true;
    }
    // A migration is only offered for a source mount explicitly supported by this build.
    const migrations = new Map();
    function registerMigration(source, convert) {
        if (
            typeof source !== 'string' ||
            !/^[a-f0-9]{64}$/.test(source) ||
            source === root[1] ||
            typeof convert !== 'function'
        )
            throw Error('需要旧组合完整摘要和转换函数');
        if (migrations.has(source)) throw Error('旧组合迁移重复注册');
        const handler = (args) => convert(args);
        migrations.set(source, handler);
        return () => migrations.get(source) === handler && migrations.delete(source);
    }
    async function migrateState(original) {
        const from = original?.codeMount;
        const convert = migrations.get(from);
        if (!convert) throw Error('当前组合没有为此存档声明迁移规则');
        const state = structuredClone(original);
        const previousResult = state.systemResult;
        delete state.systemResult;
        state.codeMount = root[1];
        await convert({ from, to: root[1], state, previousResult });
        if (state.codeMount !== root[1]) throw Error('迁移改变了目标组合');
        delete state.systemResult;
        return structuredClone(state);
    }
    const api = {
        registerMigration,
        canMigrate: (source) => migrations.has(source),
        migrateState,
        writeAsset,
        readAsset,
        unlinkAsset,
        key: root[1],
        resolveAsset: (path) => new URL(path, root[0]).href,
        on,
        run,
        registerSystem,
        register,
        entries: (kind) => [...(collections.get(kind) ?? [])],
        has: (stage) => !!listeners.get(stage)?.size,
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
