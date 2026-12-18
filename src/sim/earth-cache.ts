/* 个人地球快照兼容层：实现收归 world-snapshot 通用快照，本模块只保留地球签名与旧快照回退读取。
   新写入走通用快照库并在旧库只写签名标记；旧 planet-personal-earth 快照仍按原格式还原读取。 */

interface EarthMilitary {
    campaigns?: unknown[];
    effects?: unknown[];
    armies?: unknown[];
    [key: string]: unknown;
}

interface EarthWorld {
    K?: unknown;
    Cl?: unknown;
    Hy?: unknown;
    Cv?: unknown;
    historyCv?: unknown;
    Hc?: { Pol?: { military?: EarthMilitary }; [key: string]: unknown };
    generationMs?: unknown;
    M?: unknown;
    [key: string]: unknown;
}

interface EarthPacked {
    type: string;
    bytes: Blob;
}

interface EarthLegacySnapshot {
    body: unknown;
    packed: EarthPacked[];
    archives: Record<string, Blob[]>;
}

interface EarthSnapshotApi {
    save(signature: string, world: EarthWorld): Promise<void>;
    read(signature: string): Promise<EarthWorld | null>;
    history(military: EarthMilitary | undefined): Promise<void> | null;
    registerHistory(military: EarthMilitary, archives: Record<string, Blob[]>): void;
}

interface EarthCacheApi {
    save(key: unknown, world: EarthWorld): Promise<void>;
    read(key: unknown): Promise<EarthWorld | null>;
    history(military: EarthMilitary | undefined): Promise<void> | null;
}

type EarthArrayCtor = new (buffer: ArrayBuffer) => ArrayBufferView;

interface EarthCacheScope {
    indexedDB: IDBFactory;
    CompressionStream?: typeof CompressionStream;
    DecompressionStream?: typeof DecompressionStream;
    WorldSnapshot?: EarthSnapshotApi;
    EarthCache?: EarthCacheApi;
}

