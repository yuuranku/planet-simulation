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
    Geo?: GeoWorldData;
    geoSchema?: GeoWorldData['schemaVersion'];
    K?: unknown;
    Cl?: unknown;
    Hy?: unknown;
    Cv?: unknown;
    historyCv?: unknown;
    Hc?: {
        Pol?: {
            military?: SnapshotMilitary;
            polities?: { vas: number[]; subjectTerms?: ({ kind: string; protectorate?: { lord: number } } | null)[] }[];
        };
        [key: string]: unknown;
    };
    generationMs?: unknown;
    M?: unknown;
    authoredGeography?: unknown;
    potential?: unknown;
    soloSoil?: unknown;
    cultureTheme?: unknown;
    languageTheme?: unknown;
    religionTheme?: unknown;
    terrainBase?: unknown;
    geoEdits?: CreationGeoBlock;
    _soloBackup?: unknown;
    _soloGeoOverlay?: unknown;
    [key: string]: unknown;
}

interface SnapshotSerializeOptions {
    includeTerrain?: boolean;
}

interface SnapshotSaveOptions extends SnapshotSerializeOptions {
    creating?: boolean;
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
    manifest: NativeSnapshotManifest | null;
    body: unknown;
    bodyEncoded: EncodedGraphPayload | null;
    bodyBlob?: Blob | null;
    v2WorldId?: string | null;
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

interface NativeSnapshotChunkRef {
    offset: number;
    length: number;
    hash: string;
}

interface NativeSnapshotPackedRef extends NativeSnapshotChunkRef {
    type: string;
}

interface NativeSnapshotManifestV2 {
    version: 2;
    worldId: string;
    signature: string;
    bundleSize: number;
    bundleHash: string;
    body: NativeSnapshotChunkRef;
    packed: NativeSnapshotPackedRef[];
    archives: Record<string, NativeSnapshotChunkRef[]>;
}

type AnyNativeSnapshotManifest = NativeSnapshotManifest | NativeSnapshotManifestV2;

interface EncodedGraphPayload {
    root: unknown;
    table: unknown[];
}

interface WorldSnapshotApi {
    bindPort(port: MessagePort): void;
    setDirectory(dir: string | null | undefined, layoutV2: boolean): void;
    setReadOnly(flag: boolean): void;
    save(signature: string, world: SnapshotRoot, onProgress?: (done: number, total: number) => void, options?: SnapshotSaveOptions): Promise<void>;
    read(signature: string): Promise<SnapshotRoot | null>;
    remove(signature: string): Promise<void>;
    copyHistory(fromSignature: string, signature: string, military?: SnapshotMilitary, solo?: {keepSource:boolean}): Promise<boolean>;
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

type SnapshotArrayCtor = (new (buffer: ArrayBuffer) => ArrayBufferView) & { readonly BYTES_PER_ELEMENT: number };

(function (G: WorldSnapshotScope) {
    'use strict';
    const ARRAY_CTORS: Record<string, SnapshotArrayCtor | undefined> = Object.assign(
        Object.create(null) as Record<string, SnapshotArrayCtor | undefined>,
        {
            Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
            Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array
        }
    );
    const FORBIDDEN_PROPS = new Set(['__proto__', 'constructor', 'prototype']);
    function getArrayCtor(typeName: string): SnapshotArrayCtor | undefined {
        return Object.hasOwn(ARRAY_CTORS, typeName) ? ARRAY_CTORS[typeName] : undefined;
    }
    class SnapshotConflictError extends Error {}
    const DB_NAME = 'planet-world-snapshots-v1';
    const LOGS = ['campaigns', 'effects', 'armies'] as const;
    const HASH_RE = /^[a-f0-9]{64}$/;
    let opening: Promise<IDBDatabase> | null = null;
    let nativeProbe: Promise<boolean> | null = null;
    let nativeV2 = false;
    let nativeDirectory: string | null = null;
    let directoryLocked = false;
    let readOnlyMode = false;
    const bundleLocks = new Map<string, Promise<void>>();

    function withBundleLock<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
        const prev = bundleLocks.get(worldId) ?? Promise.resolve();
        let release!: () => void;
        const next = new Promise<void>(resolve => { release = resolve; });
        const tail = prev.then(() => next);
        bundleLocks.set(worldId, tail);
        return prev.then(fn).finally(() => {
            release();
            if (bundleLocks.get(worldId) === tail) bundleLocks.delete(worldId);
        });
    }

    function checkConflictResponse(resp: Response): void {
        if (resp.status !== 409) return;
        if (resp.headers?.get('X-Planet-Conflict') === 'world-deleted') throw new SnapshotConflictError('该世界已被删除，已停止写入快照');
        throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
    }

    // 与 WorldRepository.worldIdFor 及 Go 服务端 worldIDFromSnapshotSignature 逐位等价。
    function hashIdentityText(text: string): string {
        let h1 = 0x811c9dc5;
        let h2 = 0x01000193;
        for (let i = 0; i < text.length; i++) {
            const c = text.charCodeAt(i);
            h1 ^= c;
            h1 = Math.imul(h1, 0x01000193) >>> 0;
            h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
            h2 ^= h2 >>> 13;
        }
        return h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0');
    }

    function worldIdFromSignature(signature: string): string | null {
        if (!signature || signature.startsWith('1703r9:')) return null;
        if (signature === 'earth-personal' || signature.startsWith('earth-personal|')) {
            return 'earth-personal';
        }
        const bar = signature.indexOf('|');
        const head = bar >= 0 ? signature.slice(0, bar) : signature;
        let zeros = 0;
        for (let i = 0; i < head.length; i++) {
            if (head.charCodeAt(i) === 0) zeros++;
        }
        if (zeros === 2) {
            return 'w-' + hashIdentityText(head) + '-' + head.length.toString(36);
        }
        return null;
    }

    let bridge: MessagePort | null = null;
    function bindPort(port: MessagePort): void {
        bridge?.close();
        bridge = port;
    }
    function setDirectory(dir: string | null | undefined, layoutV2: boolean): void {
        if (typeof dir === 'string' && dir.trim()) {
            nativeDirectory = dir;
            directoryLocked = true;
            // 主线程已核对目录及存储布局。不要在推演线程忙于切图时再次探测并把超时当作离线。
            if (layoutV2) {
                nativeV2 = true;
                nativeProbe = Promise.resolve(typeof G.fetch === 'function' && !!G.crypto?.subtle);
            }
        } else {
            nativeDirectory = '';
            directoryLocked = false;
        }
    }
    function setReadOnly(flag: boolean): void {
        readOnlyMode = !!flag;
    }
    function assertWritable(): void {
        if (readOnlyMode) throw new SnapshotConflictError('存档目录已切换，当前窗口已停止写入');
    }
    function nativeHeaders(extra?: Record<string, string>): Record<string, string> | undefined {
        const base: Record<string, string> = {};
        if (nativeDirectory) base['X-Planet-Directory'] = encodeURIComponent(nativeDirectory);
        if (extra) Object.assign(base, extra);
        return Object.keys(base).length ? base : undefined;
    }
    function android(op: 'putBlob' | 'getBlob' | 'put' | 'get' | 'delete', key: string, body?: Blob | string): Promise<unknown> {
        return new Promise(resolve => {
            const { port1, port2 } = new MessageChannel();
            const timer = setTimeout(() => { port1.close(); resolve(null); }, CHUNK_TIMEOUT_MS);
            port1.onmessage = (event: MessageEvent<unknown>) => {
                clearTimeout(timer);
                port1.close();
                resolve(event.data);
            };
            bridge?.postMessage({ op, key, body }, [port2]);
        });
    }

    function detectNative(): Promise<boolean> {
        if (bridge) return Promise.resolve(!!G.crypto?.subtle);
        if (!nativeProbe) {
            nativeProbe = (async () => {
                if (typeof G.fetch !== 'function' || !G.crypto?.subtle) return false;
                try {
                    const ctl = new AbortController();
                    const timer = setTimeout(() => ctl.abort(), 800);
                    try {
                        const resp = await G.fetch('/__planet_data__/ping', { signal: ctl.signal, cache: 'no-store' });
                        const ok = resp.ok && (await resp.text()) === 'ok';
                        nativeV2 = ok && resp.headers?.get('X-Planet-Storage-Layout') === 'v2';
                        if (ok && nativeDirectory === null && !directoryLocked) {
                            try {
                                const dirResp = await fetchWithTimeout('/__planet_data__/location', {
                                    cache: 'no-store',
                                    headers: { 'X-Planet-Directory-Only': '1' }
                                }, 800);
                                if (dirResp.ok) {
                                    const info: unknown = await dirResp.json();
                                    if (info && typeof info === 'object' && !Array.isArray(info) && typeof (info as Record<string, unknown>)['currentDir'] === 'string') {
                                        nativeDirectory = (info as Record<string, unknown>)['currentDir'] as string;
                                    } else {
                                        nativeDirectory = '';
                                    }
                                } else {
                                    nativeDirectory = '';
                                }
                            } catch {
                                nativeDirectory = '';
                            }
                        }
                        return ok;
                    } finally { clearTimeout(timer); }
                } catch { return false; }
            })();
        }
        return nativeProbe;
    }

    async function sha256Bytes(bytes: ArrayBuffer | ArrayBufferView): Promise<string> {
        if (!G.crypto?.subtle) throw new Error('当前环境不支持 SHA-256');
        const input = bytes instanceof ArrayBuffer
            ? bytes
            : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const digest = await G.crypto.subtle.digest('SHA-256', input as BufferSource);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }

    async function sha256Blob(blob: Blob): Promise<string> {
        return sha256Bytes(await blob.arrayBuffer());
    }

    function isConstrainedRuntime(): boolean {
        if (bridge) return true;
        if (typeof navigator === 'undefined') return false;
        const ua = navigator.userAgent || '';
        if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua)) return true;
        const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
        return typeof mem === 'number' && Number.isFinite(mem) && mem <= 4;
    }

