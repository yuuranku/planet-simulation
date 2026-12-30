/* 创作底稿 → 推演引擎。只在推演 Worker 内运行，三处接入，不另建模拟：
 *  1. society()   人文推演之后、历史推演之前：玩家确认的国家 / 省份 / 文化 / 语言 / 宗教 / 城市 / 道路与水路
 *                 替换人文推演的同名结果，成为历史推演的初始依据（区块按玩家国界与省界切分，文明与宗教从玩家的发源地点亮，
 *                 城市就是玩家的城市，交通网就是玩家的道路与航线）；
 *  2. reconcile() 历史推演之后、写回现在的地图之前：历史在玩家的地理与人文上自由推演，终局对账到玩家确认的现在——
 *                 每个玩家国家认领推演终局中重叠最多的政权为前身（继承其王朝、君主与编年史），没有前身的在终年立国；
 *                 归属、省份、文化、宗教在终年改写并记入历史日志与编年史，时间线最后一年与现在的地图逐区块一致；
 *  3. afterApply() 写回之后：玩家逐格绘制的文化、宗教分布原样保留（区块只决定历史，不抹平玩家画的细节）。
 * 未设置的图层不受影响，由引擎照常自动生成。 */
(function (G: any) {
    'use strict';
    const D2R = Math.PI / 180;
    function society(world: any, cr: any) {
        const { Cv } = world, h = Cv.hist, W = h.W, H = h.H, N = W * H;
        const report: any = { layers: [], notes: [] };
        if (!cr || !cr.layers)
            return report;
        const same = cr.W === W && cr.H === H;
        const mapI = same ? ((i: any) => i) : ((i: any) => { const y = (i / W) | 0, x = i - y * W; return Math.min(cr.H - 1, Math.floor((y + 0.5) * cr.H / H)) * cr.W + Math.min(cr.W - 1, Math.floor((x + 0.5) * cr.W / W)); });
        const sc = W / cr.W; // 创作坐标 → 人文网格坐标
        const lab = (k: any) => { const L = cr.layers[k]; if (!L)
            return null; const o = new Int32Array(N); for (let i = 0; i < N; i++)
            o[i] = L[mapI(i)]; return o; };
        const cellAt = (x: any, y: any) => Math.min(H - 1, Math.max(0, Math.floor(y * sc))) * W + ((Math.floor(x * sc) % W) + W) % W;
        const gcKm = (a: any, b: any) => { const ya = (a / W) | 0, xa = a - ya * W, yb = (b / W) | 0, xb = b - yb * W, la1 = h.lat[ya] * D2R, la2 = h.lat[yb] * D2R, dl = (xb - xa) / W * 2 * Math.PI, q = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2; return 2 * h.R * Math.asin(Math.min(1, Math.sqrt(q))); };
        const NB = h.NB, dom = h.domain, land = h.land;
        // 只有确有人居住的土地上画了的条目才会生效；全部画在冰盖或无人区的图层，整层由引擎自动生成（并在报告中说明）
        const usable = (L: any, list: any, what: any) => { if (!L)
            return false; const used = new Set(); for (let i = 0; i < N; i++)
            if (dom[i] && L[i] >= 0)
                used.add(L[i]); if (list.some((e: any) => used.has(e.id)))
            return true; report.notes.push(`${what}没有画在有人居住的土地上，已由引擎自动生成`); return false; };
        // 多源扩散补全：未画到的格按就近（陆路优先，可跨海）归入已画的标签
        const complete = (L: any, ok: any) => {
            const q = [];
            for (let i = 0; i < N; i++)
                if (L[i] >= 0 && ok(i))
                    q.push(i);
            let cur = q;
            while (cur.length) {
                const nx = [];
                for (const i of cur)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[i * 8 + d];
                        if (j < 0 || L[j] >= 0)
                            continue;
                        if (ok(j)) {
                            L[j] = L[i];
                            nx.push(j);
                        }
                        else if (!land[j] && !h.ice[j]) {
                            L[j] = L[i];
                            nx.push(j);
                        }
                    }
                cur = nx;
            }
            for (let i = 0; i < N; i++)
                if (!ok(i))
                    L[i] = -1;
        };
        // 到发源地的扩散代价（文明 / 宗教的“影响强度”与点亮先后）
        const costFrom = (L: any, seeds: any) => {
            const c = new Float64Array(N).fill(Infinity), hp = new G.HistoryRegions.Heap(1 << 15);
            seeds.forEach((cell: any, _k: unknown) => { if (cell >= 0) {
                c[cell] = 0;
                hp.push(cell, 0);
            } });
            while (hp.n) {
                const i = hp.pop(), d = hp.top;
                if (d !== c[i])
                    continue;
                for (let k = 0; k < 8; k++) {
                    const j = NB[i * 8 + k];
                    if (j < 0 || L[j] !== L[i])
                        continue;
                    const nd = d + (k === 0 || k === 2 || k === 5 || k === 7 ? 1.414 : 1) * (1 + 3 * h.eN[j] + 12 * h.slopeN[j]);
                    if (nd < c[j]) {
                        c[j] = nd;
                        hp.push(j, nd);
                    }
                }
            }
            return c;
        };
        const influence = (L: any, cost: any) => {
            let mx = 0;
            for (let i = 0; i < N; i++)
                if (L[i] > mx)
                    mx = L[i];
            const q = new Float64Array(mx + 2).fill(1);
            const b: any = Array.from({ length: mx + 2 }, () => []);
            for (let i = 0; i < N; i += 3)
                if (L[i] >= 0 && isFinite(cost[i]))
                    b[L[i]].push(cost[i]);
            b.forEach((a: any, k: any) => { if (a.length) {
                a.sort((x: any, y: any) => x - y);
                q[k] = Math.max(1e-6, a[Math.floor(a.length * 0.9)]);
            } });
            const o = new Uint8Array(N);
            for (let i = 0; i < N; i++)
                if (L[i] >= 0) {
                    const v = isFinite(cost[i]) ? cost[i] / q[L[i]] : 1.2;
                    o[i] = Math.round(255 * Math.max(0.14, Math.min(1, 1.12 - 0.95 * Math.pow(v, 0.85))));
                }
            return o;
        };
        const bestCell = (L: any, k: any, origin: any) => { if (origin && Number.isFinite(origin[0])) {
            const c = cellAt(origin[0], origin[1]);
            if (L[c] === k)
                return c;
        } let b = -1; for (let i = 0; i < N; i++)
            if (L[i] === k && (b < 0 || h.weight[i] > h.weight[b]))
                b = i; return b; };
        const overlapPick = (L: any, k: any, old: any, n: any) => { const cnt = new Float64Array(n + 2); for (let i = 0; i < N; i++)
            if (L[i] === k && old[i] >= 0 && old[i] < n)
                cnt[old[i]] += 1; let b = -1; for (let j = 0; j < n; j++)
            if (cnt[j] > 0 && (b < 0 || cnt[j] > cnt[b]))
                b = j; return b; };
        // ---------- 城市 ----------
        let creationIdx: any = null;
        const authoredCities = cr.cities || cr.cityAnchors;
        if (authoredCities) {
            // Society already routed against these exact city IDs and coordinates.
            // Updating their attributes in place preserves road, port and capital references.
            creationIdx = new Map(Cv.cities.map((city: any, i: any) => [city.creation, i]).filter(([id]: any) => id != null));
            if ((cr.cities && Cv.cities.length !== cr.cities.length) || creationIdx.size !== authoredCities.length)
                throw Error('创作城市与推演城址数量不一致');
            for (const pc of authoredCities) {
                const i = creationIdx.get(pc.id);
                if (i === undefined)
                    throw Error('推演城址缺少城市「' + pc.name + '」');
                const c = Cv.cities[i], s = h.settlements[i];
                const props = { name: pc.name, type: pc.type ?? s.type, pop: pc.pop ?? s.pop };
                Object.assign(c, props);
                Object.assign(s, props);
            }
            report.layers.push('cities');
            report.cities = authoredCities.length;
        }
        // ---------- 国家与省份 ----------
        const Lc = lab('country');
        if (Lc && usable(Lc, cr.countries || [], '国家')) {
            const cnt = new Map();
            for (let i = 0; i < N; i++)
                if (dom[i] && Lc[i] >= 0)
                    cnt.set(Lc[i], (cnt.get(Lc[i]) || 0) + 1);
            const list = (cr.countries || []).filter((e: any) => cnt.get(e.id) > 0), idx: any = new Map(list.map((e: any, k: any) => [e.id, k]));
            const old = Int16Array.from(h.country), state = new Int16Array(N).fill(-1);
            for (let i = 0; i < N; i++) {
                const v = Lc[i];
                if (dom[i] && v >= 0 && idx.has(v))
                    state[i] = idx.get(v);
            }
            // 未设置的省份已由 Society 按当前国界划定。已设置的省份保留玩家留白。
            const Lp = lab('province'), pList = [], pIdx = new Map();
            for (const e of (Lp ? cr.provinces || [] : [])) {
                const k = idx.get(e.country);
                if (k === undefined)
                    continue;
                pIdx.set(e.id, pList.length);
                pList.push({
                    name: e.name, country: k, seat: -1, creation: e.id, color: e.color,
                    ...(e.tierOverride ? { tier: e.tierOverride, manualTier: true } : {}),
                    ...(e.holderOverride ? { holder: e.holderOverride, holderLabel: e.holderOverride } : {}),
                    ...(e.electorOverride ? { elector: true } : {})
                });
            }
            const province = new Int16Array(N).fill(-1);
            if (Lp)
                for (let i = 0; i < N; i++) {
                    const v = Lp[i];
                    if (state[i] >= 0 && v >= 0 && pIdx.has(v) && pList[pIdx.get(v)].country === state[i])
                        province[i] = pIdx.get(v);
                }
            // 国家对象：形制、政体取人文推演里重叠最多的原国家，名称与配色用玩家的
            const C0 = Cv.countries;
            const countries = list.map((e: any, k: any) => {
                const t = overlapPick(state, k, old, C0.length), tpl = t >= 0 ? C0[t] : null;
                const short = e.name.replace(/(王国|帝国|公国|联邦|共和国|汗国|王朝|城邦)$/, '') || e.name;
                const rawInstOvr = e.institutionOverride;
                const magicOn = !!world.cfg?.magic?.enabled;
                const instOvr = !magicOn && ['mage', 'guild', 'arcane', 'relief'].includes(rawInstOvr?.base) ? null : rawInstOvr;
                const effRegimeOvr = !magicOn && e.regimeOverride ? G.AdminSys.plainRegime(e.regimeOverride) : e.regimeOverride;
                const mappedId = G.AdminSys.REGIME_TO_INSTITUTION[effRegimeOvr];
                const finalConst = instOvr ? G.Institutions.buildOverride(instOvr) :
                    mappedId ? G.Institutions.buildOverride({ base: mappedId }) : tpl?.constitution;
                return Object.assign({}, tpl || { form: 'monarchy', formLabel: '王国', strength: 1 }, {
                    name: e.name, short, bare: short, color: e.color, capital: -1, creation: e.id,
                    ...(finalConst ? { constitution: finalConst } : {}),
                    ...(typeof instOvr?.impAuthority === 'number' ? { impAuthority: Math.max(0, Math.min(1, instOvr.impAuthority)) } : {})
                });
            });
            const links = list.map((row: { liegeOverride?: number; currentLiege?: number }) => ({
                row, lord: idx.get(row.liegeOverride ?? row.currentLiege) ?? -1
            }));
            G.CreationCurrent.resolveSubjects(countries, links, Cv.cultures, h.LIBS);
            Cv.countries = countries;
            Cv.provinces = pList;
            h.country = Cv.country = state;
            h.province = Cv.province = province;
            h.claimed = Cv.nominal = Int16Array.from(state);
            report.layers.push('country');
            if (Lp)
                report.layers.push('province');
            report.countries = list.length;
            report.provinces = pList.length;
            report.countryCells = Int16Array.from(state);
            report.provinceCells = Int16Array.from(province);
        }
        // ---------- 文化 ----------
        const Lu = lab('culture');
        if (Lu && usable(Lu, cr.cultures || [], '文化')) {
            const cnt = new Map();
            for (let i = 0; i < N; i++)
                if (dom[i] && Lu[i] >= 0)
                    cnt.set(Lu[i], (cnt.get(Lu[i]) || 0) + 1);
            const list = (cr.cultures || []).filter((e: { id: number }) => cnt.get(e.id) > 0), idx = new Map<number, number>(list.map((e: { id: number }, k: number) => [e.id, k]));
            const L = new Int32Array(N).fill(-1);
            for (let i = 0; i < N; i++)
                if (dom[i] && Lu[i] >= 0 && idx.has(Lu[i]))
                    L[i] = idx.get(Lu[i])!;
            complete(L, (i: number) => !!dom[i]);
            const seeds = list.map((e: { origin?: [number, number] }, k: number) => bestCell(L, k, e.origin));
            const fromSeed = new Map<number | undefined, number>(Cv.cultures.map((row: { creation?: number }, k: number) => [row.creation, k]));
            const canUse = G.HumanRules.cultureAccess(world.cfg);
            const inferSubsistenceAt = (cell: number): OriginCategory => {
                if (!G.HumanAnchors?.evaluateOriginGeography || cell < 0) return 'agrarian';
                const p = (i: number) => (h.grazing ? h.grazing[i] / 255 : 0);
                let pSum = p(cell), pCnt = 1, maxRelief = 0, sCount = 0;
                const cy = Math.floor(cell / h.W), cx = cell - cy * h.W;
                let ringSea = 0, ringTotal = 0;
                for (let dy = -2; dy <= 2; dy++) {
                    const yy = cy + dy;
                    if (yy < 0 || yy >= h.H) continue;
                    for (let dx = -2; dx <= 2; dx++) {
                        const xx = (cx + dx + h.W) % h.W;
                        const j = yy * h.W + xx;
                        if (h.biome && !h.newW?.[j] && (h.biome[j] === 3 || h.biome[j] === 9 || h.kop?.[j] === 5 || h.kop?.[j] === 6 || p(j) >= 0.45) && ![2, 4, 5, 10, 11, 13].includes(h.biome[j]))
                            sCount++;
                        if (Math.abs(dy) <= 1 && Math.abs(dx) <= 1 && j !== cell && h.land?.[j]) {
                            pSum += p(j);
                            pCnt++;
                            if (h.e) {
                                const diff = Math.abs(h.e[j] - h.e[cell]);
                                if (diff > maxRelief) maxRelief = diff;
                            }
                        }
                        if (Math.abs(dy) === 2 || Math.abs(dx) === 2) {
                            ringTotal++;
                            if (!h.land?.[j]) ringSea++;
                        }
                    }
                }
                const coast = Boolean(h.oceanCoast?.[cell]);
                const portScore = h.portScores ? h.portScores[cell] / 255 : coast ? 0.45 : 0;
                const pot = h.pot ? h.pot[cell] : 0.4;
                const pr = h.Pr ? h.Pr[cell] : 600;
                const order = h.order ? h.order[cell] : 0;
                const water = Math.max(Math.min(1, pr / 900), order >= 2 ? 0.6 : order === 1 ? 0.35 : 0);
                return G.HumanAnchors.evaluateOriginGeography({
                    newWorld: Boolean(h.newW?.[cell]),
                    biome: h.biome ? h.biome[cell] : 3,
                    kop: h.kop ? h.kop[cell] : 11,
                    elevM: h.e ? h.e[cell] : 100,
                    eN: h.eN ? h.eN[cell] : 0.02,
                    slopeN: h.slopeN ? h.slopeN[cell] : 0.01,
                    localReliefM: maxRelief,
                    oceanCoast: coast,
                    seaIce: false,
                    portScore,
                    fisheryScore: coast ? 0.45 : 0,
                    coastalExposure: coast ? (ringTotal ? ringSea / ringTotal : 0.3) : 0,
                    pot,
                    soilQuality: Math.max(0.4, pot),
                    waterSupply: water,
                    rainfed: Math.min(1, pr / 900),
                    riverOrder: order,
                    alluvialOrLoess: order >= 2,
                    floodplain: order >= 2,
                    pasture: p(cell),
                    localPasture: pSum / pCnt,
                    steppeNeighbors: sCount,
                    woodland: h.woodland ? h.woodland[cell] / 255 : 0,
                    canopy: 0,
                    mountainRock: false,
                    mineScore: 0
                }).natural;
            };
            const inferred = list.map((e: { id: number; subsistence?: string }, k: number) =>
                e.subsistence || (fromSeed.get(e.id) != null ? h.subsistence[fromSeed.get(e.id)!] : inferSubsistenceAt(seeds[k]))
            );
            const libs = list.map((e: { id: number; species: string; name: string; libraryId?: string; subsistence?: string }, k: number) => {
                const prev = fromSeed.get(e.id);
                if (prev != null) return h.civLib[prev];
                const pool = h.LIBS.filter((l: CultureLibraryInput) => canUse(l.id, e.species));
                if (!pool.length) throw Error('文明「' + e.name + '」缺少可用文化，请启用其他文化或调整专属绑定。');
                return G.NameGen.draftLibrary({ ...e, subsistence: inferred[k] }, pool, h.seed);
            });
            const subs = list.map((e: { id: number; subsistence?: string }, k: number) => e.subsistence || h.subsistence[fromSeed.get(e.id)!] || libs[k].cat || inferred[k]);
            const civ = new h.civ.constructor(N);
            for (let i = 0; i < N; i++)
                civ[i] = L[i] >= 0 ? L[i] + 1 : 0;
            const cul = new Int16Array(N);
            for (let i = 0; i < N; i++)
                cul[i] = L[i];
            h.civ = civ;
            h.culture = Cv.culture = cul;
            report.cultureCells = Int16Array.from(cul); // 写回现在的地图会就地改写这张图，玩家原样另存一份
            h.civLib = libs;
            h.subsistence = subs;
            h.civSeeds = seeds.map((cell: any) => ({ cell, primary: true }));
            h.civCost = costFrom(L, seeds);
            Cv.civInf = influence(L, h.civCost);
            Cv.civ = civ;
            const previousCultures = Cv.cultures;
            Cv.cultures = list.map((e: any, k: any) => ({ name: e.name, species: e.species, libraryId: libs[k].id, style: libs[k].label, subsistence: subs[k], primary: true, library: libs[k].label, creation: e.id, color: e.color }));
            const nextCulture = new Map(Cv.cultures.map((c: any, i: any) => [c.creation, i]));
            Cv.languages = Cv.languages.map((l: any) => { const old = previousCultures[l.culture]; return Object.assign({}, l, { culture: old && old.creation != null ? (nextCulture.get(old.creation) ?? null) : null }); });
            report.layers.push('culture');
            report.cultures = list.length;
        }
        // ---------- 语言 ----------
        const Lg = lab('language');
        if (Lg && usable(Lg, cr.languages || [], '语言')) {
            const cnt = new Map();
            for (let i = 0; i < N; i++)
                if (dom[i] && Lg[i] >= 0)
                    cnt.set(Lg[i], (cnt.get(Lg[i]) || 0) + 1);
            const list = (cr.languages || []).filter((e: any) => cnt.get(e.id) > 0), idx: any = new Map(list.map((e: any, k: any) => [e.id, k]));
            const L = new Int16Array(N).fill(-1);
            for (let i = 0; i < N; i++)
                if (dom[i] && Lg[i] >= 0 && idx.has(Lg[i]))
                    L[i] = idx.get(Lg[i]);
            complete(L, (i: any) => !!dom[i]);
            const cultureIndex = new Map(Cv.cultures.map((c: any, i: any) => [c.creation, i]).filter(([id]: any) => id != null));
            Cv.language = L;
            Cv.languages = list.map((e: any, k: any) => {
                let culture = e.culture == null ? null : cultureIndex.get(e.culture);
                if (culture === undefined) {
                    report.notes.push('语言「' + e.name + '」原所属文明未落入宜居推演区，已转为独立语言');
                    culture = null;
                }
                return { name: e.name, family: e.family != null ? e.family : k, culture, creation: e.id, color: e.color };
            });
            const seeds = list.map((e: any, k: any) => bestCell(L, k, e.origin));
            Cv.langInf = influence(L, costFrom(L, seeds));
            report.layers.push('language');
            report.languages = list.length;
        }
        // ---------- 宗教 ----------
        const Lr = lab('religion');
        if (Lr && usable(Lr, cr.religions || [], '宗教')) {
            const cnt = new Map();
            for (let i = 0; i < N; i++)
                if (dom[i] && Lr[i] >= 0)
                    cnt.set(Lr[i], (cnt.get(Lr[i]) || 0) + 1);
            const list = (cr.religions || []).filter((e: any) => cnt.get(e.id) > 0), idx: any = new Map(list.map((e: any, k: any) => [e.id, k]));
            const L = new Int16Array(N).fill(-1);
            for (let i = 0; i < N; i++)
                if (dom[i] && Lr[i] >= 0 && idx.has(Lr[i]))
                    L[i] = idx.get(Lr[i]);
            complete(L, (i: any) => !!dom[i]);
            const libraries = G.ReligionLibrary.selected(world.cfg);
            Cv.religions = list.map((e: any, k: any) => {
                const lib = G.ReligionLibrary.resolve(libraries, e);
                return { ...G.ReligionLibrary.attributes(lib, e.type, k), name: e.name, color: e.color || lib.color, kind: 'root', root: k, parent: -1, creation: e.id };
            });
            const seeds = list.map((e: any, k: any) => bestCell(L, k, e.origin));
            h.religion = Cv.religion = L;
            report.religionCells = Int16Array.from(L);
            h.relRaw = Int32Array.from(L, (v: any) => v + 1);
            h.relSeeds = seeds;
            h.relCost = costFrom(L, seeds);
            report.layers.push('religion');
            report.religions = list.length;
        }
        // ---------- 道路与水路 ----------
        if (cr.roads || cr.waterways) {
            const S = h.settlements, sByCreation = creationIdx || new Map(), near = (x: any, y: any) => { const c = cellAt(x, y); let b = -1, bd = 1.8; S.forEach((s: any, k: any) => { const d = h.gdist(s.cell, c); if (d < bd) {
                bd = d;
                b = k;
            } }); return b; };
            // 创作底稿中的 null 是明确的非城市端点（例如道路交叉口），不能就近改挂城市。
            // 未选择该图层时，从生成器取得的线条不含城市引用，需要按几何位置挂接。
            const endpoint = (r: any, key: any, x: any, y: any) => Object.hasOwn(r, key) && r[key] === null ? -1 : sByCreation.has(r[key]) ? sByCreation.get(r[key]) : near(x, y);
            const toLine = (pts: any) => { const a = new Float32Array(pts.length); for (let k = 0; k < pts.length; k += 2) {
                a[k] = pts[k] * 2 * sc;
                a[k + 1] = pts[k + 1] * 2 * sc;
            } return a; };
            const toCells = (pts: any) => { const out: any[] = []; const spanW = cr.W || (h.W / Math.max(1e-6, sc)); for (let k = 0; k + 2 < pts.length + 1 && k < pts.length; k += 2) {
                const x0 = pts[k], y0 = pts[k + 1], rawX1 = k + 2 < pts.length ? pts[k + 2] : x0, y1 = k + 2 < pts.length ? pts[k + 3] : y0;
                const dx = spanW > 0 ? (rawX1 - x0) - Math.round((rawX1 - x0) / spanW) * spanW : (rawX1 - x0);
                const n = Math.max(1, Math.ceil(Math.hypot(dx, y1 - y0) * sc * 2));
                for (let t = 0; t <= n; t++) {
                    const c = cellAt(x0 + dx * t / n, y0 + (y1 - y0) * t / n);
                    if (out[out.length - 1] !== c)
                        out.push(c);
                }
            } return out; };
            const roadOut: any = Object.assign({ trunk: [], regional: [], local: [], sea: [], rail: [], seaTrunk: [], river: [], riverTrunk: [] }, { river: (Cv.roads && Cv.roads.river) || [], riverTrunk: (Cv.roads && Cv.roads.riverTrunk) || [] });
            const routes: any[] = [], sources = new Map();
            const remember = (r: any, line: any, sa: any, sb: any) => sources.set(line, {
                src: r.src || 'manual', cityA: sa, cityB: sb, needsRebuild: !!r.needsRebuild,
                ...(r.knots && { knots: r.knots.map((v: any) => v * sc) })
            });
            if (cr.roads) {
                h.roads = [];
                for (const r of cr.roads) {
                    if (!r.pts || r.pts.length < 4)
                        continue;
                    const imp = r.cls === 'trunk' || r.cls === 'local' ? r.cls : 'regional', line = toLine(r.pts);
                    roadOut[imp].push(line);
                    const cells = toCells(r.pts);
                    const sa = endpoint(r, 'a', r.pts[0], r.pts[1]), sb = endpoint(r, 'b', r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]);
                    remember(r, line, sa, sb);
                    let km = 0, climb = 0;
                    for (let k = 1; k < cells.length; k++) {
                        km += gcKm(cells[k - 1], cells[k]);
                        climb += Math.max(0, h.e[cells[k]] - h.e[cells[k - 1]]);
                    }
                    h.roads.push({ imp, a: sa >= 0 ? S[sa].cell : cells[0], b: sb >= 0 ? S[sb].cell : cells[cells.length - 1], sa, sb, cells, lines: [line], creation: r.id });
                    routes.push({ a: sa >= 0 ? S[sa].cell : cells[0], b: sb >= 0 ? S[sb].cell : cells[cells.length - 1], km, climb, grade: climb / Math.max(1, km * 1000), mode: 'road', imp, cells });
                }
                Cv.bridges = [];
                report.layers.push('roads');
                report.roads = h.roads.length;
            }
            else {
                for (const k of ['trunk', 'regional', 'local', 'rail'])
                    roadOut[k] = (Cv.roads && Cv.roads[k]) || [];
                for (const r of Cv.routes || [])
                    if (r.mode === 'road')
                        routes.push(r);
            }
            if (cr.waterways) {
                h.seaLanes = [];
                for (const r of cr.waterways) {
                    if (!r.pts || r.pts.length < 4)
                        continue;
                    const sa = endpoint(r, 'a', r.pts[0], r.pts[1]), sb = endpoint(r, 'b', r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]);
                    const imp = r.cls === 'trunk' ? 'trunk' : 'regional', line = toLine(r.pts), cells = toCells(r.pts);
                    let km = 0;
                    for (let k = 1; k < cells.length; k++)
                        km += gcKm(cells[k - 1], cells[k]);
                    if (r.src === 'auto' && (sa < 0 || sb < 0 || sa === sb))
                        continue;
                    remember(r, line, sa, sb);
                    roadOut.sea.push(line);
                    if (imp === 'trunk')
                        roadOut.seaTrunk.push(line);
                    if (sa >= 0 && sb >= 0 && sa !== sb) {
                        h.seaLanes.push({ imp, sa, sb, km: Math.round(km), lines: [line], creation: r.id });
                        routes.push({ a: S[sa].cell, b: S[sb].cell, km, climb: 0, grade: 0, mode: 'sea', imp, cells });
                    }
                }
                report.layers.push('waterways');
                report.waterways = h.seaLanes.length;
            }
            else {
                roadOut.sea = (Cv.roads && Cv.roads.sea) || [];
                roadOut.seaTrunk = (Cv.roads && Cv.roads.seaTrunk) || [];
                for (const r of Cv.routes || [])
                    if (r.mode === 'sea')
                        routes.push(r);
            }
            const roadSources: any = {};
            for (const key of ['trunk', 'regional', 'local', 'sea']) {
                roadSources[key] = roadOut[key].map((line: any, i: any) => sources.get(line) ?? Cv.roadSources?.[key]?.[i]);
            }
            Cv.roadSources = roadSources;
            Cv.roads = roadOut;
            Cv.routes = routes;
        }
        // ---------- 收尾：都城、省会、城市属性 ----------
        if (Cv.countries && Lc) {
            const S = h.settlements, rank: Record<string, any> = { metropolis: 3, city: 2, town: 1, site: 0 };
            const capOf = new Map();
            (cr.cities || []).forEach((pc: any) => { if (pc.capital && creationIdx && creationIdx.has(pc.id)) {
                const k = h.country[S[creationIdx.get(pc.id)].cell];
                if (k >= 0 && !capOf.has(k))
                    capOf.set(k, creationIdx.get(pc.id));
            } });
            Cv.countries.forEach((c: any, k: any) => { let b = capOf.has(k) ? capOf.get(k) : -1; if (b < 0)
                S.forEach((s: any, j: any) => { if (h.country[s.cell] === k && s.tier !== 'site' && (b < 0 || (rank[s.tier] || 0) * 1e6 + s.pop > (rank[S[b].tier] || 0) * 1e6 + S[b].pop))
                    b = j; }); c.capital = b; });
            const requestedSeats = new Map((cr.provinces || []).filter((p: any) => p.seat != null).map((p: any) => [p.id, p.seat]));
            Cv.provinces.forEach((p: any, j: any) => {
                const wanted = requestedSeats.get(p.creation), requested = wanted != null && creationIdx ? creationIdx.get(wanted) : undefined;
                let b = requested != null && S[requested] && h.province[S[requested].cell] === j && S[requested].tier !== 'site' ? requested : -1;
                if (wanted != null && b < 0)
                    report.notes.push(`「${p.name}」指定的治所不在省内或未参与推演，已自动安排`);
                if (b < 0)
                    S.forEach((s: any, k: any) => { if (h.province[s.cell] === j && s.tier !== 'site' && (b < 0 || s.pop > S[b].pop))
                        b = k; });
                p.seat = b;
            });
        }
        if (report.layers.length) {
            Cv.cities.forEach((c: any, k: any) => { const s = h.settlements[k]; if (!s)
                return; c.country = h.country[s.cell]; c.prov = h.province[s.cell]; c.civ = h.culture ? h.culture[s.cell] : c.civ; c.rel = h.religion[s.cell]; c.lang = Cv.language[s.cell]; const cu = c.civ >= 0 && h.civLib[c.civ]; if (cu)
                c.lib = cu.id; });
        }
        Cv.creation = report;
        return report;
    }
    // ---------- 历史终局对账 ----------
    function rebuildLog(log: any, extra: any, key: string, nR: number) {
        const off = new Int32Array(nR + 2), yrs = [], vals = [];
        for (let r = 0; r <= nR; r++) {
            off[r] = yrs.length;
            const e = extra.get(r); // 改写年份及以后的自由推演记录作废，从那一年起按改写后的走
            if (r >= 1 && r + 1 < log.off.length)
                for (let k = log.off[r]; k < log.off[r + 1]; k++) {
                    if (e && log.year[k] >= e[0])
                        break;
                    yrs.push(log.year[k]);
                    vals.push(log[key][k]);
                }
            if (e) {
                yrs.push(e[0]);
                vals.push(e[1]);
            }
        }
        off[nR + 1] = yrs.length;
        const out: any = { off, year: Float64Array.from(yrs) };
        out[key] = Int32Array.from(vals);
        return out;
    }
    function reconcile(world: any, Hc: any, cr: any) {
        const { Cv } = world, h = Cv.hist, R = Hc.R, Pol = Hc.Pol, end = Pol.end, E = Hc.D.E, nR = R.nR;
        const rep = Cv.creation || (Cv.creation = { layers: [], notes: [] });
        if (!cr || !cr.layers || !rep.layers.length)
            return rep;
        const center = R.center, regionCells: any = Array.from({ length: nR + 1 }, () => []);
        for (let i = 0; i < h.N; i++) {
            const r = R.regionOf[i];
            if (r)
                regionCells[r].push(i);
        }
        const majority = (r: any, L: any) => { const m = new Map(); let b = -1, bv = 0; for (const i of regionCells[r]) {
            const v = L[i];
            if (v < 0)
                continue;
            const n = (m.get(v) || 0) + 1;
            m.set(v, n);
            if (n > bv) {
                bv = n;
                b = v;
            }
        } return b; };
        const wt = (r: any) => R.weight[r] > 0 ? R.weight[r] : R.area[r] * 1e-9 + 1e-9;
        const events: any[] = [], E1 = E;
        // 收束期：玩家的现在不是终年一刀切出来的，而是在最后一段历史（约占全史 5%，40～220 年）里逐步成形——
        // 新国家在这段时间里先后独立、立国，领土分批易手，文化与宗教逐渐转变；每一步都记入编年史
        let t0 = E;
        for (const ev of Pol.events)
            if (ev.year < t0)
                t0 = ev.year;
        const span = Math.max(40, Math.min(220, Math.round((E - t0) * 0.05)));
        const rnd = (() => { let sd = ((h.seed | 0) ^ 0x2c9277b5) | 0; return () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
        const yrIn = (lo: any, hi: any) => { lo = Math.round(lo); hi = Math.round(hi); if (hi < lo)
            hi = lo; return Math.min(E, lo + Math.floor(rnd() * (hi - lo + 1))); };
        const nameAt = (q: any, y: any) => { if (!q || !q.names || !q.names.length)
            return ''; let n = q.names[0][1]; for (const x of q.names)
            if (x[0] <= y)
                n = x[1]; return n; };
        const logAt = (log: any, key: any, r: any, y: any) => { let v = -1; for (let k = log.off[r]; k < log.off[r + 1]; k++) {
            if (log.year[k] > y)
                break;
            v = log[key][k];
        } return v; };
        // 城市：玩家的城市到现在必须存在，并用玩家起的名字
        if (rep.layers.includes('cities')) {
            const confirmed = new Map((cr.cities || cr.cityAnchors).map((c: any) => [c.id, c.name]));
            let datesChanged = false;
            for (const c of Hc.C.cities) {
                if (!(c.idx >= 0))
                    continue;
                const s = h.settlements[c.idx];
                if (!s || !confirmed.has(s.creation))
                    continue;
                if (c.ruined != null && c.ruined <= E) {
                    events.push({ year: c.ruined + 1, kind: 'creation', r: c.r, text: `${c.name}在废墟上重建`, major: false });
                    c.ruined = null;
                    c.cause = null;
                    c.lost = false;
                    datesChanged = true;
                }
                if (c.founded > E) {
                    c.founded = E - 1;
                    datesChanged = true;
                }
                const last = c.names && c.names.length ? c.names[c.names.length - 1][1] : c.name;
                const name = confirmed.get(s.creation);
                if (last !== name)
                    (c.names || (c.names = [])).push([E1, name, 'creation', c.final || 0]);
                c.name = name;
            }
            if (datesChanged)
                Hc.C.lanes = G.HistoryCities.shipping(h, Hc.D, Hc.C.cities, Hc.R, Hc.Pol?.colonialAge ?? null);
        }
        // 文化、宗教：终年按玩家分布（区块多数）改写
        const cultExtra = new Map(), relExtra = new Map();
        if (rep.layers.includes('culture'))
            for (let r = 1; r <= nR; r++) {
                const t = majority(r, rep.cultureCells || h.culture);
                if (t >= 0 && end.cult[r] !== t) {
                    cultExtra.set(r, [yrIn(E - 2 * span, E), t]);
                    end.cult[r] = t;
                }
            }
        if (rep.layers.includes('religion'))
            for (let r = 1; r <= nR; r++) {
                const t = majority(r, rep.religionCells || h.religion);
                if (t >= 0 && end.rel[r] !== t) {
                    relExtra.set(r, [yrIn(E - 2 * span, E), t]);
                    end.rel[r] = t;
                }
            }
        if (cultExtra.size)
            Pol.cultLog = rebuildLog(Pol.cultLog, cultExtra, 'val', nR);
        if (relExtra.size)
            Pol.relLog = rebuildLog(Pol.relLog, relExtra, 'val', nR);
        rep.cultureShift = cultExtra.size;
        rep.religionShift = relExtra.size;
        if (rep.layers.includes('country')) {
            const K = Cv.countries.length, kOf = new Int32Array(nR + 1).fill(-1), jOf = new Int32Array(nR + 1).fill(-1);
            for (let r = 1; r <= nR; r++) {
                const mc = majority(r, h.country);
                kOf[r] = mc >= 0 ? mc : h.country[center[r]];
                const mp = majority(r, h.province);
                jOf[r] = mp >= 0 ? mp : h.province[center[r]];
            }
            // 1) 前身：终局重叠最多的政权（一对一）
            const ov = new Map();
            for (let r = 1; r <= nR; r++) {
                const k = kOf[r], p = end.owner[r];
                if (k >= 0 && p >= 0) {
                    const key = k * 1e6 + p;
                    ov.set(key, (ov.get(key) || 0) + wt(r));
                }
            }
            const pairs = [...ov.entries()].sort((a: any, b: any) => b[1] - a[1]), match = new Int32Array(K).fill(-1), taken = new Set();
            for (const [key] of pairs) {
                const k = Math.floor(key / 1e6), p = key % 1e6;
                if (match[k] < 0 && !taken.has(p) && Pol.polities[p] && Pol.polities[p].died == null && !Pol.polities[p].rtype) {
                    match[k] = p;
                    taken.add(p);
                }
            }
            // 2) 没有前身的：在收束期里先后立国（多为自前身分离独立），承袭这片土地上历史最久的政权的法统
            const oldEnd: any = new Map(end.countries.map((c: any) => [c.p, c])), tplAlive = end.countries.length ? end.countries[0].p : 0, oldOwn = Pol.own;
            const crByK: any = new Map((cr.countries || []).map((e: any) => [e.id, e])), provisional = (k: any) => { const ce = crByK.get(Cv.countries[k].creation); return !!(ce && ce.provisional); };
            let created = 0;
            const bornOf = new Map();
            for (let k = 0; k < K; k++) {
                if (match[k] >= 0)
                    continue;
                const dur = new Map();
                for (let r = 1; r <= nR; r++) {
                    if (kOf[r] !== k)
                        continue;
                    for (let q = Pol.own.off[r]; q < Pol.own.off[r + 1]; q++) {
                        const p = Pol.own.owner[q];
                        if (p < 0)
                            continue;
                        const y1 = q + 1 < Pol.own.off[r + 1] ? Pol.own.year[q + 1] : E;
                        dur.set(p, (dur.get(p) || 0) + (y1 - Pol.own.year[q]) * wt(r));
                    }
                }
                let heir = -1, hv = 0;
                for (const [p, v] of dur)
                    if (v > hv) {
                        hv = v;
                        heir = p;
                    }
                const tpl = Pol.polities[heir >= 0 ? heir : tplAlive] || Pol.polities[0] || null;
                const defaultTitles = { kingdom: '王国', empire: '帝国', chief: '部落', city: '城邦', vassal: '公国', nomad: '汗国', republic: '共和国', theo: '教国' };
                const q = tpl ? JSON.parse(JSON.stringify(tpl)) : { titlesLog: [], gov: [], caps: [], vas: [], names: [], children: [], parents: [], community: [] };
                const e = Cv.countries[k];
                const B = Math.min(E - 1, Math.max(yrIn(E - span, E - span * 0.35), heir >= 0 && Pol.polities[heir] ? (Pol.polities[heir].born || 0) + 1 : 0));
                const p = Pol.polities.length, lastT = tpl?.titlesLog?.length ? tpl.titlesLog[tpl.titlesLog.length - 1][1] : defaultTitles;
                if (!Array.isArray(q.community)) q.community = [];
                Object.assign(q, { short: e.short, bare: undefined, names: [[B, e.short, e.short]], titlesLog: [[B, lastT]], born: B, died: null, parents: heir >= 0 && Pol.polities[heir] ? [{ id: heir, kind: Pol.polities[heir].died == null || Pol.polities[heir].died > B ? 'secede' : 'restore' }] : [], children: [], caps: [], vas: [], peakN: 0, peakYear: B,
                    colorParent: -1, heirOf: undefined, ext: undefined, restoreOf: -1, restoreYear: undefined, restoreRegions: [], restoreOrigin: -1, coreAtDeath: [], loose: null, looseUntil: null, pops: [], ideaAdopt: [], msys: [], rulers: [], houses: [], emp: null, king: undefined,
                    gov: tpl?.gov?.length ? [[B].concat(tpl.gov[tpl.gov.length - 1].slice(1))] : [], houseName: undefined, org: null, outcome: undefined, colonialFrom: undefined, theo: undefined, theoRel: undefined, settled: undefined, rtype: undefined, rebelName: undefined, rebelGoal: undefined, rebelTargets: undefined, rebelSince: undefined, rebelUntil: undefined, creation: e.creation });
                Pol.polities.push(q);
                if (heir >= 0)
                    (Pol.polities[heir].children || (Pol.polities[heir].children = [])).push({ id: p, kind: q.parents[0].kind });
                match[k] = p;
                created++;
                bornOf.set(p, B);
                const hn = heir >= 0 ? nameAt(Pol.polities[heir], B) : '';
                events.push({ year: B, kind: 'creation', p, r: -1, text: heir >= 0 ? (q.parents[0].kind === 'secede' ? `${e.name}自${hn}分离独立` : `${e.name}在${hn}故地立国`) : `${e.name}立国`, major: true });
            }
            // 前身的国号：玩家没起过名的国家（编辑器自动生成的暂定名）沿用历史里的国名；玩家起的国名在收束期内改国号
            for (let k = 0; k < K; k++) {
                const p = match[k], q = Pol.polities[p], e = Cv.countries[k];
                if (bornOf.has(p))
                    continue;
                if (provisional(k)) {
                    const o = oldEnd.get(p);
                    const nm = o && o.name ? o.name : nameAt(q, E);
                    if (nm) {
                        e.name = nm;
                        e.short = (o && o.short) || nm;
                        e.bare = undefined;
                    }
                    continue;
                }
                const last = q.names[q.names.length - 1];
                if (last[1] !== e.short && last[1] !== e.name) {
                    const Y = yrIn(Math.max(last[0] + 1, E - span * 0.6), E);
                    q.names.push([Y, e.short, e.short]);
                    events.push({ year: Y, kind: 'creation', p, r: -1, text: `${last[1]}改国号为${e.name}`, major: true });
                }
            }
            // 3) 归属改写：领土分批易手——同一对“失地方→得地方”的土地在同一年易手（一场战争、一纸和约），各批次散布在收束期里
            const ownExtra = new Map(), owner = end.owner, gain = new Int32Array(K), regYear = new Int32Array(nR + 1).fill(E1), groups = new Map();
            for (let r = 1; r <= nR; r++) {
                const k = kOf[r], to = k >= 0 ? match[k] : -1;
                if (owner[r] === to)
                    continue;
                if (k >= 0)
                    gain[k]++;
                let Y: any;
                if (bornOf.has(to))
                    Y = bornOf.get(to);
                else {
                    const key = owner[r] + ':' + to;
                    if (!groups.has(key)) {
                        const bq = to >= 0 ? (Pol.polities[to].born || 0) + 1 : 0;
                        groups.set(key, { y: Math.min(E, Math.max(yrIn(E - span * 0.9, E - 1), bq)), list: [] });
                    }
                    Y = groups.get(key).y;
                }
                ownExtra.set(r, [Y, to]);
                regYear[r] = Y;
                owner[r] = to;
            }
            // 编年史：每批易手一条（按易手那一年的实际原主）
            const batch = new Map();
            for (const [r, [Y, to]] of ownExtra) {
                const from = logAt(oldOwn, 'owner', r, Y - 1), key = Y + ':' + from + ':' + to;
                const b = batch.get(key) || { Y, from, to, n: 0, r };
                b.n++;
                batch.set(key, b);
            }
            const lastLoss = new Map();
            for (const b of batch.values()) {
                if (b.from >= 0) {
                    const l = lastLoss.get(b.from);
                    if (!l || b.Y >= l.Y)
                        lastLoss.set(b.from, { Y: b.Y, to: b.to });
                }
                if (b.to < 0)
                    continue;
                const tn = nameAt(Pol.polities[b.to], b.Y) || '', fn = b.from >= 0 ? nameAt(Pol.polities[b.from], b.Y - 1) : '';
                if (b.from === b.to || bornOf.get(b.to) === b.Y)
                    continue; // 立国时带走的土地已在“独立 / 立国”里记过
                events.push({ year: b.Y, kind: 'creation', p: b.to, r: b.r, text: b.from >= 0 ? `${tn}自${fn}手中取得 ${b.n} 片土地` : `${tn}拓地 ${b.n} 片`, major: b.n > 3 });
            }
            if (ownExtra.size)
                Pol.own = rebuildLog(Pol.own, ownExtra, 'owner', nR);
            const mapped = new Set(match);
            for (let k = 0; k < K; k++) {
                const q = Pol.polities[match[k]], e = Cv.countries[k];
                q.creation = e.creation;
            }
            // 不在玩家地图上的政权：在失去最后一片土地的那一年退出历史舞台
            const hold = new Map(), atE = new Uint8Array(Pol.polities.length);
            for (let r = 1; r <= nR; r++)
                for (let k2 = Pol.own.off[r]; k2 < Pol.own.off[r + 1]; k2++) {
                    const p = Pol.own.owner[k2];
                    if (p < 0)
                        continue;
                    const y1 = k2 + 1 < Pol.own.off[r + 1] ? Pol.own.year[k2 + 1] : E;
                    if (k2 + 1 === Pol.own.off[r + 1])
                        atE[p] = 1;
                    hold.set(p, Math.max(hold.get(p) || -Infinity, y1));
                }
            let merged = 0;
            for (let p = 0; p < Pol.polities.length; p++) {
                const q = Pol.polities[p];
                if (mapped.has(p) || atE[p])
                    continue;
                const lh = hold.has(p) ? hold.get(p) : q.born;
                const dY = Math.max(q.born || 0, Math.min(E, lh));
                if (q.died != null && q.died <= dY)
                    continue;
                const was = q.died;
                q.died = dY;
                if (q.rtype)
                    q.rebelUntil = dY;
                merged++;
                const l = lastLoss.get(p);
                if (was == null && l && l.to >= 0)
                    events.push({ year: dY, kind: 'creation', p, r: -1, text: `${nameAt(q, dY - 1)}为${nameAt(Pol.polities[l.to], dY)}所并，退出历史舞台`, major: false });
            }
            // 4) 省份：认领重叠最多的旧省，其余在终年设立；旧省无地者在终年裁撤
            const PV = Pol.provinces, J = Cv.provinces.length, pov = new Map();
            for (let r = 1; r <= nR; r++) {
                const j = jOf[r], v = end.prov[r];
                if (j >= 0 && v >= 0) {
                    const key = j * 1e6 + v;
                    pov.set(key, (pov.get(key) || 0) + wt(r));
                }
            }
            const pm = new Int32Array(J).fill(-1), ptaken = new Set();
            for (const [key] of [...pov.entries()].sort((a: any, b: any) => b[1] - a[1])) {
                const j = Math.floor(key / 1e6), v = key % 1e6;
                if (pm[j] < 0 && !ptaken.has(v) && PV[v] && PV[v].abolished == null) {
                    pm[j] = v;
                    ptaken.add(v);
                }
            }
            const cityHist = new Map();
            Hc.C.cities.forEach((c: any, i: any) => { if (c.idx >= 0)
                cityHist.set(c.idx, i); });
            const seatRegion = (j: any) => { const s = Cv.provinces[j].seat; if (s >= 0 && h.settlements[s])
                return R.regionOf[h.settlements[s].cell]; for (let r = 1; r <= nR; r++)
                if (jOf[r] === j)
                    return r; return -1; };
            for (let j = 0; j < J; j++) {
                const pv = Cv.provinces[j];
                let v = pm[j];
                if (v < 0) {
                    const par: any[] = [];
                    for (let r = 1; r <= nR; r++)
                        if (jOf[r] === j && end.prov[r] >= 0 && !par.includes(end.prov[r]))
                            par.push(end.prov[r]);
                    let Yp = E1;
                    for (let r = 1; r <= nR; r++)
                        if (jOf[r] === j && regYear[r] < Yp)
                            Yp = regYear[r]; // 新省随它的土地易手而设
                    v = PV.length;
                    const sr = seatRegion(j);
                    PV.push({ name: pv.name, created: Yp, abolished: null, seats: sr > 0 ? [[Yp, sr]] : [], kind: 'establish', parents: par.slice(0, 3), children: [], hist: [Yp, match[pv.country], 'establish'], present: j, fromState: -1, color: pv.color || C.hsl(j * 47, 0.4, 0.78), stage: (PV[par[0]] && PV[par[0]].stage) || 4, names: [[Yp, pv.name, 'establish', match[pv.country]]], why: null, creation: pv.creation });
                    for (const a of par.slice(0, 3))
                        if (PV[a])
                            (PV[a].children || (PV[a].children = [])).push(v);
                    pm[j] = v;
                }
                else {
                    const X = PV[v];
                    if (X.name !== pv.name) {
                        (X.names || (X.names = [[X.created, X.name]])).push([E1, pv.name, 'rename', match[pv.country]]);
                        X.name = pv.name;
                    }
                    X.present = j;
                    const sr = seatRegion(j);
                    if (sr > 0 && (!X.seats.length || X.seats[X.seats.length - 1][1] !== sr))
                        X.seats.push([E1, sr]);
                }
                const city = cityHist.get(pv.seat);
                if (city != null)
                    PV[v].creationSeat = [E1, city];
            }
            const provExtra = new Map();
            for (let r = 1; r <= nR; r++) {
                const j = jOf[r], to = j >= 0 && kOf[r] >= 0 ? pm[j] : -1;
                if (end.prov[r] !== to) {
                    provExtra.set(r, [regYear[r], to]);
                    end.prov[r] = to;
                }
            }
            if (provExtra.size)
                Pol.provLog = rebuildLog(Pol.provLog, provExtra, 'val', nR);
            {
                const live = new Set();
                for (let r = 1; r <= nR; r++)
                    if (end.prov[r] >= 0)
                        live.add(end.prov[r]);
                PV.forEach((X: any, v: any) => { if (X.abolished == null && !live.has(v) && X.created < E1) {
                    X.abolished = E1;
                    X.why = 'creation';
                } });
            }
            // 5) 终局列国（写回现在的地图）
            const countryOfP = new Int32Array(Pol.polities.length).fill(-1);
            match.forEach((p: any, k: any) => { countryOfP[p] = k; });
            const regionsOf = (k: any) => { const a = []; for (let r = 1; r <= nR; r++)
                if (kOf[r] === k)
                    a.push(r); return a; };
            // 玩家指定的是当前国家属性，历史仍自由推演；在终局对账时覆盖对应字段。
            end.countries = Cv.countries.map((e: any, k: any) => {
                const p = match[k], o = oldEnd.get(p) || oldEnd.get(tplAlive) || {}, regs = regionsOf(k);
                const cap = cityHist.has(e.capital) ? e.capital : -1;
                let capR = cap >= 0 && h.settlements[cap] ? R.regionOf[h.settlements[cap].cell] : (regs[0] || 0);
                if (!capR && nR > 0) {
                    const anyCity = h.settlements.find((s: { cell: number }) => h.country[s.cell] === k);
                    capR = anyCity ? R.regionOf[anyCity.cell] : 1;
                }
                const vote = (arr: any) => { const m = new Map(); let b = -1, bv = 0; for (const r of regs) {
                    const v = arr[r];
                    if (v == null || v < 0 && v > -2)
                        continue;
                    const n = (m.get(v) || 0) + wt(r);
                    m.set(v, n);
                    if (n > bv) {
                        bv = n;
                        b = v;
                    }
                } return b; };
                const q = Pol.polities[p], ci = cityHist.get(cap) ?? -1, last = q.caps.at(-1);
                if (!last || last[1] !== ci || last[2] !== capR)
                    q.caps.push([E1, ci, capR]);
                const ld = o.liegeD >= 0 && countryOfP[o.liegeD] >= 0 ? o.liegeD : -1, lg = o.liegeP >= 0 && countryOfP[o.liegeP] >= 0 ? o.liegeP : ld;
                const ce = crByK.get(e.creation);
                const current: any = Object.assign({}, o, { p, loose: null, name: e.name, short: e.short, bare: undefined, capRegion: capR, capital: cap,
                    civ: vote(end.cult), religion: vote(end.rel), n: regs.length, color: e.color, liegeP: lg, liegeD: ld, creation: e.creation });
                q.creationCurrent = { year: E1, name: e.name, religion: null };
                for (const {layer,field,selected,label,current:baseField} of G.Creation.COUNTRY_LINKS) {
                    if (ce?.[selected] == null) continue;
                    const i = ce[selected] === -1 ? -1 : Cv[G.Creation.TABLE[layer]].findIndex((r: any) => r.creation === ce[selected]);
                    if (i < 0 && ce[selected] !== -1) {
                        rep.notes.push('「'+e.name+'」指定的'+label+'未参与历史推演，将按精细图层结算');
                        continue;
                    }
                    current[selected] = i;
                    current[baseField] = field === 'liege' ? (lg < 0 ? -1 : countryOfP[ld >= 0 ? ld : lg]) : current[field];
                    if (field === 'liege') {
                        current.liegeD = current.liegeP = i >= 0 ? match[i] : -1;
                    } else current[field] = i;
                    q.creationCurrent[field] = field === 'liege' ? current.liegeD : i;
                }
                G.AdminSys.applyRegime(current, o, ce, world.cfg);
                if (!current.regimeOverride && current.form === 'vassal' && !(current.liegeD >= 0 || current.liegeP >= 0)) {
                    const baseReg = current.regime && current.regime !== 'vassal' ? current.regime : 'monarchy';
                    current.form = baseReg === 'republic' ? 'republic' : baseReg === 'theo' ? 'theocracy' : baseReg === 'nomad' ? 'nomadic' : baseReg === 'city' ? 'cityRepublic' : baseReg === 'chief' ? 'chiefdom' : 'monarchy';
                    current.formLabel = G.AdminSys.regimeName(baseReg);
                }
                if (current.regimeOverride) {
                    if (bornOf.has(p)) current.rulerUnresolved = true;
                    q.gov = (q.gov || []).filter((g: any) => g[0] < E1);
                    q.gov.push([E1, current.gov, current.govKey, current.govStyle]);
                }
                Object.assign(q.creationCurrent,{ regimeOverride:current.regimeOverride, loose:current.loose || null,
                    rulerUnresolved:!!current.rulerUnresolved });
                return current;
            });
            // 初次重推生成的宗主可能与画图时的手工指定相反。只撤销环上的自动关系。
            const hierarchy = end.countries.map((c: { liegeOverride?: number; liegeD: number; liegeP: number }, id: number) => ({
                id, liegeOverride:c.liegeOverride,
                currentLiege:countryOfP[c.liegeD >= 0 ? c.liegeD : c.liegeP] ?? -1
            }));
            for (let start: any; (start=G.Creation.liegeCycle(hierarchy))!=null;) {
                let k=start;
                while (hierarchy[k].liegeOverride!=null) {
                    k=hierarchy[k].liegeOverride;
                    if (k===start) throw Error('宗主国不能形成循环，请检查国家关系');
                }
                const c=end.countries[k];
                c.liegeD=c.liegeP=hierarchy[k].currentLiege=-1;
                if (!c.regimeOverride && c.form === 'vassal') {
                    const baseReg = c.regime && c.regime !== 'vassal' ? c.regime : 'monarchy';
                    c.form = baseReg === 'republic' ? 'republic' : baseReg === 'theo' ? 'theocracy' : baseReg === 'nomad' ? 'nomadic' : baseReg === 'city' ? 'cityRepublic' : baseReg === 'chief' ? 'chiefdom' : 'monarchy';
                    c.formLabel = G.AdminSys.regimeName(baseReg);
                }
                Pol.polities[c.p].creationCurrent.liege=-1;
                rep.notes.push('「'+c.name+'」自动推演的宗主关系形成循环，现已设为独立。');
            }
            const links = hierarchy.map(({ currentLiege: lord }: { currentLiege: number }, i: number) => {
                const prior = oldEnd.get(match[i]), row = crByK.get(Cv.countries[i].creation);
                const previous = prior?.liegeD >= 0 ? prior.liegeD : prior?.liegeP;
                return { lord, prior, row, sameLord: lord >= 0 && match[lord] === previous };
            });
            G.CreationCurrent.resolveSubjects(end.countries, links, Cv.cultures, h.LIBS);
            end.countryOfP = countryOfP;
            end.provIdx = new Int32Array(PV.length).fill(-1);
            pm.forEach((v: number, j: number) => { end.provIdx[v] = j; });
            end.provinces = Cv.provinces.map((pv: any, j: any) => ({ pv: pm[j], name: pv.name, country: pv.country, seatRegion: seatRegion(j), seat: pv.seat, creation: pv.creation }));
            G.HistoryApply.colorCountries(R, Pol);
            rep.matched = K - created;
            rep.created = created;
            rep.transfers = ownExtra.size;
            rep.merged = merged;
            rep.provinceShift = provExtra.size;
        }
        for (const e of events) {
            e.text = e.text || '';
            Pol.events.push(e);
        }
        G.History.alignCapitals(Pol, Hc.C.cities, E);
        rep.events = events.length;
        rep.endYear = E;
        return rep;
    }
    // 写回之后：逐格还原玩家画的文化、宗教（区块多数只用于历史日志）
    function afterApply(world: any, cr: any) {
        const { Cv } = world, h = Cv.hist, rep = Cv.creation;
        if (!rep || !rep.layers.length)
            return rep;
        if (rep.cultureCells) {
            const P = rep.cultureCells;
            for (let i = 0; i < h.N; i++)
                if (h.domain[i] && P[i] >= 0)
                    Cv.culture[i] = P[i];
        }
        if (rep.religionCells) {
            const P = rep.religionCells;
            for (let i = 0; i < h.N; i++)
                if (h.domain[i] && P[i] >= 0)
                    Cv.religion[i] = P[i];
        }
        if (rep.layers.includes('language')) { /* 语言图层由玩家直接给出，历史不改写 */ }
        Cv.stats.settlements = Cv.cities.filter((c: any) => c.tier !== 'site').length;
        Cv.stats.creation = { layers: rep.layers.slice(), matched: rep.matched || 0, created: rep.created || 0, transfers: rep.transfers || 0, merged: rep.merged || 0, cultureShift: rep.cultureShift || 0, religionShift: rep.religionShift || 0, notes: rep.notes || [] };
        void cr;
        return rep;
    }
    const C = { hsl: (h: any, s: any, l: any) => { h = ((h % 360) + 360) % 360 / 360; const f = (n: any) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; } };
    G.CreationBridge = { society, reconcile, afterApply };
})(typeof self !== 'undefined' ? self : this);