(function (G: EarthCacheScope) {
    'use strict';
    const DB_NAME = 'planet-personal-earth';
    const ARRAY_CTORS: Record<string, EarthArrayCtor | undefined> = {
        Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
        Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array
    };
    const LOGS = ['campaigns', 'effects', 'armies'] as const;
    let database: Promise<IDBDatabase> | undefined;

    function open(): Promise<IDBDatabase> {
        if (!database) {
            const pending = new Promise<IDBDatabase>((resolve, reject) => {
                if (!G.indexedDB) { reject(new Error('个人地球存储打开失败')); return; }
                const req = G.indexedDB.open(DB_NAME, 1);
                let blocked = false;
                req.onupgradeneeded = () => req.result.createObjectStore('world');
                req.onerror = () => reject(req.error || new Error('个人地球存储打开失败'));
                req.onblocked = () => { blocked = true; reject(new Error('个人地球存储被其他页面占用')); };
                req.onsuccess = () => {
                    const db = req.result;
                    if (blocked) { db.close(); if (database === pending) database = undefined; reject(new Error('个人地球存储被其他页面占用')); return; }
                    db.onversionchange = () => { db.close(); if (database === pending) database = undefined; };
                    db.onclose = () => { if (database === pending) database = undefined; };
                    resolve(db);
                };
            });
            pending.catch(() => { if (database === pending) database = undefined; });
            database = pending;
        }
        return database;
    }

    const compress = (blob: Blob): Promise<Blob> => {
        if (typeof G.CompressionStream !== 'function') return Promise.resolve(blob);
        return new Response(blob.stream().pipeThrough(new G.CompressionStream('gzip'))).blob();
    };
    const expandStream = (blob: Blob): ReadableStream<Uint8Array> => {
        return typeof G.DecompressionStream === 'function'
            ? blob.stream().pipeThrough(new G.DecompressionStream('gzip'))
            : blob.stream();
    };

    async function eachPair<T>(list: T[], run: (item: T, index: number) => Promise<void>): Promise<void> {
        for (let i = 0; i < list.length; i += 2) await Promise.all(list.slice(i, i + 2).map((item, offset) => run(item, i + offset)));
    }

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
            else if (out instanceof Map && value instanceof Map) { for (const [k, v] of value) out.set(visit(k), visit(v)); }
            else {
                const src = value as Record<string, unknown>, dst = out as Record<string, unknown>;
                for (const key of Object.keys(src)) dst[key] = visit(src[key]);
            }
            return out;
        }
        return visit(root);
    }

    // 通用快照模块不可用时的旧格式写入（与原 EarthCache.save 逐字等价的存取形状）。
    async function saveLegacy(key: unknown, world: EarthWorld): Promise<void> {
        const mil = world.Hc?.Pol?.military;
        const root: Record<string, unknown> = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        if (world.M !== undefined) root['M'] = world.M;
        const arrays: ArrayBufferView[] = [], packed: EarthPacked[] = [], archives: Record<string, Blob[]> = {};
        const exclude = new Set<object>();
        if (mil) for (const name of LOGS) { const v = mil[name]; if (v && typeof v === 'object') exclude.add(v); }
        const body = graph(root, (value: object): unknown => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { earthArray: index };
            }
            return undefined;
        });
        await eachPair(arrays, async (value, i) => {
            packed[i] = { type: value.constructor.name, bytes: await compress(new Blob([value as BlobPart])) };
        });
        if (mil) {
            for (const name of LOGS) {
                const rows = Array.isArray(mil[name]) ? mil[name] as unknown[] : [];
                const size = name === 'campaigns' ? 64 : 1024;
                const chunks: Blob[] = archives[name] = [];
                for (let i = 0; i < rows.length; i += size) chunks.push(await compress(new Blob([JSON.stringify(rows.slice(i, i + size))])));
            }
        }
        const snap: EarthLegacySnapshot = { body, packed, archives };
        const db = await open();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('world', 'readwrite');
            const store = tx.objectStore('world');
            store.put(snap, 'snapshot');
            store.put(key, 'signature');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error || new Error('个人地球旧快照写入失败'));
            tx.onabort = () => reject(tx.error || new Error('个人地球旧快照写入中断'));
        });
    }

    async function readLegacy(key: unknown): Promise<EarthWorld | null> {
        const db = await open();
        const snap = await new Promise<EarthLegacySnapshot | null>((resolve, reject) => {
            const tx = db.transaction('world', 'readonly');
            const store = tx.objectStore('world');
            const sig = store.get('signature');
            let found: EarthLegacySnapshot | null = null;
            sig.onsuccess = () => {
                if (sig.result !== key) return;
                const one = store.get('snapshot');
                one.onsuccess = () => { found = (one.result as EarthLegacySnapshot | undefined) ?? null; };
                one.onerror = () => reject(one.error || new Error('个人地球快照读取失败'));
            };
            sig.onerror = () => reject(sig.error || new Error('个人地球快照读取失败'));
            tx.oncomplete = () => resolve(found);
            tx.onerror = () => reject(tx.error || new Error('个人地球快照读取失败'));
            tx.onabort = () => reject(tx.error || new Error('个人地球快照读取中断'));
        });
        if (!snap) return null;
        const arrays: ArrayBufferView[] = [];
        await eachPair(snap.packed, async ({ type, bytes }, i) => {
            const Ctor = ARRAY_CTORS[type];
            if (!Ctor) throw new Error('个人地球快照包含未知数组类型：' + type);
            arrays[i] = new Ctor(await new Response(expandStream(bytes)).arrayBuffer());
        });
        const world = graph(snap.body, (value: object) => {
            const hit = (value as Record<string, unknown>)['earthArray'];
            return typeof hit === 'number' ? arrays[hit] : undefined;
        }) as EarthWorld;
        const mil = world.Hc?.Pol?.military;
        if (mil && G.WorldSnapshot) G.WorldSnapshot.registerHistory(mil, snap.archives);
        return world;
    }

    async function save(key: unknown, world: EarthWorld): Promise<void> {
        if (G.WorldSnapshot) {
            await G.WorldSnapshot.save(String(key), world);
            if (!G.indexedDB) return;
            try {
                const db = await open();
                await new Promise<void>((resolve, reject) => {
                    const tx = db.transaction('world', 'readwrite');
                    tx.objectStore('world').put(key, 'signature');
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => reject(tx.error || new Error('个人地球签名未写入'));
                    tx.onabort = () => reject(tx.error || new Error('个人地球签名中断'));
                });
            } catch (err: unknown) {
                // 通用快照已写入成功（含原生模式），IDB 签名仅服务于旧备份读回，失败不应误报缓存失败。
                console.warn('[EarthCache] 写入兼容签名失败，已保留快照：', err);
            }
            return;
        }
        await saveLegacy(key, world);
    }

    async function read(key: unknown): Promise<EarthWorld | null> {
        if (G.WorldSnapshot) {
            const hit = await G.WorldSnapshot.read(String(key)).catch(() => null);
            if (hit) return hit;
        }
        return readLegacy(key);
    }

    function history(military: EarthMilitary | undefined): Promise<void> | null {
        return G.WorldSnapshot?.history(military) ?? null;
    }

    const api: EarthCacheApi = { save, read, history };
    G.EarthCache = api;
})(typeof self !== 'undefined' ? self : window);
