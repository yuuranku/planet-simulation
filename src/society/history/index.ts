/* 历史推演入口：核心推演（区块、文明点亮、城市、政权、山川形便的边界）在世界生成时运行，其终局写回现在的地图；
 * 第一次打开时间线时，再把同一次推演的结果打包交给页面。 */
(function (G: any) {
    'use strict';
    const VERSION = 29;
    function hsl(h: number, s: number, l: number) { h = ((h % 360) + 360) % 360 / 360; const f = (n: number) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
    function alignCapitals(Pol: any, cities: any, end: number) {
        const { own, polities, events } = Pol, appointments = new Map();
        const key = (p: number, y: number, city: number, r: number) => [p, y, city, r].join(':');
        type CapitalTerm = [number, number, number];
        polities.forEach((q: { caps: CapitalTerm[]; born: number; died: number | null }, p: number) => {
            const terms: CapitalTerm[] = [];
            const add = (year: number, city: number, region: number) => {
                const last = terms.at(-1);
                if (last?.[1] !== city || last?.[2] !== region)
                    terms.push([year, city, region]);
            };
            for (const [i, [year, ci, region]] of q.caps.entries()) {
                const from = Math.max(q.born, year), to = Math.min(q.died ?? end + 1, q.caps[i + 1]?.[0] ?? Infinity);
                if (from >= to)
                    continue;
                if (ci < 0) {
                    add(from, -1, region);
                    continue;
                }
                const city = cities[ci], years = new Set([from]);
                if (city.founded > from && city.founded < to)
                    years.add(city.founded);
                if (city.ruined > from && city.ruined < to)
                    years.add(city.ruined);
                const first = own.off[region], last = own.off[region + 1];
                for (let k = first; k < last && own.year[k] < to; k++)
                    if (own.year[k] > from)
                        years.add(own.year[k]);
                let k = first, owner = -1, opened = false;
                for (const y of [...years].sort((a, b) => a - b)) {
                    while (k < last && own.year[k] <= y)
                        owner = own.owner[k++];
                    const ready = owner === p && G.HistoryCities.cityExists(city, y);
                    add(y, ready ? ci : -1, region);
                    if (ready && !opened) {
                        appointments.set(key(p, year, ci, region), y);
                        opened = true;
                    }
                }
            }
            q.caps = terms.length ? terms : [[q.born, -1, q.caps[0]?.[2] ?? 0]];
            if (q.caps[0][0] > q.born)
                q.caps.unshift([q.born, -1, q.caps[0][2]]);
        });
        for (const country of Pol.end.countries) {
            const [, ci, region] = polities[country.p].caps.at(-1);
            country.capital = ci >= 0 ? cities[ci].idx : -1;
            country.capRegion = region;
        }
        Pol.events = events.filter((e: any) => {
            if (e.kind !== 'capital')
                return true;
            const year = appointments.get(key(e.p, e.year, e.city, e.r));
            if (year === undefined)
                return false;
            e.year = year;
            return true;
        }).sort((a: any, b: any) => a.year - b.year);
    }
    // 核心推演：世界生成时运行（历史的终局写回现在的地图，见 apply.js）
    interface HistoryInput {
        Geo?: GeoWorldData;
        P: GeoInput['P'];
        Cl: GeoInput['Cl'];
        K?: GeoInput['K'];
        Hy: GeoInput['Hy'] & { lake: ArrayLike<number> };
        M?: GeoInput['M'];
        cfg: GeoConfig & {
            countries: number; tribal: number; nomadShare: number; yearDays: number;
            militaryRules?: unknown; workScale?: string; wonderSurvival?: string;
            resourceLibraries?: readonly ResourceItem[];
        };
        Cv: {
            hist: GeoHistoryInput & { speciesLibraries: unknown; civSpecies?: Int16Array; N: number; pot: ArrayLike<number>; seed: number };
            cultures: { name: string }[]; riverNames?: { minor?: boolean }[];
            countries: unknown[]; religions: unknown[]; provinces: unknown[]; cities: { x: number; y: number }[];
            labels: unknown; admin: unknown; agri: Float32Array; cultivated?: Float32Array; creation?: { countryCells?: ArrayLike<number> };
        };
    }
    function core(world: HistoryInput, progress?: (stage: string, fraction: number) => void) {
        const t0 = Date.now(), Cv = world.Cv, h = Cv.hist;
        if (!h)
            throw new Error('缺少人文推演中间量，请重新推演世界');
        G.HistoryRoads?.reset(Cv);
        progress && progress('历史 · 切分区块', 0.962);
        const R = G.HistoryRegions.build(h);
        if (world.Geo) {
            const { summary, transport } = G.GeoSubstrate.summarizeForRegions(world, R);
            const geo = world.Geo;
            // 同一自然世界重新推演时，不能沿用上一次终局的灾异与土地退化。
            const dynamic = geo.geoV >= 2 ? {
                year: geo.pulse.endYear, erosion: new Float32Array(R.nR + 1), salinization: new Float32Array(R.nR + 1)
            } : null;
            const pulse = dynamic ? { ...geo.pulse, volcanicShock: new Float32Array(geo.pulse.dT.length) } : geo.pulse;
            world.Geo = { ...geo, pulse, dynamic, regionSummary: summary, transport };
        }
        h.civSpecies = Int16Array.from(Cv.cultures, c => G.HumanRules.cultureSpecies(h.speciesLibraries, c));
        const geo = world.Geo && world.Geo.geoV >= 2 ? world.Geo : undefined;
        const reserved: Float64Array | undefined = geo && world.cfg.magic?.enabled ? G.DeepAtlas.reserved(world) : undefined;
        const mineShare = geo && world.cfg.resourceLibraries
            ? ResourceRules.surfaceMineShare(geo, world.cfg.resourceLibraries, reserved) : undefined;
        const origin = G.HistoryPeoples.origins(h, R, geo);
        const naturalSites = G.NaturalWonders.prepare(world, R);
        const t1 = Date.now();
        progress && progress('历史 · 文明点亮', 0.964);
        const D = G.HistoryDawn.run(h, R, { origin, geo, mineShare, cfg: world.cfg, magicIntensity: world.M?.settings?.intensity, riverNames: (Cv.riverNames || []).filter(r => !r.minor), countries: Cv.countries, religions: Cv.religions, cultureNames: Cv.cultures.map(c => c.name) });
        const t2 = Date.now();
        progress && progress('历史 · 城市兴衰', 0.966);
        const C = G.HistoryCities.run(h, R, D, { geo, mineShare, yearDays: world.cfg.yearDays, cities: Cv.cities, labels: Cv.labels });
        progress && progress('历史 · 列国争霸到现在', 0.968);
        const magic = world.M && G.MagicCivil.history(world,R,naturalSites,D.E);
        const roadPlan = G.HistoryRoads?.plan(world, R, C, D.E);
        const Pol = G.HistoryPolity.run(h, R, D, C, { roadPlan, geo, reserved, progress, origin, magic, targetCountries: world.cfg.countries, targetTribal: world.cfg.tribal, nomadShare: world.cfg.nomadShare, provinces: Cv.provinces, religions: Cv.religions, cultureNames: Cv.cultures.map(c => c.name), admin: Cv.admin, militaryRules: world.cfg.militaryRules, workScale: world.cfg.workScale || 'normal', wonderSurvival: world.cfg.wonderSurvival || 'normal', yearDays: world.cfg.yearDays, fullTerrain: { P: world.P, K: world.K, Cl: world.Cl, Hy: world.Hy, M: world.M, cfg: world.cfg } });
        if (magic) Pol.events.push(...magic.events(C), ...magic.chronicles(C,Pol));
        // 只发布城邑真实存在且归属于该政权的都城任期。同月迁任后失守没有任期。
        alignCapitals(Pol, C.cities, D.E);
        Cv.agri = R.improvements.agriculture;
        // 在综合地图上按实际改良地块显示绿带，保留自然气候底图。
        Cv.cultivated = Float32Array.from(Cv.agri, (v, i) => Math.max(0, v - h.pot[i]));
        if (!Cv.creation?.countryCells) G.HistoryApply.colorCountries(R, Pol);
        for (const list of [D.events, C.events, Pol.events])
            for (const event of list)
                G.HistoryCities.resolveEvent(event, C.cities);
        const t3 = Date.now();
        // 区块边界在全分辨率地形上按“山川形便”细化：沿山脊与大河，平原上有自然的犬牙交错
        progress && progress('历史 · 山川形便', 0.972);
        const P = world.P, Hy = world.Hy, Cl = world.Cl, FW = P.W;
        const half = new Int32Array(h.N);
        for (let i = 0; i < h.N; i++)
            half[i] = R.regionOf[i] > 0 ? R.regionOf[i] : -2;
        // 让新定下的首府也参与国界细化，避免整片小国领土在平滑时被邻国吞没。
        const seatPeople = Cv.creation?.countryCells ? null : G.HistoryApply.completeCountrySeats(world, { R, D, C, Pol });
        const fixed: number[][] = [];
        Cv.cities.forEach((c, k) => { const s = h.settlements[k]; if (s && R.regionOf[s.cell])
            fixed.push([c.x, c.y, R.regionOf[s.cell]]); });
        const regionF = G.Borders.terrainBoundaries(P, Hy, Cl, half, h.seed, fixed);
        if (!Cv.creation?.countryCells) {
            // 地形平滑后先将城址锁回历史区块，再让国界连通算法保护正确的归属。
            for (const [x, y, r] of fixed) {
                const f = Math.floor(y) * FW + (Math.floor(x) % FW + FW) % FW;
                if (r > 0 && P.elev[f] > 0 && !Hy.lake[f]) regionF[f] = r;
            }
            const end = Pol.end;
            const owners = Int16Array.from(end.owner, (p: number) => p >= 0 ? end.countryOfP[p] : -1);
            const ownerOf = (r: number) => r > 0 ? owners[r] : r < -1 ? r : -1;
            const countries = Int16Array.from(regionF, ownerOf);
            const sites = Cv.cities.map(c => ({ fx: c.x, fy: c.y }));
            G.Borders.connectCountries(countries, FW, sites);
            // Move only the changed border pixels of each historical district. Each
            // receiving district grows from its own land, carrying its province and
            // complete recorded succession into the same pixels on the timeline.
            const changed = [];
            for (let f = 0; f < regionF.length; f++)
                if (ownerOf(regionF[f]) !== countries[f])
                    changed.push(f);
            G.Borders.assignShore(regionF, FW, changed, (from: any, to: any) => ownerOf(regionF[from]) === countries[to]);
        }
        // 官道和原有城镇的入城路已在终年结算，只给刚核定的治所与集镇补接。
        const t4 = Date.now();
        progress && progress('历史 · 新设城镇入城道路', 0.973);
        const roadFix = roadPlan?.finish() ?? null;
        // 法理：沿列国兴亡推出每片土地法理上的最高头衔（王国 / 帝国），可扩张、可被洗去
        progress && progress('历史 · 整理法理疆域', 0.974);
        const dejure = G.HistoryDejure ? G.HistoryDejure.build({ nR: R.nR, polities: Pol.polities, own: Pol.own, off: R.off, nbr: R.nbr, eid: R.eid, edges: R.edges, coast: R.coast, cx: R.cx, cy: R.cy, FW: world.P.W, area: R.area, terrain: { slope: R.slope, eN: R.eN, pasture: R.pasture, river: R.river, weight: R.weight, arid: R.arid }, E: D.E }) : null;
        return { R, D, C, Pol, regionF, roadFix, dejure, seatPeople, naturalSites, ms: { regions: t1 - t0, dawn: t2 - t1, polity: t3 - t2, borders: t4 - t3, roads: Date.now() - t4, total: Date.now() - t0 } };
    }
    // 打包给时间线：第一次打开时运行
    interface TimelineObjects {
        countries: readonly unknown[];
        works?: readonly { id: string; segs?: readonly { sourceId?: string }[] }[];
        wonderEvents?: readonly unknown[];
        wonders?: readonly unknown[];
        naturals?: readonly unknown[];
        wonderLists?: readonly unknown[];
    }
    function run(world: any, progress?: (stage: string, fraction: number) => void, poi: TimelineObjects = world.Cv) {
        const t0 = Date.now(), Cv = world.Cv, h = Cv.hist;
        const Hc = world.Hc || (world.Hc = core(world, progress));
        const { R, D, C, Pol } = Hc, end = Pol.end;
        progress && progress('描绘疆界', 0.6);
        const P = world.P, lakeF = world.Hy.lake, FW = P.W, FH = P.H, landF = new Uint8Array(FW * FH);
        for (let i = 0; i < landF.length; i++)
            landF[i] = P.elev[i] > 0 && !lakeF[i] ? 1 : 0;
        const shoreRegions: number[] = [];
        if (P.surveyedAnchor) {
            for (const f of P.shoreCells) {
                if (landF[f]) continue;
                const x=f%FW, y=Math.floor(f/FW);
                for (const [dx,dy] of [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75],[.5,.1],[.5,.9],[.1,.5],[.9,.5]]) {
                    if(P.surveyedShore(x+dx,y+dy)<=0 || P.surveyedLake?.(x+dx,y+dy)>0) continue;
                    const a=P.surveyedAnchor(x+dx,y+dy);
                    if(a>=0 && Hc.regionF[a]>0) {shoreRegions.push(f,Hc.regionF[a]);break;}
                }
            }
        }
        const O = G.HistoryOutline.segments(Hc.regionF, FW, FH);
        const regionF = R.nR < 65535 ? new Uint16Array(Hc.regionF.length) : new Uint32Array(Hc.regionF.length);
        for (let f = 0; f < regionF.length; f++) {
            const r = Hc.regionF[f];
            regionF[f] = r > 0 && landF[f] ? r : 0;
        }
        progress && progress('整理编年史', 0.9);
        const fortEvents = Pol.forts.flatMap((f: any) => [{ year: f.year, kind: 'fort', r: f.region, fort: f.id, text: `${f.name}建成，驻守道路边界` },
            ...f.statusLog.filter((e: any) => e[4] !== 'built').map((e: any) => ({ year: e[0], kind: 'fortStatus', r: f.region, fort: f.id, status: e[1], city: e[2] >= 0 ? e[2] : undefined, reason: e[4], text: e[1] === 'inactive' ? `${f.name}不再处于边境，撤去驻军` : e[1] === 'abandoned' ? `${f.name}长期处于内陆，逐渐废弃` : e[1] === 'settlement' ? `${f.name}并入${G.HistoryCities.reference(e[2])}，转为民用` : `${f.name}重回边境，恢复防务` }))]);
        // 教会：信仰领袖、宗座迁徙与叙任权之争（只对写有教义的宗教）
        const cityIn: any = new Map();
        C.cities.forEach((c: any, i: any) => { if (c.r > 0)
            (cityIn.get(c.r) || cityIn.set(c.r, []).get(c.r)).push(i); });
        const cityAlive = (c: any, y: any) => y >= c.founded && !(c.ruined && y >= c.ruined), cityNameAt = (i: any, y: any) => { const c = C.cities[i]; let n = c.name; for (const x of c.names || []) {
            if (x[0] > y)
                break;
            n = x[1];
        } return n; };
        const church = G.HistoryChurch ? G.HistoryChurch.build({ nR: R.nR, E: D.E, seed: h.seed, religions: end.religions || [], relLog: Pol.relLog, own: Pol.own, polities: Pol.polities,
            cityName: cityNameAt, bigCity: (r: any, y: any) => { let b = -1, bt = -1; for (const i of cityIn.get(r) || []) {
                const c = C.cities[i];
                if (!cityAlive(c, y))
                    continue;
                const t = (c.peakPop || 0) + (c.final || 0);
                if (t > bt) {
                    bt = t;
                    b = i;
                }
            } return b; } }) : null;
        // 同项工程可以分段、合并或分拆。用开工时的段号关联每一条事件和实际落图结果。
        const workLinks: any = new Map(), unresolvedWorks: any = [];
        for (const work of poi.works || [])
            for (const seg of work.segs || [])
                if (seg.sourceId) workLinks.set(seg.sourceId, { workId: work.id });
        for (const raw of Pol.worksRaw || [])
            for (const seg of raw.segs) {
                const workSegmentId = seg.sourceId;
                if (workLinks.has(workSegmentId)) continue;
                const unlocatedReason = seg.unlocatedReason || '工程未生成有效地理位置';
                workLinks.set(workSegmentId, { unlocatedReason });
                unresolvedWorks.push({ workSegmentId, proto: raw.proto, start: seg.start, done: seg.done,
                    state: seg.state, regions: seg.regions, edges: seg.edges, unlocatedReason });
            }
        const politicalEvents = Pol.events.map((e: any) => e.workSegmentId ? { ...e, ...workLinks.get(e.workSegmentId) } : e);
        const events = D.events.concat(C.events, G.HistoryCities.milestones(C), politicalEvents, Pol.campaignEvents, fortEvents, church ? church.events : [], poi.wonderEvents || []).filter((e: any) => G.HistoryDate.year(e.year) <= D.E).sort((a: any, b: any) => a.year - b.year || a.r - b.r);
        for (const event of events)
            G.HistoryCities.resolveEvent(event, C.cities);
        const NN = R.nR + 1, dates = (a: any) => Float64Array.from(a);
        const regionOf = R.nR < 65535 ? Uint16Array.from(R.regionOf) : R.regionOf;
        const ages = (a: ArrayLike<number> | null | undefined): (number | null)[] =>
            a ? Array.from(a, (v: number) => v >= 1e8 ? null : G.HistoryDate.ceil(v)) : [];
        // apply.ts 会把延续至终局的古文明文化库追加到 h.civLib 供城图按文化索引反查；
        // 时间线基础文明表必须按 HistoryDawn 生成的并行数组真实长度截取，避免越界读到 undefined。
        const baseCivCount = Math.min(Cv.cultures.length, h.civLib.length, D.civAges.length, D.civType.length, D.civStart.length, D.hearthR.length);
        const civs = Cv.cultures.slice(0, baseCivCount).map((c: { name: string; species: unknown }, k: number) => {
            const lib = h.civLib[k], type = D.civType[k], hr = D.hearthR[k];
            return { name: c.name, species: c.species, type, typeLabel: D.TYPE_LABEL[type], lib: lib.label, libId: lib.id, traits: (lib.traits || []).map((t: { id: unknown; strength: unknown }) => ({ id: t.id, strength: t.strength })), start: D.civStart[k] >= 1e8 ? null : G.HistoryDate.ceil(D.civStart[k]),
                ages: ages(D.civAges[k]), stageNames: D.stageNamesOf ? D.stageNamesOf(k) : (D.STAGE_NAME[type] || D.GENERIC), titles: D.titlesOf(lib, type), hx: hr ? R.cx[hr] : 0, hy: hr ? R.cy[hr] : 0, cradle: D.cradles.findIndex((cr: { civ: number; ancient: number }) => cr.civ === k && cr.ancient < 0) };
        });
        const ancient = D.ancient.map((a: any, i: any) => ({ name: a.name, species: a.species, short: a.short, type: a.type, typeLabel: a.typeLabel, lib: a.lib, libId: a.libObj.id, traits: (a.libObj.traits || []).map((t: any) => ({ id: t.id, strength: t.strength })), fall: G.HistoryDate.ceil(a.fall), cradle: a.cradle, successor: a.successor,
            ages: ages(a.ages), stageNames: D.STAGE_NAME[a.type] || D.GENERIC, titles: a.titles, color: hsl(28 + i * 71, 0.42, 0.5), zone: a.zone.length }));
        const cradles = D.cradles.map((cr: any) => ({ name: cr.name, river: cr.river, x: cr.x, y: cr.y, region: cr.region, civ: cr.civ, ancient: cr.ancient, valley: cr.valley, score: +cr.score.toFixed(3), year: G.HistoryDate.ceil(D.Y[NN + cr.region]) }));
        const religions = (end.religions || Cv.religions).map((r: any, f: any) => { const o = r.origin !== undefined ? r.origin : D.relOrigin[f]; return Object.assign({}, r, { founded: r.founded !== undefined ? r.founded : G.HistoryDate.ceil(D.relFounded[f]), x: o ? R.cx[o] : 0, y: o ? R.cy[o] : 0 }); });
        // 每个区块现在属于哪国哪省（与现在的地图同源）
        const country = new Int16Array(NN).fill(-1), prov = new Int16Array(NN).fill(-1), civNow = new Int16Array(NN).fill(-1), relNow = new Int16Array(NN).fill(-1);
        for (let r = 1; r < NN; r++) {
            const p = end.owner[r];
            if (p >= 0) {
                country[r] = end.countryOfP[p];
                const v = end.prov[r];
                prov[r] = end.regionProvince ? end.regionProvince[r] : v >= 0 ? end.provIdx[v] : -1;
            }
            civNow[r] = end.cult[r];
            relNow[r] = end.rel[r];
        }
        const data = {
            version: VERSION, calendar: { yearDays: world.cfg.yearDays, dayHours: world.cfg.day }, military: Pol.military, W: h.W, H: h.H, nR: R.nR, regionOf, E: D.E, maxStage: D.maxStage,
            Y: dates(D.Y), civ: civNow, ancientOf: D.ancientOf, ancientEnd: dates(D.ancientEnd),
            rel: relNow, relPrev: D.relPrev, country, prov,
            cx: R.cx, cy: R.cy, weight: R.weight, area: R.area, newW: R.newW, finalStage: D.finalStage, landComp: R.landComp,
            ideas: D.IDEAS.map((I: { id: string; name: string; s: number; desc: string; arcane?: boolean; cause?: string; opt?: boolean; mil?: boolean }, k: number) => ({ id: I.id, name: I.name, s: I.s, desc: I.desc, ...(I.arcane && {arcane:true,cause:I.cause}), opt: !!I.opt, mil: !!I.mil, born: D.ideaBorn[k] < 1e8 ? G.HistoryDate.ceil(D.ideaBorn[k]) : null, origins: D.ideaOrigins[k].filter((r: number) => D.ideaA[k * NN + r] < 1e8).map((r: number) => [R.cx[r], R.cy[r], r]) })), ideaA: Float64Array.from(D.ideaA, (v: number) => v >= 1e8 ? 1e9 : v),
            civs, ancient, cradles, religions, events: events.map(G.HistoryDate.event), eraStep: D.eraStep, eraAt: D.eraAt, eraNames: D.ERA_NAME,
            outline: O, regionF, landF, shoreRegions: Int32Array.from(shoreRegions), FW, FH,
            church: church ? church.faiths : null, dejure: Hc.dejure || null, polities: G.AdminSys.currentPolities(Pol.polities,poi.countries,D.E), alliances: Pol.alliances || [], forts: Pol.forts, holyWars: Pol.holyWars, own: Pol.own, cultLog: Pol.cultLog, relLog: Pol.relLog, provinces: Pol.provinces, provLog: Pol.provLog, unrest: Pol.unrest, human: Pol.human, Rkm: h.R, EMPN: Pol.EMPN, T0: Pol.T0,
            cities: C.cities, cityPop: C.popF || C.pop, popStep: C.popF ? C.popStepF : C.popStep, popN: C.popF ? C.popNF : C.popN, regionPop: C.popF ? C.regionPopF : C.regionPop, /* 面板曲线用 10 年一档的细采样 */ pasture: R.pasture, popTotal: h.popTotal, roads: C.roads, lanes: C.lanes || [], plagues: C.plagues, tiers: C.tiers,
            unresolvedWorks, wonders: poi.wonders || [], works: poi.works || [], naturals: poi.naturals || [], wonderLists: poi.wonderLists || [],
            stats: { domesticRoads: Hc.roadFix || null, alliances: (Pol.alliances || []).length, regions: R.nR, edges: R.edges.length, core: Hc.ms, polity: Pol.stats, cities: C.cities.length, lost: C.cities.filter((c: any) => c.lost).length, roads: C.roads.length, ms: Date.now() - t0 }
        };
        return data;
    }
    G.History = { run, core, alignCapitals, VERSION };
})(typeof self !== 'undefined' ? self : this);
