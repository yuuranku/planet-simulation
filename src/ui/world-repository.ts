/* 统一世界仓库：稳定世界编号 + 版本账本 + 内容仓库 + 删除计划。
   浏览器端以 planet-world-repository-v1 为真源；旧库只读迁移，迁移完成前不删除旧数据。
   页面仍通过既有 WorldStore/WorldAssets 接口读写，本模块负责镜像、迁移与引用感知删除。 */

interface RepoRecord {
    key?: string;
    engineVersion?: string;
    rulesVersion?: string;
    builtin?: boolean;
    created?: unknown;
    state?: Record<string, unknown>;
    evidence?: unknown;
    [key: string]: unknown;
}

interface RepoDeletionPlan {
    worldId: string;
    legacyIdentities: string[];
    assetHashes: string[];
    sharedAssetHashes: string[];
    photoIds: string[];
    sharedPhotoIds: string[];
    draftIds: string[];
    cityKeys: { worldId: string; cityId: string }[];
    fileHandleKeys: string[];
    snapshotKeys: string[];
}

interface RepoEntityRow {
    worldId: string;
    legacyIdentities: string[];
    created: number;
    deleted?: boolean;
}

interface RepoVersionRow {
    id: string;
    worldId: string;
    legacyIdentity: string;
    record: RepoRecord;
    assets: string[];
    photos: string[];
    drafts: string[];
    savedAt: number;
}

interface RepoDeletionRow {
    plan?: RepoDeletionPlan;
    at?: number;
    phase?: string;
}

interface WorldRepositoryApi {
    DB_NAME: string;
    HASH_RE: RegExp;
    worldIdFor(rec: RepoRecord): string;
    legacyIdentity(rec: RepoRecord): string;
    collectAssetHashes(rec: RepoRecord): string[];
    collectPhotoIds(rec: RepoRecord): string[];
    collectDraftIds(rec: RepoRecord, links: Record<string, string>): string[];
    buildEntityIndex(records: RepoRecord[]): { byIdentity: Map<string, string>; byWorldId: Map<string, RepoRecord[]> };
    planDeletion(records: RepoRecord[], target: RepoRecord, links?: Record<string, string>): RepoDeletionPlan;
    mirrorRecords(records: RepoRecord[], source: string): Promise<number>;
    migrateLegacy(records: RepoRecord[]): Promise<{ worlds: number; assets: number; photos: number; cityLayouts: number; drafts: number }>;
    executeDeletion(plan: RepoDeletionPlan): Promise<void>;
    resumeDeletions(): Promise<number>;
    collectOrphans(records: RepoRecord[], draftLinks?: Record<string, string>): Promise<{ contents: string[]; photos: string[]; drafts: string[] }>;
    crawlDatabases(): Promise<string[]>;
    detectNative(): Promise<boolean>;
    nativePutBlob(hash: string, body: Blob): Promise<boolean>;
    nativeGetBlob(hash: string): Promise<Blob | null>;
    nativeDeleteBlob(hash: string): Promise<boolean>;
    nativePutKV(store: string, key: string, value: string): Promise<boolean>;
    nativeGetKV(store: string, key: string): Promise<string | null>;
    nativeDeleteKV(store: string, key: string): Promise<boolean>;
    nativeListKV(store: string): Promise<string[]>;
    openDb(): Promise<IDBDatabase>;
    stats(): Promise<{ entities: number; versions: number; contents: number; photos: number; cityLayouts: number }>;
}

interface AndroidWorldDataBridge {
    ping(): string;
    putBlob(hash: string, base64: string): boolean;
    getBlob(hash: string): string | null;
    deleteBlob(hash: string): boolean;
    putKV(store: string, key: string, valueJson: string): boolean;
    getKV(store: string, key: string): string | null;
    deleteKV(store: string, key: string): boolean;
    listKV(store: string): string | null;
}

interface WorldRepositoryScope {
    indexedDB: IDBFactory;
    fetch?: typeof fetch;
    btoa?: (data: string) => string;
    atob?: (data: string) => string;
    AndroidWorldData?: unknown;
    WorldStore?: { openDb(name: string, version: number, store: string): Promise<IDBDatabase> };
    WorldRepository?: WorldRepositoryApi;
}

