/* 通用世界完整快照：循环引用保持同一性，大数组与历史日志分块 gzip。
   个人地球与普通世界共用：签名由调用方负责（配方指纹+规则版本），命中才装载，未命中回退重算。 */

interface SnapshotMilitary {
    campaigns?: unknown[];
    effects?: unknown[];
    armies?: unknown[];
    [key: string]: unknown;
}

interface SnapshotRoot {
    K?: unknown;
    Cl?: unknown;
    Hy?: unknown;
    Cv?: unknown;
    historyCv?: unknown;
    Hc?: { Pol?: { military?: SnapshotMilitary }; [key: string]: unknown };
    generationMs?: unknown;
    M?: unknown;
    [key: string]: unknown;
}

interface SnapshotPacked {
    type: string;
    bytes: Blob;
}

interface SnapshotRow {
    signature: string;
    body: unknown;
    packed: SnapshotPacked[];
    archives: Record<string, Blob[]>;
}

interface WorldSnapshotApi {
    save(signature: string, world: SnapshotRoot): Promise<void>;
    read(signature: string): Promise<SnapshotRoot | null>;
    remove(signature: string): Promise<void>;
    history(military: SnapshotMilitary | undefined): Promise<void> | null;
    registerHistory(military: SnapshotMilitary, archives: Record<string, Blob[]>): void;
    fingerprint(parts: unknown): string;
}

interface WorldSnapshotScope {
    indexedDB: IDBFactory;
    CompressionStream?: typeof CompressionStream;
    DecompressionStream?: typeof DecompressionStream;
    WorldSnapshot?: WorldSnapshotApi;
}

type SnapshotArrayCtor = new (buffer: ArrayBuffer) => ArrayBufferView;

(function (G: WorldSnapshotScope) {
    'use strict';
    const ARRAY_CTORS: Record<string, SnapshotArrayCtor | undefined> = {
        Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
        Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array
    };
    const DB_NAME = 'planet-world-snapshots-v1';
    const LOGS = ['campaigns', 'effects', 'armies'] as const;
    let opening: Promise<IDBDatabase> | null = null;

    function open(): Promise<IDBDatabase> {
        if (opening) return opening;
        const pending = new Promise<IDBDatabase>((resolve, reject) => {
            if (!G.indexedDB) { reject(new Error('当前环境不支持 IndexedDB')); return; }
            const request = G.indexedDB.open(DB_NAME, 1);
            let blocked = false;
            request.onupgradeneeded = () => { request.result.createObjectStore('snapshots'); };
            request.onerror = () => reject(request.error || new Error('世界快照库打开失败'));
            request.onblocked = () => { blocked = true; reject(new Error('世界快照库被其他页面占用')); };
            request.onsuccess = () => {
                const db = request.result;
                if (blocked) { db.close(); if (opening === pending) opening = null; reject(new Error('世界快照库被其他页面占用')); return; }
                db.onversionchange = () => { db.close(); if (opening === pending) opening = null; };
                db.onclose = () => { if (opening === pending) opening = null; };
                resolve(db);
            };
        });
        pending.catch(() => { if (opening === pending) opening = null; });
        opening = pending;
        return pending;
    }

    async function stored<T>(mode: IDBTransactionMode, visit: (store: IDBObjectStore) => { result: T | undefined }): Promise<T | undefined> {
        const db = await open();
        return new Promise<T | undefined>((resolve, reject) => {
            const tx = db.transaction('snapshots', mode);
            const holder = visit(tx.objectStore('snapshots'));
            tx.oncomplete = () => resolve(holder.result);
            tx.onerror = () => reject(tx.error || new Error('世界快照读写失败'));
            tx.onabort = () => reject(tx.error || new Error('世界快照读写中断'));
        });
    }

    const compress = (blob: Blob): Promise<Blob> => {
        if (typeof G.CompressionStream !== 'function') return Promise.resolve(blob);
        return new Response(blob.stream().pipeThrough(new G.CompressionStream('gzip'))).blob();
    };
    const expandStream = (blob: Blob): ReadableStream<Uint8Array> => {
        const stream = typeof G.DecompressionStream === 'function'
            ? blob.stream().pipeThrough(new G.DecompressionStream('gzip'))
            : blob.stream();
        return stream;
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

    const lazyHistory = new WeakMap<object, { archives: Record<string, Blob[]>; job?: Promise<void> | null }>();

    async function save(signature: string, world: SnapshotRoot): Promise<void> {
        const mil = world.Hc?.Pol?.military;
        const root: Record<string, unknown> = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        if (world.M !== undefined) root.M = world.M;
        const arrays: ArrayBufferView[] = [], packed: SnapshotPacked[] = [], archives: Record<string, Blob[]> = {};
        const exclude = new Set<object>();
        if (mil) for (const name of LOGS) { const v = mil[name]; if (v && typeof v === 'object') exclude.add(v); }
        const body = graph(root, (value: object): unknown => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { worldArray: index };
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
        const row: SnapshotRow = { signature, body, packed, archives };
        await stored<SnapshotRow>('readwrite', store => { store.put(row, signature); return { result: undefined }; });
    }

    async function read(signature: string): Promise<SnapshotRoot | null> {
        const data = await stored<SnapshotRow>('readonly', store => {
            const holder: { result: SnapshotRow | undefined } = { result: undefined };
            const req = store.get(signature);
            req.onsuccess = () => { holder.result = req.result as SnapshotRow | undefined; };
            return holder;
        });
        if (!data || data.signature !== signature) return null;
        const arrays: ArrayBufferView[] = [];
        await eachPair(data.packed, async ({ type, bytes }, i) => {
            const Ctor = ARRAY_CTORS[type];
            if (!Ctor) throw new Error('快照包含未知数组类型：' + type);
            arrays[i] = new Ctor(await new Response(expandStream(bytes)).arrayBuffer());
        });
        const world = graph(data.body, (value: object) => {
            const hit = (value as Record<string, unknown>).worldArray;
            return typeof hit === 'number' ? arrays[hit] : undefined;
        }) as SnapshotRoot;
        const mil = world.Hc?.Pol?.military;
        if (mil) lazyHistory.set(mil, { archives: data.archives });
        return world;
    }

    async function remove(signature: string): Promise<void> {
        await stored<SnapshotRow>('readwrite', store => { store.delete(signature); return { result: undefined }; });
    }

    function registerHistory(military: SnapshotMilitary, archives: Record<string, Blob[]>): void {
        lazyHistory.set(military, { archives });
    }

    function history(military: SnapshotMilitary | undefined): Promise<void> | null {
        if (!military) return null;
        const pending = lazyHistory.get(military);
        if (!pending) return null;
        const target: SnapshotMilitary = military;
        return pending.job ||= (async () => {
            const result: Record<string, unknown[]> = {};
            for (const name of LOGS) {
                const rows: unknown[] = result[name] = [];
                for (const blob of pending.archives[name] ?? []) rows.push(...await new Response(expandStream(blob)).json() as unknown[]);
            }
            Object.assign(target, result);
            lazyHistory.delete(target);
        })().catch((error: unknown) => { pending.job = null; throw error; }) as Promise<void>;
    }

    function fingerprint(parts: unknown): string {
        const text = JSON.stringify(parts);
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return 'fnv1a-' + h.toString(36) + '-' + text.length.toString(36);
    }

    const api: WorldSnapshotApi = { save, read, remove, history, registerHistory, fingerprint };
    G.WorldSnapshot = api;
})(typeof self !== 'undefined' ? self : window);
