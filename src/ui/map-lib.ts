/* 固定地图模板库：管理内置地球与导入的实测底图、图纸高度图及锁定种子程序地形模板。 */
interface MapLibAssetRef {
    hash: string;
    name: string;
    mime: string;
    byteLength: number;
}

interface MapLibHeightmapInput {
    version: number;
    kind: string;
    bitDepth: number;
    asset: MapLibAssetRef;
    source?: { asset: MapLibAssetRef; width: number; height: number };
    processing?: { method: string; sourceRect: { x0: number; y0: number; x1: number; y1: number } };
    width: number;
    height: number;
    projection: string;
    seaGray: number;
    minElevation: number;
    maxElevation: number;
    invert: boolean;
    intervention: number;
    protectCoast: boolean;
    protectIslands: boolean;
    protectLakes: boolean;
    regions: Array<{ x0: number; y0: number; x1: number; y1: number }>;
}

interface MapLibCustomEntry {
    on?: boolean;
    v?: Record<string, number>;
}

interface MapLibTemplate {
    id: string;
    name: string;
    label: string;
    desc: string;
    kind: 'surveyed' | 'heightmap' | 'procedural';
    builtin: boolean;
    hasAmericas?: boolean;
    created: number;
    updated: number;
    thumb: string;
    res: number;
    fixed: Record<string, string>;
    custom?: Record<string, MapLibCustomEntry>;
    climateCustom?: boolean;
    tempBias?: number;
    moisture?: number;
    surveyedAsset?: MapLibAssetRef;
    terrainInput?: MapLibHeightmapInput;
    terrainSeed?: number;
    tv?: number;
    sv?: number;
    cv?: number;
    terrainRoll?: number;
    rivers?: unknown[];
}

interface MapLibWorldState {
    a?: Record<string, string>;
    seed?: number;
    res?: number | null;
    tv?: number;
    sv?: number;
    cv?: number;
    rolls?: Record<string, number>;
    rivers?: unknown[];
    custom?: Record<string, MapLibCustomEntry>;
    climateCustom?: boolean;
    tempBias?: number;
    moisture?: number;
    earthReference?: boolean;
    mapTemplate?: string;
    mapTemplateMeta?: Partial<MapLibTemplate>;
    terrainInput?: MapLibHeightmapInput;
}

interface MapLibSavedWorld {
    name?: string;
    thumb?: string;
    builtin?: boolean;
    updated?: number;
    state?: MapLibWorldState;
}

interface MapLibSurveyedData {
    width: number;
    height: number;
    elev: Float32Array;
    outlineLakes: Uint8Array;
    plate: { plates: unknown[] };
}

interface MapLibConfigApi {
    GEO_KEYS: readonly string[];
    MAP_TEMPLATES: Record<string, Partial<MapLibTemplate>>;
    GRID_WIDTHS: number[];
    TERRAIN_V: number;
    TERRAIN_VERSIONS?: number[];
    SOIL_V: number;
    SOIL_VERSIONS?: number[];
    CLIMATE_V: number;
    CLIMATE_VERSIONS?: number[];
    CUSTOM: Record<string, unknown>;
    Q: Array<{ id: string; t: string; d: string; o: string[][] }>;
    optOf(q: { o: string[][] }, v: string): string[] | null;
    gridOf(st: MapLibWorldState): { W: number; H: number; km: number };
    toCfg(st: MapLibWorldState): Record<string, unknown>;
    validateRivers(list: unknown[]): unknown[];
    validateTemplateMeta(meta: unknown): MapLibTemplate | null;
    templateOf(st: MapLibWorldState | null | undefined): MapLibTemplate | null;
    usesSurveyed(st: MapLibWorldState | null | undefined): boolean;
    usesAmericas(st: MapLibWorldState | null | undefined): boolean;
    pinTemplateGeography<T>(st: T): T;
}

interface MapLibManagerOptions {
    mode?: 'upload' | 'manage';
    selectedId?: string;
    onSelect?: (tpl: MapLibTemplate | null) => void;
    onUseProcedural?: (tpl: MapLibTemplate) => void;
    onUseBlank?: (tpl: MapLibTemplate) => void;
    onPick?: (tpl: MapLibTemplate) => void;
}

interface MapLibShowOptions {
    selectedId?: string;
    allowPick?: boolean;
    onPick?: (tpl: MapLibTemplate) => void;
    onClose?: (info: { addedId: string | null; pickedId: string | null }) => void;
}

interface MapLibScope {
    Config: MapLibConfigApi;
    TerrainImport: {
        validateInput(v: unknown): MapLibHeightmapInput;
        grayElevation(gray: number, m: MapLibHeightmapInput): number;
        inlandLakes(mask: Uint8Array, w: number, h: number): Uint8Array;
        inspectPNG?(bytes: Uint8Array): { width: number; height: number; bitDepth: number; colorType: number; profiles: string[] };
        decodePixels?(rgba: Uint8Array | Uint16Array, input: unknown): { width: number; height: number; gray: Uint8Array | Uint16Array };
    };
    PngDecoder?: {
        rgba(bytes: Uint8Array): { width: number; height: number; bitDepth: number; data: Uint8Array | Uint16Array };
    };
    MapImport: {
        processFile(
            file: File,
            grid: { W: number; H: number },
            opts?: { method?: string; signal?: AbortSignal; onProgress?: (text: string) => void }
        ): Promise<{ input: MapLibHeightmapInput; gray: Uint8Array | Uint16Array; landFraction: number }>;
        prepare(input: MapLibHeightmapInput): Promise<{ width: number; height: number; gray: Uint8Array | Uint16Array }>;
    };
    WorldAssets: {
        put(file: File | Blob, expectedHash?: string): Promise<MapLibAssetRef>;
        get(hash: string): Promise<Blob>;
        digest(blob: Blob): Promise<string>;
    };
    WorldRepository?: {
        detectNative(): Promise<boolean>;
        assertWritable(): Promise<void>;
        strictNativeKV?(store: string, key: string): Promise<string | null>;
        nativeGetKV(store: string, key: string): Promise<string | null>;
        nativePutKV(store: string, key: string, value: string): Promise<boolean>;
    };
    WorldPackage: {
        packRaw(entries: Record<string, Uint8Array | [Uint8Array, { level: number }]>): Promise<Blob>;
        unpackRaw(file: Blob): Promise<Record<string, Uint8Array>>;
        decode(file: Blob, opts: { decodeEarth: (m: unknown, f: Record<string, Uint8Array>) => Promise<MapLibSurveyedData> }): Promise<{ earthReference?: MapLibSurveyedData }>;
        strToU8(s: string): Uint8Array;
        strFromU8(b: Uint8Array): string;
    };
    BuiltinEarth: {
        archive(bundled?: boolean): Promise<Blob>;
        load(bundled?: boolean): Promise<MapLibSurveyedData>;
        decode(manifest: unknown, files: Record<string, Uint8Array>): Promise<MapLibSurveyedData>;
    };
    WorldStore?: { list(): MapLibSavedWorld[]; isNative?(): boolean };
    LibDesk?: { open(kind: string): void };
    app?: { call(type: string, payload: Record<string, unknown>): Promise<{ data: Record<string, unknown> }> };
    MapLib?: unknown;
}