    function readConcurrency(): number {
        if (isConstrainedRuntime()) return 2;
        const cores = typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
            ? navigator.hardwareConcurrency
            : 4;
        return Math.max(4, Math.min(8, Math.floor(cores) - 1));
    }

    const CHUNK_TIMEOUT_MS = 30000;
    const PACK_UPLOAD_TIMEOUT_MS = 180000;

    function isValidChunkRef(v: unknown): v is NativeSnapshotChunkRef {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
        const r = v as Record<string, unknown>;
        return typeof r['offset'] === 'number' && Number.isSafeInteger(r['offset']) && r['offset'] >= 0 &&
            typeof r['length'] === 'number' && Number.isSafeInteger(r['length']) && r['length'] > 0 &&
            typeof r['hash'] === 'string' && HASH_RE.test(r['hash']);
    }

    function isValidPackedRef(v: unknown): v is NativeSnapshotPackedRef {
        if (!isValidChunkRef(v)) return false;
        const typeVal: unknown = Reflect.get(v, 'type');
        return typeof typeVal === 'string';
    }

    function parseManifest(parsed: unknown, signature: string, expectedWorldId?: string): AnyNativeSnapshotManifest | null {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        const raw = parsed as Record<string, unknown>;
        if (raw['version'] === 2) {
            const wid = raw['worldId'];
            const bundleSize = raw['bundleSize'];
            const bundleHash = raw['bundleHash'];
            const body = raw['body'];
            const packedRaw = raw['packed'];
            const archivesRaw = raw['archives'];
            if (raw['signature'] !== signature || typeof wid !== 'string' || !wid ||
                (expectedWorldId && wid !== expectedWorldId) ||
                typeof bundleSize !== 'number' || !Number.isSafeInteger(bundleSize) || bundleSize <= 0 ||
                typeof bundleHash !== 'string' || !HASH_RE.test(bundleHash) ||
                !isValidChunkRef(body) || !Array.isArray(packedRaw) ||
                !archivesRaw || typeof archivesRaw !== 'object' || Array.isArray(archivesRaw)) {
                return null;
            }
            const inBundle = (ref: NativeSnapshotChunkRef) => ref.offset <= bundleSize - ref.length;
            if (!inBundle(body)) return null;
            const packed: NativeSnapshotPackedRef[] = [];
            for (const item of packedRaw) {
                if (!isValidPackedRef(item) || !inBundle(item)) return null;
                packed.push({ type: item.type, offset: item.offset, length: item.length, hash: item.hash });
            }
            const archives: Record<string, NativeSnapshotChunkRef[]> = {};
            for (const [key, list] of Object.entries(archivesRaw as Record<string, unknown>)) {
                if (!Array.isArray(list) || !list.every(isValidChunkRef) || !list.every(inBundle)) return null;
                archives[key] = list.map(item => ({ offset: item.offset, length: item.length, hash: item.hash }));
            }
            return {
                version: 2,
                worldId: wid,
                signature,
                bundleSize,
                bundleHash,
                body: { offset: body.offset, length: body.length, hash: body.hash },
                packed,
                archives
            };
        }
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
    }

    async function nativeGetPackRange(worldId: string, start: number, endInclusive: number): Promise<ArrayBuffer | null> {
        if (bridge || typeof G.fetch !== 'function' || start < 0 || endInclusive < start) return null;
        try {
            const expectedLen = endInclusive - start + 1;
            const headers: Record<string, string> = {
                ...(nativeHeaders() ?? {}),
                Range: `bytes=${start}-${endInclusive}`
            };
            const resp = await fetchWithTimeout(
                '/__planet_data__/worlds/' + encodeURIComponent(worldId) + '/snapshot/pack',
                { cache: 'no-store', headers }
            );
            if (resp.status === 409) throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
            if (!resp.ok) return null;
            let buf = await resp.arrayBuffer();
            if (resp.status === 200 && buf.byteLength >= endInclusive + 1) {
                buf = buf.slice(start, endInclusive + 1);
            }
            if (buf.byteLength !== expectedLen) return null;
            return buf;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return null;
        }
    }

