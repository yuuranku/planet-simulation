/* 通用世界完整快照：循环引用保持同一性，大数组与历史日志分块 gzip。
   个人地球与普通世界共用：签名由调用方负责（配方指纹+规则版本），命中才装载，未命中回退重算。
   原生数据接口可用时，快照正文与大数组/日志分块内容寻址落原生 blob，清单落原生 kv；不可用时静默回退浏览器 IndexedDB。 */

interface SnapshotMilitary {
    campaigns?: unknown[];
    effects?: unknown[];
    armies?: unknown[];
    [key: string]: unknown;
}

interface SnapshotRoot {
    P?: unknown;
    K?: unknown;
    Cl?: unknown;
    Hy?: unknown;
    Cv?: unknown;
    historyCv?: unknown;
    Hc?: { Pol?: { military?: SnapshotMilitary }; [key: string]: unknown };
    generationMs?: unknown;
    M?: unknown;
    authoredGeography?: unknown;
    potential?: unknown;
    soloSoil?: unknown;
    cultureTheme?: unknown;
    languageTheme?: unknown;
    religionTheme?: unknown;
    terrainBase?: unknown;
    _soloBackup?: unknown;
    [key: string]: unknown;
}

interface SnapshotSerializeOptions {
    includeTerrain?: boolean;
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

interface SnapshotParts {
    body: unknown;
    packed: SnapshotPacked[];
    archives: Record<string, Blob[]>;
}

// 与存储无关的可携带序列化形态（导出包等交换格式直接消费）：正文已编码为 JSON 安全载荷。
interface SnapshotSerialized {
    bodyEncoded: EncodedGraphPayload;
    packed: SnapshotPacked[];
    archives: Record<string, Blob[]>;
}

interface NativeSnapshotManifest {
    version: 1;
    signature: string;
    bodyHash: string;
    packed: { type: string; hash: string }[];
    archives: Record<string, string[]>;
}

interface EncodedGraphPayload {
    root: unknown;
    table: unknown[];
}

interface WorldSnapshotApi {
    save(signature: string, world: SnapshotRoot): Promise<void>;
    read(signature: string): Promise<SnapshotRoot | null>;
    remove(signature: string): Promise<void>;
    history(military: SnapshotMilitary | undefined): Promise<void> | null;
    registerHistory(military: SnapshotMilitary, archives: Record<string, Blob[]>): void;
    archiveStats(military: SnapshotMilitary | undefined): { chunks: number; bytes: number; campaignChunks: number } | null;
    fingerprint(parts: unknown): string;
    serialize(world: SnapshotRoot, options?: SnapshotSerializeOptions): Promise<SnapshotSerialized>;
    deserialize(parts: SnapshotSerialized): Promise<SnapshotRoot>;
}

interface WorldSnapshotScope {
    indexedDB?: IDBFactory;
    fetch?: typeof fetch;
    crypto?: Crypto;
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
    const HASH_RE = /^[a-f0-9]{64}$/;
    let opening: Promise<IDBDatabase> | null = null;
    let nativeProbe: Promise<boolean> | null = null;

    function detectNative(): Promise<boolean> {
        if (!nativeProbe) {
            nativeProbe = (async () => {
                if (typeof G.fetch !== 'function' || !G.crypto?.subtle) return false;
                try {
                    const ctl = new AbortController();
                    const timer = setTimeout(() => ctl.abort(), 800);
                    try {
                        const resp = await G.fetch('/__planet_data__/ping', { signal: ctl.signal, cache: 'no-store' });
                        return resp.ok && (await resp.text()) === 'ok';
                    } finally { clearTimeout(timer); }
                } catch { return false; }
            })();
        }
        return nativeProbe;
    }

    async function sha256Blob(blob: Blob): Promise<string> {
        if (!G.crypto?.subtle) throw new Error('当前环境不支持 SHA-256');
        const digest = await G.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }

    const FETCH_TIMEOUT_MS = 30000;

    async function fetchWithTimeout(path: string, init?: RequestInit, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
        try {
            const nextInit: RequestInit = ctl && !init?.signal ? { ...init, signal: ctl.signal } : (init || {});
            return await G.fetch!(path, nextInit);
        } finally {
            if (timer !== null) clearTimeout(timer);
        }
    }

    async function nativePutBlob(blob: Blob): Promise<string | null> {
        if (typeof G.fetch !== 'function') return null;
        try {
            const hash = await sha256Blob(blob);
            const resp = await fetchWithTimeout('/__planet_data__/blob/' + hash, { method: 'PUT', body: blob });
            return resp.ok ? hash : null;
        } catch { return null; }
    }

