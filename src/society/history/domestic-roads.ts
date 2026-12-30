/* 用当年疆域核对主要城市间的陆路。竣工当轮更新交通图，不能在推演完成后倒填修路年份。 */
(function (scope: typeof globalThis) {
    'use strict';
    const MAX_SEARCH = 220, PER_POLITY = 8;
    interface Point { x: number; y: number }
    interface RoadCity extends Point {
        idx: number; r: number; tier: string; founded: number; ruined: number | null; fort?: boolean;
    }
    interface RoadRecord {
        id: number; imp: string; year: number; sa: number; sb: number; lines: Float32Array[];
    }
    interface State {
        id: number;
        caps: readonly { city: number }[];
    }
    interface RoadLayer {
        hist: {
            W: number;
            settlements: GeoHistoryInput['settlements'];
            roads: { domestic?: boolean | number; imp: string; lines: Float32Array[]; sa: number; sb: number }[];
        };
        roads: Record<string, Float32Array[]>;
        domesticLines?: Record<string, Float32Array[]> | null;
        creation?: { layers?: readonly string[] };
        cities: (Point & { tier?: string })[];
    }
    type RoadWorld = Pick<GeoInput, 'P' | 'Hy' | 'Cl'> & { Hy: RoadHydroSoc; Cl: { P?: ArrayLike<number> }; cfg: GeoConfig };
    const G = scope as typeof scope & {
        NavigationOverland: {
            surface(P: RoadWorld['P'], Hy: RoadWorld['Hy']): Parameters<typeof connectRoads>[4];
            create(world: RoadWorld): {
                route(request: {
                    from: Point; to: Point; maxKmPerDay: number; maxDays: number;
                    cellPen(i: number): number;
                    segmentCost(edge: { km: number; climb: number; terrainFactor: number; grade: number }): number;
                }): { pts: Float32Array } | null;
            };
        };
        Society: { connectRoads: typeof connectRoads; roadApproaches: typeof roadApproaches; shapeRoad: typeof shapeRoad };
        HistoryCities: { roadRecord(raw: RoadLayer['hist']['roads'][number], id: number, year: number): RoadRecord };
        HistoryRoads: { reset: typeof reset; plan: typeof plan };
    };
    // 重摇时先清理上一轮追加的道路，避免它被当成初始交通参与地理汇总或城市编年。
    function reset(Cv: RoadLayer) {
        const h = Cv.hist;
        if (h.roads?.some(r => r.domestic != null)) h.roads = h.roads.filter(r => r.domestic == null);
        if (Cv.domesticLines) {
            for (const k in Cv.domesticLines) {
                const set = new Set(Cv.domesticLines[k]);
                Cv.roads[k] = (Cv.roads[k] || []).filter(l => !set.has(l));
            }
            Cv.domesticLines = null;
        }
    }
    function plan(world: RoadWorld & { Cv: RoadLayer }, R: {regionOf: ArrayLike<number>; pot: ArrayLike<number>},
        C: {cities: RoadCity[]; roads: RoadRecord[]}, E: number) {
        const { P, Hy, Cl, Cv, cfg } = world, h = Cv.hist;
        if (Cv.creation?.layers?.includes('roads') || !h.roads || !G.NavigationOverland) return null;
        const { W, H } = P;
        const overland = G.NavigationOverland.create({ P, Cl, Hy, cfg });
        const wrapD = (d: number) => d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
        function km(a: Point, b: Point) {
            const la = (.5 - a.y / H) * Math.PI, lb = (.5 - b.y / H) * Math.PI;
            const dl = wrapD(b.x - a.x) * 2 * Math.PI / W;
            const s = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2;
            return 2 * cfg.radius * Math.asin(Math.sqrt(Math.min(1, s)));
        }
        const cities = C.cities;
        const exists = (c: RoadCity, y: number) => c && c.founded <= y && (c.ruined == null || y < c.ruined);
        const cityByIdx = new Map<number, RoadCity>();
        const alive = (idx: number, year: number) => {
            const city = cityByIdx.get(idx);
            return idx < 0 || !!city && exists(city, year);
        };
        const regionAt = (i: number) => R.regionOf[(Math.floor(i / W) >> 1) * h.W + ((i % W) >> 1)];
        const regAt = (x: number, y: number) => {
            const yy = Math.floor(y);
            return yy < 0 || yy >= H ? 0 : regionAt(yy * W + ((Math.floor(x) % W) + W) % W);
        };
        // 城市挂到附近的道路端点上（与导航同样的 1/20 格取整）
        const keyOf = (x: number, y: number) => (Math.round((((x % W) + W) % W) * 20) % (W * 20)) + ',' + Math.round(y * 20);
        let searches = 0, added = 0;
        const newLines: Record<'regional' | 'local', Float32Array[]> = { regional: [], local: [] };
        const surface = G.NavigationOverland.surface(P, Hy);
        const dry = (ax: number,ay: number,bx: number,by: number) => surface.segment(ax,ay,bx,by,0);
        const snapshots = [.6, .8, .95].map(f => Math.round(E * f));
        let next = 0;
        function step(T: number, owner: ArrayLike<number>, states: readonly State[], addRoad: (rd: RoadRecord) => void) {
            if (next >= snapshots.length || T < snapshots[next] || searches >= MAX_SEARCH) return;
            while (next < snapshots.length && snapshots[next] <= T) next++;
            const ownerOf = (r: number) => r > 0 ? owner[r] : -2;
            for (const c of cities) if (c.idx >= 0) cityByIdx.set(c.idx, c);
            const roads = C.roads.filter(r => r.year <= T && alive(r.sa, T) && alive(r.sb, T));
            const approaches = G.Society.roadApproaches(W,dry);
            for (const road of roads) for (const line of road.lines) approaches.remember(line);
            const ownerOfRoad = new Map<RoadRecord, number>();
            for (const r of roads) {
                let o = -1, mixed = false;
                for (const line of r.lines)
                    for (let i = 0; i < line.length; i += 2) {
                        const q = ownerOf(regAt(line[i], line[i + 1]));
                        if (q < 0)
                            continue;
                        if (o < 0)
                            o = q;
                        else if (q !== o) {
                            mixed = true;
                            break;
                        }
                    }
                ownerOfRoad.set(r, mixed ? -9 : o);
            }
            // 各国的主要城市
            const byPolity = new Map<number, number[]>();
            function remember(p: number, i: number) {
                const c = cities[i];
                if (p < 0 || !c || c.idx < 0 || c.fort || !exists(c, T) || ownerOf(c.r) !== p) return;
                const ids = byPolity.get(p);
                if (!ids) byPolity.set(p, [i]);
                else if (!ids.includes(i)) ids.push(i);
            }
            cities.forEach((c, i) => {
                if (c.tier === 'metropolis' || c.tier === 'city') remember(ownerOf(c.r), i);
            });
            for (const q of states) {
                const cap = q.caps.at(-1);
                if (cap) remember(q.id, cap.city);
            }
            for (const [p, list] of byPolity) {
                if (list.length < 2 || searches >= MAX_SEARCH)
                    continue;
                // 本国道路（全程在本国或无主地）的端点并查集
                const par = new Map<string, string>();
                function find(key: string) {
                    let x = key;
                    while (par.has(x) && par.get(x) !== x) x = par.get(x)!;
                    return x;
                }
                function uni(a: string, b: string) {
                    const ra = find(a), rb = find(b);
                    if (ra !== rb) par.set(ra, rb);
                }
                const ends: [number, number, string][] = [];
                const eligible = roads.filter(r => { const o = ownerOfRoad.get(r); return o === p || o === -1; });
                const junctions = new Set<string>();
                for (const r of eligible)
                    for (const line of r.lines)
                        if (line.length >= 4) {
                            junctions.add(keyOf(line[0], line[1]));
                            junctions.add(keyOf(line[line.length - 2], line[line.length - 1]));
                        }
                for (const r of eligible) {
                    let first: string | null = null;
                    for (const line of r.lines) {
                        if (line.length < 4)
                            continue;
                        const a = keyOf(line[0], line[1]), b = keyOf(line[line.length - 2], line[line.length - 1]);
                        uni(a, b);
                        for (let i = 2; i < line.length - 2; i += 2) {
                            const k = keyOf(line[i], line[i + 1]);
                            if (junctions.has(k))
                                uni(a, k);
                        }
                        if (first)
                            uni(first, a);
                        else
                            first = a;
                        ends.push([line[0], line[1], a], [line[line.length - 2], line[line.length - 1], b]);
                    }
                }
                function component(i: number) {
                    const c = cities[i];
                    let best: string | null = null, bd = 1.6;
                    for (const [x, y, k] of ends) {
                        const d = Math.hypot(wrapD(x - c.x), y - c.y);
                        if (d < bd) {
                            bd = d;
                            best = k;
                        }
                    }
                    // 重合城址属于同一路口。零距离无需向寻路器申请只有一个顶点的道路。
                    return best ? find(best) : 'solo:' + keyOf(c.x, c.y);
                }
                const groups = new Map<string, number[]>();
                for (const i of list) {
                    const k = component(i);
                    if (!groups.has(k))
                        groups.set(k, []);
                    groups.get(k)!.push(i);
                }
                if (groups.size < 2)
                    continue;
                // 组间就近连线：先连最近的两组，直到全国连通或尝试次数用完
                const G0 = [...groups.values()], gp = G0.map((_, i) => i), gf = (i: number) => { while (gp[i] !== i)
                    i = gp[i] = gp[gp[i]]; return i; };
                const pairs: number[][] = [];
                const demand = (i: number) => {
                    const city = cities[i], r = city.r;
                    return 0.60 + (city.tier === 'metropolis' ? 0.42 : city.tier === 'city' ? 0.25 : 0.12) + 0.42 * R.pot[r];
                };
                for (let a = 0; a < G0.length; a++)
                    for (let b = a + 1; b < G0.length; b++) {
                        let best: [number, number, number, number] | null = null;
                        for (const i of G0[a])
                            for (const j of G0[b]) {
                                const d = km(cities[i], cities[j]);
                                if (d > 2600) continue;
                                const cost = d / Math.sqrt(demand(i) * demand(j));
                                if (!best || cost < best[3]) best = [d, i, j, cost];
                            }
                        if (best) pairs.push([best[0], a, b, best[1], best[2], best[3]]);
                    }
                pairs.sort((x, y) => x[5] - y[5] || x[0] - y[0]);
                let tries = 0;
                for (const [d, a, b, i, j] of pairs) {
                    if (gf(a) === gf(b))
                        continue;
                    if (tries >= PER_POLITY || searches >= MAX_SEARCH)
                        break;
                    tries++;
                    searches++;
                    const path = connect(cities[i], cities[j], p, d, owner);
                    const line = path && approaches.add(path);
                    if (!line)
                        continue;
                    gp[gf(a)] = gf(b);
                    const A = cities[i], B = cities[j];
                    const raw = { imp: 'regional', a: -1, b: -1, sa: A.idx, sb: B.idx, cells: [], lines: [line], domestic: p };
                    const road: RoadRecord = G.HistoryCities.roadRecord(raw, h.roads.length, T);
                    h.roads.push(raw);
                    C.roads.push(road);
                    addRoad(road);
                    added++;
                    if (exists(A, E) && exists(B, E))
                        newLines.regional.push(line);
                }
            }
            C.roads.sort((a, b) => a.year - b.year);
        }
        // 只走本国领土（无主荒野略贵）；他国领土不可通行
        function connect(A: Point, B: Point, p: number, d: number, owner: ArrayLike<number>) {
            const cp = (i: number) => {
                const r = regionAt(i);
                return r <= 0 || owner[r] < 0 ? 1.6 : owner[r] === p ? 1 : Infinity;
            };
            cp.max = 1.6;
            const segmentCost = ({ km: k, climb, terrainFactor, grade }:
                { km:number; climb:number; terrainFactor:number; grade:number }) =>
                k * terrainFactor * (grade > 0.12 ? 3 : 1) + climb / 250;
            // The historical city itself is the road endpoint. A detached land cell
            // across a narrow lake or inlet cannot substitute for this city.
            const a = { x: A.x, y: A.y }, b = { x: B.x, y: B.y };
            const r = overland.route({ from: a, to: b, segmentCost, maxKmPerDay: 1, maxDays: d * 2.6 + 150, cellPen: cp });
            if (r)
                return G.Society.shapeRoad(P, Hy, r.pts, 'regional', dry);
            return null;
        }
        // 终年报价前接通当时已有聚落。最终核定治所后，仅增补新设与升格城镇的入城路。
        const knownSites = new Set<number>();
        // 两次终局接入共用本次推演的地表，只复用有向边的通行判定。新增聚落、连通组和路径每次重新求解。
        const terminalEdges: RoadEdgesSoc = {};
        let access = 0, lateAccess = 0;
        function connectTerminal(addRoad?: (road: RoadRecord) => void) {
            for (const c of cities) if (c.idx >= 0) cityByIdx.set(c.idx, c);
            const open = C.roads.filter(r => r.year <= E && alive(r.sa, E) && alive(r.sb, E));
            const fresh = new Set<number>();
            const sites = Cv.cities.map((c, i) => {
                if (c.tier === 'site' || !alive(i, E)) return null;
                if (!knownSites.has(i)) fresh.add(i);
                return c;
            });
            if (!fresh.size) return;
            for (const i of fresh) knownSites.add(i);
            const approaches = G.Society.roadApproaches(W, dry);
            for (const road of open) for (const line of road.lines) approaches.remember(line);
            for (const edge of G.Society.connectRoads(P, Hy, sites, open, surface, Cl, terminalEdges)) {
                const {sa, sb, imp, lines}: {sa: number; sb: number; imp: 'regional' | 'local'; lines: Float32Array[]} = edge;
                if (!fresh.has(sa) && !fresh.has(sb)) continue;
                const line = approaches.add(lines[0]);
                if (!line) continue;
                lines[0] = line;
                const raw = { ...edge, a: h.settlements[sa].cell, b: h.settlements[sb].cell, cells: [], domestic: true };
                const road: RoadRecord = G.HistoryCities.roadRecord(raw, h.roads.length, E);
                C.roads.push(road);
                if (addRoad) addRoad(road);
                else lateAccess++;
                h.roads.push(raw);
                newLines[imp].push(...lines);
                access++;
            }
        }
        function finish() {
            connectTerminal();
            if (newLines.regional.length || newLines.local.length) {
                for (const [grade, lines] of Object.entries(newLines))
                    Cv.roads[grade] = (Cv.roads[grade] || []).concat(lines);
                Cv.domesticLines = newLines;
            }
            return { added: added + access, access, lateAccess, searches };
        }
        return { step, connectTerminal, finish };
    }
    G.HistoryRoads = { reset, plan };
})(typeof self !== 'undefined' ? self : globalThis);