    async function nativePutPackAndManifestV2(
        worldId: string,
        signature: string,
        bodyBlob: Blob,
        packed: SnapshotPacked[],
        archives: Record<string, Blob[]>,
        creating = false
    ): Promise<Record<string, NativeSnapshotChunkRef[]> | null> {
        if (bridge || typeof G.fetch !== 'function') return null;
        assertWritable();
        try {
            // 先收集全部块并并发计算 SHA-256（WebCrypto 底层线程池并行），再按原确定性顺序组装单包。
            const archiveNames = Object.keys(archives).sort();
            const allBlobs: Blob[] = [bodyBlob];
            for (const part of packed) allBlobs.push(part.bytes);
            for (const name of archiveNames) {
                for (const blob of archives[name] ?? []) allBlobs.push(blob);
            }
            const hashes = new Array<string>(allBlobs.length);
            await forChunks(allBlobs.length, async i => {
                hashes[i] = await sha256Blob(allBlobs[i]);
            }, readConcurrency());
            let cursor = 0;
            let offset = 0;
            const takeRef = (): NativeSnapshotChunkRef => {
                const blob = allBlobs[cursor];
                const hash = hashes[cursor];
                cursor++;
                const ref: NativeSnapshotChunkRef = { offset, length: blob.size, hash };
                offset += blob.size;
                return ref;
            };
            const bodyRef = takeRef();
            const packedRefs: NativeSnapshotPackedRef[] = [];
            for (const part of packed) {
                const ref = takeRef();
                packedRefs.push({ type: part.type, offset: ref.offset, length: ref.length, hash: ref.hash });
            }
            const archiveRefs: Record<string, NativeSnapshotChunkRef[]> = {};
            for (const name of archiveNames) {
                const list = archives[name] ?? [];
                const refs: NativeSnapshotChunkRef[] = [];
                for (let i = 0; i < list.length; i++) refs.push(takeRef());
                archiveRefs[name] = refs;
            }
            const bundleBlob = new Blob(allBlobs);
            const packHeaders = nativeHeaders(creating ? { 'X-Planet-World-Create': '1' } : undefined);
            const packUrl = '/__planet_data__/worlds/' + encodeURIComponent(worldId) + '/snapshot/pack';
            const packResp = await fetchWithTimeout(
                packUrl,
                packHeaders ? { method: 'PUT', body: bundleBlob, headers: packHeaders } : { method: 'PUT', body: bundleBlob },
                PACK_UPLOAD_TIMEOUT_MS
            );
            checkConflictResponse(packResp);
            if (!packResp.ok) return null;
            const packInfo: unknown = await packResp.json();
            if (!packInfo || typeof packInfo !== 'object' || Array.isArray(packInfo)) return null;
            const infoObj = packInfo as Record<string, unknown>;
            const uploadedSize = infoObj['size'];
            const uploadedHash = infoObj['sha256'];
            if (uploadedSize !== offset || typeof uploadedHash !== 'string' || !HASH_RE.test(uploadedHash)) {
                return null;
            }
            const manifest: NativeSnapshotManifestV2 = {
                version: 2,
                worldId,
                signature,
                bundleSize: offset,
                bundleHash: uploadedHash,
                body: bodyRef,
                packed: packedRefs,
                archives: archiveRefs
            };
            const headers = nativeHeaders();
            const manifestUrl = '/__planet_data__/worlds/' + encodeURIComponent(worldId) + '/snapshot/manifest';
            const manifestInit: RequestInit = headers
                ? { method: 'PUT', body: JSON.stringify(manifest), headers }
                : { method: 'PUT', body: JSON.stringify(manifest) };
            const mResp = await fetchWithTimeout(manifestUrl, manifestInit);
            checkConflictResponse(mResp);
            return mResp.ok ? archiveRefs : null;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return null;
        }
    }

    async function fetchWithTimeout(path: string, init?: RequestInit, timeoutMs = CHUNK_TIMEOUT_MS): Promise<Response> {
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
        if (!bridge && typeof G.fetch !== 'function') return null;
        assertWritable();
        try {
            const hash = await sha256Blob(blob);
            if (bridge) return await android('putBlob', hash, blob) ? hash : null;
            const headers = nativeHeaders();
            const resp = await fetchWithTimeout('/__planet_data__/blob/' + hash, headers ? { method: 'PUT', body: blob, headers } : { method: 'PUT', body: blob });
            checkConflictResponse(resp);
            return resp.ok ? hash : null;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return null;
        }
    }

    async function nativeGetBlob(hash: string): Promise<Blob | null> {
        if (!HASH_RE.test(hash)) return null;
        if (bridge) {
            const blob = await android('getBlob', hash);
            return blob instanceof Blob && await sha256Blob(blob) === hash ? blob : null;
        }
        try {
            const headers = nativeHeaders();
            const resp = await fetchWithTimeout('/__planet_data__/blob/' + hash, headers ? { cache: 'no-store', headers } : { cache: 'no-store' });
            if (resp.status === 409) throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (G.crypto?.subtle) {
                const actual = await sha256Blob(blob);
                if (actual !== hash) return null;
            }
            return blob;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return null;
        }
    }

    async function nativePutManifest(signature: string, manifest: NativeSnapshotManifest): Promise<boolean> {
        assertWritable();
        if (bridge) return await android('put', signature, JSON.stringify(manifest)) === true;
        if (typeof G.fetch !== 'function') return false;
        try {
            const headers = nativeHeaders();
            const init: RequestInit = headers
                ? { method: 'PUT', body: JSON.stringify(manifest), headers }
                : { method: 'PUT', body: JSON.stringify(manifest) };
            const resp = await fetchWithTimeout('/__planet_data__/kv/snapshots/' + encodeURIComponent(signature), init);
            checkConflictResponse(resp);
            return resp.ok;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return false;
        }
    }

    async function nativeGetManifest(signature: string): Promise<AnyNativeSnapshotManifest | null> {
        if (!bridge && typeof G.fetch !== 'function') return null;
        try {
            if (!bridge && nativeV2) {
                const worldId = worldIdFromSignature(signature);
                if (!worldId) return null;
                const headers = nativeHeaders();
                const resp = await fetchWithTimeout(
                    '/__planet_data__/worlds/' + encodeURIComponent(worldId) + '/snapshot/manifest',
                    headers ? { cache: 'no-store', headers } : { cache: 'no-store' }
                );
                if (resp.status === 409) throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
                if (!resp.ok || resp.status === 204) return null;
                const manifest = parseManifest(await resp.json(), signature, worldId);
                return manifest?.version === 2 ? manifest : null;
            }
            let parsed: unknown;
            if (bridge) {
                const value = await android('get', signature);
                if (typeof value !== 'string') return null;
                parsed = JSON.parse(value);
            } else {
                const headers = nativeHeaders();
                const resp = await fetchWithTimeout('/__planet_data__/kv/snapshots/' + encodeURIComponent(signature), headers ? { cache: 'no-store', headers } : { cache: 'no-store' });
                if (resp.status === 409) throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
                if (!resp.ok) return null;
                parsed = await resp.json();
            }
            return parseManifest(parsed, signature);
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return null;
        }
    }