    async function nativeGetBlob(hash: string): Promise<Blob | null> {
        if (typeof G.fetch !== 'function' || !HASH_RE.test(hash)) return null;
        try {
            const resp = await fetchWithTimeout('/__planet_data__/blob/' + hash, { cache: 'no-store' });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (G.crypto?.subtle) {
                const actual = await sha256Blob(blob);
                if (actual !== hash) return null;
            }
            return blob;
        } catch { return null; }
    }

    async function nativePutManifest(signature: string, manifest: NativeSnapshotManifest): Promise<boolean> {
        if (typeof G.fetch !== 'function') return false;
        try {
            const resp = await fetchWithTimeout('/__planet_data__/kv/snapshots/' + encodeURIComponent(signature), {
                method: 'PUT',
                body: JSON.stringify(manifest)
            });
            return resp.ok;
        } catch { return false; }
    }

    async function nativeGetManifest(signature: string): Promise<NativeSnapshotManifest | null> {
        if (typeof G.fetch !== 'function') return null;
        try {
            const resp = await fetchWithTimeout('/__planet_data__/kv/snapshots/' + encodeURIComponent(signature), { cache: 'no-store' });
            if (!resp.ok) return null;
            const parsed: unknown = await resp.json();
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
            const obj = parsed as Partial<NativeSnapshotManifest>;
            if (obj.version !== 1 || obj.signature !== signature || typeof obj.bodyHash !== 'string' || !HASH_RE.test(obj.bodyHash) || !Array.isArray(obj.packed) || !obj.archives || typeof obj.archives !== 'object' || Array.isArray(obj.archives)) {
                return null;
            }
            for (const item of obj.packed) {
                if (!item || typeof item !== 'object' || typeof item.type !== 'string' || typeof item.hash !== 'string' || !HASH_RE.test(item.hash)) {
                    return null;
                }
            }
            for (const list of Object.values(obj.archives)) {
                if (!Array.isArray(list) || list.some(h => typeof h !== 'string' || !HASH_RE.test(h))) {
                    return null;
                }
            }
            return obj as NativeSnapshotManifest;
        } catch { return null; }
    }

    async function nativeDeleteManifest(signature: string): Promise<boolean> {
        if (typeof G.fetch !== 'function') return false;
        try {
            const resp = await fetchWithTimeout('/__planet_data__/kv/snapshots/' + encodeURIComponent(signature), { method: 'DELETE' });
            return resp.ok;
        } catch { return false; }
    }

    function bytesToBase64(bytes: Uint8Array): string {
        const chunks: string[] = [];
        for (let i = 0; i < bytes.length; i += 0x8000) {
            const end = Math.min(i + 0x8000, bytes.length);
            let part = '';
            for (let j = i; j < end; j++) part += String.fromCharCode(bytes[j]);
            chunks.push(part);
        }
        return btoa(chunks.join(''));
    }

