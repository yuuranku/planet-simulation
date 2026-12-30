/* 统一世界仓库：稳定世界编号 + 版本账本 + 内容仓库 + 删除计划。
   桌面端 Go 原生数据接口可用时以原生存储（/__planet_data__/）为真源，浏览器 IndexedDB 作只读历史备份与回退兜底；
   原生不可用时静默回退浏览器统一世界仓库（planet-world-repository-v1），旧库只读迁移，校验通过前不删除旧数据。 */

interface RepoRecord {
    key?: string | undefined;
    engineVersion?: string | undefined;
    rulesVersion?: string | undefined;
    builtin?: boolean | undefined;
    created?: unknown;
    state?: unknown;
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

interface NativeKVListItem {
    key: string;
    value: string;
    sha256: string;
}

interface NativeSwitchBrowserState {
    worlds?: RepoRecord[];
    earth?: RepoRecord | null;
    earthPrevious?: RepoRecord | null;
    earthSeed?: number | null;
    earthReference?: Blob | null;
}

type NativeSwitchSource = NativeSwitchBrowserState | (() => Promise<NativeSwitchBrowserState>);

interface NativeSwitchCounts {
    worlds: number;
    entities: number;
    versions: number;
    blobs: number;
    cityLayouts: number;
    photos: number;
    drafts: number;
}

interface NativeSwitchResult {
    active: boolean;
    migrated: boolean;
    verified: boolean;
    counts: NativeSwitchCounts;
    error?: string;
}

interface RepoOrphanReport {
    contents: string[];
    photos: string[];
    drafts: string[];
    totalCount: number;
    totalBytes: number;
}

interface RepoOrphanPurgeResult {
    contents: number;
    photos: number;
    drafts: number;
    totalCount: number;
    freedBytes: number;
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
    mirrorRecords(records: RepoRecord[], source?: string): Promise<number>;
    migrateLegacy(records: RepoRecord[]): Promise<{ worlds: number; assets: number; photos: number; cityLayouts: number; drafts: number }>;
    ensureNativePrimary(source?: NativeSwitchSource): Promise<NativeSwitchResult>;
    executeDeletion(plan: RepoDeletionPlan): Promise<void>;
    removeDraftIndex(id: string): void;
    hasPendingDeletions(): Promise<boolean>;
    resumeDeletions(records: RepoRecord[], links: Record<string,string>): Promise<number>;
    collectOrphans(records: RepoRecord[], draftLinks?: Record<string, string>): Promise<{ contents: string[]; photos: string[]; drafts: string[] }>;
    estimateValueBytes(value: unknown): number;
    scanOrphans(records: RepoRecord[], draftLinks?: Record<string, string>): Promise<RepoOrphanReport>;
    purgeOrphans(records: RepoRecord[], draftLinks?: Record<string, string>): Promise<RepoOrphanPurgeResult>;
    crawlDatabases(): Promise<string[]>;
    bindSnapshotWorker(worker: Worker): void;
    unbindSnapshotWorker(worker: Worker | null | undefined): void;
    detectNative(): Promise<boolean>;
    nativePutBlob(hash: string, body: Blob): Promise<boolean>;
    nativeGetBlob(hash: string): Promise<Blob | null>;
    nativeHeadBlob(hash: string): Promise<boolean>;
    nativeDeleteBlob(hash: string): Promise<boolean>;
    nativeListBlobs(): Promise<string[]>;
    nativePutKV(store: string, key: string, value: string, prior?: string | null): Promise<boolean>;
    nativeGetKV(store: string, key: string): Promise<string | null>;
    nativeDeleteKV(store: string, key: string): Promise<boolean>;
    nativeListKV(store: string): Promise<string[]>;
    nativeListKVWithValues(store: string): Promise<NativeKVListItem[]>;
    nativeDeleteWorldFolder(worldId: string): Promise<boolean>;
    isNativeV2Layout(): Promise<boolean>;
    cityWorldIdForKey(worldKey: string): string;
    listCityLayouts(worldId: string): Promise<{ worldId: string; cityId: string; record: unknown }[]>;
    putCityLayouts(items: { worldId: string; cityId: string; record: unknown }[]): Promise<number>;
    assertWritable(): Promise<void>;
    captureDirectory(): Promise<void>;
    strictNativeKV(store:string,key:string):Promise<string|null>;
    readNativeFields(store: 'meta' | 'world-store', keys: readonly string[]): Promise<(string | null)[]>;
    pendingLayout(key:string):boolean;
    withStorageLease<T>(run: () => Promise<T>): Promise<T>;
    withNativeInitLock<T>(run: () => Promise<T>): Promise<T>;
    withPackImport(key: string, run: () => Promise<void>): Promise<void>;
    stagePackImport(key: string, personal: boolean, layouts: {worldId?: string; cityId: string; record: unknown}[]): Promise<string | undefined>;
    resumePackImports(requireId?: string, worldKey?: string): Promise<void>;
    openDb(): Promise<IDBDatabase>;
    stats(): Promise<{ entities: number; versions: number; contents: number; photos: number; cityLayouts: number }>;
}

interface AndroidWorldDataBridge {
    ping(): string;
    putBlob(hash: string, base64: string): boolean;
    getBlob(hash: string): string | null;
    headBlob?(hash: string): boolean;
    listBlobs?(): string | null;
    deleteBlob(hash: string): boolean;
    putKV(store: string, key: string, valueJson: string): boolean;
    getKV(store: string, key: string): string | null;
    deleteKV(store: string, key: string): boolean;
    listKV(store: string): string | null;
}

interface WorldRepositoryScope {
    indexedDB?: IDBFactory;
    localStorage?: Storage;
    fetch?: typeof fetch;
    crypto?: Crypto;
    btoa?: (data: string) => string;
    atob?: (data: string) => string;
    addEventListener?: Window['addEventListener'];
    AndroidWorldData?: unknown;
    WorldStore?: { isNative?():boolean; openDb(name: string, version: number, store: string): Promise<IDBDatabase> };
    WorldAssets?: { get(hash: string): Promise<Blob> };
    WorldRepository?: WorldRepositoryApi;
}

(function (G: WorldRepositoryScope) {
    'use strict';
    const DB_NAME = 'planet-world-repository-v1';
    const DB_VERSION = 1;
    const MIGRATION_KEY = 'migration-v1';
    const NATIVE_SOURCE_KEY = 'native-source-v1';
    const HASH_RE = /^[a-f0-9]{64}$/;

    function isBlob(value: unknown): value is Blob {
        return typeof Blob === 'function' && value instanceof Blob;
    }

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
        // 代码包摘要属于模组库，不在世界原图仓。
        for (const [key, value] of Object.entries(rec.state ?? {})) if (key !== 'codeMount') visit(value);
        return [...found].sort();
    }

    function collectPhotoIds(rec: RepoRecord): string[] {
        const found = new Set<string>();
        const visit = (value: unknown): void => {
            if (!value || typeof value !== 'object') return;
            if (Array.isArray(value)) { for (const item of value) visit(item); return; }
            const obj = value as Record<string, unknown>;
            const photo = obj['photo'];
            if (isRecord(photo) && typeof photo['id'] === 'string') found.add(photo['id']);
            for (const block of Array.isArray(obj['blocks']) ? obj['blocks'] : []) {
                if (isRecord(block) && typeof block['photo'] === 'string') found.add(block['photo']);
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
            if (isRecord(ref) && typeof ref['draft'] === 'string') ids.add(ref['draft']);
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
            if (isRecord(obj['towns'])) for (const key of Object.keys(obj['towns'])) ids.add(key);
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

    function createdTimeOf(value: unknown, fallback: number): number {
        const n = Number(value);
        return value !== null && value !== undefined && value !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
    }

    function readActiveCreationDraftIds(): string[] {
        const ids: string[] = [];
        try {
            const raw = G.localStorage?.getItem('planet-creation-list-v1');
            if (!raw) return ids;
            const parsed: unknown = JSON.parse(raw);
            if (!Array.isArray(parsed)) throw Error('无效草稿清单');
            for (const item of parsed) {
                if (typeof item === 'string' && item) ids.push(item);
                else if (isRecord(item) && typeof item['id'] === 'string' && item['id']) ids.push(item['id']);
                else throw Error('无效草稿条目');
            }
        } catch { throw Error('无法核实创作草稿清单，已停止清理'); }
        return ids;
    }

    // 草稿正文、首页目录和世界关联必须一起移除。调用方在世界写锁内删除正文后调用。
    function removeDraftIndex(id: string) {
        const storage = G.localStorage;
        if (!storage) return;
        const catalogKey = 'planet-creation-list-v1', linksKey = 'planet-creation-world-drafts-v1';
        const catalog: unknown = JSON.parse(storage.getItem(catalogKey) || '[]');
        const links: unknown = JSON.parse(storage.getItem(linksKey) || '{}');
        if (!Array.isArray(catalog) || !isRecord(links)) throw Error('本机草稿目录或关联无效');
        const rest = catalog.filter(item => isRecord(item) ? item['id'] !== id : item !== id);
        if (rest.length !== catalog.length) storage.setItem(catalogKey, JSON.stringify(rest));
        const linked = Object.keys(links).filter(key => links[key] === id);
        if (linked.length) {
            for (const key of linked) delete links[key];
            storage.setItem(linksKey, JSON.stringify(links));
        }
    }

    function collectSnapshotBlobHashes(raw: string): string[] {
        const out: string[] = [];
        try {
            const parsed: unknown = JSON.parse(raw);
            if (!isRecord(parsed)) return out;
            // V2 快照自存于所属世界的 snapshot.pack，不占用全局 shared 内容块。
            if (parsed['version'] === 2) return out;
            if (typeof parsed['bodyHash'] === 'string' && HASH_RE.test(parsed['bodyHash'])) out.push(parsed['bodyHash']);
            if (Array.isArray(parsed['packed'])) {
                for (const item of parsed['packed']) {
                    if (isRecord(item) && typeof item['hash'] === 'string' && HASH_RE.test(item['hash'])) out.push(item['hash']);
                }
            }
            if (isRecord(parsed['archives'])) {
                for (const list of Object.values(parsed['archives'])) {
                    if (!Array.isArray(list)) continue;
                    for (const hash of list) {
                        if (typeof hash === 'string' && HASH_RE.test(hash)) out.push(hash);
                    }
                }
            }
        } catch { /* 损坏清单按无引用跳过 */ }
        return out;
    }

    function cityWorldIdOfIdentity(identity: string): string | null {
        const sep = identity.indexOf('\0');
        const key = sep >= 0 ? identity.slice(0, sep) : identity;
        if (!key) return null;
        return 'planet-' + key.replace(/[^\w-]/g, '_');
    }

    function collectDraftHashFromJson(raw: string): string | null {
        try {
            const parsed: unknown = JSON.parse(raw);
            if (isRecord(parsed) && typeof parsed['hash'] === 'string' && HASH_RE.test(parsed['hash'])) return parsed['hash'];
        } catch { /* 忽略损坏草稿索引 */ }
        return null;
    }

    function parseCityLayoutWorldId(key: string): string | null {
        try {
            const parsed: unknown = JSON.parse(key);
            if (Array.isArray(parsed) && typeof parsed[0] === 'string') return parsed[0];
        } catch { /* 忽略非元组键 */ }
        return null;
    }

    async function putRecordRows(records: RepoRecord[], native: boolean): Promise<number> {
        const index = buildEntityIndex(records);
        const entities: [string, RepoEntityRow][] = [];
        const versions: [string, RepoVersionRow][] = [];
        const now = Date.now();
        for (const [wid, group] of index.byWorldId) {
            entities.push([wid, { worldId: wid, legacyIdentities: group.map(legacyIdentity), created: Math.min(...group.map(r => createdTimeOf(r.created, now))) }]);
            for (const rec of group) {
                const identity = legacyIdentity(rec);
                versions.push([identity, {
                    id: identity, worldId: wid, legacyIdentity: identity, record: clone(rec),
                    assets: collectAssetHashes(rec), photos: collectPhotoIds(rec), drafts: collectDraftIds(rec, {}), savedAt: now
                }]);
            }
        }
        if (native) {
            await assertWritable();
            for (const [wid, row] of entities) {
                if (!await nativePutKV('entities', wid, JSON.stringify(row))) {
                    throw new Error('原生实体账本写入失败：' + wid);
                }
            }
            for (const [identity, row] of versions) {
                if (!await nativePutKV('versions', identity, JSON.stringify(row))) {
                    throw new Error('原生版本账本写入失败：' + identity);
                }
            }
            if (G.indexedDB) {
                await ignoreFailure(putAll<RepoEntityRow>('entities', entities));
                await ignoreFailure(putAll<RepoVersionRow>('versions', versions));
            }
            return now;
        }
        await putAll<RepoEntityRow>('entities', entities);
        await putAll<RepoVersionRow>('versions', versions);
        return now;
    }

    async function probeDatabases(): Promise<{ supported: boolean; names: string[] }> {
        if (!G.indexedDB) return { supported: false, names: [] };
        const databases: unknown = Reflect.get(G.indexedDB, 'databases');
        if (typeof databases !== 'function') return { supported: false, names: [] };
        try {
            const infos = await (databases as (this: IDBFactory) => Promise<{ name?: string }[]>).call(G.indexedDB);
            return { supported: true, names: infos.map(info => String(info.name ?? '')).filter(Boolean) };
        } catch {
            return { supported: false, names: [] };
        }
    }

    async function legacyDbExists(name: string): Promise<boolean> {
        const probe = await probeDatabases();
        return !probe.supported || probe.names.includes(name);
    }

    async function openExistingLegacyDb(name: string, strict = false): Promise<IDBDatabase | null> {
        if (!G.indexedDB) return null;
        if (!(await legacyDbExists(name))) return null;
        return new Promise<IDBDatabase | null>((resolve, reject) => {
            let blocked = false;
            const request = G.indexedDB!.open(name);
            const failed = () => strict ? reject(new Error('无法读取旧存储：' + name)) : resolve(null);
            request.onerror = failed;
            request.onblocked = () => { blocked = true; failed(); };
            request.onsuccess = () => {
                const opened = request.result;
                if (blocked) { opened.close(); return; }
                resolve(opened);
            };
            request.onupgradeneeded = () => {
                // 仅 abort() 事务才能避免在全新环境提交一个 version=1 且无 objectStore 的空库。
                try { request.transaction?.abort(); } catch { /* 忽略中止异常 */ }
                request.result.close();
                resolve(null);
            };
        });
    }

    async function readLegacyEntries(name: string, storeName: string, keys: string[], strict = false): Promise<Map<string, unknown>> {
        const out = new Map<string, unknown>();
        if (!keys.length || !G.indexedDB) return out;
        const db = await openExistingLegacyDb(name, strict);
        if (!db) return out;
        try {
            if (!db.objectStoreNames.contains(storeName)) return out;
            const store = db.transaction(storeName, 'readonly').objectStore(storeName);
            const values = await Promise.all(keys.map(k => {
                const read = req(store.get(k));
                return strict ? read : read.catch(() => undefined);
            }));
            keys.forEach((key, i) => {
                if (values[i] !== undefined) out.set(key, values[i]);
            });
            return out;
        } catch (error) {
            if (strict) throw error;
            return out;
        } finally { db.close(); }
    }

    async function mirrorMissingAssets(records: RepoRecord[], native: boolean): Promise<number> {
        const needed = new Set<string>();
        for (const rec of records) {
            for (const h of collectAssetHashes(rec)) needed.add(h);
        }
        if (!needed.size) return 0;
        await assertWritable();
        if (native) {
            const existingNative = new Set(await nativeListBlobs());
            const missingNative = [...needed].filter(h => !existingNative.has(h));
            if (!missingNative.length) return 0;
            const fromLegacy = await readLegacyEntries('planet-world-assets-1.4.3', 'assets', missingNative);
            let synced = 0;
            for (const h of missingNative) {
                let blob: unknown = fromLegacy.get(h);
                if (!isBlob(blob) && G.WorldAssets?.get) {
                    try { blob = await G.WorldAssets.get(h); } catch { /* 缺失原图时保留其余记录镜像 */ }
                }
                if (isBlob(blob) && await nativePutBlob(h, blob)) synced++;
            }
            return synced;
        }
        const existing = new Set((await getAllKeys('contents')).map(String));
        const missing = [...needed].filter(h => !existing.has(h));
        if (!missing.length) return 0;
        const entries: [string, unknown][] = [];
        const fromLegacy = await readLegacyEntries('planet-world-assets-1.4.3', 'assets', missing);
        for (const h of missing) {
            const blob = fromLegacy.get(h);
            if (blob !== undefined) {
                entries.push([h, blob]);
                continue;
            }
            if (G.WorldAssets?.get) {
                try {
                    const fallback = await G.WorldAssets.get(h);
                    if (fallback !== undefined) entries.push([h, fallback]);
                } catch { /* 缺失原图时保留其余记录镜像 */ }
            }
        }
        if (entries.length) await putAll('contents', entries);
        return entries.length;
    }

    async function mirrorRecords(records: RepoRecord[], source = 'mirror'): Promise<number> {
        const native = await primaryBackend() !== 'none';
        const now = await putRecordRows(records, native);
        await mirrorMissingAssets(records, native);
        const metaRow = { source, at: now, worlds: records.length };
        if (native) {
            if (!await nativePutKV('meta', 'last-mirror', JSON.stringify(metaRow))) {
                console.warn('[WorldRepository] 原生镜像时间戳写入失败');
            }
            if (G.indexedDB) await ignoreFailure(putAll('meta', [['last-mirror', metaRow]]));
            return records.length;
        }
        await putAll('meta', [['last-mirror', metaRow]]);
        return records.length;
    }

    async function readLegacyDb(name: string, storeName: string, strict = false): Promise<Map<IDBValidKey, unknown>> {
        const out = new Map<IDBValidKey, unknown>();
        if (!G.indexedDB) return out;
        const db = await openExistingLegacyDb(name, strict);
        if (!db) return out;
        try {
            if (!db.objectStoreNames.contains(storeName)) return out;
            // 在同一个 readonly 事务快照内同时读取键与值，防止并发增删导致错位。
            const tx = db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
            keys.forEach((key, i) => out.set(key, values[i]));
            return out;
        } finally { db.close(); }
    }

    async function migrateLegacy(records: RepoRecord[]): Promise<{ worlds: number; assets: number; photos: number; cityLayouts: number; drafts: number }> {
        const done = await getOne('meta', MIGRATION_KEY);
        if (done) return { worlds: records.length, assets: 0, photos: 0, cityLayouts: 0, drafts: 0 };
        // 这里只建 IndexedDB 的统一仓库。原生账本由 ensureNativePrimary 在独占锁内增量写入和核验。
        await putRecordRows(records, false);
        const existingContents = new Set((await getAllKeys('contents')).map(String));
        const assetDb = await readLegacyDb('planet-world-assets-1.4.3', 'assets');
        if (assetDb.size) {
            const entries: [string, unknown][] = [];
            for (const [hash, blob] of assetDb) {
                const key = String(hash);
                if (!existingContents.has(key)) {
                    entries.push([key, blob]);
                    existingContents.add(key);
                }
            }
            await putAll('contents', entries);
        }
        const photoDb = await readLegacyDb('planet-evidence-1', 'photos');
        if (photoDb.size) {
            const existingPhotos = new Set((await getAllKeys('photos')).map(String));
            const entries: [string, unknown][] = [];
            for (const [id, value] of photoDb) {
                const key = String(id);
                if (!existingPhotos.has(key)) entries.push([key, value]);
            }
            await putAll('photos', entries);
        }
        const cityDb = await readLegacyDb('world-atlas-city-layouts-v3', 'layouts');
        let cityCount = 0;
        if (cityDb.size) {
            const existingCities = new Set((await getAllKeys('cityLayouts')).map(String));
            const entries: [string, unknown][] = [];
            for (const value of cityDb.values()) {
                if (isRecord(value) && typeof value['worldId'] === 'string' && typeof value['cityId'] === 'string') {
                    const key = JSON.stringify([value['worldId'], value['cityId']]);
                    cityCount++;
                    if (!existingCities.has(key)) entries.push([key, value]);
                }
            }
            await putAll('cityLayouts', entries);
        }
        const draftDb = await readLegacyDb('planet-creation-1', 'drafts');
        if (draftDb.size) {
            const entries: [string, unknown][] = [];
            for (const [id, blob] of draftDb) {
                const key = 'draft:' + String(id);
                if (!existingContents.has(key)) {
                    entries.push([key, blob]);
                    existingContents.add(key);
                }
            }
            await putAll('contents', entries);
        }
        // 仅在全部旧库拷贝完成后落盘迁移完成标记，中途任意一步失败均可安全重跑补齐。
        await putAll('meta', [[MIGRATION_KEY, { source: 'legacy-worlds+assets', at: Date.now(), worlds: records.length, assets: assetDb.size, photos: photoDb.size, cityLayouts: cityCount, drafts: draftDb.size }]]);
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
        const doomed = keys.filter(k => typeof k === 'string' && (k === identity || k.startsWith(identity + '|') || (identity === 'earth-personal' && k.startsWith('1703r9:'))));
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

    // Cleanup may only infer absence from an intact inventory. Browsing remains best effort.
    async function referenceRows(store: 'snapshots' | 'drafts') {
        const rows = await nativeListKVWithValues(store, true);
        for (const { key, value } of rows) {
            const row: unknown = JSON.parse(value);
            const hash = (v: unknown) => typeof v === 'string' && HASH_RE.test(v);
            const chunkRef = (v: unknown) => isRecord(v) &&
                typeof v['offset'] === 'number' && v['offset'] >= 0 &&
                typeof v['length'] === 'number' && v['length'] > 0 &&
                hash(v['hash']);
            const validSnapshot = (r: Record<string, unknown>) => {
                if (r['version'] === 2) {
                    return hash(r['bundleHash']) && chunkRef(r['body']) &&
                        Array.isArray(r['packed']) &&
                        r['packed'].every((item: unknown) => chunkRef(item) && typeof (item as Record<string, unknown>)['type'] === 'string') &&
                        isRecord(r['archives']) &&
                        Object.values(r['archives']).every(items => Array.isArray(items) && items.every(chunkRef));
                }
                return hash(r['bodyHash']) &&
                    (r['packed'] === undefined || (Array.isArray(r['packed']) &&
                        r['packed'].every((item: unknown) => isRecord(item) && hash(item['hash'])))) &&
                    (r['archives'] === undefined || (isRecord(r['archives']) &&
                        Object.values(r['archives']).every(items => Array.isArray(items) && items.every(hash))));
            };
            if (!isRecord(row) ||
                (store === 'snapshots' && !validSnapshot(row)) ||
                (store === 'drafts' && !hash(row['hash'])))
                throw Error('无法核实资源引用，已停止清理：' + store + '/' + key);
        }
        return rows;
    }

    // 版本行还含完整世界记录。每行只解析一次，校验后仅保留清理所需的编号。
    async function collectVersionReferences(assets: Set<string>, photos?: Set<string>, drafts?: Set<string>) {
        const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(id => typeof id === 'string' && id.length > 0);
        for (const { key, value } of await nativeListKVWithValues('versions', true)) {
            const row: unknown = JSON.parse(value);
            if (!isRecord(row) || !ids(row['assets']) || !row['assets'].every(hash => HASH_RE.test(hash)) ||
                (row['photos'] !== undefined && !ids(row['photos'])) ||
                (row['drafts'] !== undefined && !ids(row['drafts']))) {
                throw Error('无法核实资源引用，已停止清理：versions/' + key);
            }
            for (const hash of row['assets']) assets.add(hash);
            if (photos) for (const id of row['photos'] ?? []) photos.add(id);
            if (drafts) for (const id of row['drafts'] ?? []) drafts.add(id);
        }
    }

    async function collectNativeProtectedBlobs(excludeSnapKeys?: Set<string>, excludeDraftIds?: Set<string>): Promise<Set<string>> {
        const keep = new Set<string>();
        const earthRef = await strictNativeKV('world-store', 'earth-reference-hash');
        if (earthRef !== null && !HASH_RE.test(earthRef)) throw Error('地球档案引用无效，已停止清理');
        if (earthRef) keep.add(earthRef);
        const worldsRaw = await strictNativeKV('world-store', 'worlds');
        if (worldsRaw !== null) {
            let parsedWorlds: unknown;
            try { parsedWorlds = JSON.parse(worldsRaw); }
            catch { throw Error('世界清单损坏，已停止清理'); }
            if (!Array.isArray(parsedWorlds)) throw Error('世界清单格式无效，已停止清理');
            for (const rec of parsedWorlds) {
                if (isRecord(rec)) {
                    for (const h of collectAssetHashes(rec as RepoRecord)) keep.add(h);
                }
            }
        }
        const earthRaw = await strictNativeKV('world-store', 'earth-world');
        if (earthRaw !== null) {
            let parsedEarth: unknown;
            try { parsedEarth = JSON.parse(earthRaw); }
            catch { throw Error('个人地球记录损坏，已停止清理'); }
            if (!isRecord(parsedEarth)) throw Error('个人地球记录格式无效，已停止清理');
            for (const h of collectAssetHashes(parsedEarth as RepoRecord)) keep.add(h);
        }
        const earthPrevRaw = await strictNativeKV('world-store', 'earth-previous');
        if (earthPrevRaw !== null) {
            let parsedPrev: unknown;
            try { parsedPrev = JSON.parse(earthPrevRaw); }
            catch { throw Error('历史地球备份记录损坏，已停止清理'); }
            if (!isRecord(parsedPrev)) throw Error('历史地球备份格式无效，已停止清理');
            for (const h of collectAssetHashes(parsedPrev as RepoRecord)) keep.add(h);
        }
        const snapItems = await referenceRows('snapshots');
        for (const item of snapItems) {
            if (excludeSnapKeys && excludeSnapKeys.has(item.key)) continue;
            for (const hash of collectSnapshotBlobHashes(item.value)) keep.add(hash);
        }
        const draftItems = await referenceRows('drafts');
        for (const item of draftItems) {
            if (excludeDraftIds && excludeDraftIds.has(item.key)) continue;
            const hash = collectDraftHashFromJson(item.value);
            if (hash) keep.add(hash);
        }
        await collectVersionReferences(keep);
        return keep;
    }

    async function executeDeletion(plan: RepoDeletionPlan): Promise<void> {
        await assertWritable();
        const nativeActive = await primaryBackend() !== 'none';
        const deletionRow: RepoDeletionRow = { plan, at: Date.now(), phase: 'started' };
        let allOk = true;
        const mark = (ok: boolean): void => { if (!ok) allOk = false; };
        if (nativeActive) {
            mark(await nativePutKV('deletions', plan.worldId, JSON.stringify(deletionRow)).catch(() => false));
        }
        const track = (promise: Promise<void>): Promise<void> => promise.catch(() => { allOk = false; });
        const legacyIdentities = Array.isArray(plan.legacyIdentities) ? plan.legacyIdentities : [];
        const assetHashes = Array.isArray(plan.assetHashes) ? plan.assetHashes : [];
        const photoIds = Array.isArray(plan.photoIds) ? plan.photoIds : [];
        const draftIds = Array.isArray(plan.draftIds) ? plan.draftIds : [];
        const cityKeys = Array.isArray(plan.cityKeys) ? plan.cityKeys : [];
        if (G.indexedDB) {
            await track(putAll('deletions', [[plan.worldId, deletionRow]]));
            await track(deleteKeys('versions', legacyIdentities));
            await track(deleteKeys('entities', [plan.worldId]));
        }
        if (nativeActive) {
            for (const identity of legacyIdentities) mark(await nativeDeleteKV('versions', identity).catch(() => false));
            mark(await nativeDeleteKV('entities', plan.worldId).catch(() => false));
        }
        const candidateBlobs = new Set<string>();
        for (const hash of assetHashes) {
            if (G.indexedDB) await track(deleteKeys('contents', [hash]));
            await track(deleteFromLegacyDb('planet-world-assets-1.4.3', 'assets', hash));
            if (nativeActive && HASH_RE.test(hash)) candidateBlobs.add(hash);
        }
        for (const id of photoIds) {
            if (G.indexedDB) await track(deleteKeys('photos', [id]));
            await track(deleteFromLegacyDb('planet-evidence-1', 'photos', id));
            if (nativeActive) mark(await nativeDeleteKV('photos', id).catch(() => false));
        }
        const nativeDrafts = new Set(nativeActive && draftIds.length ? await strictNativeKeys('drafts') : []);
        const doomedDraftIds = new Set(draftIds.filter(id => nativeDrafts.has(id)));
        for (const d of draftIds) {
            if (G.indexedDB) await track(deleteKeys('contents', ['draft:' + d]));
            await track(deleteFromLegacyDb('planet-creation-1', 'drafts', d).then(() => removeDraftIndex(d)));
            if (doomedDraftIds.has(d)) {
                const rawDraft = await strictNativeKV('drafts', d);
                const draftHash = rawDraft ? collectDraftHashFromJson(rawDraft) : null;
                if (draftHash) candidateBlobs.add(draftHash);
            }
        }
        // 按仓库 worldId 与 src/ui/city.ts 实际使用的 planet-<key> 格式双口径回收全部城市布局；
        // 若同 key 仍有其他版本的记录存活，保留共享的 planet-<key> 布局以免误删。
        const targetCityWorldIds = new Set<string>([plan.worldId]);
        const liveCityWorldIds = new Set<string>();
        const doomedIdentitySet = new Set<string>(legacyIdentities);
        if (nativeActive) {
            const liveVersionKeys = await strictNativeKeys('versions');
            for (const vk of liveVersionKeys) {
                if (doomedIdentitySet.has(vk)) continue;
                const cwid = cityWorldIdOfIdentity(vk);
                if (cwid) liveCityWorldIds.add(cwid);
            }
        }
        if (G.indexedDB) {
            const liveRepoVersions = (await getAllKeys('versions')).map(String);
            for (const vk of liveRepoVersions) {
                if (doomedIdentitySet.has(vk)) continue;
                const cwid = cityWorldIdOfIdentity(vk);
                if (cwid) liveCityWorldIds.add(cwid);
            }
        }
        for (const identity of legacyIdentities) {
            const cwid = cityWorldIdOfIdentity(identity);
            if (cwid && !liveCityWorldIds.has(cwid)) targetCityWorldIds.add(cwid);
        }
        const cityCompositeKeys = new Set<string>(cityKeys.map(key => JSON.stringify([key.worldId, key.cityId])));
        if (G.indexedDB) {
            const repoCityKeys = (await getAllKeys('cityLayouts').catch(() => [])).map(String);
            for (const key of repoCityKeys) {
                const wid = parseCityLayoutWorldId(key);
                if (wid && targetCityWorldIds.has(wid)) cityCompositeKeys.add(key);
            }
            const legacyCityDb = await openExistingLegacyDb('world-atlas-city-layouts-v3');
            if (legacyCityDb) {
                try {
                    if (legacyCityDb.objectStoreNames.contains('layouts')) {
                        const keys = (await req(legacyCityDb.transaction('layouts', 'readonly').objectStore('layouts').getAllKeys())).map(String);
                        for (const key of keys) {
                            const wid = parseCityLayoutWorldId(key);
                            if (wid && targetCityWorldIds.has(wid)) cityCompositeKeys.add(key);
                        }
                    }
                } catch { /* 忽略旧城图扫描异常 */ } finally { legacyCityDb.close(); }
            }
        }
        if (nativeActive) {
            const nativeCityKeys = await strictNativeKeys('city-layouts');
            for (const key of nativeCityKeys) {
                const wid = parseCityLayoutWorldId(key);
                if (wid && targetCityWorldIds.has(wid)) cityCompositeKeys.add(key);
            }
        }
        for (const composite of cityCompositeKeys) {
            if (G.indexedDB) await track(deleteKeys('cityLayouts', [composite]));
            await track(deleteFromLegacyDb('world-atlas-city-layouts-v3', 'layouts', composite));
            if (nativeActive) mark(await nativeDeleteKV('city-layouts', composite).catch(() => false));
        }
        const nativeSnapKeys = nativeActive ? await strictNativeKeys('snapshots') : [];
        const doomedSnapKeys = new Set<string>();
        if (plan.worldId === 'earth-personal') {
            for (const key of ['snapshot', 'signature']) await track(deleteFromLegacyDb('planet-personal-earth', 'world', key));
        }
        const snapshotIdentities = plan.worldId === 'earth-personal' ? [...legacyIdentities, plan.worldId] : legacyIdentities;
        for (const identity of snapshotIdentities) {
            if (G.indexedDB) await track(deleteKeys('snapshots', [identity]));
            await track(deleteSnapshotsByIdentity(identity));
            await track(deleteFromLegacyDb('planet-personal-earth', 'world', identity));
            await track(deleteFromLegacyDb('planet-forge-files', 'h', identity));
            if (nativeActive) {
                for (const sk of nativeSnapKeys) {
                    if (sk === identity || sk.startsWith(identity + '|') || (identity === 'earth-personal' && sk.startsWith('1703r9:'))) {
                        doomedSnapKeys.add(sk);
                    }
                }
            }
        }
        if (nativeActive) {
            // 先按引用复核并删除 blob，确认全部读取与删除均成功后再删除 drafts/snapshots 索引，保证续跑不会漏删孤儿块。
            let blobsOk = true;
            for (const sk of doomedSnapKeys) {
                let rawSnap: string | null = null;
                try {
                    rawSnap = await strictNativeKV('snapshots', sk);
                } catch {
                    blobsOk = false;
                    allOk = false;
                    continue;
                }
                if (rawSnap) for (const hash of collectSnapshotBlobHashes(rawSnap)) candidateBlobs.add(hash);
            }
            if (candidateBlobs.size) {
                const protectedBlobs = await collectNativeProtectedBlobs(doomedSnapKeys, doomedDraftIds);
                for (const hash of candidateBlobs) {
                    if (!protectedBlobs.has(hash)) {
                        const ok = await nativeDeleteBlob(hash).catch(() => false);
                        if (!ok) {
                            blobsOk = false;
                            allOk = false;
                        }
                    }
                }
            }
            if (blobsOk) {
                for (const d of doomedDraftIds) mark(await nativeDeleteKV('drafts', d).catch(() => false));
                for (const sk of doomedSnapKeys) mark(await nativeDeleteKV('snapshots', sk).catch(() => false));
                // V2 单世界文件夹模式：删除非地球世界时直接把整个 worlds/<世界名>__<worldId>/ 文件夹删掉
                // （服务端删除前会自动保护并提升任何仍被其他世界复用的共享底图/照片）。
                if (nativeLayoutV2 && plan.worldId && plan.worldId !== 'earth-personal') {
                    mark(await nativeDeleteWorldFolder(plan.worldId).catch(() => false));
                }
            }
        }
        if (!allOk) return;
        if (G.indexedDB) await ignoreFailure(deleteKeys('deletions', [plan.worldId]));
        if (nativeActive) await nativeDeleteKV('deletions', plan.worldId).catch(() => false);
    }

    // 仅用键判断能否跳过启动时的整库快照。存在任务或无法确认时在世界锁内重新盘点。
    async function hasPendingDeletions(): Promise<boolean> {
        try {
            const [browser, native] = await Promise.all([
                G.indexedDB ? getAllKeys('deletions') : [],
                primaryBackend().then(backend => backend !== 'none' ? strictNativeKeys('deletions') : [])
            ]);
            return browser.length > 0 || native.length > 0;
        } catch {
            return true;
        }
    }

    async function resumeDeletions(records: RepoRecord[], links: Record<string,string>): Promise<number> {
        const native = await primaryBackend() !== 'none';
        const pending = new Map<string,RepoDeletionPlan>();
        if (G.indexedDB) for (const row of await getAll<RepoDeletionRow>('deletions')) {
            if (row?.plan?.worldId) pending.set(row.plan.worldId,row.plan);
        }
        if (native) for (const item of await nativeListKVWithValues('deletions')) {
            try {
                const row = JSON.parse(item.value) as RepoDeletionRow;
                if (row?.plan?.worldId === item.key) pending.set(item.key,row.plan);
            } catch { /* 保留无法读取的计划 */ }
        }
        if (!pending.size) return 0;
        const worlds = new Set(records.map(worldIdFor));
        const assets = new Set(records.flatMap(collectAssetHashes));
        const photos = new Set(records.flatMap(collectPhotoIds));
        const drafts = new Set(records.flatMap(rec=>collectDraftIds(rec,links)));
        let count = 0;
        for (const [id,plan] of pending) {
            if (worlds.has(id)) {
                if (G.indexedDB) await deleteKeys('deletions',[id]);
                if (native) await nativeDeleteKV('deletions',id);
                continue;
            }
            await executeDeletion({...plan,
                assetHashes: plan.assetHashes?.filter(h=>!assets.has(h)),
                photoIds: plan.photoIds?.filter(k=>!photos.has(k)),
                draftIds: plan.draftIds?.filter(k=>!drafts.has(k))
            });
            count++;
        }
        return count;
    }

    async function collectOrphans(records: RepoRecord[], draftLinks: Record<string, string> = {}): Promise<{ contents: string[]; photos: string[]; drafts: string[] }> {
        const usedAssets = new Set<string>();
        const usedPhotos = new Set<string>();
        const usedDrafts = new Set<string>(readActiveCreationDraftIds());
        function protect(rec: RepoRecord): void {
            for (const h of collectAssetHashes(rec)) usedAssets.add(h);
            for (const id of collectPhotoIds(rec)) usedPhotos.add(id);
            for (const id of collectDraftIds(rec, draftLinks)) usedDrafts.add(id);
        }
        for (const rec of records) protect(rec);
        // 原生与浏览器共享同一清理清单，必须先合并两边的地球备份引用。
        if (G.indexedDB) {
            const legacy = await readLegacyEntries('planet-worlds-1.4.3', 'state', ['earth-previous'], true);
            const previous = legacy.get('earth-previous');
            if (previous !== undefined) {
                if (!isRecord(previous)) throw Error('浏览器历史地球备份格式无效，已停止清理');
                protect(previous);
            }
        }
        const contentSet = new Set<string>();
        const photoSet = new Set<string>();
        const draftSet = new Set<string>();
        if (await primaryBackend() !== 'none') {
            // 原生 contents/ 混合存放原图、快照分块、地球档案和草稿内容块；清理前必须将三类索引全部纳入引用保护集合。
            const [earthRef, earthPrevRaw] = await readNativeFields('world-store', ['earth-reference-hash', 'earth-previous']);
            if (earthRef !== null && !HASH_RE.test(earthRef)) throw Error('地球档案引用无效，已停止清理');
            if (earthRef) usedAssets.add(earthRef);
            if (earthPrevRaw !== null) {
                let parsedPrev: unknown;
                try { parsedPrev = JSON.parse(earthPrevRaw); }
                catch { throw Error('历史地球备份记录损坏，已停止清理'); }
                if (!isRecord(parsedPrev)) throw Error('历史地球备份格式无效，已停止清理');
                protect(parsedPrev);
            }
            const snapItems = await referenceRows('snapshots');
            for (const item of snapItems) {
                for (const hash of collectSnapshotBlobHashes(item.value)) usedAssets.add(hash);
            }
            // 先合并版本账本的引用，再判定草稿及其内容块是否仍在使用。
            await collectVersionReferences(usedAssets, usedPhotos, usedDrafts);
            const draftItems = await referenceRows('drafts');
            for (const item of draftItems) {
                if (usedDrafts.has(item.key)) {
                    const hash = collectDraftHashFromJson(item.value);
                    if (hash) usedAssets.add(hash);
                } else {
                    draftSet.add(item.key);
                }
            }
            const blobs = await nativeListBlobs();
            const photoKeys = await nativeListKV('photos');
            for (const k of blobs) if (HASH_RE.test(k) && !usedAssets.has(k)) contentSet.add(k);
            for (const id of photoKeys) if (!usedPhotos.has(id)) photoSet.add(id);
        }
        if (G.indexedDB) {
            const keys = (await getAllKeys('contents').catch(() => [])).map(String);
            for (const k of keys) {
                if (HASH_RE.test(k) && !usedAssets.has(k)) contentSet.add(k);
                else if (k.startsWith('draft:') && !usedDrafts.has(k.slice('draft:'.length))) draftSet.add(k.slice('draft:'.length));
            }
            const photoKeys = (await getAllKeys('photos').catch(() => [])).map(String);
            for (const id of photoKeys) if (!usedPhotos.has(id)) photoSet.add(id);
        }
        return {
            contents: [...contentSet].sort(),
            photos: [...photoSet].sort(),
            drafts: [...draftSet].sort()
        };
    }

    function estimateValueBytes(value: unknown, seen = new Set<object>()): number {
        if (value == null) return 0;
        if (typeof value === 'string') return value.length * 2;
        if (typeof value === 'number' || typeof value === 'boolean') return 8;
        if (typeof value !== 'object') return 0;
        if (seen.has(value)) return 0;
        seen.add(value);
        if (typeof Blob !== 'undefined' && value instanceof Blob) return value.size;
        if (value instanceof ArrayBuffer) return value.byteLength;
        if (ArrayBuffer.isView(value)) return value.byteLength;
        if (Array.isArray(value)) {
            let total = 0;
            for (const item of value) total += estimateValueBytes(item, seen);
            return total;
        }
        const rec = value as Record<string, unknown>;
        if (typeof rec['size'] === 'number' && Number.isFinite(rec['size']) && rec['size'] >= 0 && typeof rec['arrayBuffer'] === 'function') {
            return rec['size'];
        }
        let total = 0;
        for (const [k, v] of Object.entries(rec)) {
            total += k.length * 2 + estimateValueBytes(v, seen);
        }
        return total;
    }

    async function scanOrphans(records: RepoRecord[], draftLinks: Record<string, string> = {}): Promise<RepoOrphanReport> {
        const orphans = await collectOrphans(records, draftLinks);
        const backendMode = await primaryBackend();
        let totalBytes = 0;
        for (const hash of orphans.contents) {
            let bytes = G.indexedDB ? estimateValueBytes(await getOne('contents', hash).catch(() => undefined)) : 0;
            if (!bytes && backendMode === 'http') {
                const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'HEAD', cache: 'no-store' });
                const len = Number(resp?.headers.get('Content-Length'));
                if (resp?.ok && Number.isFinite(len) && len > 0) bytes = len;
            }
            totalBytes += bytes;
        }
        for (const draftId of orphans.drafts) {
            if (G.indexedDB) totalBytes += estimateValueBytes(await getOne('contents', 'draft:' + draftId).catch(() => undefined));
        }
        for (const photoId of orphans.photos) {
            if (G.indexedDB) totalBytes += estimateValueBytes(await getOne('photos', photoId).catch(() => undefined));
        }
        const totalCount = orphans.contents.length + orphans.photos.length + orphans.drafts.length;
        return {
            contents: orphans.contents,
            photos: orphans.photos,
            drafts: orphans.drafts,
            totalCount,
            totalBytes
        };
    }

    async function purgeOrphans(records: RepoRecord[], draftLinks: Record<string, string> = {}): Promise<RepoOrphanPurgeResult> {
        await assertWritable();
        // 删除前必须按全部现存世界重新复核引用，确保共享块绝不误删。
        const verified = await scanOrphans(records, draftLinks);
        if (!verified.totalCount) {
            return { contents: 0, photos: 0, drafts: 0, totalCount: 0, freedBytes: 0 };
        }
        await assertWritable();
        const nativeActive = await primaryBackend() !== 'none';
        // 先删草稿与照片索引，最后删内容块，防止中途异常遗留悬空索引指向已删 blob。
        const draftBlobCandidates = new Set<string>();
        const doomedDraftIds = new Set<string>(verified.drafts);
        for (const draftId of verified.drafts) {
            if (G.indexedDB) await ignoreFailure(deleteKeys('contents', ['draft:' + draftId]));
            await ignoreFailure(deleteFromLegacyDb('planet-creation-1', 'drafts', draftId));
            if (nativeActive) {
                const rawDraft = await nativeGetKV('drafts', draftId).catch(() => null);
                const draftHash = rawDraft ? collectDraftHashFromJson(rawDraft) : null;
                if (draftHash) draftBlobCandidates.add(draftHash);
                await nativeDeleteKV('drafts', draftId).catch(() => false);
            }
        }
        for (const photoId of verified.photos) {
            if (G.indexedDB) await ignoreFailure(deleteKeys('photos', [photoId]));
            await ignoreFailure(deleteFromLegacyDb('planet-evidence-1', 'photos', photoId));
            if (nativeActive) await nativeDeleteKV('photos', photoId).catch(() => false);
        }
        for (const hash of verified.contents) {
            if (G.indexedDB) await ignoreFailure(deleteKeys('contents', [hash]));
            await ignoreFailure(deleteFromLegacyDb('planet-world-assets-1.4.3', 'assets', hash));
            if (nativeActive) await nativeDeleteBlob(hash).catch(() => false);
        }
        if (nativeActive && draftBlobCandidates.size) {
            const protectedBlobs = await collectNativeProtectedBlobs(undefined, doomedDraftIds);
            for (const hash of draftBlobCandidates) {
                if (!protectedBlobs.has(hash)) await nativeDeleteBlob(hash).catch(() => false);
            }
        }
        return {
            contents: verified.contents.length,
            photos: verified.photos.length,
            drafts: verified.drafts.length,
            totalCount: verified.totalCount,
            freedBytes: verified.totalBytes
        };
    }

    async function crawlDatabases(): Promise<string[]> {
        if (!G.indexedDB) return [];
        const databases: unknown = Reflect.get(G.indexedDB, 'databases');
        if (typeof databases !== 'function') return [];
        try {
            const infos = await (databases as (this: IDBFactory) => Promise<{ name?: string }[]>).call(G.indexedDB);
            return infos.map(info => String(info.name ?? '')).filter(Boolean);
        } catch { return []; }
    }

    // 原生存储客户端（安卓桥 window.AndroidWorldData 优先，其次桌面 Go 服务端 /__planet_data__/）：
    // 探活结果缓存，失败一律回退浏览器库不抛错。
    type NativeBackend = 'android' | 'http' | 'none';
    const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let nativeBackendPromise: Promise<NativeBackend> | null = null;
    let nativeLayoutV2 = false;
    let nativeSwitchInFlight: Promise<NativeSwitchResult> | null = null;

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
            let probe: Promise<NativeBackend> | null = null;
            probe = (async (): Promise<NativeBackend> => {
                const bridge = getAndroidBridge();
                if (bridge) {
                    try {
                        if (bridge.ping() === 'ok') return 'android';
                    } catch {
                        // 安卓桥探活异常时静默继续尝试回退
                    }
                }
                if (typeof G.fetch !== 'function') return 'none';
                // 冷启动或高负载下主线程解析脚本可能短时阻塞：使用 3500ms 窗口并在瞬时中断时重试一次，
                // 明确收到 HTTP 响应（如纯静态托管返回 404）则立刻结束；若因超时/网络错误退回 'none'，清空缓存以便后续重试恢复。
                for (let attempt = 0; attempt < 2; attempt++) {
                    const ctl = new AbortController();
                    const timer = setTimeout(() => ctl.abort(), 3500);
                    try {
                        const resp = await G.fetch('/__planet_data__/ping', { signal: ctl.signal, cache: 'no-store' });
                        const ok = resp.ok && (await resp.text()) === 'ok';
                        nativeLayoutV2 = ok && resp.headers?.get('X-Planet-Storage-Layout') === 'v2';
                        if (!ok && nativeBackendPromise === probe && resp.status >= 500) nativeBackendPromise = null;
                        return ok ? 'http' : 'none';
                    } catch {
                        if (attempt === 1) {
                            if (nativeBackendPromise === probe) nativeBackendPromise = null;
                            return 'none';
                        }
                    } finally { clearTimeout(timer); }
                }
                if (nativeBackendPromise === probe) nativeBackendPromise = null;
                return 'none';
            })();
            nativeBackendPromise = probe;
        }
        return nativeBackendPromise;
    }

    function detectNative(): Promise<boolean> {
        return detectBackend().then(mode => mode !== 'none');
    }

    async function isNativeV2Layout(): Promise<boolean> {
        return (await detectBackend()) === 'http' && nativeLayoutV2;
    }

    async function nativeDeleteWorldFolder(worldId: string): Promise<boolean> {
        if ((await detectBackend()) !== 'http' || !nativeLayoutV2) return true;
        if (!worldId) return false;
        const headers: Record<string, string> = {};
        if (directory) headers['X-Planet-Directory'] = encodeURIComponent(directory);
        const resp = await nativeFetch('/__planet_data__/worlds/' + encodeURIComponent(worldId), { method: 'DELETE', headers });
        if (resp?.status === 409) throw Error('存档目录已切换，请重新打开游戏');
        return !!resp && resp.ok;
    }

    async function sha256Hex(input: string | Blob | ArrayBuffer): Promise<string> {
        const subtle = G.crypto?.subtle ?? globalThis.crypto?.subtle;
        if (!subtle) throw new Error('当前环境不支持 SHA-256 校验');
        let bytes: BufferSource;
        if (typeof input === 'string') {
            bytes = new TextEncoder().encode(input);
        } else if (isBlob(input)) {
            bytes = await input.arrayBuffer();
        } else {
            bytes = input;
        }
        const digest = await subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }

    async function nativeFetch(path: string, init?: RequestInit, timeoutMs = 30000): Promise<Response | null> {
        if (typeof G.fetch !== 'function' || (await detectBackend()) !== 'http') return null;
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
        try {
            const nextInit: RequestInit = ctl && !init?.signal ? { ...init, signal: ctl.signal } : (init || {});
            return await G.fetch(path, nextInit);
        } catch {
            return null;
        } finally {
            if (timer !== null) clearTimeout(timer);
        }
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
        const headers: Record<string, string> = {};
        if (directory) headers['X-Planet-Directory'] = encodeURIComponent(directory);
        // 大文件按慢盘 512 KiB/s 动态放宽超时（最低 30 秒，最高 10 分钟），防止大型导入底稿/快照块被误中止。
        const timeoutMs = Math.min(600000, Math.max(30000, Math.ceil((body?.size || 0) / (512 * 1024)) * 1000 + 30000));
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'PUT', body, headers }, timeoutMs);
        if (resp?.status === 409) throw Error('存档目录已切换，请重新打开游戏');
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
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { cache: 'no-store' });
        if (!resp || !resp.ok) return null;
        // 内容寻址存储只保存原始字节，不携带具体 MIME；剥离 HTTP 传输层的 application/octet-stream，与 Android 分支一致。
        return new Blob([await resp.arrayBuffer()]);
    }

    async function nativeHeadBlob(hash: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try {
                if (typeof bridge.headBlob === 'function') return bridge.headBlob(hash) === true;
                return typeof bridge.getBlob(hash) === 'string';
            } catch { return false; }
        }
        if (mode !== 'http') return false;
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'HEAD', cache: 'no-store' });
        return !!resp && resp.ok;
    }

    async function nativeDeleteBlob(hash: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.deleteBlob(hash) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const headers: Record<string, string> = {};
        if (directory) headers['X-Planet-Directory'] = encodeURIComponent(directory);
        const resp = await nativeFetch('/__planet_data__/blob/' + hash, { method: 'DELETE', headers });
        if (resp?.status === 409) throw Error('存档目录已切换，请重新打开游戏');
        return !!resp && resp.ok;
    }

    async function nativeListBlobs(): Promise<string[]> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge || typeof bridge.listBlobs !== 'function') return [];
            try {
                const raw = bridge.listBlobs();
                if (typeof raw !== 'string') return [];
                const data: unknown = JSON.parse(raw);
                return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string' && HASH_RE.test(v)) : [];
            } catch { return []; }
        }
        const resp = await nativeFetch('/__planet_data__/blob', { cache: 'no-store' });
        if (!resp || !resp.ok) return [];
        try {
            const data: unknown = await resp.json();
            return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string' && HASH_RE.test(v)) : [];
        } catch { return []; }
    }

    async function nativePutKV(store: string, key: string, value: string, prior?: string | null): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.putKV(store, key, value) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const headers: Record<string,string> = {};
        if (prior !== undefined) headers['X-Planet-Prior'] = prior === null ? '-' : await sha256Hex(prior);
        if (directory) headers['X-Planet-Directory'] = encodeURIComponent(directory);
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key), { method: 'PUT', body: value, headers });
        if (resp?.status === 409) throw Error('存档目录已切换，请重新打开游戏');
        if (prior !== undefined && !resp?.ok && resp?.status !== 412) throw Error('本机存档写入失败');
        return !!resp && resp.ok;
    }

    async function nativeGetKV(store: string, key: string): Promise<string | null> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return null;
            try {
                const value = bridge.getKV(store, key);
                if (typeof value !== 'string' || value === '!kv-read-error') return null;
                return value;
            } catch {
                return null;
            }
        }
        if (mode !== 'http') return null;
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key), { cache: 'no-store' });
        if (resp?.status === 204 || resp?.status === 404) return null;
        if (!resp?.ok) throw Error('无法读取本机存档，请检查存档位置后重试');
        return resp.text();
    }

    async function nativeDeleteKV(store: string, key: string): Promise<boolean> {
        const mode = await detectBackend();
        if (mode === 'android') {
            const bridge = getAndroidBridge();
            if (!bridge) return false;
            try { return bridge.deleteKV(store, key) === true; } catch { return false; }
        }
        if (mode !== 'http') return false;
        const headers: Record<string, string> = {};
        if (directory) headers['X-Planet-Directory'] = encodeURIComponent(directory);
        const resp = await nativeFetch('/__planet_data__/kv/' + store + '/' + encodeURIComponent(key), { method: 'DELETE', headers });
        if (resp?.status === 409) throw Error('存档目录已切换，请重新打开游戏');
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
                // Partial lists are for browsing only. strictNativeKeys requires a complete array.
                const result: unknown = JSON.parse(raw);
                const data = result && typeof result === 'object' && 'incomplete' in result &&
                    result.incomplete === true && 'keys' in result ? result.keys : result;
                return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [];
            } catch { return []; }
        }
        if (mode !== 'http') return [];
        const resp = await nativeFetch('/__planet_data__/kv/' + store, { cache: 'no-store' });
        if (!resp || !resp.ok) return [];
        try {
            const data: unknown = await resp.json();
            return Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [];
        } catch { return []; }
    }

    async function nativeListKVWithValues(store: string, strict = false): Promise<NativeKVListItem[]> {
        const mode = await detectBackend();
        const failure = () => Error('无法读取原生资源索引：' + store);
        if (mode === 'android') {
            const keys = strict ? await strictNativeKeys(store) : await nativeListKV(store);
            const items: NativeKVListItem[] = [];
            for (const key of keys) {
                const value = await nativeGetKV(store, key);
                if (strict && (value === null || value === '!kv-read-error')) throw failure();
                if (typeof value === 'string' && value !== '!kv-read-error') {
                    items.push({ key, value, sha256: await sha256Hex(value) });
                }
            }
            return items;
        }
        try {
            if (mode !== 'http') throw failure();
            const resp = await nativeFetch('/__planet_data__/kv/' + store + '?values=1', { cache: 'no-store' });
            if (!resp?.ok || (strict && resp.headers?.get('X-Planet-Incomplete') === '1')) throw failure();
            const data: unknown = await resp.json();
            if (!Array.isArray(data)) throw failure();
            const items = data.filter((item): item is NativeKVListItem => (
                isRecord(item) &&
                typeof item['key'] === 'string' &&
                typeof item['value'] === 'string' &&
                typeof item['sha256'] === 'string'
            ));
            if (strict && items.length !== data.length) throw failure();
            return items;
        } catch (error) {
            if (strict) throw error;
            return [];
        }
    }

    function emptyCounts(): NativeSwitchCounts {
        return { worlds: 0, entities: 0, versions: 0, blobs: 0, cityLayouts: 0, photos: 0, drafts: 0 };
    }

    // 首次切换真源：单飞锁 + 增量合并（绝不以空浏览器库覆盖原生已有数据）+ 逐项校验（数量 + SHA-256 摘要）。
    // 校验通过前绝不删除浏览器库，也不落盘完成标记；只有确认尚无完成标记，首次迁移失败时才能回退浏览器库。
    function ensureNativePrimary(source: NativeSwitchSource = {}): Promise<NativeSwitchResult> {
        if (nativeSwitchInFlight) return nativeSwitchInFlight;
        const job = (async (): Promise<NativeSwitchResult> => {
            const counts = emptyCounts();
            if (!await detectNative()) {
                return { active: false, migrated: false, verified: false, counts };
            }
            // 已切换时没有迁移工作。WorldStore 会在同一把锁内读取并核验原生清单。
            const [marker] = await readNativeFields('meta', [NATIVE_SOURCE_KEY]);
            if (marker !== null) {
                return { active: true, migrated: false, verified: true, counts };
            }
            const [rawWorlds, existingNativeEarth, existingNativeEarthPrev, existingNativeSeed, existingNativeEarthRef] =
                await readNativeFields('world-store', ['worlds', 'earth-world', 'earth-previous', 'earth-seed', 'earth-reference-hash']);
            const browserState = typeof source === 'function' ? await source() : source;
            // 日志中的提交凭据仍属于浏览器库，必须在盘点城图、写原生标记之前恢复。
            if (G.indexedDB && await legacyDbExists(DB_NAME)) await resumeSources('none', [false]);
            try {
                const rows: unknown = rawWorlds === null ? [] : JSON.parse(rawWorlds);
                if (!Array.isArray(rows) || !rows.every(isRecord)) throw Error('原生世界列表损坏，已取消迁移');
                const existingNativeWorlds = rows as RepoRecord[];
                const [existingBlobs, existingEntities, existingVersions, existingCities, existingPhotos, existingDrafts] =
                    (await Promise.all([
                        nativeListBlobs(),
                        strictNativeKeys('entities'),
                        strictNativeKeys('versions'),
                        strictNativeKeys('city-layouts'),
                        strictNativeKeys('photos'),
                        strictNativeKeys('drafts')
                    ])).map(keys => new Set(keys));

                const browserWorlds = Array.isArray(browserState.worlds) ? browserState.worlds : [];
                const browserEarth = browserState.earth ?? null;
                const browserEarthPrev = browserState.earthPrevious ?? null;
                const browserSeed = typeof browserState.earthSeed === 'number' ? browserState.earthSeed : null;
                const browserEarthRef = isBlob(browserState.earthReference) ? browserState.earthReference : null;

                const [assetDb, cityDb, photoDb, draftDb] = await Promise.all([
                    readLegacyDb('planet-world-assets-1.4.3', 'assets', true),
                    readLegacyDb('world-atlas-city-layouts-v3', 'layouts', true),
                    readLegacyDb('planet-evidence-1', 'photos', true),
                    readLegacyDb('planet-creation-1', 'drafts', true)
                ]);

                // 增量合并世界列表：保留原生全部已有项，按 legacyIdentity 补入浏览器库中原生缺失项。
                const nativeWorldIds = new Set(existingNativeWorlds.map(legacyIdentity));
                const missingBrowserWorlds = browserWorlds.filter(w => !nativeWorldIds.has(legacyIdentity(w)));
                const mergedWorlds = missingBrowserWorlds.length ? [...existingNativeWorlds, ...missingBrowserWorlds] : existingNativeWorlds;

                const expectedKV = new Map<string, Map<string, string>>(); // store -> key -> sha256(value)
                const recordKV = async (store: string, key: string, value: string): Promise<boolean> => {
                    const digest = await sha256Hex(value);
                    await assertWritable();
                    const ok = await nativePutKV(store, key, value, store === 'world-store' && key === 'worlds' ? rawWorlds : undefined);
                    if (!ok) return false;
                    let bucket = expectedKV.get(store);
                    if (!bucket) { bucket = new Map<string, string>(); expectedKV.set(store, bucket); }
                    bucket.set(key, digest);
                    return true;
                };

                const expectedBlobs = new Set<string>();
                const putVerifiedBlob = async (hash: string, blob: Blob): Promise<boolean> => {
                    if (!HASH_RE.test(hash)) return true;
                    const actual = await sha256Hex(blob);
                    if (actual !== hash) return false;
                    if (!existingBlobs.has(hash)) {
                        await assertWritable();
                        const ok = await nativePutBlob(hash, blob);
                        if (!ok) return false;
                        existingBlobs.add(hash);
                    }
                    expectedBlobs.add(hash);
                    counts.blobs++;
                    return true;
                };

                if (missingBrowserWorlds.length > 0) {
                    const ok = await recordKV('world-store', 'worlds', JSON.stringify(mergedWorlds));
                    if (!ok) return { active: false, migrated: false, verified: false, counts, error: '写入原生世界列表失败' };
                    counts.worlds = mergedWorlds.length;
                } else {
                    counts.worlds = existingNativeWorlds.length;
                }

                if (browserEarth && !existingNativeEarth) {
                    const ok = await recordKV('world-store', 'earth-world', JSON.stringify(browserEarth));
                    if (!ok) return { active: false, migrated: false, verified: false, counts, error: '写入原生个人地球失败' };
                }
                if (browserEarthPrev && !existingNativeEarthPrev) {
                    const ok = await recordKV('world-store', 'earth-previous', JSON.stringify(browserEarthPrev));
                    if (!ok) return { active: false, migrated: false, verified: false, counts, error: '写入原生历史地球记录失败' };
                }
                if (browserSeed !== null && !existingNativeSeed) {
                    const ok = await recordKV('world-store', 'earth-seed', JSON.stringify(browserSeed));
                    if (!ok) return { active: false, migrated: false, verified: false, counts, error: '写入原生地球种子失败' };
                }
                if (browserEarthRef && !existingNativeEarthRef) {
                    const refHash = await sha256Hex(browserEarthRef);
                    if (!await putVerifiedBlob(refHash, browserEarthRef)) {
                        return { active: false, migrated: false, verified: false, counts, error: '写入原生地球档案块失败' };
                    }
                    if (!await recordKV('world-store', 'earth-reference-hash', refHash)) {
                        return { active: false, migrated: false, verified: false, counts, error: '写入原生地球档案索引失败' };
                    }
                }

                // 同步实体与版本账本（含个人地球与所有用户世界）
                const allRecords: RepoRecord[] = [];
                let parsedNativeEarth: RepoRecord | null = null;
                if (existingNativeEarth) {
                    try {
                        const rawObj: unknown = JSON.parse(existingNativeEarth);
                        if (isRecord(rawObj)) parsedNativeEarth = rawObj as RepoRecord;
                    } catch { /* 忽略损坏地球 JSON */ }
                }
                if (parsedNativeEarth) allRecords.push(parsedNativeEarth);
                else if (browserEarth) allRecords.push(browserEarth);
                if (existingNativeEarthPrev) {
                    try {
                        const rawPrev: unknown = JSON.parse(existingNativeEarthPrev);
                        if (isRecord(rawPrev)) allRecords.push(rawPrev as RepoRecord);
                    } catch { /* 忽略损坏历史地球 JSON */ }
                } else if (browserEarthPrev) {
                    allRecords.push(browserEarthPrev);
                }
                allRecords.push(...mergedWorlds);
                if (allRecords.length) {
                    const index = buildEntityIndex(allRecords);
                    const now = Date.now();
                    for (const [wid, group] of index.byWorldId) {
                        if (!existingEntities.has(wid) || missingBrowserWorlds.length > 0) {
                            const row: RepoEntityRow = {
                                worldId: wid,
                                legacyIdentities: group.map(legacyIdentity),
                                created: Math.min(...group.map(r => createdTimeOf(r.created, now)))
                            };
                            if (!await recordKV('entities', wid, JSON.stringify(row))) {
                                return { active: false, migrated: false, verified: false, counts, error: '写入原生实体账本失败' };
                            }
                            counts.entities++;
                        }
                        for (const rec of group) {
                            const identity = legacyIdentity(rec);
                            if (!existingVersions.has(identity)) {
                                const vrow: RepoVersionRow = {
                                    id: identity, worldId: wid, legacyIdentity: identity, record: clone(rec),
                                    assets: collectAssetHashes(rec), photos: collectPhotoIds(rec), drafts: collectDraftIds(rec, {}), savedAt: now
                                };
                                if (!await recordKV('versions', identity, JSON.stringify(vrow))) {
                                    return { active: false, migrated: false, verified: false, counts, error: '写入原生版本账本失败' };
                                }
                                counts.versions++;
                            }
                        }
                    }
                }

                // 搬运原图内容块：仅当旧库 Blob 损坏/摘要不符时警告跳过；原生写入失败则中止切换以便下次重试。
                for (const [hashKey, value] of assetDb) {
                    const hash = String(hashKey);
                    if (HASH_RE.test(hash) && isBlob(value)) {
                        const actual = await sha256Hex(value);
                        if (actual !== hash) {
                            console.warn('[WorldRepository] 旧原图块摘要不匹配，已跳过：', hash);
                            continue;
                        }
                        if (!existingBlobs.has(hash)) {
                            await assertWritable();
                            const ok = await nativePutBlob(hash, value);
                            if (!ok) {
                                return { active: false, migrated: false, verified: false, counts, error: '写入原生原图块失败：' + hash };
                            }
                            existingBlobs.add(hash);
                        }
                        expectedBlobs.add(hash);
                        counts.blobs++;
                    }
                }

                // 搬运城市布局
                for (const value of cityDb.values()) {
                    if (isRecord(value) && typeof value['worldId'] === 'string' && typeof value['cityId'] === 'string') {
                        const key = JSON.stringify([value['worldId'], value['cityId']]);
                        if (!existingCities.has(key)) {
                            if (!await recordKV('city-layouts', key, JSON.stringify(value))) {
                                return { active: false, migrated: false, verified: false, counts, error: '写入原生城市布局失败' };
                            }
                            counts.cityLayouts++;
                        }
                    }
                }

                // 搬运照片记录（evidence.js 默认存 DataURL 字符串，同时兼容纯 JSON 对象记录）
                for (const [idKey, value] of photoDb) {
                    const key = String(idKey);
                    if (!existingPhotos.has(key) && (typeof value === 'string' || isRecord(value))) {
                        let serialized: string;
                        try { serialized = JSON.stringify(value); }
                        catch { continue; } // 非 JSON 照片保留在旧库。写入或摘要失败必须中止迁移。
                        if (serialized && !await recordKV('photos', key, serialized)) {
                            return { active: false, migrated: false, verified: false, counts, error: '写入原生照片记录失败' };
                        }
                        counts.photos++;
                    }
                }

                // 搬运草稿内容块（内容寻址存 blob + kv/drafts 存索引）
                for (const [idKey, value] of draftDb) {
                    const key = String(idKey);
                    if (!existingDrafts.has(key) && isBlob(value)) {
                        const hash = await sha256Hex(value);
                        if (!await putVerifiedBlob(hash, value)) {
                            return { active: false, migrated: false, verified: false, counts, error: '写入原生草稿块失败' };
                        }
                        if (!await recordKV('drafts', key, JSON.stringify({ id: key, hash }))) {
                            return { active: false, migrated: false, verified: false, counts, error: '写入原生草稿索引失败' };
                        }
                        counts.drafts++;
                    }
                }

                // 逐项校验（数量 + SHA-256 摘要）：全部通过前绝不写完成标记，也不删浏览器库。
                if (expectedBlobs.size > 0) {
                    const backendMode = await detectBackend();
                    if (backendMode === 'android') {
                        for (const hash of expectedBlobs) {
                            if (!await nativeHeadBlob(hash)) {
                                return { active: false, migrated: false, verified: false, counts, error: '原生块校验缺失：' + hash };
                            }
                        }
                    } else {
                        const actualBlobs = new Set(await nativeListBlobs());
                        for (const hash of expectedBlobs) {
                            if (!actualBlobs.has(hash)) {
                                return { active: false, migrated: false, verified: false, counts, error: '原生块校验缺失：' + hash };
                            }
                        }
                    }
                }
                for (const [store, expectedMap] of expectedKV) {
                    const listed = await nativeListKVWithValues(store, true);
                    const actualMap = new Map<string, string>();
                    for (const item of listed) actualMap.set(item.key, item.sha256);
                    if (actualMap.size < expectedMap.size) {
                        return { active: false, migrated: false, verified: false, counts, error: `原生仓 ${store} 数量校验不通过` };
                    }
                    for (const [key, wantSha] of expectedMap) {
                        if (actualMap.get(key) !== wantSha) {
                            return { active: false, migrated: false, verified: false, counts, error: `原生仓 ${store} 摘要校验不通过：${key}` };
                        }
                    }
                }

                const marker = { version: 1, migratedAt: Date.now(), verified: true, counts };
                await assertWritable();
                if (!await nativePutKV('meta', NATIVE_SOURCE_KEY, JSON.stringify(marker))) {
                    return { active: false, migrated: false, verified: false, counts, error: '写入原生真源完成标记失败' };
                }
                return { active: true, migrated: true, verified: true, counts };
            } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : String(err);
                return { active: false, migrated: false, verified: false, counts, error: msg };
            }
        })();
        nativeSwitchInFlight = job;
        job.then(res => {
            if (!res.active) {
                if (nativeSwitchInFlight === job) nativeSwitchInFlight = null;
            }
        }, () => {
            if (nativeSwitchInFlight === job) nativeSwitchInFlight = null;
        });
        return job;
    }

    async function stats(): Promise<{ entities: number; versions: number; contents: number; photos: number; cityLayouts: number }> {
        if (await detectNative()) {
            const [entities, versions, contents, photos, cityLayouts] = await Promise.all([
                nativeListKV('entities'),
                nativeListKV('versions'),
                nativeListBlobs(),
                nativeListKV('photos'),
                nativeListKV('city-layouts')
            ]);
            return {
                entities: entities.length,
                versions: versions.length,
                contents: contents.length,
                photos: photos.length,
                cityLayouts: cityLayouts.length
            };
        }
        return {
            entities: (await getAll('entities')).length,
            versions: (await getAll('versions')).length,
            contents: (await getAll('contents')).length,
            photos: (await getAll('photos')).length,
            cityLayouts: (await getAll('cityLayouts')).length
        };
    }

    function cityWorldIdForKey(worldKey: string): string {
        return 'planet-' + String(worldKey || '').replace(/[^\w-]/g, '_');
    }

    function openLegacyCityDb(): Promise<IDBDatabase> {
        return new Promise<IDBDatabase>((resolve, reject) => {
            if (!G.indexedDB) { reject(new Error('当前环境不支持 IndexedDB')); return; }
            const reqOpen = G.indexedDB.open('world-atlas-city-layouts-v3', 1);
            let blocked = false;
            reqOpen.onupgradeneeded = () => {
                const db = reqOpen.result;
                if (!db.objectStoreNames.contains('layouts')) db.createObjectStore('layouts');
            };
            reqOpen.onerror = () => reject(reqOpen.error || new Error('无法打开城市布局库'));
            reqOpen.onblocked = () => { blocked = true; reject(new Error('城市布局库被其他页面占用')); };
            reqOpen.onsuccess = () => {
                const db = reqOpen.result;
                if (blocked) { db.close(); reject(new Error('城市布局库被其他页面占用')); return; }
                resolve(db);
            };
        });
    }

    async function listCityLayouts(worldId: string): Promise<{ worldId: string; cityId: string; record: unknown }[]> {
        if (!worldId) return [];
        const byCityId = new Map<string, { worldId: string; cityId: string; record: unknown; priority: number; revision: number; updatedAt: number }>();
        const parseTime = (v: unknown): number => {
            if (typeof v === 'number' && Number.isFinite(v)) return v;
            if (typeof v === 'string' && v) {
                const t = Date.parse(v);
                if (Number.isFinite(t)) return t;
            }
            return 0;
        };
        const ingest = (raw: unknown, priority: number): void => {
            if (!isRecord(raw)) return;
            if (raw['worldId'] !== worldId || typeof raw['cityId'] !== 'string' || !raw['cityId']) return;
            const cityId = raw['cityId'];
            const revision = typeof raw['revision'] === 'number' && Number.isFinite(raw['revision']) ? raw['revision'] : 0;
            const updatedAt = parseTime(raw['updatedAt'] ?? raw['savedAt'] ?? raw['at']);
            const existing = byCityId.get(cityId);
            const newer =
                !existing ||
                revision > existing.revision ||
                (revision === existing.revision && updatedAt > existing.updatedAt) ||
                (revision === existing.revision && updatedAt === existing.updatedAt && priority > existing.priority);
            if (newer) {
                byCityId.set(cityId, { worldId, cityId, record: raw, priority, revision, updatedAt });
            }
        };
        const nativeActive = await detectNative();
        if (nativeActive) {
            const listed = await nativeListKVWithValues('city-layouts').catch(() => [] as NativeKVListItem[]);
            for (const item of listed) {
                try { ingest(JSON.parse(item.value), 3); } catch { /* 忽略损坏记录 */ }
            }
        }
        if (G.indexedDB) {
            const repoRows = await getAll<unknown>('cityLayouts').catch(() => [] as unknown[]);
            for (const row of repoRows) ingest(row, 1);
            const liveMap = await readLegacyDb('world-atlas-city-layouts-v3', 'layouts').catch(() => new Map<IDBValidKey, unknown>());
            for (const value of liveMap.values()) ingest(value, 2);
        }
        return [...byCityId.values()]
            .sort((a, b) => a.cityId.localeCompare(b.cityId))
            .map(({ worldId: wid, cityId, record }) => ({ worldId: wid, cityId, record }));
    }

    async function putCityLayouts(items: { worldId: string; cityId: string; record: unknown }[]): Promise<number> {
        if (!Array.isArray(items) || !items.length) return 0;
        const normalized: [string, Record<string, unknown>][] = [];
        for (const item of items) {
            if (!item || typeof item.worldId !== 'string' || !item.worldId || typeof item.cityId !== 'string' || !item.cityId || !isRecord(item.record)) {
                continue;
            }
            const rec = clone(item.record) as Record<string, unknown>;
            rec['worldId'] = item.worldId;
            rec['cityId'] = item.cityId;
            normalized.push([JSON.stringify([item.worldId, item.cityId]), rec]);
        }
        if (!normalized.length) return 0;
        await assertWritable();
        const nativeActive = await detectNative();
        if (nativeActive) {
            for (const [k, v] of normalized) {
                if (!await nativePutKV('city-layouts', k, JSON.stringify(v))) {
                    throw new Error('写入原生城市布局失败：' + k);
                }
            }
        }
        if (G.indexedDB) {
            const db = await openLegacyCityDb();
            try {
                await new Promise<void>((resolve, reject) => {
                    const tx = db.transaction('layouts', 'readwrite');
                    const store = tx.objectStore('layouts');
                    for (const [k, v] of normalized) store.put(v, k);
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => reject(tx.error || new Error('写入城市布局库失败'));
                    tx.onabort = () => reject(tx.error || new Error('写入城市布局库中断'));
                });
            } finally {
                db.close();
            }
            await ignoreFailure(putAll<Record<string, unknown>>('cityLayouts', normalized));
        }
        return normalized.length;
    }

    // 记录已绑定的模拟线程及 Android 通信端口，终止时经 unbindSnapshotWorker 回收避免内存与端口泄漏。
    const boundSnapshotWorkers = new Map<Worker, MessagePort | null>();
    function syncSnapshotWorkerState(worker: Worker): void {
        try {
            if (directory !== undefined) worker.postMessage({ type: 'snapshotDirectory', directory, layoutV2: nativeLayoutV2 });
            if (directoryGeneration !== readGeneration()) worker.postMessage({ type: 'snapshotReadOnly', readOnly: true });
        } catch {
            unbindSnapshotWorker(worker);
        }
    }
    function unbindSnapshotWorker(worker: Worker | null | undefined): void {
        if (!worker) return;
        const port = boundSnapshotWorkers.get(worker);
        boundSnapshotWorkers.delete(worker);
        if (port) {
            port.onmessage = null;
            try { port.close(); } catch { /* 忽略已关闭端口 */ }
        }
    }
    function bindSnapshotWorker(worker: Worker): void {
        unbindSnapshotWorker(worker);
        let androidPort: MessagePort | null = null;
        if (getAndroidBridge()) {
            const { port1, port2 } = new MessageChannel();
            androidPort = port1;
            port1.onmessage = async (event: MessageEvent<unknown>) => {
                const reply = event.ports[0], msg = event.data;
                if (!reply) return;
                let result: Blob | string | boolean | null = null;
                try {
                    if (!msg || typeof msg !== 'object' || !('key' in msg) || typeof msg.key !== 'string' ||
                        !('op' in msg)) return;
                    const { key, op } = msg;
                    const body = 'body' in msg ? msg.body : null;
                    if (op === 'putBlob' || op === 'put' || op === 'delete') await assertWritable();
                    if (op === 'putBlob' && HASH_RE.test(key) && body instanceof Blob && body.size <= 2 ** 30)
                        result = await nativePutBlob(key, body);
                    if (op === 'getBlob' && HASH_RE.test(key)) result = await nativeGetBlob(key);
                    if (op === 'put' && typeof body === 'string' && new Blob([body]).size <= 64 * 2 ** 20)
                        result = await nativePutKV('snapshots', key, body);
                    if (op === 'get') result = await nativeGetKV('snapshots', key);
                    if (op === 'delete') result = await nativeDeleteKV('snapshots', key);
                } catch { result = null; }
                finally { reply.postMessage(result); reply.close(); }
            };
            worker.postMessage({ type: 'snapshotPort', port: port2 }, [port2]);
        }
        boundSnapshotWorkers.set(worker, androidPort);
        syncSnapshotWorkerState(worker);
    }

    // 目录切换广播只用于及时提醒；写入前还要核对代次和服务端真实目录。
    const generationKey = 'planet-storage-generation';
    function readGeneration() {
        try { return G.localStorage?.getItem(generationKey); }
        catch { return undefined; }
    }
    const directoryGeneration = readGeneration();
    let directory: string | undefined;
    let verifyLease: (() => Promise<void>) | undefined;
    if (typeof G.addEventListener === 'function') {
        G.addEventListener('storage', (event: StorageEvent) => {
            if (event.key !== generationKey || directoryGeneration === readGeneration()) return;
            for (const worker of [...boundSnapshotWorkers.keys()]) syncSnapshotWorkerState(worker);
        });
    }
    async function currentDirectory() {
        const response = await nativeFetch('/__planet_data__/location', {cache:'no-store',headers:{'X-Planet-Directory-Only':'1'}});
        if (response?.status === 404) return '';
        if (!response?.ok) throw Error('无法复核存档目录，请重新打开游戏');
        const data: unknown = await response.json();
        if (!isRecord(data) || typeof data['currentDir'] !== 'string') throw Error('存档目录标识无效');
        return data['currentDir'];
    }
    async function captureDirectory() {
        if (directory === undefined && await detectBackend() === 'http') {
            directory = await currentDirectory();
            for (const worker of [...boundSnapshotWorkers.keys()]) syncSnapshotWorkerState(worker);
        }
    }
    async function assertWritable() {
        if (directory !== undefined && directory !== await currentDirectory()) throw Error('存档位置已改变，已停止写入，请重新打开游戏');
        if (directoryGeneration !== readGeneration()) throw Error('其他窗口已切换存档目录，请重新打开游戏');
        await verifyLease?.();
    }
    async function strictNativeKV(store:string, key:string) {
        const text = await nativeGetKV(store, key);
        if (text === '!kv-read-error' || (text === null && (await strictNativeKeys(store)).includes(key))) throw Error('原生记录读取失败：' + key);
        return text;
    }

    // 一次盘点本次所需的可选字段。只有完整目录才能证明键不存在，已列出的值读取失败不能视为空档。
    async function readNativeFields(store: 'meta' | 'world-store', keys: readonly string[]): Promise<(string | null)[]> {
        const present = new Set(await strictNativeKeys(store));
        return Promise.all(keys.map(async key => {
            if (!present.has(key)) return null;
            const text = await nativeGetKV(store, key);
            if (text === null || text === '!kv-read-error') throw Error('原生记录读取失败：' + key);
            return text;
        }));
    }

    function storageUUID(): string {
        if (crypto.randomUUID) return crypto.randomUUID();
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
    }

    // 没有 Web Locks 的宿主共用同一个 IDB 写事务抢占租约，旧任务不能释放新代次。
    async function withNativeInitLock<T>(run: () => Promise<T>): Promise<T> {
        if (typeof navigator !== 'undefined' && navigator.locks)
            return navigator.locks.request('planet-storage', run);
        return withStorageLease(run);
    }

    // 同页只允许一个持有者（防同页重入死锁），旧任务即使挂起过期也不能借用下一次的校验函数。
    let leaseBusy = false;
    async function withStorageLease<T>(run: () => Promise<T>): Promise<T> {
        if (leaseBusy) throw Error('当前页面或其他窗口正在保存，请稍后重试');
        leaseBusy = true;
        try {
            if (!G.indexedDB && await detectBackend() === 'android') return await run();
            return await runLeased(run);
        } finally { leaseBusy = false; }
    }

    async function runLeased<T>(run: () => Promise<T>): Promise<T> {
        const db = await openDb(), owner = storageUUID(), key = 'lock/planet-storage';
        const renew = (mode: 'enter' | 'refresh' | 'exit') => new Promise<boolean>((resolve, reject) => {
            const tx = db.transaction('meta', 'readwrite');
            const store = tx.objectStore('meta');
            const request = store.get(key);
            let held = false;
            request.onsuccess = () => {
                const previous = request.result as {owner: string; expires: number} | undefined;
                if (mode === 'enter' ? previous && previous.expires > Date.now() : previous?.owner !== owner) return;
                if (mode === 'refresh' && (!previous || previous.expires <= Date.now())) return;
                if (mode === 'exit') store.delete(key);
                else store.put({owner, expires: Date.now() + 120000}, key);
                held = true;
            };
            tx.oncomplete = () => resolve(held);
            tx.onerror = () => reject(tx.error || new Error('目录租约事务失败'));
            tx.onabort = () => reject(tx.error || new Error('目录租约事务中断'));
        });
        if (!await renew('enter')) throw Error('其他窗口正在保存或切换目录，请稍后重试');
        let lost = false;
        verifyLease = async () => {
            if (lost || !await renew('refresh')) { lost = true; throw Error('目录租约已失效，已停止写入'); }
        };
        const timer = setInterval(() => {
            void renew('refresh').then(held => { if (!held) lost = true; }, () => { lost = true; });
        }, 30000);
        try {
            const result = await run();
            if (lost || !await renew('refresh')) throw Error('目录租约已失效，请重新打开存档');
            return result;
        } finally {
            verifyLease = undefined;
            clearInterval(timer);
            try { await renew('exit'); } catch { /* 连接关闭时等待租约自然过期，不覆盖操作结果。 */ }
        }
    }

    // 单向导入日志。只有主存档中的 importId 能证明本次世界已提交。
    type Layout = { worldId: string; cityId: string; record: Record<string, unknown> };
    type LayoutHashes = { native?: string; live?: string | undefined; repo?: string };
    type LayoutDelta = { target: Layout; original: LayoutHashes | string[] };
    type ImportJournal = { id: string; backend: NativeBackend; directory?: string; prior?: string; key: string; personal: boolean; hashes: string[] };
    const importPrefix = 'pack-import/';
    const blockedWorlds = new Set<string>();
    function pendingLayout(key: string) { return blockedWorlds.has(key); }
    async function primaryBackend(): Promise<NativeBackend> {
        return G.WorldStore?.isNative?.() === false ? 'none' : detectBackend();
    }

    async function strictNativeKeys(store: string): Promise<string[]> {
        let value: unknown;
        if (await detectBackend() === 'android') {
            const raw = getAndroidBridge()?.listKV(store);
            if (raw) value = JSON.parse(raw);
        } else {
            const res = await nativeFetch('/__planet_data__/kv/' + store, { cache: 'no-store' });
            if (res?.ok && res.headers?.get('X-Planet-Incomplete') !== '1') value = await res.json();
        }
        if (!Array.isArray(value) || !value.every(k => typeof k === 'string')) throw Error('无法核实原生存储目录');
        return value;
    }

    async function readJournal(key: string, native: boolean): Promise<string> {
        const raw = native ? await nativeGetKV('meta', key) : await getOne<unknown>('meta', key);
        if (typeof raw !== 'string') throw Error('无法读取导入恢复记录，请保留原文件');
        return raw;
    }
    async function writeJournal(key: string, text: string, native: boolean) {
        if (native) {
            if (!await nativePutKV('meta', key, text)) throw Error('无法保存导入恢复记录');
        } else await putAll('meta', [[key, text]]);
        if (await readJournal(key, native) !== text) throw Error('导入恢复记录写入校验失败');
    }
    async function removeJournal(keys: string[], native: boolean) {
        if (!native) return deleteKeys('meta', keys);
        for (const key of keys) if (!await nativeDeleteKV('meta', key)) throw Error('无法清理导入恢复记录');
    }

    // 同一批只打开一次旧城图库，原生键表也只读一次。每个副本单独比对和提交。
    async function layoutBatch(native: boolean, mirror = true) {
        const keys = native ? new Set(await strictNativeKeys('city-layouts')) : undefined;
        const live = mirror && G.indexedDB ? await openLegacyCityDb() : null;
        const repo = mirror && G.indexedDB ? await openDb() : null;
        const stores: [IDBDatabase,string][] = live && repo ? [[live,'layouts'], [repo,'cityLayouts']] : [];
        if (!stores.length && !native) throw Error('当前后端无法保存城市布局');
        const nativeValue = async (key:string) => {
            const value = await nativeGetKV('city-layouts', key);
            if (value === null && keys?.has(key)) throw Error('无法读取原城图副本');
            return value === null ? undefined : JSON.stringify(JSON.parse(value));
        };
        const digest = (raw: string | undefined) => raw === undefined ? '-' : sha256Hex(raw);
        async function read(key:string) {
            const raw: (string|undefined)[] = await Promise.all(stores.map(async ([db,name]) =>
                JSON.stringify(await req(db.transaction(name).objectStore(name).get(key)))));
            if (native) raw.push(await nativeValue(key));
            return {raw, hashes: await Promise.all(raw.map(digest))};
        }
        async function apply({target,original}: LayoutDelta) {
            const key = JSON.stringify([target.worldId,target.cityId]);
            const expected = await sha256Hex(JSON.stringify(target.record));
            const {raw,hashes} = await read(key);
            if (hashes.every(h => h === expected)) return;
            const conflict = () => Error('正在恢复布局，城图已被其他窗口修改，已保留现场');
            // 旧日志按 live、repo、native 排列。换浏览器可补齐空库，但不能覆盖编辑器里后写入的布局。
            const prior: LayoutHashes = Array.isArray(original)
                ? native ? {native: original[original.length-1], live: original.length === 3 ? original[0] : undefined} : {live: original[0], repo: original[1]}
                : original;
            const changed = (hash:string, before?:string) => hash !== expected && hash !== before;
            if (native && stores.length && hashes[0] !== '-' && changed(hashes[0], prior.live ?? prior.native)) throw conflict();
            if (native ? changed(hashes[stores.length], prior.native)
                : changed(hashes[0], prior.live) || changed(hashes[1], prior.repo)) throw conflict();
            await assertWritable();
            for (const [n,[db,name]] of stores.entries()) {
                if (hashes[n] === expected) continue;
                await new Promise<void>((resolve,reject) => {
                    const tx = db.transaction(name,'readwrite'), store = tx.objectStore(name), get = store.get(key);
                    get.onsuccess = () => {
                        if (JSON.stringify(get.result) !== raw[n]) { tx.abort(); return; }
                        store.put(target.record,key);
                    };
                    tx.onabort = () => reject(tx.error ?? conflict());
                    tx.oncomplete = () => resolve();
                });
            }
            if (native && hashes[stores.length] !== expected) {
                if (await nativeValue(key) !== raw[stores.length]) throw conflict();
                if (!await nativePutKV('city-layouts',key,JSON.stringify(target.record))) throw Error('原生城图副本写入失败');
                keys?.add(key);
            }
            if (!(await read(key)).hashes.every(h => h === expected)) throw Error('正在恢复布局，部分副本尚未成功写入');
        }
        return {read,apply,close:() => live?.close()};
    }

    async function readProof(key: string, personal: boolean, backend: NativeBackend) {
        const storeKey = personal ? 'earth-world' : 'worlds';
        let data: unknown;
        if (backend !== 'none') {
            const text = await strictNativeKV('world-store',storeKey);
            if (text !== null) data = JSON.parse(text);
        } else {
            const db = await openExistingLegacyDb('planet-worlds-1.4.3');
            if (!db) throw Error('无法复核存档凭据');
            try { data = await req(db.transaction('state').objectStore('state').get(storeKey)); }
            finally { db.close(); }
        }
        const rows = data === undefined ? [] : personal ? [data] : data;
        if (!Array.isArray(rows) || !rows.every(isRecord)) throw Error('存档凭据不可读，已保留恢复记录');
        const matches = rows.filter(row => row['key'] === key);
        return {digest: await sha256Hex(JSON.stringify(matches)), ids:matches.map(row => row['importId'])};
    }

    async function stagePackImport(key: string, personal: boolean, layouts: {worldId?: string; cityId: string; record: unknown}[]) {
        if (!layouts.length) return undefined;
        const backend = await primaryBackend(), native = backend !== 'none';
        const id = storageUUID(), worldId = cityWorldIdForKey(key);
        const hashes: string[] = [], ids = new Set<string>();
        const prefix = importPrefix + id + '/';
        const batch = await layoutBatch(native), encoder = new TextEncoder();
        try {
            for (const item of layouts) {
                if (!isRecord(item.record) || typeof item.cityId !== 'string' || !item.cityId || ids.has(item.cityId) ||
                    (item.worldId !== undefined && item.worldId !== worldId) ||
                    (item.record['worldId'] !== undefined && item.record['worldId'] !== worldId) ||
                    (item.record['cityId'] !== undefined && item.record['cityId'] !== item.cityId)) throw Error('城图布局无效、归属不符或重复');
                ids.add(item.cityId);
                const target = {worldId, cityId: item.cityId, record: {...item.record, worldId, cityId: item.cityId}};
                const layoutKey = JSON.stringify([worldId,item.cityId]);
                if (encoder.encode(layoutKey).length > 4096) throw Error('城市布局编号过长，请缩短编号后重新导入');
                const {hashes: before} = await batch.read(layoutKey);
                const expected = await sha256Hex(JSON.stringify(target.record));
                if (before.every(hash => hash === expected)) continue;
                const original:LayoutHashes = native ? {native: before[before.length-1], live: before.length > 1 ? before[0] : undefined} : {live: before[0], repo: before[1]};
                const text = JSON.stringify({target, original});
                await writeJournal(prefix + hashes.length, text, native);
                hashes.push(await sha256Hex(text));
            }
            if (!hashes.length) return undefined;
            const prior = (await readProof(key, personal, backend)).digest;
            await assertWritable();
            await writeJournal(prefix + 'manifest', JSON.stringify({id, backend, directory, key, personal, hashes,prior}), native);
            return id;
        } finally { batch.close(); }
    }

    async function withImportLock<T>(run: () => Promise<T>): Promise<T> {
        const lock = await nativeFetch('/__planet_data__/import-lock', {method:'POST'});
        if (lock?.status === 409) throw Error('其他窗口正在导入或恢复存档，请稍后重试');
        if (!lock?.ok || !lock.body) throw Error('无法锁定本机存档，请更新并重启本机服务');
        try { return await run(); }
        finally { await lock.body.cancel().catch(() => {}); }
    }

    async function withPackImport(key:string, run: () => Promise<void>) {
        return resumePackImports(undefined, key, run);
    }

    async function resumePackImports(requireId?: string, worldKey?: string, startImport?: () => Promise<void>) {
        await assertWritable();
        const backend = await primaryBackend(), native = backend !== 'none';
        const sources = !native && await detectNative() ? [false,true] : [native];
        const clearRecovered = () => { if (worldKey) blockedWorlds.delete(worldKey); else if (!requireId) blockedWorlds.clear(); };
        const process = async () => {
            await resumeSources(backend, sources, requireId, worldKey);
            clearRecovered();
            await startImport?.();
        };
        // 提交回调已在导入锁内。普通恢复只在有日志时取锁，锁内重新盘点。
        if (!requireId && sources.includes(true) && await detectBackend() === 'http') {
            if (startImport || (await strictNativeKeys('meta')).some(k => k.startsWith(importPrefix)))
                return withImportLock(process);
            if (!native) await resumeSources(backend,[false],undefined,worldKey);
            return clearRecovered();
        }
        return process();
    }

    async function resumeSources(backend: NativeBackend, sources: boolean[], requireId?: string, worldKey?: string) {
        let verified = false;
        const failures: string[] = [];
        const failedKeys = new Set<string>();
        for (const source of sources) {
            const sourceBackend = source ? await detectBackend() : 'none';
            if (source && sourceBackend === 'none') throw Error('无法确认原生存储，请重新打开游戏');
            const keys = source ? await strictNativeKeys('meta') : await getAllKeys('meta');
            const staged = keys.filter((key): key is string => typeof key === 'string' && key.startsWith(importPrefix));
            // 调用方持有世界写锁。清单在最后写入、最先移除，因此无清单的编号块
            // 只可能来自中断的暂存或清理。保留所有仍有清单的块（包括清单损坏时）。
            const listed = new Set(staged);
            const abandoned = staged.filter(key => {
                if (!/^pack-import\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/\d+$/.test(key)) return false;
                return !listed.has(key.slice(0, key.lastIndexOf('/') + 1) + 'manifest');
            });
            if (abandoned.length) {
                await assertWritable();
                await removeJournal(abandoned, source);
            }
            for (const key of staged) {
                if (!key.endsWith('/manifest')) continue;
                let affected: string | undefined;
                try {
                    const j = JSON.parse(await readJournal(key,source)) as ImportJournal;
                    if (worldKey && j.key !== worldKey) continue;
                    affected = j.key;
                    const prefix = importPrefix + j.id + '/';
                    if (key !== prefix + 'manifest' || !j.key || !Array.isArray(j.hashes) || !j.hashes.length ||
                        !j.hashes.every(hash => HASH_RE.test(hash))) throw Error('导入恢复清单损坏');
                    const normDir = (p: string | undefined) => {
                        const s = (p || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
                        return /^[a-zA-Z]:(?:\/|$)/.test(s) ? s.toLowerCase() : s;
                    };
                    if (j.directory !== undefined && normDir(j.directory) !== normDir(directory))
                        throw Error('存档目录已变更（日志原属 ' + j.directory + '），请切回原目录完成恢复或重新导入原文件');
                    const proof = await readProof(j.key,j.personal,sourceBackend);
                    const saved = proof.ids.includes(j.id);
                    if (!saved && (j.id === requireId || j.backend !== sourceBackend || !j.prior || proof.digest !== j.prior))
                        throw Error('存档凭据已变更或无法确认，已保留日志');
                    if (saved) {
                        // 浏览器回退时，本地城图属于浏览器主库，不用原生日志覆盖它。
                        const batch = await layoutBatch(source, !source || backend !== 'none');
                        try {
                            for (const [i,hash] of j.hashes.entries()) {
                                const text = await readJournal(prefix + i,source);
                                if (await sha256Hex(text) !== hash) throw Error('城图恢复块损坏');
                                const delta = JSON.parse(text) as LayoutDelta;
                                const {target} = delta;
                                if (target.worldId !== cityWorldIdForKey(j.key) || target.record['worldId'] !== target.worldId ||
                                    target.record['cityId'] !== target.cityId) throw Error('城图归属错误');
                                await batch.apply(delta);
                            }
                        } finally { batch.close(); }
                    }
                    await assertWritable();
                    await removeJournal([key], source);
                    await removeJournal(j.hashes.map((_,i)=>prefix+i),source);
                    if (j.id === requireId) verified = saved;
                    if (!failedKeys.has(j.key)) blockedWorlds.delete(j.key);
                } catch (error) {
                    if (affected) { failedKeys.add(affected); blockedWorlds.add(affected); }
                    const reason = error instanceof Error ? error.message : String(error);
                    failures.push(affected ? '世界 ' + affected + '：' + reason : reason);
                }
            }
        }
        if (failures.length) throw Error(failures.join('；'));
        if (requireId && !verified) throw Error('存档未提交或目录已改变，未写入布局');
    }

    const api: WorldRepositoryApi = {
        bindSnapshotWorker, unbindSnapshotWorker, assertWritable, captureDirectory, strictNativeKV, readNativeFields, pendingLayout,
        withNativeInitLock, withStorageLease, withPackImport, stagePackImport, resumePackImports,
        DB_NAME, HASH_RE,
        worldIdFor, legacyIdentity, collectAssetHashes, collectPhotoIds, collectDraftIds,
        buildEntityIndex, planDeletion, mirrorRecords, migrateLegacy, ensureNativePrimary, executeDeletion, removeDraftIndex,
        hasPendingDeletions, resumeDeletions, collectOrphans, estimateValueBytes, scanOrphans, purgeOrphans, crawlDatabases, detectNative,
        nativePutBlob, nativeGetBlob, nativeHeadBlob, nativeDeleteBlob, nativeListBlobs,
        nativePutKV, nativeGetKV, nativeDeleteKV, nativeListKV, nativeListKVWithValues,
        nativeDeleteWorldFolder, isNativeV2Layout,
        cityWorldIdForKey, listCityLayouts, putCityLayouts,
        openDb, stats
    };
    G.WorldRepository = api;
})(window);
