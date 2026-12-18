// Host-side runtime: explicit grants, dedicated worker watchdog, typed intents and one-shot transactions.
// This file is trusted host code. It never evals module output or merges arbitrary object paths.
(function (G: typeof globalThis) {
    'use strict';
    type Json = Record<string, unknown>;
    type Mod = Json & { id: string; version: string; schema: number; rules?: Record<string, string>; logic?: ModuleDecl[] };
    type ModuleDecl = { id: string; file: string; sha256: string; bytes: number; permissions: string[]; phases: string[]; stateSchema: number; apiVersion: string; abi: number };
    type Permission = 'read' | 'write' | 'register' | 'render' | 'interact' | 'persist' | 'advance';
    type Intent = Json & { op?: unknown; target?: unknown };
    type PanelField = { id: string; label: string; type: 'number' | 'text' | 'select'; options?: string[]; default?: number | string };
    type Panel = { title: string; rows: { label: string; value: string }[]; actions?: { id: string; label: string }[]; fields?: PanelField[]; table?: { columns: string[]; rows: string[][] }; notice?: string };
    type ModuleState = { digest: string; stateSchema: number; state: Json; entities: Record<string, Record<string, Json>>; panel?: Panel; tick: number; subs?: string[] };
    type MetricBlock = { moduleKey?: string; modId: string; scope: string; rows: Json[] };
    type Binding = { modId: string; modVersion: string; moduleId: string; digest: string };
    type TerrainPatchItem = { owner: string; id: string; x: number; y: number; radius: number; delta: number };
    type RuntimeModifier = { moduleKey?: string; id: string; modId: string; key: string; mode: 'add' | 'multiply' | 'set' | 'min' | 'max'; value: number; scope: 'world' | 'country' | 'province' | 'city'; scopeId?: string; fromYear?: number; untilYear?: number };
    type RuntimeEvent = { id: string; modId: string; type: string; at: number; year?: number; subject?: string; message?: string; data?: Json };
    const CITY_TOWN_KEYS: readonly string[] = Object.freeze(['town.density', 'town.blockLength', 'town.blockDepth', 'town.storeys', 'town.coverage', 'town.lotFront']);
    function modifierShapeError(raw: unknown): string | null {
        if (!json(raw)) return '修正器不是对象';
        const m = raw as Record<string, unknown>;
        if (typeof m['id'] !== 'string' || !/^[a-zA-Z][a-zA-Z0-9._:-]{0,63}$/.test(m['id'])) return 'modifier.id 无效';
        if (typeof m['modId'] !== 'string' || !m['modId']) return 'modifier.modId 无效';
        const spec = typeof m['key'] === 'string' ? M.describe(m['key']) : undefined;
        if (!spec || spec.type !== 'number') return 'modifier.key 不是数值规则键';
        if (m['mode'] !== 'add' && m['mode'] !== 'multiply' && m['mode'] !== 'set' && m['mode'] !== 'min' && m['mode'] !== 'max') return 'modifier.mode 无效';
        if (typeof m['value'] !== 'number' || !Number.isFinite(m['value']) || Math.abs(m['value']) > 1e9) return 'modifier.value 无效';
        if (m['scope'] !== 'world' && m['scope'] !== 'country' && m['scope'] !== 'province' && m['scope'] !== 'city') return 'modifier.scope 无效';
        if (m['scope'] !== 'world') {
            if (typeof m['scopeId'] !== 'string' || !m['scopeId'] || m['scopeId'].length > 96) return 'modifier.scopeId 无效';
            if (!CITY_TOWN_KEYS.includes(m['key'] as string)) return '该作用域不支持此键 ' + String(m['key']);
        }
        for (const k of ['fromYear', 'untilYear'] as const) {
            const v = m[k];
            if (v !== undefined && (typeof v !== 'number' || !Number.isInteger(v) || v < -100000 || v > 1000000)) return 'modifier.' + k + ' 无效';
        }
        if (typeof m['fromYear'] === 'number' && typeof m['untilYear'] === 'number' && m['fromYear'] > m['untilYear']) return 'modifier 年份区间反向';
        return null;
    }
    function eventShapeError(raw: unknown): string | null {
        if (!json(raw)) return '事件不是对象';
        const e = raw as Record<string, unknown>;
        if (typeof e['id'] !== 'string' || !e['id'] || typeof e['modId'] !== 'string' || !e['modId']) return '事件 id/modId 无效';
        if (typeof e['type'] !== 'string' || !/^[a-z][a-z0-9._-]{0,47}$/.test(e['type'])) return '事件 type 无效';
        if (typeof e['at'] !== 'number' || !Number.isFinite(e['at'])) return '事件 at 无效';
        if (e['subject'] !== undefined && (typeof e['subject'] !== 'string' || !e['subject'] || e['subject'].length > 96)) return '事件 subject 无效';
        if (e['message'] !== undefined && (typeof e['message'] !== 'string' || e['message'].length > 200)) return '事件 message 无效';
        if (e['year'] !== undefined && (typeof e['year'] !== 'number' || !Number.isInteger(e['year']) || e['year'] < -100000 || e['year'] > 1000000)) return '事件 year 无效';
        if (e['data'] !== undefined && (!json(e['data']) || sizeOf(e['data']) > 2048)) return '事件 data 无效';
        return null;
    }
    type Program = {key:string; owner:string; code:(number|string)[]};
    type Overlay = {
        programs?:Program[];
        format: 1; revision: number; worldId: string; modules: Record<string, ModuleState>;
        rules: Record<string, string>; libraries: Json[]; periods: Json[]; regions: Json[]; metrics: MetricBlock[];
        bindings?: Binding[]; autoRuns?: Record<string, boolean>;
        terrainPatches?: TerrainPatchItem[];
        registries?: Record<string, Record<string, Record<string, Json>>>;
        modifiers?: RuntimeModifier[];
        events?: RuntimeEvent[];
    };
    type WorldState = Json & { modRuntime?: Overlay };
    type Scope = {
        ModApi: {
            validate(input: unknown): Mod; resolve(items: unknown, game: string | null): readonly Mod[]; analyze(items: unknown, game: string | null): { rules: Record<string, string>; overrides: readonly unknown[]; periods: readonly unknown[]; content: readonly unknown[]; regions: readonly unknown[]; cells: boolean };
            unpackWithFiles(bytes: Uint8Array): Promise<{ mod: Mod; files: ReadonlyMap<string, Uint8Array> }>; moduleBytes(pkg: unknown, moduleId: string): Uint8Array | undefined;
            sha256(bytes: Uint8Array | string): Promise<string>; digestBytes(value: unknown): string; stable(value: unknown): string;
            LIMITS: Record<string, number>; HOST_API: string; ABI: number; STATE_SCHEMA: number; PERMISSIONS: readonly string[];
        };
        ModManifest: { programs(raw:unknown):Program[]; describe(key: string): { scope: string; type: string; label: string; validate: (v: string) => boolean } | undefined; validate(input: unknown): Json; plan(items: unknown): unknown; SCHEMA: Record<string, unknown>; evaluate(items: unknown, world: unknown, index?: number): { name: string; x?: number; y?: number; values: (number | null)[] }[] };
        Config?: { APP_VERSION?: string; toCfg?(st: WorldState): unknown };
        HumanRules?: unknown;
        indexedDB?: IDBFactory;
    };
    const S = G as typeof globalThis & Scope;
    const API = S.ModApi;
    const M = S.ModManifest;
    const LIM = API.LIMITS;
    class HostError extends Error {
        code: string;
        constructor(code: string, message: string) { super(message); this.code = code; }
    }
    function fail(code: string, message: string): never { throw new HostError(code, message); }
    const json = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
    const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

    // ---- persistence adapters ----
    type BackupRecord = { id: string; label: string; at: number; revision: number; digest: string; runtime: unknown };
    type BackupSummary = { id: string; label: string; at: number; revision: number; digest: string; bytes: number };
    interface Stores {
        grants: Map<string, Json>; packages: Map<string, { mod: Mod; files: Map<string, Uint8Array> }>; backups: Map<string, BackupRecord[]>;
        load(): Promise<void>; saveGrant(key: string, value: Json): Promise<void>; deleteGrant(key: string): Promise<void>;
        savePackage(key: string, value: { mod: Mod; files: Map<string, Uint8Array> }): Promise<void>;
        deletePackage(key: string): Promise<void>;
        saveBackups(world: string, list: BackupRecord[]): Promise<void>;
    }
    class MemoryStores implements Stores {
        grants = new Map<string, Json>();
        packages = new Map<string, { mod: Mod; files: Map<string, Uint8Array> }>();
        backups = new Map<string, BackupRecord[]>();
        async load() { /* memory */ }
        async saveGrant(key: string, value: Json) { this.grants.set(key, clone(value)); }
        async deleteGrant(key: string) { this.grants.delete(key); }
        async savePackage(key: string, value: { mod: Mod; files: Map<string, Uint8Array> }) { this.packages.set(key, value); }
        async deletePackage(key: string) { this.packages.delete(key); }
        async saveBackups(world: string, list: BackupRecord[]) { this.backups.set(world, clone(list)); }
    }
    class IdbStores implements Stores {
        grants = new Map<string, Json>();
        packages = new Map<string, { mod: Mod; files: Map<string, Uint8Array> }>();
        backups = new Map<string, BackupRecord[]>();
        private db?: IDBDatabase;
        async load() {
            const idb = S.indexedDB ?? fail('NO_IDB', '当前环境缺少 IndexedDB');
            this.db = await new Promise<IDBDatabase>((ok, no) => {
                const req = idb.open('planet-mod-runtime-1', 3);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains('library')) db.createObjectStore('library');
                    if (!db.objectStoreNames.contains('grants')) db.createObjectStore('grants');
                    if (!db.objectStoreNames.contains('packages')) db.createObjectStore('packages');
                    if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups');
                };
                req.onblocked = () => no(new HostError('IDB', '请关闭其他游戏页面再重试'));
                req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); ok(db); };
                req.onerror = () => no(new HostError('IDB', '无法打开扩展运行时存储'));
            });
            const readAll = (store: string) => new Promise<Map<string, unknown>>((ok, no) => {
                const out = new Map<string, unknown>();
                const tx = this.db!.transaction(store, 'readonly');
                const req = tx.objectStore(store).openCursor();
                req.onsuccess = () => {
                    const c = req.result as IDBCursorWithValue | null;
                    if (!c) { ok(out); return; }
                    out.set(String(c.key), c.value); c.continue();
                };
                req.onerror = () => no(new HostError('IDB', '读取扩展存储失败'));
            });
            for (const [k, v] of await readAll('grants')) if (json(v)) this.grants.set(k, v);
            for (const [k, v] of await readAll('packages')) {
                if (!json(v) || !json(v['mod']) || !Array.isArray(v['files'])) continue;
                const files = new Map<string, Uint8Array>();
                for (const pair of v['files'] as unknown[]) {
                    if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !(pair[1] instanceof Uint8Array)) continue;
                    files.set(pair[0], pair[1]);
                }
                this.packages.set(k, { mod: v['mod'] as Mod, files });
            }
        }
        database() { return this.db!; }
        async hasPermission(key: string): Promise<boolean> {
            return new Promise((ok, no) => {
                const req = this.db!.transaction('grants').objectStore('grants').get(key);
                req.onsuccess = () => ok(json(req.result));
                req.onerror = () => no(new HostError('IDB', '读取权限失败'));
            });
        }
        async readBackups(k: string, update?: (list: BackupRecord[]) => void): Promise<BackupRecord[]> {
            return new Promise((ok, no) => {
                const tx = this.db!.transaction('backups', update ? 'readwrite' : 'readonly');
                const table = tx.objectStore('backups'), req = table.get(k);
                const list: BackupRecord[] = [];
                tx.onabort = () => no(new HostError('IDB', '备份事务已中止'));
                tx.oncomplete = () => ok(list);
                req.onerror = () => no(new HostError('IDB', '读取运行时备份失败'));
                req.onsuccess = () => {
                const v: unknown = req.result;
                if (Array.isArray(v)) for (const entry of v as unknown[]) {
                    if (!json(entry) || typeof entry['id'] !== 'string' || typeof entry['label'] !== 'string' || typeof entry['at'] !== 'number' || typeof entry['revision'] !== 'number' || typeof entry['digest'] !== 'string' || !json(entry['runtime'])) continue;
                    list.push({ id: entry['id'], label: entry['label'], at: entry['at'], revision: entry['revision'], digest: entry['digest'], runtime: entry['runtime'] });
                }
                if (update) {
                    try { update(list); table.put(list, k); }
                    catch (error) { no(error); tx.abort(); }
                }
                };
            });
        }
        private write(store: string, key: string, value: unknown): Promise<void> {
            return new Promise<void>((ok, no) => {
                const db = this.db ?? fail('NO_IDB', '存储尚未打开');
                const tx = db.transaction(store, 'readwrite');
                tx.objectStore(store).put(value, key);
                tx.oncomplete = () => ok();
                tx.onerror = () => no(new HostError('IDB', '写入扩展存储失败'));
                tx.onabort = () => no(new HostError('IDB', '写入扩展存储被中止'));
            });
        }
        private remove(store: string, key: string): Promise<void> {
            return new Promise<void>((ok, no) => {
                const db = this.db ?? fail('NO_IDB', '存储尚未打开');
                const tx = db.transaction(store, 'readwrite');
                tx.objectStore(store).delete(key);
                tx.oncomplete = () => ok();
                tx.onerror = tx.onabort = () => no(new HostError('IDB', '删除扩展存储失败'));
            });
        }
        async saveGrant(key: string, value: Json) { await this.write('grants', key, value); this.grants.set(key, clone(value)); }
        async deleteGrant(key: string) { await this.remove('grants', key); this.grants.delete(key); }
        async savePackage(key: string, value: { mod: Mod; files: Map<string, Uint8Array> }) {
            await this.write('packages', key, { mod: value.mod, files: Array.from(value.files.entries()) });
            this.packages.set(key, value);
        }
        async deletePackage(key: string) { await this.remove('packages', key); this.packages.delete(key); }
        async saveBackups(world: string, list: BackupRecord[]) { await this.write('backups', world, list); }
    }
    let stores: Stores = new MemoryStores();
    let storeReady: Promise<void> | null = null;
    let workerFactory: (() => WorkerLike) | null = null;
    let jobSeq = 0;
    interface WorkerLike { postMessage(message: unknown): void; terminate(): void; onmessage: ((event: MessageEvent) => void) | null; onerror: ((event: ErrorEvent) => void) | null }
    function defaultWorker(): WorkerLike {
        if (typeof Worker === 'function') return new Worker('app/mod-worker.js');
        return fail('NO_WORKER', '当前环境缺少 Worker');
    }
    async function ready(): Promise<void> {
        if (!storeReady) storeReady = stores.load();
        await storeReady;
    }
    async function useMemoryStores(): Promise<void> { stores = new MemoryStores(); storeReady = stores.load(); await storeReady; }
    async function useIndexedDb(): Promise<void> {
        if (stores instanceof IdbStores && storeReady) return storeReady;
        const next = new IdbStores();
        stores = next;
        storeReady = next.load().catch(error => {
            if (stores === next) storeReady = null;
            throw error;
        });
        return storeReady;
    }
    function setWorkerFactory(factory: (() => WorkerLike) | null): void { workerFactory = factory; }

    // ---- world identity, overlay ----
    // Local authority belongs to the saved record. Portable state and module JSON never choose this key.
    const localKeys = new WeakMap<WorldState, string>();
    function localKey(world: WorldState, saved?: unknown): string {
        let id = localKeys.get(world);
        if (!id) {
            id = typeof saved === 'string' && /^local-[0-9a-f]{32}$/.test(saved) ? saved :
                'local-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
            localKeys.set(world, id);
        }
        return id;
    }
    function worldId(world: WorldState): string {
        const a = json(world['a']) ? world['a'] : {};
        return 'w-' + API.digestBytes({ seed: world['seed'], res: world['res'], a });
    }
    function emptyOverlay(world: WorldState): Overlay {
        return { format: 1, revision: 0, worldId: worldId(world), modules: {}, rules: {}, libraries: [], periods: [], regions: [], metrics: [], bindings: [], autoRuns: {}, terrainPatches: [], registries: {}, modifiers: [], events: [] };
    }
    function overlayOf(world: WorldState): Overlay {
        const raw = world.modRuntime;
        if (raw === undefined) return emptyOverlay(world);
        if (!json(raw) || raw.format !== 1 || typeof raw.revision !== 'number' || !Number.isInteger(raw.revision) || raw.revision < 0 || raw.worldId !== worldId(world)
            || !json(raw.modules) || !json(raw.rules) || !Array.isArray(raw.libraries) || !Array.isArray(raw.periods) || !Array.isArray(raw.regions) || !Array.isArray(raw.metrics)) {
            fail('CORRUPT_RUNTIME', '世界扩展运行时数据损坏或与当前世界不匹配');
        }
        if (raw.bindings !== undefined && !Array.isArray(raw.bindings)) fail('CORRUPT_RUNTIME', '运行时世界绑定数据损坏');
        if (raw.autoRuns !== undefined && !json(raw.autoRuns)) fail('CORRUPT_RUNTIME', '运行时自动阶段记录损坏');
        if (raw.terrainPatches !== undefined && !Array.isArray(raw.terrainPatches)) fail('CORRUPT_RUNTIME', '运行时地形补丁数据损坏');
        if (raw.registries !== undefined && !json(raw.registries)) fail('CORRUPT_RUNTIME', '运行时公共注册表数据损坏');
        if (raw.modifiers !== undefined && !Array.isArray(raw.modifiers)) fail('CORRUPT_RUNTIME', '运行时修正器数据损坏');
        if (raw.events !== undefined && !Array.isArray(raw.events)) fail('CORRUPT_RUNTIME', '运行时事件数据损坏');
        return raw;
    }
    function modKey(mod: Mod, moduleId?: string): string { return mod.id + '@' + mod.version + (moduleId ? '#' + moduleId : ''); }
    function grantKey(world: string, mod: Mod, decl: ModuleDecl, permission: string): string { return world + '\n' + modKey(mod, decl.id) + '\n' + decl.sha256 + '\n' + permission; }
    async function grant(world: WorldState, mod: Mod, moduleId: string, permission: string): Promise<void> {
        await ready();
        const decl = moduleOf(mod, moduleId);
        if (!API.PERMISSIONS.includes(permission) || !decl.permissions.includes(permission)) fail('GRANT_INVALID', '模块未声明该权限 ' + permission);
        const key = grantKey(localKey(world), mod, decl, permission);
        await stores.saveGrant(key, { version: 1 });
    }
    async function revoke(world: WorldState, mod: Mod, moduleId: string, permission: string): Promise<void> {
        await ready();
        const decl = moduleOf(mod, moduleId);
        await stores.deleteGrant(grantKey(localKey(world), mod, decl, permission));
    }
    async function permissionExists(key: string) {
        return stores instanceof IdbStores ? stores.hasPermission(key) : stores.grants.has(key);
    }
    async function hasGrant(world: WorldState, mod: Mod, moduleId: string, permission: string): Promise<boolean> {
        await ready();
        const decl = moduleOf(mod, moduleId);
        if (!decl.permissions.includes(permission)) return false;
        return permissionExists(grantKey(localKey(world), mod, decl, permission));
    }
    async function listGrants(world: WorldState, mod: Mod, moduleId: string): Promise<string[]> {
        await ready();
        const decl = moduleOf(mod, moduleId);
        const out: string[] = [];
        for (const permission of decl.permissions) if (await permissionExists(grantKey(localKey(world), mod, decl, permission))) out.push(permission);
        return out;
    }
    async function revokeAll(world: WorldState, mod: Mod, moduleId: string): Promise<string[]> {
        const list = await listGrants(world, mod, moduleId);
        for (const permission of list) await revoke(world, mod, moduleId, permission);
        return list;
    }
    function moduleOf(mod: Mod, moduleId: string): ModuleDecl {
        const decl = (mod.logic ?? []).find((m) => m.id === moduleId);
        if (!decl) fail('MODULE_UNKNOWN', '未声明的逻辑模块 ' + moduleId);
        return decl;
    }
    function ownEntities(world: WorldState, mod: Mod, moduleId: string): Json {
        const ov = overlayOf(world);
        return clone(ov.modules[modKey(mod, moduleId)]?.entities ?? {}) as Json;
    }
    async function libraryDatabase() {
        await useIndexedDb();
        if (!(stores instanceof IdbStores)) fail('NO_IDB', '模组库存储不可用');
        return stores.database();
    }
    async function preparePackage(mod: Mod, files: ReadonlyMap<string, Uint8Array>) {
        await ready();
        const key = mod.id + '@' + mod.version;
        const existing = stores.packages.get(key);
        if (existing && !M_equivalent(existing.mod, mod)) fail('PACKAGE_CONFLICT', '同版本内容不同 ' + key);
        const own: [string, Uint8Array][] = [];
        for (const decl of mod.logic ?? []) {
            const data = (files.get(decl.file) ?? API.moduleBytes(mod, decl.id))?.slice();
            if (!data || data.length !== decl.bytes || await API.sha256(data) !== decl.sha256) fail('DIGEST_MISMATCH', modKey(mod, decl.id) + ' 缺少匹配摘要的模块字节');
            own.push([decl.file, data]);
        }
        return { mod: clone(mod), files: new Map(own) };
    }
    async function installPackage(mod: Mod, files: ReadonlyMap<string, Uint8Array>): Promise<void> {
        const value = await preparePackage(mod, files);
        await stores.savePackage(mod.id + '@' + mod.version, value);
    }
    function stagePackages(tx: IDBTransaction, pending: Map<string, Awaited<ReturnType<typeof preparePackage>>>, removed: string[]) {
        if (!(stores instanceof IdbStores) || tx.db !== stores.database()) fail('IDB', '模组库连接已变化');
        const cache = stores.packages, table = tx.objectStore('packages');
        for (const key of removed) table.delete(key);
        for (const [key, value] of pending) table.put({ mod: value.mod, files: Array.from(value.files) }, key);
        tx.addEventListener('complete', () => {
            for (const key of removed) cache.delete(key);
            for (const [key, value] of pending) cache.set(key, value);
        });
    }
    function M_equivalent(a: unknown, b: unknown): boolean { return API.stable(a) === API.stable(b); }
    async function packages(): Promise<Mod[]> {
        await ready();
        return Array.from(stores.packages.values()).map((p) => p.mod);
    }
    async function uninstallPackage(mod: Mod): Promise<boolean> {
        await ready();
        const key = mod.id + '@' + mod.version;
        const existed = stores.packages.has(key);
        if (existed) await stores.deletePackage(key);
        return existed;
    }
    function storedFiles(mod: Mod): ReadonlyMap<string, Uint8Array> {
        const p = stores.packages.get(mod.id + '@' + mod.version);
        return p?.files ?? new Map();
    }

    // ---- bounded read-only snapshot ----
    // `view` is the host's read-only computed world (for example appMain.data); state-only callers pass nothing.
    function snapshot(world: WorldState, granted: boolean, view?: Json | null): Json | null {
        if (!granted) return null;
        const src: Json = json(view) ? view : world;
        const cfg = json(world['cfg']) ? world['cfg'] : json(src['cfg']) ? src['cfg'] : {};
        const rawStats = json(src['stats']) ? src['stats'] : json(world['stats']) ? world['stats'] : {};
        const stats: Json = {};
        let statCount = 0;
        for (const [k, v] of Object.entries(rawStats)) {
            if (statCount >= 32) break;
            if (typeof v === 'number' && Number.isFinite(v)) { stats[k] = v; statCount++; }
        }
        const list = (key: string, fields: string[], limit = 64): Json[] => {
            const arr = src[key];
            if (!Array.isArray(arr)) return [];
            return arr.slice(0, limit).filter(json).map((item) => {
                const out: Json = {};
                for (const f of fields) if (typeof item[f] === 'number' && Number.isFinite(item[f])) out[f] = item[f];
                if (typeof item['name'] === 'string') out['name'] = item['name'].slice(0, 64);
                return out;
            });
        };
        const collections: Json = {};
        for (const key of ['cultures', 'religions', 'languages', 'provinces', 'works', 'wonders', 'rivers', 'tribes', 'species', 'heritage', 'naturals']) {
            const arr = src[key];
            const names: string[] = [];
            if (Array.isArray(arr)) for (const item of arr.slice(0, 16)) if (json(item) && typeof item['name'] === 'string') names.push(item['name'].slice(0, 48));
            collections[key] = { count: Array.isArray(arr) ? arr.length : 0, names };
        }
        const ov = world.modRuntime ?? emptyOverlay(world);
        let declarative: Json = {};
        if (Array.isArray(world['modSnapshot']) && world['modSnapshot'].length) {
            declarative = API.analyze(world['modSnapshot'], null).rules;
        }
        const rules: Json = {};
        let ruleCount = 0;
        for (const [k, v] of [...Object.entries(declarative), ...Object.entries(typeof ov.rules === 'object' ? ov.rules : {})]) {
            if (ruleCount >= 64) break;
            if (typeof v === 'string' && v.length <= 128) { rules[k] = v; ruleCount++; }
        }
        return {
            worldId: worldId(world), revision: typeof ov.revision === 'number' ? ov.revision : 0,
            year: typeof cfg['endYear'] === 'number' ? cfg['endYear'] : typeof world['endYear'] === 'number' ? world['endYear'] : null,
            stats, rules,
            cities: list('cities', ['x', 'y', 'pop'], 48),
            countries: list('countries', ['pop', 'area', 'x', 'y'], 48),
            collections,
            programs: clone(ov.programs ?? []),
            modifiers: clone(ov.modifiers ?? []),
            events: clone((ov.events ?? []).slice(-64)),
            registries: (() => {
                const all = ov.registries ?? {};
                const out: Record<string, unknown> = {};
                let used = 0;
                for (const [modId, collections] of Object.entries(all)) {
                    if (used >= 32768) break;
                    const chunk: Record<string, unknown> = {};
                    for (const [name, bag] of Object.entries(collections)) {
                        for (const [id, value] of Object.entries(bag)) {
                            const bytes = sizeOf(value) + 48;
                            if (used + bytes > 32768) break;
                            used += bytes;
                            const target = chunk[name] as Record<string, unknown> | undefined;
                            const dest = target ?? (chunk[name] = {});
                            dest[id] = clone(value);
                        }
                    }
                    out[modId] = chunk;
                }
                return out;
            })(),
            modules: Object.keys(ov.modules),
        };
    }
    function moduleStateFor(ov: Overlay, _world: WorldState, mod: Mod, decl: ModuleDecl): ModuleState {
        const key = modKey(mod, decl.id);
        const previous = ov.modules[key];
        if (previous && previous.digest !== decl.sha256) {
            const p = previous as ModuleState;
            if (p.stateSchema !== decl.stateSchema) fail('STATE_VERSION', key + ' 内容已变化且状态版本不同，需要显式迁移');
            p.digest = decl.sha256;
        }
        if (!previous) {
            const state: ModuleState = { digest: decl.sha256, stateSchema: decl.stateSchema, state: {}, entities: {}, tick: 0 };
            ov.modules[key] = state;
            return state;
        }
        if (previous.stateSchema !== decl.stateSchema) fail('STATE_VERSION', key + ' 状态版本不匹配');
        return previous;
    }

    // ---- worker watchdog ----
    // Never drop private state or the triggering event. Keep shared data compact for small ABI allocators.
    function budgetInput(input: Json): void {
        const view = input['world'];
        if (!json(view)) return;
        const privateBytes = sizeOf({ ...input, world: null });
        const target = Math.min(LIM['MAX_INPUT_BYTES'], Math.max(48 * 1024, privateBytes + 8192));
        if (sizeOf(input) <= target) return;
        const omitted: Record<string, number> = {};
        view['omitted'] = omitted;
        for (const field of ['events', 'registries', 'collections', 'cities', 'countries', 'programs', 'modifiers', 'modules']) {
            const data = view[field];
            if (Array.isArray(data) && data.length) {
                const newest = field === 'events';
                let lo = 0, hi = data.length;
                while (lo < hi) {
                    const n = Math.ceil((lo + hi) / 2);
                    omitted[field] = data.length - n;
                    view[field] = newest ? data.slice(data.length - n) : data.slice(0, n);
                    if (sizeOf(input) <= target) lo = n;
                    else hi = n - 1;
                }
                view[field] = newest ? data.slice(data.length - lo) : data.slice(0, lo);
                omitted[field] = data.length - lo;
            } else if (json(data)) {
                omitted[field] = Object.keys(data).length;
                view[field] = {};
            }
            if (sizeOf(input) <= target) break;
        }
    }
    function runWorkerJob(moduleBytes: Uint8Array, input: Json, timeoutMs: number): Promise<Json> {
        budgetInput(input);
        return new Promise<Json>((ok, no) => {
            let worker: WorkerLike;
            try { worker = (workerFactory ?? defaultWorker)(); } catch (e) { no(e); return; }
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return; settled = true;
                try { worker.terminate(); } catch { /* already dead */ }
                no(new HostError('TIMEOUT', '逻辑模块超过 ' + timeoutMs + ' ms，已终止专用线程'));
            }, timeoutMs);
            const finish = (error: unknown, value?: Json) => {
                if (settled) return; settled = true; clearTimeout(timer);
                try { worker.terminate(); } catch { /* already dead */ }
                if (error) no(error); else ok(value ?? fail('WORKER', '逻辑模块无输出'));
            };
            worker.onerror = (event: ErrorEvent) => finish(new HostError('WORKER_ERROR', '逻辑模块线程错误: ' + (event.message ?? '未知')));
            worker.onmessage = (event: MessageEvent) => {
                const data = event.data;
                if (!json(data) || data['type'] !== 'result') { finish(new HostError('WORKER_PROTOCOL', '逻辑模块线程返回未知消息')); return; }
                if (data['ok'] === true) finish(null, json(data['output']) ? data['output'] : fail('BAD_OUTPUT', '逻辑模块输出无效'));
                else {
                    const err = json(data['error']) ? data['error'] : {};
                    finish(new HostError(typeof err['code'] === 'string' ? err['code'] : 'EXEC_ERROR', typeof err['message'] === 'string' ? err['message'] : '逻辑模块执行失败'));
                }
            };
            const jobId = ++jobSeq;
            try {
                worker.postMessage({ type: 'run', jobId, moduleBytes: new Uint8Array(moduleBytes), input, limits: { maxInputBytes: LIM['MAX_INPUT_BYTES'], maxOutputBytes: LIM['MAX_OUTPUT_BYTES'] } });
            } catch (e) { finish(new HostError('WORKER_POST', '无法发送模块任务: ' + (e instanceof Error ? e.message : String(e)))); }
        });
    }

    // ---- result validation ----
    function validatePanel(raw: unknown): Panel | undefined {
        if (raw === undefined) return undefined;
        if (!json(raw) || typeof raw['title'] !== 'string' || raw['title'].length > 80) fail('BAD_PANEL', '面板标题无效');
        if (!Array.isArray(raw['rows']) || raw['rows'].length > 16) fail('BAD_PANEL', '面板行数无效');
        const rows = raw['rows'].map((row) => {
            if (!json(row) || typeof row['label'] !== 'string' || typeof row['value'] !== 'string' || row['label'].length > 48 || row['value'].length > 160) fail('BAD_PANEL', '面板行内容无效');
            return { label: row['label'], value: row['value'] };
        });
        let actions: { id: string; label: string }[] | undefined;
        if (raw['actions'] !== undefined) {
            if (!Array.isArray(raw['actions']) || raw['actions'].length > 8) fail('BAD_PANEL', '面板动作无效');
            actions = raw['actions'].map((a) => {
                if (!json(a) || typeof a['id'] !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(a['id']) || typeof a['label'] !== 'string' || a['label'].length > 40) fail('BAD_PANEL', '面板动作标识无效');
                return { id: a['id'], label: a['label'] };
            });
        }
        let fields: PanelField[] | undefined;
        if (raw['fields'] !== undefined) {
            if (!Array.isArray(raw['fields']) || raw['fields'].length > 8) fail('BAD_PANEL', '面板输入字段无效');
            const ids = new Set<string>();
            fields = raw['fields'].map((f) => {
                if (!json(f) || typeof f['id'] !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(f['id']) || ids.has(f['id']) || typeof f['label'] !== 'string' || f['label'].length > 48) fail('BAD_PANEL', '面板输入字段标识无效或重复');
                ids.add(f['id']);
                const type = f['type'];
                if (type !== 'number' && type !== 'text' && type !== 'select') fail('BAD_PANEL', '面板输入字段类型无效');
                if (type === 'select') {
                    if (!Array.isArray(f['options']) || f['options'].length < 1 || f['options'].length > 16 || f['options'].some((o) => typeof o !== 'string' || o.length > 48)) fail('BAD_PANEL', '面板选择项无效');
                    const options = f['options'] as string[];
                    if (f['default'] !== undefined && (typeof f['default'] !== 'string' || !options.includes(f['default']))) fail('BAD_PANEL', '面板选择默认值无效');
                    return { id: f['id'], label: f['label'], type, options: options.slice(), ...(typeof f['default'] === 'string' ? { default: f['default'] } : {}) };
                }
                if (type === 'number') {
                    if (f['default'] !== undefined && (typeof f['default'] !== 'number' || !Number.isFinite(f['default']))) fail('BAD_PANEL', '面板数值默认值无效');
                    return { id: f['id'], label: f['label'], type, ...(typeof f['default'] === 'number' ? { default: f['default'] } : {}) };
                }
                if (f['default'] !== undefined && (typeof f['default'] !== 'string' || f['default'].length > 200)) fail('BAD_PANEL', '面板文本默认值无效');
                return { id: f['id'], label: f['label'], type, ...(typeof f['default'] === 'string' ? { default: f['default'] } : {}) };
            });
        }
        let table: { columns: string[]; rows: string[][] } | undefined;
        if (raw['table'] !== undefined) {
            if (!json(raw['table']) || !Array.isArray(raw['table']['columns']) || raw['table']['columns'].length < 1 || raw['table']['columns'].length > 8
                || raw['table']['columns'].some((c) => typeof c !== 'string' || c.length > 32)) fail('BAD_PANEL', '面板表格列定义无效');
            if (!Array.isArray(raw['table']['rows']) || raw['table']['rows'].length > 64) fail('BAD_PANEL', '面板表格行数无效');
            const columns = raw['table']['columns'] as string[];
            const tableRows = raw['table']['rows'].map((row) => {
                if (!Array.isArray(row) || row.length !== columns.length || row.some((c) => typeof c !== 'string' || c.length > 80)) fail('BAD_PANEL', '面板表格行内容无效');
                return (row as string[]).slice();
            });
            table = { columns: columns.slice(), rows: tableRows };
        }
        let notice: string | undefined;
        if (raw['notice'] !== undefined) {
            if (typeof raw['notice'] !== 'string' || raw['notice'].length > 300) fail('BAD_PANEL', '面板提示无效');
            notice = raw['notice'];
        }
        return { title: raw['title'], rows, ...(actions ? { actions } : {}), ...(fields ? { fields } : {}), ...(table ? { table } : {}), ...(notice !== undefined ? { notice } : {}) };
    }
    function sizeOf(v: unknown): number { return new TextEncoder().encode(JSON.stringify(v)).length; }
    function validateOutput(raw: Json, decl: ModuleDecl, hasPersist: boolean): Json {
        for (const key of Object.keys(raw)) if (!['state', 'intents', 'panel', 'log', 'subscriptions'].includes(key)) fail('BAD_OUTPUT', '输出含未知字段 ' + key);
        if (raw['subscriptions'] !== undefined) {
            if (!Array.isArray(raw['subscriptions']) || raw['subscriptions'].length > 16 || raw['subscriptions'].some((p) => typeof p !== 'string' || (p !== '*' && !/^[a-z][a-z0-9._-]{0,47}$/.test(p)))) fail('BAD_OUTPUT', 'subscriptions 需为最多 16 个事件类型或 *');
            if (!decl.permissions.includes('read')) fail('PERMISSION', '订阅事件需要 read 授权');
        }
        if (raw['state'] !== undefined) {
            if (!json(raw['state'])) fail('BAD_STATE', 'state 必须为对象');
            if (sizeOf(raw['state']) > LIM['MAX_STATE_BYTES']) fail('STATE_TOO_LARGE', '模块状态超过 16 KiB');
            if (!hasPersist) fail('PERMISSION', '写入状态需要 persist 授权');
        }
        if (raw['log'] !== undefined && (!Array.isArray(raw['log']) || raw['log'].length > 32 || raw['log'].some((x) => typeof x !== 'string' || x.length > 200))) fail('BAD_OUTPUT', '日志无效');
        const panel = validatePanel(raw['panel']);
        if (panel && !decl.permissions.includes('render')) fail('PERMISSION', '显示面板需要 render 授权');
        const intents = raw['intents'] === undefined ? [] : raw['intents'];
        if (!Array.isArray(intents) || intents.length > LIM['MAX_INTENTS']) fail('BAD_INTENTS', '意图数量超过上限');
        return { ...raw, intents, ...(panel ? { panel } : {}) };
    }
    function validateDeclarativeEntry(target: string, entry: Json, _mod: Mod): Json {
        const base: Json = { schema: 1, id: 'rt.' + target, name: 'runtime', version: '1.0.0', gameVersions: ['9999.0.0.0'] };
        try { base[target] = [entry]; M.validate(base); } catch (e) { fail('INVALID_INTENT', target + ' 校验失败: ' + (e instanceof Error ? e.message : String(e))); }
        const validated = M.validate(base);
        const list = validated[target];
        if (Array.isArray(list) && json(list[0])) return list[0];
        return fail('INVALID_INTENT', target + ' 校验结果无效');
    }
    // ---- transaction ----
    function applyOutput(world: WorldState, mod: Mod, decl: ModuleDecl, output: Json, expectedRevision: number, granted: Set<string>): { revision: number; dirty: string[] } {
        const current = overlayOf(world);
        if (current.revision !== expectedRevision) fail('STALE_REVISION', '世界修订号已变化，拒绝过期写入');
        if (current.worldId !== worldId(world)) fail('WRONG_WORLD', '写入与世界绑定不符');
        const draft = clone(current);
        const moduleState = moduleStateFor(draft, world, mod, decl);
        const dirty = new Set<string>();
        const seen = new Set<string>();
        const owner = modKey(mod, decl.id);
        const isMine = (entry: { modId: string; moduleKey?: string }) =>
            entry.moduleKey ? entry.moduleKey === owner : entry.modId === mod.id && mod.logic?.length === 1;
        const ownsPatch = (p: TerrainPatchItem) => p.owner === owner || (p.owner === mod.id && mod.logic?.length === 1);
        const baseDecl = Array.isArray(world['modSnapshot']) && world['modSnapshot'].length
            ? API.analyze(world['modSnapshot'], null) : { periods: [], content: [], regions: [] };
        const need = (p: Permission) => { if (!decl.permissions.includes(p) || !granted.has(p)) fail('PERMISSION', modKey(mod, decl.id) + ' 缺少 ' + p + ' 授权'); };
        const once = (id: string) => { if (seen.has(id)) fail('CONFLICT', '同一事务重复写入 ' + id); seen.add(id); };
        const intents = output['intents'] as Intent[];
        for (const intent of intents) {
            if (!json(intent) || typeof intent.op !== 'string' || typeof intent.target !== 'string') fail('BAD_INTENT', '意图缺少 op/target');
            const target = intent.target;
            if (target === 'program' || target === 'rules' || target === 'library' || target === 'period' || target === 'region' || target === 'metric' || target === 'entity' || target === 'terrain' || target === 'registry' || target === 'modifier' || target === 'event') { /* known */ }
            else fail('BAD_INTENT', '未知写入目标 ' + target);
            if (target === 'program') {
                need('write');
                const key = intent['key'];
                if (typeof key !== 'string' || !key || key.length > 64) fail('BAD_INTENT','公式目标无效');
                if (intent.op==='set' && (key==='terrain.delta'||key==='geology.rotation') && (world['earthReference']||world['terrainInput']||world['creation']))
                    fail('BAD_INTENT','地形与板块公式仅支持程序生成的世界');
                once('program:' + key);
                const entries = draft.programs ?? [];
                const previous = entries.find(p => p.key === key);
                if (previous && previous.owner !== owner) fail('CONFLICT','公式已由其他模块占用 ' + key);
                if (intent.op === 'remove') {
                    if (!previous) fail('MISSING_PROGRAM','公式不存在');
                    draft.programs = entries.filter(p => p.key !== key);
                } else if (intent.op === 'set') {
                    try { draft.programs = M.programs([...entries.filter(p => p.key !== key), {key,owner,code:intent['code']}]); }
                    catch (e) { fail('INVALID_INTENT',e instanceof Error ? e.message : '公式错误'); }
                } else fail('BAD_INTENT','公式仅支持 set/remove');
                dirty.add('programs');
            } else if (target === 'rules') {
                if (intent.op !== 'set' && intent.op !== 'remove') fail('BAD_INTENT', 'rules 仅支持 set/remove');
                need('write');
                const key = typeof intent['key'] === 'string' ? intent['key'] : fail('BAD_INTENT', 'rules 缺少 key');
                const rawKey = key.startsWith('rule.') ? key.slice(5) : key;
                const spec = M.describe(rawKey);
                if (spec?.scope !== 'simulation') fail('BAD_INTENT', '未知或不可写规则 ' + rawKey);
                if (intent.op === 'remove') {
                    once('rules:' + rawKey);
                    if (!Object.hasOwn(draft.rules, rawKey)) fail('MISSING_RULE', '要移除的运行时规则不存在 ' + rawKey);
                    delete draft.rules[rawKey];
                } else {
                    if (typeof intent['value'] !== 'string' || !spec.validate(intent['value'])) fail('INVALID_INTENT', '规则值无效 ' + rawKey);
                    once('rules:' + rawKey);
                    draft.rules[rawKey] = intent['value'];
                }
                dirty.add('rules');
            } else if (target === 'library' && intent.op === 'remove') {
                need('register');
                const kind = typeof intent['kind'] === 'string' ? intent['kind'] : fail('BAD_INTENT', 'library 移除需要 kind');
                const lid = typeof intent['id'] === 'string' ? intent['id'] : fail('BAD_INTENT', 'library 移除需要 id');
                if (!['culture', 'religion', 'species'].includes(kind)) fail('BAD_INTENT', '资料类别无效');
                once('library:' + kind + ':' + lid);
                const at = draft.libraries.findIndex((x) => json(x) && x['kind'] === kind && x['id'] === lid);
                if (at < 0) fail('MISSING_LIBRARY', '要移除的运行时资料不存在 ' + kind + ':' + lid);
                draft.libraries.splice(at, 1);
                dirty.add('libraries');
            } else if (target === 'library' || target === 'period' || target === 'region') {
                if (intent.op !== 'set') fail('BAD_INTENT', target + ' 仅支持 set');
                need('register');
                if (!json(intent['entry'])) fail('BAD_INTENT', target + ' 缺少 entry');
                const entry = validateDeclarativeEntry(target === 'library' ? 'libraries' : target === 'period' ? 'periods' : 'regions', intent['entry'], mod);
                if (target === 'library') {
                    const id = String(entry['kind']) + ':' + String(entry['id']);
                    once('library:' + id);
                    if (draft.libraries.some((x) => json(x) && x['kind'] + ':' + x['id'] === id)) fail('CONFLICT', '资料 ID 重复 ' + id);
                    if ((baseDecl.content ?? []).some((x) => json(x) && x['kind'] + ':' + x['id'] === id)) fail('CONFLICT', '资料 ID 与声明式模组重复 ' + id);
                    draft.libraries.push(entry);
                } else if (target === 'period') {
                    const id = 'period:' + String(entry['target']) + ':' + String(entry['from']) + ':' + String(entry['until']);
                    once(id);
                    draft.periods.push(entry);
                    const sorted = [...(baseDecl.periods ?? []), ...draft.periods].sort((a, b) => Number((a as Json)['from']) - Number((b as Json)['from']));
                    const ends = new Map<string, number>();
                    for (const p of sorted) {
                        const r = p as Json;
                        if ((ends.get(String(r['target'])) ?? 0) > Number(r['from'])) fail('CONFLICT', '历史阶段重叠 ' + String(r['target']));
                        ends.set(String(r['target']), Number(r['until']));
                    }
                } else {
                    const id = 'region:' + draft.regions.length + ':' + String(entry['target']) + ':' + String(entry['field']);
                    once(id);
                    draft.regions.push(entry);
                    if (draft.regions.length + (baseDecl.regions?.length ?? 0) > 24) fail('CONFLICT', '区域规则合计超过 24 条');
                }
                dirty.add(target === 'library' ? 'libraries' : target === 'period' ? 'periods' : 'regions');
            } else if (target === 'metric') {
                if (intent.op === 'remove') {
                    need('register');
                    once('metric:' + mod.id);
                    draft.metrics = draft.metrics.filter((x) => !isMine(x));
                    dirty.add('metrics');
                } else if (intent.op === 'set') {
                    need('register');
                    const scope = typeof intent['scope'] === 'string' ? intent['scope'] : fail('BAD_INTENT', 'metric 缺少 scope');
                    const base: Json = { schema: 1, id: mod.id + '.metric', name: 'metric', version: '1.0.0', gameVersions: ['9999.0.0.0'], scope, system: intent['system'] };
                    let validated: Json;
                    try { validated = M.validate(base); } catch (e) { return fail('INVALID_INTENT', 'metric 校验失败: ' + (e instanceof Error ? e.message : String(e))); }
                    once('metric:' + mod.id);
                    const rows: Json[] = Array.isArray(validated['system']) ? validated['system'] as Json[] : [];
                    draft.metrics = draft.metrics.filter((x) => !isMine(x));
                    draft.metrics.push({ moduleKey: owner, modId: mod.id, scope, rows });
                    dirty.add('metrics');
                } else fail('BAD_INTENT', 'metric 仅支持 set/remove');
            } else if (target === 'event') {
                need('write');
                if (intent.op !== 'emit') fail('BAD_INTENT', 'event 仅支持 emit');
                const type = typeof intent['type'] === 'string' && /^[a-z][a-z0-9._-]{0,47}$/.test(intent['type']) ? intent['type'] : fail('BAD_INTENT', 'event.type 需为 1–48 位小写字母数字/._-');
                let subject: string | undefined, message: string | undefined, year: number | undefined, data: Json | undefined;
                if (intent['subject'] !== undefined) { if (typeof intent['subject'] !== 'string' || !intent['subject'] || intent['subject'].length > 96) fail('BAD_INTENT', 'event.subject 需为 1–96 字符'); subject = intent['subject']; }
                if (intent['message'] !== undefined) { if (typeof intent['message'] !== 'string' || intent['message'].length > 200) fail('BAD_INTENT', 'event.message 需为 ≤200 字符字符串'); message = intent['message']; }
                if (intent['year'] !== undefined) { if (typeof intent['year'] !== 'number' || !Number.isInteger(intent['year']) || intent['year'] < -100000 || intent['year'] > 1000000) fail('BAD_INTENT', 'event.year 需为整数年份'); year = intent['year']; }
                if (intent['data'] !== undefined) { if (!json(intent['data']) || sizeOf(intent['data']) > 2048) fail('BAD_INTENT', 'event.data 需为 ≤2 KiB 的 JSON 对象'); data = clone(intent['data']); }
                const events = draft.events ?? (draft.events = []);
                eventSeq++;
                events.push({ id: 'ev-' + draft.revision.toString(36) + '-' + eventSeq.toString(36), modId: mod.id, type, at: Date.now(), ...(year !== undefined ? { year } : {}), ...(subject !== undefined ? { subject } : {}), ...(message !== undefined ? { message } : {}), ...(data !== undefined ? { data } : {}) });
                if (events.length > 128) events.splice(0, events.length - 128);
                dirty.add('events');
            } else if (target === 'modifier') {
                need('write');
                const id = typeof intent['id'] === 'string' && /^[a-zA-Z][a-zA-Z0-9._:-]{0,63}$/.test(intent['id']) ? intent['id'] : fail('BAD_INTENT', 'modifier id 需为 1–64 位字母数字/._:-');
                once('modifier:' + id);
                const list = draft.modifiers ?? (draft.modifiers = []);
                const at = list.findIndex((m) => isMine(m) && m.id === id);
                if (intent.op === 'remove') {
                    if (at < 0) fail('MISSING_MODIFIER', '要移除的修正器不存在 ' + id);
                    list.splice(at, 1);
                } else if (intent.op === 'set') {
                    const key = typeof intent['key'] === 'string' ? intent['key'] : fail('BAD_INTENT', 'modifier 缺少 key');
                    const spec = M.describe(key);
                    if (!spec || spec.type !== 'number' || key === 'preset.*' || key.startsWith('preset.')) fail('BAD_INTENT', 'modifier 仅支持数值型运行时规则键 ' + key);
                    const mode = intent['mode'];
                    if (mode !== 'add' && mode !== 'multiply' && mode !== 'set' && mode !== 'min' && mode !== 'max') fail('BAD_INTENT', 'modifier.mode 需为 add/multiply/set/min/max');
                    if (typeof intent['value'] !== 'number' || !Number.isFinite(intent['value']) || Math.abs(intent['value']) > 1e9) fail('BAD_INTENT', 'modifier.value 需为有限数值且绝对值 ≤1e9');
                    const scope = intent['scope'] === undefined ? 'world' : intent['scope'];
                    if (scope !== 'world' && scope !== 'country' && scope !== 'province' && scope !== 'city') fail('BAD_INTENT', 'modifier.scope 无效');
                    if (scope !== 'world' && !CITY_TOWN_KEYS.includes(key))
                        fail('BAD_INTENT', scope + ' 作用域当前仅支持城镇尺度键（town.density/blockLength/blockDepth/storeys/coverage/lotFront），拒绝写入无消费点的修正器 ' + key);
                    let scopeId: string | undefined;
                    if (scope !== 'world') {
                        if (typeof intent['scopeId'] !== 'string' || !intent['scopeId'] || intent['scopeId'].length > 96) fail('BAD_INTENT', scope + ' 作用域修正器需要 1–96 字符的 scopeId');
                        scopeId = intent['scopeId'];
                    }
                    const yearOf = (raw: unknown, name: string): number | undefined => {
                        if (raw === undefined) return undefined;
                        if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < -100000 || raw > 1000000) fail('BAD_INTENT', 'modifier.' + name + ' 需为整数年份');
                        return raw;
                    };
                    const fromYear = yearOf(intent['fromYear'], 'fromYear'), untilYear = yearOf(intent['untilYear'], 'untilYear');
                    if (fromYear !== undefined && untilYear !== undefined && fromYear > untilYear) fail('BAD_INTENT', 'modifier.fromYear 不能晚于 untilYear');
                    const rec: RuntimeModifier = { moduleKey: owner, id, modId: mod.id, key, mode, value: intent['value'], scope, ...(scopeId !== undefined ? { scopeId } : {}), ...(fromYear !== undefined ? { fromYear } : {}), ...(untilYear !== undefined ? { untilYear } : {}) };
                    if (at >= 0) list[at] = rec; else list.push(rec);
                } else fail('BAD_INTENT', 'modifier 仅支持 set/remove');
                if (list.length > 128) fail('MODIFIER_LIMIT', '运行时修正器合计超过 128 条');
                dirty.add('modifiers');
            } else if (target === 'registry') {
                need('register');
                const collection = typeof intent['collection'] === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(intent['collection']) ? intent['collection'] : fail('BAD_INTENT', 'registry 集合名无效');
                const id = typeof intent['id'] === 'string' && /^[a-z][a-z0-9._-]{0,63}$/.test(intent['id']) ? intent['id'] : fail('BAD_INTENT', 'registry 定义 id 无效');
                once('registry:' + collection + ':' + id);
                const registries = draft.registries ?? (draft.registries = {});
                const mine = registries[mod.id] ?? (registries[mod.id] = {});
                const bag = mine[collection] ?? (mine[collection] = {});
                if (intent.op === 'remove') {
                    if (!Object.hasOwn(bag, id)) fail('MISSING_REGISTRY', '要移除的公共注册定义不存在 ' + collection + '/' + id);
                    delete bag[id];
                } else if (intent.op === 'set' || intent.op === 'create') {
                    if (intent.op === 'create' && Object.hasOwn(bag, id)) fail('CONFLICT', '公共注册定义已存在 ' + collection + '/' + id);
                    if (!json(intent['value']) || sizeOf(intent['value']) > 2048) fail('INVALID_INTENT', '公共注册定义值必须为 ≤2 KiB 的 JSON 对象');
                    bag[id] = clone(intent['value']);
                } else fail('BAD_INTENT', 'registry 仅支持 set/create/remove');
                let total = 0;
                for (const collections of Object.values(registries)) for (const entries of Object.values(collections)) total += Object.keys(entries).length;
                if (total > 256) fail('REGISTRY_LIMIT', '公共注册定义合计超过 256 条');
                dirty.add('registry');
            } else if (target === 'terrain') {
                need('write');
                const id = typeof intent['id'] === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(intent['id']) ? intent['id'] : fail('BAD_INTENT', '地形补丁需要稳定 id');
                once('terrain:' + mod.id + ':' + id);
                const list = (draft.terrainPatches ?? []).slice();
                if (intent.op === 'remove') {
                    const at = list.findIndex((p) => ownsPatch(p) && p.id === id);
                    if (at < 0) fail('MISSING_PATCH', '要移除的地形补丁不存在 ' + id);
                    list.splice(at, 1);
                    draft.terrainPatches = list;
                } else if (intent.op === 'set') {
                    if (world['earthReference'] || world['terrainInput'] || world['creation']) fail('BAD_INTENT', '地形补丁仅适用于程序生成的世界');
                    if (!json(intent['patch'])) fail('BAD_INTENT', 'terrain 缺少 patch');
                    const p = intent['patch'];
                    const x = p['x'], y = p['y'], radius = p['radius'], delta = p['delta'];
                    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > 65535 || typeof y !== 'number' || !Number.isInteger(y) || y < 0 || y > 32767
                        || typeof radius !== 'number' || !Number.isInteger(radius) || radius < 1 || radius > 64 || typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > 3000) {
                        fail('INVALID_INTENT', '地形补丁参数无效');
                    }
                    if (typeof world['res'] === 'number' && (x >= world['res'] || y >= world['res'] / 2)) fail('INVALID_INTENT', '地形补丁中心超出地图网格');
                    const rest = list.filter((item) => !(ownsPatch(item) && item.id === id));
                    rest.push({ owner, id, x, y, radius, delta });
                    if (rest.length > 32) fail('CONFLICT', '地形补丁合计超过 32 条');
                    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
                        if (rest[i].x === rest[j].x && rest[i].y === rest[j].y && rest[i].radius === rest[j].radius) fail('CONFLICT', '地形补丁位置与半径重复');
                    }
                    draft.terrainPatches = rest;
                } else fail('BAD_INTENT', 'terrain 仅支持 set/remove');
                dirty.add('terrain');
            } else if (target === 'entity') {
                need('write');
                const collection = typeof intent['collection'] === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(intent['collection']) ? intent['collection'] : fail('BAD_INTENT', 'entity 集合名无效');
                const id = typeof intent['id'] === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(intent['id']) ? intent['id'] : fail('BAD_INTENT', 'entity 标识无效');
                const key = 'entity:' + collection + ':' + id;
                once(key);
                const bag = moduleState.entities[collection] ?? {};
                moduleState.entities[collection] = bag;
                if (intent.op === 'remove') {
                    if (!Object.hasOwn(bag, id)) fail('MISSING_ENTITY', '要移除的实体不存在 ' + collection + '/' + id);
                    delete bag[id];
                } else if (intent.op === 'set' || intent.op === 'create') {
                    if (intent.op === 'create' && Object.hasOwn(bag, id)) fail('CONFLICT', '实体已存在 ' + collection + '/' + id);
                    if (!json(intent['value']) || sizeOf(intent['value']) > 2048) fail('INVALID_INTENT', '实体值无效或超过 2 KiB');
                    bag[id] = clone(intent['value']);
                } else fail('BAD_INTENT', 'entity 不支持 ' + intent.op);
                const count = Object.values(moduleState.entities).reduce((n, b) => n + Object.keys(b).length, 0);
                if (count > LIM['MAX_ENTITIES']) fail('ENTITY_LIMIT', '实体总数超过 ' + LIM['MAX_ENTITIES']);
                dirty.add('entities');
            }
        }
        if (output['state'] !== undefined) {
            moduleState.state = clone(output['state'] as Json);
            dirty.add('state');
        }
        if (output['panel'] !== undefined) moduleState.panel = output['panel'] as Panel;
        if (output['subscriptions'] !== undefined) {
            need('read');
            if (!decl.phases.includes('event.handle')) fail('PHASE', '订阅需要声明 event.handle');
            moduleState.subs = (output['subscriptions'] as string[]).slice(); dirty.add('subscriptions'); }
        if ((dirty.has('programs') || dirty.has('rules') || dirty.has('modifiers')) && S.Config?.toCfg && json(world['a']) && world['a']['radius'] !== undefined) {
            try { S.Config.toCfg({ ...world, modRuntime: draft }); }
            catch (e) { fail('INVALID_INTENT', e instanceof Error ? e.message : '修正值无效'); }
        }
        draft.revision = current.revision + 1;
        world.modRuntime = draft;
        return { revision: draft.revision, dirty: Array.from(dirty) };
    }

    // ---- explicit run ----
    type RunOptions = { world: WorldState; mod: Mod; moduleId: string; phase: string; action?: string; tick?: number; view?: Json | null; inputs?: Json; event?: RuntimeEvent | null };
    const queues = new Map<string, Promise<unknown>>();
    function serial<T>(key: string, task: () => Promise<T>): Promise<T> {
        const previous = queues.get(key) ?? Promise.resolve();
        const next = previous.then(task, task);
        const tail = next.then(() => undefined, () => undefined);
        queues.set(key, tail);
        void tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
        return next;
    }
    async function run(options: RunOptions): Promise<{ revision: number; dirty: string[]; output: Json; panel?: Panel }> {
        await ready();
        const { world, mod, moduleId, phase } = options;
        const decl = moduleOf(mod, moduleId);
        if (phase === 'state.migrate' || !decl.phases.includes(phase)) fail('PHASE', modKey(mod, moduleId) + ' 未声明阶段 ' + phase);
        if (phase === 'tick' && (typeof options.tick !== 'number' || !Number.isInteger(options.tick) || options.tick < 1)) fail('BAD_TICK', 'tick 必须为显式正整数');
        const bytes = storedFiles(mod).get(decl.file) ?? API.moduleBytes(mod, decl.id);
        if (!bytes || bytes.length !== decl.bytes || await API.sha256(bytes) !== decl.sha256) fail('DIGEST_MISMATCH', modKey(mod, moduleId) + ' 模块字节与摘要不匹配');
        const key = localKey(world);
    const outcome = await serial(key, async () => {
            const ov = overlayOf(world);
            const granted = new Set<string>();
            for (const p of decl.permissions) if (await hasGrant(world, mod, moduleId, p)) granted.add(p);
        if (phase === 'tick' && !granted.has('advance')) fail('PERMISSION', modKey(mod, moduleId) + ' 缺少 advance 授权');
        if (phase === 'event.handle' && !granted.has('read')) fail('PERMISSION', modKey(mod, moduleId) + ' 处理事件需要 read 授权');
        if (phase === 'event.handle' && !json(options.event)) fail('BAD_OUTPUT', 'event.handle 需要事件负载');
            if (options.action !== undefined && !granted.has('interact')) fail('PERMISSION', modKey(mod, moduleId) + ' 缺少 interact 授权');
            if (options.action !== undefined) {
                const declaredActions = ov.modules[modKey(mod, decl.id)]?.panel?.actions ?? [];
                if (!declaredActions.some((a) => a.id === options.action)) fail('UNDECLARED_ACTION', '动作未在模块已提交面板中声明 ' + options.action);
            }
            const cleanInputs: Json = {};
            if (options.inputs !== undefined) {
                if (options.action === undefined) fail('BAD_INPUTS', 'inputs 必须与已声明动作一起使用');
                if (!json(options.inputs)) fail('INVALID_INPUT', 'inputs 必须为对象');
                const declaredFields = ov.modules[modKey(mod, decl.id)]?.panel?.fields ?? [];
                const byId = new Map(declaredFields.map((f) => [f.id, f]));
                for (const [name, value] of Object.entries(options.inputs)) {
                    const field = byId.get(name);
                    if (!field) fail('INVALID_INPUT', '输入字段未在面板中声明 ' + name);
                    if (field.type === 'number') {
                        if (typeof value !== 'number' || !Number.isFinite(value)) fail('INVALID_INPUT', '输入需要有限数值 ' + name);
                    } else if (field.type === 'text') {
                        if (typeof value !== 'string' || value.length > 200) fail('INVALID_INPUT', '输入文本无效（≤200 字符） ' + name);
                    } else if (typeof value !== 'string' || !(field.options ?? []).includes(value)) {
                        fail('INVALID_INPUT', '输入选择项无效 ' + name);
                    }
                    cleanInputs[name] = value;
                }
            }
            const response = await runWorkerJob(bytes, {
                apiVersion: API.HOST_API, abi: API.ABI, modId: mod.id, modVersion: mod.version, moduleId, moduleDigest: decl.sha256,
        phase, action: options.action ?? null, inputs: cleanInputs, tick: options.tick ?? null, event: options.event ?? null, worldId: ov.worldId, baseRevision: ov.revision,
                world: snapshot(world, granted.has('read'), options.view ?? null),
                state: clone(ov.modules[modKey(mod, decl.id)]?.state ?? {}),
                entities: ownEntities(world, mod, decl.id),
            }, LIM['RUN_TIMEOUT_MS']);
            const output = validateOutput(response, decl, granted.has('persist'));
            if (output['panel'] !== undefined && !granted.has('render')) fail('PERMISSION', modKey(mod, moduleId) + ' 缺少 render 授权，拒绝保存面板');
            if (phase === 'tick' && typeof options.tick === 'number' && options.tick <= (ov.modules[modKey(mod, decl.id)]?.tick ?? 0)) fail('STALE_TICK', 'tick 必须递增');
        if (world.modRuntime !== undefined) {
            try { await pushBackup(world, '自动 · 运行前 ' + phase); } catch { /* 自动备份不阻塞正常提交 */ }
        }
        const valid = await Promise.all([...granted].map(p => permissionExists(grantKey(key, mod, decl, p))));
        if (valid.includes(false)) fail('PERMISSION', '运行期间已撤销权限');
        if (key !== localKey(world) || (world.modRuntime && world.modRuntime !== ov)) fail('STALE_REVISION', '运行期间世界已变化');
        const beforeEventIds = new Set((ov.events ?? []).map((e) => e.id));
        const committed = applyOutput(world, mod, decl, output, ov.revision, granted);
        const sealed = world.modRuntime as Overlay;
        const ms = sealed.modules[modKey(mod, decl.id)];
        if (phase === 'tick' && options.tick !== undefined) ms.tick = options.tick;
        const emitted = (sealed.events ?? []).filter((e) => !beforeEventIds.has(e.id));
        return { result: { revision: committed.revision, dirty: committed.dirty, output, ...(ms.panel ? { panel: ms.panel } : {}) }, emitted };
    });
    if (outcome.emitted.length) {
        try { await dispatchEvents(world, outcome.emitted, options.view ?? null); } catch { /* 事件派发失败不影响已提交事件 */ }
    }
    return outcome.result;
    }
    // ---- controlled event dispatch to subscribed modules (depth/loop bounded) ----
    type DispatchResult = { ran: string[]; failed: { key: string; code: string; message: string }[]; truncated: boolean };
    const pendingEvents = new Map<string, RuntimeEvent[]>();
    const dispatchingWorlds = new Set<string>();
    async function dispatchEvents(world: WorldState, events: RuntimeEvent[], view: Json | null = null): Promise<DispatchResult> {
        const wid = localKey(world);
        const queue = pendingEvents.get(wid) ?? [];
        queue.push(...events);
        pendingEvents.set(wid, queue);
        if (dispatchingWorlds.has(wid)) return { ran: [], failed: [], truncated: false };
        dispatchingWorlds.add(wid);
        const result: DispatchResult = { ran: [], failed: [], truncated: false };
        const MAX_DELIVERIES = 64;
        let deliveries = 0;
        try {
            outer: while (true) {
                const current = pendingEvents.get(wid) ?? [];
                if (!current.length) break;
                const ev = current.shift() as RuntimeEvent;
                const ov = overlayOf(world);
                for (const [key, ms] of Object.entries(ov.modules)) {
                    if (!ms.subs || !ms.subs.some((p) => p === '*' || p === ev.type)) continue;
                    if (deliveries >= MAX_DELIVERIES) { result.truncated = true; break outer; }
                    const cut = key.lastIndexOf('#');
                    const pkg = cut > 0 ? stores.packages.get(key.slice(0, cut)) : undefined;
                    const moduleId = cut > 0 ? key.slice(cut + 1) : '';
                    const decl = pkg?.mod.logic?.find((d) => d.id === moduleId);
                    if (!pkg || !decl || decl.sha256 !== ms.digest || !decl.phases.includes('event.handle') || !decl.permissions.includes('read')) {
                        result.failed.push({ key, code: 'UNSUPPORTED', message: '订阅者缺少匹配模块、read 权限声明或 event.handle 阶段' });
                        continue;
                    }
                    deliveries++;
                    try {
                        await run({ world, mod: pkg.mod, moduleId, phase: 'event.handle', view, event: ev });
                        result.ran.push(key + ' ← ' + ev.type);
                    } catch (e) {
                        result.failed.push({ key, code: e instanceof HostError ? e.code : 'ERROR', message: e instanceof Error ? e.message : String(e) });
                    }
                }
            }
        } finally {
            dispatchingWorlds.delete(wid);
            pendingEvents.delete(wid);
        }
        return result;
    }
    // ---- persistent runtime backups / rollback ----
    const MAX_BACKUPS = 8;
    const MAX_BACKUP_BYTES = 8_000_000;
    let eventSeq = 0;
    function backupMeta(rec: BackupRecord): BackupSummary {
        return { id: rec.id, label: rec.label, at: rec.at, revision: rec.revision, digest: rec.digest, bytes: sizeOf(rec.runtime) };
    }
    async function mutateBackups(k: string, update: (list: BackupRecord[]) => void) {
        if (stores instanceof IdbStores) { await stores.readBackups(k, update); return; }
        const list = (stores.backups.get(k) ?? []).slice();
        update(list);
        await stores.saveBackups(k, list);
    }
    async function readBackups(k: string) {
        return stores instanceof IdbStores ? stores.readBackups(k) : stores.backups.get(k) ?? [];
    }
    function pushBackup(world: WorldState, label: string): Promise<BackupSummary> {
        return serial('backup:' + localKey(world), () => writeBackup(world, label));
    }
    async function writeBackup(world: WorldState, label: string): Promise<BackupSummary> {
        const ov = overlayOf(world);
        const bytes = sizeOf(ov);
        if (bytes > MAX_BACKUP_BYTES) fail('BACKUP_TOO_LARGE', '运行时状态超过 8 MB，无法创建备份');

        const rec: BackupRecord = { id: 'bk-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-'), label: label.slice(0, 60), at: Date.now(), revision: ov.revision, digest: API.digestBytes(ov), runtime: clone(ov) };
        await mutateBackups(localKey(world), list => {
            list.unshift(rec);
            if (list.length > MAX_BACKUPS) {
                let autoAt = -1;
                for (let i = list.length - 1; i >= 0; i--) if (list[i].label.startsWith('自动 · ')) { autoAt = i; break; }
                if (autoAt === 0 && label === '自动 · 恢复前') fail('BACKUP_FULL', '手动备份已满，请先导出或移除一份备份再恢复');
                if (autoAt >= 0) list.splice(autoAt, 1); else list.length = MAX_BACKUPS;
            }
        });
        return backupMeta(rec);
    }
    async function backupRuntime(world: WorldState, label = '手动备份'): Promise<BackupSummary> {
        await ready();
        if (typeof label !== 'string' || !label.trim() || label.length > 60) fail('BAD_LABEL', '备份标签需为 1–60 字符');
        return pushBackup(world, label.trim());
    }
    async function listBackups(world: WorldState): Promise<BackupSummary[]> {
        await ready();
        return (await readBackups(localKey(world))).map(backupMeta);
    }
    async function restoreBackup(world: WorldState, id: string): Promise<BackupSummary> {
        await ready();
        const wid = localKey(world);
        const list = await readBackups(wid);
        const rec = list.find((x) => x.id === id) ?? fail('BACKUP_MISSING', '找不到该运行时备份');
        if (rec.digest !== API.digestBytes(rec.runtime)) fail('CORRUPT_RUNTIME', '备份摘要不匹配');
        const target = { ...world };
        delete target.modRuntime;
        await runtimeImport(target, { format: 1, runtime: rec.runtime });
        const previous = world.modRuntime;
        if (previous !== undefined) await pushBackup(world, '自动 · 恢复前');
        if (world.modRuntime !== previous) fail('STALE_REVISION', '备份期间世界已变化');
        world.modRuntime = target.modRuntime!;
        return backupMeta(rec);
    }
    async function deleteBackup(world: WorldState, id: string): Promise<{ deleted: string }> {
        await ready();
        const wid = localKey(world);
        return serial('backup:' + wid, () => removeBackup(wid, id));
    }
    async function removeBackup(wid: string, id: string) {
        await mutateBackups(wid, list => {
        const at = list.findIndex((x) => x.id === id);
        if (at < 0) fail('BACKUP_MISSING', '找不到该运行时备份');
        list.splice(at, 1);
        });
        return { deleted: id };
    }
    function listEvents(world: WorldState): RuntimeEvent[] {
        return clone(overlayOf(world).events ?? []);
    }
    function listModifiers(world: WorldState): RuntimeModifier[] {
        return clone(overlayOf(world).modifiers ?? []);
    }
    function checkpoint(world: WorldState): Json {
        const ov = overlayOf(world);
        return { format: 1, worldId: ov.worldId, revision: ov.revision, modules: Object.fromEntries(Object.entries(ov.modules).map(([k, v]) => [k, { digest: v.digest, stateSchema: v.stateSchema, tick: v.tick }])) };
    }
    function exportCheckpoint(world: WorldState, moduleKey: string): Json {
        const ov = overlayOf(world);
        const ms = ov.modules[moduleKey];
        if (!ms) fail('CHECKPOINT_MISSING', '没有该模块的已提交状态 ' + moduleKey);
        const payload: Json = { format: 1, worldId: ov.worldId, moduleKey, revision: ov.revision, digest: ms.digest, stateSchema: ms.stateSchema, tick: ms.tick, state: clone(ms.state), entities: clone(ms.entities) };
        return { ...payload, checksum: API.digestBytes(payload) };
    }
    async function importCheckpoint(world: WorldState, mod: Mod, moduleId: string, raw: unknown): Promise<{ revision: number; tick: number }> {
        if (!json(raw) || raw['format'] !== 1) fail('CHECKPOINT_INVALID', '检查点格式无效');
        const decl = moduleOf(mod, moduleId);
        const allowed = ['format', 'worldId', 'moduleKey', 'revision', 'digest', 'stateSchema', 'tick', 'state', 'entities', 'checksum'];
        for (const k of Object.keys(raw)) if (!allowed.includes(k)) fail('CHECKPOINT_INVALID', '检查点含未知字段 ' + k);
        const checksum = raw['checksum'];
        const payload: Json = {};
        for (const k of allowed) if (k !== 'checksum' && raw[k] !== undefined) payload[k] = raw[k];
        if (typeof checksum !== 'string' || checksum !== API.digestBytes(payload)) fail('CHECKPOINT_INVALID', '检查点校验和不匹配');
        const ov = overlayOf(world);
        const key = modKey(mod, moduleId);
        if (payload['worldId'] !== ov.worldId || payload['moduleKey'] !== key) fail('WRONG_WORLD', '检查点属于其他世界或模块');
        if (payload['digest'] !== decl.sha256) fail('STATE_VERSION', '检查点模块摘要与当前模块不符');
        if (payload['stateSchema'] !== decl.stateSchema) fail('STATE_VERSION', '检查点状态版本不匹配，需要显式迁移');
        if (typeof payload['revision'] !== 'number' || !Number.isInteger(payload['revision']) || payload['revision'] < 0) fail('CHECKPOINT_INVALID', '检查点修订号无效');
        if (typeof payload['tick'] !== 'number' || !Number.isInteger(payload['tick']) || payload['tick'] < 0) fail('CHECKPOINT_INVALID', '检查点 tick 无效');
        if (!json(payload['state']) || sizeOf(payload['state']) > LIM['MAX_STATE_BYTES']) fail('CHECKPOINT_INVALID', '检查点状态无效或超限');
        if (!json(payload['entities'])) fail('CHECKPOINT_INVALID', '检查点实体无效');
        const entities: Record<string, Record<string, Json>> = {};
        let count = 0;
        for (const [collection, bag] of Object.entries(payload['entities'])) {
            if (!/^[a-z][a-z0-9-]{0,31}$/.test(collection) || !json(bag)) fail('CHECKPOINT_INVALID', '实体集合无效');
            const out: Record<string, Json> = {};
            for (const [id, value] of Object.entries(bag)) {
                if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(id) || !json(value) || sizeOf(value) > 2048) fail('CHECKPOINT_INVALID', '实体无效或超限');
                out[id] = clone(value); count++;
            }
            entities[collection] = out;
        }
        if (count > LIM['MAX_ENTITIES']) fail('ENTITY_LIMIT', '检查点实体超过上限');
        const draft = clone(ov);
        const previous = draft.modules[key];
        draft.modules[key] = { ...(previous ?? {}), digest: decl.sha256, stateSchema: decl.stateSchema, state: clone(payload['state']), entities, tick: payload['tick'], ...(previous?.panel ? { panel: previous.panel } : {}) };
        draft.revision = ov.revision + 1;
        world.modRuntime = draft;
        return { revision: draft.revision, tick: payload['tick'] };
    }
    function runtimeExport(world: WorldState): Json {
        return { format: 1, runtime: clone(overlayOf(world)) };
    }
    function recordError(rt: { modifiers?: unknown; events?: unknown }): string | null {
        for (const [items, check] of [[rt.modifiers, modifierShapeError], [rt.events, eventShapeError]] as const) {
            if (items === undefined) continue;
            if (!Array.isArray(items) || items.length > 128) return '修正器或事件列表无效';
            const seen = new Set<string>();
            for (const item of items) {
                const issue = check(item);
                if (issue) return issue;
                const key = JSON.stringify([item.moduleKey ?? item.modId, item.id]);
                if (seen.has(key)) return '重复记录 ' + key;
                seen.add(key);
            }
        }
        return null;
    }
    async function runtimeImport(world: WorldState, payload: unknown): Promise<{ revision: number; modules: number }> {
        if (!json(payload) || payload['format'] !== 1 || !json(payload['runtime'])) fail('CORRUPT_RUNTIME', '运行时导出格式无效');
        const rt = payload['runtime'];
        if (rt['format'] !== 1 || typeof rt['revision'] !== 'number' || !Number.isInteger(rt['revision']) || rt['revision'] < 0 || !json(rt['modules']) || !json(rt['rules'])
            || !Array.isArray(rt['libraries']) || !Array.isArray(rt['periods']) || !Array.isArray(rt['regions']) || !Array.isArray(rt['metrics'])
            || (rt['bindings'] !== undefined && !Array.isArray(rt['bindings'])) || (rt['autoRuns'] !== undefined && !json(rt['autoRuns']))
            || (rt['terrainPatches'] !== undefined && !Array.isArray(rt['terrainPatches'])) || (rt['registries'] !== undefined && !json(rt['registries'])) || (rt['modifiers'] !== undefined && !Array.isArray(rt['modifiers'])) || (rt['events'] !== undefined && !Array.isArray(rt['events']))) {
            fail('CORRUPT_RUNTIME', '运行时导出结构无效');
        }
        for (const [key, value] of Object.entries(rt['rules'])) {
            const spec = M.describe(key);
            if (spec?.scope !== 'simulation' || typeof value !== 'string' || !spec.validate(value)) fail('CORRUPT_RUNTIME', '无效运行时规则 ' + key);
        }
        for (const b of Array.isArray(rt['bindings']) ? rt['bindings'] : []) {
            if (!json(b) || ![b['modId'], b['modVersion'], b['moduleId']].every(v => typeof v === 'string' && v.length > 0)
                || typeof b['digest'] !== 'string' || !/^[a-f0-9]{64}$/.test(b['digest'])) fail('CORRUPT_RUNTIME', '模块绑定无效');
        }
        if (Array.isArray(rt['terrainPatches']) && rt['terrainPatches'].length) {
            if (world['earthReference'] || world['terrainInput'] || world['creation'] || rt['terrainPatches'].length > 32) fail('CORRUPT_RUNTIME', '该世界无法应用地形补丁');
            const positions = new Set<string>();
            for (const patch of rt['terrainPatches']) {
                if (!json(patch) || typeof patch['owner'] !== 'string' || typeof patch['id'] !== 'string') fail('CORRUPT_RUNTIME', '地形补丁缺少来源');
                const { x, y, radius, delta } = patch;
                if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > 65535 ||
                    typeof y !== 'number' || !Number.isInteger(y) || y < 0 || y > 32767 ||
                    (typeof world['res'] === 'number' && (x >= world['res'] || y >= world['res'] / 2)) ||
                    typeof radius !== 'number' || !Number.isInteger(radius) || radius < 1 || radius > 64 ||
                    typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > 3000) fail('CORRUPT_RUNTIME', '地形补丁参数无效');
                const pos = [x,y,radius].join(',');
                if (positions.has(pos)) fail('CORRUPT_RUNTIME', '重复的地形补丁');
                positions.add(pos);
            }
        }
        if (rt['programs'] !== undefined) {
            try {
                for (const program of M.programs(rt['programs'])) if (((program.key==='terrain.delta'||program.key==='geology.rotation') && (world['earthReference']||world['terrainInput']||world['creation'])) || !Object.hasOwn(rt['modules'],program.owner)) fail('CORRUPT_RUNTIME','公式缺少所属模块');
            } catch { fail('CORRUPT_RUNTIME','公式无效或缺少所属模块'); }
        }
        const issue = recordError(rt);
        if (issue) fail('CORRUPT_RUNTIME', issue);
        for (const value of Object.values(rt['modules'])) {
            if (!json(value) || typeof value['digest'] !== 'string' || !/^[a-f0-9]{64}$/.test(value['digest']) || typeof value['stateSchema'] !== 'number' || !Number.isSafeInteger(value['stateSchema']) || value['stateSchema'] < 1 || typeof value['tick'] !== 'number' || !Number.isInteger(value['tick']) || value['tick'] < 0 || !json(value['state']) || !json(value['entities'])) {
                fail('CORRUPT_RUNTIME', '运行时导出的模块状态无效');
            }
        }
        if (rt['worldId'] !== worldId(world)) fail('WRONG_WORLD', '运行时导出属于其他世界');
        const current = overlayOf(world);
        if (world.modRuntime !== undefined && API.stable(current) !== API.stable(rt)) fail('CONFLICT', '目标世界已有扩展运行时，拒绝覆盖');
        const next = clone(payload['runtime'] as Overlay);
        if (S.Config?.toCfg && json(world['a']) && world['a']['radius'] !== undefined) {
            try { S.Config.toCfg({ ...world, modRuntime: next }); }
            catch (e) { fail('CORRUPT_RUNTIME', e instanceof Error ? e.message : '导入配置无效'); }
        }
        world.modRuntime = next;
        return { revision: (world.modRuntime as Overlay).revision, modules: Object.keys((world.modRuntime as Overlay).modules).length };
    }
    // Explicit state migration across module versions/schemas: only the new module's declared state.migrate phase runs.
    // It receives the old state as input and may return only a new state object; intents/panel are rejected.
    async function migrateModule(world: WorldState, fromMod: Mod, toMod: Mod, moduleId: string): Promise<{ revision: number; fromStateSchema: number; toStateSchema: number }> {
        await ready();
        if (fromMod.id !== toMod.id) fail('STATE_VERSION', '不能跨模组迁移状态');
        const fromDecl = moduleOf(fromMod, moduleId), toDecl = moduleOf(toMod, moduleId);
        if (fromDecl.stateSchema === toDecl.stateSchema) fail('NO_MIGRATION', '状态版本相同，无需迁移');
        if (!toDecl.phases.includes('state.migrate')) fail('PHASE', '新模块未声明 state.migrate 阶段');
        const ov = overlayOf(world);
        const oldKey = modKey(fromMod, moduleId), newKey = modKey(toMod, moduleId);
        const old = ov.modules[oldKey];
        if (!old) fail('CHECKPOINT_MISSING', '没有可迁移的旧状态 ' + oldKey);
        if (old.digest !== fromDecl.sha256 || old.stateSchema !== fromDecl.stateSchema) fail('STATE_VERSION', '旧状态摘要与 fromMod 不符');
        const bytes = storedFiles(toMod).get(toDecl.file) ?? API.moduleBytes(toMod, toDecl.id);
        if (!bytes || bytes.length !== toDecl.bytes || await API.sha256(bytes) !== toDecl.sha256) fail('DIGEST_MISMATCH', modKey(toMod, moduleId) + ' 模块字节与摘要不匹配');
        if (!(await hasGrant(world, toMod, moduleId, 'persist'))) fail('PERMISSION', modKey(toMod, moduleId) + ' 迁移需要对新模块授予 persist 授权');
        const response = await runWorkerJob(bytes, {
            apiVersion: API.HOST_API, abi: API.ABI, modId: toMod.id, modVersion: toMod.version, moduleId, moduleDigest: toDecl.sha256,
            phase: 'state.migrate', action: null, inputs: {}, tick: null, worldId: ov.worldId, baseRevision: ov.revision, world: null,
            state: clone(old.state), entities: clone(old.entities), fromStateSchema: old.stateSchema, toStateSchema: toDecl.stateSchema,
        }, LIM['RUN_TIMEOUT_MS']);
        const output = validateOutput(response, toDecl, true);
        if ((Array.isArray(output['intents']) && output['intents'].length > 0) || output['panel'] !== undefined) fail('BAD_OUTPUT', '迁移阶段只允许返回 state');
        if (!json(output['state'])) fail('BAD_STATE', '迁移输出缺少 state');
        const draft = clone(ov);
        if (!await permissionExists(grantKey(localKey(world), toMod, toDecl, 'persist'))) fail('PERMISSION', '迁移权限已撤销');
        if (overlayOf(world).revision !== ov.revision || world.modRuntime !== ov) fail('STALE_REVISION', '迁移期间世界已变化');
        if (newKey !== oldKey && draft.modules[newKey]) fail('CONFLICT', '迁移目标已有状态');
        const previousNew = draft.modules[newKey];
        draft.modules[newKey] = { ...(previousNew ?? {}), digest: toDecl.sha256, stateSchema: toDecl.stateSchema, state: clone(output['state']), entities: clone(old.entities), tick: old.tick, ...(old.panel ? { panel: old.panel } : {}) };
        if (oldKey !== newKey) {
            delete draft.modules[oldKey];
            for (const p of draft.programs ?? []) if (p.owner === oldKey) p.owner = newKey;
            for (const item of [...(draft.modifiers ?? []), ...draft.metrics]) if (item.moduleKey === oldKey) item.moduleKey = newKey;
            for (const patch of draft.terrainPatches ?? []) if (patch.owner === oldKey) patch.owner = newKey;
            draft.bindings = (draft.bindings ?? []).filter(b => b.modId !== fromMod.id || b.modVersion !== fromMod.version || b.moduleId !== moduleId);
        }
        draft.revision = ov.revision + 1;
        world.modRuntime = draft;
        return { revision: draft.revision, fromStateSchema: old.stateSchema, toStateSchema: toDecl.stateSchema };
    }
    async function bindModule(world: WorldState, mod: Mod, moduleId: string): Promise<void> {
        const decl = moduleOf(mod, moduleId);
        const ov = overlayOf(world);
        const bindings = (ov.bindings ?? []).filter((b) => !(b.modId === mod.id && b.modVersion === mod.version && b.moduleId === moduleId));
        bindings.push({ modId: mod.id, modVersion: mod.version, moduleId, digest: decl.sha256 });
        const draft = clone(ov);
        draft.bindings = bindings;
        draft.revision = ov.revision + 1;
        world.modRuntime = draft;
    }
    async function unbindModule(world: WorldState, mod: Mod, moduleId: string): Promise<void> {
        const ov = overlayOf(world);
        const draft = clone(ov);
        draft.bindings = (ov.bindings ?? []).filter((b) => !(b.modId === mod.id && b.modVersion === mod.version && b.moduleId === moduleId));
        draft.revision = ov.revision + 1;
        world.modRuntime = draft;
    }
    async function runAuto(world: WorldState, phase: string, view?: Json | null): Promise<{ ran: string[]; skipped: { key: string; reason: string }[]; failed: { key: string; code: string; message: string }[]; dirty: string[] }> {
        await ready();
        if (phase === 'tick') fail('BAD_PHASE', 'tick 只能由用户显式触发，自动阶段拒绝');
        return serial('auto:' + localKey(world), async () => {
            const result = { ran: [] as string[], skipped: [] as { key: string; reason: string }[], failed: [] as { key: string; code: string; message: string }[], dirty: [] as string[] };
            const bindingList = overlayOf(world).bindings ?? [];
            for (const binding of bindingList) {
                const key = binding.modId + '@' + binding.modVersion + '#' + binding.moduleId;
                const doneKey = key + '|' + phase;
                if ((overlayOf(world).autoRuns ?? {})[doneKey]) { result.skipped.push({ key, reason: 'ALREADY_RAN' }); continue; }
                const pkg = stores.packages.get(binding.modId + '@' + binding.modVersion);
                if (!pkg) { result.skipped.push({ key, reason: 'MISSING_PACKAGE' }); continue; }
                const decl = pkg.mod.logic?.find((lg) => lg.id === binding.moduleId);
                if (!decl || decl.sha256 !== binding.digest) { result.skipped.push({ key, reason: 'DIGEST_CHANGED' }); continue; }
                if (!decl.phases.includes(phase)) continue;
                let granted = true;
                for (const permission of decl.permissions) if (!(await hasGrant(world, pkg.mod, decl.id, permission))) { granted = false; break; }
                if (!granted) { result.skipped.push({ key, reason: 'PERMISSION' }); continue; }
                try {
                    const runResult = await run({ world, mod: pkg.mod, moduleId: decl.id, phase, view: view ?? null });
                    const after = overlayOf(world);
                    const draft = clone(after);
                    draft.autoRuns = { ...(draft.autoRuns ?? {}), [doneKey]: true };
                    world.modRuntime = draft;
                    result.ran.push(key);
                    for (const d of runResult.dirty) if (!result.dirty.includes(d)) result.dirty.push(d);
                } catch (e) {
                    result.failed.push({ key, code: e instanceof HostError ? e.code : 'ERROR', message: e instanceof Error ? e.message : String(e) });
                }
            }
            return result;
        });
    }

    type RuntimeIssue = { code: string; module?: string; message: string };
    async function diagnose(world: WorldState): Promise<{ ok: boolean; issues: RuntimeIssue[]; summary: { revision: number; modules: number; bound: number; patches: number; registries: number } | null }> {
        await ready();
        const issues: RuntimeIssue[] = [];
        let ov: Overlay;
        try { ov = overlayOf(world); } catch (e) {
            return { ok: false, issues: [{ code: e instanceof HostError ? e.code : 'CORRUPT_RUNTIME', message: e instanceof Error ? e.message : String(e) }], summary: null };
        }
        const issue = recordError(ov);
        if (issue) issues.push({ code: 'CORRUPT_RUNTIME', message: issue });
        for (const [key, value] of Object.entries(ov.rules)) {
            const spec = M.describe(key);
            if (!spec || typeof value !== 'string' || !spec.validate(value)) issues.push({ code: 'INVALID_RULE', message: '运行时规则无效或未知 ' + key });
        }
        for (const binding of ov.bindings ?? []) {
            const moduleKey = binding.modId + '@' + binding.modVersion + '#' + binding.moduleId;
            const pkg = stores.packages.get(binding.modId + '@' + binding.modVersion);
            if (!pkg) { issues.push({ code: 'MISSING_PACKAGE', module: moduleKey, message: '绑定的逻辑包未安装' }); continue; }
            const decl = pkg.mod.logic?.find((d) => d.id === binding.moduleId);
            if (!decl) { issues.push({ code: 'MODULE_MISSING', module: moduleKey, message: '绑定的模块声明不存在' }); continue; }
            if (decl.sha256 !== binding.digest) issues.push({ code: 'DIGEST_CHANGED', module: moduleKey, message: '绑定摘要与当前模块不符，需要重新绑定与授权' });
            for (const permission of decl.permissions) if (!(await hasGrant(world, pkg.mod, decl.id, permission))) issues.push({ code: 'PERMISSION', module: moduleKey, message: '缺少授权 ' + permission });
        }
        for (const [key, state] of Object.entries(ov.modules)) {
            const cut = key.lastIndexOf('#');
            const pkgKey = cut > 0 ? key.slice(0, cut) : key, moduleId = cut > 0 ? key.slice(cut + 1) : '';
            const pkg = stores.packages.get(pkgKey);
            if (!pkg) { issues.push({ code: 'MISSING_PACKAGE_STATE', module: key, message: '存在独立状态但对应逻辑包未安装' }); continue; }
            const decl = pkg.mod.logic?.find((d) => d.id === moduleId);
            if (!decl) { issues.push({ code: 'MODULE_MISSING', module: key, message: '状态对应的模块声明不存在' }); continue; }
            if (decl.stateSchema !== state.stateSchema) issues.push({ code: 'STATE_VERSION', module: key, message: '状态版本不符，需要显式迁移' });
        }
        return { ok: issues.length === 0, issues, summary: { revision: ov.revision, modules: Object.keys(ov.modules).length, bound: (ov.bindings ?? []).length, patches: (ov.terrainPatches ?? []).length, registries: Object.keys(ov.registries ?? {}).length } };
    }
    type DerivedMetric = { modId: string; scope: string; labels: string[]; rows: { name: string; x?: number; y?: number; values: (number | null)[] }[]; error?: string };
    // Host-free evaluation of registered derived metrics against the caller's read-only view (never writes world state).
    function deriveMetrics(world: WorldState, view?: Json | null): DerivedMetric[] {
        const ov = overlayOf(world);
        const source: unknown = json(view) ? view : world;
        const result: DerivedMetric[] = [];
        for (const block of ov.metrics) {
            if (!Array.isArray(block.rows) || !block.rows.length) continue;
            const labels = block.rows.map((row) => typeof row['label'] === 'string' ? row['label'] : '指标').slice(0, 32);
            const pkg = { schema: 1, id: 'runtime.metric', name: block.modId, version: '1.0.0', gameVersions: ['9999.0.0.0'], scope: block.scope, system: block.rows };
            try {
                const rows = M.evaluate([pkg], source, 0).slice(0, 128).map((row) => ({ name: row.name, ...(typeof row.x === 'number' ? { x: row.x } : {}), ...(typeof row.y === 'number' ? { y: row.y } : {}), values: row.values.slice(0, 32) }));
                result.push({ modId: block.modId, scope: block.scope, labels, rows });
            } catch (e) {
                result.push({ modId: block.modId, scope: block.scope, labels, rows: [], error: e instanceof Error ? e.message : String(e) });
            }
        }
        return result;
    }

    Object.assign(G, {
        ModHost: Object.freeze({
            useMemoryStores, useIndexedDb, setWorkerFactory, worldId, localKey, grant, revoke, revokeAll, hasGrant, listGrants, libraryDatabase, preparePackage, stagePackages, installPackage, uninstallPackage, packages, storedFiles, overlayOf,
            run, runAuto, migrateModule, bindModule, unbindModule, checkpoint, exportCheckpoint, importCheckpoint, runtimeExport, runtimeImport, validateOutput, applyOutput, snapshot, deriveMetrics, ownEntities, diagnose, backupRuntime, listBackups, restoreBackup, deleteBackup, listEvents, listModifiers, HostError,
        }),
    });
})(globalThis);
