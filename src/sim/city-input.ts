/* 城市生成器的世界输入适配器（只读）。
 * 从世界 Worker 已有的高程、海湖水面、河流、道路、气候与人文数据截取城市窗口，
 * 投影到以城市为原点的局部米坐标（x 向东、y 向南），输出 town-input-v1。
 * 不修改世界的任何字段；格下的河曲与无路城市的出入口由城市生成器推导，并写入 derived 说明。 */
(function (G: any) {
    'use strict';
    const M = Math;
    const wrapD = (d: number, W: number): number => d - M.round(d / W) * W;
    const clamp = (x: number, lo: number, hi: number): number => M.max(lo, M.min(hi, x));
    const clamp01 = (x: number): number => clamp(x, 0, 1);
    // 每平方千米的建成区人口（含院落与菜园的毛密度），只用来定窗口大小
    const DENSITY: Record<string, number> = { preindustrial: 11000, industrial: 15000 };
    function riverWidth(q: number): number { q = M.max(1, q); return M.max(5, q < 20000 ? 2.1 * M.sqrt(q) : 297 * M.pow(q / 20000, 0.3)); }
    function briefWonder(w: any, worldSeed: number) {
        if (!w) return null;
        return {
            worldSeed, id: w.id, proto: w.proto, base: w.base, name: w.name, nick: w.nick || '', form: w.form || '', core: w.core || '',
            bp: w.bp || G.DataWonders?.PROTO_BY_ID[w.proto]?.bp, bpOpt: w.bpOpt || null, cityForm: w.cityForm || null,
            mat: w.mat || '', now: w.now || 'whole', culture: w.culture || 'auto',
            size: w.size || { w: 100, d: 100, h: 30 },
            builder: w.builder ? { country: w.builder.country || '', ruler: w.builder.ruler || '', architect: w.builder.architect || null } : null,
            traits: (w.traits || []).map((t: any) => typeof t === 'string' ? { id: t } : { id: t.id, name: t.name, cat: t.cat, mat: t.mat || null }),
            start: w.start, done: w.done, prestige: w.prestige || 70, labor: w.labor || 0,
            x: w.x, y: w.y, legend: w.legend || '', log: (w.log || []).slice(0, 12)
        };
    }
    function collectCityPois(Cv: any, idx: number, worldSeed: number, year?:number) {
        const wonders: NonNullable<ReturnType<typeof briefWonder>>[] = [], microWorks: {id:string;proto:string;name:string;now:string}[] = [];
        let wonderCity: any = null;
        if (idx >= 0 && idx < 900000) {
            for (const w of Cv.wonders || []) {
                if (w.city !== idx || w.host?.kind === 'wild') continue;
                if(year!==undefined && year<w.start)continue;
                const bw = briefWonder(w, worldSeed);
                if(!bw)continue;
                bw.now=datedState(w,year,bw.now,{fix:'whole',rediscover:'ruin'},'unfinished');
                wonders.push(bw);
                if (w.base === 'city' && w.cityForm) {
                    wonderCity = { id: w.id, proto: w.proto, name: w.name, kind: w.cityForm.kind || 'planned', nick: w.cityForm.nick || w.form || '奇观城', now: bw.now };
                }
            }
            for (const wk of Cv.works || []) {
                if (wk.geom === 'micro' && wk.city === idx) {
                    microWorks.push({ id: wk.id, proto: wk.proto, name: wk.name, now: wk.now || 'active' });
                }
            }
        }
        const sig = [wonderCity && `${wonderCity.id}:${wonderCity.kind}`,
            ...wonders.map(w => `${w.id}:${w.now}:${w.size.w}x${w.size.d}:${w.bp}`), ...microWorks.map(m => m.id)].filter(Boolean).join('|');
        return { wonders, wonderCity, microWorks, wonderSig: sig };
    }
    // 独立圣域使用同一张地形输入，不生成城镇人口或自动城门。
    function buildWonder(world: any, R: CityRender, wonderId: string, year: number | undefined, worldKey: string) {
        const { Cv, Hc } = world;
        const w = (Cv.wonders || []).find((x: { id: string }) => x.id === wonderId);
        if (!w) return null;
        // 若该奇观挂靠在现世城市且非野外圣域，优先直接由城市构建
        if (w.proto !== 'fort-sea' && w.city >= 0 && Cv.cities?.[w.city]?.pop > 0 && w.host?.kind !== 'wild') {
            return build(world, R, w.city, worldKey, year);
        }
        const D = Hc && Hc.D, Pol = Hc && Hc.Pol;
        const yr = year === undefined || year === null || !Number.isFinite(year) ? (D ? D.E : 0) : M.max(0, M.min(D ? D.E : year, year));
        let culture = -1, religion = -1, owner = -1;
        if (Pol && w.r >= 0) {
            const get = (log: any, region: any, key: any) => {
                if (!log || !log.off || region >= log.off.length - 1) return -1;
                let v = -1;
                for (let k = log.off[region]; k < log.off[region + 1]; k++) { if (log.year[k] > yr) break; v = log[key][k]; }
                return v;
            };
            culture = get(Pol.cultLog, w.r, 'val');
            religion = get(Pol.relLog, w.r, 'val');
            owner = get(Pol.own, w.r, 'owner');
        }
        const founder = Pol?.polities?.[w.builder?.q ?? w.builder?.p];
        if (founder?.civ >= 0) culture = founder.civ;
        const libObj = Cv.hist?.civLib?.[culture] ?? null;
        const pol = owner >= 0 && Pol && Pol.polities[owner] ? Pol.polities[owner] : null;
        const country = owner >= 0 ? (Cv.countries || []).findIndex((k: any) => k?.fromHistory === owner) : -1;
        // 城外奇观圣域：不冒充堡垒，以极少量远郊朝圣聚落衬托自然地貌与宏伟奇观主体
        const proto = G.DataWonders.PROTO_BY_ID[w.proto];
        if (!proto) return null;
        const radius = proto.compoundRadius;
        const roads = roadsAt(world, year);
        const distToRoadKm = nearestRoadKm(world, w.x, w.y, roads);
        const siteState = datedState(w, yr, w.now || 'whole', { fix: 'whole', rediscover: 'ruin' }, 'unfinished', Number.isFinite(year));
        const roadPolicy = proto.roadPolicy === 'water' ? 'water' : siteState === 'lost' ? 'none' : siteState === 'ruin'
            ? (distToRoadKm > 35 ? 'none' : 'trail') : proto.roadPolicy;
        const c = {
            name: w.name, x: w.x, y: w.y, pop: 0, tier: 'site', type: 'site',
            lib: libObj ? libObj.id : '', civ: culture, rel: religion, country, countryName: (pol && pol.short) || (w.builder && w.builder.country) || ''
        };
        const wid = String(wonderId), num = [...wid].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 13) % 900000;
        const half = clamp(M.round(radius * 3.1), 720, 1150);
        let locks: { drop: number; entryHeading: number; upstreamWidth: number; downstreamWidth: number } | undefined;
        if (proto.host.includes('wildRapids')) {
            // 重投影或快照浮点往返后优先按严格距离命中建造时的下泄边；若略微偏移则按 upstream 回溯同河段；
            // 若因地形编辑导致原急流边已不复存在，则降级为常规河岸奇观圣域，避免实景整页失败。
            const rv = world.Hy?.riversView || world.Hy?.rivers;
            let matchedV = -1;
            let reach: ReturnType<typeof G.HistoryWonders.rapidAt> = null;
            const trySegment = (tol: number) => {
                const seg = G.NaturalWonders?.nearestRiverSegment?.(world, w.x, w.y, tol);
                if (!seg) return;
                const candV = seg.segmentEnd / 7;
                const candReach = G.HistoryWonders?.rapidAt?.(world, candV);
                if (candReach && (w.host?.ref == null || candReach.upstream === w.host.ref)) {
                    matchedV = candV;
                    reach = candReach;
                }
            };
            trySegment(.001);
            if (!reach) trySegment(.08);
            if (!reach && rv?.offs && rv.cells && w.host?.ref != null) {
                for (let k = 0; k + 1 < rv.offs.length && !reach; k++) {
                    for (let v = rv.offs[k] + 1; v < rv.offs[k + 1]; v++) {
                        if (rv.cells[v - 1] !== w.host.ref) continue;
                        const candReach = G.HistoryWonders?.rapidAt?.(world, v);
                        if (candReach && candReach.upstream === w.host.ref) {
                            matchedV = v;
                            reach = candReach;
                            break;
                        }
                    }
                }
            }
            if (reach && matchedV >= 1 && rv?.pts) {
                const { pts, widths } = rv;
                const widthAt = (i: number): number => widths?.[i] || riverWidth(pts[7 * i + 2]);
                // 只将河床坡降折算到实景窗口，不能把两格间数十公里的全部落差压在船闸上。
                locks = { drop: M.min(reach.fall, reach.grade * (2 * half / 1000)), entryHeading: reach.heading,
                    upstreamWidth: widthAt(matchedV - 1), downstreamWidth: widthAt(matchedV) };
            }
        }
        const skipDerivedGates = roadPolicy === 'none' || roadPolicy === 'water';
        const input = buildAt(world, R, c, { worldKey, cityIndex: 2000000 + num, roads: skipDerivedGates ? {} : roads,
            year: Number.isFinite(year) ? yr : 'present', libObj, half, terrestrial: roadPolicy !== 'water', siteRoadKm: 25 });
        if (!input) return null;
        const bw = { ...briefWonder(w, world.cfg.seed), now: siteState };
        input.roads = selectSiteRoads(input, skipDerivedGates ? 0 : 2);
        const approach = locks ?? { entryHeading: approachHeading(input.roads[0], half,
            roadPolicy === 'water' ? coastHeading(world, w.x, w.y, M.PI / 2) : M.PI / 2) };
        input.city.wonderSite = { ...bw, roadPolicy, compoundRadius: radius,
            skipDerivedGates, distToRoadKm, ...approach };
        input.city.wonders = [bw];
        input.city.wonderCity = null;
        input.city.microWorks = [];
        input.city.wonderSig = `v2:site:${w.id}:${siteState}:${roadPolicy}:${radius}`;
        if (locks) {
            input.city.wonderSig += `|${locks.entryHeading}|${locks.drop}|${locks.upstreamWidth}|${locks.downstreamWidth}`;
            input.derived.push(`「${w.name}」位于急流河段，按上下游河床坡降估算，实景内落差约 ${locks.drop.toFixed(1)} 米。`);
        } else input.derived.push(`奇观圣域「${w.name}」（${w.form || '奇观'}）：细化世界地形后，在自然台地或岸边选址。`);
        return input;
    }
    // Clip the genuine short arc, never the chord between separately wrapped endpoints.
    function localSegment(ax: number, ay: number, bx: number, by: number, W: number, x: number, y: number, sx: number, sy: number): [number, number, number, number] {
        const dx = wrapD(bx - ax, W), left = wrapD(ax - x + dx / 2, W) - dx / 2;
        return [left * sx, (ay - y) * sy, (left + dx) * sx, (by - y) * sy];
    }
    function segmentProjection(ax: number, ay: number, bx: number, by: number): [number, number] {
        const dx = bx - ax, dy = by - ay, den = dx * dx + dy * dy;
        const t = den ? clamp01(-(ax * dx + ay * dy) / den) : 0;
        return [ax + t * dx, ay + t * dy];
    }
    type LocalRoads = Record<string, Float32Array[]>;
    interface RoadWorld {
        Cv: { roads: LocalRoads };
        Hc?: { D?: { E: number }; C?: {
            roads?: { year: number; imp: string; lines: Float32Array[]; sa: number; sb: number }[];
            cities: { idx: number; ruined?: number | null }[];
        } };
    }
    // 保留城址投影后的同一条线，历史视图只按竣工时间筛选，不回写史料。
    const projectedLines = new WeakMap<object, Map<Float32Array, Float32Array>>();
    function roadsAt(world: RoadWorld, year?: number): LocalRoads {
        const { Cv, Hc } = world;
        if (year === undefined || !Number.isFinite(year) || !Hc?.C?.roads || year >= (Hc.D?.E ?? Infinity))
            return Cv.roads || {};
        const lines = projectedLines.get(Cv);
        const closed = new Set<number>();
        for (const city of Hc.C.cities) {
            if (city.idx >= 0 && city.ruined != null && city.ruined <= year) closed.add(city.idx);
        }
        const roads: LocalRoads = {};
        for (const road of Hc.C.roads) if (road.year <= year && !closed.has(road.sa) && !closed.has(road.sb)) {
            const group = roads[road.imp] ??= [];
            for (const line of road.lines) group.push(lines?.get(line) ?? line);
        }
        return roads;
    }
    function nearestRoadKm(world: any, x: number, y: number, roads: LocalRoads = world.Cv.roads || {}) {
        const { W, H } = world.P, radius = world.cfg?.radius || 6371;
        const sx = 2 * M.PI * radius / W * M.max(0.05, M.cos((0.5 - y / H) * M.PI));
        const sy = M.PI * radius / H;
        let best = Infinity;
        for (const cls of ['trunk', 'regional', 'local']) for (const line of roads[cls] || []) {
            if (!line) continue;
            for (let i = 2; i + 1 < line.length; i += 2) {
                const [px, py] = segmentProjection(...localSegment(line[i - 2], line[i - 1], line[i], line[i + 1], W, x, y, sx, sy));
                best = M.min(best, px * px + py * py);
            }
        }
        return M.sqrt(best);
    }
    function selectSiteRoads(input: any, count: any) {
        if (!count) return [];
        const near = input.roads.map((road: any) => {
            let d = Infinity, crossing = false;
            for (let i = 2; i < road.pts.length; i += 2) {
                const [a, b, c, e] = road.pts.subarray(i - 2, i + 2);
                const [x, y] = segmentProjection(a, b, c, e);
                d = M.min(d, M.hypot(x, y));
                crossing ||= segBox(a, b, c, e, input.frame.half);
            }
            return { road, d, crossing };
        }).filter((x: any) => x.crossing || x.d <= 25000);
        near.sort((a: any, b: any) => Number(b.crossing) - Number(a.crossing) || a.d - b.d);
        return near.slice(0, count).map((x: any) => x.road);
    }
    function approachHeading(road: any, half: any, fallback: any) {
        if (!road) return fallback;
        const pts = road.pts, fx = M.cos(fallback), fy = M.sin(fallback);
        let best = null, score = -Infinity;
        for (let i = 2; i < pts.length; i += 2) {
            const a = pts[i - 2], b = pts[i - 1], c = pts[i], d = pts[i + 1];
            const clip = clipSegment(a, b, c, d, half);
            const ends = clip ? clip.map(t => [a + (c - a) * t, b + (d - b) * t]) : [segmentProjection(a, b, c, d)];
            for (const [x, y] of ends) {
                const r = M.hypot(x, y);
                if (r < 1) continue;
                const boundary = M.max(M.abs(x), M.abs(y)) >= half - 0.01;
                const rank = (boundary ? 2 : 0) + (x * fx + y * fy) / r - (boundary ? 0 : r / 25000);
                if (rank > score) { score = rank; best = [x, y]; }
            }
        }
        return best ? M.atan2(best[1], best[0]) : fallback;
    }
    function coastHeading(world: any, x: any, y: any, fallback: any) {
        const { W, H, elev } = world.P, { lake } = world.Hy;
        const ix = M.floor(x), iy = clamp(M.floor(y), 0, H - 1);
        let best = Infinity, heading = fallback;
        const sea = (i: any, j: any) => {
            const k = j * W + ((i % W) + W) % W;
            return elev[k] <= 0 && !lake?.[k];
        };
        for (let j = M.max(0, iy - 12); j <= M.min(H - 1, iy + 12); j++) for (let i = ix - 12; i <= ix + 12; i++) {
            if (sea(i, j)) continue;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (j + dy < 0 || j + dy >= H || !sea(i + dx, j + dy)) continue;
                const d = (i + 0.5 + dx / 2 - x) ** 2 + (j + 0.5 + dy / 2 - y) ** 2;
                if (d < best) { best = d; heading = M.atan2(dy, dx); }
            }
        }
        return heading;
    }
    function datedState(seg: any, year: any, current: any, aliases: any, initial: any, historical = Number.isFinite(year)) {
        if (!historical) return current;
        let state = null;
        for (const [at, event] of seg.log || []) {
            if (at > year) break;
            if (event !== 'superseded') state = aliases[event] || event;
        }
        return state || (year < (seg.done ?? Infinity) ? initial : current);
    }
    function buildWork(world: any, R: any, workId: any, segIndex: any, year: any, worldKey: any) {
        const work = world?.Cv?.works?.find((w: any) => w.id === workId);
        const proto = work && G.DataWorks.BY_ID[work.proto];
        if (!proto) return null;
        const segs = work.segs || [];
        let idx = clamp(Number.isFinite(segIndex) ? M.trunc(segIndex) : 0, 0, M.max(0, segs.length - 1));
        if (Number.isFinite(year) && segs[idx]?.start > year) {
            const started = segs.map((s: any, i: any) => ({ s, i })).filter((o: any) => o.s.start <= year)
                .sort((a: any, b: any) => M.abs(a.i - idx) - M.abs(b.i - idx));
            if (started.length) idx = started[0].i;
        }
        const seg = segs[idx], { W, H } = world.P;
        let { x, y, heading, geom, mouth } = G.DataWorks.siteAnchor(work, seg, W, H);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        let junction;
        if (mouth) {
            const rv = world.Hy?.riversView || world.Hy?.rivers, i = mouth.vertex;
            if (rv?.offs && rv.pts && mouth.river >= 0 && mouth.river + 1 < rv.offs.length) {
                const a = M.max(rv.offs[mouth.river], i - 1), b = M.min(rv.offs[mouth.river + 1] - 1, i + 1);
                if (a >= 0 && b * 7 + 1 < rv.pts.length && i >= 0 && i * 7 + 2 < rv.pts.length) {
                    const sx = M.max(.05, M.cos((.5 - y / H) * M.PI));
                    const dx = rv.pts[7 * b] - rv.pts[7 * a];
                    junction = { angle: M.atan2(rv.pts[7 * b + 1] - rv.pts[7 * a + 1], (dx - M.round(dx / W) * W) * sx), width: riverWidth(rv.pts[7 * i + 2]) };
                }
            }
        }
        const riverWork = ['work-dam', 'work-bridge', 'work-levee', 'work-irrigation'].includes(work.proto);
        const coastWork = ['work-seawall', 'work-polder', 'work-coast-defense', 'work-breakwater'].includes(work.proto);
        const river = riverWork ? G.NaturalWonders.nearestRiverSegment(world, x, y, 240) : null;
        // 宽河桥址必须同时容纳两岸、桥台和进出城的接坡。
        const riverW = river ? riverWidth(river.q) : 0;
        const half = work.proto === 'work-bridge' ? M.max(proto.siteHalf, M.ceil(1.25 * riverW)) : proto.siteHalf;
        // 每段工程由当时的兴建者定形。无政权记录的地方工程沿用受益城市的文化。
        const owner = seg?.builder?.q ?? seg?.builder?.p;
        const polity = world.Hc?.Pol?.polities?.[owner];
        const host = world.Cv.cities?.[work.city] ?? world.Cv.cities?.[seg?.cities?.[0]];
        const civ = polity?.civ >= 0 ? polity.civ : host?.civ ?? -1;
        const libObj = world.Cv.hist?.civLib?.[civ];
        const c = { name: work.name, x, y, pop: 0, tier: 'site', type: 'site', civ, rel: -1, country: -1,
            lib: libObj?.id ?? host?.lib, countryName: seg?.builder?.country || '' };
        const num = [...String(work.id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 19) % 900000;
        const input = buildAt(world, R, c, { worldKey, libObj, cityIndex: 3000000 + num, roads: proto.roadMode === 'none' ? {} : roadsAt(world, year),
            half, valley: work.proto === 'work-dam' ? river : null,
            tidalFarm: work.proto==='work-polder', terrestrial: !coastWork && !['work-isthmus-canal','work-causeway'].includes(work.proto), siteRoadKm: 25, year: Number.isFinite(year) ? year : 'present' });
        if (!input) return null;
        if (riverWork) heading = river?.localHeading ?? (input.region.gx || input.region.gy ? M.atan2(-input.region.gy, -input.region.gx) : M.PI / 2);
        else if (coastWork) heading = coastHeading(world, x, y, heading);
        else if (work.proto === 'work-tunnel') heading = approachHeading(selectSiteRoads(input, 1)[0], proto.siteHalf, heading);
        const now = G.DataWorks.stateAt(seg || work, year);
        input.city.workSite = { id: work.id, proto: work.proto, cat: work.cat || proto.cat, name: work.name, geom,
            style: work.style || proto.style, siteMode: proto.siteMode, roadMode: proto.roadMode,
            skipDerivedGates: proto.roadMode === 'none', now, segIndex: idx, segCount: segs.length,
            segsMeta: segs.map((s: any) => ({ id: s.id, start: s.start, done: s.done ?? null, country: s.builder?.country || '', now: G.DataWorks.stateAt(s, year) })),
            heading, riverW, junction,
            lenKm: work.lenKm || 0, areaKm2: work.areaKm2 || 0, locks: work.locks || 0,
            effect: G.DataWorks.effects(proto, now, seg), cities: seg?.cities || [],
            builder: { country: seg?.builder?.country || '', ruler: seg?.builder?.ruler || '' }, start: seg?.start ?? 0,
            done: seg?.done ?? null, legend: work.legend || '', x, y };
        input.roads = selectSiteRoads(input, proto.roadMode === 'none' ? 0 : proto.roadMode === 'corridor' ? 2 : 1);
        return input;
    }
    function buildNatural(world: any, R: any, naturalId: any, worldKey: any) {
        const nat = world?.Cv?.naturals?.find((n: any) => n.id === naturalId);
        return naturalInput(world, R, nat, worldKey);
    }
    function naturalInput(world: any, R: CityRender, nat: any, worldKey: string) {
        const proto = nat && G.DataNaturals.BY_ID[nat.proto];
        if (!proto?.hasSiteView || !Number.isFinite(nat.x) || !Number.isFinite(nat.y)) return null;
        const cities = world.Cv?.cities || [];
        const host = cities[nat.city] ?? cities[nat.cities?.[0]];
        const c = { name: nat.name, x: nat.x, y: nat.y, pop: 0, tier: 'site', type: 'site',
            lib: host?.lib, civ: host?.civ ?? -1, rel: nat.holyRel ?? -1, country: host?.country ?? -1 };
        const num = [...String(nat.id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 23) % 900000;
        const waterOnly = ['nat-smokers','magic-tortoise','magic-tidewall','nat-reef', 'nat-strait', 'magic-maelstrom', 'magic-storm'].includes(nat.proto) ||
            ['magic-hub','magic-isle'].includes(nat.proto) && nat.metrics?.elev <= 0;
        const town = nat.proto === 'nat-oasis' && cities[nat.city];
        const dx = town ? town.x - nat.x : 0;
        const cityHeading = town ? M.atan2(town.y - nat.y, dx - M.round(dx / world.P.W) * world.P.W) : null;
        const roadPolicy = !proto.kit && proto.siteMode !== 'magic-ground' && !waterOnly && (proto.defaultRoadPolicy === 'trail' || nat.holyRel >= 0 || nearestRoadKm(world, nat.x, nat.y) <= 25) ? 'trail' : 'none';
        const input = buildAt(world, R, c, { worldKey, cityIndex: 4000000 + num,
            roads: roadPolicy === 'none' ? {} : world.Cv.roads, terrestrial: !waterOnly && nat.proto!=='nat-delta', half: proto.siteHalf * (nat.proto === 'nat-smokers' ? 2 : proto.kit ? 1.5 : 1), siteRoadKm: 25,
            valley:['nat-canyon','nat-waterfall','magic-fall'].includes(nat.proto) ?
                G.NaturalWonders.nearestRiverSegment(world,nat.x,nat.y,2) : null });
        if (!input) return null;
        const m = nat.metrics || {}, g = nat.geoMeta || {}, finite = (v: number, fallback = 0) => Number.isFinite(v) ? v : fallback;
        input.city.naturalSite = { worldSeed: world.cfg.seed, id: nat.id, proto: nat.proto, cat: nat.cat || proto.cat, name: nat.name, col: nat.col || proto.col,
            siteMode: proto.siteMode, siteHalf:proto.siteHalf, cityHeading, roadPolicy, skipDerivedGates: roadPolicy === 'none',
            metrics: { elev: finite(m.elev), drop: finite(m.drop), q: finite(m.q), areaKm2: finite(m.areaKm2), isIce: !!m.isIce },
            geoMeta: { banks: g.banks, heading: finite(g.heading, M.atan2(-input.region.gy, -input.region.gx)),
                seaHeading: coastHeading(world, nat.x, nat.y, finite(g.heading)), widthM: finite(g.widthM, 60),
                reliefM: finite(g.reliefM, finite(m.drop, finite(m.relief))), isIce: !!(g.isIce ?? m.isIce), hasHolyShrine: !!(g.hasHolyShrine ?? (nat.holyRel >= 0)) },
            holyRel: nat.holyRel ?? -1, holyName: nat.holyName || '', prestige: nat.prestige || proto.prestige,
            impact: nat.impact, cities: nat.cities, text: nat.text || '', legend: nat.legend || '', x: nat.x, y: nat.y };
        if(nat.proto==='magic-hub' && world.M?.ley && world.M?.nodes){
            const {W,H}=world.P, angles=[];
            const cos=M.max(.18,M.sin(M.PI*nat.y/H));
            for(const edge of world.M.ley) {
                if(edge.a!==m.node && edge.b!==m.node)continue;
                const other=world.M.nodes[edge.a===m.node?edge.b:edge.a];
                if(!other)continue;
                const dx=other.x-nat.x;
                angles.push(M.atan2(other.y-nat.y,(dx-M.round(dx/W)*W)*cos));
            }
            input.city.naturalSite.leyAngles=angles;
        }
        input.roads = selectSiteRoads(input, roadPolicy === 'none' ? 0 : 1);
        return input;
    }
    function buildHeritage(world: any, R: CityRender, id: number | string, worldKey: string) {
        const { Cv, Hc } = world;
        const record = (Cv.heritage || []).find((o: { id?: number | string }) => o?.id === id);
        if (!record || record.city >= 0) return null;
        const site: { id: number | string; name: unknown; kind: unknown; text: unknown; year: unknown; proto?: string; roadPolicy?: string; [k: string]: unknown } = { id, name: record.name, kind: record.kind, text: record.text, year: record.year };
        if (record.kind === 'mountain') {
            const input = naturalInput(world, R, {
                ...record, id: 'heritage-' + id, proto: 'nat-summit', metrics: { elev: record.elev },
                holyRel: record.rel, holyName: Cv.religions?.[record.rel]?.name
            }, worldKey);
            if (!input) return null;
            input.city.heritage = site;
            return input;
        }
        const old = Hc?.C?.cities?.[record.historicCity];
        const lost = old?.lost && Number.isFinite(old.ruined);
        const lib = lost ? Hc?.D?.ancient?.[old.ancient]?.libObj : null;
        const hx = old?.x ?? record.x, hy = old?.y ?? record.y;
        if (!Number.isFinite(hx) || !Number.isFinite(hy)) return null;
        const c: { name: unknown; x: number; y: number; pop: number; tier: string; type: string; lib: unknown; civ: number; rel: number; country: number; capital?: number } = {
            name: record.name, x: hx, y: hy,
            pop: lost ? old.peakPop : 0, tier: lost ? old.tier : 'site', type: lost ? old.type : 'site',
            lib: lib?.id, civ: -1, rel: record.rel ?? -1, country: -1
        };
        if (record.wasCapital) c.capital = 0;
        const input = buildAt(world, R, c, {
            worldKey, cityIndex: 5000000 + (lost ? record.historicCity : 1000000 + Number(id)),
            libObj: lib, roads: lost ? {} : Cv.roads, terrestrial: true, half: lost ? undefined : 850,
            year: lost ? old.ruined : 'present'
        });
        if (!input) return null;
        if (lost) {
            const endYear = Hc?.D?.E ?? world.cfg?.endYear ?? old.ruined;
            const years = Math.max(0, Math.floor(endYear - old.ruined));
            Object.assign(site, { years, wasCapital: record.wasCapital, cause: old.cause,
                decay: 1 - Math.exp(-years / 720), ruined: old.ruined, founded: old.founded });
            input.city.era = old.ruined < 3500 ? 'ancient' : old.ruined < 4450 ? 'medieval' : 'preindustrial';
        } else {
            site.proto = 'heritage-' + record.kind;
            site.roadPolicy = 'trail';
            input.roads = selectSiteRoads(input, 1);
        }
        input.city.heritage = site;
        return input;
    }
    interface CityPopulationSeries {
        E: number;
        cities: readonly { idx: number; founded: number; ruined?: number | null }[];
        popF: ArrayLike<number>;
        popNF: number;
        popStepF: number;
    }
    interface TownPopulation {
        population: number;
        housingHistory?: { recent: number; prior: number; age: number };
        wallHistory?: { medieval: number; preindustrial: number };
    }
    // 编年表按历史城号分行。旧城、增建的治所等会使行号和现世聚落号错开。
    function historyRow(cities: readonly { idx?: number }[] | undefined, idx: number) {
        if (!cities || idx < 0) return -1;
        if (cities[idx]?.idx === idx) return idx;
        return cities.findIndex(city => city.idx === idx);
    }
    function townPopulation(series: CityPopulationSeries | undefined, row: number, now: number, year?: number): TownPopulation | undefined {
        if (!series?.popF) return;
        const { cities, E, popF, popNF: count, popStepF: step } = series;
        if (!Number.isFinite(E) || !(step > 0) || count !== M.ceil(E / step) + 1) return;
        const record = cities[row];
        if (!record || !Number.isFinite(record.founded) || (row + 1) * count > popF.length) return;
        const historical = year !== undefined && Number.isFinite(year);
        const at = historical ? clamp(year, 0, E) : E;
        if (at < record.founded || (record.ruined != null && at >= record.ruined))
            return historical ? { population: 0 } : undefined;
        // 末档可能不足十年。只用当时已发生的采样，不把未来的繁荣或灾变插入当年。
        const last = at === E ? count - 1 : M.floor(at / step);
        const start = M.max(record.founded, at - 60);
        const read = (j: number) => M.round(popF[row * count + j]);
        if (M.min(E, last * step) < record.founded) return historical ? { population: 0 } : undefined;
        const population = historical ? read(last) : M.round(now);
        if (!Number.isFinite(population)) return;
        if (population <= 0) return { population: 0 };
        const age = M.floor(at - record.founded);
        let recent = population;
        for (let j = last; j >= 0 && M.min(E, j * step) >= start; j--) {
            const sample = read(j);
            if (Number.isFinite(sample)) recent = M.max(recent, sample);
        }
        const priorIndex = M.round((at - 25) / step);
        const prior = age >= 25 && priorIndex * step >= record.founded ? read(priorIndex) : population;
        // 取换代前最后一次人口普查。后世扩建的新镇不能凭现有人口追溯出一道旧城墙。
        const before = (boundary: number) => {
            const j = M.ceil(boundary / step) - 1;
            if (at < boundary || j * step < record.founded) return 0;
            const n = read(j);
            return Number.isFinite(n) ? n : 0;
        };
        return {
            population,
            housingHistory: { recent, prior: Number.isFinite(prior) ? prior : population, age },
            wallHistory: { medieval: before(4450), preindustrial: before(4780) }
        };
    }
    type CityRender = { sampleElev(x: number, y: number, scale: number, detail: number): number } | null;
    function build(world: any, R: CityRender, idx: number, worldKey: string, year?: number) {
        const c = world.Cv.cities[idx];
        if (!c)
            return null;
        const { C, Pol, D } = world.Hc || {};
        const row = historyRow(C?.cities, idx);
        const endYear = D?.E ?? C?.E;
        const queryYear = year !== undefined && Number.isFinite(year) ? Math.max(0, year) : year;
        const census = townPopulation(C, row, c.pop, queryYear);
        const region = C?.cities?.[row]?.r;
        const historical = queryYear !== undefined && Number.isFinite(queryYear) && queryYear < endYear
            && region > 0 && Pol?.own?.off && Pol.polities;
        const date = (census || C?.roads || historical || world.Geo?.geoV >= 2) && Number.isFinite(queryYear) ? queryYear : 'present';
        const input = buildAt(world, R, c, { worldKey, cityIndex: idx, roads: roadsAt(world, queryYear), year: date, ...census });
        if (!input || !historical) return input;

        // 现世国家表已剔除灭亡政权，不能拿历史国家号在其中取名或套用终年的都城规制。
        const { district, rowAt, exists } = G.HistoryQuery;
        const { polity, province } = district(Pol, region, queryYear);
        const q = polity && Pol.polities[polity.id];
        const city = input.city;
        city.country = polity?.name ?? '';
        city.capital = rowAt(q?.caps, queryYear)?.[1] === row;
        city.realm = null;
        if (q?.gov) {
            let pop = 0, imperial = false;
            for (let i = 0; i < q.pops?.length && q.pops[i] <= queryYear; i += 2) pop = q.pops[i + 1];
            for (let i = 0; i < q.emp?.length && q.emp[i] <= queryYear; i += 2) imperial = queryYear < (q.emp[i + 1] ?? Infinity);
            city.realm = { government: G.AdminSys.mapClassAt(q, queryYear), formLabel: polity.government, imperial, pop };
        }
        // 省治记到区，区内取当年在世且人口最多的城，与历史地图一致。
        const popSlot = Math.max(0, Math.min(C.popNF - 1, M.floor(queryYear / C.popStepF)));
        city.seat = !!q && !!census && rowAt(Pol.provinces?.[province]?.seats, queryYear)?.[1] === region && city.population > 0
            && !C.cities.some((other: { r: number }, i: number) => {
                if (i === row || other.r !== region || !exists(other, queryYear)) return false;
                const n = C.popF[i * C.popNF + popSlot];
                return n > city.population || (n === city.population && i < row);
            });
        return input;
    }
    /* 关塞：与城市同一个城市生成器。驻守中的关塞按驻军人数生成堡垒（山口处为关城），
     * 已转为聚落的按那座聚落的人口与类型生成；道路取该年份已修成的历史道路。 */
    function buildFort(world: any, R: any, fortId: any, year: any, worldKey: any) {
        const { Cv, Hc } = world;
        if (!Hc || !Hc.Pol)
            return null;
        // 守望堡是已结算冰城的一处公共院落，只提供当代实景，不写入关塞史或新增驻军。
        if (Number.isInteger(fortId?.refugeIndex)) {
            const idx = fortId.refugeIndex, c = Cv.cities[idx], ledger = c?.refuge;
            if (!c?.pop || ledger?.rows?.length !== 12 || Number.isFinite(year) && year !== Hc.D.E)
                return null;
            const input = build(world, R, idx, worldKey);
            if (!input) return null;
            const supported = M.max(0, c.pop - ledger.peakDisplaced);
            // 按供暖、供粮均有保障者的十二分之一估算一班轮值的院落面积，不作为实有人数。
            const capacity = M.floor(supported / 12);
            Object.assign(input.city, {
                type: 'fort', tier: 'site', capital: false, seat: false, formerCapital: null,
                wonders: [], wonderCity: null, magicCity: null, station: null, microWorks: [],
                fort: { status: 'ward', siteType: 'refuge-ward', environment: 3, capacity, guards: 0 },
                wonderSig: input.city.wonderSig + '|refuge-ward|' + capacity
            });
            input.derived.push('霜晶守望堡由本城居民轮守，与城内共用供暖和越冬粮。按全年最紧张月份有粮有暖居民的十二分之一估算院落规模。');
            return input;
        }
        const { D, C, Pol } = Hc, f = (Pol.forts || []).find((x: { id?: unknown }) => x?.id === fortId);
        if (!f)
            return null;
        const yr = year === undefined || year === null || !Number.isFinite(year) ? D.E : M.max(0, M.min(D.E, year));
        if (yr < f.year)
            return null;
        const latest = (log: readonly [number, ...unknown[]][] | undefined) => { let r: [number, ...unknown[]] | null = null; for (const it of log || []) { if (it[0] > yr) break; r = it as [number, ...unknown[]]; } return r; };
        const status = latest(f.statusLog);
        let guard: [number, number] | null = null, capacity = 0;
        for (const entry of f.log || []) {
            if (entry[0] > yr) break;
            guard = entry;
            capacity = M.max(capacity, entry[1]);
        }
        if (!status || !guard)
            return null;
        const get = (log: { off?: ArrayLike<number>; year?: ArrayLike<number>; [k: string]: unknown } | undefined, region: number, key: string) => {
            if (!log?.off || !log.year || region < 0 || region >= log.off.length - 1) return -1;
            const vals = log[key] as ArrayLike<number> | undefined;
            if (!vals) return -1;
            let v = -1;
            for (let k = log.off[region]; k < log.off[region + 1]; k++) { if (log.year[k] > yr) break; v = vals[k]; }
            return v;
        };
        const cityIndex = Number(status[2]), settlementIndex = Number(status[3]), hist = cityIndex >= 0 ? C?.cities?.[cityIndex] : null;
        const settled = status[1] === 'settlement' && hist;
        const region = settled ? hist.r : f.region;
        const culture = get(Pol.cultLog, region, 'val'), religion = get(Pol.relLog, region, 'val'), owner = get(Pol.own, region, 'owner');
        const libObj = culture >= 0 ? Cv.hist?.civLib?.[culture] ?? null : culture <= -2 && D?.ancient?.[-2 - culture] ? D.ancient[-2 - culture].libObj : null;
        let name = f.name, tier = 'site', type = 'fort', pop = guard[1], x = f.x, y = f.y;
        if (settled) {
            name = hist.name;
            for (const it of hist.names || []) { if (it[0] > yr) break; name = it[1]; }
            tier = hist.tier || 'town';
            type = hist.type || '';
            const present = yr === D.E && settlementIndex >= 0 ? Cv.cities?.[settlementIndex] : null;
            if (present) { pop = present.pop; x = present.x; y = present.y; }
            else if (C?.popF) { const cnt = C.popNF, st = C.popStepF, sm = yr === D.E ? cnt - 1 : M.min(cnt - 1, M.floor(yr / st)); pop = C.popF[cityIndex * cnt + sm]; x = hist.x; y = hist.y; }
        }
        const roads = roadsAt(world, yr);
        const pol = owner >= 0 && Pol.polities?.[owner] ? Pol.polities[owner] : null;
        const country = yr === D.E && owner >= 0 ? (Cv.countries || []).findIndex((k: { fromHistory?: number } | null) => k?.fromHistory === owner) : -1;
        const c = { name, x, y, pop, tier, type, lib: libObj ? libObj.id : (Cv.libs && Cv.libs[0] ? Cv.libs[0].id : ''), civ: culture, rel: religion, country, countryName: pol ? pol.short : '' };
        const fid = String(fortId), num = [...fid].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 900000;
        const input = buildAt(world, R, c, { worldKey, cityIndex: 1000000 + num, roads, year: yr === D.E ? 'present' : yr, libObj, siteCapacity: settled ? pop : capacity });
        if (!input)
            return null;
        const pass = settled ? null : passSite(world, f);
        if (pass) {
            input.city.type = 'pass';
            input.derived.push('关隘据' + (pass === 'mountain-pass' ? '山口' : '交通要道') + '而建，位置取自史载过境道路。');
        }
        input.city.fort = { id: fid, status: status[1], siteType: pass || (settled ? 'settlement' : 'fort'), guards: guard[1], capacity, recordedYear: guard[0], since: status[0], built: f.year };
        if (!settled && world.M?.surface) {
            // 只看堡址本格。城图边缘延伸进相邻地貌不能据此改造整座堡。
            const { W, H } = world.P, gy = clamp(M.floor(y), 0, H - 1), at = gy * W + ((M.floor(x) % W) + W) % W;
            const { zone, strength } = world.M.surface;
            if (strength[at] > 0 && zone[at] >= 2 && zone[at] < G.DataNaturals.regions.length)
                input.city.fort.environment = zone[at];
        }
        if (!settled)
            input.derived.push(`第 ${yr} 年驻军 ${guard[1]} 人。截至该年，驻军最高 ${capacity} 人。`);
        return input;
    }
    function passSite(world: any, f: any) {
        const { P, cfg, Cv } = world;
        const site = f?.site, roadIdx = f?.road ?? site?.road;
        const route = roadIdx != null ? Cv.hist?.roads?.[roadIdx] : null;
        const line = site && route?.lines?.[site.line], i = Number(site?.segment) * 2;
        if (!line || !Number.isInteger(i) || i < 0 || i + 3 >= line.length)
            return null;
        const kmY = M.PI * cfg.radius / P.H;
        const kmX = 2 * M.PI * cfg.radius / P.W * M.max(0.05, M.cos((0.5 - f.y / P.H) * M.PI));
        const dx = (line[i + 2] - line[i]) * kmX, dy = (line[i + 3] - line[i + 1]) * kmY;
        const length = M.hypot(dx, dy);
        if (!(length > 0))
            return null;
        const ux = dx / length, uy = dy / length;
        const height = (x: number, y: number) => G.Noise.surface(P.elev, P.W, P.H, f.x + x / kmX, f.y + y / kmY);
        const center = height(0, 0);
        // 早期或小比例尺世界的一格可达数十公里；山口证据取自选址道路两侧的世界地形。
        const spacing = M.sqrt(kmX * kmY);
        for (const radius of [0.5, spacing * 0.6, spacing * 1.1, spacing * 1.6]) {
            const shoulders = M.min(height(-uy * radius, ux * radius), height(uy * radius, -ux * radius));
            const approaches = M.max(height(ux * radius, uy * radius), height(-ux * radius, -uy * radius));
            if (center > 0 && shoulders - center > M.max(45, radius * 4) && shoulders - approaches > M.max(30, radius * 2))
                return 'mountain-pass';
        }
        // 同一路段可以兼具山口与交通要道；只有前者能作为城市生成垭口地形的依据。
        const mainRoute = route.imp === 'trunk' || route.imp === 'regional';
        return f.detourDisconnected || (mainRoute && f.detourDays >= 21) ? 'route-gate' : null;
    }
    // 区域只采样地表。给定的是局部实景已经校正过的原点，不能再做一次城址或港岸选址。
    function buildRegion(world: any, R: CityRender, x: number, y: number, half: number) {
        const { W, H } = world.P;
        if (![x, y, half].every(Number.isFinite) || half <= 0) return null;
        if (y < -2 || y > H + 2) return null;
        y = clamp(y, 0, H - 0.001);
        if (x < 0 || x >= W) x = ((x % W) + W) % W;
        return buildAt(world, R, { x, y, pop: 0 }, { cityIndex: -1, half: clamp(half, 12000, 56000), regionOnly: true });
    }
    type SiteRivers = Pick<GeoHydroChannels, 'offs' | 'pts'>;
    interface SiteWorld {
        P: { W: number; H: number; elev: ArrayLike<number>; surveyedLake?: (x: number, y: number) => number };
        Hy: { lakeView?: ArrayLike<number>; lakeSoft?: ArrayLike<number>; riversView?: SiteRivers; rivers?: SiteRivers };
        Cv: { era: string; hist?: unknown };
        cfg: { radius: number };
    }
    interface SiteCity {
        x: number;
        y: number;
        pop: number;
        type: string;
        treeCity?: boolean;
        coastal?: boolean;
    }
    function siteFrame(world: SiteWorld, c: SiteCity, ctx: { population?: number; siteCapacity?: number; half?: number }) {
        const { P, Cv, cfg } = world, W = P.W, H = P.H;
        const cellKm = 2 * M.PI * cfg.radius / W, lat = 90 - c.y / H * 180;
        const kmX = cellKm * M.max(0.05, M.cos(lat * M.PI / 180)), kmY = M.PI * cfg.radius / H;
        const pop = M.max(0, M.round(ctx.population ?? c.pop)), dens = DENSITY[Cv.era] || 11000;
        const rBuilt = M.min(2.8, M.sqrt(M.max(200, ctx.siteCapacity ?? pop) / dens / M.PI)) * 1000;
        const half = ctx.half || (c.treeCity ? 2100 : M.round(M.min(6500, M.max(1300, rBuilt * 2.4 + 700))));
        return { cellKm, lat, kmX, kmY, pop, rBuilt, half };
    }
    // 与世界图同号：正值为陆，负值为湖。实测湖岸已精确到格内，
    // 不能用整格的湖泊占比再把岸外的陆地淹掉。
    function lakeBank(P: SiteWorld['P'], Hy: SiteWorld['Hy']) {
        const field = Hy.lakeView || Hy.lakeSoft;
        const measured = P.surveyedLake;
        if (measured) return (x: number, y: number) => -measured(x, y);
        return (x: number, y: number) => {
            const lake = field ? G.Noise.surface(field, P.W, P.H, x, y) : 0;
            return lake > .2 ? (.45 - lake) * 200 : Infinity;
        };
    }
    // 按纬度分带，每带至少覆盖 30 km。河段经过的带及相邻带都能查到，
    // 按原顺序入列，距离同分时仍取先出现的河段。跨经线由 localSegment 处理。
    function nearbyReaches({ pts, offs }: SiteRivers, rows: number[][], height: number, band: number, y: number) {
        const step = M.max(1, M.ceil(band));
        if (!rows.length) {
            const last = M.floor(height / step);
            for (let r = 0; r <= last; r++) rows.push([]);
            for (let k = 0; k < offs.length - 1; k++) {
                for (let v = offs[k] + 1; v < offs[k + 1]; v++) {
                    if (riverWidth(pts[v * 7 + 2]) < 16 || riverWidth(pts[v * 7 - 5]) < 16) continue;
                    const a = M.floor(pts[v * 7 - 6] / step), b = M.floor(pts[v * 7 + 1] / step);
                    const lo = M.max(0, M.min(a, b) - 1), hi = M.min(last, M.max(a, b) + 1);
                    for (let r = lo; r <= hi; r++) rows[r].push(v);
                }
            }
        }
        return rows[M.floor(y / step)] || [];
    }
    function riverForSite(world: SiteWorld, c: SiteCity, frame: ReturnType<typeof siteFrame>, rows: number[][], radius: number) {
        const { P: { W, H }, Hy } = world, { kmX, kmY, cellKm } = frame;
        const rivers = Hy.riversView || Hy.rivers;
        if (!rivers) return null;
        const { pts } = rivers;
        const band = radius / (1000 * kmY);
        let best = null;
        // 索引的带宽在一次全图投影中固定，选择候选时才按各城的窗口大小裁剪。
        for (const v of nearbyReaches(rivers, rows, H, 30 / kmY, c.y)) {
            const y0 = pts[(v - 1) * 7 + 1], y1 = pts[v * 7 + 1];
            if (M.min(y0, y1) > c.y + band || M.max(y0, y1) < c.y - band) continue;
            const [ax, ay, bx, by] = localSegment(pts[(v - 1) * 7], y0, pts[v * 7], y1,
                W, c.x, c.y, kmX * 1000, kmY * 1000);
            if (M.min(ax, bx) > radius || M.max(ax, bx) < -radius || M.hypot(bx - ax, by - ay) > cellKm * 4000) continue;
            const [x, y] = segmentProjection(ax, ay, bx, by), d = M.hypot(x, y);
            if (d >= radius) continue;
            // 只在距离合格的候选中偏好宽河，避免窗外的宽河挤掉可达的河岸。
            const width = M.min(riverWidth(pts[v * 7 + 2]), riverWidth(pts[(v - 1) * 7 + 2]));
            const score = d - M.min(width, 400) * 4;
            if (!best || score < best.score) best = { score, d, x, y };
        }
        return best;
    }
    // 各港口按相同方位逐圈找水，保留同一半径上最先命中的方向。
    const shoreBearings = Array.from({length: 64}, (_, a) => {
        const ang = a / 64 * M.PI * 2;
        return {ux: M.cos(ang), uy: M.sin(ang)};
    });
    // 全图与城图共用同一个取景原点。选址不生成城图，也不采样局部高程栅格。
    function siteOffset(world: SiteWorld, c: SiteCity, ctx: { tidalFarm?: boolean }, frame: ReturnType<typeof siteFrame>,
        canalCity: boolean, riverRows: number[][] = []) {
        if (c.treeCity) return {sx:0,sy:0};
        const {P, Hy, Cv} = world, {W,H} = P, {kmX,kmY,rBuilt,half} = frame;
        const bank = lakeBank(P, Hy);
        // 港城：世界格约 18 公里，城市窗口只有几公里，岸线常落在窗口外。按世界岸线找最近的海（湖港找湖），
        // 把窗口挪到岸边，让岸线落在离城心约三分之一窗口处；道路、河流随窗口一起换算，仍从内陆进城。
        let sx = 0, sy = 0;
        // 水城和河港共用实际河床定位。靠海的水城也可以落在海岸，湖岸不能充当出海口。
        const portLike = c.type !== 'river-city' && (canalCity || /port/.test(c.type || '') || c.coastal || ctx.tidalFarm);
        let foundShore = false;
        if (portLike) {
            const wantLake = c.type === 'lake-port';
            const wet = (gx: number, gy: number) => {
                const yy = M.min(H - 0.001, M.max(0, gy));
                if (wantLake) return bank(gx, yy) < 0;
                return G.Noise.coastSurface(P.elev, W, H, gx, yy, true) <= 0;
            };
            let hit = null;
            for (let r = 0.25; r <= 30 && !hit; r += 0.25) for (const {ux, uy} of shoreBearings) {
                const x = ux * r * 1000, y = uy * r * 1000;
                if (wet(c.x + x / (1000 * kmX), c.y + y / (1000 * kmY))) { hit = { x, y, r: r * 1000 }; break; }
            }
            const want = half * 0.32;
            // 城址本身落在水面上（世界格比城图粗得多，湖港、岛港的城点常常就在水面里）：
            // 往最近的陆地方向挪，让城心离岸约半个城区，岸线落在城的一侧——不然整个窗口都是水，城只能长在河堤上
            const dryAt = (gx: number, gy: number) => {
                const yy = M.min(H - 0.001, M.max(0, gy));
                if (G.Noise.coastSurface(P.elev, W, H, gx, yy, true) <= 0) return false;
                return bank(gx, yy) > 0;
            };
            if (!dryAt(c.x, c.y)) {
                let land = null;
                for (let r = 0.2; r <= 30 && !land; r += 0.2) for (let a = 0; a < 72; a++) {
                    const ang = a / 72 * M.PI * 2, ux = M.cos(ang), uy = M.sin(ang), x = ux * r * 1000, y = uy * r * 1000;
                    const g = (d: number) => dryAt(c.x + (x + ux * d) / (1000 * kmX), c.y + (y + uy * d) / (1000 * kmY));
                    // 要一片真的陆地，不是一道窄堤：沿这个方向再往里几百米也还是干的
                    if (g(0) && g(rBuilt * 0.5 + 200) && g(rBuilt + 400)) { land = { x, y, ux, uy }; break; }
                }
                if (land) {
                    const inl = ctx.tidalFarm ? half*.37 : M.max(250, rBuilt * 0.55);
                    sx = land.x + land.ux * inl;
                    sy = land.y + land.uy * inl;
                    hit = null;
                }
            }
            foundShore = !!hit || !!sx || !!sy;
            if (hit && hit.r > want) {
                const f = (hit.r - want) / hit.r;
                sx = hit.x * f;
                sy = hit.y * f;
            }
        }
        // 河港城：世界河道每格只有一个点（一格十几公里），城点常常离河好几公里，城图窗口里看不到河。
        // 按世界河道（够宽、真能行船的河）找离城最近的一段，把窗口挪过去，让河从城边流过；道路、地形随窗口一起换算
        if (canalCity ? !foundShore : c.type === 'river-city') {
            const best = riverForSite(world, c, frame, riverRows, 26000);
            const want = M.max(250, rBuilt * 0.35);
            if (best && best.d > want) {
                const f = (best.d - want) / best.d;
                sx = best.x * f;
                sy = best.y * f;
            }
        }
        // A harbour may pull the view towards another bank, but not up onto a glacier.
        if ((sx || sy) && !ctx.tidalFarm && Cv.hist && !G.Society.settlementClimateAt(Cv.hist, c.x + sx / (1000 * kmX), c.y + sy / (1000 * kmY))) {
            sx = 0;
            sy = 0;
        }
        return {sx, sy, foundShore};
    }
    // 先检查最容易越岸的四角和外围，让不合格的候选尽早退出。中心已单独检查。
    const shoreChecks: {i: number; j: number}[] = [];
    for (let j=-4; j<=4; j++) for (let i=-4; i<=4; i++) if (i || j) shoreChecks.push({i,j});
    shoreChecks.sort((a,b) => b.i*b.i + b.j*b.j - (a.i*a.i + a.j*a.j));

    // 只修正地图快照。历史、交通推演及存档继续持有原来的城址和线路。
    // Projected ports depend on the shoreline and the occupied sites in input
    // order. A single moved city can change which bank a later port chooses.
    function sameSiteGrid(world: any, prior: any) {
        const { Cv } = world;
        if (!prior || world.P !== prior.P || world.Hy !== prior.Hy ||
            world.cfg.radius !== prior.cfg.radius || Cv.hist !== prior.Cv.hist ||
            Cv.era !== prior.Cv.era || Cv.cities.length !== prior.Cv.cities.length) return false;
        return Cv.cities.every((c: SiteCity, i: number) => c.x === prior.Cv.cities[i].x && c.y === prior.Cv.cities[i].y);
    }
    function projectSites(world: any, prior?: any, priorDisplay?: any) {
        const {P, Hy, Cv} = world, {W,H} = P;
        const naturals=Cv.naturals?.length ? G.NaturalWonders.project(world) : [];
        if (!Cv.cities?.length) return {...world,Cv:{...Cv,naturals}};
        const bank = lakeBank(P, Hy);
        // 路网顶点为 Float32。先对齐精度，再按道路分级制图的千分格识别公共节点。
        const key = (x: number, y: number) => M.round(M.fround(y)*1000)*W*1000 + (M.round(M.fround(x)*1000)%(W*1000)+W*1000)%(W*1000);
        const moved = new Map<number, SiteCity>(), canals = new Set((Cv.wonders||[]).filter((w: any)=>w.proto==='city-canal').map((w: any)=>w.city));
        let reuse = priorDisplay && sameSiteGrid(world, prior);
        const oldCanals = reuse && new Set((prior.Cv.wonders || []).filter((w: any) => w.proto === 'city-canal').map((w: any) => w.city));
        const occupied = new Set(Cv.cities.map((t: SiteCity)=>key(t.x,t.y)));
        const dry = (x: number,y: number) => y>=0 && y<H && G.Noise.coastSurface(P.elev,W,H,x,y,true)>0 &&
            bank(x,y)>0;
        // 只在本次投影内共享，编辑河道或切换世界时不会读到旧索引。
        const riverRows: number[][] = [];
        function projectCity(c: SiteCity, id: number) {
            if (!(c.pop>0) || c.treeCity) return c;
            const port = c.coastal || /port/.test(c.type) || canals.has(id);
            const onLand = dry(c.x,c.y);
            if (!port && c.type!=='river-city' && onLand) return c;
            const frame = siteFrame(world,c,{});
            const {sx,sy}=siteOffset(world,c,{},frame,canals.has(id),riverRows);
            const mx=1000*frame.kmX, my=1000*frame.kmY, source=key(c.x,c.y);
            // 港点恰在岸线上时，一次像素取整就可能淹没城心。沿实景岸线找最近有陆地余量的位置。
            // 窄岛优先保留本岛上能落地的坐标，不为凑足余量移到对岸。
            const margin = M.min(frame.half*.30, my*.021);
            let chosen: any = null;
            function place(dx: number, dy: number) {
                const x=M.fround(((c.x+dx/mx)%W+W)%W)%W, y=M.fround(c.y+dy/my);
                const dest=key(x,y);
                if ((dest!==source && occupied.has(dest)) || !dry(x,y) ||
                    (Cv.hist && !G.Society.settlementClimateAt(Cv.hist,x,y))) return false;
                if (!chosen) chosen={x,y};
                // 狭窄汊口可能从两个方向样点之间穿入，检查城心周围整块陆面。
                if (port) for (const {i,j} of shoreChecks)
                    if (!dry(x+i*margin/(4*mx), y+j*margin/(4*my))) return false;
                chosen={x,y};
                return true;
            }
            if (!place(sx,sy)) {
                const step=M.max(50,margin*.4);
                search: for(let r=step; r<=(chosen || onLand ? 2*margin : 30000); r+=step)
                    for(let i=0; i<24; i++) {
                        const angle=i*M.PI/12;
                        if (place(sx+r*M.cos(angle),sy+r*M.sin(angle))) break search;
                    }
            }
            const projected: SiteCity = !chosen || (chosen.x===M.fround(c.x) && chosen.y===M.fround(c.y) && onLand)
                ? c : { ...c, x: chosen.x, y: chosen.y };
            // 社会模拟按汇流量标记河城。真实河线可能已被水文筛掉，或因气候、占位未能靠岸。
            // 以最终城址复核，只改地图与城图共用的显示副本。
            if (c.type === 'river-city' && !riverForSite(world, projected, siteFrame(world, projected, {}), riverRows, frame.half))
                return { ...projected, type: 'market' };
            return projected;
        }
        const cities = Cv.cities.map((c: SiteCity, id: number) => {
            const old = reuse && prior.Cv.cities[id];
            const previous = reuse && priorDisplay.Cv.cities[id];
            const unchanged = reuse && old.pop === c.pop && old.type === c.type &&
                !!old.coastal === !!c.coastal && !!old.treeCity === !!c.treeCity && oldCanals.has(id) === canals.has(id);
            let projected = c;
            if (unchanged) {
                if (previous !== old) projected = { ...c, x: previous.x, y: previous.y, type: previous.type };
            } else {
                projected = projectCity(c, id);
                // Later ports can use their old results only while all earlier
                // reservations still occupy exactly the same coordinates.
                if (reuse && (projected.x !== previous.x || projected.y !== previous.y)) reuse = false;
            }
            if (projected.x !== c.x || projected.y !== c.y) {
                moved.set(key(c.x, c.y), projected);
                occupied.add(key(projected.x, projected.y));
            }
            return projected;
        });
        const roads={...Cv.roads}, lines=new Map<Float32Array, Float32Array>();
        // 同一节点也可能是另一段路的中间折点。经度使用线路所在的地图副本。
        function project(line: Float32Array) {
            if(lines.has(line))return lines.get(line);
            let copy=line;
            for(let i=0;i<line.length;i+=2) {
                const city=moved.get(key(line[i],line[i+1]));
                if(!city) continue;
                if(copy===line)copy=line.slice();
                copy[i]=city.x+M.round((line[i]-city.x)/W)*W;
                copy[i+1]=city.y;
            }
            lines.set(line,copy);
            return copy;
        }
        for(const grade of ['trunk','regional','local','rail','sea','seaTrunk'])
            if(roads[grade])roads[grade]=roads[grade].map(project);
        // 工程铁路有独立的几何，使用与城址、道路同一套投影，不改写工程档案。
        if (moved.size) for (const work of Cv.works || []) if (work.proto === 'work-railway')
            for (const seg of work.segs) if (seg.pts) project(seg.pts);
        const bridges=moved.size ? G.Society.roadBridges(P,Hy,roads) : Cv.bridges;
        const projected = {...Cv,cities,roads,bridges,naturals};
        if (moved.size) projectedLines.set(projected, lines);
        return {...world, surveyedSites:true, Cv:projected};
    }
    // 根系沿世界树原生骨架生长，坐标用树心所在纬度的米制投影。
    // 每个窗口仅采样自身的冠荫，伸入窗口的根由城图线程按照同一骨架细分。
    function treeGround(world: any,c: any,frame: any,toL: any,toG: any,regional: any) {
        const tree=world.P.ancient?.tree;
        if (!tree) return;
        const {half,metresX,metresY}=frame;
        const center=toL(tree.x+.5,tree.y+.5), scale=tree.radius*metresY;
        const squeeze=metresX/(tree.cos*metresY);
        const required=c.treeCity || c.ancientPort==='root';
        if (!required && M.hypot(center[0]/squeeze,center[1])>2*scale+half*(1+1/squeeze)) return;
        const side=regional ? 49 : 13, roots=new Uint8Array(side*side), shade=new Uint8Array(side*side);
        for (let j=0; j<side; ++j) for (let i=0; i<side; ++i) {
            const [x,y]=toG(half*(2*i/(side-1)-1),half*(2*j/(side-1)-1));
            const s=G.WorldTree.sample(tree,x-.5,y-.5);
            if (!s) continue;
            roots[j*side+i]=M.round(255*s.root);
            shade[j*side+i]=M.round(255*(.55*s.crown+.45*s.shade));
        }
        if (!required && !roots.some(v=>v>12) && !shade.some(v=>v>12)) return;
        return {kind:'root',center,scale,squeeze,seed:tree.seed,limbs:tree.roots,side,roots,shade};
    }
    interface TownWorld {
        Geo: GeoWorldData;
        P: { elev: ArrayLike<number> };
        Hy: { lake?: ArrayLike<number> };
        Hc?: {
            R: { regionOf: ArrayLike<number> };
            C: { cities: readonly { idx?: number; r: number }[] };
            D: MaritimeTechnology & { E: number; IDEAS: readonly { id: string }[] };
        };
        Cv: {
            works?: readonly { proto: string; segs: readonly { cities: readonly number[] }[] }[];
        };
    }
    // 以移窗后的陆格为中心，沿四邻陆地取两步内的城郊，不能从海峡对岸借矿。
    function townGeography(world: TownWorld, fi: number, idx: number, year: number, portCity: boolean,
        oasis: boolean, levee: boolean): TownGeography {
        const { Geo: geo, Hc } = world;
        const { surface, deposits, ports, springs, identity: { W, H, cW, cH } } = geo;
        const local = new Set([fi]);
        let water = -1;
        for (let radius = 1; radius <= 2; radius++) {
            for (const cell of [...local]) {
                const x = cell % W;
                for (const j of [cell - W, cell + W, cell + (x ? -1 : W - 1), cell + (x === W - 1 ? 1 - W : 1)]) {
                    if (j < 0 || j >= W * H || world.Hy.lake?.[j]) continue;
                    if (world.P.elev[j] > 0) local.add(j);
                    else if (surface.marineClass[j] && water < 0) water = j;
                }
            }
        }
        const D = Hc?.D;
        const cities = Hc?.C?.cities;
        const row = cities?.[idx] && cities[idx].idx === undefined ? idx : historyRow(cities, idx);
        const r = cities?.[row]?.r || Hc?.R?.regionOf[(M.floor(fi / W) >> 1) * (W >> 1) + ((fi % W) >> 1)] || 0;
        const stage = (n: number) => !!D && r > 0 && D.Y[n * D.NN + r] <= year;
        const known = (id: string) => {
            if (!D || !r) return false;
            const k = D.IDEAS.findIndex(idea => idea.id === id);
            return k >= 0 && D.ideaA[k * D.NN + r] <= year;
        };
        const steam = stage(8) && known('manufactory');
        const accessible = (key: ResourceKey, depth: number) => {
            if (!stage(1) || (depth >= 2 && !steam) || (depth === 1 && !stage(2))) return false;
            switch (key) {
                case 'coal': case 'oil': return steam;
                case 'mana': return geo.identity.magicEnabled && known('academy');
                case 'iron': return known('iron');
                case 'sulfur': case 'nitrate': return known('gunpowder');
                case 'copper': case 'tin': case 'precious': return stage(2);
                default: return true;
            }
        };
        const rock = surface.rockDisplay[fi] & 15;
        let stone = '';
        const grades = new Map<ResourceKey, number>();
        for (let i = 0; i < deposits.count; i++) {
            if (!local.has(deposits.headCell[i])) continue;
            const key = Geology.resources[deposits.resource[i]], grade = deposits.grade[i];
            if (!accessible(key, deposits.depthClass[i])) continue;
            if (key === 'mana' && deposits.materialKind[i] !== 4) continue;
            // 与矿镇选址使用相同的富矿门槛。低品位大盐场也能成镇。
            if (grade < 165 && !(key === 'salt' && deposits.reserveClass[i] >= 4)) continue;
            if (grade <= (grades.get(key) ?? 0)) continue;
            grades.set(key, grade);
            if (key === 'stone') {
                const host = surface.rockDisplay[deposits.headCell[i]] & 15;
                stone = host === 6 ? '白灰石' : host === 4 ? '玄武岩' : host === 3 ? '花岗石' : '青石';
            }
        }
        const minerals = [...grades.keys()].sort((a, b) => (grades.get(b) ?? 0) - (grades.get(a) ?? 0));
        const result: TownGeography = {
            geoEditRev: geo.rev, rock, loess: !!(surface.regolithAndConfidence[fi] & 2), stone, minerals,
            port: null, iceMonthMask: 0, fishery: 0, supply: null, levee
        };
        if (portCity && water >= 0) {
            let best = -1;
            for (let i = 0; i < ports.count; i++) {
                if (!local.has(ports.cell[i]) || !surface.marineClass[ports.waterCell[i]]) continue;
                if (best < 0 || ports.score[i] > ports.score[best]) best = i;
                if (ports.cell[i] === fi) { best = i; break; }
            }
            if (best >= 0) water = ports.waterCell[best];
            result.port = best >= 0 && ports.channelDepthM[best] >= 6 && ports.score[best] >= 160 ? 'deep' :
                best >= 0 && ports.shelter[best] >= 128 ? 'sheltered' : 'roadstead';
            const coarse = M.floor(M.floor(water / W) * cH / H) * cW + M.floor((water % W) * cW / W);
            result.iceMonthMask = best >= 0 ? ports.iceMonthMask[best] : geo.coarse.iceMonthMask[coarse];
            result.fishery = surface.marineClass[water] >> 4;
        }
        const qanat = world.Cv.works?.some(work => work.proto === 'work-qanat' && work.segs.some(seg =>
            seg.cities.includes(idx) && G.DataWorks.strength(G.DataWorks.stateAt(seg, year)) > 0));
        if (qanat) result.supply = 'qanat';
        else if (oasis) {
            for (let i = 0; i < springs.count; i++) {
                if (!local.has(springs.cell[i]) || !springs.flow[i]) continue;
                // 山前潜流可沿坡引水，裂隙涌泉直接汲取。
                result.supply = springs.kind[i] === 2 && stage(3) ? 'qanat' : 'spring';
                if (springs.cell[i] === fi) break;
            }
        }
        return result;
    }
    function buildAt(world: any, R: CityRender, c: any, ctx: any) {
        const t0 = performance.now();
        const { P, Hy, Cv, Cl, cfg } = world, W = P.W, H = P.H;
        const idx = ctx.cityIndex, worldKey = ctx.worldKey;
        const dimensions=siteFrame(world,c,ctx);
        const {cellKm,lat,kmX,kmY,pop,half}=dimensions;
        const n = ctx.regionOnly ? 385 : M.min(225, M.max(97, (M.round(2 * half / 24) | 1)));
        const cell = 2 * half / (n - 1);
        const Rv0 = Hy.riversView || Hy.rivers, bank = lakeBank(P, Hy);
        const poi = collectCityPois(Cv,idx,cfg.seed,typeof ctx.year==="number"?ctx.year:undefined);
        let {sx,sy,foundShore} = world.surveyedSites && c===Cv.cities[idx] ? {sx:0,sy:0} :
            siteOffset(world,c,ctx,dimensions,poi.wonderCity?.proto==='city-canal');
        // Regional symbols can fall offshore at the much finer town-map scale.
        // Move the sampling window and every projected feature together.
        if (ctx.terrestrial) {
            const landAt = (dx: number,dy: number) => {
                const x = c.x + dx/(kmX*1000), y = clamp(c.y + dy/(kmY*1000),0,H-.001);
                return G.Noise.coastSurface(P.elev,W,H,x,y,true) > 0 &&
                    bank(x,y) > 0;
            };
            const inland = (dx: any,dy: any) => [[0,0],[1,0],[-1,0],[0,1],[0,-1]]
                .every(([u,v]) => landAt(dx+u*half*.52,dy+v*half*.52));
            // 河口工程要沿同一条河上溯。平移整个采样窗口，避免把坝址移到邻近海滩。
            if (ctx.valley) {
                const { riverStart, segmentEnd, t } = ctx.valley;
                const pts = Rv0.pts;
                const banksClear = (x: any, y: any) => inland(x, y) &&
                    [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => landAt(x + a*half*.78, y + b*half*.78));
                upstream: for (let i = segmentEnd; i > riverStart; i -= 7) {
                    const [ax, ay, bx, by] = localSegment(pts[i-7], pts[i-6], pts[i], pts[i+1], W,
                        c.x, c.y, kmX * 1000, kmY * 1000);
                    const length = M.hypot(bx-ax, by-ay);
                    if (!length) continue;
                    for (let u = i === segmentEnd ? t : 1; u >= 0; u -= half*.2/length) {
                        const dx = ax + (bx-ax)*u, dy = ay + (by-ay)*u;
                        if (M.hypot(dx, dy) > cellKm*2000) break upstream;
                        if (!banksClear(dx, dy)) continue;
                        sx = dx;
                        sy = dy;
                        break upstream;
                    }
                }
            }
            if (!ctx.valley && !inland(sx,sy)) {
                const limit = Math.max(half*5,cellKm*1000*4);
                search: for(let r=half*.3;r<=limit;r=r*1.17+half*.16) {
                    for(let k=0;k<48;k++) {
                        const a=k*Math.PI/24,dx=Math.cos(a)*r,dy=Math.sin(a)*r;
                        if(inland(dx,dy)){sx=dx;sy=dy;break search;}
                    }
                }
            }
        }
        const toG = (x: any, y: any) => [c.x + (x + sx) / (1000 * kmX), c.y + (y + sy) / (1000 * kmY)];
        const toL = (gx: any, gy: any) => { const xx = gx + M.round((c.x - gx) / W) * W; return [(xx - c.x) * 1000 * kmX - sx, (gy - c.y) * 1000 * kmY - sy]; };
        const s = cell / (1000 * cellKm);
        const elevation = new Float32Array(n * n), land = new Float32Array(n * n), waterKind = new Uint8Array(n * n);
        const wetland = new Float32Array(n * n), freshLake = ctx.regionOnly ? null : new Uint8Array(n * n);
        const freshAt: any = freshLake && lakeOutflowSampler(P, Hy);
        const arable = ctx.regionOnly ? new Float32Array(n*n) : null;
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const [gx, gy] = toG(-half + i * cell, -half + j * cell), k = j * n + i;
                const yy = M.min(H - 0.001, M.max(0, gy));
                const sea = G.Noise.coastSurface(P.elev, W, H, gx, yy, true);
                const lv = bank(gx, yy);
                const kind = lv <= 0 && (sea > 0 || P.surveyedLake) ? 2 : sea <= 0 ? 1 : 0;
                if (kind === 2 && freshLake) freshLake[k] = freshAt(gx, yy);
                land[k] = kind === 1 ? sea : M.min(sea, lv);
                waterKind[k] = kind;
                if (arable && !kind && Cv.agri) {
                    // 以现有农业潜力、气候和生物群系约束垦地，不在雪线、荒漠、苔原或高山上播种。
                    const u=((gx%W)+W)%W, j=M.floor(yy)*W+M.floor(u), bio=Cl.biome[j];
                    const farm = (M.floor(yy/2)*Cv.W+M.floor(u/2));
                    if (bio>1 && bio!==7 && bio!==8 && bio!==12 && Cl.Tann[j]>1 && Cl.Pann[j]>=275) {
                        arable[k] = Cv.agri[farm] * (bio===11 || bio===5 ? .38 : 1);
                    }
                }
                if (!kind) {
                    const marsh = Hy.wetland ? G.Noise.surface(Hy.wetland, W, H, gx, yy) : 0;
                    const fringe = Hy.wetSoft ? G.Noise.surface(Hy.wetSoft, W, H, gx, yy) : 0;
                    wetland[k] = M.min(1, M.max(0, marsh, fringe));
                }
                elevation[k] = R && R.sampleElev ? R.sampleElev(gx, yy, s, 4) : G.Noise.surface(P.elev, W, H, gx, yy);
            }
        const derived = [];
        if (ctx.terrestrial && (sx || sy)) derived.push('实景窗口按附近可建陆地取样，河流与道路同步投影。');
        else if (sx || sy) derived.push(foundShore ? `\u6E2F\u57CE\uFF1A\u57CE\u5740\u6309\u4E16\u754C\u5CB8\u7EBF\u79FB\u5230\u5CB8\u8FB9\uFF08\u5411\u6C34\u4E00\u4FA7\u632A\u4E86 ${(M.hypot(sx, sy) / 1000).toFixed(1)} \u516C\u91CC\uFF09\u3002` : `\u6CB3\u6E2F\uFF1A\u57CE\u5740\u6309\u4E16\u754C\u6CB3\u9053\u79FB\u5230\u6CB3\u8FB9\uFF08\u5411\u6CB3\u4E00\u4FA7\u632A\u4E86 ${(M.hypot(sx, sy) / 1000).toFixed(1)} \u516C\u91CC\uFF09\u3002`);
        // —— 河道：世界河段裁到窗口，按世界流量公式定宽 ——
        const rivers = [], Rv = Hy.riversView || Hy.rivers, lim = ctx.regionOnly ? half : half * 1.6;
        let levee = false;
        const inBox = (x: number, y: number, m: number) => x > -m && x < m && y > -m && y < m;
        if (Rv)
            for (let k = 0; k < Rv.offs.length - 1; k++) {
                const a = Rv.offs[k], z = Rv.offs[k + 1], before = rivers.length;
                let seg: any[] = [], endsHere = false;
                const flush = () => { if (seg.length >= 6)
                    rivers.push({ pts: Float32Array.from(seg), mouth: endsHere }); seg = []; endsHere = false; };
                for (let v = a; v < z; v++) {
                    const [x, y] = toL(Rv.pts[v * 7], Rv.pts[v * 7 + 1]), w = riverWidth(Rv.pts[v * 7 + 2]);
                    const inside = inBox(x, y, lim);
                    if (inside) {
                        if (!seg.length && v > a) {
                            const [px, py] = toL(Rv.pts[(v - 1) * 7], Rv.pts[(v - 1) * 7 + 1]);
                            seg.push(px, py, riverWidth(Rv.pts[(v - 1) * 7 + 2]));
                        }
                        seg.push(x, y, w);
                        if (v === z - 1)
                            endsHere = true;
                    }
                    else if (seg.length) {
                        seg.push(x, y, w);
                        flush();
                    }
                    else if (v + 1 < z) { // 两个顶点都在窗外但线段穿过窗口
                        const [nx, ny] = toL(Rv.pts[(v + 1) * 7], Rv.pts[(v + 1) * 7 + 1]);
                        // 跨经度接缝的河段两端在星球两侧，换算后是一条横贯半个星球的直线，不是穿过窗口的河
                        if (!inBox(nx, ny, lim) && M.hypot(nx - x, ny - y) < cellKm * 1000 * 4 && segBox(x, y, nx, ny, lim)) {
                            rivers.push({ pts: Float32Array.from([x, y, w, nx, ny, riverWidth(Rv.pts[(v + 1) * 7 + 2])]), mouth: false });
                        }
                    }
                }
                flush();
                if (rivers.length > before && world.Geo?.geoV >= 2 && world.Geo.rivers.regime[k] === 3) levee = true;
            }
        if (rivers.length)
            derived.push('世界河道每格只有一个顶点：城图先按河宽与地势塑出河谷、滩地与河床，再按沿程水位填水；河曲由曲率迁移演化，不改变河流的大走向和入海口。');
        // —— 道路：干路、区域路、乡道 ——
        const roads: any[] = [], rlim = ctx.regionOnly ? half : M.max(half * 1.5, (ctx.siteRoadKm ?? cellKm * 1.2) * 1000);
        const roadX = c.x + sx / (1000 * kmX), roadY = c.y + sy / (1000 * kmY);
        for (const cls of ['trunk', 'regional', 'local'])
            for (const line of (ctx.roads || Cv.roads || {})[cls] || []) {
                if (!line) continue;
                let run: any[] = [];
                const flush = () => { if (run.length >= 4) roads.push({ cls, pts: Float32Array.from(run) }); run = []; };
                for (let i = 2; i + 1 < line.length; i += 2) {
                    const [ax, ay, bx, by] = localSegment(line[i - 2], line[i - 1], line[i], line[i + 1], W, roadX, roadY, kmX * 1000, kmY * 1000);
                    const cut = clipSegment(ax, ay, bx, by, rlim);
                    if (!cut) { if (run.length) flush(); continue; }
                    const [t, u] = cut, dx = bx - ax, dy = by - ay;
                    if (run.length && (t > 0 || M.hypot(run.at(-2) - ax, run.at(-1) - ay) > 0.01)) flush();
                    if (!run.length) run.push(ax + t * dx, ay + t * dy);
                    run.push(ax + u * dx, ay + u * dy);
                    if (u < 1) flush();
                }
                if (run.length) flush();
            }
        // 港口可能已移窗；类别、年均量和农业潜力都取当前城市实际所在的陆地格。
        const [rawClimateX, rawClimateY] = toG(0, 0);
        const climateX = ((rawClimateX % W) + W) % W;
        const climateY = clamp(rawClimateY, 0, H - 0.001);
        const fi = climateLandCell(P, Cl, climateX, climateY, kmX, kmY);
        const ai = M.min(Cv.H - 1, (M.floor(fi / W) >> 1)) * Cv.W + M.min(Cv.W - 1, ((fi % W) >> 1));
        const climate = {
            koppen: G.Climate.KOPPEN[Cl.koppen[fi]]?.[0] || '',
            koppenName: G.Climate.KOPPEN[Cl.koppen[fi]]?.[1] || '',
            biome: Cl.biome[fi], tempC: +Cl.Tann[fi].toFixed(1), precipMm: M.round(Cl.Pann[fi]),
            snowLineM: M.round(G.Noise.surface(Cl.snowLine, W, H, climateX, climateY)),
            snow: Cl.snow[fi], veg: Cl.veg[fi] / 255, agri: +(Cv.agri?.[ai] ?? 0.5).toFixed(3)
        };
        const frame = { half, n, cell, originX: climateX, originY: climateY, metresX: kmX * 1000, metresY: kmY * 1000 };
        if (ctx.regionOnly) {
            const towns=[];
            for (const [id,t] of Cv.cities.entries()) {
                if (!(t?.pop > 0)) continue;
                const [x,y]=toL(t.x,t.y);
                if (Math.max(Math.abs(x),Math.abs(y)) <= half+12000) towns.push({id,x,y,pop:t.pop});
            }
            // 地貌范围随实际原点投影。相邻城、工程和自然胜景使用同一份世界分区。
            const naturals=[];
            const ancient=P.ancient;
            const shapes=ancient && Object.fromEntries(Object.entries(ancient).map(([key,shape])=>
                ['magic-'+G.DataNaturals.ancientKeys[key],shape]));
            for (const nat of Cv.naturals || []) {
                const id = nat?.id, proto = nat?.proto, metrics = nat?.metrics || {};
                const shape=shapes?.[proto];
                const [x,y]=shape && Number.isFinite(shape.centerX) ? toL(shape.centerX+.5,shape.centerY+.5) : toL(nat.x,nat.y);
                const size=G.DataNaturals.radiusKm(metrics,cellKm);
                const radius=1000*(size || G.NaturalWonders.influence(nat)?.radius || 12);
                if (M.hypot(x,y)>half*1.5+radius*(nat.cat==='magic'?1.8:1.35)) continue;
                const heading=shape?.phase ?? metrics.phase ?? nat.geoMeta?.heading ?? 0;
                naturals.push({id,proto,x,y,radius,heading,metrics});
            }
            const realm=world.M?.surface ? sampleMagicSurface(world,frame,toG,toL) : null;
            const ancientGround=treeGround(world,c,frame,toL,toG,true);
            return {frame,elevation,land,waterKind,wetland,rivers,roads,climate,arable,towns,naturals,realm,ancientGround,seed:cfg.seed};
        }
        const region: any = regionStats(P, W, H, { x: climateX, y: climateY }, kmX, kmY);
        region.archipelago = waterKind.includes(1) && hasOffshoreIslands(P, fi, kmX, kmY);
        const riverNames = [];
        for (const r of Cv.riverNames || []) {
            const [x, y] = toL(r.x, r.y);
            if (inBox(x, y, cellKm * 1000 * 3))
                riverNames.push({ name: r.name, x: M.round(x), y: M.round(y) });
        }
        const lib = (Cv.libs || []).find((l: any) => l.id === c.lib) || ctx.libObj || (Cv.libs || [])[0] || { id: 'unknown', label: '', cat: '', style: 0 };
        const pick = (arr: readonly { name: string }[] | undefined, i: number) => (i >= 0 && arr && arr[i] ? arr[i].name : '');
        // 城内地名的素材：文化库的组合词根与街名、本城宗教（宗教库）的名号、圣地与圣徒。城市生成器按布局种子取名
        const naming = settlementNaming(lib, c.rel >= 0 ? Cv.religions?.[c.rel] : null);
        // 所属国家的政体与国力（都城的规制随国力而异：帝国的帝都、王国的王都、城邦酋邦的小都）。只读，取自世界推演的国家表
        const realm = (() => {
            const all = (Cv.countries || []).filter(Boolean), k = c.country >= 0 && Cv.countries ? Cv.countries[c.country] : null;
            if (!k || !all.length)
                return null;
            const pops = all.map((x: any) => +x.pop || 0).sort((p: any, q: any) => q - p), mine = +k.pop || 0;
            return { form: k.form || '', formLabel: k.formLabel || '', government: G.AdminSys.classOfCountry(k), imperial: !!k.imperial, pop: M.round(mine), area: M.round(+k.area || 0), cities: +k.cities || 0, strength: +(+k.strength || 0).toFixed(3),
                rank: 1 + pops.filter((v: any) => v > mine).length, count: all.length, popMax: M.round(pops[0] || 0) };
        })();
        const capital = Cv.heritage?.find((h: { kind: string; city: number; ceased: number }) =>
            h.kind === 'capital' && h.city === idx && (!Number.isFinite(ctx.year) || h.ceased <= ctx.year));
        const oasis = Cv.naturals?.find((n: any) => n.proto === 'nat-oasis' && n.city === idx);
        const bearing = (x: number, y: number) => {
            const dx=x-c.x;
            return M.atan2(y-c.y,(dx-M.round(dx/W)*W)*M.max(.05,M.cos(lat*M.PI/180)));
        };
        let station: any = null;
        if (idx >= 0 && idx < Cv.cities.length && pop > 0) {
            const serve = (line: Float32Array | undefined, work?: {id:string; name:string}) => {
                if (!line || line.length < 4) return;
                const step = work ? 2 : line.length-2;
                if (step < 2) return;
                for (let j = 0; j < line.length; j+=step) {
                    const dx=line[j]-c.x;
                    if (M.abs(dx-M.round(dx/W)*W) >= .002 || M.abs(line[j+1]-c.y) >= .002) continue;
                    const direction = (dir: number) => {
                        let k = j+dir;
                        while (k+dir>=0 && k+dir<line.length) {
                            const dkx = line[k] - c.x;
                            const wrapDx = dkx - M.round(dkx / W) * W;
                            if (M.hypot(wrapDx, line[k+1] - c.y) >= .65) break;
                            k += dir;
                        }
                        return bearing(line[k],line[k+1]);
                    };
                    const through = j>0 && j<line.length-2;
                    station={id:work?.id, name:c.name+'站', line:work?.name || '铁路',
                        heading:direction(j===line.length-2?-2:2), otherHeading:through?direction(-2):null};
                    return;
                }
            };
            for (const work of Cv.works || []) if (work?.proto === 'work-railway' && Array.isArray(work.segs)) {
                const seg = work.segs.find((s: {cities?: number[]; now: string}) =>
                    Array.isArray(s?.cities) && s.cities.includes(idx) && G.DataWorks.strength(G.DataWorks.stateAt(s, ctx.year)) > 0);
                if (seg) serve(projectedLines.get(Cv)?.get(seg.pts) ?? seg.pts, work);
                if(station)break;
            }
            if(!station) {
                const k = Cv.railLinks?.findIndex((link: {a:number; b:number; year:number}) =>
                    (link.a === idx || link.b === idx) && (!Number.isFinite(ctx.year) || link.year <= ctx.year));
                if(k>=0 && Cv.roads?.rail?.[k]) serve(Cv.roads.rail[k]);
            }
        }
        // 社会模拟只区分工业和前工业，城图还需要向导中选定的历史阶段。
        const hasHistoryYear = Number.isFinite(ctx.year);
        const year = hasHistoryYear ? ctx.year : cfg.endYear;
        const era = hasHistoryYear
            ? (year < 3500 ? 'ancient' : year < 4450 ? 'medieval' : year < 4780 ? 'preindustrial' : 'industrial')
            : (year >= 3500 && year < 4450 ? 'medieval' : Cv.era || 'preindustrial');
        const input: any = {
            schema: 'town-input-v1',
            key: { worldSeed: cfg.seed >>> 0, gridW: W, gridH: H, worldKey: String(worldKey || ''), cityIndex: idx, year: ctx.year ?? 'present' },
            city: { townTint: cfg.modVisuals?.townTint, name: c.name, population: pop, tier: c.tier || 'town', type: c.type || '', capital: c.capital !== undefined, seat: c.seat !== undefined, era,
                lib: { id: lib.id, label: lib.label || '', cat: lib.cat || '', style: lib.style | 0,
                    plan: lib.x?.city ? { ...lib.x.city, custom: lib.mode === 'custom' } : null }, naming, culture: pick(Cv.cultures, c.civ), religion: pick(Cv.religions, c.rel), country: c.countryName !== undefined ? c.countryName : pick(Cv.countries, c.country), realm,
                wonders: poi.wonders, wonderCity: poi.wonderCity, microWorks: poi.microWorks, station,
                formerCapital: capital && { name: capital.name, year: capital.year, history: capital.text,
                    years: M.max(0, M.floor((hasHistoryYear ? year : (world.Hc?.D?.E ?? cfg.endYear)) - capital.ceased)) },
                oasis: oasis && { name:oasis.name, heading:bearing(oasis.x,oasis.y) },
                wonderSig: 'v3:' + [poi.wonderSig,capital?.year,oasis?.id,station?.id,station?.heading,station?.otherHeading].join('|') },
            frame: { ...frame, latitude: +lat.toFixed(3), gx: c.x, gy: c.y, cellKm: +cellKm.toFixed(3) },
            region, elevation, land, waterKind, wetland, freshLake, rivers, roads, climate, names: { rivers: riverNames }, derived
        };
        if (ctx.housingHistory) input.city.housingHistory = ctx.housingHistory;
        if (ctx.wallHistory) input.city.wallHistory = ctx.wallHistory;
        if (world.Geo?.geoV >= 2 && !c.refuge && !c.treeCity) {
            const end = world.Hc?.D?.E ?? cfg.endYear;
            const geo = townGeography(world, fi, idx, hasHistoryYear ? clamp(year, 0, end) : end,
                c.type === 'port' || c.type === 'island-port' || !!c.coastal,
                c.type === 'oasis' || !!oasis || climate.koppen.startsWith('BW'), levee);
            input.geo = geo;
            input.key.geoEditRev = geo.geoEditRev;
            if (geo.supply && !oasis && c.type === 'oasis') {
                input.city.oasis = { name: c.name, heading: M.atan2(-region.gy, -region.gx) };
            }
        }
        if (c.refuge) {
            input.city.refuge = c.refuge;
            input.climate.biome = 0;
            input.city.wonderSig += '|ice|' + c.refuge.kind;
            derived.push('城址位于永久冰雪中的稳定岩台，温室和暖廊集中在可供暖的街区。');
        }
        if (c.ancientPort) input.city.ancientPort = c.ancientPort;
        const ring = P.ancient?.ring;
        if (c.ancientPort === 'strait' && ring && !ring.basin) {
            input.ancientGround = { kind:'strait', center:toL(ring.centerX+.5,ring.centerY+.5) };
            derived.push('海峡港所在的环壁向海口断开，街巷沿岩台间的缓坡通向岸边。');
        } else {
            input.ancientGround=treeGround(world,c,frame,toL,toG,false);
            if (input.ancientGround) {
                if (c.treeCity) {
                    input.city.treeCity=true;
                    input.city.wonderSig+='|tree';
                    derived.push('城镇开在母树的中空树干内。沿树壁开出的门洞通向林间大道，木栈跨过高出地表的板根。');
                } else derived.push('根脊沿世界树向外分叉。板根上的坡地少有耕田，林下作物和街巷集中在根间的低地。');
            }
        }
        if (world.M?.surface) {
            const magic = sampleMagicSurface(world, input.frame, toG, toL);
            if (magic) input.magicSurface = magic;
        }
        if (c.magicCity) {
            input.city.magicCity = c.magicCity;
            const {key,level,colleges,workshop,color}=c.magicCity;
            input.city.wonderSig += '|' + [key,level,colleges,workshop,color].join('|');
        }
        input.adapterMs = +(performance.now() - t0).toFixed(1);
        return input;
    }
    // 海港定位可落在世界格的海洋一侧。海格没有陆地群系，取以公里计最近的有效陆格。
    // 仅传递移窗后的地貌采样，绝不将世界栅格的缓冲区转交给城图线程。
    function sampleMagicSurface(world: any, frame: {half:number; cell:number; n:number},
                                toG: (x:number,y:number)=>number[], toL: (gx:number,gy:number)=>number[]) {
        const { surface, sites, seed } = world.M, { W, H } = world.P;
        const { half, cell, n } = frame;
        const zone = new Uint8Array(n*n), strength = new Uint8Array(n*n);
        const totals = new Float64Array(G.DataNaturals.regions.length);
        let dominant = 0;
        for (let j = 0; j < n; ++j) for (let i = 0; i < n; ++i) {
            const [gx,gy] = toG(i*cell-half,j*cell-half);
            // 与世界图相同，按世界格心插值。主导类型取权重最大的格，只累加同类强度。
            const ix = M.floor(gx-.5), iy = M.floor(gy-.5), k = j*n+i;
            const x0 = ((ix%W)+W)%W, x1 = (x0+1)%W;
            const row0 = clamp(iy,0,H-1)*W, row1 = clamp(iy+1,0,H-1)*W;
            const a=row0+x0, b=row0+x1, c=row1+x0, d=row1+x1;
            const S=surface.strength, Z=surface.zone;
            if (!(Z[a]|Z[b]|Z[c]|Z[d])) continue;
            const tx=gx-.5-ix, ty=gy-.5-iy;
            const ka=S[a]*(1-tx)*(1-ty), kb=S[b]*tx*(1-ty), kc=S[c]*(1-tx)*ty, kd=S[d]*tx*ty;
            const hi=M.max(ka,kb,kc,kd), z=Z[hi===ka?a:hi===kb?b:hi===kc?c:d];
            if (!hi || !z) continue;
            zone[k] = z;
            strength[k] = M.round((Z[a]===z?ka:0)+(Z[b]===z?kb:0)+(Z[c]===z?kc:0)+(Z[d]===z?kd:0));
            if (!strength[k]) { zone[k]=0; continue; }
            totals[z] += strength[k];
            if (totals[z] > totals[dominant]) dominant = z;
        }
        if (!dominant) return null;
        let eye, phase, spin, nearest = Infinity;
        for (const site of sites || []) {
            if (site.metrics?.region !== dominant && !(dominant === 1 && site.proto === 'magic-maelstrom')) continue;
            const [x,y] = toL(site.x,site.y), distance2 = x*x+y*y;
            if (distance2 >= nearest) continue;
            nearest = distance2;
            phase = site.metrics?.phase;
            spin = site.metrics?.spin;
            if (dominant === 1) eye = [x,y];
        }
        return { zone, strength, seed: seed >>> 0, eye, phase, spin };
    }
    function climateLandCell(P: { W: number; H: number }, Cl: { koppen: ArrayLike<number> }, gx: number, gy: number, kmX: number, kmY: number): number {
        const W = P.W, H = P.H, x = M.floor(gx), y = M.max(0, M.min(H - 1, M.floor(gy)));
        const at = (xx: number, yy: number) => yy * W + ((xx % W) + W) % W;
        const home = at(x, y);
        if (Cl.koppen[home] !== 255) return home;
        let closest = home, distance = Infinity;
        for (let yy = M.max(0, y - 3); yy <= M.min(H - 1, y + 3); yy++)
            for (let xx = x - 3; xx <= x + 3; xx++) {
                const i = at(xx, yy);
                if (Cl.koppen[i] === 255) continue;
                const d = ((xx + 0.5 - gx) * kmX) ** 2 + ((yy + 0.5 - gy) * kmY) ** 2;
                if (d < distance) { distance = d; closest = i; }
            }
        return closest;
    }
    // 与世界地图的群岛命名一致，邻近海域至少有三座独立岛屿。连到搜索区边缘的陆块可能是大陆或半岛，
    // 八邻域会把窄地峡算作陆地连接。只读世界高程，远岛不会被移入城图。
    function hasOffshoreIslands(P: any, center: any, kmX: any, kmY: any) {
        const radius = M.min(10, (P.W - 1) >> 1), side = 2 * radius + 1;
        const dry = new Uint8Array(side * side), queue = [];
        const cx = center % P.W, cy = M.floor(center / P.W);
        for (let y = 0; y < side; y++) {
            const yy = cy + y - radius;
            if (yy < 0 || yy >= P.H) continue;
            for (let x = 0; x < side; x++)
                dry[y * side + x] = (P.elev[yy * P.W + (cx + x - radius + P.W) % P.W] > 0) as any;
        }
        let islands = 0;
        const reach = 6 * M.min(kmX, kmY);
        for (let i = 0; i < dry.length; i++) {
            if (!dry[i]) continue;
            let open = false, near = false;
            queue.length = 0; queue.push(i); dry[i] = 0;
            for (let head = 0; head < queue.length; head++) {
                const k = queue[head], x = k % side, y = M.floor(k / side), yy = cy + y - radius;
                if (!x || !y || x === side - 1 || y === side - 1 || !yy || yy === P.H - 1) open = true;
                if (M.hypot((x - radius) * kmX, (y - radius) * kmY) <= reach) near = true;
                for (let ny = M.max(0, y - 1); ny <= M.min(side - 1, y + 1); ny++)
                    for (let nx = M.max(0, x - 1); nx <= M.min(side - 1, x + 1); nx++) {
                        const j = ny * side + nx;
                        if (dry[j]) { dry[j] = 0; queue.push(j); }
                    }
            }
            if (!open && near && ++islands >= 3) return true;
        }
        return false;
    }
    // 湖面本身不证明有可灌溉的淡水。从原世界湖格循水流查出水口，内流湖与直接通海的水面不作水源。
    function lakeOutflowSampler(P: GeoInput['P'], Hy: GeoInput['Hy']) {
        const { W, H } = P, lake = Hy.lake;
        const hasOutlet = Hy.down && HydroRegime.lakeOutflow(Hy, i => P.elev[i] > 0);
        return (gx: number, gy: number) => {
            if (!lake || !hasOutlet) return false;
            // 插值岸线可伸进相邻陆格，按与湖岸插值相同的四个格心找最近湖格。
            const x0 = M.floor(gx - 0.5), y0 = M.floor(gy - 0.5);
            let near = -1, distance = Infinity;
            for (let yy = M.max(0, y0); yy <= M.min(H - 1, y0 + 1); yy++)
                for (let xx = x0; xx <= x0 + 1; xx++) {
                    const i = yy * W + ((xx % W) + W) % W;
                    const d = (xx + 0.5 - gx) ** 2 + (yy + 0.5 - gy) ** 2;
                    if (lake[i] && d < distance) { distance = d; near = i; }
                }
            return near >= 0 && hasOutlet(near);
        };
    }
    /* 城址四周 5×5 个世界格的起伏量级（标准差）与坡向：城图按这个量级把地形放大细分 */
    function regionStats(P: any, W: any, H: any, c: any, kmX: any, kmY: any) {
        const E = P.elev, cx = M.floor(c.x), cy = M.floor(c.y), at = (i: any, j: any) => { j = M.max(0, M.min(H - 1, j)); i = ((i % W) + W) % W; return M.max(0, E[j * W + i]); };
        let s = 0, s2 = 0, n = 0, lo = Infinity, hi = -Infinity;
        for (let dj = -2; dj <= 2; dj++)
            for (let di = -2; di <= 2; di++) {
                const e = at(cx + di, cy + dj);
                s += e; s2 += e * e; n++;
                lo = M.min(lo, e); hi = M.max(hi, e);
            }
        const mean = s / n, sigma = M.sqrt(M.max(0, s2 / n - mean * mean));
        const gx = (at(cx + 1, cy) - at(cx - 1, cy)) / (2000 * kmX), gy = (at(cx, cy + 1) - at(cx, cy - 1)) / (2000 * kmY);
        return { sigma: +sigma.toFixed(1), relief: +(hi - lo).toFixed(1), mean: +mean.toFixed(1), gx: +gx.toFixed(6), gy: +gy.toFixed(6) };
    }
    function segBox(x0: number, y0: number, x1: number, y1: number, m: number): boolean { return !!clipSegment(x0, y0, x1, y1, m); }
    function clipSegment(x0: number, y0: number, x1: number, y1: number, m: number): [number, number] | null {
        if (M.min(x0, x1) > m || M.max(x0, x1) < -m || M.min(y0, y1) > m || M.max(y0, y1) < -m) return null;
        let t0 = 0, t1 = 1;
        const dx = x1 - x0, dy = y1 - y0;
        for (const [p, q] of [[-dx, x0 + m], [dx, m - x0], [-dy, y0 + m], [dy, m - y0]]) {
            if (p === 0) {
                if (q < 0)
                    return null;
                continue;
            }
            const r = q / p;
            if (p < 0) {
                if (r > t1)
                    return null;
                if (r > t0)
                    t0 = r;
            }
            else {
                if (r < t0)
                    return null;
                if (r < t1)
                    t1 = r;
            }
        }
        return t1 > t0 ? [t0, t1] : null;
    }
    interface SettlementNameBank {
        id?: string;
        n?: { cities?: string[]; regions?: string[]; streets?: string[] };
        cities?: string[];
        regions?: string[];
        streets?: string[];
        c?: { roots?: string[]; prefixes?: string[]; suffixes?: string[] };
    }
    interface SettlementReligion {
        name: string;
        lib?: string;
        type?: string;
        holy?: string;
        holyList?: string[];
        pontiffs?: string[];
        symbol?: string;
    }
    // 隔层城图只读所在层。地表世界提供星球半径，其余地势、交通、经济、名称与年代全部取自本层。
    function settlementNaming(lib: SettlementNameBank, rel?: SettlementReligion | null) {
        // 世界库快照平铺地名，历史文化原库的地名在 n 中。
        const nn = lib.n || lib, comp = lib.c || {};
        const stems = [...(nn.cities || []), ...(nn.regions || [])].map(x => String(x).replace(/(城|镇|村|州|府|郡|平原|高原|盆地|地区)$/, '')).filter(Boolean).slice(0, 60);
        const streets = [];
        if (nn.streets?.length)
            streets.push(...nn.streets);
        else
            for (const st of stems)
                for (const end of ['街', '路', '大街', '巷'])
                    streets.push(st + end);
        return { libraryId: lib.id, roots: (comp.roots && comp.roots.length ? comp.roots : stems).slice(0, 80), prefixes: (comp.prefixes || []).slice(0, 40), suffixes: (comp.suffixes || []).slice(0, 40), streets: streets.slice(0, 220),
            faith: rel ? { name: rel.name, lib: rel.lib || '', type: rel.type || '', holy: rel.holy || '', holyList: (rel.holyList || []).slice(0, 12), pontiffs: (rel.pontiffs || []).slice(0, 20), symbol: rel.symbol || '' } : null };
    }
    interface SurveyLayer {
        seed:number; kind:'cave'|'seabed'; W:number; H:number; f:number; year:number;
        height:ArrayLike<number>;terrain:ArrayLike<number>;legend:{name:string}[];
        flow:ArrayLike<number>;heat:ArrayLike<number>;water:ArrayLike<number>;
        food:ArrayLike<number>;ore:ArrayLike<number>;wonders:DeepLandmark[];
    }

    function deepStructure(layer:SurveyLayer, site:DeepLandmark, year:number) {
        const def=G.DataWonders.PRECINCT_BY_ID[site.proto];
        const size={w:def.size.w[0],d:def.size.d[0],h:def.size.h[0]};
        return briefWonder({
            proto:site.proto,base:def.base,id:String(site.y*layer.W+site.x),size,
            x:(site.x+.5)*layer.f,y:(site.y+.5)*layer.f,start:site.year,done:site.year,
            name:site.name,form:site.name,mat:'stone',culture:def.tradition,
            now:G.DataWonders.deepChange(site,year)?.state,prestige:91
        },layer.seed)!;
    }

    function deepSurvey(radius:number,layer:SurveyLayer,c:{x:number;y:number},half:number) {
        const {W,H}=layer,id=c.y*W+c.x;
        const n=clamp(M.round(2*half/24)|1,97,225), cell=2*half/(n-1);
        const cellKm=2*M.PI*radius/W, lat=90-180*(c.y+.5)/H;
        const kmX=M.max(.05,M.cos(lat*M.PI/180))*cellKm, kmY=M.PI*radius/H;
        const indexAt=(dx: number,dy: number)=>clamp(c.y+dy,0,H-1)*W+(c.x+W+dx)%W;
        const geology=layer.terrain[id], z=layer.height[id], terrain=layer.legend[geology].name;
        const bed=(u: number,v: number)=>layer.height[indexAt(u,v)];
        // 以本层的相对高差塑造建城台地。海底的负海拔是海深，不是城内水面。
        const gx=clamp((bed(1,0)-bed(-1,0))/(kmX*2000),-.042,.042);
        const gy=clamp((bed(0,1)-bed(0,-1))/(kmY*2000),-.042,.042);
        const elevation=new Float32Array(n*n), land=new Float32Array(n*n).fill(100);
        const waterKind=new Uint8Array(n*n), wetland=new Float32Array(n*n), freshLake=new Uint8Array(n*n);
        const mean=160+half*M.hypot(gx,gy)*1.5;
        for(let j=0;j<n;j++)for(let i=0;i<n;i++) elevation[j*n+i]=mean+(i*cell-half)*gx+(j*cell-half)*gy;
        return {n,cell,cellKm,kmX,kmY,lat,indexAt,geology,z,terrain,gx,gy,elevation,land,waterKind,wetland,freshLake,mean};
    }

    function buildDeepSite(world:{cfg:{radius:number}},layer:SurveyLayer,index:number,worldKey:string,year=layer.year){
        const t0=performance.now(), site=layer.wonders[index];
        if(!site || year<site.year)throw Error('该年尚未出现这处奇观');
        const {W,H,kind,seed}=layer,cave=kind==='cave',id=site.y*W+site.x;
        const monument=site.city===undefined?null:deepStructure(layer,site,year);
        // Reserve the outer survey for the rest of the same cave or seabed.
        const siteHalf=monument?790:1100;
        const half=siteHalf*(monument?1.5:2);
        const {n,cell,cellKm,kmX,kmY,lat,geology,z,terrain,gx,gy,elevation,land,waterKind,wetland,freshLake,mean}=
            deepSurvey(world.cfg.radius,layer,site,half);
        const x=(site.x+.5)*layer.f,y=(site.y+.5)*layer.f;
        const heading=M.atan2(-gy,-gx);
        const deep={kind,terrain,geology,level:z,seed:seed^id,domes:0,aquatic:!cave,directions:[],residents:[],
            ore:layer.ore[id],flow:layer.flow[id],water:layer.water[id],heat:layer.heat[id],food:layer.food[id]};
        const relief=64+deep.ore;
        const lib={id:kind,label:terrain,plan:{tradition:cave?'dwarven':'astral',plan:'organic',wall:'none',moat:'none',suburb:'none'}};
        const naturalSite=monument?null:{
            worldSeed:seed,id:String(id),proto:site.proto,name:site.name,x,y,siteHalf,siteMode:'landmark-ground',
            roadPolicy:'none',skipDerivedGates:true,cat:site.category,holyRel:-1,
            metrics:{elev:z,drop:relief,q:0,areaKm2:0,isIce:false},
            geoMeta:{heading,seaHeading:heading,widthM:60,reliefM:relief,isIce:false,hasHolyShrine:false}
        };
        const wonderSite=monument?{...monument,entryHeading:heading,skipDerivedGates:true,
            roadPolicy:monument.now==='lost'?'none':'trail',compoundRadius:G.DataWonders.PRECINCT_BY_ID[site.proto].compoundRadius}:null;
        const city={name:site.name,population:0,tier:'site',type:'site',capital:false,seat:false,lib,
            naming:{libraryId:kind,roots:[],prefixes:[],suffixes:[],streets:[],faith:null},realm:null,deep,
            naturalSite,wonderSite,wonders:monument?[monument]:[],microWorks:[],station:null,wonderCity:null,
            wonderSig:[kind,seed,id,site.proto,monument?.now].join('|')};
        return {schema:'town-input-v1',key:{worldSeed:seed,gridW:W,gridH:H,worldKey:kind+'|'+worldKey,cityIndex:7000000+index,year},
            city,frame:{half,n,cell,latitude:lat,gx:site.x+.5,gy:site.y+.5,cellKm,
                originX:x,originY:y,metresX:kmX*1000/layer.f,metresY:kmY*1000/layer.f},
            region:{mean,sigma:24+deep.ore*.32,relief,gx,gy,archipelago:false},elevation,land,waterKind,wetland,freshLake,rivers:[],roads:[],
            climate:{koppen:'',koppenName:'',biome:4,tempC:cave?13:4,precipMm:0,snowLineM:9000,snow:0,veg:0,agri:0},
            names:{rivers:[]},derived:[site.condition,site.desc],adapterMs:+(performance.now()-t0).toFixed(1)};
    }

    function buildDeep(world: any,layer: any,index: number,worldKey: string,year:number=layer.year) {
        const t0=performance.now(), citySite=layer.cities[index];
        const frame=citySite?.timeline.findLast((t:{year:number})=>t.year<=year);
        if(!frame) throw Error('该年尚未建立这座城');
        const c={...citySite,...frame};
        const {kind,W,H}=layer, cave=kind==='cave';
        const pop=c.pop, id=c.y*W+c.x, state=layer.countries[c.country-1];
        const half=clamp(M.round(840+M.sqrt(pop/11000/M.PI)*2400),1250,6100);
        const {n,cell,cellKm,kmX,kmY,lat,indexAt,geology,z,terrain,gx,gy,elevation,land,waterKind,wetland,freshLake,mean}=
            deepSurvey(world.cfg.radius,layer,c,half);
        const wonders=(layer.wonders as DeepLandmark[])
            .filter(site=>site.city===index && site.year<=year && site.x===c.x && site.y===c.y)
            .map(site=>deepStructure(layer,site,year));
        const roads=[], directions=[];
        for(const road of layer.roads) {
            if(road.year>year || (road.a!==index && road.b!==index))continue;
            const points=road.a===index ? road.points : road.points.slice().reverse();
            const pts=[];
            for(let i=1;i<points.length;i++) {
                const a=points[i-1], b=points[i];
                const ax=wrapD(a[0]-c.x,W)*kmX*1000, ay=(a[1]-c.y)*kmY*1000;
                const dx=wrapD(b[0]-a[0],W)*kmX*1000,dy=(b[1]-a[1])*kmY*1000;
                const cut=clipSegment(ax,ay,ax+dx,ay+dy,half*1.4);
                if(!cut) break;
                if(!pts.length)pts.push(ax,ay);
                pts.push(ax+dx*cut[1],ay+dy*cut[1]);
                if(cut[1]<1)break;
            }
            if(pts.length<4)continue;
            directions.push(M.atan2(pts[pts.length-1],pts[pts.length-2]));
            roads.push({cls:road.shipments.some((t:{year:number})=>t.year===frame.year)?'trunk':'regional',pts:Float32Array.from(pts)});
        }
        const civ=layer.cultures[c.dominant];
        const roots=cave ? ['灰岩','滴石','石拱','石笋','萤菌','灯泉','晶脉','暗河'] :
            ['蓝潮','珠贝','银鳍','穹灯','星藻','潮汐','鲸歌','海螺'];
        const streets=roots.flatMap(s=>(cave ? ['巷','长廊','石阶'] : ['廊','栈道','环道']).map(t=>s+t));
        const deep={kind,terrain,geology,level:z,seed:c.seed,domes:c.domes,aquatic:c.aquatic,source:c.source,directions,
            residents:layer.species.map((s: {id:string;label:string},i: number)=>({id:s.id,label:s.label,pop:c.composition[i]})).filter((s: {pop:number})=>s.pop>0),
            ore:layer.ore[id],flow:layer.flow[id],water:layer.water[id],heat:layer.heat[id],food:layer.food[id]};
        const lib={id:civ.libraryId,label:civ.library,
            plan:{tradition:cave?'dwarven':'astral',plan:cave||c.aquatic?'organic':'radial',
                wall:cave?'follow':'none',moat:'none',suburb:c.aquatic?'ribbon':'none'}};
        const sourceLib = G.NameGen.libraries(world.cfg).find((l: { id: string })=>l.id===lib.id) || null;
        const naming = sourceLib ? settlementNaming(sourceLib) :
            {libraryId:lib.id,roots,prefixes:[],suffixes:[],streets,faith:null};
        const city={name:c.name,population:pop,tier:pop>=100000?'metropolis':pop>=10000?'city':'town',
            type:kind,capital:!!c.capital,seat:layer.provinces[c.province-1].capital===index,era:year>=4780?'industrial':year>=4450?'preindustrial':year>=3500?'medieval':'ancient',lib,naming,culture:civ.name,species:civ.species,
            country:state.name,religion:civ.religion,realm:null,wonders,wonderCity:null,microWorks:[],station:null,deep,
            wonderSig:[kind,layer.seed,c.seed,pop,c.domes,civ.species,lib.id,...wonders.map(w=>w.id+":"+w.now)].join('|')};
        const rivers=[];
        if(cave) {
            // 河岸洞市建在相邻干地上。按邻接地下水格所在方位落伏流或岩湖岸。
            const bank=[[1,0],[-1,0],[0,1],[0,-1]].find(([u,v])=>[4,5].includes(layer.terrain[indexAt(u,v)]));
            if(bank) {
                const [u,v]=bank, j=indexAt(u,v), lake=layer.terrain[j]===5;
                if(lake)for(let row=0;row<n;row++)for(let col=0;col<n;col++){
                    const x=col*cell-half,y=row*cell-half,k=row*n+col;
                    const coast=half*(.37+.065*M.sin(6*(y*u-x*v)/half))-(x*u+y*v);
                    land[k]=clamp(coast,-100,100);
                    if(coast<0) {waterKind[k]=2;freshLake[k]=1;elevation[k]=mean+coast*.07;}
                } else {
                    const pts=[-1.3,-.55,.05,.56,1.3].flatMap(t=>{
                        const tide=.33+.084*M.sin(6*t);
                        return [(u*tide-v*t)*half,(v*tide+u*t)*half,12+.32*layer.water[j]];
                    });
                    rivers.push({pts:Float32Array.from(pts),mouth:false});
                }
            }
        }
        const derived=[cave ? '拱厅之间留出承顶岩柱，岩壁下的菌床沿通风巷分布。' : c.aquatic ? '水生居民沿礁盘和海床凹地定居，潮道直接连通各处养殖区。' : '城镇沿海床台地铺展，透明耐压穹顶由密闭通廊相接。'];
        if(deep.residents.length)derived.push('居民分布　'+deep.residents.map((s: any)=>s.label+' '+s.pop+' 人').join('，')+'。');
        return {schema:'town-input-v1',key:{worldSeed:layer.seed,gridW:W,gridH:H,worldKey:kind+'|'+worldKey,cityIndex:index,year},
            city,frame:{half,n,cell,latitude:lat,gx:c.x+.5,gy:c.y+.5,cellKm,
                originX:(c.x+.5)*layer.f,originY:(c.y+.5)*layer.f,metresX:kmX*1000/layer.f,metresY:kmY*1000/layer.f},
            region:{mean,sigma:24+deep.ore*.32,relief:64+deep.ore,gx,gy,archipelago:false},
            elevation,land,waterKind,wetland,freshLake,rivers,roads,
            climate:{koppen:'',koppenName:'',biome:4,tempC:c.temperature,precipMm:0,snowLineM:9000,snow:0,veg:0,agri:deep.food/100},
            names:{rivers:rivers.map(({pts})=>({name:'伏流',x:pts[6],y:pts[7]}))},derived,adapterMs:+(performance.now()-t0).toFixed(1)};
    }
    function transfers(input: any) {
        const out = [input.elevation.buffer, input.land.buffer, input.waterKind.buffer, input.wetland.buffer];
        if (input.freshLake) out.push(input.freshLake.buffer);
        if (input.arable) out.push(input.arable.buffer);
        if (input.realm) out.push(input.realm.zone.buffer,input.realm.strength.buffer);
        if (input.ancientGround?.roots) out.push(input.ancientGround.roots.buffer,input.ancientGround.shade.buffer);
        if (input.magicSurface) out.push(input.magicSurface.zone.buffer, input.magicSurface.strength.buffer);
        for (const r of input.rivers)
            out.push(r.pts.buffer);
        for (const r of input.roads)
            out.push(r.pts.buffer);
        return out;
    }
    G.CityInput = { projectSites, build, buildRegion, buildDeep, buildDeepSite, buildFort, buildWonder, buildWork, buildNatural, buildHeritage, transfers };
})(self);