(function (G: typeof globalThis & MapLibScope) {
    'use strict';
    const $ = (id: string): HTMLElement | null => document.getElementById(id);
    const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    const esc = (s: unknown): string =>
        String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
    const CUS = 'planet-map-templates-custom-v1';
    const SEL = 'planet-map-templates-selection-v1';
    const NATIVE_STORE = 'world-store';
    const NATIVE_CUS_KEY = 'map-templates';
    const NATIVE_SEL_KEY = 'map-templates-selection';
    const BUILTIN_EARTH_THUMB = 'data/earth/earth-thumb.png';
    const MAX_THUMB_CHARS = 48 * 1024;
    const DATA_THUMB_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
    const HASH64_RE = /^[a-f0-9]{64}$/;
    const KIND_LABEL: Record<string, string> = { surveyed: '实测底图', heightmap: '图纸模板', procedural: '种子地形' };
    const EXT: Record<string, string> = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
        'image/bmp': 'bmp',
        'application/octet-stream': 'bin'
    };
    const IMAGE_RE = /\.(png|jpe?g|webp|bmp)$/i;
    const DEFAULT_FIXED: Record<string, string> = {
        north: 'ocean',
        south: 'separate',
        star: '1361',
        radius: '6371',
        day: '24',
        spin: 'pro',
        orbit: 'earth',
        moons: 'one',
        plates: 'earth',
        land: '0.29',
        structure: 'B',
        coast: 'B',
        interior: 'B',
        climate: 'A',
        lakes: 'B'
    };

    let useNative = false;
    let nativeCorrupt = false;
    let nativeCustomCache: MapLibTemplate[] = [];
    let nativeSelCache: string[] | null = null;
    let nativeCommittedCustom: MapLibTemplate[] = [];
    let nativeCommittedSel: string[] | null = null;
    let initPromise: Promise<void> | null = null;
    let nativeWriteChain: Promise<void> = Promise.resolve();

    function isPlainObj(v: unknown): v is Record<string, unknown> {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }
    function sanitizeThumb(raw: unknown): string {
        if (typeof raw !== 'string' || !raw) return '';
        if (raw === BUILTIN_EARTH_THUMB) return raw;
        if (raw.length <= MAX_THUMB_CHARS && DATA_THUMB_RE.test(raw)) return raw;
        return '';
    }
    function getStore<T>(key: string, fallback: T): T {
        try {
            const raw = localStorage.getItem(key);
            if (raw == null) return fallback;
            const parsed: unknown = JSON.parse(raw);
            return parsed == null ? fallback : (parsed as T);
        } catch {
            return fallback;
        }
    }
    function putStore(key: string, value: unknown, silent = false): boolean {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            if (silent) return false;
            throw new Error('本地存储空间不足，无法保存地图模板，请先删除部分模板后重试');
        }
    }
    function parseNormalizedList(raw: unknown): MapLibTemplate[] {
        if (!Array.isArray(raw)) return [];
        const out: MapLibTemplate[] = [];
        const seen = new Set(Object.keys(G.Config.MAP_TEMPLATES));
        for (const item of raw) {
            if (!isPlainObj(item)) continue;
            const tpl = normalizeTemplate({ ...(item as Partial<MapLibTemplate>), builtin: false });
            if (tpl && !seen.has(tpl.id)) {
                seen.add(tpl.id);
                out.push(tpl);
            }
        }
        return out;
    }
    function builtinList(): MapLibTemplate[] {
        const builtins: MapLibTemplate[] = [];
        for (const t of Object.values(G.Config.MAP_TEMPLATES)) {
            const norm = normalizeTemplate({ ...t, builtin: true });
            if (norm) builtins.push(norm);
        }
        return builtins;
    }
    function selectionFrom(all: MapLibTemplate[], stored: unknown): string[] {
        const ids = new Set(all.map(t => t.id));
        if (!Array.isArray(stored)) return all.map(t => t.id);
        const filtered = [...new Set(stored.filter((id): id is string => typeof id === 'string' && ids.has(id)))];
        if (!filtered.length && all.length) filtered.push(all[0].id);
        return filtered;
    }
    function syncNativeCacheToCommitted(): void {
        nativeCustomCache = clone(nativeCommittedCustom);
        nativeSelCache = nativeCommittedSel ? [...nativeCommittedSel] : null;
    }
    function runNativeMutation<T>(
        compute: (curCustom: MapLibTemplate[], curSel: string[] | null) => { result: T; nextCustom?: MapLibTemplate[]; nextSel?: string[] }
    ): Promise<T> {
        const repo = G.WorldRepository;
        if (!useNative || !repo) return Promise.reject(new Error('原生存储尚未就绪'));
        const task = nativeWriteChain.then(async () => {
            if (nativeCorrupt) throw new Error('原生地图模板清单损坏，已禁止覆写以保护原数据');
            const { result, nextCustom, nextSel } = compute(clone(nativeCommittedCustom), nativeCommittedSel ? [...nativeCommittedSel] : null);
            await repo.assertWritable();
            if (nextCustom !== undefined) {
                const ok = await repo.nativePutKV(NATIVE_STORE, NATIVE_CUS_KEY, JSON.stringify(nextCustom));
                if (!ok) throw new Error('写入原生地图模板清单失败');
            }
            if (nextSel !== undefined) {
                const ok = await repo.nativePutKV(NATIVE_STORE, NATIVE_SEL_KEY, JSON.stringify(nextSel));
                if (!ok) throw new Error('写入原生地图模板启用列表失败');
            }
            if (nextCustom !== undefined) nativeCommittedCustom = clone(nextCustom);
            if (nextSel !== undefined) nativeCommittedSel = [...nextSel];
            syncNativeCacheToCommitted();
            return result;
        });
        nativeWriteChain = task.then(() => undefined, () => undefined);
        return task;
    }
    async function init(): Promise<void> {
        if (initPromise) return initPromise;
        const job = (async () => {
            const repo = G.WorldRepository;
            const storeNative = G.WorldStore?.isNative?.();
            const native = storeNative === true || (storeNative === undefined && !!(repo && await repo.detectNative()));
            if (!native || !repo) {
                useNative = false;
                nativeCorrupt = false;
                return;
            }
            const readKV = repo.strictNativeKV ? repo.strictNativeKV : repo.nativeGetKV;
            const [rawCus, rawSel] = await Promise.all([
                readKV(NATIVE_STORE, NATIVE_CUS_KEY),
                readKV(NATIVE_STORE, NATIVE_SEL_KEY)
            ]);
            if (rawCus === '!kv-read-error' || rawSel === '!kv-read-error') {
                useNative = true;
                nativeCorrupt = true;
                throw new Error('读取原生地图模板清单失败');
            }
            let parsedCus: unknown = [];
            if (rawCus !== null) {
                try {
                    parsedCus = JSON.parse(rawCus);
                } catch {
                    useNative = true;
                    nativeCorrupt = true;
                    throw new Error('原生地图模板清单损坏，已暂停写入以保护原数据');
                }
                if (!Array.isArray(parsedCus)) {
                    useNative = true;
                    nativeCorrupt = true;
                    throw new Error('原生地图模板清单结构无效，已暂停写入以保护原数据');
                }
            }
            let parsedSel: unknown = null;
            if (rawSel !== null) {
                try {
                    parsedSel = JSON.parse(rawSel);
                } catch {
                    useNative = true;
                    nativeCorrupt = true;
                    throw new Error('原生地图模板启用列表损坏，已暂停写入以保护原数据');
                }
                if (!Array.isArray(parsedSel)) {
                    useNative = true;
                    nativeCorrupt = true;
                    throw new Error('原生地图模板启用列表结构无效，已暂停写入以保护原数据');
                }
            }
            nativeCorrupt = false;
            nativeCommittedCustom = parseNormalizedList(parsedCus);
            nativeCommittedSel = Array.isArray(parsedSel) ? parsedSel.filter((x): x is string => typeof x === 'string') : null;
            syncNativeCacheToCommitted();
            useNative = true;
            notifyChange();
        })();
        initPromise = job;
        job.catch(() => { if (initPromise === job) initPromise = null; });
        return job;
    }
    function newId(): string {
        const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), n => n.toString(16).padStart(2, '0')).join('');
        return 'map-' + Date.now().toString(36) + '-' + rand;
    }
    function clamp(v: number, lo: number, hi: number): number {
        return Math.max(lo, Math.min(hi, v));
    }
    function seaPercent(m: MapLibHeightmapInput): number {
        return (m.seaGray * 100) / (2 ** m.bitDepth - 1);
    }
    function meters(v: number): string {
        return `${Math.round(v).toLocaleString('zh-CN')} 米`;
    }
    function normalizeFixed(src: Record<string, string> | undefined, includeNewWorld: boolean): Record<string, string> {
        const fixed: Record<string, string> = {};
        const keys = includeNewWorld ? [...G.Config.GEO_KEYS, 'newWorld'] : [...G.Config.GEO_KEYS];
        for (const k of keys) {
            const q = G.Config.Q.find(x => x.id === k);
            if (!q) continue;
            const val = src && src[k];
            fixed[k] = val && q.o.some(o => o[0] === val) ? val : DEFAULT_FIXED[k] ?? q.d;
        }
        return fixed;
    }
    function normalizeTemplate(raw: Partial<MapLibTemplate> | null | undefined): MapLibTemplate | null {
        if (!raw || typeof raw !== 'object') return null;
        const id = String(raw.id || '').trim();
        const name = String(raw.name || raw.label || '').trim().slice(0, 60);
        if (!/^[a-z0-9_-]{1,48}$/.test(id) || !name) return null;
        if (raw.kind !== 'surveyed' && raw.kind !== 'heightmap' && raw.kind !== 'procedural') return null;
        const res = G.Config.GRID_WIDTHS.includes(Number(raw.res)) ? Number(raw.res) : 2176;
        const tpl: MapLibTemplate = {
            id,
            name,
            label: String(raw.label || name).trim().slice(0, 80) || name,
            desc: String(raw.desc || '').trim().slice(0, 300),
            kind: raw.kind,
            builtin: !!raw.builtin,
            created: Number(raw.created) || Date.now(),
            updated: Number(raw.updated) || Date.now(),
            thumb: sanitizeThumb(raw.thumb),
            res,
            fixed: normalizeFixed(raw.fixed, raw.kind !== 'surveyed' || raw.hasAmericas === false)
        };
        if (raw.kind === 'surveyed') {
            if (raw.hasAmericas) {
                tpl.hasAmericas = true;
                delete tpl.fixed['newWorld'];
            } else {
                tpl.fixed['newWorld'] = tpl.fixed['newWorld'] || 'no';
            }
            if (!tpl.builtin) {
                if (!raw.surveyedAsset || !HASH64_RE.test(raw.surveyedAsset.hash || '')) return null;
                tpl.surveyedAsset = {
                    hash: raw.surveyedAsset.hash,
                    name: String(raw.surveyedAsset.name || 'map.planet.zip').slice(0, 200),
                    mime: 'application/octet-stream',
                    byteLength: Number(raw.surveyedAsset.byteLength)
                };
            }
        } else if (raw.kind === 'heightmap') {
            if (!raw.terrainInput) return null;
            try {
                tpl.terrainInput = G.TerrainImport.validateInput(raw.terrainInput);
            } catch {
                return null;
            }
            if (tpl.terrainInput.width > res || tpl.terrainInput.height > res / 2) return null;
            tpl.fixed['newWorld'] = 'no';
            tpl.terrainSeed = typeof raw.terrainSeed === 'number' && Number.isInteger(raw.terrainSeed) ? raw.terrainSeed | 0 : 1337;
        } else {
            if (typeof raw.terrainSeed !== 'number' || !Number.isInteger(raw.terrainSeed)) return null;
            tpl.terrainSeed = raw.terrainSeed | 0;
            const tvList = G.Config.TERRAIN_VERSIONS || [1, G.Config.TERRAIN_V];
            const svList = G.Config.SOIL_VERSIONS || [G.Config.SOIL_V];
            const cvList = G.Config.CLIMATE_VERSIONS || [2, 3, 4, 5, 6, 7, G.Config.CLIMATE_V];
            tpl.tv = typeof raw.tv === 'number' && tvList.includes(raw.tv) ? raw.tv : G.Config.TERRAIN_V;
            tpl.sv = typeof raw.sv === 'number' && svList.includes(raw.sv) ? raw.sv : G.Config.SOIL_V;
            tpl.cv = typeof raw.cv === 'number' && cvList.includes(raw.cv) ? raw.cv : G.Config.CLIMATE_V;
            if (typeof raw.terrainRoll === 'number' && Number.isInteger(raw.terrainRoll) && raw.terrainRoll > 0)
                tpl.terrainRoll = raw.terrainRoll;
            if (Array.isArray(raw.rivers) && raw.rivers.length) {
                try {
                    tpl.rivers = G.Config.validateRivers(clone(raw.rivers));
                } catch {
                    /* ignore invalid rivers */
                }
            }
        }
        if (raw.custom && typeof raw.custom === 'object' && !Array.isArray(raw.custom)) {
            const cu: Record<string, MapLibCustomEntry> = {};
            for (const [k, entry] of Object.entries(raw.custom)) {
                if (Object.hasOwn(tpl.fixed, k) && Object.hasOwn(G.Config.CUSTOM, k) && entry?.on && entry.v) {
                    cu[k] = clone(entry);
                }
            }
            if (Object.keys(cu).length) tpl.custom = cu;
        }
        if (raw.climateCustom) {
            const tb = Number(raw.tempBias), mo = Number(raw.moisture);
            if (Number.isFinite(tb) && tb >= -15 && tb <= 15 && Number.isFinite(mo) && mo >= 0.2 && mo <= 3) {
                tpl.climateCustom = true;
                tpl.tempBias = tb;
                tpl.moisture = mo;
            }
        }
        return G.Config.validateTemplateMeta(tpl) ? tpl : null;
    }

    function customList(): MapLibTemplate[] {
        if (useNative) return clone(nativeCustomCache);
        return parseNormalizedList(getStore<unknown[]>(CUS, []));
    }
    function list(): MapLibTemplate[] {
        const builtins: MapLibTemplate[] = [];
        for (const t of Object.values(G.Config.MAP_TEMPLATES)) {
            const norm = normalizeTemplate({ ...t, builtin: true });
            if (norm) builtins.push(norm);
        }
        return builtins.concat(customList());
    }
    function selection(all: MapLibTemplate[] = list()): string[] {
        const stored: unknown = useNative ? nativeSelCache : getStore<unknown>(SEL, null);
        const ids = new Set(all.map(t => t.id));
        if (!Array.isArray(stored)) return all.map(t => t.id);
        const filtered = [...new Set(stored.filter((id): id is string => typeof id === 'string' && ids.has(id)))];
        if (!filtered.length && all.length) filtered.push(all[0].id);
        if (JSON.stringify(stored) !== JSON.stringify(filtered)) {
            if (useNative) nativeSelCache = filtered;
            else putStore(SEL, filtered, true);
        }
        return filtered;
    }
    function enabledList(): MapLibTemplate[] {
        const all = list();
        const sel = new Set(selection(all));
        return all.filter(t => sel.has(t.id));
    }
    function get(id: string): MapLibTemplate | null {
        if (Object.hasOwn(G.Config.MAP_TEMPLATES, id)) {
            return normalizeTemplate({ ...G.Config.MAP_TEMPLATES[id], builtin: true });
        }
        return customList().find(t => t.id === id) || null;
    }
    function selectedCount(): number {
        return selection().length;
    }
    function assetHashes(): string[] {
        const out: string[] = [];
        for (const t of customList()) {
            if (t.surveyedAsset?.hash) out.push(t.surveyedAsset.hash);
            if (t.terrainInput?.asset?.hash) out.push(t.terrainInput.asset.hash);
            if (t.terrainInput?.source?.asset?.hash) out.push(t.terrainInput.source.asset.hash);
        }
        return [...new Set(out)];
    }
    function notifyChange(addedId?: string): void {
        try {
            window.dispatchEvent(new CustomEvent('maplib-change', { detail: { addedId: addedId || null } }));
        } catch {
            /* ignore headless */
        }
    }
    function prepareSaveInto(
        tpl: MapLibTemplate,
        cur: MapLibTemplate[],
        curSel: string[] | null,
        autoEnable: boolean
    ): { nextCur: MapLibTemplate[]; nextSel?: string[]; isNew: boolean } {
        const idx = cur.findIndex(x => x.id === tpl.id);
        const nextCur = cur.slice();
        if (idx >= 0) nextCur[idx] = tpl;
        else nextCur.push(tpl);
        const allNext = builtinList().concat(nextCur);
        let nextSel: string[] | undefined;
        if (autoEnable) {
            const sel = selectionFrom(allNext, curSel);
            if (!sel.includes(tpl.id)) {
                nextSel = [...sel, tpl.id];
            } else if (curSel !== null) {
                nextSel = sel;
            }
        }
        return { nextCur, ...(nextSel ? { nextSel } : {}), isNew: idx < 0 };
    }
    function validateCustomForSave(rawTpl: Partial<MapLibTemplate>): MapLibTemplate {
        const tpl = normalizeTemplate({ ...rawTpl, builtin: false, updated: Date.now() });
        if (!tpl) throw new Error('地图模板参数不完整或校验失败');
        if (Object.hasOwn(G.Config.MAP_TEMPLATES, tpl.id)) throw new Error('不能覆盖内置地图模板');
        return tpl;
    }
    function saveCustomTemplate(rawTpl: Partial<MapLibTemplate>, autoEnable = true): MapLibTemplate {
        if (useNative && nativeCorrupt) throw new Error('原生地图模板清单损坏，已禁止覆写以保护原数据');
        const tpl = validateCustomForSave(rawTpl);
        if (useNative) {
            const opt = prepareSaveInto(tpl, customList(), nativeSelCache, autoEnable);
            nativeCustomCache = opt.nextCur;
            if (opt.nextSel) nativeSelCache = opt.nextSel;
            notifyChange(opt.isNew ? tpl.id : undefined);
            void runNativeMutation((curCustom, curSel) => {
                const next = prepareSaveInto(tpl, curCustom, curSel, autoEnable);
                return { result: tpl, nextCustom: next.nextCur, ...(next.nextSel ? { nextSel: next.nextSel } : {}) };
            }).then(
                () => notifyChange(),
                (err: unknown) => {
                    syncNativeCacheToCommitted();
                    notifyChange();
                    toast('保存原生地图模板失败：' + (err instanceof Error ? err.message : String(err)));
                }
            );
            return tpl;
        }
        const { nextCur, nextSel, isNew } = prepareSaveInto(tpl, customList(), getStore<string[] | null>(SEL, null), autoEnable);
        putStore(CUS, nextCur, false);
        if (nextSel) putStore(SEL, nextSel, true);
        notifyChange(isNew ? tpl.id : undefined);
        return tpl;
    }
    async function saveCustomTemplateAsync(rawTpl: Partial<MapLibTemplate>, autoEnable = true): Promise<MapLibTemplate> {
        if (useNative && nativeCorrupt) throw new Error('原生地图模板清单损坏，已禁止覆写以保护原数据');
        const tpl = validateCustomForSave(rawTpl);
        if (useNative) {
            let isNew = false;
            await runNativeMutation((curCustom, curSel) => {
                const next = prepareSaveInto(tpl, curCustom, curSel, autoEnable);
                isNew = next.isNew;
                return { result: tpl, nextCustom: next.nextCur, ...(next.nextSel ? { nextSel: next.nextSel } : {}) };
            });
            notifyChange(isNew ? tpl.id : undefined);
            return tpl;
        }
        const { nextCur, nextSel, isNew } = prepareSaveInto(tpl, customList(), getStore<string[] | null>(SEL, null), autoEnable);
        putStore(CUS, nextCur, false);
        if (nextSel) putStore(SEL, nextSel, true);
        notifyChange(isNew ? tpl.id : undefined);
        return tpl;
    }
    function prepareRemoveFrom(id: string, cur: MapLibTemplate[], curSel: string[] | null): { removed: boolean; nextCur: MapLibTemplate[]; nextSel: string[] } {
        const nextCur = cur.filter(x => x.id !== id);
        if (nextCur.length === cur.length) return { removed: false, nextCur: cur, nextSel: selectionFrom(builtinList().concat(cur), curSel) };
        const allNext = builtinList().concat(nextCur);
        let sel = selectionFrom(allNext, curSel).filter(x => x !== id);
        if (!sel.length && allNext.length) sel = [allNext[0].id];
        return { removed: true, nextCur, nextSel: sel };
    }
    function removeCustomTemplate(id: string): boolean {
        if (useNative && nativeCorrupt) {
            toast('原生地图模板清单损坏，已禁止覆写以保护原数据');
            return false;
        }
        if (useNative) {
            const opt = prepareRemoveFrom(id, customList(), nativeSelCache);
            if (!opt.removed) return false;
            nativeCustomCache = opt.nextCur;
            nativeSelCache = opt.nextSel;
            notifyChange();
            void runNativeMutation((curCustom, curSel) => {
                const next = prepareRemoveFrom(id, curCustom, curSel);
                if (!next.removed) return { result: false };
                return { result: true, nextCustom: next.nextCur, nextSel: next.nextSel };
            }).then(
                () => notifyChange(),
                (err: unknown) => {
                    syncNativeCacheToCommitted();
                    notifyChange();
                    toast('删除原生地图模板失败：' + (err instanceof Error ? err.message : String(err)));
                }
            );
            return true;
        }
        const res = prepareRemoveFrom(id, customList(), getStore<string[] | null>(SEL, null));
        if (!res.removed) return false;
        putStore(CUS, res.nextCur, false);
        putStore(SEL, res.nextSel, true);
        notifyChange();
        return true;
    }

    /* ---------- 缩略图生成 ---------- */
    function paintElevToCanvas(canvas: HTMLCanvasElement, elev: Float32Array, lakes: Uint8Array | null, W: number, H: number): void {
        const w = canvas.width, h = canvas.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
            const py = Math.min(H - 1, Math.floor(((y + 0.5) * H) / h));
            for (let x = 0; x < w; x++) {
                const px = Math.min(W - 1, Math.floor(((x + 0.5) * W) / w));
                const i = py * W + px, o = (y * w + x) * 4;
                const e = elev[i];
                let r: number, g: number, b: number;
                if (lakes && lakes[i]) {
                    r = 72; g = 166; b = 198;
                } else if (e <= 0) {
                    const t = Math.min(1, -e / 6e3);
                    r = 112 - 58 * t; g = 172 - 62 * t; b = 198 - 44 * t;
                } else if (e < 1200) {
                    const t = e / 1200;
                    r = 148 + 52 * t; g = 186 - 16 * t; b = 118 - 22 * t;
                } else if (e < 3500) {
                    const t = (e - 1200) / 2300;
                    r = 200 - 52 * t; g = 170 - 66 * t; b = 96 - 38 * t;
                } else {
                    const t = Math.min(1, (e - 3500) / 3e3);
                    r = 148 + 94 * t; g = 104 + 136 * t; b = 58 + 174 * t;
                }
                img.data[o] = clamp(Math.round(r), 0, 255);
                img.data[o + 1] = clamp(Math.round(g), 0, 255);
                img.data[o + 2] = clamp(Math.round(b), 0, 255);
                img.data[o + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
    }
    function thumbFromElev(elev: Float32Array, lakes: Uint8Array | null, W: number, H: number): string {
        const cv = document.createElement('canvas');
        cv.width = 320; cv.height = 160;
        paintElevToCanvas(cv, elev, lakes, W, H);
        return cv.toDataURL('image/jpeg', 0.78);
    }
    function paintHeightmapToCanvas(
        canvas: HTMLCanvasElement,
        gray: Uint8Array | Uint16Array,
        m: MapLibHeightmapInput,
        grayscaleOnly: boolean
    ): { landFraction: number } {
        const w = canvas.width, h = canvas.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return { landFraction: 0 };
        const img = ctx.createImageData(w, h);
        const mask = grayscaleOnly ? null : new Uint8Array(w * h);
        const maxV = 2 ** m.bitDepth - 1;
        let land = 0;
        for (let y = 0; y < h; y++) {
            const py = Math.min(m.height - 1, Math.floor(((y + 0.5) * m.height) / h));
            for (let x = 0; x < w; x++) {
                const px = Math.min(m.width - 1, Math.floor(((x + 0.5) * m.width) / w));
                const i = py * m.width + px, k = (y * w + x) * 4;
                if (grayscaleOnly) {
                    const v = Math.round((gray[i] * 255) / maxV);
                    img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
                } else {
                    const e = G.TerrainImport.grayElevation(gray[i], m);
                    if (e <= 0) {
                        const d = Math.min(1, -e / 6e3);
                        img.data[k] = 120 - 65 * d;
                        img.data[k + 1] = 182 - 65 * d;
                        img.data[k + 2] = 201 - 45 * d;
                    } else {
                        if (mask) mask[k >> 2] = 1;
                        land++;
                        const t = Math.min(1, e / 6e3);
                        img.data[k] = 133 + 108 * t;
                        img.data[k + 1] = 167 + 69 * t;
                        img.data[k + 2] = 110 + 112 * t;
                    }
                }
                img.data[k + 3] = 255;
            }
        }
        if (mask) {
            const lakes = G.TerrainImport.inlandLakes(mask, w, h);
            for (let i = 0; i < lakes.length; i++) {
                if (lakes[i]) {
                    img.data[i * 4] = 48;
                    img.data[i * 4 + 1] = 205;
                    img.data[i * 4 + 2] = 218;
                }
            }
        }
        ctx.putImageData(img, 0, 0);
        return { landFraction: land / (w * h) };
    }
    function thumbFromHeightmap(gray: Uint8Array | Uint16Array, m: MapLibHeightmapInput): string {
        const cv = document.createElement('canvas');
        cv.width = 320; cv.height = 160;
        paintHeightmapToCanvas(cv, gray, m, false);
        return cv.toDataURL('image/jpeg', 0.78);
    }
    function shrinkThumb(src: string | undefined): Promise<string> {
        if (!src || typeof src !== 'string') return Promise.resolve('');
        if (src === BUILTIN_EARTH_THUMB) return Promise.resolve(src);
        const sameOrigin = typeof location !== 'undefined' && typeof location.origin === 'string' && location.origin !== 'null' && src.startsWith(location.origin + '/');
        if (!DATA_THUMB_RE.test(src) && !sameOrigin) return Promise.resolve('');
        if (typeof Image === 'undefined' || typeof document === 'undefined' || typeof document.createElement !== 'function') {
            return Promise.resolve(sanitizeThumb(src));
        }
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = 320; cv.height = 160;
                    cv.getContext('2d')?.drawImage(img, 0, 0, 320, 160);
                    let out = cv.toDataURL('image/jpeg', 0.74);
                    if (out.length > MAX_THUMB_CHARS) out = cv.toDataURL('image/jpeg', 0.5);
                    resolve(sanitizeThumb(out));
                } catch {
                    resolve('');
                }
            };
            img.onerror = () => resolve('');
            img.src = src;
        });
    }

    /* ---------- 运行时底图加载 ---------- */
    function resolveTemplate(stateOrTpl: MapLibWorldState | MapLibTemplate | null | undefined): MapLibTemplate | null {
        if (!stateOrTpl) return null;
        if ('kind' in stateOrTpl && typeof stateOrTpl.kind === 'string') return stateOrTpl as MapLibTemplate;
        return G.Config.templateOf(stateOrTpl as MapLibWorldState);
    }
    async function archiveSurveyed(stateOrTpl: MapLibWorldState | MapLibTemplate | null | undefined): Promise<Blob | null> {
        if (stateOrTpl && 'earthReference' in stateOrTpl && stateOrTpl.earthReference === true)
            return G.BuiltinEarth.archive(false);
        const tpl = resolveTemplate(stateOrTpl);
        if (!tpl || tpl.kind !== 'surveyed') return null;
        if (tpl.id === 'earth') return G.BuiltinEarth.archive(true);
        if (!tpl.surveyedAsset?.hash) throw new Error('地图模板缺少实测底图档案');
        return G.WorldAssets.get(tpl.surveyedAsset.hash);
    }
    async function loadSurveyed(stateOrTpl: MapLibWorldState | MapLibTemplate | null | undefined): Promise<MapLibSurveyedData | null> {
        if (stateOrTpl && 'earthReference' in stateOrTpl && stateOrTpl.earthReference === true)
            return G.BuiltinEarth.load(false);
        const tpl = resolveTemplate(stateOrTpl);
        if (!tpl || tpl.kind !== 'surveyed') return null;
        if (tpl.id === 'earth') return G.BuiltinEarth.load(true);
        const blob = await archiveSurveyed(tpl);
        if (!blob) return null;
        const decoded = await G.WorldPackage.decode(blob, { decodeEarth: G.BuiltinEarth.decode });
        if (!decoded.earthReference) throw new Error('地图模板底图格式无效');
        return decoded.earthReference;
    }
    async function loadBlankGeography(settings: MapLibWorldState, onStatus?: (msg: string) => void): Promise<Record<string, unknown>> {
        G.Config.pinTemplateGeography(settings);
        const tpl = G.Config.templateOf(settings);
        if (!tpl) throw new Error('未选择有效的固定地图模板');
        if (tpl.kind === 'surveyed') {
            onStatus?.('正在校验并载入实测地图模板底图…');
            const earth = await loadSurveyed(tpl);
            return { templateEarth: earth };
        }
        if (!G.app) throw new Error('推演引擎尚未就绪');
        if (tpl.kind === 'heightmap' && settings.terrainInput) {
            onStatus?.('正在载入图纸地图模板高度图…');
            const terrainRaster = await G.MapImport.prepare(settings.terrainInput);
            onStatus?.('正在构建模板地形与水陆边界…');
            const { data } = await G.app.call('creationTerrain', { cfg: G.Config.toCfg(settings), terrainRaster });
            return data;
        }
        onStatus?.('正在按模板种子还原大陆与地形…');
        const { data } = await G.app.call('creationTerrain', { cfg: G.Config.toCfg(settings) });
        return data;
    }

    /* ---------- 导出 / 导入模板包 ---------- */
    async function exportTemplate(tpl: MapLibTemplate): Promise<void> {
        const entries: Record<string, Uint8Array | [Uint8Array, { level: number }]> = {};
        const resources: Array<MapLibAssetRef & { path: string }> = [];
        const manifestTpl: Partial<MapLibTemplate> = clone(tpl);
        delete manifestTpl.builtin;
        if (tpl.kind === 'surveyed') {
            const blob = await archiveSurveyed(tpl);
            if (!blob) throw new Error('缺少实测底图档案');
            const hash = await G.WorldAssets.digest(blob);
            const meta = { hash, name: `${tpl.name}.planet.zip`, mime: 'application/octet-stream', byteLength: blob.size, path: `assets/${hash}.bin` };
            entries[meta.path] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
            resources.push(meta);
            manifestTpl.surveyedAsset = { hash: meta.hash, name: meta.name, mime: meta.mime, byteLength: meta.byteLength };
            if (tpl.id === 'earth') {
                manifestTpl.id = 'earth-copy-' + hash.slice(0, 8);
                manifestTpl.thumb = await shrinkThumb(new URL(tpl.thumb, document.baseURI).href);
            }
        } else if (tpl.kind === 'heightmap' && tpl.terrainInput) {
            const refs: MapLibAssetRef[] = [tpl.terrainInput.asset];
            if (tpl.terrainInput.source?.asset) refs.push(tpl.terrainInput.source.asset);
            const seen = new Set<string>();
            for (const ref of refs) {
                if (seen.has(ref.hash)) continue;
                seen.add(ref.hash);
                const blob = await G.WorldAssets.get(ref.hash);
                const ext = EXT[ref.mime] || 'bin';
                const p = `assets/${ref.hash}.${ext}`;
                entries[p] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
                resources.push({ ...ref, path: p });
            }
        }
        const manifest = {
            schema: 'planet-forge-map-template',
            version: 1,
            exported: Date.now(),
            template: manifestTpl,
            resources
        };
        entries['world.json'] = G.WorldPackage.strToU8(JSON.stringify(manifest));
        const blob = await G.WorldPackage.packRaw(entries);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${tpl.name}.planet-template.zip`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
    }

    function stripExt(name: string | undefined): string {
        return String(name || '导入地图').replace(/\.(planet-template\.zip|planet\.zip|zip|png|jpe?g|webp|bmp)$/i, '').trim().slice(0, 40) || '导入地图';
    }
    function extractFixedFromState(st: MapLibWorldState | undefined, includeNewWorld: boolean): Partial<MapLibTemplate> {
        const fixed = normalizeFixed(st?.a, includeNewWorld);
        const custom: Record<string, MapLibCustomEntry> = {};
        for (const [k, entry] of Object.entries(st?.custom || {})) {
            if (Object.hasOwn(fixed, k) && entry?.on && entry.v) custom[k] = clone(entry);
        }
        const out: Partial<MapLibTemplate> = { fixed };
        if (Object.keys(custom).length) out.custom = custom;
        if (st?.climateCustom) {
            out.climateCustom = true;
            out.tempBias = Number(st.tempBias);
            out.moisture = Number(st.moisture);
        }
        return out;
    }

    function hasImageMagic(bytes: Uint8Array, mime: string): boolean {
        if (mime === 'image/png') {
            return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
                bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
        }
        if (mime === 'image/jpeg') {
            return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        }
        if (mime === 'image/webp') {
            return bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
                bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
        }
        if (mime === 'image/bmp') {
            return bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d;
        }
        return false;
    }
    function lockedTerrainParamsOf(st: MapLibWorldState): { terrainSeed: number; terrainRoll: number } {
        const prevTpl = G.Config.templateOf(st);
        const terrainSeed = prevTpl && typeof prevTpl.terrainSeed === 'number' && Number.isInteger(prevTpl.terrainSeed)
            ? prevTpl.terrainSeed | 0
            : (typeof st.seed === 'number' && Number.isInteger(st.seed) ? st.seed | 0 : 1337);
        const terrainRoll = prevTpl && typeof prevTpl.terrainRoll === 'number' && Number.isInteger(prevTpl.terrainRoll) && prevTpl.terrainRoll > 0
            ? prevTpl.terrainRoll
            : (st.rolls && st.rolls['t'] > 0 ? st.rolls['t'] : 0);
        return { terrainSeed, terrainRoll };
    }

    function verifyHeightmapPng(bytes: Uint8Array, input: MapLibHeightmapInput): void {
        if (G.TerrainImport.inspectPNG) {
            const info = G.TerrainImport.inspectPNG(bytes);
            if (info.width !== input.width || info.height !== input.height || info.bitDepth !== input.bitDepth)
                throw new Error('高度图尺寸或位深与模板清单不匹配');
        } else if (!hasImageMagic(bytes, 'image/png')) {
            throw new Error('高度图不是有效的 PNG 图片');
        }
        if (G.PngDecoder?.rgba && G.TerrainImport.decodePixels) {
            const png = G.PngDecoder.rgba(bytes);
            if (png.width !== input.width || png.height !== input.height || png.bitDepth !== input.bitDepth)
                throw new Error('高度图解码尺寸或位深与模板清单不匹配');
            G.TerrainImport.decodePixels(png.data, input);
        }
    }

    function makeAbortError(msg: string): Error {
        if (typeof DOMException !== 'undefined') return new DOMException(msg, 'AbortError');
        const err = new Error(msg);
        err.name = 'AbortError';
        return err;
    }
    function isAbortError(err: unknown): boolean {
        return !!err && typeof err === 'object' && (err as { name?: unknown }).name === 'AbortError';
    }
    async function parseZipForTemplate(
        file: File,
        opts?: { isAlive?: () => boolean }
    ): Promise<{ direct: boolean; template: Partial<MapLibTemplate>; gray?: Uint8Array | Uint16Array }> {
        const assertAlive = (): void => {
            if (opts?.isAlive && !opts.isAlive()) throw makeAbortError('导入已取消');
        };
        const files = await G.WorldPackage.unpackRaw(file);
        assertAlive();
        if (!Object.hasOwn(files, 'world.json')) throw new Error('压缩包中缺少 world.json 清单');
        let world: unknown;
        try {
            world = JSON.parse(G.WorldPackage.strFromU8(files['world.json']));
        } catch {
            throw new Error('压缩包清单 JSON 无法读取');
        }
        if (!isPlainObj(world)) throw new Error('压缩包清单 JSON 结构无效');
        if (world['schema'] === 'planet-forge-map-template') {
            const resources = world['resources'];
            const tplObj = world['template'];
            if (world['version'] !== 1 || !isPlainObj(tplObj) || !Array.isArray(resources))
                throw new Error('地图模板包版本或结构无效');
            const raw = clone(tplObj as Partial<MapLibTemplate>);
            const rawThumb = typeof raw.thumb === 'string' ? raw.thumb : '';
            raw.thumb = '';
            const existing = new Set(list().map(t => t.id));
            if (typeof raw.id !== 'string' || !/^[a-z0-9_-]{1,48}$/.test(raw.id) || existing.has(raw.id)) {
                raw.id = newId();
            }
            const normTpl = normalizeTemplate({ ...raw, builtin: false });
            if (!normTpl) throw new Error('地图模板参数无效或缺少必填项');

            const expectedRefs = new Map<string, { hash: string; mime: string; byteLength: number; path: string; name: string }>();
            const addExpectedRef = (ref: MapLibAssetRef): void => {
                if (!Object.hasOwn(EXT, ref.mime) || !HASH64_RE.test(ref.hash) || !Number.isInteger(ref.byteLength) || ref.byteLength < 1 || ref.byteLength > 128 * 1024 * 1024) {
                    throw new Error('地图模板资源引用无效');
                }
                const prev = expectedRefs.get(ref.hash);
                if (prev && (prev.mime !== ref.mime || prev.byteLength !== ref.byteLength)) {
                    throw new Error('地图模板同一资源引用不一致');
                }
                if (!prev) {
                    expectedRefs.set(ref.hash, {
                        hash: ref.hash,
                        mime: ref.mime,
                        byteLength: ref.byteLength,
                        path: `assets/${ref.hash}.${EXT[ref.mime]}`,
                        name: ref.name || 'asset'
                    });
                }
            };
            if (normTpl.kind === 'surveyed') {
                if (!normTpl.surveyedAsset) throw new Error('实测底图模板缺少底图资源引用');
                addExpectedRef(normTpl.surveyedAsset);
            } else if (normTpl.kind === 'heightmap') {
                if (!normTpl.terrainInput) throw new Error('图纸模板缺少高度图资源引用');
                addExpectedRef(normTpl.terrainInput.asset);
                if (normTpl.terrainInput.source?.asset) addExpectedRef(normTpl.terrainInput.source.asset);
            }
            if (resources.length !== expectedRefs.size) {
                throw new Error('地图模板包资源清单与模板引用不一致');
            }

            const seenPaths = new Set<string>(['world.json']);
            const seenHashes = new Set<string>();
            const stagedByHash = new Map<string, { file: File; blob: Blob; bytes: Uint8Array; hash: string; mime: string }>();
            for (const rawMeta of resources) {
                if (!isPlainObj(rawMeta)) throw new Error('地图模板资源条目格式无效');
                const hashVal = rawMeta['hash'];
                const mimeVal = rawMeta['mime'];
                const byteLen = rawMeta['byteLength'];
                const pathVal = rawMeta['path'];
                const nameVal = rawMeta['name'];
                if (typeof hashVal !== 'string' || !HASH64_RE.test(hashVal) || seenHashes.has(hashVal))
                    throw new Error('地图模板资源哈希无效或重复');
                if (typeof mimeVal !== 'string' || !Object.hasOwn(EXT, mimeVal))
                    throw new Error('地图模板资源类型不支持');
                if (typeof byteLen !== 'number' || !Number.isInteger(byteLen) || byteLen < 1 || byteLen > 128 * 1024 * 1024)
                    throw new Error('地图模板资源大小无效');
                const expectedPath = `assets/${hashVal}.${EXT[mimeVal]}`;
                if (typeof pathVal !== 'string' || pathVal !== expectedPath)
                    throw new Error('地图模板资源路径无效');
                const exp = expectedRefs.get(hashVal);
                if (!exp || exp.mime !== mimeVal || exp.byteLength !== byteLen)
                    throw new Error('地图模板包资源与模板声明不匹配');
                if (!Object.hasOwn(files, pathVal))
                    throw new Error('地图模板包缺少资源文件：' + pathVal);
                const bytes = files[pathVal];
                if (!(bytes instanceof Uint8Array) || bytes.byteLength !== byteLen)
                    throw new Error('地图模板包资源长度不符：' + pathVal);
                const blob = new Blob([bytes as BlobPart], { type: mimeVal });
                const actualHash = await G.WorldAssets.digest(blob);
                if (actualHash !== hashVal)
                    throw new Error('地图模板资源校验失败：' + String(nameVal || pathVal));
                seenHashes.add(hashVal);
                seenPaths.add(pathVal);
                const safeName = typeof nameVal === 'string' && nameVal.trim() ? nameVal.slice(0, 200) : exp.name;
                stagedByHash.set(hashVal, {
                    file: new File([blob], safeName, { type: mimeVal }),
                    blob,
                    bytes,
                    hash: hashVal,
                    mime: mimeVal
                });
            }
            for (const key of Object.keys(files)) {
                if (!seenPaths.has(key)) throw new Error('地图模板包包含未声明的多余文件：' + key);
            }

            if (normTpl.kind === 'surveyed' && normTpl.surveyedAsset) {
                const staged = stagedByHash.get(normTpl.surveyedAsset.hash);
                if (!staged) throw new Error('实测底图资源缺失');
                const decoded = await G.WorldPackage.decode(staged.blob, { decodeEarth: G.BuiltinEarth.decode });
                const ref = decoded.earthReference;
                if (!ref || ref.width !== normTpl.res || ref.height !== normTpl.res / 2)
                    throw new Error('实测底图解码失败或与模板网格不匹配');
            } else if (normTpl.kind === 'heightmap' && normTpl.terrainInput) {
                const hmStaged = stagedByHash.get(normTpl.terrainInput.asset.hash);
                if (!hmStaged) throw new Error('高度图资源缺失');
                verifyHeightmapPng(hmStaged.bytes, normTpl.terrainInput);
                if (normTpl.terrainInput.source?.asset) {
                    const srcStaged = stagedByHash.get(normTpl.terrainInput.source.asset.hash);
                    if (!srcStaged || !hasImageMagic(srcStaged.bytes, srcStaged.mime))
                        throw new Error('高度图源图片格式无效');
                }
            }

            if (rawThumb) {
                normTpl.thumb = await shrinkThumb(rawThumb);
            }
            assertAlive();
            if (stagedByHash.size) {
                if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
                assertAlive();
                for (const item of stagedByHash.values()) {
                    assertAlive();
                    await G.WorldAssets.put(item.file, item.hash);
                }
            }
            assertAlive();
            return { direct: true, template: normTpl };
        }
        if (world['schema'] === 'planet-forge-earth') {
            const decoded = await G.BuiltinEarth.decode(world, files);
            assertAlive();
            if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
            assertAlive();
            const stored = await G.WorldAssets.put(new File([file], file.name || 'surveyed.planet.zip', { type: 'application/octet-stream' }));
            assertAlive();
            const thumb = thumbFromElev(decoded.elev, decoded.outlineLakes, decoded.width, decoded.height);
            const baseName = stripExt(file.name);
            return {
                direct: false,
                template: {
                    id: newId(),
                    name: baseName,
                    label: baseName,
                    desc: `导入自实测底图档案（${decoded.width}×${decoded.height} · ${decoded.plate.plates.length} 块实测板块）`,
                    kind: 'surveyed',
                    hasAmericas: false,
                    res: decoded.width,
                    fixed: { ...normalizeFixed(DEFAULT_FIXED, true), newWorld: 'no' },
                    surveyedAsset: { hash: stored.hash, name: stored.name, mime: 'application/octet-stream', byteLength: stored.byteLength },
                    thumb
                }
            };
        }
        if (world['schema'] === 'planet-forge-world') {
            const rawSt = world['state'];
            if (!isPlainObj(rawSt) || !isPlainObj(rawSt['a'])) throw new Error('世界存档缺少有效的生成设置');
            const st = rawSt as MapLibWorldState;
            const baseName = String(world['name'] || stripExt(file.name)).slice(0, 40);
            const earthBase = world['earthBase'] as MapLibAssetRef | undefined;
            if (earthBase) {
                if (!isPlainObj(earthBase) || typeof earthBase.hash !== 'string' || !HASH64_RE.test(earthBase.hash) || !Number.isInteger(earthBase.byteLength) || earthBase.byteLength < 64)
                    throw new Error('世界存档实测底图清单无效');
                const p = `assets/${earthBase.hash}.bin`;
                if (!Object.hasOwn(files, p)) throw new Error('世界存档缺少实测底图资源');
                const bytes = files[p];
                if (!(bytes instanceof Uint8Array) || bytes.byteLength !== earthBase.byteLength)
                    throw new Error('世界存档缺少实测底图资源');
                const blob = new Blob([bytes as BlobPart], { type: 'application/octet-stream' });
                if (await G.WorldAssets.digest(blob) !== earthBase.hash)
                    throw new Error('实测底图校验失败');
                const decoded = await G.WorldPackage.decode(blob, { decodeEarth: G.BuiltinEarth.decode });
                const ref = decoded.earthReference;
                if (!ref) throw new Error('实测底图校验失败');
                assertAlive();
                if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
                assertAlive();
                const stored = await G.WorldAssets.put(new File([blob], `${baseName}.planet.zip`, { type: 'application/octet-stream' }), earthBase.hash);
                assertAlive();
                const geo = extractFixedFromState(st, false);
                return {
                    direct: false,
                    template: {
                        id: newId(),
                        name: baseName,
                        label: baseName,
                        desc: `提取自存档「${baseName}」的实测底图与地理参数`,
                        kind: 'surveyed',
                        hasAmericas: !!(st.earthReference || st.mapTemplate === 'earth' || st.mapTemplateMeta?.hasAmericas),
                        res: ref.width,
                        ...geo,
                        surveyedAsset: { hash: stored.hash, name: stored.name, mime: 'application/octet-stream', byteLength: stored.byteLength },
                        thumb: thumbFromElev(ref.elev, ref.outlineLakes, ref.width, ref.height)
                    }
                };
            }
            if (st.terrainInput) {
                const input = G.TerrainImport.validateInput(st.terrainInput);
                const refs: MapLibAssetRef[] = [input.asset];
                if (input.source?.asset) refs.push(input.source.asset);
                const staged: Array<{ file: File; hash: string }> = [];
                const seen = new Set<string>();
                for (const ref of refs) {
                    if (seen.has(ref.hash)) continue;
                    seen.add(ref.hash);
                    if (!Object.hasOwn(EXT, ref.mime)) throw new Error('世界存档地形资源类型无效');
                    const p = `assets/${ref.hash}.${EXT[ref.mime]}`;
                    if (!Object.hasOwn(files, p)) throw new Error('世界存档缺少地形高度图资源');
                    const bytes = files[p];
                    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== ref.byteLength) throw new Error('世界存档缺少地形高度图资源');
                    const blob = new Blob([bytes as BlobPart], { type: ref.mime });
                    if (await G.WorldAssets.digest(blob) !== ref.hash) throw new Error('地形高度图资源校验失败');
                    if (ref.hash === input.asset.hash) {
                        verifyHeightmapPng(bytes, input);
                    } else if (!hasImageMagic(bytes, ref.mime)) {
                        throw new Error('世界存档原图格式无效');
                    }
                    staged.push({ file: new File([blob], ref.name || 'map.png', { type: ref.mime }), hash: ref.hash });
                }
                assertAlive();
                if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
                assertAlive();
                for (const item of staged) {
                    assertAlive();
                    await G.WorldAssets.put(item.file, item.hash);
                }
                assertAlive();
                const raster = await G.MapImport.prepare(input);
                assertAlive();
                const geo = extractFixedFromState(st, true);
                if (geo.fixed) geo.fixed['newWorld'] = 'no';
                const gridW = G.Config.gridOf(st).W;
                const { terrainSeed } = lockedTerrainParamsOf(st);
                return {
                    direct: false,
                    gray: raster.gray,
                    template: {
                        id: newId(),
                        name: baseName,
                        label: baseName,
                        desc: `提取自存档「${baseName}」的地形图纸与地理参数`,
                        kind: 'heightmap',
                        res: G.Config.GRID_WIDTHS.includes(gridW) ? gridW : input.width,
                        ...geo,
                        terrainInput: input,
                        terrainSeed,
                        thumb: thumbFromHeightmap(raster.gray, input)
                    }
                };
            }
            const gridW = G.Config.gridOf(st).W;
            const geo = extractFixedFromState(st, true);
            const { terrainSeed, terrainRoll } = lockedTerrainParamsOf(st);
            return {
                direct: false,
                template: {
                    id: newId(),
                    name: baseName,
                    label: baseName,
                    desc: `提取自程序生成存档「${baseName}」（锁定地形种子 ${terrainSeed}）`,
                    kind: 'procedural',
                    res: G.Config.GRID_WIDTHS.includes(gridW) ? gridW : 2176,
                    ...geo,
                    terrainSeed,
                    tv: st.tv || G.Config.TERRAIN_V,
                    sv: st.sv || G.Config.SOIL_V,
                    cv: st.cv || G.Config.CLIMATE_V,
                    terrainRoll,
                    ...(Array.isArray(st.rivers) && st.rivers.length ? { rivers: clone(st.rivers) } : {}),
                    thumb: ''
                }
            };
        }
        throw new Error('无法识别的 ZIP 格式；支持地图模板包、实测底图档案或 .planet.zip 世界存档');
    }

    async function extractFromSavedWorld(
        rec: MapLibSavedWorld,
        opts?: { isAlive?: () => boolean }
    ): Promise<{ template: Partial<MapLibTemplate>; gray?: Uint8Array | Uint16Array }> {
        const assertAlive = (): void => {
            if (opts?.isAlive && !opts.isAlive()) throw makeAbortError('提取已取消');
        };
        if (!rec || !rec.state) throw new Error('世界存档数据无效');
        const st = clone(rec.state);
        const name = String(rec.name || '提取的地图').slice(0, 40);
        const thumb = await shrinkThumb(rec.thumb);
        assertAlive();
        if (G.Config.usesSurveyed(st)) {
            const blob = await archiveSurveyed(st);
            assertAlive();
            if (!blob) throw new Error('无法读取实测底图档案');
            if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
            assertAlive();
            const stored = await G.WorldAssets.put(new File([blob], `${name}.planet.zip`, { type: 'application/octet-stream' }));
            assertAlive();
            const geo = extractFixedFromState(st, false);
            return {
                template: {
                    id: newId(),
                    name,
                    label: name,
                    desc: `提取自已保存世界「${name}」的实测底图与地理参数`,
                    kind: 'surveyed',
                    hasAmericas: G.Config.usesAmericas(st),
                    res: st.res || 2176,
                    ...geo,
                    surveyedAsset: { hash: stored.hash, name: stored.name, mime: 'application/octet-stream', byteLength: stored.byteLength },
                    thumb: thumb || BUILTIN_EARTH_THUMB
                }
            };
        }
        if (st.terrainInput) {
            const input = G.TerrainImport.validateInput(st.terrainInput);
            const raster = await G.MapImport.prepare(input);
            const geo = extractFixedFromState(st, true);
            if (geo.fixed) geo.fixed['newWorld'] = 'no';
            const gridW = G.Config.gridOf(st).W;
            const { terrainSeed } = lockedTerrainParamsOf(st);
            return {
                gray: raster.gray,
                template: {
                    id: newId(),
                    name,
                    label: name,
                    desc: `提取自已保存世界「${name}」的地形图纸与地理参数`,
                    kind: 'heightmap',
                    res: G.Config.GRID_WIDTHS.includes(gridW) ? gridW : input.width,
                    ...geo,
                    terrainInput: input,
                    terrainSeed,
                    thumb: thumb || thumbFromHeightmap(raster.gray, input)
                }
            };
        }
        const gridW = G.Config.gridOf(st).W;
        const geo = extractFixedFromState(st, true);
        const { terrainSeed, terrainRoll } = lockedTerrainParamsOf(st);
        return {
            template: {
                id: newId(),
                name,
                label: name,
                desc: `提取自已保存世界「${name}」（锁定地形种子 ${terrainSeed}）`,
                kind: 'procedural',
                res: G.Config.GRID_WIDTHS.includes(gridW) ? gridW : 2176,
                ...geo,
                terrainSeed,
                tv: st.tv || G.Config.TERRAIN_V,
                sv: st.sv || G.Config.SOIL_V,
                cv: st.cv || G.Config.CLIMATE_V,
                terrainRoll,
                ...(Array.isArray(st.rivers) && st.rivers.length ? { rivers: clone(st.rivers) } : {}),
                thumb
            }
        };
    }

    /* ---------- UI 模态窗（导入 & 编辑地图模板） ---------- */
    let toastTimer = 0;
    let modalSession = 0;
    let modalOwned = false;
    let activeModalCancel: (() => void) | null = null;
    function cancelModalSession(): number {
        modalSession++;
        modalOwned = false;
        const fn = activeModalCancel;
        activeModalCancel = null;
        try { fn?.(); } catch { /* ignore */ }
        return modalSession;
    }
    function beginModalSession(onCancel?: () => void): number {
        const token = cancelModalSession();
        activeModalCancel = onCancel || null;
        return token;
    }
    function isSessionAlive(token: number): boolean {
        const host = $('libModal');
        return token === modalSession && (!host || !host.hidden);
    }
    function toast(msg: string): void {
        const t = $('toast');
        if (!t) {
            if (typeof alert === 'function') alert(msg);
            return;
        }
        t.textContent = msg;
        t.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { t.hidden = true; }, 3200);
    }
    function modal(title: string, body: string, foot = ''): void {
        const bodyEl = $('libModalBody');
        const host = $('libModal');
        if (!bodyEl || !host) return;
        modalOwned = true;
        bodyEl.innerHTML = `<header class="lm-head"><h3>${esc(title)}</h3><button class="x" data-lm-close aria-label="关闭">×</button></header><div class="lm-body">${body}</div>${foot ? `<footer class="lm-foot">${foot}</footer>` : ''}`;
        host.hidden = false;
    }
    function geoSelect(id: string, label: string, value: string, disabled = false): string {
        const q = G.Config.Q.find(x => x.id === id);
        if (!q) return '';
        return `<label>${esc(label || q.t)}<select data-ml-geo="${esc(id)}" ${disabled ? 'disabled' : ''}>${q.o.map(([v, t, d]) => `<option value="${esc(v)}" ${value === v ? 'selected' : ''}>${esc(t)}${d ? ' · ' + esc(d) : ''}</option>`).join('')}</select></label>`;
    }

    function openTemplateForm(
        draft: Partial<MapLibTemplate>,
        opts: { isNew?: boolean; gray?: Uint8Array | Uint16Array | null } = {}
    ): void {
        const isNew = opts.isNew !== false;
        const tpl: Partial<MapLibTemplate> & { fixed: Record<string, string>; res: number; kind: 'surveyed' | 'heightmap' | 'procedural' } = {
            ...clone(draft),
            kind: draft.kind || 'heightmap',
            res: draft.res || 2176,
            fixed: normalizeFixed(draft.fixed, draft.kind !== 'surveyed' || !draft.hasAmericas)
        };
        let curGray: Uint8Array | Uint16Array | null = opts.gray || null;
        let processing = false;
        let controller: AbortController | null = null;
        let opSeq = 0;

        function cancelWork(): void {
            opSeq++;
            controller?.abort();
            controller = null;
        }
        const formToken = beginModalSession(cancelWork);
        const formAlive = (op?: number): boolean => isSessionAlive(formToken) && (op === undefined || op === opSeq);

        function paintPreviews(): void {
            if (!formAlive()) return;
            if (tpl.kind !== 'heightmap' || !tpl.terrainInput || !curGray) return;
            const cv1 = $('mlPrevTerrain') as HTMLCanvasElement | null;
            const cv2 = $('mlPrevGray') as HTMLCanvasElement | null;
            const cov = $('mlPrevCov');
            if (cv1) {
                const res = paintHeightmapToCanvas(cv1, curGray, tpl.terrainInput, false);
                if (cov) cov.textContent = `陆地约 ${(res.landFraction * 100).toFixed(1)}% · 水域约 ${((1 - res.landFraction) * 100).toFixed(1)}% · 高程 ${meters(tpl.terrainInput.minElevation)} 至 ${meters(tpl.terrainInput.maxElevation)}`;
            }
            if (cv2) paintHeightmapToCanvas(cv2, curGray, tpl.terrainInput, true);
        }

        function renderForm(): void {
            if (formToken !== modalSession) return;
            const isHm = tpl.kind === 'heightmap';
            const isProc = tpl.kind === 'procedural';
            const isSurv = tpl.kind === 'surveyed';
            const m = tpl.terrainInput;
            const acceptImg = 'image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp';
            const hmSection = isHm ? `<div class="ml-hm-box">
                <label class="ml-drop${processing ? ' busy' : ''}"><input type="file" id="mlImgPick" accept="${acceptImg}">
                    <b>${processing ? '正在处理地图图片…' : m ? '更换地图图片' : '选择一张世界地图图片（PNG / JPG / WebP / BMP）'}</b>
                    <small>支持彩色地图或 8/16 位灰度高度图 · 建议 2:1 宽幅世界图</small>
                </label>
                <p id="mlImgMsg" class="ml-msg" role="status">${m ? `当前底图：${esc((m.source?.asset || m.asset).name)}（${m.width}×${m.height}）` : '尚未选择图片'}</p>
                ${m ? `<div class="ml-previews">
                    <figure><canvas id="mlPrevTerrain" width="320" height="160"></canvas><figcaption>地形预览</figcaption></figure>
                    <figure><canvas id="mlPrevGray" width="320" height="160"></canvas><figcaption>高度图预览</figcaption></figure>
                </div>
                <p id="mlPrevCov" class="ml-cov"></p>
                ${m.source ? `<label>原图解读方式<select id="mlMethod" ${processing ? 'disabled' : ''}>
                    <option value="grayscale" ${m.processing?.method === 'grayscale' ? 'selected' : ''}>按灰度高程读取</option>
                    <option value="color-map" ${m.processing?.method === 'color-map' ? 'selected' : ''}>按彩色地图估算</option>
                </select></label>` : ''}
                <label class="ml-range"><span>海平面 <b id="mlSeaVal">${seaPercent(m).toFixed(1)}%</b></span><input id="mlSea" type="range" min="0" max="100" step="0.1" value="${seaPercent(m).toFixed(1)}"></label>
                <label class="ml-range"><span>地形起伏（最高高程）<b id="mlMaxVal">${meters(m.maxElevation)}</b></span><input id="mlMax" type="range" min="500" max="12000" step="100" value="${m.maxElevation}"></label>
                <label class="ml-range"><span>算法介入程度（0 = 严格按图纸锁定）<b id="mlIntVal">${m.intervention}</b></span><input id="mlInt" type="range" min="0" max="100" step="1" value="${m.intervention}"></label>` : ''}
            </div>` : `<div class="ml-static-preview">
                ${tpl.thumb ? `<img class="ml-preview-img" src="${esc(tpl.thumb)}" alt="">` : `<div class="ml-preview-ph">${esc(KIND_LABEL[tpl.kind])} · ${tpl.res}×${tpl.res / 2}${isProc ? ` · 地形种子 ${tpl.terrainSeed ?? 0}` : ''}</div>`}
                <p class="ml-msg">${isSurv ? `实测底图档案 · 固定网格 ${tpl.res}×${tpl.res / 2}（52 块实测板块与完整山河水系）` : `程序地形模板 · 锁定地形种子 ${tpl.terrainSeed ?? 0} · 网格 ${tpl.res}×${tpl.res / 2}`}</p>
            </div>`;

            const lockGeoReadonly = isProc;
            const geoDetails = `<details class="ml-geo-details" ${isHm ? 'open' : ''}>
                <summary><span>固定地理与自然参数（使用此模板时全部锁定）</span><small>${lockGeoReadonly ? '种子地形已锁定原始参数' : '展开/编辑'}</small></summary>
                <div class="lform ml-geo-grid">
                    <label>绘图网格<select id="mlRes" ${isSurv || isProc || processing ? 'disabled' : ''}>${G.Config.GRID_WIDTHS.map(w => {
                        const tooSmall = isHm && !!m && !m.source && m.width > w;
                        return `<option value="${w}" ${tpl.res === w ? 'selected' : ''} ${tooSmall ? 'disabled' : ''}>${w} × ${w / 2}${tooSmall ? '（小于源图）' : ''}</option>`;
                    }).join('')}</select></label>
                    ${geoSelect('radius', '星球大小', tpl.fixed['radius'], isSurv || lockGeoReadonly)}
                    ${geoSelect('climate', '气候基准', tpl.fixed['climate'], lockGeoReadonly)}
                    ${geoSelect('star', '恒星光照', tpl.fixed['star'], lockGeoReadonly)}
                    ${geoSelect('day', '自转一天长度', tpl.fixed['day'], lockGeoReadonly)}
                    ${geoSelect('spin', '自转方向', tpl.fixed['spin'], lockGeoReadonly)}
                    ${geoSelect('orbit', '公转与季节', tpl.fixed['orbit'], lockGeoReadonly)}
                    ${geoSelect('moons', '卫星与星环', tpl.fixed['moons'], lockGeoReadonly)}
                    ${geoSelect('lakes', '湖泊与内陆水体', tpl.fixed['lakes'], lockGeoReadonly)}
                    ${geoSelect('north', '北极大陆', tpl.fixed['north'], lockGeoReadonly)}
                    ${geoSelect('south', '南极大陆', tpl.fixed['south'], lockGeoReadonly)}
                    ${geoSelect('plates', '板块与构造', tpl.fixed['plates'], isSurv || lockGeoReadonly)}
                    ${geoSelect('land', '陆地占比', tpl.fixed['land'], lockGeoReadonly)}
                    ${geoSelect('structure', '大陆结构', tpl.fixed['structure'], lockGeoReadonly)}
                    ${geoSelect('coast', '海岸倾向', tpl.fixed['coast'], lockGeoReadonly)}
                    ${geoSelect('interior', '内陆地形倾向', tpl.fixed['interior'], lockGeoReadonly)}
                </div>
            </details>`;

            modal(
                isNew ? '导入固定地图模板' : '编辑地图模板：' + (tpl.name || ''),
                `<div class="ml-form">
                    ${hmSection}
                    <div class="lform">
                        <label>模板名称<input id="mlName" type="text" maxlength="60" placeholder="例如：中土世界、大陆东境" value="${esc(tpl.name || '')}"></label>
                        <label style="grid-column:1 / -1">模板简介（选填）<textarea id="mlDesc" rows="2" maxlength="300" placeholder="描述这张地图的地理特色、适用背景等">${esc(tpl.desc || '')}</textarea></label>
                    </div>
                    ${geoDetails}
                </div>`,
                `<button type="button" class="btn ghost" id="mlCancel" data-lm-close>取消</button><button type="button" class="btn primary" id="mlSave" ${processing || (isHm && !tpl.terrainInput) ? 'disabled' : ''}>保存到模板库</button>`
            );

            if (isHm && tpl.terrainInput && !curGray) {
                const prepOp = opSeq;
                G.MapImport.prepare(tpl.terrainInput).then(r => {
                    if (!formAlive(prepOp)) return;
                    curGray = r.gray;
                    paintPreviews();
                }).catch((err: unknown) => {
                    if (!formAlive(prepOp)) return;
                    const msg = $('mlImgMsg');
                    if (msg) msg.textContent = '高度图载入失败：' + (err instanceof Error ? err.message : String(err));
                });
            } else {
                paintPreviews();
            }

            const nameIn = $('mlName') as HTMLInputElement | null;
            const descIn = $('mlDesc') as HTMLTextAreaElement | null;
            if (nameIn) nameIn.oninput = () => { tpl.name = nameIn.value; tpl.label = nameIn.value; };
            if (descIn) descIn.oninput = () => { tpl.desc = descIn.value; };

            const imgPick = $('mlImgPick') as HTMLInputElement | null;
            if (imgPick) {
                imgPick.onchange = async () => {
                    const file = imgPick.files?.[0];
                    imgPick.value = '';
                    if (!file) return;
                    cancelWork();
                    const myOp = opSeq;
                    processing = true;
                    if (!tpl.name) { tpl.name = stripExt(file.name); tpl.label = tpl.name; }
                    renderForm();
                    const msg = $('mlImgMsg');
                    controller = new AbortController();
                    try {
                        const result = await G.MapImport.processFile(file, { W: tpl.res, H: tpl.res / 2 }, {
                            signal: controller.signal,
                            onProgress: text => { if (formAlive(myOp) && msg) msg.textContent = text; }
                        });
                        if (!formAlive(myOp)) return;
                        tpl.terrainInput = result.input;
                        curGray = result.gray;
                        tpl.thumb = thumbFromHeightmap(curGray, tpl.terrainInput);
                        processing = false;
                        renderForm();
                    } catch (err: unknown) {
                        if (!formAlive(myOp)) return;
                        processing = false;
                        renderForm();
                        if (!(err instanceof DOMException && err.name === 'AbortError')) {
                            const m2 = $('mlImgMsg');
                            if (m2) m2.textContent = '图片处理失败：' + (err instanceof Error ? err.message : String(err));
                        }
                    }
                };
            }

            const methodSel = $('mlMethod') as HTMLSelectElement | null;
            if (methodSel && tpl.terrainInput?.source) {
                methodSel.onchange = async () => {
                    const method = methodSel.value;
                    cancelWork();
                    const myOp = opSeq;
                    processing = true;
                    renderForm();
                    controller = new AbortController();
                    try {
                        const m0 = tpl.terrainInput!;
                        const blob = await G.WorldAssets.get(m0.source!.asset.hash);
                        if (!formAlive(myOp)) return;
                        const res = await G.MapImport.processFile(
                            new File([blob], m0.source!.asset.name, { type: m0.source!.asset.mime }),
                            { W: tpl.res, H: tpl.res / 2 },
                            { method, signal: controller.signal, onProgress: text => { if (formAlive(myOp)) { const el = $('mlImgMsg'); if (el) el.textContent = text; } } }
                        );
                        if (!formAlive(myOp)) return;
                        tpl.terrainInput = G.TerrainImport.validateInput({
                            ...res.input,
                            seaGray: clamp(Math.round((seaPercent(m0) * (2 ** res.input.bitDepth - 1)) / 100), 1, 2 ** res.input.bitDepth - 2),
                            minElevation: m0.minElevation,
                            maxElevation: m0.maxElevation,
                            intervention: m0.intervention
                        });
                        curGray = res.gray;
                        tpl.thumb = thumbFromHeightmap(curGray, tpl.terrainInput);
                        processing = false;
                        renderForm();
                    } catch (err: unknown) {
                        if (!formAlive(myOp)) return;
                        processing = false;
                        renderForm();
                        if (!(err instanceof DOMException && err.name === 'AbortError'))
                            toast('原图重算失败：' + (err instanceof Error ? err.message : String(err)));
                    }
                };
            }

            const resSel = $('mlRes') as HTMLSelectElement | null;
            if (resSel && isHm) {
                resSel.onchange = async () => {
                    const prevRes = tpl.res;
                    const nextRes = Number(resSel.value);
                    const m0 = tpl.terrainInput;
                    const src0 = m0?.source;
                    if (m0 && !src0 && (m0.width > nextRes || m0.height > nextRes / 2)) {
                        resSel.value = String(prevRes);
                        toast('目标网格小于当前高度图尺寸，请选择更大网格');
                        return;
                    }
                    if (m0 && src0 && (m0.width !== nextRes || m0.height !== nextRes / 2)) {
                        cancelWork();
                        const myOp = opSeq;
                        processing = true;
                        renderForm();
                        controller = new AbortController();
                        try {
                            const blob = await G.WorldAssets.get(src0.asset.hash);
                            if (!formAlive(myOp)) return;
                            const res = await G.MapImport.processFile(
                                new File([blob], src0.asset.name, { type: src0.asset.mime }),
                                { W: nextRes, H: nextRes / 2 },
                                { method: m0.processing?.method || 'auto', signal: controller.signal, onProgress: text => { if (formAlive(myOp)) { const el = $('mlImgMsg'); if (el) el.textContent = text; } } }
                            );
                            if (!formAlive(myOp)) return;
                            const nextInput = G.TerrainImport.validateInput({
                                ...res.input,
                                seaGray: clamp(Math.round((seaPercent(m0) * (2 ** res.input.bitDepth - 1)) / 100), 1, 2 ** res.input.bitDepth - 2),
                                minElevation: m0.minElevation,
                                maxElevation: m0.maxElevation,
                                intervention: m0.intervention
                            });
                            if (nextInput.width > nextRes || nextInput.height > nextRes / 2) {
                                throw new Error('重算后的高度图尺寸超过所选网格');
                            }
                            tpl.res = nextRes;
                            tpl.terrainInput = nextInput;
                            curGray = res.gray;
                            tpl.thumb = thumbFromHeightmap(curGray, tpl.terrainInput);
                        } catch (err: unknown) {
                            tpl.res = prevRes;
                            if (formAlive(myOp) && !(err instanceof DOMException && err.name === 'AbortError'))
                                toast('调整网格失败：' + (err instanceof Error ? err.message : String(err)));
                        } finally {
                            if (formAlive(myOp)) {
                                processing = false;
                                renderForm();
                            }
                        }
                    } else {
                        tpl.res = nextRes;
                    }
                };
            }

            const seaEl = $('mlSea') as HTMLInputElement | null;
            const maxEl = $('mlMax') as HTMLInputElement | null;
            const intEl = $('mlInt') as HTMLInputElement | null;
            if (seaEl && tpl.terrainInput) {
                seaEl.oninput = () => {
                    const curM = tpl.terrainInput!;
                    const maxV = 2 ** curM.bitDepth - 1;
                    curM.seaGray = clamp(Math.round((Number(seaEl.value) * maxV) / 100), 1, maxV - 1);
                    const out = $('mlSeaVal');
                    if (out) out.textContent = `${seaPercent(curM).toFixed(1)}%`;
                    paintPreviews();
                };
            }
            if (maxEl && tpl.terrainInput) {
                maxEl.oninput = () => {
                    const curM = tpl.terrainInput!;
                    const h = clamp(Number(maxEl.value), 500, 12e3);
                    curM.minElevation = clamp((curM.minElevation * h) / curM.maxElevation, -3e4, -0.01);
                    curM.maxElevation = h;
                    const out = $('mlMaxVal');
                    if (out) out.textContent = meters(h);
                    paintPreviews();
                };
            }
            if (intEl && tpl.terrainInput) {
                intEl.oninput = () => {
                    const curM = tpl.terrainInput!;
                    curM.intervention = clamp(Number(intEl.value), 0, 100);
                    const out = $('mlIntVal');
                    if (out) out.textContent = String(curM.intervention);
                };
            }

            const modalBody = $('libModalBody');
            if (modalBody) {
                for (const sel of Array.from(modalBody.querySelectorAll<HTMLSelectElement>('[data-ml-geo]'))) {
                    sel.onchange = () => {
                        const key = sel.dataset['mlGeo'];
                        if (!key) return;
                        tpl.fixed[key] = sel.value;
                        if (key === 'climate') tpl.climateCustom = false;
                    };
                }
            }

            const cancelBtn = $('mlCancel');
            if (cancelBtn) cancelBtn.onclick = () => cancelModalSession();

            const saveBtn = $('mlSave') as HTMLButtonElement | null;
            if (saveBtn) {
                saveBtn.onclick = async () => {
                    if (processing || saveBtn.disabled) return;
                    saveBtn.disabled = true;
                    try {
                        const nameVal = String(($('mlName') as HTMLInputElement | null)?.value || '').trim();
                        if (!nameVal) throw new Error('请填写地图模板名称');
                        tpl.name = nameVal.slice(0, 60);
                        tpl.label = tpl.name;
                        tpl.desc = String(($('mlDesc') as HTMLTextAreaElement | null)?.value || '').trim().slice(0, 300);
                        if (isHm) {
                            if (!tpl.terrainInput) throw new Error('请先上传一张世界地图图片');
                            if (tpl.terrainInput.width > tpl.res || tpl.terrainInput.height > tpl.res / 2)
                                throw new Error('高度图尺寸超过所选绘图网格，请先调整网格');
                            if (curGray) {
                                const prev = paintHeightmapToCanvas(document.createElement('canvas'), curGray, tpl.terrainInput, false);
                                if (prev.landFraction <= 0 || prev.landFraction >= 1)
                                    throw new Error('当前海平面使地图全为海洋或全为陆地，请调整海平面后再保存');
                                tpl.thumb = thumbFromHeightmap(curGray, tpl.terrainInput);
                            }
                        }
                        if (tpl.thumb) tpl.thumb = await shrinkThumb(tpl.thumb);
                        if (!formAlive()) return;
                        const saved = await saveCustomTemplateAsync(tpl, true);
                        if (!formAlive()) return;
                        cancelModalSession();
                        const host = $('libModal');
                        if (host) host.hidden = true;
                        toast(`已保存到固定地图模板库：「${saved.name}」，现在可在固定模板中选择`);
                    } catch (err: unknown) {
                        if (!formAlive()) return;
                        saveBtn.disabled = false;
                        alert('保存失败：' + (err instanceof Error ? err.message : String(err)));
                    }
                };
            }
        }

        renderForm();
    }

    function openImportDialog(initialTab = 'image'): void {
        let tab = initialTab;
        function renderTabs(): void {
            const tabToken = beginModalSession();
            let tabOp = 0;
            const worlds: MapLibSavedWorld[] = (() => {
                try {
                    return (G.WorldStore?.list() || []).filter(w => !w.builtin || Boolean(w.updated));
                } catch {
                    return [];
                }
            })();
            const body = `
                <div class="ml-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected="${tab === 'image'}" data-ml-tab="image">导入地图图片</button>
                    <button type="button" role="tab" aria-selected="${tab === 'zip'}" data-ml-tab="zip">导入模板包 / 存档</button>
                    <button type="button" role="tab" aria-selected="${tab === 'saved'}" data-ml-tab="saved">从本机世界提取 (${worlds.length})</button>
                </div>
                ${tab === 'image' ? `<div class="ml-tab-pane">
                    <p class="ml-intro">上传任意彩色世界地图、手绘大陆图或灰度高度图（PNG / JPG / WebP / BMP）。系统会自动识别海陆并生成高度图，导入后即可在「程序生成」和「空世界」的固定模板中反复使用。</p>
                    <label class="ml-drop"><input type="file" id="mlQuickImg" accept="image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp">
                        <b>选择地图图片文件</b>
                        <small>PNG、JPG、WebP、BMP · 建议 2:1 宽幅世界图 · 128 MB 以内</small>
                    </label>
                </div>` : tab === 'zip' ? `<div class="ml-tab-pane">
                    <p class="ml-intro">支持以下三类 ZIP 文件导入为固定地图模板：</p>
                    <ul class="ml-bullets">
                        <li><b>地图模板包（.planet-template.zip）</b>：从固定地图模板库导出的可分享模板包，一键还原全部底图与锁定参数。</li>
                        <li><b>实测底图档案（.planet.zip）</b>：与地球基准档案（<code>planet-forge-earth</code>）同格式的自定义实测星球底图。</li>
                        <li><b>世界存档（.planet.zip）</b>：将任意已导出的世界存档的地形、水系和地理参数提取为可重复使用的固定地图模板。</li>
                    </ul>
                    <label class="ml-drop"><input type="file" id="mlQuickZip" accept=".zip,application/zip">
                        <b>选择 .zip 模板包或世界存档</b>
                        <small>自动识别文件类型并校验资源完整性</small>
                    </label>
                    <p id="mlZipMsg" class="ml-msg" role="status"></p>
                </div>` : `<div class="ml-tab-pane">
                    <p class="ml-intro">将本机已保存的任意世界提取为固定地图模板（锁定其地形、海陆、板块与气候，人文与历史可重新自由推演）。</p>
                    ${worlds.length ? `<div class="ml-saved-list">${worlds.map((w, i) => {
                        const g = w.state ? G.Config.gridOf(w.state) : { W: 2176, H: 1088 };
                        const tag = w.state && G.Config.usesSurveyed(w.state) ? '实测底图' : w.state?.terrainInput ? '图纸地形' : '程序地形';
                        return `<button type="button" class="ml-saved-item" data-ml-world="${i}">
                            ${w.thumb ? `<img src="${esc(w.thumb)}" alt="">` : `<i class="ml-saved-ph"></i>`}
                            <span><b>${esc(w.name || '未命名世界')}</b><small>${tag} · ${g.W}×${g.H} · 种子 ${w.state?.seed ?? 0}</small></span>
                        </button>`;
                    }).join('')}</div>` : `<p class="ml-msg">本机还没有已推演的世界存档。你可以先导入地图图片或 .zip 存档。</p>`}
                    <p id="mlSavedMsg" class="ml-msg" role="status"></p>
                </div>`}`;
            modal('导入固定地图模板', body, `<button type="button" class="btn ghost" data-lm-close>取消</button>`);
            const bodyEl = $('libModalBody');
            if (!bodyEl) return;
            for (const b of Array.from(bodyEl.querySelectorAll<HTMLButtonElement>('[data-ml-tab]'))) {
                b.onclick = () => { tab = b.dataset['mlTab'] || 'image'; renderTabs(); };
            }
            const qi = $('mlQuickImg') as HTMLInputElement | null;
            if (qi) {
                qi.onchange = () => {
                    const file = qi.files?.[0];
                    qi.value = '';
                    if (file) void importAnyFile(file);
                };
            }
            const qz = $('mlQuickZip') as HTMLInputElement | null;
            if (qz) {
                qz.onchange = async () => {
                    const file = qz.files?.[0];
                    qz.value = '';
                    if (!file) return;
                    const myOp = ++tabOp;
                    const stillAlive = (): boolean => isSessionAlive(tabToken) && myOp === tabOp;
                    const msg = $('mlZipMsg');
                    if (msg) msg.textContent = '正在解析并校验压缩包…';
                    try {
                        await importZipFile(file, stillAlive);
                    } catch (err: unknown) {
                        if (stillAlive() && !isAbortError(err) && msg) {
                            msg.textContent = '导入失败：' + (err instanceof Error ? err.message : String(err));
                        }
                    }
                };
            }
            for (const wb of Array.from(bodyEl.querySelectorAll<HTMLButtonElement>('[data-ml-world]'))) {
                wb.onclick = async () => {
                    const rec = worlds[Number(wb.dataset['mlWorld'])];
                    if (!rec) return;
                    const myOp = ++tabOp;
                    const stillAlive = (): boolean => isSessionAlive(tabToken) && myOp === tabOp;
                    const msg = $('mlSavedMsg');
                    if (msg) msg.textContent = '正在提取地图模板…';
                    try {
                        const res = await extractFromSavedWorld(rec, { isAlive: stillAlive });
                        if (!stillAlive()) return;
                        openTemplateForm(res.template, { isNew: true, gray: res.gray || null });
                    } catch (err: unknown) {
                        if (stillAlive() && !isAbortError(err) && msg) {
                            msg.textContent = '提取失败：' + (err instanceof Error ? err.message : String(err));
                        }
                    }
                };
            }
        }
        renderTabs();
    }

    async function importZipFile(file: File, sessionGuard?: number | (() => boolean)): Promise<MapLibTemplate | null> {
        const isAlive = typeof sessionGuard === 'function'
            ? sessionGuard
            : typeof sessionGuard === 'number'
                ? () => isSessionAlive(sessionGuard)
                : undefined;
        let parsed: { direct: boolean; template: Partial<MapLibTemplate>; gray?: Uint8Array | Uint16Array };
        try {
            parsed = await parseZipForTemplate(file, isAlive ? { isAlive } : undefined);
        } catch (err: unknown) {
            if (isAbortError(err)) return null;
            throw err;
        }
        if (isAlive && !isAlive()) return null;
        if (parsed.direct) {
            const saved = await saveCustomTemplateAsync(parsed.template, true);
            if (isAlive) {
                if (isAlive()) {
                    cancelModalSession();
                    const host = $('libModal');
                    if (host) host.hidden = true;
                }
            } else {
                const host = $('libModal');
                if (host) host.hidden = true;
            }
            toast(`已导入地图模板：「${saved.name}」`);
            return saved;
        }
        openTemplateForm(parsed.template, { isNew: true, gray: parsed.gray || null });
        return null;
    }

    async function importImageFile(file: File): Promise<void> {
        const baseName = stripExt(file.name);
        const defaultRes = 2176;
        const draft: Partial<MapLibTemplate> = {
            id: newId(),
            name: baseName,
            label: baseName,
            desc: '',
            kind: 'heightmap',
            res: defaultRes,
            fixed: { ...DEFAULT_FIXED, newWorld: 'no' },
            terrainSeed: (crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff) || 1337
        };
        const controller = new AbortController();
        const token = beginModalSession(() => controller.abort());
        modal('导入地图图片', `<p class="ml-msg">正在分析图片「${esc(file.name)}」并生成高度图…</p>`, `<button type="button" class="btn ghost" data-lm-close>取消</button>`);
        try {
            const result = await G.MapImport.processFile(file, { W: defaultRes, H: defaultRes / 2 }, {
                signal: controller.signal,
                onProgress: text => {
                    if (!isSessionAlive(token)) return;
                    const el = $('libModalBody')?.querySelector('.ml-msg');
                    if (el) el.textContent = text;
                }
            });
            if (!isSessionAlive(token)) return;
            draft.terrainInput = result.input;
            draft.thumb = thumbFromHeightmap(result.gray, result.input);
            openTemplateForm(draft, { isNew: true, gray: result.gray });
        } catch (err: unknown) {
            if (!isSessionAlive(token)) return;
            cancelModalSession();
            const host = $('libModal');
            if (host) host.hidden = true;
            if (!(err instanceof DOMException && err.name === 'AbortError')) {
                alert('导入地图图片失败：' + (err instanceof Error ? err.message : String(err)));
            }
        }
    }

    async function importAnyFile(file: File | null | undefined): Promise<void> {
        if (!file) return;
        if (file.type?.startsWith('image/') || IMAGE_RE.test(file.name || '')) {
            await importImageFile(file);
            return;
        }
        const token = beginModalSession();
        modal('导入地图模板包', `<p class="ml-msg">正在解析并校验「${esc(file.name)}」…</p>`, `<button type="button" class="btn ghost" data-lm-close>取消</button>`);
        try {
            await importZipFile(file, token);
        } catch (err: unknown) {
            if (!isSessionAlive(token)) return;
            cancelModalSession();
            const host = $('libModal');
            if (host) host.hidden = true;
            alert('导入失败：' + (err instanceof Error ? err.message : String(err)));
        }
    }

    function randomSeed31(): number {
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
            return (crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff) || 1337;
        }
        return ((Math.random() * 0x7fffffff) | 0) || 1337;
    }

    function openSaveFromImport(terrainInput: MapLibHeightmapInput, worldName = '', radius = '6400'): void {
        const cloned = G.TerrainImport.validateInput(clone(terrainInput));
        const res = G.Config.GRID_WIDTHS.find(w => w >= cloned.width && w / 2 >= cloned.height) || 2176;
        const baseName = String(worldName || '').trim().slice(0, 60) || stripExt((cloned.source?.asset || cloned.asset).name);
        const draft: Partial<MapLibTemplate> = {
            id: newId(),
            name: baseName,
            label: baseName,
            desc: '',
            kind: 'heightmap',
            res,
            fixed: normalizeFixed({ ...DEFAULT_FIXED, radius: radius || '6400', newWorld: 'no' }, true),
            terrainInput: cloned,
            terrainSeed: randomSeed31()
        };
        openTemplateForm(draft, { isNew: true });
    }

    function ensureEnabledForUse(tpl: MapLibTemplate): boolean {
        if (selection().includes(tpl.id)) return true;
        const err = deskApi.setEnabled(tpl.id, true);
        if (err) {
            toast(err);
            return false;
        }
        return true;
    }

    function mountManager(container: Element | null, options: MapLibManagerOptions = {}): () => void {
        if (!container) return () => {};
        const mode = options.mode || 'manage';
        const filterKinds: Array<[string, string]> = [
            ['all', '全部'],
            ['surveyed', '实测底图'],
            ['heightmap', '图纸模板'],
            ['procedural', '种子地形']
        ];
        let activeFilter = 'all';
        let query = '';
        let currentId = options.selectedId || '';
        let alive = true;

        container.innerHTML = `<div class="ml-mgr" data-ml-mgr>
            <div class="ml-mgr-bar">
                <div class="ml-mgr-summary">
                    <span class="ml-mgr-count" data-ml-count></span>
                    <button type="button" class="btn ghost ml-mgr-sm" data-ml-op="all">全部启用</button>
                </div>
                <div class="ml-mgr-actions">
                    <button type="button" class="btn ghost ml-mgr-sm" data-ml-op="import-file">导入文件</button>
                    <button type="button" class="btn primary ml-mgr-sm" data-ml-op="import-dlg">＋ 导入地图模板</button>
                </div>
            </div>
            <div class="ml-mgr-tools">
                <div class="ml-mgr-filters" data-ml-filters role="group" aria-label="按模板类型筛选"></div>
                <label class="ml-mgr-search">
                    <input type="search" data-ml-search placeholder="按名称筛选地图模板" aria-label="按名称筛选地图模板">
                </label>
            </div>
            <div class="ml-mgr-split">
                <div class="ml-mgr-list" data-ml-list role="listbox" aria-label="固定地图模板列表"></div>
                <div class="ml-mgr-detail" data-ml-detail aria-live="polite"></div>
            </div>
        </div>`;

        const root = container.querySelector('[data-ml-mgr]') as HTMLElement | null;
        if (!root) return () => {};
        const countEl = root.querySelector('[data-ml-count]') as HTMLElement | null;
        const allBtn = root.querySelector('[data-ml-op="all"]') as HTMLButtonElement | null;
        const filtersEl = root.querySelector('[data-ml-filters]') as HTMLElement | null;
        const searchEl = root.querySelector('[data-ml-search]') as HTMLInputElement | null;
        const listEl = root.querySelector('[data-ml-list]') as HTMLElement | null;
        const detailEl = root.querySelector('[data-ml-detail]') as HTMLElement | null;

        function filteredRows(all: MapLibTemplate[]): MapLibTemplate[] {
            const q = query.trim().toLowerCase();
            return all.filter(t => (activeFilter === 'all' || t.kind === activeFilter) && (!q || t.name.toLowerCase().includes(q)));
        }

        function renderDetailPanel(all: MapLibTemplate[], en: Set<string>): void {
            if (!detailEl) return;
            const cur = all.find(t => t.id === currentId) || null;
            options.onSelect?.(cur);
            if (!cur) {
                detailEl.innerHTML = `<p class="ml-mgr-empty">从左侧选择一个地图模板查看详情，或点击上方「＋ 导入地图模板」添加新底图。</p>`;
                return;
            }
            const on = en.has(cur.id);
            const canEdit = !cur.builtin;
            const canDelete = !cur.builtin;
            const useBar = mode === 'upload'
                ? `<div class="ml-mgr-use">
                    <button type="button" class="btn primary ml-mgr-sm" data-ml-op="use-proc">${on ? '用此模板程序生成' : '启用并用于程序生成'}</button>
                    <button type="button" class="btn ghost ml-mgr-sm" data-ml-op="use-blank">${on ? '用此模板进入空世界' : '启用并进入空世界'}</button>
                </div>`
                : options.onPick
                    ? `<div class="ml-mgr-use">
                        <button type="button" class="btn primary ml-mgr-sm" data-ml-op="pick">${on ? '选用此模板' : '启用并选用此模板'}</button>
                    </div>`
                    : '';
            detailEl.innerHTML = `<header class="ml-mgr-dhead">
                <div class="ml-mgr-dtitle">
                    <h4>${esc(cur.name)}</h4>
                    <span class="ml-mgr-badge">${esc(KIND_LABEL[cur.kind] || cur.kind)} · ${cur.builtin ? '内置基准' : '已导入'}</span>
                </div>
                <p class="ml-mgr-dmeta">${esc(deskApi.meta(cur))}</p>
                <div class="ml-mgr-dacts">
                    <button type="button" class="ml-mgr-use-toggle" role="switch" aria-checked="${String(on)}" data-ml-toggle="${esc(cur.id)}"><i></i>${on ? '已启用' : '未启用'}</button>
                    <span class="ml-mgr-gap"></span>
                    ${canEdit ? `<button type="button" class="btn ghost ml-mgr-sm" data-ml-op="edit">编辑</button>` : ''}
                    <button type="button" class="btn ghost ml-mgr-sm" data-ml-op="export">导出模板包</button>
                    ${canDelete ? `<button type="button" class="btn ghost danger ml-mgr-sm" data-ml-op="delete">删除</button>` : ''}
                </div>
                ${useBar}
            </header>
            <div class="ml-mgr-dbody">${detailHtml(cur)}</div>`;
        }

        function render(): void {
            if (!alive || !root) return;
            const all = list();
            const en = new Set(selection(all));
            const enabledCount = all.filter(t => en.has(t.id)).length;
            if (countEl) countEl.innerHTML = `已启用 <b>${enabledCount}</b> / ${all.length} 个模板`;
            if (allBtn) allBtn.disabled = enabledCount === all.length;

            if (filtersEl) {
                filtersEl.innerHTML = filterKinds.map(([k, label]) => {
                    const items = k === 'all' ? all : all.filter(t => t.kind === k);
                    const onCnt = items.filter(t => en.has(t.id)).length;
                    return `<button type="button" class="ml-mgr-fbtn${activeFilter === k ? ' on' : ''}" aria-pressed="${String(activeFilter === k)}" data-ml-filter="${esc(k)}">${esc(label)} <small>${onCnt}/${items.length}</small></button>`;
                }).join('');
            }

            const rows = filteredRows(all);
            if (!rows.some(t => t.id === currentId)) {
                currentId = rows[0]?.id || '';
            }
            if (listEl) {
                if (!rows.length) {
                    listEl.innerHTML = `<p class="ml-mgr-empty">${query.trim() ? `没有名称含「${esc(query.trim())}」的地图模板。` : '这一分类下还没有地图模板。'}</p>`;
                } else {
                    listEl.innerHTML = rows.map(t => {
                        const on = en.has(t.id);
                        const cur = t.id === currentId;
                        const media = t.thumb
                            ? `<img class="ml-mgr-thumb" src="${esc(t.thumb)}" alt="">`
                            : `<span class="ml-mgr-thumb ml-mgr-thumb-ph">${esc(KIND_LABEL[t.kind] || '模板')}</span>`;
                        return `<div class="ml-mgr-row${cur ? ' on' : ''}${on ? '' : ' is-off'}" role="option" tabindex="${cur ? '0' : '-1'}" aria-selected="${String(cur)}" data-ml-row="${esc(t.id)}">
                            <button type="button" class="ml-mgr-switch" role="switch" aria-checked="${String(on)}" aria-label="${esc((on ? '停用 ' : '启用 ') + t.name)}" data-ml-toggle="${esc(t.id)}"><i></i></button>
                            ${media}
                            <span class="ml-mgr-row-txt">
                                <b>${esc(t.name)}</b>
                                <small>${esc(KIND_LABEL[t.kind] || t.kind)} · ${t.builtin ? '内置' : '已导入'} · ${t.res}×${t.res / 2}</small>
                            </span>
                        </div>`;
                    }).join('');
                }
            }
            renderDetailPanel(all, en);
        }

        function currentTemplate(): MapLibTemplate | null {
            return list().find(t => t.id === currentId) || null;
        }

        function selectRow(id: string): void {
            currentId = id;
            const all = list();
            const en = new Set(selection(all));
            if (listEl) {
                for (const r of Array.from(listEl.querySelectorAll<HTMLElement>('[data-ml-row]'))) {
                    const isCur = r.dataset['mlRow'] === id;
                    r.classList.toggle('on', isCur);
                    r.setAttribute('aria-selected', String(isCur));
                    r.tabIndex = isCur ? 0 : -1;
                }
            }
            renderDetailPanel(all, en);
        }

        const onClick = (ev: Event): void => {
            const target = ev.target;
            if (!(target instanceof Element)) return;
            const filterBtn = target.closest<HTMLElement>('[data-ml-filter]');
            if (filterBtn) {
                activeFilter = filterBtn.dataset['mlFilter'] || 'all';
                render();
                return;
            }
            const toggleBtn = target.closest<HTMLElement>('[data-ml-toggle]');
            if (toggleBtn) {
                ev.stopPropagation();
                const id = toggleBtn.dataset['mlToggle'] || '';
                const on = !selection().includes(id);
                const err = deskApi.setEnabled(id, on);
                if (err) toast(err);
                render();
                return;
            }
            const opBtn = target.closest<HTMLElement>('[data-ml-op]');
            if (opBtn) {
                const op = opBtn.dataset['mlOp'];
                if (op === 'all') {
                    deskApi.enableAll();
                    render();
                } else if (op === 'import-file') {
                    deskApi.importFile();
                } else if (op === 'import-dlg') {
                    openImportDialog('image');
                } else {
                    const cur = currentTemplate();
                    if (!cur) return;
                    if (op === 'edit') {
                        deskApi.edit(cur);
                    } else if (op === 'export') {
                        void deskApi.exportEnabled(cur);
                    } else if (op === 'delete') {
                        if (deskApi.remove(cur)) {
                            currentId = '';
                            render();
                        }
                    } else if (op === 'use-proc') {
                        if (ensureEnabledForUse(cur)) options.onUseProcedural?.(cur);
                    } else if (op === 'use-blank') {
                        if (ensureEnabledForUse(cur)) options.onUseBlank?.(cur);
                    } else if (op === 'pick') {
                        if (ensureEnabledForUse(cur)) options.onPick?.(cur);
                    }
                }
                return;
            }
            const row = target.closest<HTMLElement>('[data-ml-row]');
            if (row) {
                selectRow(row.dataset['mlRow'] || '');
            }
        };

        const onKey = (ev: KeyboardEvent): void => {
            const target = ev.target;
            if (!(target instanceof HTMLElement)) return;
            const row = target.closest<HTMLElement>('[data-ml-row]');
            if (!row || target !== row) return;
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
                ev.preventDefault();
                const next = ev.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
                if (next instanceof HTMLElement && next.dataset['mlRow']) {
                    selectRow(next.dataset['mlRow']);
                    next.focus();
                    next.scrollIntoView({ block: 'nearest' });
                }
            } else if (ev.key === ' ' || ev.key === 'Enter') {
                ev.preventDefault();
                const sw = row.querySelector<HTMLElement>('[data-ml-toggle]');
                sw?.click();
            }
        };

        const onSearch = (): void => {
            query = searchEl ? searchEl.value : '';
            render();
        };

        const onMapChange = (ev: Event): void => {
            if (!alive || !root.isConnected) {
                destroy();
                return;
            }
            const detail = (ev as CustomEvent<{ addedId?: string }>).detail;
            if (detail?.addedId) {
                currentId = detail.addedId;
                activeFilter = 'all';
                if (query) {
                    query = '';
                    if (searchEl) searchEl.value = '';
                }
            }
            render();
        };

        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKey);
        searchEl?.addEventListener('input', onSearch);
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('maplib-change', onMapChange);
        }

        function destroy(): void {
            if (!alive) return;
            alive = false;
            root?.removeEventListener('click', onClick);
            root?.removeEventListener('keydown', onKey);
            searchEl?.removeEventListener('input', onSearch);
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('maplib-change', onMapChange);
            }
        }

        render();
        void init().then(() => {
            if (alive && root.isConnected) render();
        }).catch(() => {});

        return destroy;
    }

    let overlayEl: HTMLElement | null = null;
    let overlayUnmount: (() => void) | null = null;
    let overlayOptions: MapLibShowOptions | null = null;
    let overlayAddedId: string | null = null;
    let overlaySelectedTpl: MapLibTemplate | null = null;
    let overlayOpener: HTMLElement | null = null;
    let overlayOnChange: ((ev: Event) => void) | null = null;

    function isOpen(): boolean {
        return !!overlayEl && !overlayEl.hidden;
    }

    function syncOverlayPick(): void {
        if (!overlayEl) return;
        const pickBtn = overlayEl.querySelector('#mlOvPick') as HTMLButtonElement | null;
        if (!pickBtn) return;
        const canPick = Boolean(overlayOptions?.allowPick || overlayOptions?.onPick);
        pickBtn.hidden = !canPick;
        if (!canPick) return;
        const tpl = overlaySelectedTpl;
        pickBtn.disabled = !tpl;
        if (tpl) {
            const on = selection().includes(tpl.id);
            pickBtn.textContent = on ? `选用「${tpl.name}」` : `启用并选用「${tpl.name}」`;
        } else {
            pickBtn.textContent = '选用此模板';
        }
    }

    function pickAndClose(tpl: MapLibTemplate): void {
        if (!ensureEnabledForUse(tpl)) return;
        const onPick = overlayOptions?.onPick;
        close(tpl.id);
        onPick?.(tpl);
    }

    function ensureOverlay(): HTMLElement | null {
        if (overlayEl && overlayEl.isConnected) return overlayEl;
        if (typeof document === 'undefined' || !document.body) return null;
        const ov = document.createElement('div');
        ov.className = 'overlay ml-mgr-overlay';
        ov.id = 'mapLibOverlay';
        ov.hidden = true;
        ov.innerHTML = `<div class="card wiz ml-mgr-card" role="dialog" aria-modal="true" aria-labelledby="mlOvTitle">
            <header class="wiz-head ml-ov-head">
                <div>
                    <h2 id="mlOvTitle">固定地图模板库</h2>
                    <p>浏览、启停、编辑、导入（图片 / 模板包 / 本机世界提取）或导出固定地图模板</p>
                </div>
                <button type="button" class="x" id="mlOvClose" aria-label="关闭">×</button>
            </header>
            <div class="wiz-body ml-ov-body" id="mlOvBody"></div>
            <footer class="wiz-foot ml-ov-foot">
                <button type="button" class="btn ghost" id="mlOvBack">← 返回</button>
                <button type="button" class="btn primary" id="mlOvPick" hidden>选用此模板</button>
            </footer>
        </div>`;
        document.body.appendChild(ov);
        ov.addEventListener('click', (ev: Event) => {
            if (ev.target === ov) close();
        });
        ov.querySelector('#mlOvClose')?.addEventListener('click', () => close());
        ov.querySelector('#mlOvBack')?.addEventListener('click', () => close());
        ov.querySelector('#mlOvPick')?.addEventListener('click', () => {
            if (overlaySelectedTpl) pickAndClose(overlaySelectedTpl);
        });
        overlayEl = ov;
        return ov;
    }

    function close(pickedId?: string | null): void {
        if (!overlayEl || overlayEl.hidden) return;
        const host = $('libModal');
        if (host && !host.hidden && modalOwned) {
            cancelModalSession();
            host.hidden = true;
        }
        overlayUnmount?.();
        overlayUnmount = null;
        if (overlayOnChange && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('maplib-change', overlayOnChange);
        }
        overlayOnChange = null;
        const opts = overlayOptions;
        const addedId = overlayAddedId;
        const finalPicked = pickedId || null;
        overlayOptions = null;
        overlayAddedId = null;
        overlaySelectedTpl = null;
        overlayEl.hidden = true;
        try {
            window.dispatchEvent(new CustomEvent('maplib-close', { detail: { addedId, pickedId: finalPicked } }));
        } catch {
            /* ignore headless */
        }
        opts?.onClose?.({ addedId, pickedId: finalPicked });
        try {
            overlayOpener?.focus?.({ preventScroll: true });
        } catch {
            /* ignore */
        }
        overlayOpener = null;
    }

    function show(options: MapLibShowOptions = {}): void {
        if (isOpen()) close(null);
        const ov = ensureOverlay();
        if (!ov) return;
        overlayOpener = typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null;
        overlayOptions = options;
        overlayAddedId = null;
        overlaySelectedTpl = null;
        overlayOnChange = (ev: Event) => {
            const detail = (ev as CustomEvent<{ addedId?: string }>).detail;
            if (detail?.addedId) overlayAddedId = detail.addedId;
            syncOverlayPick();
        };
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('maplib-change', overlayOnChange);
        }
        const body = ov.querySelector('#mlOvBody');
        const allowPick = Boolean(options.allowPick || options.onPick);
        overlayUnmount = mountManager(body, {
            mode: 'manage',
            ...(options.selectedId ? { selectedId: options.selectedId } : {}),
            onSelect: tpl => {
                overlaySelectedTpl = tpl;
                syncOverlayPick();
            },
            ...(allowPick ? { onPick: pickAndClose } : {})
        });
        ov.hidden = false;
        syncOverlayPick();
        try {
            (ov.querySelector('#mlOvBack') as HTMLElement | null)?.focus?.({ preventScroll: true });
        } catch {
            /* ignore */
        }
    }

    function detailHtml(l: MapLibTemplate): string {
        const grid = `${l.res} × ${l.res / 2}`;
        const qLabel = (id: string): string => {
            const q = G.Config.Q.find(x => x.id === id);
            if (!q) return '';
            if (l.kind === 'surveyed' && id === 'plates') return '52 块实测板块';
            if (id === 'climate' && l.climateCustom) return `自定义（${Number(l.tempBias) >= 0 ? '+' : ''}${l.tempBias}°C · ${Number(l.moisture).toFixed(2)}×）`;
            const o = G.Config.optOf(q, l.fixed[id]);
            return o ? o[1] : String(l.fixed[id] ?? '');
        };
        const fixedRows = Object.keys(l.fixed).map(k => {
            const q = G.Config.Q.find(x => x.id === k);
            if (!q) return '';
            return `<li><b>${esc(q.t)}<em>${esc(qLabel(k))}</em></b></li>`;
        }).join('');
        const preview = l.thumb
            ? `<figure class="ml-detail-fig"><img src="${esc(l.thumb)}" alt="${esc(l.name)}"></figure>`
            : `<div class="ml-detail-ph">${esc(KIND_LABEL[l.kind] || '固定地图')} · ${grid}</div>`;
        return `${preview}
            ${l.desc ? `<p class="lm-note">${esc(l.desc)}</p>` : ''}
            <dl class="sstats ld-stats">
                <div><dt>模板类型</dt><dd>${esc(KIND_LABEL[l.kind] || l.kind)}</dd></div>
                <div><dt>固定网格</dt><dd>${grid}</dd></div>
                <div><dt>星球半径</dt><dd>${esc(l.fixed['radius'] || '6371')} km</dd></div>
                <div><dt>气候基准</dt><dd>${esc(qLabel('climate'))}</dd></div>
                <div><dt>锁定地理项</dt><dd>${Object.keys(l.fixed).length} 项</dd></div>
                <div><dt>${l.kind === 'heightmap' ? '算法介入' : l.kind === 'procedural' ? '地形种子' : '板块构造'}</dt><dd>${l.kind === 'heightmap' ? `${l.terrainInput?.intervention ?? 0} / 100` : l.kind === 'procedural' ? String(l.terrainSeed ?? 0) : '52 块实测'}</dd></div>
            </dl>
            <h5>已锁定的地理与自然参数 <small>使用该模板时全部只读</small></h5>
            <ul class="dview">${fixedRows}</ul>`;
    }

    function bind(): void {
        const fileInput = $('mapLibFile') as HTMLInputElement | null;
        if (fileInput) {
            fileInput.onchange = async () => {
                const f = fileInput.files?.[0];
                fileInput.value = '';
                if (f) await importAnyFile(f);
            };
        }
        const host = $('libModal');
        if (host && typeof MutationObserver !== 'undefined') {
            new MutationObserver(() => {
                if (host.hidden) cancelModalSession();
            }).observe(host, { attributes: true, attributeFilter: ['hidden'] });
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('library-close', () => { cancelModalSession(); });
            window.addEventListener('storage', (ev: StorageEvent) => {
                if (!useNative && (ev.key === CUS || ev.key === SEL || ev.key === null)) {
                    notifyChange();
                }
            });
            window.addEventListener('keydown', (ev: KeyboardEvent) => {
                if (ev.key !== 'Escape') return;
                const modalHost = $('libModal');
                if (modalHost && !modalHost.hidden && modalOwned) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    cancelModalSession();
                    modalHost.hidden = true;
                    return;
                }
                if (isOpen()) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    close();
                }
            }, true);
        }
    }
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bind) : bind();

    const deskApi = {
        kind: 'map',
        title: '地图库',
        unit: '个地图模板',
        cap: '已启用，可在创建世界「固定模板」中选择',
        importLabel: '导入文件',
        exportLabel: '导出当前',
        createLabel: '＋ 导入地图模板',
        note: '固定地图模板会在「程序生成」和「空世界」中锁定全部地理与自然参数，人文、军事、历史与魔法仍可自由编辑。支持导入地图图片（PNG/JPG/WebP/BMP）、.planet.zip 存档、实测底图档案或地图模板包。',
        load: () => init(),
        list: () => list(),
        enabled: () => selection(),
        setEnabled(id: string, on: boolean): string {
            if (useNative && nativeCorrupt) return '原生地图模板清单损坏，已禁止覆写以保护原数据';
            const all = list();
            let sel = selection(all);
            if (on) {
                if (!sel.includes(id)) sel.push(id);
            } else {
                if (sel.length <= 1 && sel.includes(id)) return '至少保留一个已启用的地图模板。';
                sel = sel.filter(x => x !== id);
            }
            if (useNative) {
                nativeSelCache = sel;
                notifyChange();
                void runNativeMutation((curCustom, curSel) => {
                    const allCommitted = builtinList().concat(curCustom);
                    let nextSel = selectionFrom(allCommitted, curSel);
                    if (on) {
                        if (!nextSel.includes(id)) nextSel.push(id);
                    } else {
                        if (nextSel.length <= 1 && nextSel.includes(id)) throw new Error('至少保留一个已启用的地图模板。');
                        nextSel = nextSel.filter(x => x !== id);
                    }
                    return { result: nextSel, nextSel };
                }).then(
                    () => notifyChange(),
                    (err: unknown) => {
                        syncNativeCacheToCommitted();
                        notifyChange();
                        toast('更新原生地图模板启用状态失败：' + (err instanceof Error ? err.message : String(err)));
                    }
                );
                return '';
            }
            try {
                putStore(SEL, sel, false);
            } catch (err: unknown) {
                return err instanceof Error ? err.message : String(err);
            }
            notifyChange();
            return '';
        },
        enableAll(): void {
            if (useNative && nativeCorrupt) {
                toast('原生地图模板清单损坏，已禁止覆写以保护原数据');
                return;
            }
            const sel = list().map(t => t.id);
            if (useNative) {
                nativeSelCache = sel;
                notifyChange();
                void runNativeMutation(curCustom => {
                    const nextSel = builtinList().concat(curCustom).map(t => t.id);
                    return { result: nextSel, nextSel };
                }).then(
                    () => notifyChange(),
                    (err: unknown) => {
                        syncNativeCacheToCommitted();
                        notifyChange();
                        toast('更新原生地图模板启用状态失败：' + (err instanceof Error ? err.message : String(err)));
                    }
                );
                return;
            }
            putStore(SEL, sel, true);
            notifyChange();
        },
        filters: (): Array<[string, string]> => [['surveyed', '实测底图'], ['heightmap', '图纸模板'], ['procedural', '种子地形']],
        filterOf: (l: MapLibTemplate): string => l.kind,
        row(l: MapLibTemplate) {
            return {
                thumb: l.thumb || '',
                tag: KIND_LABEL[l.kind] || l.kind,
                origin: l.builtin ? '内置' : '已导入',
                size: `${l.res}×${l.res / 2}`,
                sample: l.desc || (l.kind === 'procedural' ? `锁定地形种子 ${l.terrainSeed ?? 0}` : '固定地理与地形底图')
            };
        },
        meta: (l: MapLibTemplate): string =>
            `${KIND_LABEL[l.kind] || l.kind} · ${l.builtin ? '内置基准' : '已导入自定义模板'} · 网格 ${l.res}×${l.res / 2} · 半径 ${l.fixed['radius'] || '6371'} km`,
        detail: (l: MapLibTemplate): string => detailHtml(l),
        canEdit: (l: MapLibTemplate): boolean => !l.builtin,
        canCopy: (): boolean => false,
        canReset: (): boolean => false,
        canDelete: (l: MapLibTemplate): boolean => !l.builtin,
        edit: (l: MapLibTemplate): void => openTemplateForm(l, { isNew: false }),
        copy: (): void => { /* unused for map templates */ },
        create: (): void => openImportDialog('image'),
        reset: (): boolean => false,
        remove(l: MapLibTemplate): boolean {
            if (l.builtin) return false;
            const sel = selection();
            if (sel.includes(l.id) && sel.length <= 1) {
                alert('至少保留一个已启用的地图模板');
                return false;
            }
            if (!confirm(`从固定地图模板库中删除「${l.name}」？已使用该模板推演并保存的世界不受影响。`)) return false;
            return removeCustomTemplate(l.id);
        },
        importFile(): void {
            const inp = $('mapLibFile');
            if (inp) inp.click();
            else openImportDialog('image');
        },
        exportEnabled: async (cur?: MapLibTemplate): Promise<void> => {
            const target = cur || list()[0];
            if (!target) return;
            try {
                await exportTemplate(target);
            } catch (err: unknown) {
                alert('导出地图模板失败：' + (err instanceof Error ? err.message : String(err)));
            }
        }
    };

    G.MapLib = {
        init,
        list,
        customList,
        enabledList,
        get,
        selectedCount,
        assetHashes,
        show,
        close,
        isOpen,
        mountManager,
        openSaveFromImport,
        openImportDialog,
        importAnyFile,
        importZipFile,
        parseZipForTemplate,
        exportTemplate,
        archiveSurveyed,
        loadSurveyed,
        loadBlankGeography,
        saveCustomTemplate,
        saveCustomTemplateAsync,
        removeCustomTemplate,
        desk: deskApi
    };
})(globalThis as typeof globalThis & MapLibScope);