(function (G: WorldRepositoryScope) {
    'use strict';
    const DB_NAME = 'planet-world-repository-v1';
    const DB_VERSION = 1;
    const MIGRATION_KEY = 'migration-v1';
    const HASH_RE = /^[a-f0-9]{64}$/;

    function isRecord(value: unknown): value is Record<string, unknown> {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    function asRecord(value: unknown): Record<string, unknown> {
        return isRecord(value) ? value : {};
    }

    function clone<T>(value: T): T {
        return value === undefined ? value : JSON.parse(JSON.stringify(value)) as T;
    }

    // 双哈希短编号：仅作迁移期稳定分组键，两个独立 32 位哈希同时碰撞的概率可忽略。
    function hashText(text: string): string {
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

    function legacyIdentity(rec: RepoRecord): string {
        return `${rec.key ?? ''}\0${rec.engineVersion ?? ''}\0${rec.rulesVersion ?? ''}`;
    }

    function worldIdFor(rec: RepoRecord): string {
        if (rec.builtin) return 'earth-personal';
        const identity = legacyIdentity(rec);
        return 'w-' + hashText(identity) + '-' + identity.length.toString(36);
    }

    function collectAssetHashes(rec: RepoRecord): string[] {
        const found = new Set<string>();
        const visit = (value: unknown): void => {
            if (typeof value === 'string') {
                if (HASH_RE.test(value)) found.add(value);
                return;
            }
            if (!value || typeof value !== 'object') return;
            if (Array.isArray(value)) { for (const item of value) visit(item); return; }
            for (const item of Object.values(value as Record<string, unknown>)) visit(item);
        };
        visit(rec.state ?? {});
        return [...found].sort();
    }

    function collectPhotoIds(rec: RepoRecord): string[] {
        const found = new Set<string>();
        const visit = (value: unknown): void => {
            if (!value || typeof value !== 'object') return;
            if (Array.isArray(value)) { for (const item of value) visit(item); return; }
            const obj = value as Record<string, unknown>;
            const photo = obj.photo;
            if (isRecord(photo) && typeof photo.id === 'string') found.add(photo.id);
            for (const block of Array.isArray(obj.blocks) ? obj.blocks : []) {
                if (isRecord(block) && typeof block.photo === 'string') found.add(block.photo);
            }
            for (const item of Object.values(obj)) visit(item);
        };
        visit(rec.evidence ?? null);
        return [...found].sort();
    }

    function collectDraftIds(rec: RepoRecord, links: Record<string, string>): string[] {
        const ids = new Set<string>();
        const state = asRecord(rec.state);
        for (const slot of ['creation', 'humanEdit'] as const) {
            const ref = state[slot];
            if (isRecord(ref) && typeof ref.draft === 'string') ids.add(ref.draft);
        }
        const linked = links[rec.key ?? ''];
        if (linked) ids.add(linked);
        return [...ids].sort();
    }

    function collectCityIds(rec: RepoRecord): string[] {
        const ids = new Set<string>();
        const visit = (value: unknown): void => {
            if (!value || typeof value !== 'object') return;
            if (Array.isArray(value)) { for (const item of value) visit(item); return; }
            const obj = value as Record<string, unknown>;
            if (isRecord(obj.towns)) for (const key of Object.keys(obj.towns)) ids.add(key);
            for (const item of Object.values(obj)) visit(item);
        };
        visit(rec.evidence ?? null);
        return [...ids].sort();
    }

    function buildEntityIndex(records: RepoRecord[]): { byIdentity: Map<string, string>; byWorldId: Map<string, RepoRecord[]> } {
        const byIdentity = new Map<string, string>();
        const byWorldId = new Map<string, RepoRecord[]>();
        for (const rec of records) {
            const wid = worldIdFor(rec);
            byIdentity.set(legacyIdentity(rec), wid);
            const list = byWorldId.get(wid);
            if (list) list.push(rec); else byWorldId.set(wid, [rec]);
        }
        return { byIdentity, byWorldId };
    }

    function planDeletion(records: RepoRecord[], target: RepoRecord, links: Record<string, string> = {}): RepoDeletionPlan {
        const index = buildEntityIndex(records);
        const wid = worldIdFor(target);
        const group = index.byWorldId.get(wid) ?? [target];
        const otherRecords = records.filter(rec => worldIdFor(rec) !== wid);
        const assetUse = new Map<string, number>();
        const photoUse = new Map<string, number>();
        for (const rec of otherRecords) {
            for (const h of collectAssetHashes(rec)) assetUse.set(h, (assetUse.get(h) ?? 0) + 1);
            for (const id of collectPhotoIds(rec)) photoUse.set(id, (photoUse.get(id) ?? 0) + 1);
        }
        const assets = new Set<string>();
        const photos = new Set<string>();
        const drafts = new Set<string>();
        for (const rec of group) {
            for (const h of collectAssetHashes(rec)) assets.add(h);
            for (const id of collectPhotoIds(rec)) photos.add(id);
            for (const id of collectDraftIds(rec, links)) drafts.add(id);
        }
        const otherDraftWorldKeys = new Set<string>();
        for (const rec of otherRecords) for (const id of collectDraftIds(rec, links)) otherDraftWorldKeys.add(id);
        return {
            worldId: wid,
            legacyIdentities: group.map(legacyIdentity),
            assetHashes: [...assets].filter(h => !assetUse.has(h)).sort(),
            sharedAssetHashes: [...assets].filter(h => assetUse.has(h)).sort(),
            photoIds: [...photos].filter(id => !photoUse.has(id)).sort(),
            sharedPhotoIds: [...photos].filter(id => photoUse.has(id)).sort(),
            draftIds: [...drafts].filter(id => !otherDraftWorldKeys.has(id)).sort(),
            cityKeys: collectCityIds(group[0]).map(cityId => ({ worldId: wid, cityId })),
            fileHandleKeys: group.map(rec => legacyIdentity(rec)),
            snapshotKeys: group.map(legacyIdentity)
        };
    }

    let dbPromise: Promise<IDBDatabase> | null = null;

    function openDb(): Promise<IDBDatabase> {
        if (dbPromise) return dbPromise;
        const pending = new Promise<IDBDatabase>((resolve, reject) => {
            if (!G.indexedDB) { reject(new Error('当前环境不支持 IndexedDB')); return; }
            const request = G.indexedDB.open(DB_NAME, DB_VERSION);
            let blocked = false;
            request.onupgradeneeded = () => {
                const db = request.result;
                for (const name of ['entities', 'versions', 'contents', 'photos', 'cityLayouts', 'draftLinks', 'snapshots', 'deletions', 'meta']) {
                    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
                }
            };
            request.onerror = () => reject(request.error || new Error('无法打开世界仓库'));
            request.onblocked = () => { blocked = true; reject(new Error('世界仓库被其他页面占用')); };
            request.onsuccess = () => {
                const opened = request.result;
                if (blocked) { opened.close(); if (dbPromise === pending) dbPromise = null; reject(new Error('世界仓库被其他页面占用')); return; }
                opened.onversionchange = () => { opened.close(); if (dbPromise === pending) dbPromise = null; };
                opened.onclose = () => { if (dbPromise === pending) dbPromise = null; };
                resolve(opened);
            };
        });
        pending.catch(() => { if (dbPromise === pending) dbPromise = null; });
        dbPromise = pending;
        return pending;
    }

    function req<T>(request: IDBRequest<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('世界仓库读写失败'));
        });
    }

    async function putAll<T>(storeName: string, entries: [IDBValidKey, T][]): Promise<void> {
        if (!entries.length) return;
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            for (const [key, value] of entries) store.put(value, key);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error('世界仓库写入失败'));
            transaction.onabort = () => reject(transaction.error || new Error('世界仓库写入中断'));
        });
    }

    async function getAllKeys(storeName: string): Promise<IDBValidKey[]> {
        const db = await openDb();
        return new Promise<IDBValidKey[]>((resolve, reject) => {
            const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAllKeys();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('世界仓库读取失败'));
        });
    }

    async function getAll<T>(storeName: string): Promise<T[]> {
        const db = await openDb();
        return new Promise<T[]>((resolve, reject) => {
            const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
            request.onsuccess = () => resolve(request.result as T[]);
            request.onerror = () => reject(request.error || new Error('世界仓库读取失败'));
        });
    }

    async function getOne<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
        const db = await openDb();
        return new Promise<T | undefined>((resolve, reject) => {
            const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
            request.onsuccess = () => resolve(request.result as T | undefined);
            request.onerror = () => reject(request.error || new Error('世界仓库读取失败'));
        });
    }

    async function deleteKeys(storeName: string, keys: IDBValidKey[]): Promise<void> {
        if (!keys.length) return;
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            const store = transaction.objectStore(storeName);
            for (const key of keys) store.delete(key);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error('世界仓库删除失败'));
            transaction.onabort = () => reject(transaction.error || new Error('世界仓库删除中断'));
        });
    }

    async function mirrorRecords(records: RepoRecord[], source: string): Promise<number> {
        const index = buildEntityIndex(records);
        const entities: [string, RepoEntityRow][] = [];
        const versions: [string, RepoVersionRow][] = [];
        const now = Date.now();
        for (const [wid, group] of index.byWorldId) {
            entities.push([wid, { worldId: wid, legacyIdentities: group.map(legacyIdentity), created: Math.min(...group.map(r => Number(r.created) || now)) }]);
            for (const rec of group) {
                const identity = legacyIdentity(rec);
                versions.push([identity, {
                    id: identity, worldId: wid, legacyIdentity: identity, record: clone(rec),
                    assets: collectAssetHashes(rec), photos: collectPhotoIds(rec), drafts: collectDraftIds(rec, {}), savedAt: now
                }]);
            }
        }
        await putAll<RepoEntityRow>('entities', entities);
        await putAll<RepoVersionRow>('versions', versions);
        await putAll('meta', [[MIGRATION_KEY, { source, at: now, worlds: records.length }]]);
        return records.length;
    }

    async function readLegacyDb(name: string, storeName: string): Promise<Map<IDBValidKey, unknown>> {
        const out = new Map<IDBValidKey, unknown>();
        if (!G.indexedDB) return out;
        const db = await new Promise<IDBDatabase | null>((resolve) => {
            const request = G.indexedDB.open(name);
            request.onerror = () => resolve(null);
            request.onblocked = () => resolve(null);
            request.onsuccess = () => resolve(request.result);
            request.onupgradeneeded = () => { request.result.close(); resolve(null); };
        });
        if (!db) return out;
        try {
            if (!db.objectStoreNames.contains(storeName)) return out;
            const keys = await req(db.transaction(storeName, 'readonly').objectStore(storeName).getAllKeys());
            const values = await req(db.transaction(storeName, 'readonly').objectStore(storeName).getAll());
            keys.forEach((key, i) => out.set(key, values[i]));
            return out;
        } catch {
            return out;
        } finally { db.close(); }
    }

    async function migrateLegacy(records: RepoRecord[]): Promise<{ worlds: number; assets: number; photos: number; cityLayouts: number; drafts: number }> {
        const done = await getOne('meta', MIGRATION_KEY);
        if (done) return { worlds: records.length, assets: 0, photos: 0, cityLayouts: 0, drafts: 0 };
        await mirrorRecords(records, 'legacy-worlds+assets');
        const assetDb = await readLegacyDb('planet-world-assets-1.4.3', 'assets');
        if (assetDb.size) {
            const entries: [string, unknown][] = [];
            for (const [hash, blob] of assetDb) entries.push([String(hash), blob]);
            await putAll('contents', entries);
        }
        const photoDb = await readLegacyDb('planet-evidence-1', 'photos');
        if (photoDb.size) {
            const entries: [string, unknown][] = [];
            for (const [id, value] of photoDb) entries.push([String(id), value]);
            await putAll('photos', entries);
        }
        const cityDb = await readLegacyDb('world-atlas-city-layouts-v3', 'layouts');
        let cityCount = 0;
        if (cityDb.size) {
            const entries: [string, unknown][] = [];
            for (const value of cityDb.values()) {
                if (isRecord(value) && typeof value.worldId === 'string' && typeof value.cityId === 'string') {
                    entries.push([JSON.stringify([value.worldId, value.cityId]), value]);
                    cityCount++;
                }
            }
            await putAll('cityLayouts', entries);
        }
        const draftDb = await readLegacyDb('planet-creation-1', 'drafts');
        if (draftDb.size) {
            const entries: [string, unknown][] = [];
            for (const [id, blob] of draftDb) entries.push(['draft:' + String(id), blob]);
            await putAll('contents', entries);
        }
        return { worlds: records.length, assets: assetDb.size, photos: photoDb.size, cityLayouts: cityCount, drafts: draftDb.size };
    }

    async function deleteFromLegacyDb(name: string, storeName: string, key: IDBValidKey): Promise<void> {
        const db = await (G.WorldStore?.openDb(name, 1, storeName).catch(() => null) ?? Promise.resolve(null));
        if (!db) return;
        await new Promise<void>((resolve, reject) => {
            const transaction = db.transaction(storeName, 'readwrite');
            transaction.objectStore(storeName).delete(key);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error('旧库删除失败'));
            transaction.onabort = () => reject(transaction.error || new Error('旧库删除中断'));
        });
    }

    function ignoreFailure(promise: Promise<void>): Promise<void> {
        return promise.catch(() => undefined);
    }

    // 通用快照键以 legacyIdentity 为前缀（主页面签名构成）；删世界时把该世界各版本的快照一并回收。
    async function deleteSnapshotsByIdentity(identity: string): Promise<void> {
        const db = await (G.WorldStore?.openDb('planet-world-snapshots-v1', 1, 'snapshots').catch(() => null) ?? Promise.resolve(null));
        if (!db) return;
        const keys = await req(db.transaction('snapshots', 'readonly').objectStore('snapshots').getAllKeys()) as string[];
        const doomed = keys.filter(k => typeof k === 'string' && (k === identity || k.startsWith(identity + '|')));
        if (!doomed.length) return;
        await new Promise<void>((resolve, reject) => {
            const transaction = db.transaction('snapshots', 'readwrite');
            const store = transaction.objectStore('snapshots');
            for (const key of doomed) store.delete(key);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error || new Error('快照回收失败'));
            transaction.onabort = () => reject(transaction.error || new Error('快照回收中断'));
        });
    }

    async function executeDeletion(plan: RepoDeletionPlan): Promise<void> {
        await putAll('deletions', [[plan.worldId, { plan, at: Date.now(), phase: 'started' }]]);
        await deleteKeys('versions', plan.legacyIdentities);
        await deleteKeys('entities', [plan.worldId]);
        for (const hash of plan.assetHashes) {
            await deleteKeys('contents', [hash]);
            await ignoreFailure(deleteFromLegacyDb('planet-world-assets-1.4.3', 'assets', hash));
            await nativeDeleteBlob(hash).catch(() => false);
        }
        for (const id of plan.photoIds) {
            await deleteKeys('photos', [id]);
            await ignoreFailure(deleteFromLegacyDb('planet-evidence-1', 'photos', id));
        }
        for (const d of plan.draftIds) {
            await deleteKeys('contents', ['draft:' + d]);
            await ignoreFailure(deleteFromLegacyDb('planet-creation-1', 'drafts', d));
        }
        for (const key of plan.cityKeys) {
            await deleteKeys('cityLayouts', [JSON.stringify([key.worldId, key.cityId])]);
            await ignoreFailure(deleteFromLegacyDb('world-atlas-city-layouts-v3', 'layouts', JSON.stringify([key.worldId, key.cityId])));
        }
        for (const identity of plan.legacyIdentities) {
            await deleteKeys('snapshots', [identity]);
            await ignoreFailure(deleteSnapshotsByIdentity(identity));
            await ignoreFailure(deleteFromLegacyDb('planet-personal-earth', 'world', identity));
            await ignoreFailure(deleteFromLegacyDb('planet-forge-files', 'h', identity));
        }
        await deleteKeys('deletions', [plan.worldId]);
    }

    async function resumeDeletions(): Promise<number> {
        const rows = await getAll<RepoDeletionRow>('deletions');
        for (const row of rows) {
            if (row && row.plan) await executeDeletion(row.plan);
        }
        return rows.length;
    }

    async function collectOrphans(records: RepoRecord[], draftLinks: Record<string, string> = {}): Promise<{ contents: string[]; photos: string[]; drafts: string[] }> {
        const usedAssets = new Set<string>();
        const usedPhotos = new Set<string>();
        const usedDrafts = new Set<string>();
        for (const rec of records) {
            for (const h of collectAssetHashes(rec)) usedAssets.add(h);
            for (const id of collectPhotoIds(rec)) usedPhotos.add(id);
            for (const id of collectDraftIds(rec, draftLinks)) usedDrafts.add(id);
        }
        const keys = (await getAllKeys('contents')).map(String);
        const contents = keys.filter(k => HASH_RE.test(k) && !usedAssets.has(k));
        const drafts = keys.filter(k => k.startsWith('draft:') && !usedDrafts.has(k.slice('draft:'.length))).map(k => k.slice('draft:'.length));
        const photoKeys = (await getAllKeys('photos')).map(String);
        const photos = photoKeys.filter(id => !usedPhotos.has(id));
        return { contents, photos, drafts };
    }

    async function crawlDatabases(): Promise<string[]> {
        const databases: unknown = Reflect.get(G.indexedDB, 'databases');
        if (typeof databases !== 'function') return [];
        try {
            const infos = await (databases as (this: IDBFactory) => Promise<{ name?: string }[]>).call(G.indexedDB);
            return infos.map(info => String(info.name ?? '')).filter(Boolean);
        } catch { return []; }
    }

    // 原生存储客户端（安卓桥 window.AndroidWorldData 优先，其次桌面 Go 服务端 /__planet_data__/）：
    // 探活结果缓存，失败一律回退浏览器库不抛错。
    // 本轮只接删除回收与显式读写口；页面真源仍在浏览器库，切换真源在后续阶段（见 docs 设计约定）。
    type NativeBackend = 'android' | 'http' | 'none';
    const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let nativeBackendPromise: Promise<NativeBackend> | null = null;

    function getAndroidBridge(): AndroidWorldDataBridge | null {
        const candidate = G.AndroidWorldData;
        if (!candidate || typeof candidate !== 'object') return null;
        const obj = candidate as Record<string, unknown>;
        const methods = ['ping', 'putBlob', 'getBlob', 'deleteBlob', 'putKV', 'getKV', 'deleteKV', 'listKV'];
        for (const name of methods) {
            if (typeof obj[name] !== 'function') return null;
        }
        return candidate as AndroidWorldDataBridge;
    }

    function bytesToBase64(bytes: Uint8Array): string {
        if (typeof G.btoa === 'function') {
            const chunks: string[] = [];
            const chunkSize = 0x8000;
            for (let i = 0; i < bytes.length; i += chunkSize) {
                const end = Math.min(i + chunkSize, bytes.length);
                let part = '';
                for (let j = i; j < end; j++) part += String.fromCharCode(bytes[j]);
                chunks.push(part);
            }
            return G.btoa(chunks.join(''));
        }
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
            const b0 = bytes[i];
            const has1 = i + 1 < bytes.length;
            const has2 = i + 2 < bytes.length;
            const b1 = has1 ? bytes[i + 1] : 0;
            const b2 = has2 ? bytes[i + 2] : 0;
            out += BASE64_CHARS[b0 >> 2];
            out += BASE64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
            out += has1 ? BASE64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
            out += has2 ? BASE64_CHARS[b2 & 63] : '=';
        }
        return out;
    }

    function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> | null {
        const cleaned = base64.replace(/[\r\n\t ]+/g, '');
        if (cleaned.length === 0) return new Uint8Array(new ArrayBuffer(0));
        if (typeof G.atob === 'function') {
            try {
                const binary = G.atob(cleaned);
                const bytes = new Uint8Array(new ArrayBuffer(binary.length));
                for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                return bytes;
            } catch {
                return null;
            }
        }
        if (cleaned.length % 4 !== 0) return null;
        const pad = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
        const outLen = (cleaned.length / 4) * 3 - pad;
        const bytes = new Uint8Array(new ArrayBuffer(outLen));
        let pos = 0;
        for (let i = 0; i < cleaned.length; i += 4) {
            const c0 = BASE64_CHARS.indexOf(cleaned[i]);
            const c1 = BASE64_CHARS.indexOf(cleaned[i + 1]);
            const isPad2 = cleaned[i + 2] === '=';
            const isPad3 = cleaned[i + 3] === '=';
            const c2 = isPad2 ? 0 : BASE64_CHARS.indexOf(cleaned[i + 2]);
            const c3 = isPad3 ? 0 : BASE64_CHARS.indexOf(cleaned[i + 3]);
            if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
            if (isPad2 && !isPad3) return null;
            if ((isPad2 || isPad3) && i + 4 !== cleaned.length) return null;
            const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
            bytes[pos++] = (n >> 16) & 0xff;
            if (!isPad2) bytes[pos++] = (n >> 8) & 0xff;
            if (!isPad3) bytes[pos++] = n & 0xff;
        }
        return bytes;
    }

    function detectBackend(): Promise<NativeBackend> {
        if (!nativeBackendPromise) {
            nativeBackendPromise = (async (): Promise<NativeBackend> => {
                const bridge = getAndroidBridge();
                if (bridge) {
                    try {
                        if (bridge.ping() === 'ok') return 'android';
                    } catch {
                        // 安卓桥探活异常时静默继续尝试回退
                    }
                }
                if (typeof G.fetch !== 'function') return 'none';
                try {
                    const ctl = new AbortController();
                    const timer = setTimeout(() => ctl.abort(), 800);
                    try {
                        const resp = await G.fetch('/__planet_data__/ping', { signal: ctl.signal, cache: 'no-store' });
                        return resp.ok && (await resp.text()) === 'ok' ? 'http' : 'none';
                    } finally { clearTimeout(timer); }
                } catch { return 'none'; }
            })();
        }
        return nativeBackendPromise;
    }

    function detectNative(): Promise<boolean> {
        return detectBackend().then(mode => mode !== 'none');
    }

    async function nativeFetch(path: string, init?: RequestInit): Promise<Response | null> {
        if (typeof G.fetch !== 'function' || (await detectBackend()) !== 'http') return null;
        try { return await G.fetch(path, init); } catch { return null; }
    }

    async function nativePutBlob(hash: string, body: Blob): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try {
                const bytes = new Uint8Array(await body.arrayBuffer());
                return bridge.putBlob(hash, bytesToBase64(bytes)) === true;
            } catch { return false; }
        }
        if (mode !== 'http') return false;
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'PUT', body });
        return !!resp && resp.ok;
    }

    async function nativeGetBlob(hash: string): Promise<Blob | null> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return null;
            try {
                const raw = bridge.getBlob(hash);
                if (typeof raw !== 'string') return null;
                const bytes = base64ToBytes(raw);
                return bytes ? new Blob([bytes]) : null;
            } catch { return null; }
        }
        if (mode !== 'http') return null;
        const resp = await nativeFetch('/__planet_data__/blob/' + hash);
        return resp && resp.ok ? resp.blob() : null;
    }

    async function nativeDeleteBlob(hash: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.deleteBlob(hash) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'DELETE' });
        return !!resp && resp.ok;
    }

    async function nativePutKV(store: string, key: string, value: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.putKV(store, key, value) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key), { method: 'PUT', body: value });
        return !!resp && resp.ok;
    }

    async function nativeGetKV(store: string, key: string): Promise<string | null> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return null;
            try {
                const value = bridge.getKV(store, key);
                return typeof value === 'string' ? value : null;
            } catch { return null; }
        }
        if (mode !== 'http') return null;
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key));
        return resp && resp.ok ? resp.text() : null;
    }

    async function nativeDeleteKV(store: string, key: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.deleteKV(store, key) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key), { method: 'DELETE' });
        return !!resp && resp.ok;
    }

    async function nativeListKV(store: string): Promise<string[]> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return [];
            try {
                const raw = bridge.listKV(store);
                if (typeof raw !== 'string') return [];
                const data: unknown = JSON.parse(raw);
                return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [];
            } catch { return []; }
        }
        if (mode !== 'http') return [];
        const resp = await nativeFetch('/__planet_data__/kv/' + store);
        if (!resp || !resp.ok) return [];
        try {
            const data: unknown = await resp.json();
            return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [];
        } catch { return []; }
    }

    async function stats(): Promise<{ entities: number; versions: number; contents: number; photos: number; cityLayouts: number }> {
        return {
            entities: (await getAll('entities')).length,
            versions: (await getAll('versions')).length,
            contents: (await getAll('contents')).length,
            photos: (await getAll('photos')).length,
            cityLayouts: (await getAll('cityLayouts')).length
        };
    }

    const api: WorldRepositoryApi = {
        DB_NAME, HASH_RE,
        worldIdFor, legacyIdentity, collectAssetHashes, collectPhotoIds, collectDraftIds,
        buildEntityIndex, planDeletion, mirrorRecords, migrateLegacy, executeDeletion,
        resumeDeletions, collectOrphans, crawlDatabases, detectNative,
        nativePutBlob, nativeGetBlob, nativeDeleteBlob, nativePutKV, nativeGetKV, nativeDeleteKV, nativeListKV,
        openDb, stats
    };
    G.WorldRepository = api;
})(window);
