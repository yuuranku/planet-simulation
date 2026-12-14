/* 世界创作数据：玩家手绘、系统自动生成、生成后修改，三种来源共用同一份“创作底稿”。
 *  - 底稿只记录创作输入：地形高程、国家 / 省份 / 文化 / 语言 / 宗教五张标签栅格、城市、陆路与水路；
 *  - 历史推演只读取底稿，从不写回底稿：推演失败或重来，底稿都不受影响；
 *  - 页面（创作台）与推演 Worker 共用本文件：笔刷、自动生成、检查、以及交给推演引擎的高度图。
 * 网格：创作网格 = 人文网格 = 推演网格的一半（等距圆柱、东西环绕），坐标以格为单位、格心在 +0.5。 */
(function (G) {
    'use strict';
    const C = {};
    const oceanLevel = -3200;
    C.VERSION = 1;
    C.LABELS = ['country', 'province', 'culture', 'language', 'religion'];
    // Physical settings shared by the editor and its Worker. Individual human
    // layer counts and libraries never change the computed climate or hydrology.
    C.natureConfigKey = cfg => {
        const keys = ['seed', 'W', 'H', 'rules', 'radius', 'northPole', 'southPole', 'polarArea', 'flux', 'day', 'retro',
            'yearDays', 'tilt', 'moons', 'moonCount', 'plates', 'activity', 'land', 'cores', 'coreSpread', 'coast', 'interior',
            'structIdx', 'newWorld', 'tempBias', 'moisture', 'lakeFactor'];
        // 气候规则 2 起才追加版本号，旧世界的键保持原样
        return JSON.stringify([...keys.map(k => cfg[k]), cfg.rolls?.t || 0, cfg.rolls?.c || 0, cfg.magic, cfg.rolls?.m || 0, ...(cfg.climateV >= 2 ? [cfg.climateV] : [])]);
    };
    C.TABLE = { country: 'countries', province: 'provinces', culture: 'cultures', language: 'languages', religion: 'religions' };
    // 草稿用实体 ID，发布后的世界用各表的下标。国家属性与居民分布独立。
    C.COUNTRY_LINKS = [
        ['culture', 'culture', 'civ', '主体文明'],
        ['language', 'language', 'language', '官方语言'],
        ['religion', 'religion', 'religion', '国教'],
        ['liege', 'country', 'liege', '宗主国']
    ].map(([key,layer,field,label]) => ({key,layer,field,label,
        selected:key+'Override', current:'current'+key[0].toUpperCase()+key.slice(1)}));
    C.exportCountry = c => {
        const result = G.AdminSys.exportRegime(c);
        for (const {field,current,selected} of C.COUNTRY_LINKS) {
            result[field] = c[field] ?? -1;
            if (c[selected] != null) {
                result[selected] = c[selected];
                result[current] = c[current] ?? -1;
            }
        }
        return result;
    };
    C.importCountry = (e, row, tables, initial) => {
        e.gradKm = row.gradKm || 0;
        if (initial || e.currentRegime == null) e.currentRegime = row.regime || null;
        if (initial && row.regimeOverride) e.regimeOverride = row.regimeOverride;
        for (const {field,layer,current,selected} of C.COUNTRY_LINKS) {
            const id = n => tables[layer][n]?.id ?? null;
            if (initial || e[selected] == null)
                e[current] = id(row[current] ?? row[field]);
            if (initial && row[selected] != null)
                e[selected] = row[selected] === -1 ? -1 : id(row[selected]);
        }
    };
    C.liegeCycle = countries => {
        const visited = new Set(), next = new Map(countries.map(e=>[e.id,e.liegeOverride ?? e.currentLiege]));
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
    C.LAYER_NAME = { terrain: '地形', country: '国家', province: '省份', culture: '文明', language: '语言', religion: '宗教', cities: '城市', roads: '陆路', waterways: '水路' };
    C.MODE_NAME = { empty: '未设置', auto: '自动生成', manual: '手绘', edited: '自动生成后修改' };
    const D2R = Math.PI / 180;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    // ---------- 随机与噪声（不依赖页面环境，Worker 与页面结果一致） ----------
    function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 0x27d4eb2d); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
    // 值噪声（x 方向按 period 环绕，球面经度无缝）
    function vnoise(x, y, s, period) {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
        let x0 = xi, x1 = xi + 1;
        if (period) {
            x0 = ((x0 % period) + period) % period;
            x1 = x0 + 1 === period ? 0 : x0 + 1;
        } // 不建闭包：这是全图逐格调用的热路径
        const a = hash2(x0, yi, s), b = hash2(x1, yi, s), c = hash2(x0, yi + 1, s), d = hash2(x1, yi + 1, s);
        return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; // 0..1
    }
    function fbm(x, y, s, oct, period) { let a = 0, amp = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) {
        a += amp * (vnoise(x * f, y * f, s + k * 131, period ? period * f : 0) * 2 - 1);
        n += amp;
        amp *= 0.5;
        f *= 2;
    } return a / n; } // -1..1
    function ridged(x, y, s, oct, period) { let a = 0, amp = 0.5, f = 1, n = 0; for (let k = 0; k < oct; k++) {
        const v = 1 - Math.abs(vnoise(x * f, y * f, s + k * 977, period ? period * f : 0) * 2 - 1);
        a += amp * v * v;
        n += amp;
        amp *= 0.5;
        f *= 2;
    } return a / n; } // 0..1
    C.rng = rng;
    C.fbm = fbm;
    C.ridged = ridged;
    // 笔刷抬起的陆地加上山脊与沟谷纹理（原分辨率坐标）：只作用于抬高出来、且在海面以上的那部分，海陆不会因此翻转。
    // 预览与“应用到地图”用同一个函数，看到的就是应用后的样子
    C.landTexture = (e, dl, fx, fy, FW, seed) => {
        if (!(e > 0 && dl > 20))
            return e;
        const t = 0.75 * (ridged(fx * 0.11, fy * 0.11, seed + 71, 3, Math.round(FW * 0.11)) * 2 - 1) + 0.35 * fbm(fx * 0.33, fy * 0.33, seed + 73, 2, Math.round(FW * 0.33));
        const h = Math.min(dl, e) * Math.min(1, (dl - 20) / 200);
        return e + h * clamp(t, -0.8, 0.8) * 0.65;
    };
    // ---------- 网格 ----------
    function grid(W, H) {
        const cosL = new Float32Array(H), lat = new Float32Array(H);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosL[y] = Math.max(0.05, Math.cos(lat[y] * D2R));
        }
        return { W, H, N: W * H, cosL, lat };
    }
    C.grid = grid;
    const DX8 = [1, -1, 0, 0, 1, 1, -1, -1], DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
    function nbr(W, H, i, k) { const y = (i / W) | 0, yy = y + DY8[k]; if (yy < 0 || yy >= H)
        return -1; let x = i - y * W + DX8[k]; if (x < 0)
        x += W;
    else if (x >= W)
        x -= W; return yy * W + x; }
    C.nbr = nbr;
    // 两格距离（格；按纬度修正经向、东西环绕）
    // ---------- 底稿 ----------
    let idSeq = 0;
    C.newId = () => Date.now().toString(36) + (idSeq++).toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    function newDoc({ W, H, seed, name, radius }) {
        const N = W * H, layers = {};
        for (const k of C.LABELS)
            layers[k] = new Int16Array(N).fill(-1);
        return {
            version: C.VERSION, coastV: C.COAST_V, id: C.newId(), name: name || '未命名世界', seed: seed | 0, W, H, radius: radius || 6400,
            terrain: new Float32Array(N).fill(oceanLevel), coastStrength: new Uint8Array(N).fill(255), reliefStrength: new Uint8Array(N).fill(255), layers,
            countries: [], provinces: [], cultures: [], languages: [], religions: [], cities: [], roads: [], rivers: [],
            modes: { terrain: 'empty', country: 'empty', province: 'empty', culture: 'empty', language: 'empty', religion: 'empty', cities: 'empty', roads: 'empty', waterways: 'empty' },
            nextId: 1, created: Date.now(), updated: Date.now(), terrainRev: 0
        };
    }
    C.newDoc = newDoc;
    // 0 = 原底图，1 = 明确指定陆地，2 = 明确指定海洋；只覆盖该编辑格的细像素。
    C.ensurePreciseOutline = doc => { if (!doc.preciseOutline)
        doc.preciseOutline = new Uint8Array(doc.W * doc.H); if (!doc.preciseHeight)
        doc.preciseHeight = new Float32Array(doc.W * doc.H); if (!doc.preciseOrigin)
        doc.preciseOrigin = new Float32Array(doc.W * doc.H); return doc.preciseOutline; };
    // 细笔：地图原分辨率（编辑格 ×2）上的有符号距离场，单位为像素×63.5。0 = 未画过；正 = 陆地一侧，负 = 海洋一侧；±127 = 完全在内。
    // 零线即海岸，在相邻像素之间双线性插值，所以一像素宽的细线也能斜着走、弯得圆滑，而不是一格一格的台阶。
    C.FINE_BAND = 2;
    C.ensureFine = doc => { const n = doc.W * doc.H * 4; if (!(doc.fineOutline instanceof Int8Array) || doc.fineOutline.length !== n)
        doc.fineOutline = new Int8Array(n); return doc.fineOutline; };
    // 离零线一像素以内两侧取同一斜率（每像素 25 米），插值出来的岸线正好落在笔迹的边上；再往外一像素渐渐接回原有的高程与水深
    C.fineValue = (doc, x, y, v) => {
        const F = doc.fineOutline;
        if (!F)
            return v;
        const f = F[y * doc.W * 2 + x];
        if (!f)
            return v;
        const s = f / 127 * C.FINE_BAND, a = Math.abs(s), K = 25;
        const far = s > 0 ? Math.max(K, v > 0 ? v : 105) : Math.max(K, v < 0 ? -v : 570), m = a <= 1 ? a * K : K + (far - K) * Math.min(1, a - 1);
        return s > 0 ? Math.max(0.01, m) : -Math.max(0.01, m);
    };
    C.preciseValue = (doc, i, value, baseTerrain) => { const p = doc.preciseOutline && doc.preciseOutline[i]; if (!p || p === 3)
        return value; const t = doc.terrain[i]; if ((value > 0) !== (p === 1))
        return (t > 0) === (p === 1) ? t : p === 1 ? 105 : -570; if (doc.preciseHeight && (!baseTerrain || (baseTerrain[i] > 0) !== (t > 0))) {
        value += t - doc.preciseHeight[i];
        return p === 1 ? clamp(value, 0.01, 9500) : clamp(value, -11000, -0.01);
    } return value; };
    C.brushWeights = doc => { const n = doc.W * doc.H; for (const k of ['coastStrength', 'reliefStrength'])
        if (!(doc[k] instanceof Uint8Array) || doc[k].length !== n)
            doc[k] = new Uint8Array(n).fill(255); };
    C.weightAt = (a, i00, i01, i10, i11, w00, w01, w10, w11) => !a ? 1 : (a[i00] * w00 + a[i01] * w01 + a[i10] * w10 + a[i11] * w11) / 255;
    C.nextId = doc => doc.nextId++;
    // 模式：自动生成 → 修改后变成“自动生成后修改”；空白处直接手绘 → “手绘”
    C.touch = (doc, layer) => { const m = doc.modes[layer]; doc.modes[layer] = m === 'auto' ? 'edited' : m === 'empty' ? 'manual' : m; doc.updated = Date.now(); };
    // ---------- 配色与起名 ----------
    function hsl(h, s, l) { h = ((h % 360) + 360) % 360 / 360; const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
    C.hsl = hsl;
    C.color = (k, kind) => { if (kind === 'country') return G.Render.countryInk(k); const L = { province: [0.38, 0.8], culture: [0.55, 0.66], language: [0.5, 0.7], religion: [0.6, 0.62] }[kind] || [0.5, 0.72]; return hsl(k * 137.508 + (kind === 'religion' ? 20 : kind === 'culture' ? 200 : 0), L[0], L[1]); };
    const SYL = '安巴岑达厄法冈赫伊嘉喀岚玛纳欧帕奇若萨塔乌瓦西雅泽澜苍青云临洛溟璃翎曜昭衡渊梧桐蓟芮沧汐岱峦黎珂瑟琅邬楚荆陵弥罗诺丹夏伦图卡兰索维塞'.split('');
    const SUFFIX = {
        country: ['王国', '王国', '王国', '帝国', '公国', '联邦', '共和国', '汗国', '城邦'], province: ['州', '郡', '道', '府', '领', '邑', '州'],
        city: ['城', '堡', '京', '都', '原', '关', '阳', '城', '城'], port: ['港', '湾', '津', '渡'], culture: ['文明', '人', '族'], language: ['语']
    };
    function namer(seed, used) {
        const r = rng(seed ^ 0x5bd1e995);
        used = used || new Set();
        return kind => {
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
    C.namer = namer;
    C.usedNames = doc => new Set([].concat(...C.LABELS.map(k => doc[C.TABLE[k]].map(e => e.name)), doc.cities.map(c => c.name)));
    C.cultureSpecies = doc => G.HumanRules.species({ speciesLibraries: (doc.baseState?.slibs || G.SpeciesLib?.snapshot())?.libraries });
    C.cultureLibraries = doc => {
        const settings = doc.baseState?.libs || G.Home?.snapshot();
        return G.NameGen.libraries({ cultureSelection: settings?.ids, customLibraries: settings?.custom, rules: doc.baseState?.rules });
    };
    C.religionLibraries = doc => {
        const settings = doc.baseState?.rlibs || G.RelLib?.snapshot();
        return G.ReligionLibrary.selected({religionSelection: settings?.ids, customReligions: settings?.custom});
    };
    C.religionName = (doc, library, id) => {
        const used = C.usedNames(doc), random = rng(doc.seed + id * 7919);
        const offset = doc.religions.filter(r => r.id !== id && r.lib === library.id).length;
        const draw = G.NameGen.drawer(used, random);
        const stem = () => G.NameGen.shortDraw(draw, G.NameGen.draftLibrary({id}, C.cultureLibraries(doc), doc.seed), 'regions', 3);
        return G.ReligionLibrary.nameFor(library, used, offset, stem, random);
    };
    C.addEntity = (doc, kind, props) => {
        const list = doc[C.TABLE[kind]], parent = kind === 'language' && C.entity(doc, 'culture', props?.culture);
        if (kind === 'culture') {
            const species = C.cultureSpecies(doc);
            if (!species.length) throw Error('请先在种族库中启用至少一个可在地表生活的种族。');
            const lib = G.NameGen.draftLibrary({ ...props, id: doc.nextId }, C.cultureLibraries(doc), doc.seed);
            props = { ...props, species: props?.species ?? species[0].id, library: lib.label, libraryId: lib.id };
            G.HumanRules.cultureSpecies(species, props);
        }
        let religion;
        if (kind === 'religion') {
            const libraries = C.religionLibraries(doc);
            if (!libraries.length) throw Error('请先在宗教库中启用至少一个宗教。');
            religion = props?.lib ? G.ReligionLibrary.resolve(libraries, props) : libraries[list.length % libraries.length];
            props = { ...(religion.color && { color: [...religion.color] }), ...props, lib: religion.id, type: props?.type || religion.type };
        }
        const subject = kind === 'culture' ? props : parent;
        const name = props?.name || (religion ? C.religionName(doc, religion, doc.nextId) : subject ? C.placeNamer(doc)(kind, 0, 0, subject) : namer(doc.seed + doc.nextId * 7919, C.usedNames(doc))(kind));
        const e = Object.assign({ id: C.nextId(doc), name, color: C.color(list.length + doc.nextId, kind), src: 'manual' }, props && props.name ? {} : { provisional: true }, props || {}, { name });
        list.push(e);
        return e;
    };
    C.entity = (doc, kind, id) => doc[C.TABLE[kind]].find(e => e.id === id) || null;
    C.placeNamer = doc => {
        const used = C.usedNames(doc), random = rng(doc.seed + doc.nextId * 131);
        const draw = G.NameGen.drawer(used, random), generic = namer(doc.seed + doc.nextId * 131, used);
        const cultures = new Map(doc.cultures.map(c => [c.id, c])), languages = new Map(doc.languages.map(l => [l.id, l.culture]));
        let libraries;
        return (kind, x, y, subject) => {
            const culture = subject || cultures.get(languages.get(C.humanAt(doc, 'language', x, y))) ||
                cultures.get(C.humanAt(doc, 'culture', x, y));
            if (!culture)
                return generic(kind);
            if (!libraries) libraries = C.cultureLibraries(doc);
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
    C.coarseLakeMask = (fine, W, H) => {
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
    C.TERRAIN_TOOLS = ['land', 'sea', 'raise', 'lower', 'smooth', 'mountain', 'hills', 'peak', 'valley', 'plateau', 'plain', 'basin', 'lake'];
    function beginStroke(doc, tool, opt) {
        const N = doc.W * doc.H;
        C.brushWeights(doc);
        C.ensurePreciseOutline(doc);
        return { preciseBase: Uint8Array.from(doc.preciseOutline), preciseHeightBase: Float32Array.from(doc.preciseHeight), preciseOriginBase: Float32Array.from(doc.preciseOrigin), coastBase: Uint8Array.from(doc.coastStrength), reliefBase: Uint8Array.from(doc.reliefStrength), kind: 'terrain', tool, opt: Object.assign({ size: 8, strength: 0.5, jitter: 0.5, algorithm: 0.6 }, opt), base: Float32Array.from(doc.terrain), amt: new Float32Array(N), rect: null, n: 0, seed: (doc.seed ^ (Date.now() & 0xffff)) | 0, last: null, along: 0 };
    }
    C.beginStroke = (doc, tool, opt, base = C.generatedBase(doc) || C.oceanBase(doc)) => {
        if (doc.currentElevation && doc.sculptOrigin && !doc.generatedElevation && base.T.every((z, i) => z === doc.terrain[i])) {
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
            st.fineBase = Int8Array.from(C.ensureFine(doc));
        st.lockCoast = st.opt.protectCoast !== false && !['land', 'sea', 'lake', 'eraseT'].includes(tool);
        return st;
    };
    // Keep the material used to form the physical surface separate from later
    // brush displacement. A single low neighbour must never cap the whole brush cell.
    function rememberSculpt(doc, st, i) {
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
    function brushHeight(base, proposed, lockCoast) {
        if (lockCoast)
            return base > 0 ? clamp(proposed, 0.01, 9500) : clamp(proposed, -11000, -0.01);
        return clamp(proposed, -11000, 9500);
    }
    // ---------- 细笔：海陆笔大小 < 1 时直接画在地图原分辨率上 ----------
    // 细笔先读已确认的物理海陆，已经被粗笔翻转的格子改读当前笔迹。
    function fineSign(doc, st, x, y) {
        const W = doc.W, H = doc.H, FW = W * 2, T = doc.terrain, P = doc.preciseOutline, i = (y >> 1) * W + (x >> 1);
        if (P && (P[i] === 1 || P[i] === 2))
            return P[i] === 1 ? 1 : -1;
        if (st.baseFull && st.baseT && (T[i] > 0) === (st.baseT[i] > 0))
            return st.baseFull[y * FW + x] > 0 ? 1 : -1;
        let sx = (x + 0.5) / 2 - 0.5;
        sx = ((sx % W) + W) % W;
        const sy = clamp((y + 0.5) / 2 - 0.5, 0, H - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
        const at = j => T[j];
        return (at(y0 * W + x0) * (1 - tx) + at(y0 * W + x1) * tx) * (1 - ty) + (at(y1 * W + x0) * (1 - tx) + at(y1 * W + x1) * tx) * ty > 0 ? 1 : -1;
    }
    // 一段细笔：中心线按抖动左右摆动，算法介入给出宽窄变化、分形岸线与碎岛；两者为 0 时是一支干净的抗锯齿铅笔
    function fineTo(doc, st, x, y) {
        const W = doc.W, H = doc.H, FW = W * 2, FH = H * 2, F = C.ensureFine(doc), P = C.ensurePreciseOutline(doc), T = doc.terrain, B = C.FINE_BAND;
        const o = st.opt, land = st.tool === 'land', r0 = Math.max(0.5, o.size * 2), a = clamp(o.algorithm == null ? 0.6 : o.algorithm, 0, 1), J = clamp(o.jitter || 0, 0, 1) * (1.4 + 2.6 * r0);
        const edgeAmp = a * (0.45 + 0.8 * r0), ep = Math.max(1, Math.round(FW * 0.2)), ep2 = Math.max(1, Math.round(FW * 0.5)), ep3 = Math.max(1, Math.round(FW * 0.06));
        const edge = (px, py) => edgeAmp * (1.1 * fbm(px * ep3 / FW, py * 0.06, doc.seed + 917, 2, ep3) + 1.0 * fbm(px * ep / FW, py * 0.2, doc.seed + 919, 2, ep) + 0.45 * fbm(px * ep2 / FW, py * 0.5, doc.seed + 921, 1, ep2));
        const cells = new Set();
        const core = 0.5 * clamp((1 - a) / 0.3, 0, 1); // 笔芯：介入不超过 0.7 时一像素宽的芯始终连着
        const dab = (cx, cy, r) => {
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
                    let q = Math.round(clamp(nv, -B, B) / B * 127);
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
                    const off = J ? J * 2.4 * (fbm(s / 16, 0.37, st.seed + 301, 3) + 0.4 * fbm(s / 5.5, 2.9, st.seed + 307, 2)) : 0;
                    let r = r0;
                    if (a) {
                        const m = 1 + a * (0.35 + 2.2 * fbm(s / (6 + 4 * r0), 1.3, st.seed + 311, 2));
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
    function resetFineCell(doc, i, ref) { const F = doc.fineOutline; if (!F)
        return; const W = doc.W, FW = W * 2, cx = i % W, cy = (i / W) | 0; for (let k = 0; k < 4; k++) {
        const oo = (cy * 2 + (k >> 1)) * FW + cx * 2 + (k & 1);
        F[oo] = ref && ref.length === F.length ? ref[oo] : 0;
    } }
    function grow(st, x0, y0, x1, y1) { const r = st.rect; if (!r)
        st.rect = [x0, y0, x1, y1];
    else {
        r[0] = Math.min(r[0], x0);
        r[1] = Math.min(r[1], y0);
        r[2] = Math.max(r[2], x1);
        r[3] = Math.max(r[3], y1);
    } }
    // 对笔刷覆盖的每一格调用 fn(i, w, u, v)：w 为带抖动的足迹权重（0..1），u/v 为沿笔画 / 横向的归一化坐标
    function footprint(doc, st, cx, cy, fn) {
        const { W, H } = doc, g = doc._g || (doc._g = grid(W, H)), o = st.opt, R = Math.max(0.45, o.size), strength = st.coastBase ? clamp(o.algorithm ?? 0.6, 0, 1) : 1, jit = clamp(o.jitter || 0, 0, 1);
        // 最小海陆笔始终只有一个格宽：自然介入沿笔画法线轻微摆动笔尖，而不是扩大足迹。
        if ((st.tool === 'land' || st.tool === 'sea' || st.kind === 'label') && o.size <= 0.5) {
            let px = cx, py = cy;
            if (st.precisePhase == null)
                st.precisePhase = hash2(Math.floor(((cx % W + W) % W) * 64), Math.floor(cy * 64), doc.seed) * Math.PI * 2;
            if (st.kind !== 'label' && st.last && strength > 0 && !st.finishPrecise) {
                const dx = cx - st.last[0], dy = cy - st.last[1], len = Math.hypot(dx, dy);
                if (len > 1e-9) {
                    const wave = 0.8 * Math.sin(st.along * 2 * Math.PI / 7 + st.precisePhase) + 0.2 * Math.sin(st.along * 2 * Math.PI / 13 + st.precisePhase * 1.37);
                    const offset = strength * (0.9 + 0.05 * clamp(o.jitter || 0, 0, 1)) * wave;
                    px -= dy / len * offset;
                    py += dx / len * offset;
                }
            }
            const xx = Math.floor(px), yy = clamp(Math.floor(py), 0, H - 1);
            const visit = (x, y) => { grow(st, x, y, x, y); fn(y * W + ((x % W + W) % W), 1, 0, 0, 0); };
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
        const yc = clamp(Math.floor(cy), 0, H - 1), cl = g.cosL[yc], Rx = Math.min(W / 3, R / cl);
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
        const intervention = st.tool === 'mountain' ? clamp(o.algorithm == null ? 0.6 : o.algorithm, 0, 1) : 0;
        const bend = intervention * R * 2.8 * fbm(st.along / R * 0.35, 4.7, st.seed + 157, 3);
        const branchGate = intervention * smooth((fbm(st.along / R * 0.27, 7.3, st.seed + 181, 3) + 0.38) * 1.6);
        const branchSide = fbm(st.along / R * 0.12, 2.1, st.seed + 201, 2) >= 0 ? 1 : -1;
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
                    wob += .42 * jit * fbm(x*p1/W,y*f1,st.seed+17,3,p1);
                }
                else if (jit) {
                    const ang = Math.atan2(oy, ox);
                    wob += jit * 0.9 * fbm(Math.cos(ang) * 1.6 + cx * (outline ? wobPeriod / W : 0.21), Math.sin(ang) * 1.6 + cy * 0.21, st.seed, 3, outline ? wobPeriod : 0);
                    edge = jit * 0.6 * fbm(outline ? x * edgePeriod / W : xx * 0.45, y * 0.45, st.seed + 17, 2, outline ? edgePeriod : 0);
                }
                // 以地图坐标固定的多尺度噪声塑造湾岬，重叠笔印不会把细节重新涂平。
                // 经度噪声首尾相接；小笔刷也有相对于笔宽可见的变化。
                const natural = outline && strength ? strength * 1.45 * (0.3 * Math.max(0, 2 - R) + 1.25 * fbm(x * p1 / W, y * f1, doc.seed + 412, 3, p1) + 0.5 * fbm(x * p2 / W, y * f2, doc.seed + 413, 2, p2)) : 0;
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
    function stamp(doc, st, cx, cy) {
        const T = doc.terrain, B = st.base, A = st.amt, o = st.opt, s = o.strength, tool = st.tool, seed = st.seed;
        if (st.last)
            st.along += Math.hypot(cx - st.last[0], cy - st.last[1]);
        const along = st.along;
        const put = (i, a) => { if (a > A[i])
            A[i] = a; };
        if (tool === 'smooth') {
            const { W, H } = doc, upd = [];
            footprint(doc, st, cx, cy, (i, w) => { let sum = 0, n = 0; for (let k = 0; k < 8; k++) {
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
        footprint(doc, st, cx, cy, (i, w, u, v) => {
            const b = B[i], prev = T[i], x = i % doc.W, y = (i / doc.W) | 0;
            // 算法介入只影响地形细节，不代替笔刷强度；0 为平滑的手绘足迹。
            const a = clamp(o.algorithm == null ? 0.6 : o.algorithm, 0, 1);
            const scale = Math.max(2, o.size), nx = x / scale, ny = y / scale;
            const detail = a && ['raise', 'lower', 'valley', 'plateau', 'plain', 'basin'].includes(tool) ? fbm(nx * 1.2, ny * 1.2, seed + 113, 3) : 0;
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
                    T[i] = 105 + 75 * a * fbm(x * 0.2, y * 0.2, o.size <= 0.5 ? doc.seed : seed, 3);
                if (T[i] === b && tool === 'sea' && substrate > 0)
                    T[i] = -(570 + 450 * a * fbm(x * 0.15, y * 0.15, o.size <= 0.5 ? doc.seed : seed, 3));
            }
            else if (tool === 'raise') {
                put(i, w * texture * (60 + 2400 * s * s));
                T[i] = b + A[i];
            }
            else if (tool === 'lower') {
                put(i, w * texture * (60 + 2400 * s * s));
                T[i] = b - A[i];
            }
            else if (tool === 'mountain' || tool === 'hills' || tool === 'peak') {
                // 笔迹给出山地范围。空间噪声扭曲山脊并形成高低不一的峰与支脉，
                // 采样固定在地图上，连续笔印重叠时不会形成一串独立圆点。
                if (b <= 0)
                    return;
                const warpX = a * 0.9 * fbm(nx * 0.55, ny * 0.55, seed + 5, 3);
                const warpY = a * 0.9 * fbm(nx * 0.55, ny * 0.55, seed + 19, 3);
                const px = nx + warpX, py = ny + warpY;
                const ridges = ridged(px * 1.35 + py * 0.4, py * 1.35 - px * 0.4, seed + 33, 3);
                const peaks = 0.5 + 0.5 * fbm(px * 1.15, py * 1.15, seed + 47, 3);
                let shape, height;
                if (tool === 'mountain') {
                    const spine = Math.pow(Math.max(0, 1 - Math.abs(v - warpY * 0.5)), 1.25);
                    const natural = (0.28 + 1.1 * ridges) * (0.65 + peaks * 0.7);
                    shape = (1 - a) + a * (0.35 * spine + 0.65 * natural);
                    height = (900 + 5200 * s) * (1 - a * 0.4 + a * 0.8 * smooth((fbm(along / scale * 0.36, 1.7, seed + 233, 3) + 0.65) / 1.3));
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
                T[i] = Math.min(9500, b + A[i]);
            }
            else if (tool === 'valley') {
                if (b <= 0)
                    return;
                const depth = (100 + 2300 * s) * w * texture;
                put(i, depth);
                T[i] = Math.max(1, b - A[i]);
            }
            else if (tool === 'plateau') {
                const h = 700 + 4300 * s, top = smooth((1 - (1 - w)) * 2.4);
                put(i, top);
                const tgt = h * (1 + 0.22 * a * detail);
                T[i] = b < tgt ? b + (tgt - b) * A[i] : b;
            }
            else if (tool === 'plain') {
                if (b <= 0)
                    return;
                put(i, w * (0.35 + 0.65 * s));
                const tgt = 120 + 80 * a * detail;
                T[i] = b + (Math.min(b, tgt) - b) * A[i];
            }
            else if (tool === 'basin') {
                if (b <= 0)
                    return;
                put(i, w);
                const depth = (150 + 2200 * s) * A[i] * texture;
                T[i] = Math.max(12, b - depth);
            }
            else if (tool === 'lake') {
                put(i, w > 0.3 ? smooth((w - 0.3) / 0.7) : 0);
                if (A[i] > 0)
                    T[i] = Math.min(b, -(8 + (40 + 600 * s) * A[i]));
            }
            else if (tool === 'eraseT') { // 橡皮擦：把这里恢复成参照地形（编辑已有世界时 = 原地图；空世界 = 海洋或平原）；海陆翻转处取硬边，其余按笔刷边缘渐变
                put(i, w > 0.08 ? smooth(Math.min(1, (w - 0.08) / 0.45)) : 0);
                const r = st.ref ? st.ref(i, x, y, b) : b;
                T[i] = (r > 0) !== (b > 0) ? (A[i] > 0.5 ? r : b) : b + (r - b) * A[i];
            }
            T[i] = brushHeight(b, T[i], st.lockCoast);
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
                resetFineCell(doc, i, st.fineRef);
                doc.preciseOutline[i] = st.preciseRef ? st.preciseRef[i] : 0;
                doc.preciseHeight[i] = st.preciseHeightRef ? st.preciseHeightRef[i] : 0;
                doc.preciseOrigin[i] = st.preciseOriginRef ? st.preciseOriginRef[i] : 0;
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
                    const rc = st.coastRef ? st.coastRef[i] : 255, rr = st.reliefRef ? st.reliefRef[i] : 255;
                    if ((b > 0) !== (T[i] > 0))
                        doc.coastStrength[i] = rc;
                    doc.reliefStrength[i] = Math.round(st.reliefBase[i] + (rr - st.reliefBase[i]) * A[i]);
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
    C.stamp = stamp;
    // 两点之间按间距补点，快速拖动也连续
    C.strokeTo = (doc, st, x, y) => {
        if (st.fine) {
            const previous = st.rect;
            st.rect = null;
            fineTo(doc, st, x, y);
            st.liveRect = st.rect && st.rect.slice();
            if (previous) {
                if (st.rect)
                    grow(st, ...previous);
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
            grow(st, ...previous);
    };
    // 结束笔画：返回撤销记录（受影响的矩形，前后两份数据）
    C.endStroke = (doc, st) => {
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
        const cells = [];
        for (let y = y0; y <= y1; y++)
            for (let xx = x0; xx <= x1; xx++) {
                const i = y * W + (((xx % W) + W) % W);
                if (doc.terrain[i] !== st.base[i] || (doc.sculptOrigin?.[i] || 0) !== (st.sculptBase?.[i] || 0) || doc.coastStrength[i] !== st.coastBase[i] || doc.reliefStrength[i] !== st.reliefBase[i] ||
                    doc.preciseOutline[i] !== st.preciseBase[i] || doc.preciseHeight[i] !== st.preciseHeightBase[i] || doc.preciseOrigin[i] !== st.preciseOriginBase[i])
                    cells.push(i);
            }
        let fineIdx = null, fineBefore = null, fineAfter = null;
        if (st.fineBase && doc.fineOutline) {
            const F = doc.fineOutline, FB = st.fineBase, FW = W * 2, list = [], had = new Set(cells);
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
                fineBefore = Int8Array.from(fineIdx, o => FB[o]);
                fineAfter = Int8Array.from(fineIdx, o => F[o]);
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
        C.touch(doc, 'terrain');
        return { type: 'terrain', modeBefore, modeAfter: doc.modes.terrain, idx, before, after, sculptBefore, sculptAfter, substrateBefore, substrateAfter, coastBefore, coastAfter, reliefBefore, reliefAfter, preciseBefore, preciseAfter, preciseHeightBefore, preciseHeightAfter, preciseOriginBefore, preciseOriginAfter, fineIdx, fineBefore, fineAfter, rect: [x0, y0, x1, y1] };
    };
    // ---------- 标签笔刷（国家、省份、文化、语言、宗教） ----------
    C.beginLabel = (doc, layer, value, opt) => { const h = C.humanView(doc), o = Object.assign({ size: 6, jitter: 0.3 }, opt); return { kind: 'label', layer, value, opt: o, base: Int16Array.from(h.layers[layer]), rect: null, last: null, seed: (doc.seed + 77) | 0, along: 0, blocked: 0 }; };
    function labelAllowed(doc, layer, i, value, opt = {}) {
        const h = C.humanView(doc);
        if (!h.land[i])
            return false;
        if (opt.onlyId != null && h.layers[layer][i] !== opt.onlyId)
            return false;
        if (opt.fillOnly && h.layers[layer][i] !== -1)
            return false;
        if (layer === 'language' && value >= 0) {
            const culture = C.entity(doc, 'language', value)?.culture;
            if (culture == null || h.layers.culture[i] !== culture)
                return false;
        }
        if (layer === 'province' && value >= 0) {
            const p = C.entity(doc, 'province', value);
            if (!p || p.country !== h.layers.country[i])
                return false;
        }
        return true;
    }
    C.labelAllowed = labelAllowed;
    C.labelStamp = (doc, st, cx, cy) => {
        const h = C.humanView(doc), L = h.layers[st.layer], view = { W: h.W, H: h.H, seed: doc.seed, _g: h._g || (h._g = grid(h.W, h.H)) };
        const fine = { ...st, opt: { ...st.opt, size: st.opt.size * 2 }, last: st.last && st.last.map(v => v * 2), rect: null };
        footprint(view, fine, cx * 2, cy * 2, (i, w) => { if (w <= 0.08 && fine.opt.size >= 1 || !h.land[i])
            return; if (!labelAllowed(doc, st.layer, i, st.value, st.opt)) {
            if ((st.opt.onlyId == null || L[i] === st.opt.onlyId) && (!st.opt.fillOnly || L[i] === -1))
                st.blocked++;
            return;
        } L[i] = st.value; });
        if (fine.rect)
            grow(st, ...fine.rect);
        st.preciseLast = fine.preciseLast;
        st.dir = fine.dir;
        st.last = [cx, cy];
    };
    C.labelTo = (doc, st, x, y) => { if (!st.last) {
        C.labelStamp(doc, st, x, y);
        return;
    }
        const [lx, ly] = st.last;
        // 与海陆笔一致：经度已归一化或连续跨越多个世界副本都走最近一段。
        if (Math.abs(x - lx) > doc.W / 2) x += Math.round((lx - x) / doc.W) * doc.W;
        const d = Math.hypot(x - lx, y - ly), step = Math.max(0.35, st.opt.size * 0.3), n = Math.max(1, Math.ceil(d / step));
        for (let k = 1; k <= n; k++)
        C.labelStamp(doc, st, lx + (x - lx) * k / n, ly + (y - ly) * k / n); };
    C.endLabel = (doc, st) => {
        const h = C.humanView(doc), L = h.layers[st.layer], idx = [], before = [], after = [];
        const [left, top, right, bottom] = st.rect || [0, 0, h.W - 1, h.H - 1];
        // Scan in canonical order for deterministic names, province seats and undo.
        // A brush crossing the meridian can touch both ends of an affected row.
        const wraps = left < 0 || right >= h.W, x0 = wraps ? 0 : left, x1 = wraps ? h.W - 1 : right;
        for (let y = top; y <= bottom; y++) {
            const row = y * h.W;
            for (let i = row + x0; i <= row + x1; i++)
                if (L[i] !== st.base[i]) {
                    idx.push(i);
                    before.push(st.base[i]);
                    after.push(L[i]);
                }
        }
        if (!idx.length)
            return null;
        const provinceBefore = st.layer === 'country' ? Int16Array.from(idx, i => h.layers.province[i]) : null;
        const names = [];
        if (st.layer === 'country' || st.layer === 'province') {
            const pending = new Map(doc[C.TABLE[st.layer]].filter(e => e.provisional).map(e => [e.id, e]));
            let draw;
            for (const i of idx) {
                if (!pending.size)
                    break;
                const e = pending.get(L[i]);
                if (!e || (h.layers.culture[i] < 0 && h.layers.language[i] < 0))
                    continue;
                draw ||= C.placeNamer(doc);
                const name = draw(st.layer, (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                names.push({ id: e.id, before: e.name, after: name });
                e.name = name;
                delete e.provisional;
                pending.delete(e.id);
            }
        }
        const createdProvinces = [];
        const moved = st.layer === 'country' ? settleProvinces(doc, idx, createdProvinces) : null;
        const provinceAfter = provinceBefore && Int16Array.from(idx, i => h.layers.province[i]);
        let languageBefore = null, languageAfter = null;
        const affected = [st.layer];
        if (st.layer === 'culture') {
            const field = h.layers.language, parents = new Map(doc.languages.map(e => [e.id, e.culture]));
            // 未归属语言等待显式归属；绘制新文明时保留可承接的旧范围。
            const outsideParent = i => field[i] >= 0 && parents.get(field[i]) != null && parents.get(field[i]) !== L[i];
            if (idx.some(outsideParent)) {
                languageBefore = Int16Array.from(idx, i => field[i]);
                for (const i of idx)
                    if (outsideParent(i))
                        field[i] = -1;
                languageAfter = Int16Array.from(idx, i => field[i]);
                affected.push('language');
            }
        }
        if (provinceBefore && (moved.length || provinceBefore.some((v, k) => v !== provinceAfter[k])))
            affected.push('province');
        const modesBefore = {}, modesAfter = {};
        for (const layer of affected) {
            modesBefore[layer] = doc.modes[layer];
            C.touch(doc, layer);
            modesAfter[layer] = doc.modes[layer];
        }
        C.syncHumanCoarse(doc, affected, idx);
        return { type: 'label', layer: st.layer, idx: Int32Array.from(idx), before: Int16Array.from(before), after: Int16Array.from(after), moved, createdProvinces, provinceBefore, provinceAfter, languageBefore, languageAfter, modesBefore, modesAfter, names };
    };
    C.lasso = (doc, layer, value, pts, opt = {}) => {
        const h = C.humanView(doc), { W, H } = h, L = h.layers[layer], base = Int16Array.from(L);
        if (pts.length < 6)
            return null;
        const x0r = pts[0] * 2, P = [];
        for (let k = 0; k < pts.length; k += 2) {
            let x = pts[k] * 2;
            while (x - x0r > W / 2)
                x -= W;
            while (x0r - x > W / 2)
                x += W;
            P.push(x, pts[k + 1] * 2);
        }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < P.length; k += 2) {
            minX = Math.min(minX, P[k]);
            maxX = Math.max(maxX, P[k]);
            minY = Math.min(minY, P[k + 1]);
            maxY = Math.max(maxY, P[k + 1]);
        }
        const inside = (x, y) => { let c = false; for (let a = 0, b = P.length - 2; a < P.length; b = a, a += 2) {
            const xa = P[a], ya = P[a + 1], xb = P[b], yb = P[b + 1];
            if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa)
                c = !c;
        } return c; };
        for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++)
            for (let xx = Math.floor(minX); xx <= Math.ceil(maxX); xx++) {
                if (!inside(xx + .5, y + .5))
                    continue;
                const i = y * W + (((xx % W) + W) % W);
                if (labelAllowed(doc, layer, i, value, opt))
                    L[i] = value;
            }
        return C.endLabel(doc, { layer, base });
    };
    C.fill = (doc, layer, value, x, y, opt = {}) => {
        const h = C.humanView(doc), { W, H } = h, L = h.layers[layer], s0 = clamp(Math.floor(y * 2), 0, H - 1) * W + (((Math.floor(x * 2) % W) + W) % W);
        if (!labelAllowed(doc, layer, s0, value, opt))
            return null;
        const from = L[s0];
        if (from === value)
            return null;
        const base = Int16Array.from(L), cnty = h.layers.country[s0], st = [s0], seen = new Uint8Array(W * H);
        seen[s0] = 1;
        while (st.length) {
            const i = st.pop();
            L[i] = value;
            for (let k = 0; k < 4; k++) {
                const j = nbr(W, H, i, k);
                if (j < 0 || seen[j] || base[j] !== from || !labelAllowed(doc, layer, j, value, opt))
                    continue;
                if (layer === 'province' && h.layers.country[j] !== cnty)
                    continue;
                seen[j] = 1;
                st.push(j);
            }
        }
        return C.endLabel(doc, { layer, base });
    };
    function settleProvinces(doc, cells, created) {
        const h = C.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId = new Map(doc.provinces.map(p => [p.id, p])), touched = new Set(), moved = [];
        for (const i of cells)
            if (P[i] >= 0)
                touched.add(P[i]);
        if (touched.size) {
            const owner = new Map();
            for (let i = 0; i < P.length; i++) {
                const p = P[i];
                if (p < 0 || !touched.has(p))
                    continue;
                const c = Cn[i], o = owner.get(p);
                if (o === undefined)
                    owner.set(p, c);
                else if (o !== c)
                    owner.set(p, -2);
            }
            for (const [pid, c] of owner) {
                const e = byId.get(pid);
                if (e && c >= 0 && c !== e.country) {
                    const srcBefore = e.src;
                    moved.push({ id: e.id, name: e.name, from: e.country, to: c, srcBefore, srcAfter: srcBefore === 'auto' ? 'edited' : srcBefore });
                    e.country = c;
                    if (e.src === 'auto')
                        e.src = 'edited';
                }
            }
        }
        // A whole transferred province keeps its identity. A partial transfer
        // grows adjacent provinces of the recipient only through captured land.
        const gaps = new Set(), queue = [];
        for (const i of cells)
            if (P[i] >= 0 && byId.get(P[i])?.country !== Cn[i]) {
                P[i] = -1;
                if (Cn[i] >= 0 && h.land[i])
                    gaps.add(i);
            }
        for (const i of gaps) {
            let nearest = -1;
            for (let k = 0; k < 4; k++) {
                const j = nbr(h.W, h.H, i, k);
                if (j < 0 || gaps.has(j) || !h.land[j] || Cn[j] !== Cn[i] || byId.get(P[j])?.country !== Cn[i])
                    continue;
                if (nearest < 0 || P[j] < nearest)
                    nearest = P[j];
            }
            if (nearest >= 0) {
                P[i] = nearest;
                queue.push(i);
            }
        }
        for (const i of queue)
            gaps.delete(i);
        let head = 0;
        while (head < queue.length || gaps.size) {
            // An isolated acquisition cannot borrow a province from across water
            // or across another country. Keep its connected land as a new province.
            if (head === queue.length) {
                const i = gaps.values().next().value;
                const name = C.placeNamer(doc)('province', (i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                const entry = C.addEntity(doc, 'province', { country: Cn[i], name });
                created.push({ ...entry });
                P[i] = entry.id;
                gaps.delete(i);
                queue.push(i);
            }
            const i = queue[head++];
            for (let k = 0; k < 4; k++) {
                const j = nbr(h.W, h.H, i, k);
                if (j < 0 || Cn[j] !== Cn[i] || !gaps.delete(j))
                    continue;
                P[j] = P[i];
                queue.push(j);
            }
        }
        return moved;
    }
    C.clipProvinces = (doc, cells) => {
        const h = C.humanView(doc), P = h.layers.province, Cn = h.layers.country, byId = new Map(doc.provinces.map(p => [p.id, p]));
        const check = i => { const p = P[i]; if (p < 0)
            return; const e = byId.get(p); if (!e || Cn[i] !== e.country)
            P[i] = -1; };
        if (cells)
            for (const i of cells)
                check(i);
        else
            for (let i = 0; i < P.length; i++)
                check(i);
        C.syncHumanCoarse(doc, ['province'], cells);
    };
    C.applyRecord = (doc, rec, dir) => {
        const v = dir < 0 ? rec.before : rec.after;
        if (rec.provinceCities)
            C.restoreProvinceCities(doc, dir < 0 ? rec.provinceCities.before : rec.provinceCities.after);
        if (rec.type === 'terrain' && rec.sculptAfter) {
            if (!doc.sculptOrigin)
                doc.sculptOrigin = new Float32Array(doc.terrain.length);
            const values = dir < 0 ? rec.sculptBefore : rec.sculptAfter;
            const weights = dir < 0 ? rec.substrateBefore : rec.substrateAfter;
            if (weights && !doc.substrateStrength)
                doc.substrateStrength = Uint8Array.from(doc.coastStrength);
            for (let k = 0; k < rec.idx.length; k++) {
                doc.sculptOrigin[rec.idx[k]] = values[k];
                if (weights)
                    doc.substrateStrength[rec.idx[k]] = weights[k];
            }
        }
        if (rec.type === 'terrain') {
            C.brushWeights(doc);
            const cw = dir < 0 ? rec.coastBefore : rec.coastAfter, rw = dir < 0 ? rec.reliefBefore : rec.reliefAfter, pw = dir < 0 ? rec.preciseBefore : rec.preciseAfter, ph = dir < 0 ? rec.preciseHeightBefore : rec.preciseHeightAfter, po = dir < 0 ? rec.preciseOriginBefore : rec.preciseOriginAfter;
            if (pw)
                C.ensurePreciseOutline(doc);
            for (let k = 0; k < rec.idx.length; k++) {
                const i = rec.idx[k];
                doc.terrain[i] = v[k];
                if (cw)
                    doc.coastStrength[i] = cw[k];
                if (rw)
                    doc.reliefStrength[i] = rw[k];
                if (pw)
                    doc.preciseOutline[i] = pw[k];
                if (ph)
                    doc.preciseHeight[i] = ph[k];
                if (po)
                    doc.preciseOrigin[i] = po[k];
            }
            if (rec.fineIdx) {
                const F = C.ensureFine(doc), fv = dir < 0 ? rec.fineBefore : rec.fineAfter;
                for (let k = 0; k < rec.fineIdx.length; k++)
                    F[rec.fineIdx[k]] = fv[k];
            }
            doc.modes.terrain = dir < 0 ? rec.modeBefore : rec.modeAfter;
            doc.terrainRev++;
        }
        else if (rec.type === 'label') {
            const h = C.humanView(doc), L = h.layers[rec.layer], P = dir < 0 ? rec.provinceBefore : rec.provinceAfter, U = dir < 0 ? rec.languageBefore : rec.languageAfter;
            for (let k = 0; k < rec.idx.length; k++) {
                L[rec.idx[k]] = v[k];
                if (P)
                    h.layers.province[rec.idx[k]] = P[k];
                if (U)
                    h.layers.language[rec.idx[k]] = U[k];
            }
            Object.assign(doc.modes, dir < 0 ? rec.modesBefore : rec.modesAfter);
            for (const n of rec.names || []) {
                const e = C.entity(doc, rec.layer, n.id);
                e.name = dir < 0 ? n.before : n.after;
                if (dir < 0)
                    e.provisional = true;
                else
                    delete e.provisional;
            }
            if (rec.moved)
                for (const m of rec.moved) {
                    const e = C.entity(doc, 'province', m.id);
                    if (e) {
                        e.country = dir < 0 ? m.from : m.to;
                        const src = dir < 0 ? m.srcBefore : m.srcAfter;
                        if (src === undefined)
                            delete e.src;
                        else
                            e.src = src;
                    }
                }
            if (rec.createdProvinces?.length) {
                if (dir > 0)
                    doc.provinces.push(...rec.createdProvinces.map(p => ({ ...p })));
                else {
                    const ids = new Set(rec.createdProvinces.map(p => p.id));
                    doc.provinces = doc.provinces.filter(p => !ids.has(p.id));
                }
            }
            C.syncHumanCoarse(doc, P ? [rec.layer, 'province'] : U ? [rec.layer, 'language'] : [rec.layer], rec.idx);
        }
        else if (rec.type === 'state')
            C.restoreState(doc, dir < 0 ? rec.before : rec.after);
        else if (rec.type === 'countryAttr') {
            const e = C.entity(doc,'country',rec.id);
            if (e) {
                if (v.value == null) delete e[rec.key];
                else e[rec.key] = v.value;
                e.src = v.src;
                doc.modes.country = v.mode;
            }
        }
        else if (rec.type === 'entityName') {
            const entity = C.entity(doc, rec.layer, rec.id);
            if (entity) {
                entity.name = v.name;
                for (const key of ['src', 'provisional']) {
                    if (v[key] === undefined)
                        delete entity[key];
                    else
                        entity[key] = v[key];
                }
                doc.modes[rec.layer] = v.mode;
            }
        }
        else if (rec.type === 'cityMove')
            C.restoreCityMove(doc, v);
        else if (rec.type === 'provinceCity')
            C.restoreProvinceCities(doc, v);
        else if (rec.type === 'roadEdit') {
            const affected = new Set([...rec.before.roads, ...rec.after.roads].map(entry => entry.road.id));
            doc.roads = doc.roads.filter(r => !affected.has(r.id));
            for (const { index, road } of v.roads)
                doc.roads.splice(index, 0, copyRoad(road));
            doc.modes[rec.layer] = v.mode;
        }
        else if (rec.type === 'roadClass') {
            const road = doc.roads.find(r => r.id === rec.id);
            road.cls = v.cls;
            if (v.src === undefined)
                delete road.src;
            else
                road.src = v.src;
            doc.modes[rec.layer] = v.mode;
        }
    };
    // 移动城市只会影响城市表和与其相连的路线，无需克隆整个交通网络。
    C.snapshotCityMoves = (doc, cities) => {
        const ids = new Set(cities.map(c => c.id));
        return {
            cities: JSON.parse(JSON.stringify(doc.cities)),
            roads: JSON.parse(JSON.stringify(doc.roads.filter(r => ids.has(r.a) || ids.has(r.b)))),
            modes: { ...doc.modes }
        };
    };
    C.finishCityMoves = (doc, cities) => {
        const moved = new Map(cities.map(c => [c.id, c]));
        for (const city of cities)
            if (city.src === 'auto')
                city.src = 'edited';
        let stale = 0;
        for (const road of doc.roads) {
            const a = moved.get(road.a), b = moved.get(road.b), oldPoints = C.roadKnots(road);
            if ((!a && !b) || oldPoints.length < 2)
                continue;
            const pts = oldPoints.slice();
            const setEnd = (i, city) => {
                pts[i] = city.x + Math.round((pts[i] - city.x) / doc.W) * doc.W;
                pts[i + 1] = city.y;
            };
            if (a)
                setEnd(0, a);
            if (b)
                setEnd(pts.length - 2, b);
            if (road.knots) {
                road.pts = C.reshapeRoad(road, pts, doc.H);
                road.knots = pts;
            }
            else
                road.pts = pts;
            if (road.src === 'auto') {
                road.needsRebuild = true;
                stale++;
            }
            C.touch(doc, road.kind === 'land' ? 'roads' : 'waterways');
        }
        C.assignCapitals(doc);
        C.touch(doc, 'cities');
        return stale;
    };
    C.restoreCityMove = (doc, state) => {
        for (const s of state.seats || []) {
            const p = C.entity(doc, 'province', s.id);
            if (p) {
                p.seat = s.seat;
                p.autoSeat = s.autoSeat;
            }
        }
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        const routes = new Map(state.roads.map(r => [r.id, r]));
        for (let i = 0; i < doc.roads.length; i++)
            if (routes.has(doc.roads[i].id))
                doc.roads[i] = JSON.parse(JSON.stringify(routes.get(doc.roads[i].id)));
        Object.assign(doc.modes, state.modes);
    };
    // 设置治所不改省份格网；只记录会变化的实体和模式。
    C.snapshotProvinceCities = doc => ({
        provinces: JSON.parse(JSON.stringify(doc.provinces)),
        cities: JSON.parse(JSON.stringify(doc.cities)),
        modes: { ...doc.modes }
    });
    C.restoreProvinceCities = (doc, state) => {
        doc.provinces = JSON.parse(JSON.stringify(state.provinces));
        doc.cities = JSON.parse(JSON.stringify(state.cities));
        Object.assign(doc.modes, state.modes);
    };
    C.snapshotState = (doc, parts) => {
        const s = { parts };
        for (const p of parts) {
            if (p === 'name')
                s.name = doc.name;
            if (p === 'magic') s.magic=structuredClone(doc.baseState?.magic);
            if (p === 'terrain') {
                C.brushWeights(doc);
                s.generatedLakes = doc.generatedLakes;
                s.generatedElevation = doc.generatedElevation;
                s.terrain = Float32Array.from(doc.terrain);
                s.sculptOrigin = doc.sculptOrigin?.slice();
                s.substrateStrength = doc.substrateStrength?.slice();
                s.coastStrength = Uint8Array.from(doc.coastStrength);
                s.reliefStrength = Uint8Array.from(doc.reliefStrength);
                s.preciseOutline = doc.preciseOutline ? Uint8Array.from(doc.preciseOutline) : null;
                s.preciseHeight = doc.preciseHeight ? Float32Array.from(doc.preciseHeight) : null;
                s.preciseOrigin = doc.preciseOrigin ? Float32Array.from(doc.preciseOrigin) : null;
                s.fineOutline = doc.fineOutline ? Int8Array.from(doc.fineOutline) : null;
                if (doc.human)
                    s.humanLand = Uint8Array.from(doc.human.land);
            }
            else if (C.LABELS.includes(p)) {
                s[p] = Int16Array.from(doc.layers[p]);
                if (doc.human)
                    s['h_' + p] = Int16Array.from(doc.human.layers[p]);
            }
            const table = C.TABLE[p] || p;
            if (Array.isArray(doc[table]))
                s['t_' + table] = JSON.parse(JSON.stringify(doc[table]));
        }
        s.modes = Object.assign({}, doc.modes);
        return s;
    };
    C.restoreState = (doc, s) => {
        for (const p of s.parts) {
            if (p === 'name')
                doc.name = s.name;
            if (p === 'magic') {
                if (s.magic) doc.baseState.magic=structuredClone(s.magic);
                else delete doc.baseState.magic;
            }
            if (p === 'terrain') {
                C.brushWeights(doc);
                doc.generatedLakes = s.generatedLakes;
                doc.generatedElevation = s.generatedElevation;
                doc.terrain.set(s.terrain);
                doc.sculptOrigin = s.sculptOrigin?.slice();
                doc.substrateStrength = s.substrateStrength?.slice();
                doc.coastStrength.set(s.coastStrength);
                doc.reliefStrength.set(s.reliefStrength);
                doc.preciseOutline = s.preciseOutline ? Uint8Array.from(s.preciseOutline) : null;
                doc.preciseHeight = s.preciseHeight ? Float32Array.from(s.preciseHeight) : null;
                doc.preciseOrigin = s.preciseOrigin ? Float32Array.from(s.preciseOrigin) : null;
                doc.fineOutline = s.fineOutline ? Int8Array.from(s.fineOutline) : null;
                if (doc.human && s.humanLand)
                    doc.human.land.set(s.humanLand);
                doc.terrainRev++;
            }
            else if (C.LABELS.includes(p)) {
                doc.layers[p].set(s[p]);
                if (doc.human && s['h_' + p])
                    doc.human.layers[p].set(s['h_' + p]);
            }
            const tab = p === 'terrain' ? null : C.TABLE[p] || p;
            if (tab && s['t_' + tab])
                doc[tab] = JSON.parse(JSON.stringify(s['t_' + tab]));
        }
        Object.assign(doc.modes, s.modes);
        if (doc.human && s.parts.includes('terrain'))
            C.syncHumanCoarse(doc);
        else if (doc.human) {
            const layers = s.parts.filter(p => C.LABELS.includes(p));
            if (layers.length)
                C.syncHumanCoarse(doc, layers);
        }
    };
    // ---------- 自然海岸 ----------
    // 在编辑网格建立带符号的岸距，算法介入用原种子的形变噪声决定湾岬。
    // 在原始物理网格定位零线，两岸从同一坡度接入各自的原地形。岸带外返回 NaN。
    C.coastField = doc => G.AtlasCoastField.compute(doc);
    // 海岸噪声版本：2 = 梯度（simplex）噪声，在经度圆柱上取样（东西无缝），湾岬走向任意、没有值噪声沿格网的横平竖直；
    // 再加一层“折痕”给出窄长的溺谷与峡湾。新建底稿用 2；旧底稿（无 coastV）仍用原值噪声，已画好的岸线不会变形。
    C.COAST_V = 2;
    function coastNoise(worldSeed, FW, version) {
        if (version >= 2 && G.Noise)
            return G.AtlasCoastNoise(G.Noise.simplex3, worldSeed, FW);
        const seed = (worldSeed | 0) + 4049;
        const P1 = Math.round(FW * .022), P2 = Math.round(FW * .07), P3 = Math.round(FW * .22), P4 = Math.round(FW * .6);
        return (x, y) => {
            const wx = 9 * fbm(x * .022, y * .022, seed + 1, 2, P1), wy = 9 * fbm(x * .022 + 31.7, y * .022 + 11.3, seed + 2, 2, P1);
            return 6.5 * fbm((x + wx) * .022, (y + wy) * .022, seed + 3, 3, P1) + 3.6 * fbm((x + wx) * .07, (y + wy) * .07, seed + 5, 2, P2) +
                1.3 * fbm(x * .22, y * .22, seed + 4, 2, P3) + .35 * fbm(x * .6, y * .6, seed + 6, 1, P4);
        };
    }
    // The brush repeatedly samples the same native cells as their heights change.
    // Only the seeded offset is reusable; coast strength, material and distance stay live.
    C.brushCoastNoise = (seed, FW, version) => {
        const sample = coastNoise(seed, FW, version), ids = new Int32Array(128 * 128).fill(-1), values = new Float64Array(ids.length);
        return (x, y) => {
            if (!Number.isInteger(x) || !Number.isInteger(y))
                return sample(x, y);
            const index = (y & 127) * 128 + (x & 127), id = y * FW + x;
            if (ids[index] !== id) {
                values[index] = sample(x, y);
                ids[index] = id;
            }
            return values[index];
        };
    };
    C.coastSampler = (doc, FW, amp, field, heightAt, noiseAt = coastNoise(doc.seed, FW, doc.coastV)) => {
        amp = amp == null ? 1 : amp;
        const { W, H, terrain: T } = doc;
        const { sdf: S, hard } = field || C.coastField(doc);
        const k = W / FW;
        const highBankWidth = elevation => 3 * smooth((elevation - 300) / 3600);
        const f = (fx, fy) => {
            let sx = (fx + 0.5) * k - 0.5;
            sx = ((sx % W) + W) % W;
            const sy = clamp((fy + 0.5) * k - 0.5, 0, H - 1), x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
            const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            const sd = S[i00] * w00 + S[i01] * w01 + S[i10] * w10 + S[i11] * w11;
            if (sd > 9.5 * amp + 0.6 || sd < -9.5 * amp - 0.6)
                return NaN;
            // 域扭曲 + 多个尺度的起伏（单位：编辑格；值噪声的典型幅度约为系数的三成）：大湾大岬、小湾、碎岸与礁石
            const cw = doc.coastStrength;
            const hardShore = hard[i00] || hard[i01] || hard[i10] || hard[i11] ||
                (cw && (!cw[i00] || !cw[i01] || !cw[i10] || !cw[i11]));
            const localAmp = hardShore ? 0 : amp * C.weightAt(cw, i00, i01, i10, i11, w00, w01, w10, w11);
            let wl = 0, el = 0, ws = 0, es = 0;
            const acc = (i, w) => { const z = heightAt ? heightAt(i) : T[i]; if (T[i] > 0) {
                wl += w;
                el += w * z;
            }
            else {
                ws += w;
                es += w * z;
            } };
            acc(i00, w00);
            acc(i01, w01);
            acc(i10, w10);
            acc(i11, w11);
            // 零介入只关闭随机改形，不把海岸退化成最近邻方格。对称的符号距离在格心之间插值，
            // 零线忠实通过手绘海陆交界；两侧使用同一尺度的连续岸坡，让后续插值仍能定位亚格海岸。
            if (localAmp === 0) {
                // 混合海陆的插值格内用对称类别场，避免距离场的对角值吞掉单格小岛或封死窄海峡。
                const edge = wl > 0 && ws > 0 ? (wl - ws) * 0.5 : sd;
                const landSide = edge > 0, d = Math.abs(edge), b = landSide ? (wl ? el / wl : 40) : (ws ? es / ws : -80);
                const near = (landSide ? 1 : -1) * 25 * d;
                const t = smooth((d - 1) / (2 + (landSide ? highBankWidth(b) : 0)));
                const value = near * (1 - t) + b * t;
                return landSide ? Math.max(0.01, value) : Math.min(-0.01, value);
            }
            const c = sd + localAmp * noiseAt(((fx % FW) + FW) % FW, fy);
            // Both banks meet at the same gradient. Interpolating a deep seabed
            // directly against a low land sample pins the zero line to grid corners.
            const distance = Math.abs(c), near = 25 * c;
            if (distance <= 1)
                return near;
            // A noise-displaced shore may cross an entirely inland/ocean stencil.
            // Blend the missing side continuously as the last source weight vanishes.
            const bed = c > 0 ? el + (1 - wl) * 40 : es - (1 - ws) * 80;
            // A lake cut through a high ridge has much more elevation to join than
            // a lowland coast. Keep its signed waterline, then grade the bank inland.
            const width = c > 0 ? 2.5 + highBankWidth(bed) : 3;
            const t = smooth((distance - 1) / width);
            return near + (bed - near) * t;
        };
        f.sdf = S;
        f.hard = hard;
        return f;
    };
    let ocean;
    C.oceanBase = ({ W, H }) => {
        if (!ocean || ocean.fullW !== W * 2 || ocean.fullH !== H * 2) {
            ocean = { T: new Float32Array(W * H).fill(oceanLevel), full: new Float32Array(W * H * 4).fill(oceanLevel), fullW: W * 2, fullH: H * 2 };
        }
        return ocean;
    };
    // An automatic terrain operation bakes a new physical surface. Subsequent
    // brush strokes are displacements relative to these exact Float32 samples.
    const generatedBases = new WeakMap();
    C.generatedBase = doc => {
        const full = doc.generatedElevation;
        if (!full)
            return null;
        let base = generatedBases.get(full);
        if (base && base.lakes === doc.generatedLakes)
            return base;
        const { W, H } = doc, fullW = W * 2, fullH = H * 2;
        if (!(full instanceof Float32Array) || full.length !== fullW * fullH)
            throw Error('自动地形高程尺寸不符');
        const T = new Float32Array(W * H);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = 2 * y * fullW + 2 * x;
                T[y * W + x] = (full[i] + full[i + 1] + full[i + fullW] + full[i + fullW + 1]) / 4;
            }
        base = { T, full, fullW, fullH, lakes: doc.generatedLakes, explicitLakeOutline: !!doc.generatedLakes, display: doc.generatedLakes && G.Hydro.mountainLakeSurface(full, fullW, fullH, doc.generatedLakes) };
        generatedBases.set(full, base);
        return base;
    };
    C.installGeneratedTerrain = (doc, full, lakes) => {
        if (!(full instanceof Float32Array) || full.length !== doc.W * doc.H * 4)
            throw Error('生成的物理高程与底稿尺寸不符');
        if (lakes && (!(lakes instanceof Uint8Array) || lakes.length !== full.length))
            throw Error('湖区与地形尺寸不符');
        doc.generatedLakes = lakes;
        doc.generatedElevation = full;
        doc.terrain.set(C.generatedBase(doc).T);
        delete doc.sculptOrigin;
        delete doc.substrateStrength;
        doc.preciseOutline = doc.preciseHeight = doc.preciseOrigin = doc.fineOutline = null;
        doc.coastStrength.fill(255);
        doc.reliefStrength.fill(255);
    };
    // 新画出来的地貌沿用山脊和丘陵纹理；细节只混入正在重建的海陆交界区域。
    function newSurface(v, strength, x, y, FW, seed) {
        // Keep the signed shore profile intact through zero. Constant-amplitude
        // microrelief followed by a sign clamp produces flat shelves at +/-1 m.
        if (Math.abs(v) <= 25)
            return v;
        strength *= smooth((Math.abs(v) - 25) / 35);
        if (v <= 0)
            return Math.min(-1, v + strength * 25 * fbm(x * 0.12, y * 0.12, seed + 77, 3));
        const near = Math.min(1, v / 60);
        const hills = near * (55 + .06 * v) * fbm(x * .03, y * .03, seed + 75, 3, Math.round(FW * .03));
        const ridge = (30 + .13 * v) * near * (ridged(x * .09, y * .09, seed + 71, 4, Math.round(FW * .09)) * 2 - 1);
        return Math.max(1, v + strength * (hills + ridge + 18 * fbm(x * .3, y * .3, seed + 73, 2)));
    }
    C.fullRaster = doc => C.composite(doc, C.oceanBase(doc));
    // 原版自然岸线在 10.1 个编辑格内取样，预留格心插值范围，并在经度接缝处环绕。
    C.coastReach = 12;
    C.flipMask = (doc, baseline) => {
        const { W, H, terrain, preciseOutline } = doc, n = W * H, flip = new Uint8Array(n);
        let changed = false;
        for (let i = 0; i < n; i++) {
            if (preciseOutline?.[i] && preciseOutline[i] !== 3)
                continue;
            if ((terrain[i] > 0) !== (baseline[i] > 0)) {
                flip[i] = 1;
                changed = true;
            }
        }
        if (!changed)
            return null;
        const reach = C.coastReach, rowMask = new Uint8Array(n), mask = new Float32Array(n);
        const wrap = x => ((x % W) + W) % W;
        for (let y = 0; y < H; y++) {
            const row = y * W;
            let count = 0;
            for (let k = -reach; k <= reach; k++)
                count += flip[row + wrap(k)];
            for (let x = 0; x < W; x++) {
                rowMask[row + x] = +(count > 0);
                count += flip[row + wrap(x + reach + 1)] - flip[row + wrap(x - reach)];
            }
        }
        for (let x = 0; x < W; x++) {
            let count = 0;
            for (let y = 0; y <= Math.min(reach, H - 1); y++)
                count += rowMask[y * W + x];
            for (let y = 0; y < H; y++) {
                mask[y * W + x] = +(count > 0);
                if (y + reach + 1 < H)
                    count += rowMask[(y + reach + 1) * W + x];
                if (y >= reach)
                    count -= rowMask[(y - reach) * W + x];
            }
        }
        return mask;
    };
    // 精确笔仅修改自身细像素，不能改变其他普通海岸笔使用的拓扑场。
    C.coastSource = (doc, B) => { const P = doc.preciseOutline, T = doc.terrain; if (!P)
        return doc; let terrain = null, any = false; for (let i = 0; i < T.length; i++)
        if (P[i] && P[i] !== 3) {
            any = true;
            if ((T[i] > 0) !== (B[i] > 0)) {
                if (!terrain)
                    terrain = Float32Array.from(T);
                terrain[i] = B[i];
            }
        } return any ? { ...doc, terrain: terrain || T, preciseOutline: null } : doc; };
    // Recover the substrate only where a previously applied fine stroke has been overwritten.
    // Untouched samples retain their original full-resolution height, including shore relief.
    function restoredFineBed(base, x, y, i) {
        const W = base.fullW, H = base.fullH, mask = base.fineOutline;
        const origin = base.preciseOutline?.[i] === 3 && base.preciseOrigin ? base.preciseOrigin[i] : base.T[i];
        let weighted = 0, total = 0, count = 0;
        for (let radius = 1; radius <= 7 && count < 4; radius++) {
            for (let dy = -radius; dy <= radius; dy++) {
                if (y + dy < 0 || y + dy >= H)
                    continue;
                for (let dx = -radius; dx <= radius; dx++) {
                    if (Math.abs(dx) !== radius && Math.abs(dy) !== radius)
                        continue;
                    const j = (y + dy) * W + (x + dx + W) % W, v = base.full[j];
                    if (mask[j] || (v > 0) !== (origin > 0))
                        continue;
                    const weight = 1 / (dx * dx + dy * dy);
                    weighted += v * weight;
                    total += weight;
                    count++;
                }
            }
        }
        return total ? weighted / total : origin;
    }
    const originalCoastDistances = new WeakMap();
    const nativeLakeMasks = new WeakMap(), sculptLakeMasks = new WeakMap();
    function substrateSampler(doc, base, prepared) {
        base = C.generatedBase(doc) || base;
        const { W, H, terrain: T } = doc, B = base.T, FW = base.fullW, FH = base.fullH, F = base.full, D = prepared.delta || new Float32Array(W * H);
        let any = !!prepared.any;
        if (!prepared.delta)
            for (let i = 0; i < D.length; i++) {
                const d = T[i] - B[i];
                if (doc.preciseOutline && doc.preciseOutline[i] && doc.preciseOutline[i] !== 3 && (T[i] > 0) !== (B[i] > 0)) {
                    continue;
                }
                if (d !== 0) {
                    D[i] = d;
                    any = true;
                }
            }
        // 相同的精细岸坡已经固化在原图的物理高程中，再叠加会在每次保存时改变水深。
        const underlying = (x, y) => {
            const o = y * FW + x;
            return base.fineOutline?.[o] && !doc.fineOutline?.[o]
                ? restoredFineBed(base, x, y, Math.floor(y / 2) * W + Math.floor(x / 2)) : F[o];
        };
        const finish = (x, y, v) => {
            const i = Math.min(H - 1, Math.floor((y + 0.5) * H / FH)) * W + Math.min(W - 1, Math.floor((x + 0.5) * W / FW)), o = y * FW + x;
            v = Math.fround(v === F[o] ? v : clamp(v, -11000, 9500));
            if (doc.preciseOutline?.[i] && doc.preciseOutline[i] !== base.preciseOutline?.[i])
                v = Math.fround(C.preciseValue(doc, i, v, B));
            const fine = doc.fineOutline?.[o];
            if (fine) {
                if (fine !== base.fineOutline?.[o])
                    v = C.fineValue(doc, x, y, v);
                else if (T[i] === B[i])
                    v = F[o]; // keep an already-baked fine shore outside the stroke
            }
            return Math.fround(v);
        };
        if (!any)
            return (x, y) => finish(x, y, underlying(x, y));
        const kx = W / FW, ky = H / FH, flip = i => D[i] !== 0 && (T[i] > 0) !== (B[i] > 0) ? 1 : 0;
        const M = Object.hasOwn(prepared, "mask") ? prepared.mask : C.flipMask(doc, B), coastDoc = prepared.coastDoc || (M ? C.coastSource(doc, B) : doc);
        const cs = M ? (prepared.cs || C.coastSampler(coastDoc, FW, 1, prepared.field)) : null;
        // Compare against the saved contour in the search halo. The natural coast
        // sampler also returns heights along pre-existing, unrelated shores there.
        let oldSdf = null;
        if (cs) {
            oldSdf = originalCoastDistances.get(B);
            if (!oldSdf) {
                oldSdf = C.coastField({ W, H, terrain: B }).sdf;
                originalCoastDistances.set(B, oldSdf);
            }
        }
        const sampleMask = (mask, i00, i01, i10, i11, tx, ty) => mask ? (mask[i00] * (1 - tx) + mask[i01] * tx) * (1 - ty) + (mask[i10] * (1 - tx) + mask[i11] * tx) * ty : 0;
        return (x, y) => {
            const sy = clamp((y + 0.5) * ky - 0.5, 0, H - 1), y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), ty = sy - y0;
            let sx = (x + 0.5) * kx - 0.5;
            sx = ((sx % W) + W) % W;
            const x0 = Math.floor(sx), x1 = (x0 + 1) % W, tx = sx - x0, o = y * FW + x;
            const a = D[y0 * W + x0], b = D[y0 * W + x1], c = D[y1 * W + x0], d = D[y1 * W + x1];
            const edited = sampleMask(M, y0 * W + x0, y0 * W + x1, y1 * W + x0, y1 * W + x1, tx, ty);
            const m = edited;
            if (m > 0) {
                const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1;
                const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
                const nc = cs(x, y), CT = coastDoc.terrain;
                // 搜索范围还覆盖笔迹旁的深海和内陆，直接使用这些位置的原始物理高程。
                if (Number.isNaN(nc) && a === 0 && b === 0 && c === 0 && d === 0)
                    return finish(x, y, underlying(x, y));
                const drawn = (CT[i00] * (1 - tx) + CT[i01] * tx) * (1 - ty) + (CT[i10] * (1 - tx) + CT[i11] * tx) * ty;
                if (oldSdf && !a && !b && !c && !d) {
                    const field = cs.sdf;
                    const sameCoast = field[i00] === oldSdf[i00] && field[i01] === oldSdf[i01] &&
                        field[i10] === oldSdf[i10] && field[i11] === oldSdf[i11];
                    // Beyond the new shore's slope the sampler returns the unchanged
                    // coarse height. Keep the original physical detail in that cell.
                    if (sameCoast || Math.fround(nc) === Math.fround(drawn))
                        return finish(x, y, underlying(x, y));
                }
                // 海岸改动的中心替换原地形，外围逐渐混回底图，避免沿权重边缘产生断层。
                const strength = C.weightAt(doc.reliefStrength, y0 * W + x0, y0 * W + x1, y1 * W + x0, y1 * W + x1, (1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty);
                const target = newSurface(Number.isNaN(nc) ? drawn : nc, strength, x, y, FW, doc.seed);
                const ww = Math.min(1, m * 1.6), baseValue = underlying(x, y) + ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
                return finish(x, y, baseValue + (target - baseValue) * ww);
            }
            if (a === 0 && b === 0 && c === 0 && d === 0)
                return finish(x, y, underlying(x, y));
            const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            const dl = a * w00 + b * w01 + c * w10 + d * w11, fl = flip(i00) * w00 + flip(i01) * w01 + flip(i10) * w10 + flip(i11) * w11;
            // 海陆翻转处（新画的陆地、淹掉的陆地）直接用新画的高程，不让原来的海底或山地起伏透出来
            let v = underlying(x, y) + dl;
            if (fl > 0)
                v = v * (1 - fl) + (T[i00] * w00 + T[i01] * w01 + T[i10] * w10 + T[i11] * w11) * fl;
            const rw = C.weightAt(doc.reliefStrength, i00, i01, i10, i11, w00, w01, w10, w11);
            return finish(x, y, v + rw * (C.landTexture(v, dl, x, y, FW, doc.seed | 0) - v));
        };
    }
    function sculptSubstrate(doc, base, prepared) {
        const { terrain, sculptOrigin: origins } = doc, FW = base.fullW;
        const formed = Float32Array.from(terrain), strength = Uint8Array.from(doc.reliefStrength);
        const delta = new Float32Array(terrain.length);
        let any = false;
        for (let i = 0; i < formed.length; i++) {
            if (origins[i]) {
                formed[i] = origins[i];
                strength[i] = doc.substrateStrength?.[i] ?? doc.coastStrength[i];
            }
            const precise = doc.preciseOutline?.[i];
            if (precise && precise !== 3 && (formed[i] > 0) !== (base.T[i] > 0))
                continue;
            delta[i] = formed[i] - base.T[i];
            if (delta[i])
                any = true;
        }
        const bed = { ...doc, terrain: formed, reliefStrength: strength, sculptOrigin: null };
        const opts = { ...prepared, delta, any };
        if (opts.cs) {
            opts.coastDoc = C.coastSource(bed, base.T);
            opts.cs = C.coastSampler(opts.coastDoc, FW, 1, { sdf: opts.cs.sdf, hard: opts.cs.hard });
        }
        else
            delete opts.coastDoc;
        const substrate = substrateSampler(bed, base, opts);
        const tiles = [], shoreTiles = [], tileColumns = Math.ceil(FW / 32), FH = base.fullH;
        function ground(x, y) {
            const key = (y >> 5) * tileColumns + (x >> 5), index = (y & 31) * 32 + (x & 31);
            const tile = tiles[key] || (tiles[key] = new Float32Array(32 * 32).fill(NaN));
            return Number.isNaN(tile[index]) ? (tile[index] = substrate(x, y)) : tile[index];
        }
        let water;
        function lakeMask() {
            if (water)
                return water;
            let source = base.lakes || nativeLakeMasks.get(base.full);
            if (!source) {
                source = G.TerrainImport.inlandLakes(base.full, FW, FH);
                nativeLakeMasks.set(base.full, source);
            }
            const fine = doc.fineOutline, precise = doc.preciseOutline;
            const coarseFlip = formed.some((v, i) => (v > 0) !== (base.T[i] > 0));
            const fineEdit = fine?.some((v, i) => v !== (base.fineOutline?.[i] || 0)) || precise?.some((v, i) => v !== (base.preciseOutline?.[i] || 0));
            if (!coarseFlip && !fineEdit)
                return water = source;
            // A locked stroke changes displacement, never the substrate used to
            // classify the water. Reuse that classification between brush strokes.
            const prev = sculptLakeMasks.get(doc);
            const same = (a, b) => a?.length === b?.length && (!a || a.every((v, i) => v === b[i]));
            if (prev && prev.base === base.full && same(formed, prev.formed) && same(strength, prev.strength) &&
                prev.seed === doc.seed && same(doc.coastStrength, prev.coast) && same(fine, prev.fine) && same(precise, prev.precise) &&
                same(doc.preciseOrigin, prev.origin) && same(doc.preciseHeight, prev.height))
                return water = prev.mask;
            const native = base.full.slice(), influence = opts.mask || C.flipMask(bed, base.T);
            for (let y = 0; y < FH; y++)
                for (let x = 0; x < FW; x++) {
                    const j = y * FW + x, i = (y >> 1) * doc.W + (x >> 1);
                    const nx = ((x >> 1) + (x % 2 ? 1 : -1) + doc.W) % doc.W, ny = clamp((y >> 1) + (y % 2 ? 1 : -1), 0, doc.H - 1);
                    if (influence?.[i] || delta[i] || delta[(y >> 1) * doc.W + nx] || delta[ny * doc.W + (x >> 1)] || delta[ny * doc.W + nx] ||
                        precise?.[i] || base.preciseOutline?.[i] || fine?.[j] || base.fineOutline?.[j])
                        native[j] = substrate(x, y);
                }
            water = G.TerrainImport.editedLakes(native, FW, FH, base.full, source);
            for (let i = 0; i < water.length; i++)
                if (source[i] && base.full[i] > 0 && native[i] === base.full[i])
                    water[i] = 1;
            sculptLakeMasks.set(doc, { base: base.full, formed, strength, seed: doc.seed, coast: doc.coastStrength?.slice(), fine: fine?.slice(), precise: precise?.slice(),
                origin: doc.preciseOrigin?.slice(), height: doc.preciseHeight?.slice(), mask: water });
            return water;
        }
        function isLake(i, z) {
            if (z > 0)
                return G.TerrainImport.retainsLake(base.full[i], z, base.lakes?.[i], base.display?.[i] ?? base.full[i]);
            const known = prepared.stroke?.knownLakes;
            return known === undefined ? !!lakeMask()[i] : !!known?.[i];
        }
        function crossing(i, j, a, b) {
            if ((a > 0) === (b > 0) || isLake(a <= 0 ? i : j, Math.min(a, b)))
                return NaN;
            return a / (a - b);
        }
        // Distance is measured to the zero crossing between native height samples.
        // Compute only tiles touched by relief, including crossings in neighbouring
        // tiles. This field is independent of the strength and direction of a stroke.
        const reach = 7;
        function shoreDistance(x, y) {
            const ox = x & ~31, oy = y & ~31, key = (y >> 5) * tileColumns + (x >> 5);
            let tile = shoreTiles[key];
            if (!tile) {
                tile = shoreTiles[key] = new Float32Array(32 * 32).fill(reach * reach);
                const right = Math.min(ox + 31, FW - 1), bottom = Math.min(oy + 31, FH - 1);
                const mark = (px, py) => {
                    const x0 = Math.max(ox, Math.ceil(px - reach)), x1 = Math.min(right, Math.floor(px + reach));
                    for (let yy = Math.max(oy, Math.ceil(py - reach)); yy <= Math.min(bottom, Math.floor(py + reach)); yy++) {
                        const dy = yy - py, row = (yy - oy) * 32;
                        for (let xx = x0; xx <= x1; xx++) {
                            const dx = xx - px, d2 = dx * dx + dy * dy, i = row + xx - ox;
                            if (d2 < tile[i])
                                tile[i] = d2;
                        }
                    }
                };
                for (let yy = Math.max(0, oy - reach); yy <= Math.min(FH - 1, bottom + reach); yy++) {
                    for (let xx = ox - reach; xx <= right + reach; xx++) {
                        const gx = ((xx % FW) + FW) % FW, east = (gx + 1) % FW, i = yy * FW + gx, v = ground(gx, yy);
                        const horizontal = crossing(i, yy * FW + east, v, ground(east, yy));
                        if (!Number.isNaN(horizontal))
                            mark(xx + horizontal, yy);
                        if (yy + 1 < FH) {
                            const vertical = crossing(i, i + FW, v, ground(gx, yy + 1));
                            if (!Number.isNaN(vertical))
                                mark(xx, yy + vertical);
                        }
                    }
                }
            }
            return Math.sqrt(tile[(y - oy) * 32 + x - ox]);
        }
        return { raw: substrate, ground, shoreDistance, isLake };
    }
    C.compositeSampler = (doc, base, prepared = {}) => {
        const origins = doc.sculptOrigin;
        if (!origins)
            return substrateSampler(doc, base, prepared);
        base = C.generatedBase(doc) || base;
        if (!prepared.delta && doc.currentElevation && base.T.every((z, i) => z === doc.terrain[i])) {
            return substrateSampler(doc, base, { delta: [], any: false });
        }
        const { W, H, terrain } = doc, FW = base.fullW, FH = base.fullH;
        // A locked drag only changes displacement. Reuse its immutable initial
        // surface and native samples as new pointer events extend the footprint.
        const stroke = prepared.stroke;
        let bed = stroke?.physicalBed;
        if (!bed || bed.mask !== prepared.mask) {
            bed = sculptSubstrate(doc, base, prepared);
            bed.mask = prepared.mask;
            if (stroke)
                stroke.physicalBed = bed;
        }
        const { raw: substrate, ground, shoreDistance, isLake } = bed;
        // The natural shore can place dry physical samples beyond the wet side of
        // the sculpt grid (and conversely). Continue the displacement of the same
        // material to those grid nodes before interpolating on the physical grid.
        // Only mismatched nodes need a neighbourhood lookup. A single foreign
        // node always requests the opposite of its own sign, so one cache suffices.
        const continued = new Map();
        const positive = i => (origins[i] || terrain[i]) > 0;
        function contribution(i, h) {
            const origin = origins[i];
            if (!origin)
                return 0;
            const delta = terrain[i] - origin;
            return delta * origin < 0 ? delta / origin * h : delta;
        }
        function displacement(i, land, h) {
            if (positive(i) === land)
                return contribution(i, h);
            if (!continued.has(i)) {
                const x = i % W, y = Math.floor(i / W);
                let fixed = 0, relative = 0, sum = 0;
                for (let r = 1; r <= C.coastReach && !sum; r++) {
                    for (let oy = -r; oy <= r; oy++) {
                        const yy = y + oy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let ox = -r; ox <= r; ox++) {
                            if (Math.abs(ox) !== r && Math.abs(oy) !== r)
                                continue;
                            const j = yy * W + (x + ox + W) % W;
                            if (positive(j) !== land)
                                continue;
                            const w = 1 / (ox * ox + oy * oy), origin = origins[j];
                            sum += w;
                            if (!origin)
                                continue;
                            const delta = terrain[j] - origin;
                            if (delta * origin < 0)
                                relative += w * delta / origin;
                            else
                                fixed += w * delta;
                        }
                    }
                }
                continued.set(i, (fixed || relative) ? [fixed / sum, relative / sum] : null);
            }
            const pair = continued.get(i);
            return pair ? pair[0] + pair[1] * h : 0;
        }
        return (x, y) => {
            const sx = (x + 0.5) * W / FW - 0.5, sy = clamp((y + 0.5) * H / FH - 0.5, 0, H - 1);
            const ix = Math.floor(sx), iy = Math.floor(sy), x0 = (ix + W) % W, x1 = (x0 + 1) % W, y1 = Math.min(iy + 1, H - 1);
            const i00 = iy * W + x0, i01 = iy * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, tx = sx - ix, ty = sy - iy;
            const local = origins[i00] || origins[i01] || origins[i10] || origins[i11];
            const h = local ? ground(x, y) : substrate(x, y);
            if ((local || base.lakes?.[y * FW + x]) && isLake(y * FW + x, h))
                return h;
            // When a brush lowers material almost to sea level, its own physical
            // subpixel relief must be able to approach sea level as well.
            const land = h > 0;
            if (!local && positive(i00) === land && positive(i01) === land && positive(i10) === land && positive(i11) === land)
                return h;
            const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            let dl = displacement(i00, land, h) * w00 + displacement(i01, land, h) * w01 +
                displacement(i10, land, h) * w10 + displacement(i11, land, h) * w11;
            if (!dl)
                return h;
            const distance = shoreDistance(x, y);
            // Preserve both samples bracketing zero so the interpolated coast stays
            // exactly in place. Grade growing ridges into that line. Lowering needs
            // only a short foot so an earlier high ridge can still be removed.
            if (distance <= 1)
                return h;
            const width = dl * h > 0 ? clamp(.09 * Math.sqrt(Math.abs(dl)), 2, 6) : 1;
            if (distance < 1 + width)
                dl *= smooth((distance - 1) / width);
            const z = land ? Math.max(0.01, h + dl) : Math.min(-0.01, h + dl);
            const weight = C.weightAt(doc.reliefStrength, i00, i01, i10, i11, (1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty);
            return Math.fround(clamp(z + weight * (C.landTexture(z, dl, x, y, FW, doc.seed | 0) - z), -11000, 9500));
        };
    };
    // 整图写盘与编辑器的局部预览共用物理格采样。
    C.composite = (doc, base) => {
        const W = base.fullW, H = base.fullH, elev = new Float32Array(W * H);
        const sample = C.compositeSampler(doc, base);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                elev[y * W + x] = sample(x, y);
        return { elev, W, H };
    };
    // A generated mountain lake is an absolute bed plus a water footprint. The
    // sign of an elevation only distinguishes the ocean when no footprint exists.
    C.outlineLakes = (doc, elev, base) => {
        const source = C.generatedBase(doc) || base, W = doc.W * 2, H = doc.H * 2;
        if (!source?.lakes)
            return G.TerrainImport.inlandLakes(elev, W, H);
        const lakes = G.TerrainImport.editedLakes(elev, W, H, source.full, source.lakes);
        for (let i = 0; i < lakes.length; i++)
            if (source.lakes[i] && source.full[i] > 0 && elev[i] > 0) {
                const cell = ((i / W | 0) >> 1) * doc.W + ((i % W) >> 1);
                if (doc.preciseOutline?.[cell] === 1 && source.preciseOutline?.[cell] !== 1 ||
                    doc.fineOutline?.[i] > 0 && doc.fineOutline[i] !== source.fineOutline?.[i])
                    continue;
                if (G.TerrainImport.retainsLake(source.full[i], elev[i], true, source.display?.[i] ?? source.full[i]))
                    lakes[i] = 1;
            }
        return lakes;
    };
    C.heightmap = (doc, base, withLakes = !!(doc.generatedLakes || base?.explicitLakeOutline), beforeMagic = false) => {
        if (base && (base.fullW !== doc.W * 2 || base.fullH !== doc.H * 2 || base.T?.length !== doc.terrain.length || base.full?.length !== base.fullW * base.fullH))
            throw new Error('地图原始高程与编辑网格不一致');
        const f = base ? C.composite(doc, base) : C.fullRaster(doc), e = f.elev;
        const original=beforeMagic && base?.magicBase;
        let outlineLakes;
        if(original) {
            // 用户手绘过的高程优先，未改动处还原到塑形前。
            for(let i=0;i<e.length;i++)
                if(e[i]===base.full[i]) e[i]=original.elev[i];
            if(original.lakes) {
                outlineLakes=G.TerrainImport.editedLakes(e,f.W,f.H,original.elev,original.lakes);
                for(let i=0;i<e.length;i++) if(original.lakes[i] && e[i]===original.elev[i]) outlineLakes[i]=1;
            }
        } else if(withLakes) outlineLakes=C.outlineLakes(doc,e,base);
        return C.rasterHeightmap(f, outlineLakes);
    };
    C.rasterHeightmap = (f, outlineLakes) => {
        const e = f.elev;
        let mn = -1, mx = 1;
        for (const v of e) {
            if (v < mn)
                mn = v;
            if (v > mx)
                mx = v;
        }
        mn = Math.min(-10, Math.floor(mn));
        mx = Math.max(10, Math.ceil(mx));
        const MAX = 65535, sea = clamp(Math.round(MAX * (-mn) / (mx - mn)), 1, MAX - 1), gray = new Uint16Array(e.length);
        for (let i = 0; i < e.length; i++) {
            const v = e[i];
            gray[i] = v > 0 ? clamp(sea + Math.max(1, Math.round((MAX - sea) * v / mx)), sea + 1, MAX) : clamp(Math.round(sea * (1 - v / mn)), 0, sea - 1);
        }
        return { width: f.W, height: f.H, elev: e, outlineLakes, gray, seaGray: sea, minElevation: mn, maxElevation: mx };
    };
    C.heightmapManifest = (hm, asset) => ({ version: 1, kind: 'heightmap-png', bitDepth: 16, asset, width: hm.width, height: hm.height, projection: 'equirectangular', seaGray: hm.seaGray, minElevation: hm.minElevation, maxElevation: hm.maxElevation, invert: false, intervention: 0, protectCoast: true, protectIslands: true, protectLakes: true, regions: [] });
    // ---------- 城市 ----------
    C.CITY_POPULATION = { metropolis: 160000, city: 36000, town: 7000 };
    C.cellOf = (doc, x, y) => clamp(Math.floor(y), 0, doc.H - 1) * doc.W + (((Math.floor(x) % doc.W) + doc.W) % doc.W);
    // 原城市的历史归属可能与其落点所在格不一致。保存当前世界的精细归属基准，
    // 仅在城市和对应边界都未变时沿用；此引用属于当前编辑会话，不写入存档。
    C.matchWorldEntries = (entries, published) => {
        const byCreation = new Map(), byIndex = new Map();
        for (const entry of entries) {
            byCreation.set(entry.sourceCreation ?? entry.id, entry);
            if (Number.isInteger(entry.sourceIndex))
                byIndex.set(entry.sourceIndex, byIndex.has(entry.sourceIndex) ? null : entry);
        }
        // A historical rerun may reorder every table. Only original, untagged
        // entities use their source index. Published edits carry a stable ID.
        return published.map(e => e.creation != null ? byCreation.get(e.creation) : byIndex.get(e.sourceIndex));
    };
    C.bindCityAffiliations = (doc, world) => {
        const layer = world?.human?.layers?.country, wh = world?.human;
        if (!layer || wh.W !== doc.W * 2 || wh.H !== doc.H * 2) {
            delete doc._cityAffiliations;
            return;
        }
        const countries = C.matchWorldEntries(doc.countries, world.countries || []).map(e => e?.id ?? -1);
        const provinces = C.matchWorldEntries(doc.provinces, world.provinces || []).map(e => e?.id ?? -1);
        const cities = world.cities || [], matched = C.matchWorldEntries(doc.cities, cities), origins = new Map();
        for (let i = 0; i < cities.length; i++) {
            const c = cities[i], entry = matched[i];
            if (entry && Number.isFinite(c.x) && Number.isFinite(c.y))
                origins.set(entry.id, {
                    x: c.x, y: c.y, pop: c.pop, type: c.type, country: countries[c.country] ?? -1,
                    province: Number.isInteger(c.province) ? (provinces[c.province] ?? -1) : null,
                    historicalLand: c.historicalLand
                });
        }
        doc._cityAffiliations = { country: layer, province: wh.layers.province, countries, provinces, origins };
    };
    C.cityAffiliation = (doc, c) => {
        const h = C.humanView(doc), cell = C.cellOf(h, c.x * 2, c.y * 2);
        const at = i => ({ country: h.land[i] ? h.layers.country[i] : -1, province: h.land[i] ? h.layers.province[i] : -1 });
        const ref = doc._cityAffiliations, origin = ref?.origins.get(c.id);
        if (!origin)
            return at(cell);
        const dx = Math.abs(c.x - origin.x) % doc.W;
        if (Math.min(dx, doc.W - dx) >= 0.0055 || Math.abs(c.y - origin.y) >= 0.0055)
            return at(cell);
        let f = cell;
        if (!h.land[f]) {
            f = -1;
            if (!origin.historicalLand) {
                const fx = cell % h.W, fy = Math.floor(cell / h.W);
                let bestD = Infinity, preferred = false;
                for (let dy = -4; dy <= 4; dy++)
                    for (let dx = -4; dx <= 4; dx++) {
                        const y = fy + dy;
                        if (y < 0 || y >= h.H)
                            continue;
                        const x = ((fx + dx) % h.W + h.W) % h.W, j = y * h.W + x, dist = dx * dx + dy * dy;
                        if (!h.land[j] || dist > bestD)
                            continue;
                        const sameCountry = (ref.countries[ref.country[j]] ?? -1) === origin.country;
                        if (dist < bestD || sameCountry && !preferred) {
                            f = j;
                            bestD = dist;
                            preferred = sameCountry;
                        }
                    }
            }
        }
        if (f < 0)
            return { country: origin.country, province: origin.province ?? -1 };
        const current = at(f);
        const country = current.country === (ref.countries[ref.country[f]] ?? -1) ? origin.country : current.country;
        let province = current.province;
        if (origin.province != null && province === (ref.provinces[ref.province[f]] ?? -1))
            province = origin.province;
        if (country !== origin.country && province >= 0 && C.entity(doc, 'province', province)?.country !== country)
            province = C.entity(doc, 'province', current.province)?.country === country ? current.province : -1;
        return { country, province };
    };
    C.cityInfo = (doc, c) => {
        const i = C.cellOf(doc, c.x, c.y), h = C.humanView(doc), hi = C.cellOf(h, c.x * 2, c.y * 2), get = k => { const v = h.layers[k][hi]; return h.land[hi] && v >= 0 ? C.entity(doc, k, v) : null; };
        const a = C.cityAffiliation(doc, c), origin = doc._cityAffiliations?.origins.get(c.id);
        return { cell: i, land: !!h.land[hi], country: C.entity(doc, 'country', a.country), province: C.entity(doc, 'province', a.province), culture: get('culture'), religion: get('religion'), language: get('language'), pop: c.pop ?? origin?.pop, type: c.type ?? origin?.type };
    };
    C.isCoastal = (doc, i, A) => { for (let k = 0; k < 8; k++) {
        const j = nbr(doc.W, doc.H, i, k);
        if (j >= 0 && doc.terrain[j] <= 0 && (!A || !A.lake[j]))
            return true;
    } return false; };
    // Resolve only provinces touched by this edit. Use the fine political grid even
    // for an island smaller than one settlement-simulation cell.
    C.ensureProvinceSeats = (doc, ids, scores = doc._seatScores, beforeChange) => {
        const wanted = new Set(ids), pending = new Map(), h = C.humanView(doc);
        for (const p of doc.provinces)
            if (wanted.has(p.id))
                pending.set(p.id, { p, bestCity: null, rank: -Infinity, cell: -1, score: -Infinity });
        if (!pending.size)
            return false;
        const scoreAt = (x, y) => scores[C.cellOf(doc, x, y)];
        for (const c of doc.cities) {
            const a = C.cityAffiliation(doc, c), entry = pending.get(a.province);
            const pixel = C.cellOf(h, c.x * 2, c.y * 2);
            if (!entry || a.country !== entry.p.country || !h.land[pixel] || h.layers.province[pixel] !== a.province || h.layers.country[pixel] !== a.country)
                continue;
            if ((entry.p.seat ?? entry.p.autoSeat) === c.id) {
                pending.delete(a.province);
                continue;
            }
            // Existing cities are reused before founding a new settlement.
            const rank = scoreAt(c.x, c.y);
            if (rank > entry.rank || rank === entry.rank && (c.pop || 0) > (entry.bestCity?.pop || 0)) {
                entry.bestCity = c;
                entry.rank = rank;
            }
        }
        if (!pending.size)
            return false;
        const L = h.layers.province, countries = h.layers.country;
        const needsSite = [...pending.values()].some(entry => !entry.bestCity);
        for (let i = 0; needsSite && i < L.length; i++) {
            const entry = pending.get(L[i]);
            if (!entry || entry.bestCity || !h.land[i] || countries[i] !== entry.p.country)
                continue;
            const x = i % h.W, y = Math.floor(i / h.W), score = scores[(y >> 1) * doc.W + (x >> 1)];
            // On equal scores favour a pixel surrounded by its own province.
            if (score < entry.score)
                continue;
            const near = [y > 0 ? i - h.W : -1, i + h.W, i - x + (x + h.W - 1) % h.W, i - x + (x + 1) % h.W];
            const interior = near.reduce((n, j) => n + (L[j] === entry.p.id ? 1 : 0), 0);
            if (score > entry.score || interior > entry.interior) {
                entry.cell = i;
                entry.score = score;
                entry.interior = interior;
            }
        }
        let changed = false, added = false, lostManualSeat = false, name;
        const recordChange = () => { if (!changed)
            beforeChange?.(); changed = true; };
        for (const entry of pending.values()) {
            const p = entry.p;
            let c = entry.bestCity;
            if (!c && entry.cell >= 0) {
                recordChange();
                const x = (entry.cell % h.W + 0.5) / 2, y = (Math.floor(entry.cell / h.W) + 0.5) / 2;
                name ||= C.placeNamer(doc);
                const coastal = C.isCoastal(doc, C.cellOf(doc, x, y)), id = C.nextId(doc);
                c = { id, name: name(coastal ? 'port' : 'city', x, y), x, y, size: 'town', pop: C.CITY_POPULATION.town,
                    type: coastal ? 'port' : 'market', capital: false, src: p.src === 'auto' ? 'auto' : 'manual' };
                doc.cities.push(c);
                added = true;
            }
            if (p.seat != null || (p.autoSeat ?? null) !== (c?.id ?? null)) {
                recordChange();
                if (p.seat != null)
                    lostManualSeat = true;
                p.seat = null;
                p.autoSeat = c?.id ?? null;
            }
        }
        if (added) {
            C.assignCapitals(doc, scores);
            if (doc.cities.every(c => c.src === 'auto'))
                doc.modes.cities = 'auto';
            else
                C.touch(doc, 'cities');
        }
        if (lostManualSeat)
            C.touch(doc, 'province');
        return changed;
    };
    // Merge settlement sites returned by Society.run into the editing draft.
    // The simulation chooses locations; this step only preserves editor identities and references.
    C.mergeGeneratedCities = (doc, generated, mode = 'fill', target = Infinity) => {
        if (!Array.isArray(generated))
            throw Error('人文推演没有返回城市结果');
        const old = doc.cities, keep = mode === 'all' ? old.filter(c => c.src !== 'auto') : old.slice();
        const oldAuto = mode === 'all' ? old.filter(c => c.src === 'auto') : [];
        // cfg.towns is the same settlement target used by Society.run; retained cities count toward it.
        const available = Math.max(0, target - keep.length);
        const retainedCapitals = new Set(keep.filter(c => c.capital).map(c => C.cityInfo(doc, c).country?.id ?? -1));
        const cell = c => C.cellOf(doc, c.x, c.y), occupied = new Set(keep.map(cell));
        const reusable = new Map();
        for (const c of oldAuto) {
            const i = cell(c);
            if (!reusable.has(i))
                reusable.set(i, c);
        }
        const added = [];
        let validSites = 0;
        for (const candidate of generated) {
            if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.y) || candidate.y < 0 || candidate.y >= doc.H)
                continue;
            const h = C.humanView(doc), hi = C.cellOf(h, candidate.x * 2, candidate.y * 2), i = cell(candidate);
            if (!h.land[hi])
                continue;
            validSites++;
            if (occupied.has(i) || added.length >= available)
                continue;
            occupied.add(i);
            const prior = reusable.get(i);
            const sameSite = prior && prior.x === candidate.x && prior.y === candidate.y;
            const c = { ...(sameSite ? prior : { id: C.nextId(doc) }), name: candidate.name, x: candidate.x, y: candidate.y,
                size: candidate.size, pop: candidate.pop, type: candidate.type, capital: !!candidate.capital, src: 'auto',
                generated: { pop: candidate.pop, type: candidate.type, size: candidate.size } };
            keep.push(c);
            added.push(c);
        }
        if (available > 0 && !validSites)
            throw Error('世界生成器没有返回陆地上的城市，原有城市未改变');
        const ids = new Set(keep.map(c => c.id)), removed = new Set(old.filter(c => !ids.has(c.id)).map(c => c.id));
        if (!added.length && !removed.size)
            return { added: 0, removed: 0 };
        if (removed.size) {
            for (const p of doc.provinces) {
                if (removed.has(p.seat))
                    p.seat = null;
                if (removed.has(p.autoSeat))
                    p.autoSeat = null;
            }
            for (const r of doc.roads) {
                let changed = false;
                if (removed.has(r.a)) {
                    r.a = null;
                    changed = true;
                }
                if (removed.has(r.b)) {
                    r.b = null;
                    changed = true;
                }
                if (changed && r.src === 'auto')
                    r.needsRebuild = true;
            }
            C.touch(doc, 'province');
            C.touch(doc, 'roads');
            C.touch(doc, 'waterways');
        }
        for (const c of added)
            if (!old.some(existing => existing.id === c.id) && retainedCapitals.has(C.cityInfo(doc, c).country?.id ?? -1))
                c.capital = false;
        doc.cities = keep;
        C.assignCapitals(doc);
        if (added.length || removed.size) {
            doc.modes.cities = keep.some(c => c.src !== 'auto') ? 'edited' : 'auto';
            doc.updated = Date.now();
        }
        return { added: added.length, removed: removed.size };
    };
    // 每国一座都城：保留玩家指定的；没有的选该国最大、最适宜的城市
    C.assignCapitals = (doc, suit) => {
        let changed = false;
        const byC = new Map();
        for (const c of doc.cities) {
            const info = C.cityInfo(doc, c), k = info.country ? info.country.id : -1;
            if (k < 0) {
                if (c.capital)
                    changed = true;
                c.capital = false;
                continue;
            }
            (byC.get(k) || byC.set(k, []).get(k)).push(c);
        }
        const rank = { metropolis: 3, city: 2, town: 1 };
        for (const [, list] of byC) {
            const caps = list.filter(c => c.capital);
            if (caps.length === 1)
                continue;
            changed = true;
            for (const c of list)
                c.capital = false;
            const pick = (caps.length ? caps : list).slice().sort((a, b) => (rank[b.size] || 0) - (rank[a.size] || 0) || (suit ? suit[C.cellOf(doc, b.x, b.y)] - suit[C.cellOf(doc, a.x, a.y)] : 0))[0];
            pick.capital = true;
            if (pick.size === 'town')
                pick.size = 'city';
        }
        return changed;
    };
    // ---------- 道路与水路 ----------
    const copyRoad = road => ({ ...road, pts: road.pts.slice(), ...(road.knots && { knots: road.knots.slice() }) });
    C.snapshotRoadEdit = (doc, ids, layer) => {
        const roads = [];
        doc.roads.forEach((road, index) => {
            if (ids.has(road.id))
                roads.push({ index, road: copyRoad(road) });
        });
        return { roads, mode: doc.modes[layer] };
    };
    C.roadClass = (A, B) => { const r = { metropolis: 3, city: 2, town: 1 }; const a = (A.capital ? 3 : r[A.size] || 1), b = (B.capital ? 3 : r[B.size] || 1); return Math.min(a, b) >= 3 ? 'trunk' : Math.min(a, b) >= 2 ? 'regional' : 'local'; };
    C.roadKnots = road => road.knots || road.pts;
    // Interpolate through each knot. Chord-length tangents limit overshoot when one
    // span is much shorter than its neighbours. Points always use continuous longitude.
    C.roadCurve = (knots, height, start = 0, end = knots.length / 2 - 1) => {
        if (knots.length <= 4)
            return knots.slice();
        const direction = i => {
            const dx = knots[i + 2] - knots[i], dy = knots[i + 3] - knots[i + 1], length = Math.hypot(dx, dy);
            return { x: length ? dx / length : 0, y: length ? dy / length : 0, length };
        };
        const out = knots.slice(start * 2, start * 2 + 2), maxY = height - 0.001;
        // Error bound in editor cells, independent of zoom and the input device.
        const tolerance = 1 / 64;
        function sample(ax, ay, bx, by, cx, cy, dx, dy, depth) {
            const vx = dx - ax, vy = dy - ay, length = Math.hypot(vx, vy);
            const bDist = Math.abs(vx * (by - ay) - vy * (bx - ax));
            const cDist = Math.abs(vx * (cy - ay) - vy * (cx - ax));
            if (!length || depth === 12 || Math.max(bDist, cDist) <= tolerance * length) {
                out.push(dx, dy);
                return;
            }
            const abx = (ax + bx) / 2, aby = (ay + by) / 2, bcx = (bx + cx) / 2, bcy = (by + cy) / 2;
            const cdx = (cx + dx) / 2, cdy = (cy + dy) / 2;
            const leftX = (abx + bcx) / 2, leftY = (aby + bcy) / 2;
            const rightX = (bcx + cdx) / 2, rightY = (bcy + cdy) / 2;
            const mx = (leftX + rightX) / 2, my = (leftY + rightY) / 2;
            sample(ax, ay, abx, aby, leftX, leftY, mx, my, depth + 1);
            sample(mx, my, rightX, rightY, cdx, cdy, dx, dy, depth + 1);
        }
        let span = direction(start * 2), previous = start ? direction(start * 2 - 2) : span;
        for (let i = start * 2; i < end * 2; i += 2) {
            const next = i + 4 < knots.length ? direction(i + 2) : span;
            const arm = span.length / 6, ax = knots[i], ay = knots[i + 1], dx = knots[i + 2], dy = knots[i + 3];
            sample(ax, ay, ax + (previous.x + span.x) * arm, clamp(ay + (previous.y + span.y) * arm, 0, maxY), dx - (span.x + next.x) * arm, clamp(dy - (span.y + next.y) * arm, 0, maxY), dx, dy, 0);
            previous = span;
            span = next;
        }
        return out;
    };
    const roadEpsilon = 0.0005; // Published points have Float32 precision.
    // Pick handles on the existing trace. Branches and endpoints partition the
    // simplification, so even a straight through-road keeps its junction handles.
    C.roadEditView = (doc, road) => {
        if (road.knots || road.src === 'manual' || road.pts.length < 4)
            return road;
        const crossings = [];
        for (const other of doc.roads) {
            if (other.id === road.id || other.kind !== road.kind)
                continue;
            for (const end of [0, other.pts.length - 2]) {
                const x = other.pts[end], y = other.pts[end + 1];
                const hit = roadProjection(road, x, y, doc.W, roadEpsilon);
                if (hit)
                    crossings.push(hit);
            }
        }
        crossings.sort((a, b) => a.segment - b.segment || a.t - b.t);
        let pts = road.pts;
        const anchors = new Set([0]);
        if (crossings.length) {
            pts = [road.pts[0], road.pts[1]];
            let n = 0;
            for (let i = 2; i < road.pts.length; i += 2) {
                let endIsJunction = false;
                while (n < crossings.length && crossings[n].segment === i) {
                    const hit = crossings[n++], x = hit.x - hit.shift;
                    if (Math.hypot(x - road.pts[i], hit.y - road.pts[i + 1]) <= roadEpsilon)
                        endIsJunction = true;
                    else {
                        if (Math.hypot(x - pts.at(-2), hit.y - pts.at(-1)) > roadEpsilon)
                            pts.push(x, hit.y);
                        anchors.add(pts.length - 2);
                    }
                }
                pts.push(road.pts[i], road.pts[i + 1]);
                if (endIsJunction)
                    anchors.add(pts.length - 2);
            }
        }
        anchors.add(pts.length - 2);
        const required = Array.from(anchors), stack = [];
        for (let i = 1; i < required.length; i++)
            stack.push([required[i - 1], required[i]]);
        const tolerance = Math.max(.75, doc.W / 400);
        while (stack.length) {
            const [a, b] = stack.pop(), dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], norm = dx * dx + dy * dy;
            let split = -1, maxError = tolerance * tolerance;
            for (let i = a + 2; i < b; i += 2) {
                const x = pts[i] - pts[a], y = pts[i + 1] - pts[a + 1];
                const t = norm ? clamp((x * dx + y * dy) / norm, 0, 1) : 0;
                const error = (x - t * dx) ** 2 + (y - t * dy) ** 2;
                if (error > maxError) {
                    split = i;
                    maxError = error;
                }
            }
            if (split >= 0) {
                anchors.add(split);
                stack.push([a, split], [split, b]);
            }
        }
        const knots = [];
        for (const i of Array.from(anchors).sort((a, b) => a - b))
            knots.push(pts[i], pts[i + 1]);
        return { ...road, pts, knots };
    };
    // A sample offset is the x coordinate's index in the flat, continuous polyline.
    // Each control point occurs in order in that polyline, including junctions.
    function roadKnotSamples(road) {
        const { knots, pts } = road;
        if (!knots)
            return Array.from({ length: pts.length / 2 }, (_, i) => 2 * i);
        const offsets = [0];
        const end = knots.length - 2, last = pts.length - 2;
        if (Math.abs(knots[0] - pts[0]) > roadEpsilon || Math.abs(knots[1] - pts[1]) > roadEpsilon ||
            Math.abs(knots[end] - pts[last]) > roadEpsilon || Math.abs(knots[end + 1] - pts[last + 1]) > roadEpsilon) {
            throw Error('道路曲线与起点或终点不一致');
        }
        let sample = 2;
        for (let i = 2; i < knots.length - 2; i += 2) {
            while (sample < pts.length - 2 && (Math.abs(pts[sample] - knots[i]) > roadEpsilon || Math.abs(pts[sample + 1] - knots[i + 1]) > roadEpsilon))
                sample += 2;
            if (sample >= pts.length - 2)
                throw Error('道路曲线缺少对应的节点');
            offsets.push(sample);
            sample += 2;
        }
        offsets.push(pts.length - 2);
        return offsets;
    }
    C.roadMidpoint = road => {
        const { pts } = road, offsets = roadKnotSamples(road);
        const lengthAt = i => Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
        let longest = 0, span = 0;
        for (let k = 1; k < offsets.length; k++) {
            let length = 0;
            for (let i = offsets[k - 1] + 2; i <= offsets[k]; i += 2)
                length += lengthAt(i);
            if (length > longest) {
                longest = length;
                span = k;
            }
        }
        if (!longest)
            return null;
        let remaining = longest / 2;
        for (let i = offsets[span - 1] + 2; i <= offsets[span]; i += 2) {
            const length = lengthAt(i);
            if (length && remaining <= length) {
                const t = remaining / length;
                return { segment: i, x: pts[i - 2] + t * (pts[i] - pts[i - 2]), y: pts[i - 1] + t * (pts[i + 1] - pts[i - 1]), t, shift: 0 };
            }
            remaining -= length;
        }
        return null;
    };
    const sameKnot = (a, i, b, j) => a[i * 2] === b[j * 2] && a[i * 2 + 1] === b[j * 2 + 1];
    // Deform the two adjoining spans of an engine-traced route without replacing
    // the small bends that follow the terrain. The offset tapers to zero with
    // zero slope at the neighbouring handles, leaving all other spans untouched.
    function moveTracedKnot(road, next, node, height, offsets) {
        const { pts, knots } = road, at = offsets[node];
        const from = offsets[Math.max(0, node - 1)], to = offsets[Math.min(offsets.length - 1, node + 1)];
        const dx = next[2 * node] - knots[2 * node], dy = next[2 * node + 1] - knots[2 * node + 1];
        const result = pts.slice(0, from);
        const bend = (a, b, rising) => {
            let length = 0;
            for (let i = a + 2; i <= b; i += 2)
                length += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
            if (!length)
                return;
            const wholeRoad = offsets.length === 2;
            const subdivisions = wholeRoad ? 1 : Math.sqrt(48 * Math.hypot(dx, dy)); // 1/64 cell interpolation error
            let travelled = 0;
            for (let i = a + 2; i <= b; i += 2) {
                const sx = pts[i] - pts[i - 2], sy = pts[i + 1] - pts[i - 1], distance = Math.hypot(sx, sy);
                const count = Math.max(1, Math.ceil(subdivisions * distance / length));
                for (let j = 1; j <= count; j++) {
                    const t = (travelled + distance * j / count) / length, s = wholeRoad ? t : t * t * (3 - 2 * t), weight = rising ? s : 1 - s;
                    if (j === count && i === b)
                        result.push(rising ? next[2 * node] : pts[b], rising ? next[2 * node + 1] : pts[b + 1]);
                    else
                        result.push(pts[i - 2] + sx * j / count + weight * dx, clamp(pts[i - 1] + sy * j / count + weight * dy, 0, height - .001));
                }
                travelled += distance;
            }
        };
        if (from === at)
            result.push(next[2 * node], next[2 * node + 1]);
        else {
            result.push(pts[from], pts[from + 1]);
            bend(from, at, true);
        }
        bend(at, to, false);
        return result.concat(pts.slice(to + 2));
    }
    C.reshapeRoad = (road, next, height) => {
        const prev = C.roadKnots(road), prevN = prev.length / 2, nextN = next.length / 2;
        let prefix = 0, suffix = 0;
        while (prefix < Math.min(prevN, nextN) && sameKnot(prev, prefix, next, prefix))
            prefix++;
        if (prefix === prevN && prefix === nextN)
            return road.pts.slice();
        while (suffix < Math.min(prevN, nextN) - prefix && sameKnot(prev, prevN - 1 - suffix, next, nextN - 1 - suffix))
            suffix++;
        const offsets = road.knots ? roadKnotSamples(road) : null;
        if (offsets && road.src !== 'manual' && road.src != null && prevN === nextN && prefix + suffix === prevN - 1) {
            return moveTracedKnot(road, next, prefix, height, offsets);
        }
        // A knot changes the tangents of its immediate neighbours. Retain all
        // sampled spans beyond those neighbours, including deliberately sharp bends.
        const left = Math.max(0, prefix - 2);
        const prevRight = Math.min(prevN - 1, prevN - suffix + 1), right = Math.min(nextN - 1, nextN - suffix + 1);
        const from = offsets ? offsets[left] : left * 2, to = offsets ? offsets[prevRight] : prevRight * 2;
        return road.pts.slice(0, from).concat(C.roadCurve(next, height, left, right), road.pts.slice(to + 2));
    };
    C.roadKnotInsert = (road, hit) => {
        if (!road.knots)
            return hit.segment / 2;
        return roadKnotSamples(road).findIndex((offset, knot) => knot > 0 && offset >= hit.segment);
    };
    // Inserting a handle, including at a branch junction, splits the existing
    // sampled segment. Dragging a handle is the operation that reshapes the road.
    C.insertRoadNode = (road, hit) => {
        const knots = C.roadKnots(road), index = C.roadKnotInsert(road, hit), at = index * 2;
        const x = hit.x - hit.shift, y = hit.y;
        for (const i of [at - 2, at]) {
            if (Math.abs(knots[i] - x) <= roadEpsilon && Math.abs(knots[i + 1] - y) <= roadEpsilon)
                return -1;
        }
        road.knots = knots.slice();
        road.knots.splice(at, 0, x, y);
        if (hit.t > 1e-9 && hit.t < 1 - 1e-9) {
            road.pts = road.pts.slice();
            road.pts.splice(hit.segment, 0, x, y);
        }
        return index;
    };
    C.roadNodeLocks = (doc, road) => {
        const knots = C.roadKnots(road), last = knots.length / 2 - 1, locked = new Set();
        if (road.a != null)
            locked.add(0);
        if (road.b != null)
            locked.add(last);
        const near = (index, x, y) => {
            if (Math.abs(knots[2 * index + 1] - y) > roadEpsilon)
                return false;
            const dx = knots[2 * index] - x;
            return Math.abs(dx - Math.round(dx / doc.W) * doc.W) <= roadEpsilon;
        };
        const rows = new Map();
        for (let i = 0; i <= last; i++) {
            const row = Math.floor(knots[2 * i + 1] / roadEpsilon);
            if (!rows.has(row))
                rows.set(row, []);
            rows.get(row).push(i);
        }
        for (const other of doc.roads) {
            if (other.id === road.id || other.kind !== road.kind)
                continue;
            const coords = C.roadKnots(other);
            for (const end of [0, coords.length - 2]) {
                const x = coords[end], y = coords[end + 1], row = Math.floor(y / roadEpsilon);
                for (let j = row - 1; j <= row + 1; j++)
                    for (const i of rows.get(j) || []) {
                        if (near(i, x, y))
                            locked.add(i);
                    }
            }
            for (const end of [0, last]) {
                if (!locked.has(end) && roadProjection(other, knots[2 * end], knots[2 * end + 1], doc.W, roadEpsilon))
                    locked.add(end);
            }
        }
        return locked;
    };
    C.roadNodeLocked = (doc, road, index) => C.roadNodeLocks(doc, road).has(index);
    // 投影到线段而不是最近顶点；同时考虑东西相接的地图副本。
    const roadBounds = new WeakMap();
    C.roadIntersects = (road, width, left, right, top, bottom) => {
        const pts = road.pts;
        let box = roadBounds.get(pts);
        if (!box || box.length !== pts.length) {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, maxJump = 0;
            for (let i = 0; i < pts.length; i += 2) {
                const x = pts[i], y = pts[i + 1];
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);
                if (i)
                    maxJump = Math.max(maxJump, Math.abs(x - pts[i - 2]));
            }
            box = { x0, x1, y0, y1, maxJump, length: pts.length };
            roadBounds.set(pts, box);
        }
        if (!box.length || box.y1 < top || box.y0 > bottom)
            return false;
        // 已归一化的跨缝线段可能出现在地图两端，让精确投影或制图路径判断经度。
        if (box.maxJump > width / 2)
            return true;
        const shift = Math.round((left + right - box.x0 - box.x1) / (2 * width)) * width;
        return box.x1 + shift >= left && box.x0 + shift <= right;
    };
    function roadProjection(road, x, y, width, limit) {
        if (!C.roadIntersects(road, width, x - limit, x + limit, y - limit, y + limit))
            return null;
        let best = null, bestD = limit;
        for (let k = 2; k < road.pts.length; k += 2) {
            const ax = road.pts[k - 2], ay = road.pts[k - 1], bx = road.pts[k], by = road.pts[k + 1];
            if (y < Math.min(ay, by) - limit || y > Math.max(ay, by) + limit)
                continue;
            const shift = Math.round((x - (ax + bx) / 2) / width) * width;
            if (x < Math.min(ax, bx) + shift - limit || x > Math.max(ax, bx) + shift + limit)
                continue;
            const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
            const t = len ? clamp(((x - ax - shift) * dx + (y - ay) * dy) / len, 0, 1) : 0;
            const px = ax + shift + dx * t, py = ay + dy * t, distance = Math.hypot(px - x, py - y);
            if (distance <= bestD) {
                bestD = distance;
                best = { roadId: road.id, segment: k, x: px, y: py, distance, t, shift };
            }
        }
        return best;
    }
    C.projectRoad = (doc, road, x, y, tolerance) => roadProjection(road, x, y, doc.W, tolerance);
    C.roadSnap = (doc, x, y, kind, tolerance) => {
        let best = null, limit = tolerance;
        for (const road of doc.roads) {
            if (kind != null && (road.kind !== kind || road.needsRebuild))
                continue;
            const hit = roadProjection(road, x, y, doc.W, limit);
            if (hit) {
                best = hit;
                limit = hit.distance;
            }
        }
        return best;
    };
    C.addRoadJunction = (doc, snap) => {
        if (!snap)
            return false;
        const road = doc.roads.find(r => r.id === snap.roadId);
        if (!road || road.needsRebuild)
            return false;
        // 草稿两端可吸附同一路线；重新定位线段，避免前一次插点使索引失效。
        const hit = roadProjection(road, snap.x, snap.y, doc.W, 1e-7);
        if (!hit)
            return false;
        // 手绘支路依赖此道路；以后重算自动路线时应保留它，包括吸附现有端点的情况。
        if (road.src === 'auto')
            road.src = 'edited';
        if (road.knots)
            return C.insertRoadNode(road, hit) >= 0;
        if (hit.t <= 1e-9 || hit.t >= 1 - 1e-9)
            return false;
        road.pts = road.pts.slice();
        road.pts.splice(hit.segment, 0, snap.x - hit.shift, snap.y);
        return true;
    };
    C.forEachRoadCell = (pts, scale, visit) => {
        for (let i = 2; i < pts.length; i += 2) {
            const ax = pts[i - 2] * scale, ay = pts[i - 1] * scale, bx = pts[i] * scale, by = pts[i + 1] * scale;
            let x = Math.floor(ax), y = Math.floor(ay);
            const endX = Math.floor(bx), endY = Math.floor(by);
            const dx = bx - ax, dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
            // Walk successive grid crossings, including small provinces along long straight spans.
            visit(x, y);
            while (x !== endX || y !== endY) {
                const tx = x === endX ? Infinity : (x + (sx > 0 ? 1 : 0) - ax) / dx;
                const ty = y === endY ? Infinity : (y + (sy > 0 ? 1 : 0) - ay) / dy;
                if (tx <= ty)
                    x += sx;
                if (ty <= tx)
                    y += sy;
                visit(x, y);
            }
        }
    };
    // 一条道路途经的国家与省份（与城市、国家、省份的关联）
    C.roadInfo = (doc, road) => {
        const h = C.humanView(doc), countries = new Set(), provinces = new Set();
        C.forEachRoadCell(road.pts, 2, (x, y) => {
            const cell = C.cellOf(h, x, y);
            if (!h.land[cell])
                return;
            if (h.layers.country[cell] >= 0)
                countries.add(h.layers.country[cell]);
            if (h.layers.province[cell] >= 0)
                provinces.add(h.layers.province[cell]);
        });
        return { countries: [...countries], provinces: [...provinces] };
    };
    // 附属表只需保存对象，国界和省界需要同时保存格网。
    C.entityEditParts = layer => {
        if (layer === 'country')
            return ['country', 'province', 'cities'];
        if (layer === 'province')
            return ['province', 'cities'];
        if (layer === 'religion')
            return ['religion', 'countries'];
        if (layer === 'culture')
            return ['culture', 'languages', 'countries'];
        if (layer === 'language') return ['language', 'countries'];
        return [layer];
    };
    function clearMissingEntityLinks(doc, layer) {
        const ref = C.COUNTRY_LINKS.find(r => r.layer === layer);
        if (ref) {
            const valid = new Set(doc[C.TABLE[layer]].map(e => e.id));
            for (const country of doc.countries) {
                if (country[ref.current] != null && !valid.has(country[ref.current]))
                    country[ref.current] = null;
                if (country[ref.selected] == null || country[ref.selected] === -1 || valid.has(country[ref.selected]))
                    continue;
                delete country[ref.selected];
                if (country.src === 'auto') country.src = 'edited';
                C.touch(doc, 'country');
            }
        }
        if (layer === 'culture') {
            const valid = new Set(doc.cultures.map(e => e.id));
            for (const language of doc.languages) {
                if (language.culture == null || valid.has(language.culture))
                    continue;
                language.culture = null;
                if (language.src === 'auto')
                    language.src = 'edited';
                C.touch(doc, 'language');
            }
        }
    }
    C.removeEntities = (doc, layer, ids) => {
        const h = C.humanView(doc), labels = h.layers[layer];
        for (let i = 0; i < labels.length; i++)
            if (ids.has(labels[i]))
                labels[i] = -1;
        doc[C.TABLE[layer]] = doc[C.TABLE[layer]].filter(e => !ids.has(e.id));
        if (layer === 'country') {
            const removed = new Set(doc.provinces.filter(p => ids.has(p.country)).map(p => p.id));
            if (removed.size) {
                doc.provinces = doc.provinces.filter(p => !removed.has(p.id));
                const provinces = h.layers.province;
                for (let i = 0; i < provinces.length; i++)
                    if (removed.has(provinces[i]))
                        provinces[i] = -1;
                C.touch(doc, 'province');
            }
            for (const city of doc.cities)
                if (city.capital && !C.cityInfo(doc, city).country) {
                    city.capital = false;
                    C.touch(doc, 'cities');
                }
        }
        clearMissingEntityLinks(doc, layer);
        C.syncHumanCoarse(doc, [layer]);
        C.touch(doc, layer);
    };
    // ---------- 检查与补全 ----------
    C.check = doc => {
        const out = [], add = (level, text, fix, fixLabel, fixLayer) => out.push({ level, text, fix, fixLabel, fixLayer });
        const human = C.humanView(doc), fineN = human.land.length;
        let fineLandN = 0;
        for (let i = 0; i < fineN; i++)
            if (human.land[i])
                fineLandN++;
        const authored = doc.buildMode === 'authored';
        if (!authored && (doc.modes.terrain === 'empty' || fineLandN === 0))
            add('error', '还没有陆地：请先绘制或生成世界轮廓。');
        else if (!authored && fineLandN === fineN)
            add('error', '整个世界都是陆地：至少需要一片海洋。');
        else if (!authored && fineLandN / fineN < 0.02)
            add('warn', `陆地只占 ${(fineLandN / fineN * 100).toFixed(1)}%，文明可能很难兴起。`);
        if (fineLandN > 0) {
            const count = k => { const s = new Map(), h = C.humanView(doc), L = h.layers[k]; for (let i = 0; i < L.length; i++)
                if (L[i] >= 0 && h.land[i])
                    s.set(L[i], (s.get(L[i]) || 0) + 1); return s; };
            const distribution = {};
            for (const k of C.LABELS) {
                const tab = doc[C.TABLE[k]], cnt = count(k), lost = tab.filter(e => !cnt.get(e.id));
                distribution[k] = cnt;
                if (k === 'language') {
                    let blank = 0;
                    const regions = new Set();
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.culture[i] >= 0 && human.layers.language[i] === -1) {
                            regions.add(human.layers.culture[i]);
                            blank++;
                        }
                    if (blank)
                        add('info', `${regions.size} 个文明内还有 ${blank} 格陆地没有语言。`, null, '补全语言', k);
                    if (doc.modes[k] === 'empty' && !blank)
                        add('info', '画出文明范围后，可以为各文明生成语言。');
                }
                if (doc.modes[k] === 'empty') {
                    if (!authored && k !== 'language')
                        add('info', `${C.LAYER_NAME[k]}未设置：${k === 'province' ? '有国家时将为每国自动设省' : '历史模拟会按地理自动生成'}。`);
                    continue;
                }
                if (lost.length)
                    add('warn', `${lost.length} 个${C.LAYER_NAME[k]}没有画在地图上：${lost.slice(0, 4).map(e => e.name).join('、')}${lost.length > 4 ? '…' : ''}`, d => {
                        C.removeEntities(d, k, new Set(lost.map(e => e.id)));
                    }, '移除');
                let assigned = 0;
                for (const n of cnt.values())
                    assigned += n;
                let un = fineLandN - assigned;
                if (k === 'province') {
                    un = 0;
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.country[i] >= 0 && human.layers.province[i] < 0)
                            un++;
                    if (un)
                        add('info', `${un} 格国土还没有省份，可一键补全空白。`, null, '补全空白', k);
                }
                else if (k === 'country') {
                    let blank = 0;
                    for (let i = 0; i < fineN; i++)
                        if (human.land[i] && human.layers.country[i] === -1)
                            blank++;
                    if (blank && cnt.size)
                        add('info', `已有 ${cnt.size} 个国家拥有领土。另有 ${blank} 格无主陆地，可保留或划入已有国家。`, null, '划入国家', k);
                    else if (blank)
                        add('info', `地图上尚无已归属的国土。${blank} 格陆地可用于建国。`, null, '生成国家', k);
                }
                else if (k !== 'language' && un > fineLandN * 0.01)
                    add('info', `${(un / fineLandN * 100).toFixed(0)}% 的陆地还没有${C.LAYER_NAME[k]}，可一键补全空白。`, null, '补全空白', k);
            }
            for (const {layer,label,selected} of C.COUNTRY_LINKS) {
                const ids = new Set(doc[C.TABLE[layer]].map(e=>e.id));
                const missing = doc.countries.filter(e=> e[selected] != null && e[selected] !== -1 &&
                    (!ids.has(e[selected]) || !distribution[layer].get(e[selected])));
                if (missing.length)
                    add('error', missing.length+' 个国家指定的'+label+'已不存在或没有分布：'+missing.slice(0,4).map(e=>e.name).join('、')+'。请重新选择或先画出范围。');
            }
            const cycle = C.liegeCycle(doc.countries);
            if (cycle != null)
                add('error','「'+C.entity(doc,'country',cycle).name+'」存在循环宗主关系，请将其中一国改为独立。');
            if (!doc.baseState?.magic?.enabled && doc.countries.some(e=>e.regimeOverride?.startsWith('arcane-')))
                add('error','有国家选用了魔法政体，请从右侧魔法地貌调整设置。');
            // 改过分布或海岸后，原发源地可能已不在所属区域内；避免推演时悄悄改成自动位置。
            for (const k of ['culture', 'language', 'religion']) {
                const invalid = doc[C.TABLE[k]].filter(e => e.origin && (!C.humanView(doc).land[C.cellOf(C.humanView(doc), e.origin[0] * 2, e.origin[1] * 2)] || C.humanAt(doc, k, e.origin[0], e.origin[1]) !== e.id));
                if (invalid.length)
                    add('warn', `${invalid.length} 个${C.LAYER_NAME[k]}的发源地不在其陆地区域内：${invalid.slice(0, 4).map(e => e.name).join('、')}。请重新指定，或改为自动选择。`, d => { const ids = new Set(invalid.map(e => e.id)); for (const e of d[C.TABLE[k]])
                        if (ids.has(e.id))
                            e.origin = null; C.touch(d, k); }, '改为自动');
            }
            // 省份隶属
            let bad = 0;
            const pv = new Map(doc.provinces.map(p => [p.id, p])), hh = C.humanView(doc);
            for (let i = 0; i < hh.land.length; i++) {
                const p = hh.layers.province[i];
                if (hh.land[i] && p >= 0 && (!pv.get(p) || pv.get(p).country !== hh.layers.country[i]))
                    bad++;
            }
            if (bad)
                add('warn', `${bad} 格省份与所属国家不一致。`, d => C.clipProvinces(d), '按国界修正');
            // 手动指定的治所必须仍位于本省；未指定的省份由推演自动安排。
            const invalidSeats = doc.provinces.filter(p => p.seat != null && !doc.cities.some(c => { if (c.id !== p.seat)
                return false; const info = C.cityInfo(doc, c); return info.province && info.province.id === p.id && info.country && info.country.id === p.country; }));
            if (invalidSeats.length)
                add('warn', `${invalidSeats.length} 个省的指定治所已删除或不在省内：${invalidSeats.slice(0, 4).map(p => p.name).join('、')}。请在省份编辑中重新指定省内城市为治所。`);
            // 城市
            const wet = doc.cities.filter(c => !human.land[C.cellOf(human, c.x * 2, c.y * 2)]);
            if (wet.length)
                add('warn', `${wet.length} 座城市在水面上：${wet.slice(0, 3).map(c => c.name).join('、')}`, C.snapCities, '移到最近的陆地');
            if (!authored && doc.modes.cities === 'empty')
                add('info', '城市未设置：历史模拟会按地理自动选址。');
            if (doc.countries.length && doc.modes.cities !== 'empty') {
                const has = new Set(doc.cities.map(c => C.humanAt(doc, 'country', c.x, c.y)));
                const no = doc.countries.filter(k => !has.has(k.id));
                if (no.length)
                    add('warn', `${no.length} 个国家境内没有城市：${no.slice(0, 4).map(k => k.name).join('、')}。可在地图放置城市，或使用城市自动生成。`);
            }
            if (!authored && doc.modes.roads === 'empty')
                add('info', '陆路未设置：历史模拟会按城市与地形自动修路。');
            if (!authored && doc.modes.waterways === 'empty')
                add('info', '水路未设置：历史模拟会自动开辟航线。');
            let junctions = 0, loose = 0;
            for (const road of doc.roads) {
                if (road.a != null && road.b != null) continue;
                // 支路可以接在另一条路的中段，跨经线和坐标精度与画路时一致。
                const meets = i => doc.roads.some(other => other !== road && other.kind === road.kind &&
                    !other.needsRebuild && roadProjection(other, road.pts[i], road.pts[i + 1], doc.W, roadEpsilon));
                if ((road.a != null || meets(0)) && (road.b != null || meets(road.pts.length - 2)))
                    junctions++;
                else
                    loose++;
            }
            if (junctions)
                add('info', `${junctions} 条线路通过路口接入其他线路。`);
            if (loose)
                add('warn', `${loose} 条线路有端点未接入城市或其他线路。可在「道路」中调整端点，也可保留为尽头路。`);
        }
        return out;
    };
    // Nearest eligible cell on a longitude-wrapped raster. In each row only
    // the same longitude or the endpoints of the neighbouring runs can win.
    C.nearestCellFinder = (W, H, land) => {
        const edges = Array.from({ length: H }, () => []);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (land[i] && (x === 0 || x === W - 1 || !land[i - 1] || !land[i + 1]))
                    edges[y].push(x);
            }
        return (x, qy) => {
            const qx = (x % W + W) % W, cx = Math.round(qx) % W;
            let best = -1, distance = Infinity;
            for (let y = 0; y < H; y++) {
                const dy2 = (y - qy) ** 2, row = edges[y];
                if (!row.length || dy2 > distance)
                    continue;
                const consider = x => {
                    const dx = Math.abs(x - qx), d2 = dy2 + Math.min(dx, W - dx) ** 2;
                    if (d2 < distance) {
                        distance = d2;
                        best = y * W + x;
                    }
                };
                if (land[y * W + cx]) {
                    consider(cx);
                    continue;
                }
                let lo = 0, hi = row.length;
                while (lo < hi) {
                    const mid = (lo + hi) >>> 1;
                    if (row[mid] < qx)
                        lo = mid + 1;
                    else
                        hi = mid;
                }
                consider(row[(lo + row.length - 1) % row.length]);
                consider(row[lo % row.length]);
            }
            return best;
        };
    };
    C.snapCities = doc => {
        const h = C.humanView(doc), { W, H, land } = h;
        const wet = doc.cities.filter(c => !land[C.cellOf(h, c.x * 2, c.y * 2)]);
        if (!wet.length || !land.some(Boolean))
            return null;
        const nearest = C.nearestCellFinder(W, H, land), before = C.snapshotCityMoves(doc, wet);
        for (const city of wet) {
            const best = nearest(city.x * 2 - .5, city.y * 2 - .5);
            city.x = (best % W + .5) / 2;
            city.y = (Math.floor(best / W) + .5) / 2;
        }
        C.finishCityMoves(doc, wet);
        return { type: 'cityMove', before, after: C.snapshotCityMoves(doc, wet) };
    };
    // ---------- 存储：底稿 ↔ 二进制包（JSON 头 + 类型化数组） ----------
    C.pack = (doc, currentElevation, currentLakes) => {
        C.brushWeights(doc);
        const arrays = [['terrain', doc.terrain], ['coastStrength', doc.coastStrength], ['reliefStrength', doc.reliefStrength]].concat(C.LABELS.map(k => ['L_' + k, doc.layers[k]]));
        if (currentElevation) {
            arrays.push(['currentElevation', currentElevation]);
            const lakes = currentLakes || (currentElevation === doc.currentElevation && doc.currentLakes) || (doc.generatedLakes && C.outlineLakes(doc, currentElevation));
            if (lakes)
                arrays.push(['currentLakes', lakes]);
        }
        else if (doc.generatedElevation) {
            arrays.push(['generatedElevation', doc.generatedElevation]);
            if (doc.generatedLakes)
                arrays.push(['generatedLakes', doc.generatedLakes]);
        }
        if (doc.sculptOrigin)
            arrays.push(['sculptOrigin', doc.sculptOrigin]);
        if (doc.sculptOrigin && doc.substrateStrength)
            arrays.push(['substrateStrength', doc.substrateStrength]);
        if (doc.preciseOutline)
            arrays.push(['preciseOutline', doc.preciseOutline]);
        if (doc.preciseHeight)
            arrays.push(['preciseHeight', doc.preciseHeight]);
        if (doc.preciseOrigin)
            arrays.push(['preciseOrigin', doc.preciseOrigin]);
        if (doc.fineOutline && doc.fineOutline.some(v => v))
            arrays.push(['fineOutline', doc.fineOutline]);
        if (doc.human) {
            arrays.push(['humanLand', doc.human.land]);
            for (const k of C.LABELS)
                arrays.push(['H_' + k, doc.human.layers[k]]);
        }
        const meta = {};
        for (const k of Object.keys(doc))
            if (k !== 'generatedLakes' && k !== 'currentLakes' && k !== 'generatedElevation' && k !== 'currentElevation' && k !== 'sculptOrigin' && k !== 'substrateStrength' && k !== 'terrain' && k !== 'coastStrength' && k !== 'reliefStrength' && k !== 'preciseOutline' && k !== 'preciseHeight' && k !== 'preciseOrigin' && k !== 'fineOutline' && k !== 'layers' && k !== 'human' && k[0] !== '_')
                meta[k] = doc[k];
        const head = { magic: 'planet-creation', version: C.VERSION, meta, arrays: [] };
        let off = 0;
        for (const [name, a] of arrays) {
            head.arrays.push({ name, type: a.constructor.name, off, len: a.length });
            off += a.byteLength;
            off = (off + 7) & ~7;
        }
        const hj = new TextEncoder().encode(JSON.stringify(head)), hl = (hj.length + 8 + 7) & ~7, buf = new Uint8Array(hl + off), dv = new DataView(buf.buffer);
        dv.setUint32(0, 0x50464331);
        dv.setUint32(4, hj.length);
        buf.set(hj, 8);
        for (const [name, a] of arrays) {
            const e = head.arrays.find(x => x.name === name);
            buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), hl + e.off);
        }
        return buf;
    };
    C.unpack = (bytes) => {
        const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        if (dv.getUint32(0) !== 0x50464331)
            throw new Error('不是世界创作底稿文件');
        const hl0 = dv.getUint32(4), head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + hl0))), hl = (hl0 + 8 + 7) & ~7;
        if (head.magic !== 'planet-creation' || head.version > C.VERSION)
            throw new Error('创作底稿版本无效');
        const doc = Object.assign({}, head.meta, { layers: {} }), T = { Float32Array, Int16Array, Int32Array, Int8Array, Uint8Array, Uint16Array };
        for (const e of head.arrays) {
            const Ty = T[e.type];
            const src = buf.subarray(hl + e.off, hl + e.off + e.len * Ty.BYTES_PER_ELEMENT);
            if (src.byteLength !== e.len * Ty.BYTES_PER_ELEMENT)
                throw new Error('创作底稿数据不完整');
            const a = new Ty(e.len);
            new Uint8Array(a.buffer).set(src);
            if (e.name === 'generatedLakes' || e.name === 'currentLakes' || e.name === 'generatedElevation' || e.name === 'currentElevation' || e.name === 'sculptOrigin' || e.name === 'substrateStrength' || e.name === 'terrain' || e.name === 'coastStrength' || e.name === 'reliefStrength' || e.name === 'preciseOutline' || e.name === 'preciseHeight' || e.name === 'preciseOrigin' || e.name === 'fineOutline')
                doc[e.name] = a;
            else if (e.name === 'humanLand' || e.name.startsWith('H_')) {
                const h = doc.human || (doc.human = { W: doc.W * 2, H: doc.H * 2, layers: {} });
                if (e.name === 'humanLand')
                    h.land = a;
                else
                    h.layers[e.name.slice(2)] = a;
            }
            else
                doc.layers[e.name.slice(2)] = a;
        }
        C.brushWeights(doc);
        for (const k of C.LABELS)
            if (!doc.layers[k])
                doc.layers[k] = new Int16Array(doc.W * doc.H).fill(-1);
        for (const k of ['countries', 'provinces', 'cultures', 'languages', 'religions', 'cities', 'roads', 'rivers'])
            if (!Array.isArray(doc[k]))
                doc[k] = [];
        return doc;
    };
    C.validate = (doc) => {
        if (!doc || !Number.isInteger(doc.W) || !Number.isInteger(doc.H) || doc.W !== doc.H * 2 || doc.W < 64 || doc.W > 2048)
            throw new Error('创作底稿网格无效');
        const N = doc.W * doc.H;
        if (!(doc.terrain instanceof Float32Array) || doc.terrain.length !== N)
            throw new Error('创作底稿地形数据无效');
        for (const [lakes, elev] of [[doc.generatedLakes, doc.generatedElevation], [doc.currentLakes, doc.currentElevation]])
            if (lakes && (!elev || !(lakes instanceof Uint8Array) || lakes.length !== N * 4 || lakes.some(v => v > 1)))
                throw Error('地形与湖泊掩膜不一致');
        if (doc.generatedElevation && (!(doc.generatedElevation instanceof Float32Array) || doc.generatedElevation.length !== N * 4 || doc.generatedElevation.some(v => !Number.isFinite(v))))
            throw Error('自动地形物理高程无效');
        if (doc.substrateStrength && (!(doc.substrateStrength instanceof Uint8Array) || doc.substrateStrength.length !== N))
            throw new Error('地形基底纹理数据无效');
        if (doc.sculptOrigin && (!(doc.sculptOrigin instanceof Float32Array) || doc.sculptOrigin.length !== N || doc.sculptOrigin.some(v => !Number.isFinite(v))))
            throw new Error('新地形的塑形基准数据无效');
        if (doc.currentElevation && (!(doc.currentElevation instanceof Float32Array) || doc.currentElevation.length !== N * 4 || doc.currentElevation.some(v => !Number.isFinite(v))))
            throw new Error('当前世界的完整高程数据无效');
        if (doc.preciseOutline && (!(doc.preciseOutline instanceof Uint8Array) || doc.preciseOutline.length !== N || doc.preciseOutline.some(v => v > 3)))
            throw new Error('精细海陆数据无效');
        if (doc.fineOutline && (!(doc.fineOutline instanceof Int8Array) || doc.fineOutline.length !== N * 4))
            throw new Error('细笔海陆数据无效');
        if (doc.preciseHeight && (!(doc.preciseHeight instanceof Float32Array) || doc.preciseHeight.length !== N))
            throw new Error('精细海陆基准高度无效');
        if (doc.preciseOrigin && (!(doc.preciseOrigin instanceof Float32Array) || doc.preciseOrigin.length !== N))
            throw new Error('精细海陆原始高度无效');
        for (const k of C.LABELS)
            if (!(doc.layers[k] instanceof Int16Array) || doc.layers[k].length !== N)
                throw new Error('创作底稿' + C.LAYER_NAME[k] + '图层无效');
        if (doc.human) {
            const h = doc.human, n = N * 4;
            if (h.W !== doc.W * 2 || h.H !== doc.H * 2 || !(h.land instanceof Uint8Array) || h.land.length !== n)
                throw new Error('人文陆地掩膜无效');
            for (const k of C.LABELS)
                if (!(h.layers[k] instanceof Int16Array) || h.layers[k].length !== n)
                    throw new Error('人文' + C.LAYER_NAME[k] + '图层无效');
        }
        for (const language of doc.languages)
            if (language.culture != null && !C.entity(doc, 'culture', language.culture))
                throw new Error('语言关联的文明不存在');
        if (doc.rivers !== undefined && G.Config?.validateRivers)
            doc.rivers = G.Config.validateRivers(doc.rivers);
        if (doc.rivers && G.Hydro)
            doc.rivers = G.Hydro.uniqueRiverEdits(doc.rivers);
        const validCoords = pts => Array.isArray(pts) && pts.length >= 4 && pts.length % 2 === 0 &&
            pts.every((v, i) => Number.isFinite(v) && (i % 2 ? v >= 0 && v < doc.H : Number.isSafeInteger(Math.floor(v * 2))));
        for (const road of doc.roads) {
            if (!validCoords(road.pts))
                throw new Error('路线坐标无效');
            if (road.knots == null)
                continue;
            if (!validCoords(road.knots))
                throw new Error('路线节点坐标无效');
            roadKnotSamples(road);
        }
        return doc;
    };
    // 交给推演引擎的人文输入：只带“已设置”的图层（未设置的由引擎自动生成）；数据是底稿的副本
    C.retainedLayers = (doc,set) => {
        const keep = new Set(C.LABELS.filter(set));
        if (keep.has('province')) keep.add('country');
        if (keep.has('country'))
            for (const {layer,selected} of C.COUNTRY_LINKS)
                if (doc.countries.some(e=>Number.isInteger(e[selected]) && e[selected]>=0)) keep.add(layer);
        if (keep.has('language') && doc.languages.some(l=>l.culture!=null)) keep.add('culture');
        return keep;
    };
    C.engineInput = (doc, opt = {}) => {
        // 地形发生变化时，旧世界自动导入的人文数据是派生结果，必须重新推演；玩家亲自设置的图层仍作为约束。
        const set = (k) => opt.selected ? opt.selected.has(k) : opt.current || (doc.modes[k] && doc.modes[k] !== 'empty' && !(opt.recomputeAutoHuman && doc.modes[k] === 'auto'));
        const out = { version: C.VERSION, W: doc.W, H: doc.H, seed: doc.seed, modes: Object.assign({}, doc.modes), layers: {} };
        // 手绘河流（全图比例坐标）：随“当前地图”一起交给推演，水系按它重算
        if (opt.current)
            out.riverEdits = JSON.parse(JSON.stringify(doc.rivers || []));
        if (opt.current) {
            if (doc.currentLakes)
                out.outlineLakes = doc.currentLakes;
            else if (doc.generatedLakes)
                out.outlineLakes = C.outlineLakes(doc, C.fullRaster(doc).elev);
        }
        if (doc.buildMode === 'authored') {
            out.buildMode = 'authored';
            out.name = doc.name;
        }
        if (doc.human)
            out.human = { W: doc.human.W, H: doc.human.H, land: Uint8Array.from(doc.human.land), layers: {} };
        for (const k of C.retainedLayers(doc,set)) {
            out.layers[k] = Int16Array.from(doc.layers[k]);
            if (out.human) out.human.layers[k] = Int16Array.from(doc.human.layers[k]);
            out[C.TABLE[k]] = structuredClone(doc[C.TABLE[k]]);
        }
        const land = doc.roads.filter(r => r.kind === 'land'), water = doc.roads.filter(r => r.kind === 'water');
        if (set('cities'))
            out.cities = structuredClone(doc.cities);
        else {
            const ids = new Set();
            if (set('province'))
                for (const p of doc.provinces) {
                    const id = p.seat ?? p.autoSeat;
                    if (id != null)
                        ids.add(id);
                }
            for (const r of doc.roads)
                if (set(r.kind === 'land' ? 'roads' : 'waterways')) {
                    if (r.a != null)
                        ids.add(r.a);
                    if (r.b != null)
                        ids.add(r.b);
                }
            if (ids.size)
                out.cityAnchors = structuredClone(doc.cities.filter(c => ids.has(c.id)));
        }
        if (set('roads'))
            out.roads = JSON.parse(JSON.stringify(land));
        if (set('waterways'))
            out.waterways = JSON.parse(JSON.stringify(water));
        return out;
    };
    C.summary = (doc, analysis) => ({ land: analysis.landFrac, lakes: analysis.lakeN, countries: doc.countries.length, provinces: doc.provinces.length, cultures: doc.cultures.length, languages: doc.languages.length, religions: doc.religions.length, cities: doc.cities.length, roads: doc.roads.filter(r => r.kind === 'land').length, waterways: doc.roads.filter(r => r.kind === 'water').length });
    G.Creation = C;
})(typeof self !== 'undefined' ? self : this);
