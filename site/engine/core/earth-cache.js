/* 个人地球保存一次完整推演。固定地形由实测底图提供，历史明细在打开时间线时解包。 */
(function (G) {
    'use strict';
    const table = 'world', logs = ['campaigns', 'effects', 'armies'];
    const lazyHistory = new WeakMap();
    let database;
    function open() {
        if (!database) database = new Promise((resolve, reject) => {
            const req = indexedDB.open('planet-personal-earth', 1);
            req.onupgradeneeded = () => req.result.createObjectStore(table);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return database;
    }
    async function stored(mode, visit) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(table, mode);
            const result = visit(tx.objectStore(table));
            tx.oncomplete = () => resolve(result?.result);
            tx.onerror = tx.onabort = () => reject(tx.error || Error('个人地球快照未写入'));
        });
    }
    const compress = blob => new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const expand = blob => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip')));
    async function eachPair(list, run) {
        for (let i = 0; i < list.length; i += 2)
            await Promise.all(list.slice(i, i + 2).map((item, offset) => run(item, i + offset)));
    }
    // 保持道路、流域等跨图层引用的同一性。大栅格独立压缩，保留原始数据类型和精度。
    function graph(root, replace) {
        const seen = new WeakMap();
        function visit(value) {
            if (typeof value === 'function') return undefined;
            if (!value || typeof value !== 'object') return value;
            if (seen.has(value)) return seen.get(value);
            const leaf = replace(value);
            if (leaf !== undefined) { seen.set(value, leaf); return leaf; }
            if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) return value;
            const out = Array.isArray(value) ? new Array(value.length) : value instanceof Set ? new Set() : value instanceof Map ? new Map() : {};
            seen.set(value, out);
            if (out instanceof Set) { for (const item of value) out.add(visit(item)); }
            else if (out instanceof Map) { for (const [key, item] of value) out.set(visit(key), visit(item)); }
            else { for (const key of Object.keys(value)) out[key] = visit(value[key]); }
            return out;
        }
        return visit(root);
    }
    async function save(key, world) {
        const mil = world.Hc.Pol.military, root = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        const arrays = [], packed = [], archives = {};
        const exclude = new Set(logs.map(name => mil[name]));
        const body = graph(root, value => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { earthArray: index };
            }
        });
        await eachPair(arrays, async (value, i) => {
            packed[i] = { type: value.constructor.name, bytes: await compress(new Blob([value])) };
        });
        for (const name of logs) {
            const rows = mil[name], size = name === 'campaigns' ? 64 : 1024;
            const chunks = archives[name] = [];
            for (let i = 0; i < rows.length; i += size)
                chunks.push(await compress(new Blob([JSON.stringify(rows.slice(i, i + size))])));
        }
        await stored('readwrite', store => {
            store.put({ body, packed, archives }, 'snapshot');
            store.put(key, 'signature');
        });
    }
    async function read(key) {
        // 同一事务读取签名和快照，另一个标签页无法在中途换入不同种子的结果。
        const data = await stored('readonly', store => {
            const req = store.get('signature'), result = {};
            req.onsuccess = () => {
                if (req.result === key) {
                    const read = store.get('snapshot');
                    read.onsuccess = () => { result.result = read.result; };
                }
            };
            return result;
        });
        if (!data) return null;
        const arrays = [];
        await eachPair(data.packed, async ({type, bytes}, i) => {
            arrays[i] = new G[type](await expand(bytes).arrayBuffer());
        });
        const world = graph(data.body, value => Object.hasOwn(value, 'earthArray') ? arrays[value.earthArray] : undefined);
        lazyHistory.set(world.Hc.Pol.military, { archives: data.archives });
        return world;
    }
    function history(military) {
        const pending = military && lazyHistory.get(military);
        if (!pending) return null;
        return pending.job ||= (async () => {
            const result = {};
            for (const name of logs) {
                const rows = result[name] = [];
                for (const blob of pending.archives[name])
                    rows.push(...await expand(blob).json());
            }
            Object.assign(military, result);
            lazyHistory.delete(military);
        })().catch(error => { pending.job = null; throw error; });
    }
    G.EarthCache = { save, read, history };
})(typeof self !== 'undefined' ? self : window);
