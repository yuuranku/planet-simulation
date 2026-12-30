    const CSim: any = {};
    const oceanLevel = -3200;
    CSim.VERSION = 1;
    // 地理块用物理全分辨率坐标，空表不分配全图字段。
    const geoColumnsSim = {
        geoRockIdx: Int32Array, geoRockVal: Uint8Array, geoOreIdx: Int32Array, geoOreKind: Uint8Array,
        geoOreGrade: Uint8Array, geoSpringIdx: Int32Array, geoSpringFlow: Uint16Array,
        geoWadiAnchors: Float32Array, geoWadiMode: Uint8Array
    };
    const geoKeysSim = Object.keys(geoColumnsSim) as (keyof typeof geoColumnsSim)[];
    function emptyGeoSim(W: number, H: number): CreationGeoBlock {
        return {
            geoEditMeta: {version: 1, W, H, rev: 0}, geoRockIdx: new Int32Array(), geoRockVal: new Uint8Array(),
            geoOreIdx: new Int32Array(), geoOreGrade: new Uint8Array(), geoOreKind: new Uint8Array(),
            geoSpringIdx: new Int32Array(), geoSpringFlow: new Uint16Array(),
            geoWadiAnchors: new Float32Array(), geoWadiMode: new Uint8Array()
        };
    }
    function validateGeoSim(doc: CreationGeoBlock & { W: number; H: number }) {
        const meta = doc.geoEditMeta;
        if (meta === undefined && !geoKeysSim.some(k => Object.hasOwn(doc, k))) return;
        if (!meta || meta.version !== 1 || meta.W !== doc.W * 2 || meta.H !== doc.H * 2 ||
            !Number.isSafeInteger(meta.rev) || meta.rev < 0 || meta.rev >= Number.MAX_SAFE_INTEGER ||
            geoKeysSim.some(k => !(doc[k] instanceof geoColumnsSim[k]))) throw Error('地理底稿版本或网格无效');
        const valid = (a: Int32Array, kinds?: Uint8Array) => a.every((v, i) =>
            v >= 0 && v < meta.W * meta.H && (!i || v > a[i-1] || !!kinds && v === a[i-1] && kinds[i] > kinds[i-1]));
        const max = meta.W * meta.H;
        if (doc.geoRockIdx.length > max || doc.geoSpringIdx.length > max || doc.geoOreIdx.length > Math.min(12 * max, 262144) ||
            doc.geoWadiMode.length > 32768 || !valid(doc.geoRockIdx) || !valid(doc.geoSpringIdx) || !valid(doc.geoOreIdx, doc.geoOreKind) ||
            doc.geoRockIdx.length !== doc.geoRockVal.length || doc.geoRockVal.some(v => v > 8 && v !== 255) ||
            doc.geoSpringIdx.length !== doc.geoSpringFlow.length || doc.geoOreIdx.length !== doc.geoOreGrade.length ||
            doc.geoOreIdx.length !== doc.geoOreKind.length || doc.geoOreKind.some(v => v >= 12) ||
            doc.geoWadiAnchors.length !== 2 * doc.geoWadiMode.length ||
            !doc.geoWadiAnchors.every(v => v >= 0 && v <= 1) || doc.geoWadiMode.some(v => v > 2))
            throw Error('地理底稿索引或取值无效');
    }
    type GeoDocSim = CreationGeoBlock & { W: number; H: number };
    function geoInputSim(doc: GeoDocSim): CreationGeoBlock {
        validateGeoSim(doc);
        if (!doc.geoEditMeta) return emptyGeoSim(2 * doc.W, 2 * doc.H);
        const block = { geoEditMeta: { ...doc.geoEditMeta } };
        for (const k of geoKeysSim) Object.assign(block, { [k]: doc[k].slice() });
        return block as CreationGeoBlock;
    }
    CSim.geoInput = geoInputSim;
    // 只对稀疏锚点建桶，依次投影到改道后的真实线段，避免按锚点数反复扫描整张河网。
    function snapWadiSim(block: CreationGeoBlock, field: Pick<GeoHydroChannels, 'offs' | 'pts'>): Int32Array {
        const { W, H } = block.geoEditMeta, { offs, pts } = field;
        const a = block.geoWadiAnchors, hits = new Int32Array(block.geoWadiMode.length).fill(-1);
        if (!hits.length) return hits;
        // 河道消失时保留原锚点待下次恢复，不能跨流域吸到远处的河上。
        const radius = Math.max(5, W / 128), cols = Math.max(1, Math.floor(W / radius)), side = W / cols;
        const best = new Float64Array(hits.length).fill(radius * radius);
        const buckets = new Map<number, number[]>();
        const bucket = (x: number, y: number) => y * cols + ((x % cols + cols) % cols);
        for (let i = 0; i < hits.length; i++) {
            const key = bucket(Math.floor(a[2*i] * cols), Math.floor(a[2*i+1] * H / side));
            const list = buckets.get(key);
            if (list) list.push(i);
            else buckets.set(key, [i]);
        }
        for (let r = 0; r + 1 < offs.length; r++) {
            const stop = offs[r + 1];
            for (let v = offs[r]; v < stop; v++) {
                if (v === stop - 1 && v !== offs[r]) break;
                const k = v * 7, j = Math.min(v + 1, stop - 1) * 7;
                const x = pts[k], y = pts[k + 1], dy = pts[j+1] - y;
                const dx = pts[j] - x - Math.round((pts[j] - x) / W) * W;
                const x0 = Math.floor((x + Math.min(dx, 0) - radius) / side);
                const x1 = Math.floor((x + Math.max(dx, 0) + radius) / side);
                const y0 = Math.floor((y + Math.min(dy, 0) - radius) / side);
                const y1 = Math.floor((y + Math.max(dy, 0) + radius) / side);
                for (let bx = x0; bx <= x1; bx++) for (let by = y0; by <= y1; by++) {
                    const list = buckets.get(bucket(bx, by));
                    if (!list) continue;
                    for (const i of list) {
                        const ax = a[2*i] * W - x, px = ax - Math.round(ax / W) * W, py = a[2*i+1] * H - y;
                        const t = clampSim((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1);
                        const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
                        if (d < best[i]) { best[i] = d; hits[i] = r; }
                    }
                }
            }
        }
        return hits;
    }
    CSim.snapWadi = snapWadiSim;
    CSim.sameGeo = (a: Partial<CreationGeoBlock>, b: Partial<CreationGeoBlock>) =>
        geoKeysSim.every(k => (a[k]?.length || 0) === (b[k]?.length || 0) &&
            (!a[k] || a[k].every((v, i) => v === b[k]?.[i])));
    CSim.LABELS = ['country', 'province', 'culture', 'language', 'religion'];
    // Physical settings shared by the editor and its Worker. Individual human
    // layer counts and libraries never change the computed climate or hydrology.
    CSim.natureConfigKey = (cfg: Record<string, unknown> & {
        rolls?: {t?: number; c?: number; m?: number}; magic?: unknown; geoV?: number; geoEditRev?: number; geoMods?: GeoModifiers; climateV: number;
    }) => {
        const keys = ['seed', 'W', 'H', 'rules', 'radius', 'northPole', 'southPole', 'polarArea', 'flux', 'day', 'retro',
            'yearDays', 'tilt', 'moons', 'moonCount', 'plates', 'activity', 'land', 'cores', 'coreSpread', 'coast', 'interior',
            'structIdx', 'newWorld', 'tempBias', 'moisture', 'lakeFactor'];
        // 气候规则 2 起才追加版本号，旧世界的键保持原样
        return JSON.stringify([...keys.map(k => cfg[k]), cfg.rolls?.t || 0, cfg.rolls?.c || 0, cfg.magic, cfg.rolls?.m || 0, cfg.geoV || 1, cfg.geoEditRev || 0, ...(cfg.geoMods ? [cfg.geoMods] : []), ...(cfg.climateV >= 2 ? [cfg.climateV] : [])]);
    };
    CSim.TABLE = { country: 'countries', province: 'provinces', culture: 'cultures', language: 'languages', religion: 'religions' };
    // 草稿用实体 ID，发布后的世界用各表的下标。国家属性与居民分布独立。
    CSim.COUNTRY_LINKS = [
        ['culture', 'culture', 'civ', '主体文明'],
        ['language', 'language', 'language', '官方语言'],
        ['religion', 'religion', 'religion', '国教'],
        ['liege', 'country', 'liege', '宗主国']
    ].map(([key,layer,field,label]) => ({key,layer,field,label,
        selected:key+'Override', current:'current'+key[0].toUpperCase()+key.slice(1)}));
    CSim.SUBJECT_KINDS = ['submit', 'tributary', 'colony', 'satellite', 'protectorate'];
    CSim.clearSubject = (c: { electorOverride?: boolean; vassalKindOverride?: string; isElector?: boolean; vassalKind?: string; protectorate?: object }) => {
        delete c.electorOverride;
        delete c.vassalKindOverride;
        delete c.isElector;
        delete c.vassalKind;
        delete c.protectorate;
    };
    // 已生成的地名跨宗主换后缀时始终从本名出发。显式国名不走这一规则。
    let frontierSuffixesSim: string[] | undefined;
    CSim.frontierStem = (name: string, short?: string) => {
        if (!frontierSuffixesSim) {
            const families: Record<string, Record<string, { suffix: string }>> = G.CultureExt.FRONTIER_VASSAL;
            const suffixes = Object.values(families).flatMap(group => Object.values(group).map(term => term.suffix));
            frontierSuffixesSim = [...new Set(suffixes)].sort((a, b) => b.length - a.length);
        }
        let stem = short || name;
        for (;;) {
            const suffix = frontierSuffixesSim.find(s => s && s.length < stem.length && stem.endsWith(s));
            if (!suffix) break;
            stem = stem.slice(0, -suffix.length);
        }
        if (short && short !== name) return stem;
        return stem.replace(/(共和国|王国|帝国|公国|联邦|汗国|王朝|城邦|国)$/, '') || stem;
    };
    const countryChoicesSim = ['institutionOverride', 'vassalKindOverride', 'electorOverride', 'nameOverride'];
    CSim.exportCountry = (c: Record<string, unknown>) => {
        const result = G.AdminSys.exportRegime(c);
        for (const key of countryChoicesSim) if (c[key] != null) result[key] = c[key];
        for (const {field,current,selected} of CSim.COUNTRY_LINKS) {
            result[field] = c[field] ?? -1;
            if (c[selected] != null) {
                result[selected] = c[selected];
                result[current] = c[current] ?? -1;
            }
        }
        return result;
    };
    CSim.importCountry = (e: any, row: any, tables: Record<string, { id: number }[]>, initial: boolean) => {
        e.gradKm = row.gradKm || 0;
        if (initial || e.currentRegime == null) e.currentRegime = row.regime || null;
        if (initial && row.regimeOverride) e.regimeOverride = row.regimeOverride;
        if (initial) for (const key of countryChoicesSim) if (row[key] != null) e[key] = row[key];
        for (const {field,layer,current,selected} of CSim.COUNTRY_LINKS) {
            const id = (n: number) => tables[layer][n]?.id ?? null;
            if (initial || e[selected] == null)
                e[current] = id(row[current] ?? row[field]);
            if (initial && row[selected] != null)
                e[selected] = row[selected] === -1 ? -1 : id(row[selected]);
        }
    };
    CSim.liegeCycle = (countries: any) => {
        const visited = new Set(), next = new Map(countries.map((e: any)=>[e.id,e.liegeOverride ?? e.currentLiege]));
        for (const e of countries) {
            const path = new Set();
            for (let id=e.id;next.has(id) && !visited.has(id);id=next.get(id)) {
                if (path.has(id)) return id;
                path.add(id);
            }
            for (const id of path) visited.add(id);
        }
        return null;
    };
    CSim.LAYER_NAME = { terrain: '地形', country: '国家', province: '省份', culture: '文明', language: '语言', religion: '宗教', cities: '城市', roads: '陆路', waterways: '水路' };
    CSim.MODE_NAME = { empty: '未设置', auto: '自动生成', manual: '手绘', edited: '自动生成后修改' };
    const D2RSimCre = Math.PI / 180;
    const clampSim = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
    const smooth = (t: number) => { t = clampSim(t, 0, 1); return t * t * (3 - 2 * t); };
    // ---------- 随机与噪声（不依赖页面环境，Worker 与页面结果一致） ----------
    function rngSim(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function hash2(x: number, y: number, s: number) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 0x27d4eb2d); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
    // 值噪声（x 方向按 period 环绕，球面经度无缝）
    function vnoise(x: number, y: number, s: number, period?: number) {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
        let x0 = xi, x1 = xi + 1;
        if (period) {
            x0 = ((x0 % period) + period) % period;
            x1 = x0 + 1 === period ? 0 : x0 + 1;
        } // 不建闭包：这是全图逐格调用的热路径
        const a = hash2(x0, yi, s), b = hash2(x1, yi, s), c = hash2(x0, yi + 1, s), d = hash2(x1, yi + 1, s);
        return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; // 0..1
    }
    function fbmSim(x: number, y: number, s: number, oct: number, period?: number) { let a = 0, amp = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) {
        a += amp * (vnoise(x * f, y * f, s + k * 131, period ? period * f : 0) * 2 - 1);
        n += amp;
        amp *= 0.5;
        f *= 2;
    } return a / n; } // -1..1
    function ridged(x: number, y: number, s: number, oct: number, period?: number) { let a = 0, amp = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) {
        const v = 1 - Math.abs(vnoise(x * f, y * f, s + k * 977, period ? period * f : 0) * 2 - 1);
        a += amp * v * v;
        n += amp;
        amp *= 0.5;
        f *= 2;
    } return a / n; } // 0..1
    CSim.rng = rngSim;
    CSim.fbm = fbmSim;
    CSim.ridged = ridged;
    // 笔刷抬起的陆地加上山脊与沟谷纹理（原分辨率坐标）：只作用于抬高出来、且在海面以上的那部分，海陆不会因此翻转。
    // 预览与“应用到地图”用同一个函数，看到的就是应用后的样子
    CSim.landTexture = (e: number, dl: number, fx: number, fy: number, FW: number, seed: number) => {
        if (!(e > 0 && dl > 20))
            return e;
        const t = 0.75 * (ridged(fx * 0.11, fy * 0.11, seed + 71, 3, Math.round(FW * 0.11)) * 2 - 1) + 0.35 * fbmSim(fx * 0.33, fy * 0.33, seed + 73, 2, Math.round(FW * 0.33));
        const h = Math.min(dl, e) * Math.min(1, (dl - 20) / 200);
        return e + h * clampSim(t, -0.8, 0.8) * 0.65;
    };
    // ---------- 网格 ----------
    function gridSim(W: number, H: number) {
        const cosL = new Float32Array(H), lat = new Float32Array(H);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosL[y] = Math.max(0.05, Math.cos(lat[y] * D2RSimCre));
        }
        return { W, H, N: W * H, cosL, lat };
    }
    CSim.grid = gridSim;
    const DX8 = [1, -1, 0, 0, 1, 1, -1, -1], DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
    function nbr(W: number, H: number, i: number, k: number) { const y = (i / W) | 0, yy = y + DY8[k]; if (yy < 0 || yy >= H)
        return -1; let x = i - y * W + DX8[k]; if (x < 0)
        x += W;
    else if (x >= W)
        x -= W; return yy * W + x; }
    CSim.nbr = nbr;
    // 两格距离（格；按纬度修正经向、东西环绕）
    // ---------- 底稿 ----------
    let idSeq = 0;
    CSim.newId = () => Date.now().toString(36) + (idSeq++).toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    function newDoc({ W, H, seed, name, radius }: { W: number; H: number; seed: number; name?: string; radius?: number }) {
        const N = W * H, layers: Record<string, Int16Array> = {};
        for (const k of CSim.LABELS)
            layers[k] = new Int16Array(N).fill(-1);
        return {
            ...emptyGeoSim(2 * W, 2 * H),
            version: CSim.VERSION, coastV: CSim.COAST_V, id: CSim.newId(), name: name || '未命名世界', seed: seed | 0, W, H, radius: radius || 6400,
            terrain: new Float32Array(N).fill(oceanLevel), coastStrength: new Uint8Array(N).fill(255), reliefStrength: new Uint8Array(N).fill(255), layers,
            countries: [], provinces: [], cultures: [], languages: [], religions: [], cities: [], roads: [], rivers: [],
            modes: { terrain: 'empty', country: 'empty', province: 'empty', culture: 'empty', language: 'empty', religion: 'empty', cities: 'empty', roads: 'empty', waterways: 'empty' },
            nextId: 1, created: Date.now(), updated: Date.now(), terrainRev: 0
        };
    }
    CSim.newDoc = newDoc;
    // 0 = 原底图，1 = 明确指定陆地，2 = 明确指定海洋；只覆盖该编辑格的细像素。
    CSim.ensurePreciseOutline = (doc: any) => { if (!doc.preciseOutline)
        doc.preciseOutline = new Uint8Array(doc.W * doc.H); if (!doc.preciseHeight)
        doc.preciseHeight = new Float32Array(doc.W * doc.H); if (!doc.preciseOrigin)
        doc.preciseOrigin = new Float32Array(doc.W * doc.H); return doc.preciseOutline; };
    // 细笔：地图原分辨率（编辑格 ×2）上的有符号距离场，单位为像素×63.5。0 = 未画过；正 = 陆地一侧，负 = 海洋一侧；±127 = 完全在内。
    // 零线即海岸，在相邻像素之间双线性插值，所以一像素宽的细线也能斜着走、弯得圆滑，而不是一格一格的台阶。
    CSim.FINE_BAND = 2;
    CSim.ensureFine = (doc: any) => { const n = doc.W * doc.H * 4; if (!(doc.fineOutline instanceof Int8Array) || doc.fineOutline.length !== n)
        doc.fineOutline = new Int8Array(n); return doc.fineOutline; };
    // 离零线一像素以内两侧取同一斜率（每像素 25 米），插值出来的岸线正好落在笔迹的边上；再往外一像素渐渐接回原有的高程与水深
    CSim.fineValue = (doc: any, x: number, y: number, v: number) => {
        const F = doc.fineOutline;
        if (!F)
            return v;
        const f = F[y * doc.W * 2 + x];
        if (!f)
            return v;
        const s = f / 127 * CSim.FINE_BAND, a = Math.abs(s), K = 25;
        const far = s > 0 ? Math.max(K, v > 0 ? v : 105) : Math.max(K, v < 0 ? -v : 570), m = a <= 1 ? a * K : K + (far - K) * Math.min(1, a - 1);
        return s > 0 ? Math.max(0.01, m) : -Math.max(0.01, m);
    };
    CSim.preciseValue = (doc: any, i: number, value: number, baseTerrain: any) => { const p = doc.preciseOutline && doc.preciseOutline[i]; if (!p || p === 3)
        return value; const t = doc.terrain[i]; if ((value > 0) !== (p === 1))
        return (t > 0) === (p === 1) ? t : p === 1 ? 105 : -570; if (doc.preciseHeight && (!baseTerrain || (baseTerrain[i] > 0) !== (t > 0))) {
        value += t - doc.preciseHeight[i];
        return p === 1 ? clampSim(value, 0.01, 9500) : clampSim(value, -11000, -0.01);
    } return value; };
    CSim.brushWeights = (doc: any) => { const n = doc.W * doc.H; for (const k of ['coastStrength', 'reliefStrength'])
        if (!(doc[k] instanceof Uint8Array) || doc[k].length !== n)
            doc[k] = new Uint8Array(n).fill(255); };
    CSim.weightAt = (a: any, i00: number, i01: number, i10: number, i11: number, w00: number, w01: number, w10: number, w11: number) => !a ? 1 : (a[i00] * w00 + a[i01] * w01 + a[i10] * w10 + a[i11] * w11) / 255;
    CSim.nextId = (doc: { nextId: number }) => doc.nextId++;
    // 城市、道路也消耗流水号，只有栅格图层必须使用正的 Int16 标识。
    // 先在局部游标上分配整批，确认装得下才提交。不能取模覆盖现存或原地图的引用。
    const idTablesSim = ['countries', 'provinces', 'cultures', 'languages', 'religions', 'cities', 'roads'] as const;
    interface LabelRefSim { id?: number; sourceCreation?: number | null; creation?: number | null }
    type LabelRowsSim = Partial<Record<typeof idTablesSim[number], readonly LabelRefSim[]>>;
    const labelBasesSim = new WeakMap<object, LabelRowsSim>();
    CSim.bindLabelBase = (doc: object, base?: LabelRowsSim | null) => {
        if (base) labelBasesSim.set(doc, base);
        else labelBasesSim.delete(doc);
    };
    const maxLabelIdSim = 32767;
    function markLabelIdsSim(used: Uint8Array, rows?: LabelRowsSim, flag = 1) {
        if (!rows) return;
        for (const key of idTablesSim) for (const row of rows[key] ?? []) {
            if (row.id != null) used[row.id] = flag;
            if (row.sourceCreation != null) used[row.sourceCreation] = flag;
            if (row.creation != null) used[row.creation] = flag;
        }
    }
    // 首次重建自动图层时，记录仅草稿占用的槽位。重开同一版时不能把上次的重建结果当作额外占用。
    CSim.reservedLabelIds = (base: LabelRowsSim, draft: LabelRowsSim) => {
        const used = new Uint8Array(maxLabelIdSim + 1), reserved: number[] = [];
        markLabelIdsSim(used, draft);
        markLabelIdsSim(used, base, 0);
        for (let i = 1; i < used.length; i++) if (used[i]) reserved.push(i);
        return reserved;
    };
    function labelIdsSim(doc: LabelRowsSim & { nextId: number }, source?: LabelRowsSim, reserved: readonly number[] = []) {
        let next = doc.nextId;
        if (source) for (const key of idTablesSim) {
            if (key === 'roads') continue;
            for (const row of source[key] ?? []) {
                const id = row.creation;
                if (id != null && Number.isInteger(id)) next = Math.max(next, id + 1);
            }
        }
        let slot = Math.min(next - 1, maxLabelIdSim), used: Uint8Array | undefined;
        function take(): number {
            if (!Number.isSafeInteger(next) || next < 1 || next >= Number.MAX_SAFE_INTEGER)
                throw Error('创作底稿的实体编号无效');
            if (next <= maxLabelIdSim) return next++;
            // 不回绕流水号。越界后从本批起点以下的空位中分配，避开尚未应用的原图和来源编号。
            if (!used) {
                used = new Uint8Array(maxLabelIdSim + 1);
                markLabelIdsSim(used, doc);
                markLabelIdsSim(used, labelBasesSim.get(doc));
                markLabelIdsSim(used, source);
                for (const id of reserved) used[id] = 1;
            }
            while (slot > 0 && used[slot]) slot--;
            if (!slot) throw Error('创作底稿没有可用的人文图层编号，无法新增条目');
            next++;
            return slot--;
        }
        return { take, get nextId() { return next; } };
    }
    CSim.labelIds = labelIdsSim;
    // 模式：自动生成 → 修改后变成“自动生成后修改”；空白处直接手绘 → “手绘”
    CSim.touch = (doc: any, layer: string) => { const m = doc.modes[layer]; doc.modes[layer] = m === 'auto' ? 'edited' : m === 'empty' ? 'manual' : m; doc.updated = Date.now(); };
    // ---------- 配色与起名 ----------
    function hslSim(h: number, s: number, l: number) { h = ((h % 360) + 360) % 360 / 360; const f = (n: number) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
    CSim.hsl = hslSim;
    CSim.color = (k: number, kind: string) => { if (kind === 'country') return G.Render.countryInk(k); const L = { province: [0.38, 0.8], culture: [0.55, 0.66], language: [0.5, 0.7], religion: [0.6, 0.62] }[kind] || [0.5, 0.72]; return hslSim(k * 137.508 + (kind === 'religion' ? 20 : kind === 'culture' ? 200 : 0), L[0], L[1]); };
    const SYL = '安巴岑达厄法冈赫伊嘉喀岚玛纳欧帕奇若萨塔乌瓦西雅泽澜苍青云临洛溟璃翎曜昭衡渊梧桐蓟芮沧汐岱峦黎珂瑟琅邬楚荆陵弥罗诺丹夏伦图卡兰索维塞'.split('');
    const SUFFIX: Record<string, string[]> = {
        country: ['王国', '王国', '王国', '帝国', '公国', '联邦', '共和国', '汗国', '城邦'], province: ['州', '郡', '道', '府', '领', '邑', '州'],
        city: ['城', '堡', '京', '都', '原', '关', '阳', '城', '城'], port: ['港', '湾', '津', '渡'], culture: ['文明', '人', '族'], language: ['语']
    };
    function namer(seed: number, used: any) {
        const r = rngSim(seed ^ 0x5bd1e995);
        used = used || new Set();
        return (kind: string) => {
            for (let t = 0; t < 60; t++) {
                const n = 1 + (r() < 0.62 ? 1 : 0) + (r() < 0.12 ? 1 : 0);
                let base = '';
                for (let k = 0; k < n; k++)
                    base += SYL[(r() * SYL.length) | 0];
                const suf = SUFFIX[kind] || [''];
                const name = base + suf[(r() * suf.length) | 0];
                if (!used.has(name)) {
                    used.add(name);
                    return name;
                }
            }
            const name = SYL[(r() * SYL.length) | 0] + SYL[(r() * SYL.length) | 0] + SYL[(r() * SYL.length) | 0] + (SUFFIX[kind] || [''])[0];
            used.add(name);
            return name;
        };
    }
    CSim.namer = namer;
    CSim.usedNames = (doc: any) => new Set([].concat(...CSim.LABELS.map((k: any) => doc[CSim.TABLE[k]].map((e: any) => e.name)), doc.cities.map((c: any) => c.name)));
    const cultureWorldSim = (doc: {baseState?: {slibs?: unknown; magic?: unknown}}) => {
        const magic = doc.baseState?.magic;
        const slibs = doc.baseState?.slibs ?? G.SpeciesLib?.snapshot(!!magic);
        return slibs ? G.Config.worldLibraries({slibs, magic}) : {};
    };
    CSim.cultureSpecies = (doc: Parameters<typeof cultureWorldSim>[0]) => G.HumanRules.species(cultureWorldSim(doc));
    CSim.cultureLibraries = (doc: {baseState?: {
        slibs?: unknown; magic?: unknown; rules?: unknown; libs?: {ids?: string[]; custom?: CultureLibraryInput[]};
    }}, speciesId?: string, current?: {src?: string; libraryId?: string}) => {
        const settings = doc.baseState?.libs || G.Home?.snapshot();
        const libraries: CultureLibraryInput[] = G.NameGen.libraries({ cultureSelection: settings?.ids, customLibraries: settings?.custom, rules: doc.baseState?.rules });
        if (!speciesId) return libraries;
        const cfg = cultureWorldSim(doc);
        const defs: PlanetSpecies[] = cfg.speciesLibraries ?? G.HumanRules.species(cfg);
        const race = defs.find(s => s.id === speciesId && s.intelligent && s.spaces.includes('surface'));
        if (!race) return [];
        const canUse = G.HumanRules.cultureAccess(cfg);
        const allowed = libraries.filter(l => canUse(l.id, speciesId));
        // 手绘文明指定模板后仍会经过发源规则，候选项与可抽取的倾向一致。
        if (!race.cultures.length || race.cultures.some(c => c.id === '*' && c.weight > 0)) return allowed;
        const weighted = allowed.filter(l => race.cultures.some(c => c.id === l.id && c.weight > 0));
        // 只保留当前文明的地理选库，且仍须启用、非他族专属并有可抽取的社会倾向。
        const id = G.HumanRules.geographicCultureLibrary(race, current);
        const existing = id && allowed.find(l => l.id === id);
        if (existing && weighted.length) weighted.push(existing);
        return weighted;
    };
    CSim.religionLibraries = (doc: any) => {
        const settings = doc.baseState?.rlibs || G.RelLib?.snapshot();
        return G.ReligionLibrary.selected({religionSelection: settings?.ids, customReligions: settings?.custom});
    };
    CSim.religionName = (doc: any, library: any, id: number) => {
        const used = CSim.usedNames(doc), random = rngSim(doc.seed + id * 7919);
        const offset = doc.religions.filter((r: any) => r.id !== id && r.lib === library.id).length;
        const draw = G.NameGen.drawer(used, random);
        const stem = () => G.NameGen.shortDraw(draw, G.NameGen.draftLibrary({id}, CSim.cultureLibraries(doc), doc.seed), 'regions', 3);
        return G.ReligionLibrary.nameFor(library, used, offset, stem, random);
    };
    CSim.addEntity = (doc: any, kind: string, props: any) => {
        const list = doc[CSim.TABLE[kind]], parent = kind === 'language' && CSim.entity(doc, 'culture', props?.culture);
        if (kind === 'culture') {
            const species = CSim.cultureSpecies(doc);
            if (!species.length) throw Error('请先在种族库中启用至少一个可在地表生活的种族。');
            const race = props?.species ?? species[0].id;
            const index = G.HumanRules.cultureSpecies(species, { ...props, species: race });
            const pool: CultureLibraryInput[] = CSim.cultureLibraries(doc, race);
            if (!pool.length) throw Error('「' + species[index].label + '」缺少可用文化，请启用其他文化或调整专属绑定。');
            if (props?.libraryId && !pool.some(l => l.id === props.libraryId))
                throw Error('「' + species[index].label + '」不能使用该文化，请检查文化倾向或专属绑定。');
            const lib = G.NameGen.draftLibrary({ ...props, id: doc.nextId }, pool, doc.seed);
            props = { ...props, species: race, library: lib.label, libraryId: lib.id };
        }
        let religion: any;
        if (kind === 'religion') {
            const libraries = CSim.religionLibraries(doc);
            if (!libraries.length) throw Error('请先在宗教库中启用至少一个宗教。');
            religion = props?.lib ? G.ReligionLibrary.resolve(libraries, props) : libraries[list.length % libraries.length];
            props = { ...(religion.color && { color: [...religion.color] }), ...props, lib: religion.id, type: props?.type || religion.type };
        }
        const subject = kind === 'culture' ? props : parent;
        const name = props?.name || (religion ? CSim.religionName(doc, religion, doc.nextId) : subject ? CSim.placeNamer(doc)(kind, 0, 0, subject) : namer(doc.seed + doc.nextId * 7919, CSim.usedNames(doc))(kind));
        const ids = labelIdsSim(doc), id = ids.take();
        doc.nextId = ids.nextId;
        const e = Object.assign({ id, name, color: CSim.color(list.length + doc.nextId, kind), src: 'manual' }, props && props.name ? {} : { provisional: true }, props || {}, { name });
        if (kind === 'country' && props?.name) e.nameOverride = name;
        list.push(e);
        return e;
    };
    CSim.entity = (doc: any, kind: string, id: any) => doc[CSim.TABLE[kind]].find((e: any) => e.id === id) || null;
    CSim.placeNamer = (doc: any) => {
        const used = CSim.usedNames(doc), random = rngSim(doc.seed + doc.nextId * 131);
        const draw = G.NameGen.drawer(used, random), generic = namer(doc.seed + doc.nextId * 131, used);
        const cultures = new Map(doc.cultures.map((c: any) => [c.id, c])), languages = new Map(doc.languages.map((l: any) => [l.id, l.culture]));
        let libraries: any;
        return (kind: string, x: number, y: number, subject: any) => {
            const culture = subject || cultures.get(languages.get(CSim.humanAt(doc, 'language', x, y))) ||
                cultures.get(CSim.humanAt(doc, 'culture', x, y));
            if (!culture)
                return generic(kind);
            if (!libraries) libraries = CSim.cultureLibraries(doc);
            const lib = G.NameGen.draftLibrary(culture, libraries, doc.seed);
            if (kind === 'culture') return G.NameGen.shortDraw(draw, lib, 'states', 4) + '文明';
            if (kind === 'country') {
                const suffix = lib.t.monarchy[Math.floor(random() * lib.t.monarchy.length)];
                for (let i = 0; i < 12; i++) {
                    const base = draw(lib, 'states'), name = base + suffix;
                    if (!suffix || !used.has(name)) {
                        used.add(name);
                        return name;
                    }
                }
                return G.NameGen.make(lib, 'state', used, random, { suffix });
            }
            if (kind === 'province')
                return draw(lib, 'provinces');
            if (kind === 'language')
                return G.NameGen.languageName(lib, draw, used, random);
            return draw(lib, 'cities');
        };
    };
    // ---------- 地形分析 ----------
    CSim.coarseLakeMask = (fine: any, W: number, H: number) => {
        if (!fine)
            return null;
        if (fine.length !== 4 * W * H)
            throw Error('湖泊网格尺寸与地形不一致');
        const coarse = new Uint8Array(W * H), stride = 2 * W;
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = 2 * y * stride + 2 * x;
                coarse[y * W + x] = +(fine[i] + fine[i + 1] + fine[i + stride] + fine[i + stride + 1] >= 2);
            }
        return coarse;
    };
    // ---------- 地形笔刷 ----------
    // 笔画：一笔之内取“最大值合成”（同一处反复涂抹不会无限叠高），松开即成为一步撤销
    CSim.TERRAIN_TOOLS = ['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake'];
    function beginStroke(doc: any, tool: string, opt: any): any {
        const N = doc.W * doc.H;
        CSim.brushWeights(doc);
        CSim.ensurePreciseOutline(doc);
        return { preciseBase: Uint8Array.from(doc.preciseOutline), preciseHeightBase: Float32Array.from(doc.preciseHeight), preciseOriginBase: Float32Array.from(doc.preciseOrigin), coastBase: Uint8Array.from(doc.coastStrength), reliefBase: Uint8Array.from(doc.reliefStrength), kind: 'terrain', tool, opt: Object.assign({ size: 8, strength: 0.5, jitter: 0.5, algorithm: 0.6 }, opt), base: Float32Array.from(doc.terrain), amt: new Float32Array(N), rect: null, n: 0, seed: (doc.seed ^ (Date.now() & 0xffff)) | 0, last: null, along: 0 };
    }
    CSim.beginStroke = (doc: any, tool: string, opt: any, base: any = CSim.generatedBase(doc) || CSim.oceanBase(doc)) => {
        if (doc.currentElevation && doc.sculptOrigin && !doc.generatedElevation && base.T.every((z: number, i: number) => z === doc.terrain[i])) {
            // The published physical surface already contains these displacements.
            delete doc.sculptOrigin;
            delete doc.substrateStrength;
        }
        const st = beginStroke(doc, tool, opt);
        st.sculptBase = doc.sculptOrigin && Float32Array.from(doc.sculptOrigin);
        st.substrateStrength = doc.substrateStrength?.slice();
        st.baseFull = base.full;
        st.baseT = base.T;
        st.applied = base;
        st.fine = (tool === 'land' || tool === 'sea') && st.opt.size < 1;
        if (st.fine || doc.fineOutline)
            st.fineBase = Int8Array.from(CSim.ensureFine(doc));
        st.lockCoast = st.opt.protectCoast !== false && !['land', 'sea', 'lake', 'eraseT'].includes(tool);
        return st;
    };
    // Keep the material used to form the physical surface separate from later
    // brush displacement. A single low neighbour must never cap the whole brush cell.
    function rememberSculpt(doc: any, st: any, i: number) {
        const old = st.base[i], current = doc.terrain[i];
        if (current === old)
            return;
        if ((old > 0) !== (current > 0)) {
            if (doc.sculptOrigin)
                doc.sculptOrigin[i] = 0;
            return;
        }
        if (st.tool === 'land' || st.tool === 'sea' || st.tool === 'eraseT')
            return;
        if (!st.lockCoast && (old > 0) === (st.baseT[i] > 0))
            return;
        if (!doc.sculptOrigin)
            doc.sculptOrigin = new Float32Array(doc.terrain.length);
        if (!doc.sculptOrigin[i]) {
            if (!doc.substrateStrength)
                doc.substrateStrength = Uint8Array.from(doc.coastStrength);
            doc.substrateStrength[i] = st.reliefBase[i];
            doc.sculptOrigin[i] = old || -0.000001;
        }
    }
    function brushHeight(base: number, proposed: number, lockCoast: boolean) {
        if (lockCoast)
            return base > 0 ? clampSim(proposed, 0.01, 9500) : clampSim(proposed, -11000, -0.01);
        return clampSim(proposed, -11000, 9500);
    }
    // ---------- 细笔：海陆笔大小 < 1 时直接画在地图原分辨率上 ----------
    // 细笔先读已确认的物理海陆，已经被粗笔翻转的格子改读当前笔迹。
    function fineSign(doc: any, st: any, x: number, y: number) {
        const W = doc.W, H = doc.H, FW = W * 2, T = doc.terrain, P = doc.preciseOutline, i = (y >> 1) * W + (x >> 1);
        if (P && (P[i] === 1 || P[i] === 2))
            return P[i] === 1 ? 1 : -1;
        if (st.baseFull && st.baseT && (T[i] > 0) === (st.baseT[i] > 0))
            return st.baseFull[y * FW + x] > 0 ? 1 : -1;
        let sx = (x + 0.5) / 2 - 0.5;
        sx = ((sx % W) + W) % W;
        const sy = clampSim((y + 0.5) / 2 - 0.5, 0, H - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
        const at = (j: number) => T[j];
        return (at(y0 * W + x0) * (1 - tx) + at(y0 * W + x1) * tx) * (1 - ty) + (at(y1 * W + x0) * (1 - tx) + at(y1 * W + x1) * tx) * ty > 0 ? 1 : -1;
    }
    // 一段细笔：中心线按抖动左右摆动，算法介入给出宽窄变化、分形岸线与碎岛；两者为 0 时是一支干净的抗锯齿铅笔
    function fineTo(doc: any, st: any, x: number, y: number) {
        const W = doc.W, H = doc.H, FW = W * 2, FH = H * 2, F = CSim.ensureFine(doc), P = CSim.ensurePreciseOutline(doc), T = doc.terrain, B = CSim.FINE_BAND;
        const o = st.opt, land = st.tool === 'land', r0 = Math.max(0.5, o.size * 2), a = clampSim(o.algorithm == null ? 0.6 : o.algorithm, 0, 1), J = clampSim(o.jitter || 0, 0, 1) * (1.4 + 2.6 * r0);
        const edgeAmp = a * (0.45 + 0.8 * r0), ep = Math.max(1, Math.round(FW * 0.2)), ep2 = Math.max(1, Math.round(FW * 0.5)), ep3 = Math.max(1, Math.round(FW * 0.06));
        const edge = (px: number, py: number) => edgeAmp * (1.1 * fbmSim(px * ep3 / FW, py * 0.06, doc.seed + 917, 2, ep3) + 1.0 * fbmSim(px * ep / FW, py * 0.2, doc.seed + 919, 2, ep) + 0.45 * fbmSim(px * ep2 / FW, py * 0.5, doc.seed + 921, 1, ep2));
        const cells = new Set<number>();
        const core = 0.5 * clampSim((1 - a) / 0.3, 0, 1); // 笔芯：介入不超过 0.7 时一像素宽的芯始终连着
        const dab = (cx: number, cy: number, r: number) => {
            const reach = Math.max(0, r) + B + edgeAmp * 1.4 + 1, xs = Math.floor(cx - reach), xe = Math.ceil(cx + reach), ys = Math.max(0, Math.floor(cy - reach)), ye = Math.min(FH - 1, Math.ceil(cy + reach));
            for (let py = ys; py <= ye; py++)
                for (let xx = xs; xx <= xe; xx++) {
                    const px = ((xx % FW) + FW) % FW, oo = py * FW + px, dist = Math.hypot(xx + 0.5 - cx, py + 0.5 - cy);
                    let sd = r - dist;
                    if (edgeAmp)
                        sd += edge(px, py);
                    if (core)
                        sd = Math.max(sd, core - dist);
                    if (sd <= -B)
                        continue;
                    if (!land)
                        sd = -sd;
                    const f = F[oo], old = f ? f / 127 * B : fineSign(doc, st, px, py) * B, nv = land ? Math.max(old, sd) : Math.min(old, sd);
                    let q = Math.round(clampSim(nv, -B, B) / B * 127);
                    if (q === 0)
                        q = land ? 1 : -1;
                    if (land ? q <= (f || Math.round(old / B * 127)) : q >= (f || Math.round(old / B * 127)))
                        continue;
                    F[oo] = q;
                    cells.add((py >> 1) * W + (px >> 1));
                }
        };
        const px = x * 2, py = y * 2;
        if (!st.flast) {
            st.fdir = [1, 0];
            st.falong = 0;
            dab(px, py, r0);
            st.flast = [px, py];
        }
        else {
            const [lx, ly] = st.flast;
            let tx = px;
            while (tx - lx > FW / 2)
                tx -= FW;
            while (lx - tx > FW / 2)
                tx += FW;
            const dx = tx - lx, dy = py - ly, len = Math.hypot(dx, dy);
            if (len > 1e-6) {
                const n = Math.ceil(len / 0.4), ux = dx / len, uy = dy / len;
                for (let k = 1; k <= n; k++) {
                    const t = k / n, cx = lx + dx * t, cy = ly + dy * t;
                    st.falong += len / n;
                    st.fdir[0] += (ux - st.fdir[0]) * 0.22;
                    st.fdir[1] += (uy - st.fdir[1]) * 0.22;
                    const dl = Math.hypot(st.fdir[0], st.fdir[1]) || 1, nx = -st.fdir[1] / dl, ny = st.fdir[0] / dl, s = st.falong;
                    const off = J ? J * 2.4 * (fbmSim(s / 16, 0.37, st.seed + 301, 3) + 0.4 * fbmSim(s / 5.5, 2.9, st.seed + 307, 2)) : 0;
                    let r = r0;
                    if (a) {
                        const m = 1 + a * (0.35 + 2.2 * fbmSim(s / (6 + 4 * r0), 1.3, st.seed + 311, 2));
                        r = r0 * (a > 0.7 ? m : Math.max(0.45, m));
                    }
                    dab(cx + nx * off, cy + ny * off, r);
                }
                st.flast = [tx, py];
            }
        }
        // 细笔只是叠在地形上的一层：编辑格本身不翻转（否则整格会按原地图或自然海岸重算，糊成一片），
        // 只标记为“有细笔”（3），预览与应用时逐像素叠加；人文陆地掩膜按叠加后的高程重算，所以认得这条细线
        for (const i of cells) {
            const cx = i % W, cy = (i / W) | 0;
            if (P[i] === 1 || P[i] === 2)
                for (let k = 0; k < 4; k++) {
                    const oo = (cy * 2 + (k >> 1)) * FW + cx * 2 + (k & 1);
                    if (!F[oo])
                        F[oo] = P[i] === 1 ? 127 : -127;
                }
            if (P[i] !== 3) {
                if (!P[i])
                    doc.preciseOrigin[i] = st.base[i];
                P[i] = 3;
                doc.preciseHeight[i] = T[i];
            }
            grow(st, cx, cy, cx, cy);
        }
        st.last = [x, y];
        st.n++;
    }
    // 把一格的细笔像素恢复成参照（橡皮擦）或清空（粗笔把这格翻成了另一种地表）
    function resetFineCell(doc: any, i: number, ref: any) { const F = doc.fineOutline; if (!F)
        return; const W = doc.W, FW = W * 2, cx = i % W, cy = (i / W) | 0; for (let k = 0; k < 4; k++) {
        const oo = (cy * 2 + (k >> 1)) * FW + cx * 2 + (k & 1);
        F[oo] = ref && ref.length === F.length ? ref[oo] : 0;
    } }
    function grow(st: any, x0: number, y0: number, x1: number, y1: number) { const r = st.rect; if (!r)
        st.rect = [x0, y0, x1, y1];
    else {
        r[0] = Math.min(r[0], x0);
        r[1] = Math.min(r[1], y0);
        r[2] = Math.max(r[2], x1);
        r[3] = Math.max(r[3], y1);
    } }
    // 对笔刷覆盖的每一格调用 fn(i, w, u, v)：w 为带抖动的足迹权重（0..1），u/v 为沿笔画 / 横向的归一化坐标
    function footprintSim(doc: any, st: any, cx: number, cy: number, fn: any) {
        const { W, H } = doc, g = doc._g || (doc._g = gridSim(W, H)), o = st.opt, R = Math.max(0.45, o.size), strength = st.coastBase ? clampSim(o.algorithm ?? 0.6, 0, 1) : 1, jit = clampSim(o.jitter || 0, 0, 1);
        // 最小海陆笔始终只有一个格宽：自然介入沿笔画法线轻微摆动笔尖，而不是扩大足迹。
        if ((st.tool === 'land' || st.tool === 'sea' || st.kind === 'label') && o.size <= 0.5) {
            let px = cx, py = cy;
            if (st.precisePhase == null)
                st.precisePhase = hash2(Math.floor(((cx % W + W) % W) * 64), Math.floor(cy * 64), doc.seed) * Math.PI * 2;
            if (st.kind !== 'label' && st.last && strength > 0 && !st.finishPrecise) {
                const dx = cx - st.last[0], dy = cy - st.last[1], len = Math.hypot(dx, dy);
                if (len > 1e-9) {
                    const wave = 0.8 * Math.sin(st.along * 2 * Math.PI / 7 + st.precisePhase) + 0.2 * Math.sin(st.along * 2 * Math.PI / 13 + st.precisePhase * 1.37);
                    const offset = strength * (0.9 + 0.05 * clampSim(o.jitter || 0, 0, 1)) * wave;
                    px -= dy / len * offset;
                    py += dx / len * offset;
                }
            }
            const xx = Math.floor(px), yy = clampSim(Math.floor(py), 0, H - 1);
            const visit = (x: number, y: number) => { grow(st, x, y, x, y); fn(y * W + ((x % W + W) % W), 1, 0, 0, 0); };
            if (st.preciseLast) {
                let [x, y] = st.preciseLast;
                const dx = Math.abs(xx - x), sx = x < xx ? 1 : -1, dy = -Math.abs(yy - y), sy = y < yy ? 1 : -1;
                let error = dx + dy;
                while (x !== xx || y !== yy) {
                    const twice = error * 2, oldX = x, oldY = y;
                    if (twice >= dy) {
                        error += dy;
                        x += sx;
                    }
                    if (twice <= dx) {
                        error += dx;
                        y += sy;
                    }
                    if (x !== oldX && y !== oldY)
                        visit(x, oldY);
                    visit(x, y);
                }
            }
            else
                visit(xx, yy);
            st.preciseLast = [xx, yy];
            return;
        }
        const yc = clampSim(Math.floor(cy), 0, H - 1), cl = g.cosL[yc], Rx = Math.min(W / 3, R / cl);
        let dx = 1, dy = 0;
        if (st.last) {
            const ddx = cx - st.last[0], ddy = cy - st.last[1], l = Math.hypot(ddx * cl, ddy);
            if (l > 1e-3) {
                dx = ddx * cl / l;
                dy = ddy / l;
            }
            else if (st.dir) {
                dx = st.dir[0];
                dy = st.dir[1];
            }
        }
        st.dir = [dx, dy];
        const intervention = st.tool === 'mountain' ? clampSim(o.algorithm == null ? 0.6 : o.algorithm, 0, 1) : 0;
        const bend = intervention * R * 2.8 * fbmSim(st.along / R * 0.35, 4.7, st.seed + 157, 3);
        const branchGate = intervention * smooth((fbmSim(st.along / R * 0.27, 7.3, st.seed + 181, 3) + 0.38) * 1.6);
        const branchSide = fbmSim(st.along / R * 0.12, 2.1, st.seed + 201, 2) >= 0 ? 1 : -1;
        const outline = st.tool === 'land' || st.tool === 'sea';
        const reach = st.tool === 'mountain' ? 2.2 : outline ? 2 : 1.6, sx = cx - dy * bend / cl, sy = cy + dx * bend;
        const f1 = Math.max(0.045, Math.min(0.24, 0.8 / R)), f2 = Math.min(0.5, f1 * 2.7);
        const p1 = Math.max(1, Math.round(W * f1)), p2 = Math.max(1, Math.round(W * f2));
        const wobPeriod = Math.max(1, Math.round(W * 0.21)), edgePeriod = Math.max(1, Math.round(W * 0.45));
        const y0 = Math.max(0, Math.floor(sy - R * reach)), y1 = Math.min(H - 1, Math.ceil(sy + R * reach)), xs = Math.floor(sx - Rx * reach), xe = Math.ceil(sx + Rx * reach);
        grow(st, xs, y0, xe, y1);
        for (let y = y0; y <= y1; y++)
            for (let xx = xs; xx <= xe; xx++) {
                const x = ((xx % W) + W) % W, i = y * W + x, ox = (xx + 0.5 - sx) * g.cosL[y], oy = y + 0.5 - sy;
                const d = Math.hypot(ox, oy);
                if (d > R * reach)
                    continue;
                // 自然抖动：足迹半径随方位角与位置起伏，边缘不再是正圆
                let wob = 1, edge = 0;
                if (jit && st.kind === 'label') {
                    wob += .42 * jit * fbmSim(x*p1/W,y*f1,st.seed+17,3,p1);
                }
                else if (jit) {
                    const ang = Math.atan2(oy, ox);
                    wob += jit * 0.9 * fbmSim(Math.cos(ang) * 1.6 + cx * (outline ? wobPeriod / W : 0.21), Math.sin(ang) * 1.6 + cy * 0.21, st.seed, 3, outline ? wobPeriod : 0);
                    edge = jit * 0.6 * fbmSim(outline ? x * edgePeriod / W : xx * 0.45, y * 0.45, st.seed + 17, 2, outline ? edgePeriod : 0);
                }
                // 以地图坐标固定的多尺度噪声塑造湾岬，重叠笔印不会把细节重新涂平。
                // 经度噪声首尾相接；小笔刷也有相对于笔宽可见的变化。
                const natural = outline && strength ? strength * 1.45 * (0.3 * Math.max(0, 2 - R) + 1.25 * fbmSim(x * p1 / W, y * f1, doc.seed + 412, 3, p1) + 0.5 * fbmSim(x * p2 / W, y * f2, doc.seed + 413, 2, p2)) : 0;
                // 网格上至少保留笔尖的连续覆盖，避免最小画笔受扰动后出现断点。
                const rr = Math.max(outline ? Math.min(R, 0.8) : R < 1 ? 0.72 : 0, Math.min(R * (outline ? 2.4 : 1.9), R * wob * Math.max(0.2, 1 + edge + natural)));
                // 海陆保持二值；地势足迹必须在边缘连续归零，避免形成垂直截断的高程墙。
                // 算法介入控制自然扰动，不改变地势边缘的连续性。
                let w = d < rr ? (outline ? 1 : 1 - smooth(d / rr)) : 0;
                if (branchGate > 0) {
                    const offset = branchSide * R * 1.1, bd = Math.hypot(ox + dy * offset, oy - dx * offset);
                    if (bd < R * 0.8)
                        w = Math.max(w, branchGate * 0.8 * (1 - smooth(bd / (R * 0.8))));
                }
                if (!w)
                    continue;
                const u = (ox * dx + oy * dy) / R, v = (-ox * dy + oy * dx) / R;
                if (fn(i, w, u, v, d / rr) === true) {
                    // A locked relief brush leaves its footprint and noise unchanged where
                    // an earlier stamp already reached the same physical height.
                    const box = st.liveRect;
                    if (!box)
                        st.liveRect = [xx, y, xx, y];
                    else {
                        box[0] = Math.min(box[0], xx);
                        box[1] = Math.min(box[1], y);
                        box[2] = Math.max(box[2], xx);
                        box[3] = Math.max(box[3], y);
                    }
                }
            }
    }
    function stamp(doc: any, st: any, cx: number, cy: number) {
        const T = doc.terrain, B = st.base, A = st.amt, o = st.opt, s = o.strength, tool = st.tool, seed = st.seed;
        if (st.last)
            st.along += Math.hypot(cx - st.last[0], cy - st.last[1]);
        const along = st.along;
        const put = (i: number, a: number) => { if (a > A[i])
            A[i] = a; };
        if (tool === 'smooth') {
            const { W, H } = doc, upd: any[] = [];
            footprintSim(doc, st, cx, cy, (i: number, w: number) => { let sum = 0, n = 0; for (let k = 0; k < 8; k++) {
                const j = nbr(W, H, i, k);
                if (j >= 0) {
                    sum += T[j];
                    n++;
                }
            } const avg = sum / n; let v = T[i] + (avg - T[i]) * w * (0.15 + 0.6 * s); if ((T[i] > 0) !== (v > 0))
                v = T[i] > 0 ? Math.max(1, v) : Math.min(-1, v); upd.push(i, v); });
            for (let k = 0; k < upd.length; k += 2) {
                const i = upd[k];
                T[i] = brushHeight(B[i], upd[k + 1], st.lockCoast);
                rememberSculpt(doc, st, i);
            }
            st.last = [cx, cy];
            st.n++;
            return;
        }
        footprintSim(doc, st, cx, cy, (i: number, w: number, _u: number, v: number) => {
            const b = B[i], prev = T[i], x = i % doc.W, y = (i / doc.W) | 0;
            // 细笔起稿的岛屿只写入 fineOutline/preciseOutline=3，地势笔刷需识别并允许塑形。
            let hasFineLand = false;
            if (b <= 0 && st.preciseBase[i] === 3 && doc.fineOutline) {
                const FW = doc.W * 2, fy0 = y * 2, fx0 = x * 2;
                hasFineLand = doc.fineOutline[fy0 * FW + fx0] > 0 || doc.fineOutline[fy0 * FW + fx0 + 1] > 0 ||
                    doc.fineOutline[(fy0 + 1) * FW + fx0] > 0 || doc.fineOutline[(fy0 + 1) * FW + fx0 + 1] > 0;
            }
            const effB = hasFineLand ? 120 : b;
            // 算法介入只影响地形细节，不代替笔刷强度；0 为平滑的手绘足迹。
            const a = clampSim(o.algorithm == null ? 0.6 : o.algorithm, 0, 1);
            const scale = Math.max(2, o.size), nx = x / scale, ny = y / scale;
            const detail = a && ['raise', 'lower', 'valley', 'plateau', 'plain', 'basin'].includes(tool) ? fbmSim(nx * 1.2, ny * 1.2, seed + 113, 3) : 0;
            const texture = Math.max(0.1, 1 + a * 1.15 * detail);
            if (tool === 'land' || tool === 'sea') {
                put(i, w > .25 ? 1 : 0);
                if (!A[i])
                    return;
                const base = st.applied;
                // A baked subpixel island can change the averaged sign of its parent cell.
                // Replacing that fine stroke should paint the same ground as in a fresh session.
                const bakedFine = st.preciseBase[i] === 3 && base?.preciseOutline?.[i] === 3 && b === base.T[i];
                const substrate = bakedFine && base.preciseOrigin ? base.preciseOrigin[i] : b;
                if (T[i] === b && tool === 'land' && substrate <= 0)
                    T[i] = 105 + 75 * a * fbmSim(x * 0.2, y * 0.2, o.size <= 0.5 ? doc.seed : seed, 3);
                if (T[i] === b && tool === 'sea' && substrate > 0)
                    T[i] = -(570 + 450 * a * fbmSim(x * 0.15, y * 0.15, o.size <= 0.5 ? doc.seed : seed, 3));
            }
            else if (tool === 'raise') {
                put(i, w * texture * (60 + 2400 * s * s));
                T[i] = effB + A[i];
            }
            else if (tool === 'lower') {
                put(i, w * texture * (60 + 2400 * s * s));
                T[i] = effB - A[i];
            }
            else if (tool === 'mountain' || tool === 'hills' || tool === 'peak') {
                // 笔迹给出山地范围。空间噪声扭曲山脊并形成高低不一的峰与支脉，
                // 采样固定在地图上，连续笔印重叠时不会形成一串独立圆点。
                if (effB <= 0)
                    return;
                const warpX = a * 0.9 * fbmSim(nx * 0.55, ny * 0.55, seed + 5, 3);
                const warpY = a * 0.9 * fbmSim(nx * 0.55, ny * 0.55, seed + 19, 3);
                const px = nx + warpX, py = ny + warpY;
                const ridges = ridged(px * 1.35 + py * 0.4, py * 1.35 - px * 0.4, seed + 33, 3);
                const peaks = 0.5 + 0.5 * fbmSim(px * 1.15, py * 1.15, seed + 47, 3);
                let shape: any, height: any;
                if (tool === 'mountain') {
                    const spine = Math.pow(Math.max(0, 1 - Math.abs(v - warpY * 0.5)), 1.25);
                    const natural = (0.28 + 1.1 * ridges) * (0.65 + peaks * 0.7);
                    shape = (1 - a) + a * (0.35 * spine + 0.65 * natural);
                    height = (900 + 5200 * s) * (1 - a * 0.4 + a * 0.8 * smooth((fbmSim(along / scale * 0.36, 1.7, seed + 233, 3) + 0.65) / 1.3));
                }
                else if (tool === 'hills') {
                    shape = (1 - a) + a * (0.45 + peaks * 0.9);
                    height = 200 + 1800 * s;
                }
                else {
                    shape = (1 - a) + a * (0.4 + ridges * 0.9 + peaks * 0.45);
                    height = 700 + 5000 * s;
                }
                put(i, height * w * shape);
                T[i] = Math.min(9500, effB + A[i]);
            }
            else if (tool === 'valley') {
                if (effB <= 0)
                    return;
                const depth = (100 + 2300 * s) * w * texture;
                put(i, depth);
                T[i] = Math.max(1, effB - A[i]);
            }
            else if (tool === 'plateau') {
                if (effB <= 0)
                    return;
                const h = 700 + 4300 * s, top = smooth((1 - (1 - w)) * 2.4);
                put(i, top);
                const tgt = h * (1 + 0.22 * a * detail);
                T[i] = effB < tgt ? effB + (tgt - effB) * A[i] : effB;
            }
            else if (tool === 'plain') {
                if (effB <= 0)
                    return;
                put(i, w * (0.35 + 0.65 * s));
                const tgt = 120 + 80 * a * detail;
                T[i] = effB + (Math.min(effB, tgt) - effB) * A[i];
            }
            else if (tool === 'basin') {
                if (effB <= 0)
                    return;
                put(i, w);
                const depth = (150 + 2200 * s) * A[i] * texture;
                T[i] = Math.max(12, effB - depth);
            }
            else if (tool === 'lake') {
                put(i, w > 0.3 ? smooth((w - 0.3) / 0.7) : 0);
                if (A[i] > 0)
                    T[i] = Math.min(b, -(8 + (40 + 600 * s) * A[i]));
            }
            else if (tool === 'eraseT') { // 橡皮擦将陆地还原为海洋，海岸取硬边，海底按笔刷边缘渐变。
                put(i, w > 0.08 ? smooth(Math.min(1, (w - 0.08) / 0.45)) : 0);
                T[i] = b > 0 ? (A[i] > 0.5 ? oceanLevel : b) : b + (oceanLevel - b) * A[i];
            }
            T[i] = brushHeight(effB, T[i], st.lockCoast);
            rememberSculpt(doc, st, i);
            if (tool === 'land' || tool === 'sea') {
                // The coarse brush replaces all signs AND the antialiased banks under its footprint.
                // The undo record retains each overwritten fine sample.
                resetFineCell(doc, i, null);
                doc.preciseOutline[i] = 0;
                doc.preciseHeight[i] = 0;
                doc.preciseOrigin[i] = 0;
                if (tool === 'land' && st.applied.explicitLakeOutline) {
                    const W = doc.W, x = i % W * 2, y = Math.floor(i / W) * 2, fw = W * 2, first = y * fw + x;
                    let reclaimed = false;
                    for (const f of [first, first + 1, first + fw, first + fw + 1])
                        if (st.applied.full[f] > 0 && st.applied.lakes[f]) {
                            reclaimed = true;
                            T[i] = Math.max(T[i], (st.applied.display?.[f] ?? st.applied.full[f]) + 1);
                        }
                    if (reclaimed) {
                        doc.preciseOutline[i] = 1;
                        doc.preciseHeight[i] = st.base[i];
                        doc.preciseOrigin[i] = st.base[i];
                    }
                }
            }
            else if (tool === 'eraseT' && A[i] > 0.5) {
                if (A[i] === 1 && doc.sculptOrigin)
                    doc.sculptOrigin[i] = 0;
                resetFineCell(doc, i, null);
                doc.preciseOutline[i] = 0;
                doc.preciseHeight[i] = 0;
                doc.preciseOrigin[i] = 0;
            }
            else if (T[i] !== prev && doc.preciseOutline[i] === 3) {
                if ((T[i] > 0) !== (prev > 0)) {
                    resetFineCell(doc, i, null);
                    doc.preciseOutline[i] = 0;
                }
            }
            else if (T[i] !== prev && doc.preciseOutline[i] && (T[i] > 0) !== (doc.preciseOutline[i] === 1))
                doc.preciseOutline[i] = 0;
            if (st.coastBase && T[i] !== prev) {
                if (tool === 'eraseT') {
                    if ((b > 0) !== (T[i] > 0))
                        doc.coastStrength[i] = 255;
                    doc.reliefStrength[i] = Math.round(st.reliefBase[i] + (255 - st.reliefBase[i]) * A[i]);
                }
                else {
                    const q = Math.round(a * 255);
                    if ((tool === 'land' || tool === 'sea') && o.size > 0.5)
                        doc.coastStrength[i] = q;
                    if (!((tool === 'land' || tool === 'sea') && o.size <= 0.5))
                        doc.reliefStrength[i] = st.lockCoast && T[i] < b ? st.reliefBase[i] : q;
                }
            }
            return st.lockCoast && T[i] !== prev;
        });
        st.last = [cx, cy];
        st.n++;
    }
    CSim.stamp = stamp;
    // 两点之间按间距补点，快速拖动也连续
    CSim.strokeTo = (doc: any, st: any, x: number, y: number) => {
        if (st.fine) {
            const previous = st.rect;
            st.rect = null;
            fineTo(doc, st, x, y);
            st.liveRect = st.rect && st.rect.slice();
            if (previous) {
                if (st.rect)
                    grow(st, ...(previous as [number, number, number, number]));
                else
                    st.rect = previous;
            }
            return;
        }
        // Keep the exact footprint of this event (including all interpolated stamps)
        // separate from the whole stroke's bounds used for undo and persistence.
        const previous = st.rect;
        st.rect = null;
        st.liveRect = null;
        if (!st.last)
            stamp(doc, st, x, y);
        else {
            const [lx, ly] = st.last, precise = (st.tool === 'land' || st.tool === 'sea') && st.opt.size <= 0.5;
            while (x - lx > doc.W / 2)
                x -= doc.W;
            while (lx - x > doc.W / 2)
                x += doc.W;
            const d = Math.hypot(x - lx, y - ly), step = precise ? 0.2 : Math.max(0.35, st.opt.size * 0.3), n = Math.max(1, Math.ceil(d / step));
            for (let k = 1; k <= n; k++)
                stamp(doc, st, lx + (x - lx) * k / n, ly + (y - ly) * k / n);
        }
        if (!st.lockCoast || st.tool === 'smooth')
            st.liveRect = st.rect && st.rect.slice();
        if (previous)
            grow(st, ...(previous as [number, number, number, number]));
    };
    // 结束笔画：返回撤销记录（受影响的矩形，前后两份数据）
    CSim.endStroke = (doc: any, st: any) => {
        // 终点回到指针位置，并与摆动的最后一格接通。
        if (!st.fine && st.last && (st.tool === 'land' || st.tool === 'sea') && st.opt.size <= 0.5 && (st.opt.algorithm || 0) > 0) {
            st.finishPrecise = true;
            stamp(doc, st, st.last[0], st.last[1]);
            delete st.finishPrecise;
        }
        if (!st.rect)
            return null;
        const { W, H } = doc;
        let [x0, y0, x1, y1] = st.rect;
        y0 = Math.max(0, y0);
        y1 = Math.min(H - 1, y1);
        if (x1 - x0 >= W - 1) {
            x0 = 0;
            x1 = W - 1;
        }
        const cells: number[] = [];
        for (let y = y0; y <= y1; y++)
            for (let xx = x0; xx <= x1; xx++) {
                const i = y * W + (((xx % W) + W) % W);
                if (doc.terrain[i] !== st.base[i] || (doc.sculptOrigin?.[i] || 0) !== (st.sculptBase?.[i] || 0) || doc.coastStrength[i] !== st.coastBase[i] || doc.reliefStrength[i] !== st.reliefBase[i] ||
                    doc.preciseOutline[i] !== st.preciseBase[i] || doc.preciseHeight[i] !== st.preciseHeightBase[i] || doc.preciseOrigin[i] !== st.preciseOriginBase[i])
                    cells.push(i);
            }
        let fineIdx: any = null, fineBefore: any = null, fineAfter: any = null;
        if (st.fineBase && doc.fineOutline) {
            const F = doc.fineOutline, FB = st.fineBase, FW = W * 2, list: number[] = [], had = new Set(cells);
            for (let y = y0 * 2; y <= y1 * 2 + 1; y++)
                for (let xx = x0 * 2; xx <= x1 * 2 + 1; xx++) {
                    const o = y * FW + (((xx % FW) + FW) % FW);
                    if (F[o] !== FB[o]) {
                        list.push(o);
                        const i = (y >> 1) * W + ((((xx % FW) + FW) % FW) >> 1);
                        if (!had.has(i)) {
                            had.add(i);
                            cells.push(i);
                        }
                    }
                }
            if (list.length) {
                fineIdx = Int32Array.from(list);
                fineBefore = Int8Array.from(fineIdx, (o: number) => FB[o]);
                fineAfter = Int8Array.from(fineIdx, (o: number) => F[o]);
            }
        }
        if (!cells.length)
            return null;
        const idx = Int32Array.from(cells), before = new Float32Array(idx.length), after = new Float32Array(idx.length);
        for (let k = 0; k < idx.length; k++) {
            before[k] = st.base[idx[k]];
            after[k] = doc.terrain[idx[k]];
        }
        const sculptBefore = doc.sculptOrigin && Float32Array.from(idx, i => st.sculptBase?.[i] || 0);
        const sculptAfter = doc.sculptOrigin && Float32Array.from(idx, i => doc.sculptOrigin[i]);
        const substrateBefore = doc.substrateStrength && Uint8Array.from(idx, i => st.substrateStrength?.[i] ?? st.coastBase[i]);
        const substrateAfter = doc.substrateStrength && Uint8Array.from(idx, i => doc.substrateStrength[i]);
        const coastBefore = new Uint8Array(idx.length), coastAfter = new Uint8Array(idx.length), reliefBefore = new Uint8Array(idx.length), reliefAfter = new Uint8Array(idx.length);
        for (let k = 0; k < idx.length; k++) {
            const i = idx[k];
            coastBefore[k] = st.coastBase[i];
            coastAfter[k] = doc.coastStrength[i];
            reliefBefore[k] = st.reliefBase[i];
            reliefAfter[k] = doc.reliefStrength[i];
        }
        const preciseBefore = Uint8Array.from(idx, i => st.preciseBase[i]), preciseAfter = Uint8Array.from(idx, i => doc.preciseOutline[i]), preciseHeightBefore = Float32Array.from(idx, i => st.preciseHeightBase[i]), preciseHeightAfter = Float32Array.from(idx, i => doc.preciseHeight[i]), preciseOriginBefore = Float32Array.from(idx, i => st.preciseOriginBase[i]), preciseOriginAfter = Float32Array.from(idx, i => doc.preciseOrigin[i]);
        const modeBefore = doc.modes.terrain;
        CSim.touch(doc, 'terrain');
        return { type: 'terrain', modeBefore, modeAfter: doc.modes.terrain, idx, before, after, sculptBefore, sculptAfter, substrateBefore, substrateAfter, coastBefore, coastAfter, reliefBefore, reliefAfter, preciseBefore, preciseAfter, preciseHeightBefore, preciseHeightAfter, preciseOriginBefore, preciseOriginAfter, fineIdx, fineBefore, fineAfter, rect: [x0, y0, x1, y1] };
    };
    // ---------- 标签笔刷（国家、省份、文化、语言、宗教） ----------
    CSim.beginLabel = (doc: any, layer: string, value: any, opt: any) => { const h = CSim.humanView(doc), o = Object.assign({ size: 6, jitter: 0.3 }, opt); return { kind: 'label', layer, value, opt: o, base: Int16Array.from(h.layers[layer]), rect: null, last: null, seed: (doc.seed + 77) | 0, along: 0, blocked: 0 }; };