    function base64ToBytes(b64: string): Uint8Array {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    // 保引用图序列化：完整保留循环引用、共享对象同一性、Map/Set、小 TypedArray 与特殊数值。
    function encodeGraph(root: unknown): EncodedGraphPayload {
        const table: unknown[] = [];
        const seen = new Map<object, number>();
        let undefIdx = -1;
        function encodeVal(value: unknown): unknown {
            if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
            if (typeof value === 'number') {
                if (Number.isFinite(value)) return value;
                const idx = table.length;
                table.push(['n', String(value)]);
                return [idx];
            }
            if (value === undefined) {
                if (undefIdx < 0) { undefIdx = table.length; table.push(['u']); }
                return [undefIdx];
            }
            if (typeof value === 'bigint') {
                const idx = table.length;
                table.push(['bi', value.toString()]);
                return [idx];
            }
            if (typeof value !== 'object') {
                if (undefIdx < 0) { undefIdx = table.length; table.push(['u']); }
                return [undefIdx];
            }
            const hit = seen.get(value);
            if (hit !== undefined) return [hit];
            const idx = table.length;
            seen.set(value, idx);
            table.push(null);
            if (Array.isArray(value)) {
                table[idx] = ['a', value.map(encodeVal)];
            } else if (Object.prototype.toString.call(value) === '[object Date]') {
                const ms = (value as Date).getTime();
                table[idx] = ['dt', Number.isFinite(ms) ? ms : 'NaN'];
            } else if (Object.prototype.toString.call(value) === '[object RegExp]') {
                table[idx] = ['re', (value as RegExp).source, (value as RegExp).flags];
            } else if (value instanceof Set) {
                table[idx] = ['s', [...value].map(encodeVal)];
            } else if (value instanceof Map) {
                table[idx] = ['m', [...value.entries()].map(([k, v]) => [encodeVal(k), encodeVal(v)])];
            } else if (Object.prototype.toString.call(value) === '[object DataView]') {
                const dv = value as DataView;
                table[idx] = ['dv', bytesToBase64(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))];
            } else if (ArrayBuffer.isView(value)) {
                table[idx] = ['ta', value.constructor.name, bytesToBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))];
            } else if (value instanceof ArrayBuffer) {
                table[idx] = ['ab', bytesToBase64(new Uint8Array(value))];
            } else {
                const entries: [string, unknown][] = [];
                for (const [k, v] of Object.entries(value as Record<string, unknown>)) entries.push([k, encodeVal(v)]);
                table[idx] = ['o', entries];
            }
            return [idx];
        }
        return { root: encodeVal(root), table };
    }

    function decodeGraph(payload: EncodedGraphPayload): unknown {
        const instances: unknown[] = new Array<unknown>(payload.table.length);
        for (let i = 0; i < payload.table.length; i++) {
            const entry = payload.table[i];
            if (!Array.isArray(entry)) continue;
            const kind = entry[0];
            if (kind === 'o') instances[i] = {};
            else if (kind === 'a') instances[i] = [];
            else if (kind === 's') instances[i] = new Set<unknown>();
            else if (kind === 'm') instances[i] = new Map<unknown, unknown>();
            else if (kind === 'u') instances[i] = undefined;
            else if (kind === 'bi') instances[i] = BigInt(String(entry[1]));
            else if (kind === 'dt') instances[i] = new Date(entry[1] === 'NaN' || entry[1] === null ? NaN : Number(entry[1]));
            else if (kind === 're') instances[i] = new RegExp(String(entry[1]), String(entry[2] ?? ''));
            else if (kind === 'n') instances[i] = entry[1] === 'NaN' ? NaN : entry[1] === 'Infinity' ? Infinity : -Infinity;
            else if (kind === 'ab') {
                const bytes = base64ToBytes(String(entry[1]));
                const buf = new ArrayBuffer(bytes.byteLength);
                new Uint8Array(buf).set(bytes);
                instances[i] = buf;
            } else if (kind === 'dv') {
                const bytes = base64ToBytes(String(entry[1]));
                const buf = new ArrayBuffer(bytes.byteLength);
                new Uint8Array(buf).set(bytes);
                instances[i] = new DataView(buf);
            } else if (kind === 'ta') {
                const Ctor = ARRAY_CTORS[String(entry[1])];
                if (!Ctor) throw new Error('快照包含未知数组类型：' + String(entry[1]));
                const bytes = base64ToBytes(String(entry[2]));
                const buf = new ArrayBuffer(bytes.byteLength);
                new Uint8Array(buf).set(bytes);
                instances[i] = new Ctor(buf);
            }
        }
        const resolve = (val: unknown): unknown => (Array.isArray(val) && val.length === 1 && typeof val[0] === 'number' ? instances[val[0]] : val);
        for (let i = 0; i < payload.table.length; i++) {
            const entry = payload.table[i];
            if (!Array.isArray(entry)) continue;
            const kind = entry[0];
            if (kind === 'o') {
                const obj = instances[i] as Record<string, unknown>;
                for (const pair of entry[1] as [string, unknown][]) obj[pair[0]] = resolve(pair[1]);
            } else if (kind === 'a') {
                const arr = instances[i] as unknown[];
                for (const item of entry[1] as unknown[]) arr.push(resolve(item));
            } else if (kind === 's') {
                const set = instances[i] as Set<unknown>;
                for (const item of entry[1] as unknown[]) set.add(resolve(item));
            } else if (kind === 'm') {
                const map = instances[i] as Map<unknown, unknown>;
                for (const pair of entry[1] as [unknown, unknown][]) map.set(resolve(pair[0]), resolve(pair[1]));
            }
        }
        return resolve(payload.root);
    }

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
            const tag = Object.prototype.toString.call(value);
            if (tag === '[object Date]' || tag === '[object RegExp]') return value;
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

    const lazyHistory = new WeakMap<object, { archives?: Record<string, Blob[]>; nativeArchives?: Record<string, string[]>; job?: Promise<void> | null }>();

    async function saveNative(signature: string, body: unknown, packed: SnapshotPacked[], archives: Record<string, Blob[]>): Promise<boolean> {
        const bodyBlob = await compress(new Blob([JSON.stringify(encodeGraph(body))], { type: 'application/json' }));
        const bodyHash = await nativePutBlob(bodyBlob);
        if (!bodyHash) return false;
        const packedRefs: { type: string; hash: string }[] = new Array(packed.length);
        let failed = false;
        await eachPair(packed, async (item, i) => {
            if (failed) return;
            const hash = await nativePutBlob(item.bytes);
            if (!hash) { failed = true; return; }
            packedRefs[i] = { type: item.type, hash };
        });
        if (failed) return false;
        const archiveRefs: Record<string, string[]> = {};
        for (const name of LOGS) {
            const blobs = archives[name];
            if (!blobs) continue;
            const hashes: string[] = [];
            for (const b of blobs) {
                const hash = await nativePutBlob(b);
                if (!hash) return false;
                hashes.push(hash);
            }
            archiveRefs[name] = hashes;
        }
        return nativePutManifest(signature, { version: 1, signature, bodyHash, packed: packedRefs, archives: archiveRefs });
    }

    async function readNative(signature: string): Promise<SnapshotRoot | null> {
        const manifest = await nativeGetManifest(signature);
        if (!manifest) return null;
        const bodyBlob = await nativeGetBlob(manifest.bodyHash);
        if (!bodyBlob) return null;
        const encoded = await new Response(expandStream(bodyBlob)).json() as EncodedGraphPayload;
        const body = decodeGraph(encoded);
        const arrays: ArrayBufferView[] = [];
        let missing = false;
        await eachPair(manifest.packed, async ({ type, hash }, i) => {
            if (missing) return;
            const blob = await nativeGetBlob(hash);
            if (!blob) { missing = true; return; }
            const buf = await new Response(expandStream(blob)).arrayBuffer();
            if (type === 'DataView') {
                arrays[i] = new DataView(buf);
                return;
            }
            const Ctor = ARRAY_CTORS[type];
            if (!Ctor) throw new Error('快照包含未知数组类型：' + type);
            arrays[i] = new Ctor(buf);
        });
        if (missing) return null;
        const world = graph(body, (value: object) => {
            const hit = (value as Record<string, unknown>)['worldArray'];
            return typeof hit === 'number' ? arrays[hit] : undefined;
        }) as SnapshotRoot;
        const mil = world.Hc?.Pol?.military;
        if (mil) lazyHistory.set(mil, { nativeArchives: manifest.archives });
        return world;
    }

    async function buildParts(world: SnapshotRoot, options?: SnapshotSerializeOptions): Promise<SnapshotParts> {
        const mil = world.Hc?.Pol?.military;
        const root: Record<string, unknown> = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        if (world.M !== undefined) root['M'] = world.M;
        if (options?.includeTerrain) {
            for (const extra of ['P', 'authoredGeography', 'potential', 'soloSoil', 'cultureTheme', 'languageTheme', 'religionTheme', 'terrainBase', '_soloBackup'] as const) {
                if (world[extra] !== undefined) root[extra] = world[extra];
            }
        }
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
            let pending = lazyHistory.get(mil);
            if (pending?.job) {
                await pending.job;
                pending = lazyHistory.get(mil);
            }
            if (pending) {
                for (const name of LOGS) {
                    if (pending.nativeArchives) {
                        const hashes = pending.nativeArchives[name] ?? [];
                        const chunks: Blob[] = archives[name] = [];
                        for (const hash of hashes) {
                            const blob = await nativeGetBlob(hash);
                            if (!blob) throw new Error('缺少本机快照历史分块，无法完整导出：' + hash);
                            chunks.push(blob);
                        }
                    } else {
                        archives[name] = [...(pending.archives?.[name] ?? [])];
                    }
                }
            } else {
                for (const name of LOGS) {
                    const rows = Array.isArray(mil[name]) ? mil[name] as unknown[] : [];
                    const size = name === 'campaigns' ? 64 : 1024;
                    const chunks: Blob[] = archives[name] = [];
                    for (let i = 0; i < rows.length; i += size) chunks.push(await compress(new Blob([JSON.stringify(rows.slice(i, i + size))])));
                }
            }
        }
        return { body, packed, archives };
    }

    async function serialize(world: SnapshotRoot, options?: SnapshotSerializeOptions): Promise<SnapshotSerialized> {
        const parts = await buildParts(world, options);
        return { bodyEncoded: encodeGraph(parts.body), packed: parts.packed, archives: parts.archives };
    }

    async function materialize(body: unknown, packed: SnapshotPacked[], archives: Record<string, Blob[]>): Promise<SnapshotRoot> {
        const arrays: ArrayBufferView[] = [];
        await eachPair(packed, async ({ type, bytes }, i) => {
            const buf = await new Response(expandStream(bytes)).arrayBuffer();
            if (type === 'DataView') {
                arrays[i] = new DataView(buf);
                return;
            }
            const Ctor = ARRAY_CTORS[type];
            if (!Ctor) throw new Error('快照包含未知数组类型：' + type);
            arrays[i] = new Ctor(buf);
        });
        const world = graph(body, (value: object): unknown => {
            const hit = (value as Record<string, unknown>)['worldArray'];
            return typeof hit === 'number' ? arrays[hit] : undefined;
        }) as SnapshotRoot;
        const mil = world.Hc?.Pol?.military;
        if (mil) lazyHistory.set(mil, { archives });
        return world;
    }

    async function deserialize(parts: SnapshotSerialized): Promise<SnapshotRoot> {
        return materialize(decodeGraph(parts.bodyEncoded), parts.packed, parts.archives);
    }

    async function save(signature: string, world: SnapshotRoot): Promise<void> {
        const { body, packed, archives } = await buildParts(world);
        if (await detectNative()) {
            const ok = await saveNative(signature, body, packed, archives).catch(() => false);
            if (ok) return;
        }
        const row: SnapshotRow = { signature, body, packed, archives };
        await stored<SnapshotRow>('readwrite', store => { store.put(row, signature); return { result: undefined }; });
    }

    async function read(signature: string): Promise<SnapshotRoot | null> {
        if (await detectNative()) {
            const nativeHit = await readNative(signature).catch(() => null);
            if (nativeHit) return nativeHit;
        }
        if (!G.indexedDB) return null;
        const data = await stored<SnapshotRow>('readonly', store => {
            const holder: { result: SnapshotRow | undefined } = { result: undefined };
            const req = store.get(signature);
            req.onsuccess = () => { holder.result = req.result as SnapshotRow | undefined; };
            return holder;
        });
        if (!data || data.signature !== signature) return null;
        return materialize(data.body, data.packed, data.archives);
    }

    async function remove(signature: string): Promise<void> {
        if (await detectNative()) {
            await nativeDeleteManifest(signature).catch(() => false);
        }
        if (G.indexedDB) {
            await stored<SnapshotRow>('readwrite', store => { store.delete(signature); return { result: undefined }; }).catch(() => undefined);
        }
    }

    function registerHistory(military: SnapshotMilitary, archives: Record<string, Blob[]>): void {
        lazyHistory.set(military, { archives });
    }

    function archiveStats(military: SnapshotMilitary | undefined): { chunks: number; bytes: number; campaignChunks: number } | null {
        if (!military) return null;
        const pending = lazyHistory.get(military);
        if (!pending) return null;
        let chunks = 0;
        let bytes = 0;
        let campaignChunks = 0;
        for (const name of LOGS) {
            if (pending.nativeArchives) {
                const list = pending.nativeArchives[name] ?? [];
                chunks += list.length;
                if (name === 'campaigns') campaignChunks += list.length;
                bytes += list.length * 40 * 1024;
            } else {
                const list = pending.archives?.[name] ?? [];
                chunks += list.length;
                if (name === 'campaigns') campaignChunks += list.length;
                for (const blob of list) bytes += blob.size;
            }
        }
        return { chunks, bytes, campaignChunks };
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
                if (pending.nativeArchives) {
                    for (const hash of pending.nativeArchives[name] ?? []) {
                        const blob = await nativeGetBlob(hash);
                        if (!blob) throw new Error('缺少原生快照历史分块：' + hash);
                        rows.push(...await new Response(expandStream(blob)).json() as unknown[]);
                    }
                } else {
                    for (const blob of pending.archives?.[name] ?? []) rows.push(...await new Response(expandStream(blob)).json() as unknown[]);
                }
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

    const api: WorldSnapshotApi = { save, read, remove, history, registerHistory, archiveStats, fingerprint, serialize, deserialize };
    G.WorldSnapshot = api;
})(typeof self !== 'undefined' ? self : window);