    async function nativeDeleteManifest(signature: string): Promise<boolean> {
        if (bridge) return await android('delete', signature) === true;
        if (typeof G.fetch !== 'function') return false;
        try {
            const headers = nativeHeaders();
            let url: string;
            if (nativeV2) {
                const worldId = worldIdFromSignature(signature);
                if (!worldId) return false;
                url = '/__planet_data__/worlds/' + encodeURIComponent(worldId) +
                    '/snapshot/manifest?signature=' + encodeURIComponent(signature);
            } else {
                url = '/__planet_data__/kv/snapshots/' + encodeURIComponent(signature);
            }
            const resp = await fetchWithTimeout(url, headers ? { method: 'DELETE', headers } : { method: 'DELETE' });
            if (resp.status === 409) throw new SnapshotConflictError('存档目录已切换，请重新打开游戏');
            return resp.ok;
        } catch (err: unknown) {
            if (err instanceof SnapshotConflictError) throw err;
            return false;
        }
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

    function base64ToBuffer(b64: string): ArrayBuffer {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out.buffer;
    }

    // 保引用图序列化：完整保留循环引用、共享对象同一性、Map/Set、小 TypedArray 与特殊数值。
    function encodeGraph(root: unknown, replace: (value: object) => object | undefined): EncodedGraphPayload {
        const table: unknown[] = [];
        const seen = new Map<object, number>();
        let undefIdx = -1;
        function encodeVal(input: unknown): unknown {
            if (input === null || typeof input === 'boolean' || typeof input === 'string') return input;
            if (typeof input === 'number') {
                if (Number.isFinite(input)) return input;
                const idx = table.length;
                table.push(['n', String(input)]);
                return [idx];
            }
            if (input === undefined) {
                if (undefIdx < 0) { undefIdx = table.length; table.push(['u']); }
                return [undefIdx];
            }
            if (typeof input === 'bigint') {
                const idx = table.length;
                table.push(['bi', input.toString()]);
                return [idx];
            }
            if (typeof input !== 'object') {
                if (undefIdx < 0) { undefIdx = table.length; table.push(['u']); }
                return [undefIdx];
            }
            const hit = seen.get(input);
            if (hit !== undefined) return [hit];
            const idx = table.length;
            seen.set(input, idx);
            table.push(null);
            const value = replace(input) ?? input;
            if (Array.isArray(value)) {
                const keys = Object.keys(value);
                let densePure = keys.length === value.length;
                if (densePure) {
                    for (let k = 0; k < value.length; k++) {
                        if (!(k in value)) { densePure = false; break; }
                    }
                }
                if (densePure) {
                    table[idx] = ['a', value.map(encodeVal)];
                } else {
                    const entries: [string, unknown][] = [];
                    for (const [k, v] of Object.entries(value)) entries.push([k, encodeVal(v)]);
                    table[idx] = ['as', value.length, entries];
                }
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
                const record = value as Record<string, unknown>;
                for (const key of Object.keys(record)) entries.push([key, encodeVal(record[key])]);
                table[idx] = ['o', entries];
            }
            return [idx];
        }
        return { root: encodeVal(root), table };
    }

    function decodeGraph(payload: EncodedGraphPayload, arrays: ArrayBufferView[] | null): unknown {
        if (!payload || typeof payload !== 'object' || !Array.isArray(payload.table)) {
            throw new Error('快照图结构无效');
        }
        const instances: unknown[] = new Array<unknown>(payload.table.length);
        for (let i = 0; i < payload.table.length; i++) {
            const entry = payload.table[i];
            if (!Array.isArray(entry)) continue;
            const kind = entry[0];
            if (kind === 'o') {
                // 大数组在表中本来就是叶节点。直接绑定到实例表，循环引用和 Map 键也会指向同一份数据。
                const pairs = Array.isArray(entry[1]) ? entry[1] : [];
                const first = pairs.length === 1 && Array.isArray(pairs[0]) ? pairs[0] : null;
                const ref = first && first[0] === 'worldArray' ? first[1] : undefined;
                instances[i] = arrays && typeof ref === 'number' ? unpackedArray(arrays, ref) : {};
            }
            else if (kind === 'a') instances[i] = [];
            else if (kind === 'as') {
                const len = Number(entry[1]);
                if (!Number.isInteger(len) || len < 0 || len > 0x7fffffff) throw new Error('快照稀疏数组长度无效');
                instances[i] = new Array<unknown>(len);
            }
            else if (kind === 's') instances[i] = new Set<unknown>();
            else if (kind === 'm') instances[i] = new Map<unknown, unknown>();
            else if (kind === 'u') instances[i] = undefined;
            else if (kind === 'bi') instances[i] = BigInt(String(entry[1]));
            else if (kind === 'dt') instances[i] = new Date(entry[1] === 'NaN' || entry[1] === null ? NaN : Number(entry[1]));
            else if (kind === 're') {
                try {
                    instances[i] = new RegExp(String(entry[1]), String(entry[2] ?? ''));
                } catch {
                    throw new Error('快照包含无效正则表达式');
                }
            }
            else if (kind === 'n') instances[i] = entry[1] === 'NaN' ? NaN : entry[1] === 'Infinity' ? Infinity : -Infinity;
            else if (kind === 'ab') {
                instances[i] = base64ToBuffer(String(entry[1]));
            } else if (kind === 'dv') {
                instances[i] = new DataView(base64ToBuffer(String(entry[1])));
            } else if (kind === 'ta') {
                const typeName = String(entry[1]);
                const Ctor = getArrayCtor(typeName);
                if (!Ctor) throw new Error('快照包含未知数组类型：' + typeName);
                const buf = base64ToBuffer(String(entry[2]));
                if (buf.byteLength % Ctor.BYTES_PER_ELEMENT !== 0) {
                    throw new Error('快照数组字节长度与元素大小不对齐：' + typeName);
                }
                instances[i] = new Ctor(buf);
            }
        }
        const resolve = (val: unknown): unknown => {
            if (Array.isArray(val) && val.length === 1 && typeof val[0] === 'number') {
                const idx = val[0];
                if (!Number.isInteger(idx) || idx < 0 || idx >= instances.length) {
                    throw new Error('快照引用索引越界');
                }
                return instances[idx];
            }
            return val;
        };
        for (let i = 0; i < payload.table.length; i++) {
            const entry = payload.table[i];
            if (!Array.isArray(entry)) continue;
            const kind = entry[0];
            if (kind === 'o') {
                if (ArrayBuffer.isView(instances[i])) continue;
                const obj = instances[i] as Record<string, unknown>;
                const pairs = entry[1];
                if (!Array.isArray(pairs)) continue;
                for (const pair of pairs) {
                    if (!Array.isArray(pair) || typeof pair[0] !== 'string') continue;
                    const prop = pair[0];
                    if (FORBIDDEN_PROPS.has(prop)) continue;
                    const value = resolve(pair[1]);
                    // 普通新字段可直接写入；已有属性仍显式定义，避免触发继承来的 setter。
                    if (!(prop in obj)) {
                        obj[prop] = value;
                        continue;
                    }
                    Object.defineProperty(obj, prop, {
                        value,
                        writable: true,
                        enumerable: true,
                        configurable: true
                    });
                }
            } else if (kind === 'a') {
                const arr = instances[i] as unknown[];
                if (!Array.isArray(entry[1])) continue;
                for (const item of entry[1]) arr.push(resolve(item));
            } else if (kind === 'as') {
                const arr = instances[i];
                const pairs = entry[2];
                if (!Array.isArray(arr) || !Array.isArray(pairs)) continue;
                for (const pair of pairs) {
                    if (!Array.isArray(pair) || typeof pair[0] !== 'string') continue;
                    const prop = pair[0];
                    if (FORBIDDEN_PROPS.has(prop) || prop === 'length') continue;
                    Object.defineProperty(arr, prop, {
                        value: resolve(pair[1]),
                        writable: true,
                        enumerable: true,
                        configurable: true
                    });
                }
            } else if (kind === 's') {
                const set = instances[i] as Set<unknown>;
                if (!Array.isArray(entry[1])) continue;
                for (const item of entry[1]) set.add(resolve(item));
            } else if (kind === 'm') {
                const map = instances[i] as Map<unknown, unknown>;
                if (!Array.isArray(entry[1])) continue;
                for (const pair of entry[1]) {
                    if (!Array.isArray(pair)) continue;
                    map.set(resolve(pair[0]), resolve(pair[1]));
                }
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
    const compressorName = 'snapshot-gzip';
    if (typeof document === 'undefined' && 'name' in G && G.name === compressorName) {
        globalThis.onmessage = async ({ data }: MessageEvent<unknown>) => {
            const result = data instanceof Blob ? await compress(data).catch(() => null) : null;
            globalThis.postMessage(result);
        };
        return;
    }

    // 每条写入队列至多持有一个正在压缩的 Blob。传不可变引用，不复制、转移或分离世界数组。
    function compressor(parallel: boolean) {
        let worker: Worker | undefined;
        async function pack(blob: Blob): Promise<Blob> {
            if (!parallel || blob.size < 65536) return compress(blob);
            try {
                // 入口与当前推演 Worker 同目录、同一构建戳。每条队列一次只派发一块。
                const thread = worker ??= new Worker('world-snapshot.js' + location.search, { name: compressorName });
                const bytes = await new Promise<Blob | null>(resolve => {
                    const timer = setTimeout(() => resolve(null), CHUNK_TIMEOUT_MS);
                    const finish = (result: Blob | null) => {
                        clearTimeout(timer);
                        resolve(result);
                    };
                    thread.onmessage = ({ data }: MessageEvent<unknown>) => finish(data instanceof Blob ? data : null);
                    thread.onerror = e => { e.preventDefault(); finish(null); };
                    thread.onmessageerror = () => finish(null);
                    try { thread.postMessage(blob); }
                    catch { finish(null); }
                });
                if (bytes) return bytes;
            } catch (error) {
                console.warn('独立压缩线程不可用', error);
            }
            worker?.terminate();
            worker = undefined;
            parallel = false;
            return compress(blob);
        }
        return { pack, close: () => worker?.terminate() };
    }

    const MAX_ARRAY_EXPAND_BYTES = 256 * 1024 * 1024;
    const MAX_JSON_EXPAND_BYTES = 160 * 1024 * 1024;

    // 桌面原生单包的正文还包括逐年社会数据，读写共用同一上限。受限设备保留较小预算。
    function snapshotBodyLimit(): number {
        return isConstrainedRuntime() ? MAX_JSON_EXPAND_BYTES : MAX_ARRAY_EXPAND_BYTES;
    }

    async function readExpandedBytes(blob: Blob, maxBytes: number, consume: (chunk: Uint8Array<ArrayBuffer>) => void): Promise<number> {
        let isGzip = false;
        if (blob.size >= 2) {
            const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
            isGzip = head[0] === 0x1f && head[1] === 0x8b;
        }
        if (!isGzip) {
            if (blob.size > maxBytes) throw new Error('快照分块体积超出安全上限');
            consume(new Uint8Array(await blob.arrayBuffer()));
            return blob.size;
        }
        if (typeof G.DecompressionStream !== 'function') {
            throw new Error('当前运行环境不支持 gzip 解压，无法读取压缩快照');
        }
        const reader = blob.stream().pipeThrough(new G.DecompressionStream('gzip')).getReader();
        let total = 0;
        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                if (!value || !value.byteLength) continue;
                total += value.byteLength;
                if (total > maxBytes) throw new Error('快照分块解压体积超出安全上限');
                consume(value);
            }
        } catch (err: unknown) {
            await reader.cancel().catch(() => undefined);
            throw err;
        }
        return total;
    }

    async function expandBlobToBuffer(blob: Blob, maxBytes = MAX_ARRAY_EXPAND_BYTES): Promise<ArrayBuffer> {
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        const total = await readExpandedBytes(blob, maxBytes, chunk => chunks.push(chunk));
        if (chunks.length === 1 && chunks[0].byteOffset === 0 && chunks[0].byteLength === chunks[0].buffer.byteLength) {
            return chunks[0].buffer;
        }
        const out = new Uint8Array(total);
        let off = 0;
        for (const chunk of chunks) {
            out.set(chunk, off);
            off += chunk.byteLength;
        }
        return out.buffer;
    }

    async function expandBlobToJson<T>(blob: Blob, maxBytes = MAX_JSON_EXPAND_BYTES): Promise<T> {
        const buf = await expandBlobToBuffer(blob, maxBytes);
        const text = typeof TextDecoder === 'function'
            ? new TextDecoder().decode(new Uint8Array(buf))
            : await new Response(buf).text();
        return JSON.parse(text) as T;
    }

    // V2 正文可达数百 MB，逐块解码避免再拼一份连续字节数组。最后刷新跨块的 UTF-8 字符。
    async function readBundleBody(blob: Blob): Promise<EncodedGraphPayload> {
        const limit = snapshotBodyLimit();
        if (typeof TextDecoder !== 'function') return expandBlobToJson(blob, limit);
        const decoder = new TextDecoder();
        let text = '';
        await readExpandedBytes(blob, limit, chunk => { text += decoder.decode(chunk, { stream: true }); });
        return JSON.parse(text + decoder.decode()) as EncodedGraphPayload;
    }

    // 空闲时领取下一个块。失败后停止派发，等在途的压缩和写入全部结束再交还调用方。
    async function forChunks(count: number, run: (i: number, lane: number) => Promise<void>, limit = 4): Promise<void> {
        let next = 0;
        async function drain(_: unknown, lane: number) {
            try {
                while (next < count) await run(next++, lane);
            } catch (error) {
                next = count;
                throw error;
            }
        }
        const results = await Promise.allSettled(Array.from({ length: Math.min(limit, count) }, drain));
        for (const result of results) if (result.status === 'rejected') throw result.reason;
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

    const lazyHistory = new WeakMap<object, {
        archives?: Record<string, Blob[]>;
        nativeArchives?: Record<string, string[]>;
        nativeBundle?: { worldId: string; archives: Record<string, NativeSnapshotChunkRef[]> };
        job?: Promise<void> | null;
    }>();

    function unpackedArray(arrays: ArrayBufferView[], index: number): ArrayBufferView {
        const value = arrays[index];
        if (!value) throw new Error('快照缺少数组分块');
        return value;
    }

    function decodeTypedArray(type: string, buf: ArrayBuffer): ArrayBufferView {
        if (type === 'DataView') return new DataView(buf);
        const Ctor = getArrayCtor(type);
        if (!Ctor) throw new Error('快照包含未知数组类型：' + type);
        if (buf.byteLength % Ctor.BYTES_PER_ELEMENT !== 0) {
            throw new Error('快照数组字节长度与元素大小不对齐：' + type);
        }
        return new Ctor(buf);
    }

    // 分块大小相差很大。空闲时立即领取下一个块，限制同时解压的数量和瞬时内存。
    async function readArrays(parts: (SnapshotPacked | { type: string; hash: string })[]): Promise<ArrayBufferView[]> {
        const arrays = new Array<ArrayBufferView>(parts.length);
        await forChunks(parts.length, async i => {
            const part = parts[i];
            const bytes = 'bytes' in part ? part.bytes : await nativeGetBlob(part.hash);
            if (!bytes) throw new Error('快照缺少数组分块');
            const buf = await expandBlobToBuffer(bytes, MAX_ARRAY_EXPAND_BYTES);
            arrays[i] = decodeTypedArray(part.type, buf);
        }, readConcurrency());
        return arrays;
    }

    async function readBody(hash: string): Promise<EncodedGraphPayload> {
        const blob = await nativeGetBlob(hash);
        if (!blob) throw new Error('快照缺少正文');
        return expandBlobToJson<EncodedGraphPayload>(blob, MAX_JSON_EXPAND_BYTES);
    }

    // 正文、数组和每种军史都按写入顺序连续存放。逐组取回，避免大包超过内存预算后退化成数百次请求。
    async function readPackParts(
        worldId: string,
        refs: readonly NativeSnapshotChunkRef[],
        consume: (index: number, bytes: Blob) => Promise<void>,
        limit = readConcurrency()
    ): Promise<void> {
        // 最多同时读两组，给正在解压的数组留出空间。单个超大块仍独立读取。
        const budget = (isConstrainedRuntime() ? 12 : 32) * 1024 * 1024;
        const groups: { first: number; stop: number; start: number; end: number }[] = [];
        for (let first = 0; first < refs.length;) {
            const start = refs[first].offset;
            let end = start + refs[first].length;
            let stop = first + 1;
            while (stop < refs.length && refs[stop].offset === end && end - start + refs[stop].length <= budget) {
                end += refs[stop++].length;
            }
            groups.push({ first, stop, start, end });
            first = stop;
        }
        const lanes = Math.min(2, groups.length, limit);
        await forChunks(groups.length, async group => {
            const { first, stop, start, end } = groups[group];
            // 合并 Range 被拒时仍可读取本组各块。校验失败则直接中止，避免重复下载损坏的数据。
            const range = stop - first > 1 ? await nativeGetPackRange(worldId, start, end - 1) : null;
            await forChunks(stop - first, async i => {
                const index = first + i, ref = refs[index];
                const raw = range ?? await nativeGetPackRange(worldId, ref.offset, ref.offset + ref.length - 1);
                if (!raw) throw new Error('快照包缺少分块：' + ref.hash);
                const view = new Uint8Array(raw, range ? ref.offset - start : 0, ref.length);
                if (await sha256Bytes(view) !== ref.hash) throw new Error('快照包分块校验失败：' + ref.hash);
                await consume(index, new Blob([view]));
            }, Math.floor(limit / lanes));
        }, lanes);
    }

    async function readNative(signature: string): Promise<SnapshotRoot | null> {
        const manifest = await nativeGetManifest(signature);
        if (!manifest) return null;
        if (manifest.version === 2) {
            let encoded: EncodedGraphPayload | undefined;
            const arrays = new Array<ArrayBufferView>(manifest.packed.length);
            await readPackParts(manifest.worldId, [manifest.body, ...manifest.packed], async (index, bytes) => {
                if (index === 0) {
                    encoded = await readBundleBody(bytes);
                } else {
                    const part = manifest.packed[index - 1];
                    arrays[index - 1] = decodeTypedArray(part.type, await expandBlobToBuffer(bytes));
                }
            });
            if (!encoded) throw new Error('快照包缺少正文');
            const world = decodeGraph(encoded, arrays) as SnapshotRoot;
            const mil = world.Hc?.Pol?.military;
            if (mil) lazyHistory.set(mil, { nativeBundle: { worldId: manifest.worldId, archives: manifest.archives } });
            return world;
        }
        const [encoded, arrays] = await Promise.all([readBody(manifest.bodyHash), readArrays(manifest.packed)]);
        const world = decodeGraph(encoded, arrays) as SnapshotRoot;
        const mil = world.Hc?.Pol?.military;
        if (mil) lazyHistory.set(mil, { nativeArchives: manifest.archives });
        return world;
    }

    // 可携带包与缓存共用分块逻辑。仅保存缓存时探测并写入原生存储。
    async function buildParts(
        world: SnapshotRoot,
        options?: SnapshotSerializeOptions,
        signature?: string,
        onProgress?: (done: number, total: number) => void,
        bundleLockWorldId?: string | null
    ): Promise<SnapshotParts> {
        const mil = world.Hc?.Pol?.military;
        const root: Record<string, unknown> = { K: world.K, Cl: world.Cl, Hy: world.Hy, Cv: world.Cv, historyCv: world.historyCv, Hc: world.Hc, generationMs: world.generationMs };
        if (world.Geo !== undefined) {
            root['Geo'] = world.Geo;
            root['geoSchema'] = world.Geo.schemaVersion;
        }
        if (world.M !== undefined) root['M'] = world.M;
        if (options?.includeTerrain) {
            for (const extra of ['P', 'geoEdits', 'authoredGeography', 'potential', 'soloSoil', 'cultureTheme', 'languageTheme', 'religionTheme', 'terrainBase', '_soloBackup', '_soloGeoOverlay'] as const) {
                if (world[extra] !== undefined) root[extra] = world[extra];
            }
        }
        const arrays: ArrayBufferView[] = [], packed: SnapshotPacked[] = [], archives: Record<string, Blob[]> = {};
        const exclude = new Set<object>();
        if (mil) for (const name of LOGS) { const v = mil[name]; if (v && typeof v === 'object') exclude.add(v); }
        const extract = (value: object) => {
            if (exclude.has(value)) return [];
            if (ArrayBuffer.isView(value) && value.byteLength >= 32768) {
                const index = arrays.push(value) - 1;
                return { worldArray: index };
            }
            return undefined;
        };
        // 原生包和导出在编码时直接抽出大数组、军史。仅 IndexedDB 需要可结构化克隆的对象图。
        const nativeDetected = signature !== undefined && await detectNative();
        if (signature !== undefined && !nativeDetected && directoryLocked) throw new SnapshotConflictError('无法连接当前存档目录，快照未写入');
        const bodyEncoded = nativeDetected || signature === undefined ? encodeGraph(root, extract) : null;
        const body = bodyEncoded ? null : graph(root, extract);
        // 每个任务只在领取后创建 Blob：
        // - V2 桌面模式：仅本地并行 gzip 压缩，全部完成后合并为单包 snapshot.pack 一次性写入所属世界文件夹；
        // - V1 / Android 模式：压缩后逐块上传原生 blob，清单最后提交。
        // V2 不跨目录读写缓存。分块上传模式下，上传失败时停止后续上传并完成压缩。
        const v2WorldId = nativeDetected && nativeV2 && !bridge && signature !== undefined
            ? worldIdFromSignature(signature)
            : null;
        if (nativeDetected && nativeV2 && !bridge && !v2WorldId) throw Error('快照缺少有效的世界标识');
        const useV2Bundle = v2WorldId !== null;
        const manifest: NativeSnapshotManifest | null = nativeDetected && !useV2Bundle && signature !== undefined
            ? { version: 1, signature, bodyHash: '', packed: [], archives: {} }
            : null;
        let native = manifest !== null;
        let bodyBlob: Blob | null = null;
        async function upload(bytes: Blob, record: (target: NativeSnapshotManifest, hash: string) => void) {
            if (!native || !manifest) return;
            const hash = await nativePutBlob(bytes);
            if (hash) record(manifest, hash);
            else native = false;
        }
        const jobs: Array<(pack: typeof compress) => Promise<void>> = [];
        if (useV2Bundle) {
            jobs.push(async pack => {
                const json = new Blob([JSON.stringify(bodyEncoded)], { type: 'application/json' });
                if (json.size > snapshotBodyLimit()) throw new Error('本机快照正文过大，无法缓存本次推演');
                bodyBlob = await pack(json);
            });
        } else if (native) jobs.push(async pack => {
            try {
                const bytes = await pack(new Blob([JSON.stringify(bodyEncoded)], { type: 'application/json' }));
                await upload(bytes, (target, hash) => { target.bodyHash = hash; });
            } catch (err: unknown) {
                if (err instanceof SnapshotConflictError) throw err;
                native = false;
            }
        });
        arrays.forEach((value, i) => {
            jobs.push(async pack => {
                const type = value.constructor.name;
                const bytes = await pack(new Blob([value as BlobPart]));
                packed[i] = { type, bytes };
                await upload(bytes, (target, hash) => { target.packed[i] = { type, hash }; });
            });
        });
        if (mil) {
            let pending = lazyHistory.get(mil);
            // 若当前已持有同一个 worldId 的 bundle 锁，严禁反向 await 需要同一把锁的 pending.job（防 AB-BA 死锁）。
            if (pending?.job && !(bundleLockWorldId && pending.nativeBundle?.worldId === bundleLockWorldId)) {
                await pending.job;
                pending = lazyHistory.get(mil);
            }
            // 转存或导出未展开的军史时同样合并读取，单个任务按日志种类依次复用压缩块。
            const bundle = pending?.nativeBundle;
            if (bundle) {
                jobs.push(async () => {
                    for (const name of LOGS) {
                        const chunks: Blob[] = archives[name] = [];
                        const hashes: string[] = [];
                        if (manifest) manifest.archives[name] = hashes;
                        await readPackParts(bundle.worldId, bundle.archives[name] ?? [], async (i, blob) => {
                            chunks[i] = blob;
                            if (manifest) await upload(blob, (_, hash) => { hashes[i] = hash; });
                        });
                    }
                });
            } else for (const name of LOGS) {
                const chunks: Blob[] = archives[name] = [];
                const hashes: string[] = [];
                if (manifest) manifest.archives[name] = hashes;
                if (pending?.nativeArchives) {
                    const refs = pending.nativeArchives[name] ?? [];
                    refs.forEach((hash, i) => {
                        jobs.push(async () => {
                            const blob = await nativeGetBlob(hash);
                            if (!blob) throw new Error('缺少本机快照历史分块，无法完整导出：' + hash);
                            chunks[i] = blob;
                            hashes[i] = hash;
                        });
                    });
                    continue;
                }
                if (pending) {
                    archives[name] = [...(pending.archives?.[name] ?? [])];
                    if (manifest) archives[name].forEach((bytes, i) => {
                        jobs.push(() => upload(bytes, (_, hash) => { hashes[i] = hash; }));
                    });
                    continue;
                }
                const rows = Array.isArray(mil[name]) ? mil[name] as unknown[] : [];
                // 桌面端 V2 单包聚合历史日志减少块数、提升 gzip 字典压缩率与写盘速度；移动端和导出包保留较小的内存峰值。
                const v2Desktop = useV2Bundle && !isConstrainedRuntime();
                const size = name === 'campaigns'
                    ? (v2Desktop ? 1024 : ((native || useV2Bundle) && !bridge ? 512 : 64))
                    : (v2Desktop ? 4096 : 1024);
                for (let i = 0; i < rows.length; i += size) {
                    jobs.push(async pack => {
                        const bytes = await pack(new Blob([JSON.stringify(rows.slice(i, i + size))]));
                        chunks[i / size] = bytes;
                        await upload(bytes, (_, hash) => { hashes[i / size] = hash; });
                    });
                }
            }
        }
        let done = 0;
        const stride = Math.max(1, Math.ceil(jobs.length / 50));
        const constrained = isConstrainedRuntime();
        const cores = typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
            ? navigator.hardwareConcurrency
            : 2;
        const parallel = signature !== undefined && !constrained && 'importScripts' in G &&
            typeof Worker === 'function' && typeof G.CompressionStream === 'function' &&
            cores >= 4;
        const laneCount = constrained ? 2 : Math.min(4, Math.max(2, Math.floor(cores) - 1));
        const lanes = Array.from({ length: laneCount }, (_, i) =>
            compressor(parallel && i < cores - 1));
        try {
            await forChunks(jobs.length, async (i, lane) => {
                await jobs[i](lanes[lane].pack);
                done++;
                if (done % stride === 0 || done === jobs.length) onProgress?.(done, jobs.length);
            }, lanes.length);
        } finally {
            for (const lane of lanes) lane.close();
        }
        return { body, bodyEncoded, bodyBlob, v2WorldId, packed, archives, manifest: native ? manifest : null };
    }

    async function serialize(world: SnapshotRoot, options?: SnapshotSerializeOptions): Promise<SnapshotSerialized> {
        const { bodyEncoded, packed, archives } = await buildParts(world, options);
        if (!bodyEncoded) throw new Error('无法编码世界快照');
        return { bodyEncoded, packed, archives };
    }

    async function deserialize(parts: SnapshotSerialized): Promise<SnapshotRoot> {
        const world = decodeGraph(parts.bodyEncoded, await readArrays(parts.packed)) as SnapshotRoot;
        if (!checkedRoot(world)) throw new Error('数据包的地理或主属记录与当前版本不匹配，无法恢复完整世界');
        const mil = world.Hc?.Pol?.military;
        if (mil) registerHistory(mil, parts.archives);
        return world;
    }

    async function save(signature: string, world: SnapshotRoot, onProgress?: (done: number, total: number) => void, options?: SnapshotSaveOptions): Promise<void> {
        assertWritable();
        // 先于获取 bundle 锁等待在途的 history() 任务，杜绝 save() 与 history() 互相等待的 AB-BA 死锁。
        const milPre = world.Hc?.Pol?.military;
        if (milPre) {
            const prePending = lazyHistory.get(milPre);
            if (prePending?.job) await prePending.job.catch(() => undefined);
        }
        const lockWorldId = worldIdFromSignature(signature);
        const runSave = async (): Promise<void> => {
            const { body, bodyEncoded, bodyBlob, v2WorldId, packed, archives, manifest } = await buildParts(world, options, signature, onProgress, lockWorldId);
            if (v2WorldId && bodyBlob) {
                const nextArchives = await nativePutPackAndManifestV2(
                    v2WorldId,
                    signature,
                    bodyBlob,
                    packed,
                    archives,
                    !!options?.creating
                ).catch((err: unknown) => {
                    if (err instanceof SnapshotConflictError) throw err;
                    return null;
                });
                if (!nextArchives) throw Error('本机快照写入失败，请检查当前存档目录与剩余空间');
                // 单包覆写后各历史分块字节偏移已更新，必须就地同步刷新内存中 lazyHistory 的偏移清单（含正在排队等锁的 pending.job），防止后续 Range 切片错位。
                const mil = world.Hc?.Pol?.military;
                if (mil) {
                    const existing = lazyHistory.get(mil);
                    if (existing) {
                        existing.nativeBundle = { worldId: v2WorldId, archives: nextArchives };
                        delete existing.nativeArchives;
                        delete existing.archives;
                    }
                }
                return;
            }
            if (manifest) {
                const ok = await nativePutManifest(signature, manifest).catch((err: unknown) => {
                    if (err instanceof SnapshotConflictError) throw err;
                    return false;
                });
                if (ok) return;
            }
            // 原生写入失败才还原对象图，保留分块引用供 IndexedDB 读取时绑定。
            const row: SnapshotRow = { signature, body: bodyEncoded ? decodeGraph(bodyEncoded, null) : body, packed, archives };
            await stored<SnapshotRow>('readwrite', store => { store.put(row, signature); return { result: undefined }; });
        };
        if (lockWorldId) return withBundleLock(lockWorldId, runSave);
        return runSave();
    }

    // 两条存储路径使用同一布局标记。旧缓存无标记时按未命中处理，由生成入口重算。
    function checkedRoot(world: SnapshotRoot | null | undefined): SnapshotRoot | null {
        if (!world || typeof world !== 'object' || Array.isArray(world)) return null;
        // 只有宗主编号而缺少同期条款时，不能将所有历史身份显示成普通附庸。
        const states = world.Hc?.Pol?.polities;
        if (states !== undefined) {
            if (!Array.isArray(states)) return null;
            for (const state of states) {
                const log = state?.vas, terms = state?.subjectTerms;
                if (!Array.isArray(log) || log.length !== (terms?.length ?? 0) * 2) return null;
                if (!log.length) continue;
                if (!Array.isArray(terms)) return null;
                for (let i = 0; i < log.length; i += 2) {
                    const lord = log[i + 1], term = terms[i / 2];
                    if (lord === -1 ? term !== null : !states[lord] || !term?.kind) return null;
                    if (term?.kind === 'protectorate' && term.protectorate?.lord !== lord) return null;
                }
            }
        }
        if (world.Geo === undefined && world.geoSchema === undefined) return world;
        return world.geoSchema === 4 && world.Geo?.schemaVersion === world.geoSchema ? world : null;
    }

    // IndexedDB.get 已经给每次读取创建一份独立的结构化克隆。只替换占位符，无需再复制整个世界。
    function restoreArrays(root: unknown, arrays: ArrayBufferView[]): unknown {
        const seen = new WeakSet<object>();
        function visit(value: unknown): unknown {
            if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
            const record = value as Record<string, unknown>;
            if (typeof record['worldArray'] === 'number' && !Array.isArray(value) && Object.keys(record).length === 1)
                return unpackedArray(arrays, record['worldArray']);
            if (seen.has(value)) return value;
            seen.add(value);
            if (value instanceof Map) {
                const rows = [...value];
                value.clear();
                for (const [key, item] of rows) value.set(visit(key), visit(item));
            } else if (value instanceof Set) {
                const items = [...value];
                value.clear();
                for (const item of items) value.add(visit(item));
            } else {
                // 数组还可携带非索引属性，遍历自有键同时跳过稀疏数组的空位。
                for (const key in record) {
                    if (!Object.hasOwn(record, key)) continue;
                    const item = record[key];
                    if (item && typeof item === 'object') record[key] = visit(item);
                }
            }
            return value;
        }
        return visit(root);
    }

    async function read(signature: string): Promise<SnapshotRoot | null> {
        if (await detectNative()) {
            const nativeHit = await readNative(signature).catch((err: unknown) => {
                if (err instanceof SnapshotConflictError) throw err;
                return null;
            });
            // V2 的快照归存档目录所有。缺失时由当前输入重算，不能读取同一端口下别处的同名数据。
            if (nativeHit || (nativeV2 && !bridge)) return checkedRoot(nativeHit);
        } else if (directoryLocked) return null;
        if (!G.indexedDB) return null;
        const data = await stored<SnapshotRow>('readonly', store => {
            const holder: { result: SnapshotRow | undefined } = { result: undefined };
            const req = store.get(signature);
            req.onsuccess = () => { holder.result = req.result as SnapshotRow | undefined; };
            return holder;
        });
        if (!data || data.signature !== signature || !checkedRoot(data.body as SnapshotRoot)) return null;
        const world = restoreArrays(data.body, await readArrays(data.packed)) as SnapshotRoot;
        const mil = world.Hc?.Pol?.military;
        if (mil) registerHistory(mil, data.archives);
        return world;
    }

    // Config.encode 的 x 项还保存自定义参数、人口、气候、关联重摇和奇观设置。只去掉单图版本。
    function soloHistoryKey(signature: string) {
        const params = new URLSearchParams(signature.slice(0, signature.indexOf('\0')));
        if (!params.get('w') || !params.get('s') || !/^[a-f0-9]{16}$/.test(params.get('h') ?? '') ||
            params.has('earth') || params.getAll('x').length > 1) return;
        const keep: string[] = [];
        let rolls = '';
        for (const tag of params.get('x')?.split('~') ?? []) {
            if (!tag) return;
            if (!tag.startsWith('m')) keep.push(tag);
            else {
                if (rolls || !/^m[a-z]+:[1-9]\d{0,3}(,[a-z]+:[1-9]\d{0,3})*$/.test(tag)) return;
                rolls = tag;
            }
        }
        if (keep.length) params.set('x', keep.join('~'));
        else params.delete('x');
        return { base: params.toString(), rolls };
    }

    // 新存档独立拥有历史缓存和军史，不能借用旧目录。
    async function copyHistory(fromSignature: string, signature: string, military?: SnapshotMilitary, solo?: {keepSource:boolean}): Promise<boolean> {
        const from = worldIdFromSignature(fromSignature), to = worldIdFromSignature(signature);
        if (!from?.startsWith('w-') || !to?.startsWith('w-') || from === to) return false;
        const stages = (s: string) => s.slice(s.indexOf('\0'));
        if (solo) {
            const old = soloHistoryKey(fromSignature), next = soloHistoryKey(signature);
            if (!old || !next || old.base !== next.base || old.rolls === next.rolls || stages(fromSignature) !== stages(signature)) return false;
        } else if (!signature.endsWith('|pre-edit=1') ||
            stages(fromSignature).replace(/\|pre-edit=1$/, '') !== stages(signature).replace(/\|pre-edit=1$/, '')) return false;
        // 立即编辑导入的世界时，原图可能还在压缩。所有存储后端都须等这份原图写完再换键。
        assertWritable();
        return withBundleLock(from, async () => {
            assertWritable();
            if (await detectNative()) {
                if (!bridge && nativeV2) {
                    assertWritable();
                    const response = await fetchWithTimeout('/__planet_data__/worlds/' + encodeURIComponent(to) + '/snapshot/manifest', {
                        method: 'POST', headers: { ...nativeHeaders(), 'Content-Type': 'application/json' },
                        body: JSON.stringify({ fromSignature, signature, solo: solo ? true : undefined })
                    });
                    if (!response.ok) return false;
                    const pending = military && lazyHistory.get(military);
                    if (pending?.nativeBundle?.worldId === from) {
                        const target = await nativeGetManifest(signature);
                        if (target?.version !== 2) return false;
                        // 同一历史可能被另一窗口重存，分块偏移取新清单，只接受内容相同的军史。
                        for (const name of LOGS) {
                            const before = pending.nativeBundle.archives[name] ?? [], after = target.archives[name] ?? [];
                            if (before.length !== after.length || before.some((r, i) => r.hash !== after[i].hash || r.length !== after[i].length))
                                return false;
                        }
                        pending.nativeBundle = { worldId: to, archives: target.archives };
                    }
                    return true;
                }
                const manifest = await nativeGetManifest(fromSignature);
                return manifest?.version === 1 && nativePutManifest(signature, { ...manifest, signature });
            }
            if (directoryLocked || !G.indexedDB) return false;
            // 浏览器快照与军史已在当前事务内，换键不必重新推演、压缩或留下重复的大对象。
            return !!await stored<boolean>('readwrite', store => {
                const holder = { result: false };
                const request = store.get(fromSignature);
                request.onsuccess = () => {
                    const row = request.result as SnapshotRow | undefined;
                    if (readOnlyMode || row?.signature !== fromSignature || !checkedRoot(row.body as SnapshotRoot)) return;
                    store.put({ ...row, signature }, signature);
                    if (!solo?.keepSource) store.delete(fromSignature);
                    holder.result = true;
                };
                return holder;
            });
        });
    }

    async function remove(signature: string): Promise<void> {
        assertWritable();
        if (await detectNative()) {
            await nativeDeleteManifest(signature).catch((err: unknown) => {
                if (err instanceof SnapshotConflictError) throw err;
                return false;
            });
            if (nativeV2 && !bridge) return;
        } else if (directoryLocked) return;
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
            if (pending.nativeBundle) {
                const list = pending.nativeBundle.archives[name] ?? [];
                chunks += list.length;
                if (name === 'campaigns') campaignChunks += list.length;
                for (const ref of list) bytes += ref.length;
            } else if (pending.nativeArchives) {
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
            const runRead = async (): Promise<void> => {
                const cur = lazyHistory.get(target) ?? pending;
                const result: Record<string, unknown[]> = {};
                // 同时展开的军史 JSON 控制在 2–4 块。每块按原序回填，全部验证成功后才替换当前世界的军史。
                const limit = Math.min(4, readConcurrency());
                for (const name of LOGS) {
                    const chunks: unknown[][] = [];
                    const decode = async (i: number, bytes: Blob) => {
                        const rows = await expandBlobToJson<unknown>(bytes);
                        if (!Array.isArray(rows)) throw new Error('快照历史日志分块格式无效');
                        chunks[i] = rows;
                    };
                    if (cur.nativeBundle) {
                        await readPackParts(cur.nativeBundle.worldId, cur.nativeBundle.archives[name] ?? [], decode, limit);
                    } else {
                        const parts = cur.nativeArchives?.[name] ?? cur.archives?.[name] ?? [];
                        await forChunks(parts.length, async i => {
                            const part = parts[i];
                            const bytes = typeof part === 'string' ? await nativeGetBlob(part) : part;
                            if (!bytes) throw new Error('缺少原生快照历史分块：' + part);
                            await decode(i, bytes);
                        }, limit);
                    }
                    result[name] = chunks.length === 1 ? chunks[0] : chunks.flat();
                }
                Object.assign(target, result);
                lazyHistory.delete(target);
            };
            const lockWorldId = pending.nativeBundle?.worldId;
            if (lockWorldId) await withBundleLock(lockWorldId, runRead);
            else await runRead();
        })().catch((error: unknown) => { pending.job = null; throw error; }) as Promise<void>;
    }

    function fingerprint(parts: unknown): string {
        const text = JSON.stringify(parts);
        let h = 0x811c9dc5;
        for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return 'fnv1a-' + h.toString(36) + '-' + text.length.toString(36);
    }

    const api: WorldSnapshotApi = { bindPort, setDirectory, setReadOnly, save, read, remove, copyHistory, history, registerHistory, archiveStats, fingerprint, serialize, deserialize };
    G.WorldSnapshot = api;
})(typeof self !== 'undefined' ? self : window);
