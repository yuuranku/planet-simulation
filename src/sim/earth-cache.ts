/* 个人地球保存一次完整推演。固定地形由实测底图提供，历史明细在打开时间线时解包。 */
(function (G: any) {
    'use strict';
    interface EarthMilitaryRecord {
        campaigns: unknown[];
        effects: unknown[];
        armies: unknown[];
        [key: string]: unknown;
    }
    interface EarthWorldInput {
        K: unknown;
        Cl: unknown;
        Hy: unknown;
        Cv: unknown;
        historyCv: unknown;
        Hc: { Pol: { military: EarthMilitaryRecord }; [key: string]: unknown };
        generationMs: unknown;
    }
    interface PackedArrayEntry {
        type: string;
        bytes: Blob;
    }
    interface EarthCacheSnapshot {
        body: unknown;
        packed: PackedArrayEntry[];
        archives: Record<string, Blob[]>;
    }
    interface LazyEarthHistory {
        archives: Record<string, Blob[]>;
        job?: Promise<void> | null;
    }
    const table = 'world', logs = ['campaigns', 'effects', 'armies'] as const;
    const lazyHistory = new WeakMap<object, LazyEarthHistory>();
    let database: Promise<IDBDatabase> | undefined;
    function open(): Promise<IDBDatabase> {
        if (!database) {
            // 打开失败/被占用时不缓存坏 Promise：清缓存让下次调用重试（与 WorldStore.openDb 同口径）；
            // onblocked 时先记标记，迟到的连接直接关掉拒绝，避免跨标签页升级卡死时连接悬挂。
            const pending = new Promise<IDBDatabase>((resolve, reject) => {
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
    async function stored<T>(mode: IDBTransactionMode, visit: (store: IDBObjectStore) => { result?: T | undefined } | void): Promise<T | undefined> {
        const db = await open();
        return new Promise<T | undefined>((resolve, reject) => {
            const tx = db.transaction(table, mode);
            const result = visit(tx.objectStore(table));
            tx.oncomplete = () => resolve(result?.result);
            tx.onerror = tx.onabort = () => reject(tx.error || Error('个人地球快照未写入'));
        });
    }
    const compress = (blob: Blob) => new Response(blob.stream().pipeThrough(new CompressionStream('gzip') as ReadableWritablePair<Uint8Array, Uint8Array>)).blob();
    const expand = (blob: Blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip') as ReadableWritablePair<Uint8Array, Uint8Array>));
    async function eachPair<T>(list: T[], run: (item: T, index: number) => Promise<void>): Promise<void> {
        for (let i = 0; i < list.length; i += 2)
            await Promise.all(list.slice(i, i + 2).map((item: T, offset: number) => run(item, i + offset)));
    }
    // 保持道路、流域等跨图层引用的同一性。大栅格独立压缩，保留原始数据类型和精度。
    function graph(root: unknown, replace: (value: object) => unknown): unknown {
        const seen = new WeakMap<object, unknown>();
        function visit(value: unknown): unknown {
            if (typeof value === 'function') return undefined;
            if (!value || typeof value !== 'object') return value;
            if (seen.has(value)) return seen.get(value);
            const leaf = replace(value);
            if (leaf !== undefined) { seen.set(value, leaf); return leaf; }
            if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || value instanceof Blob) return value;
            const out: unknown = Array.isArray(value) ? new Array<unknown>(value.length) : value instanceof Set ? new Set<unknown>() : value instanceof Map ? new Map<unknown, unknown>() : {};
            seen.set(value, out);
            if (out instanceof Set && value instanceof Set) { for (const item of value) out.add(visit(item)); }
            else if (out instanceof Map && value instanceof Map) { for (const [key, item] of value) out.set(visit(key), visit(item)); }
            else {
                const src = value as Record<string, unknown>;
                const dst = out as Record<string, unknown>;
                for (const key of Object.keys(src)) dst[key] = visit(src[key]);
            }
            return out;
        }
        return visit(root);
    }
    async function save(key: unknown, world: EarthWorldInput): Promise<void> {
        const mil = world.Hc.Pol.military, root = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        const arrays: ArrayBufferView[] = [], packed: PackedArrayEntry[] = [], archives: Record<string, Blob[]> = {};
        const exclude = new Set<object>(logs.map(name => mil[name]));
        const body = graph(root, (value: object): unknown => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { earthArray: index };
            }
            return undefined;
        });
        await eachPair(arrays, async (value: ArrayBufferView, i: number) => {
            packed[i] = { type: value.constructor.name, bytes: await compress(new Blob([value as BlobPart])) };
        });
        for (const name of logs) {
            const rows = mil[name], size = name === 'campaigns' ? 64 : 1024;
            const chunks: Blob[] = archives[name] = [];
            for (let i = 0; i < rows.length; i += size)
                chunks.push(await compress(new Blob([JSON.stringify(rows.slice(i, i + size))])));
        }
        await stored('readwrite', (store: IDBObjectStore) => {
            store.put({ body, packed, archives }, 'snapshot');
            store.put(key, 'signature');
        });
    }
    async function read(key: unknown): Promise<EarthWorldInput | null> {
        // 同一事务读取签名和快照，另一个标签页无法在中途换入不同种子的结果。
        const data = await stored<EarthCacheSnapshot>('readonly', (store: IDBObjectStore) => {
            const req = store.get('signature'), result: { result?: EarthCacheSnapshot | undefined } = {};
            req.onsuccess = () => {
                if (req.result === key) {
                    const read = store.get('snapshot');
                    read.onsuccess = () => { result.result = read.result as EarthCacheSnapshot | undefined; };
                }
            };
            return result;
        });
        if (!data) return null;
        const arrays: ArrayBufferView[] = [];
        await eachPair(data.packed, async ({ type, bytes }: PackedArrayEntry, i: number) => {
            const Ctor = G[type] as new (buffer: ArrayBuffer) => ArrayBufferView;
            arrays[i] = new Ctor(await expand(bytes).arrayBuffer());
        });
        const world = graph(data.body, (value: object) => Object.hasOwn(value, 'earthArray') ? arrays[(value as { earthArray: number }).earthArray] : undefined) as EarthWorldInput;
        lazyHistory.set(world.Hc.Pol.military, { archives: data.archives });
        return world;
    }
    function history(military: EarthMilitaryRecord | null | undefined): Promise<void> | null {
        const pending = military ? lazyHistory.get(military) : undefined;
        if (!pending) return null;
        return pending.job ||= (async () => {
            const result: Record<string, unknown[]> = {};
            for (const name of logs) {
                const rows: unknown[] = result[name] = [];
                for (const blob of pending.archives[name])
                    rows.push(...await expand(blob).json() as unknown[]);
            }
            Object.assign(military!, result);
            lazyHistory.delete(military!);
        })().catch((error: unknown) => { pending.job = null; throw error; });
    }
    G.EarthCache = { save, read, history };
})(typeof self !== 'undefined' ? self : window);
