/* 个人地球保存一次完整推演。固定地形由实测底图提供，历史明细在打开时间线时解包。 */
(function (G: any) {
    'use strict';
    const table = 'world', logs = ['campaigns', 'effects', 'armies'];
    const lazyHistory = new WeakMap<any, any>();
    let database: any;
    function open() {
        if (!database) {
            // 打开失败/被占用时不缓存坏 Promise：清缓存让下次调用重试（与 WorldStore.openDb 同口径）；
            // onblocked 时先记标记，迟到的连接直接关掉拒绝，避免跨标签页升级卡死时连接悬挂。
            const pending = new Promise((resolve, reject) => {
                const req = indexedDB.open('planet-personal-earth', 1);
                let blocked = false;
                req.onupgradeneeded = () => req.result.createObjectStore(table);
                req.onsuccess = () => {
                    const db = req.result;
                    if (blocked) {
                        db.close();
                        reject(Error('个人地球存储被其他页面占用'));
                        return;
                    }
                    db.onversionchange = () => { db.close(); if (database === pending) database = undefined; };
                    db.onclose = () => { if (database === pending) database = undefined; };
                    resolve(db);
                };
                req.onerror = () => reject(req.error || Error('个人地球存储打开失败'));
                req.onblocked = () => { blocked = true; reject(Error('个人地球存储被其他页面占用')); };
            });
            pending.catch(() => { if (database === pending) database = undefined; });
            database = pending;
        }
        return database;
    }
    async function stored(mode: any, visit: any) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(table, mode);
            const result = visit(tx.objectStore(table));
            tx.oncomplete = () => resolve(result?.result);
            tx.onerror = tx.onabort = () => reject(tx.error || Error('个人地球快照未写入'));
        });
    }
    const compress = (blob: any) => new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const expand = (blob: any) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip')));
    async function eachPair(list: any, run: any) {
        for (let i = 0; i < list.length; i += 2)
            await Promise.all(list.slice(i, i + 2).map((item: any, offset: number) => run(item, i + offset)));
    }
    // 保持道路、流域等跨图层引用的同一性。大栅格独立压缩，保留原始数据类型和精度。
    function graph(root: any, replace: any) {
        const seen = new WeakMap();
        function visit(value: any) {
            if (typeof value === 'function') return undefined;
            if (!value || typeof value !== 'object') return value;
            if (seen.has(value)) return seen.get(value);
            const leaf = replace(value);
            if (leaf !== undefined) { seen.set(value, leaf); return leaf; }
            if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) return value;
            const out: any = Array.isArray(value) ? new Array(value.length) : value instanceof Set ? new Set() : value instanceof Map ? new Map() : {};
            seen.set(value, out);
            if (out instanceof Set) { for (const item of value) out.add(visit(item)); }
            else if (out instanceof Map) { for (const [key, item] of value) out.set(visit(key), visit(item)); }
            else { for (const key of Object.keys(value)) out[key] = visit(value[key]); }
            return out;
        }
        return visit(root);
    }
    async function save(key: any, world: any) {
        const mil = world.Hc.Pol.military, root = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        const arrays: any[] = [], packed: any[] = [], archives: any = {};
        const exclude = new Set(logs.map(name => mil[name]));
        const body = graph(root, (value: any) => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { earthArray: index };
            }
        });
        await eachPair(arrays, async (value: any, i: number) => {
            packed[i] = { type: value.constructor.name, bytes: await compress(new Blob([value])) };
        });
        for (const name of logs) {
            const rows = mil[name], size = name === 'campaigns' ? 64 : 1024;
            const chunks: any[] = archives[name] = [];
            for (let i = 0; i < rows.length; i += size)
                chunks.push(await compress(new Blob([JSON.stringify(rows.slice(i, i + size))])));
        }
        await stored('readwrite', (store: any) => {
            store.put({ body, packed, archives }, 'snapshot');
            store.put(key, 'signature');
        });
    }
    async function read(key: any) {
        // 同一事务读取签名和快照，另一个标签页无法在中途换入不同种子的结果。
        const data: any = await stored('readonly', (store: any) => {
            const req = store.get('signature'), result: any = {};
            req.onsuccess = () => {
                if (req.result === key) {
                    const read = store.get('snapshot');
                    read.onsuccess = () => { result.result = read.result; };
                }
            };
            return result;
        });
        if (!data) return null;
        const arrays: any[] = [];
        await eachPair(data.packed, async ({type, bytes}: any, i: number) => {
            arrays[i] = new G[type](await expand(bytes).arrayBuffer());
        });
        const world = graph(data.body, (value: any) => Object.hasOwn(value, 'earthArray') ? arrays[value.earthArray] : undefined);
        lazyHistory.set(world.Hc.Pol.military, { archives: data.archives });
        return world;
    }
    function history(military: any) {
        const pending = military && lazyHistory.get(military);
        if (!pending) return null;
        return pending.job ||= (async () => {
            const result: any = {};
            for (const name of logs) {
                const rows: any[] = result[name] = [];
                for (const blob of pending.archives[name])
                    rows.push(...await expand(blob).json());
            }
            Object.assign(military, result);
            lazyHistory.delete(military);
        })().catch(error => { pending.job = null; throw error; });
    }
    G.EarthCache = { save, read, history };
})(typeof self !== 'undefined' ? self : window);
