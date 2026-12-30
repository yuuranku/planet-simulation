/* Province travel uses real existing road/sea links and terrain travel in days. */
(function (G: any) {
    'use strict';
    // The settlement generator uses 500 residents for a permanent town.
    const minTownPopulation = 500;
    // 统一城乡分配，按整数留足至少 15% 乡村居民。迁移前反算能支撑现有城镇的最少人口。
    const townCapacity = (residents: number) => Math.floor(residents * 85 / 100);
    const residentsNeeded = (urban: number) => Math.ceil(urban * 100 / 85);
    const populationTier = (n: number) => n >= 100000 ? 'metropolis' : n >= 10000 ? 'city' : n >= minTownPopulation ? 'town' : 'site';
    function seatResidents(existing: number, rural: number) {
        if (existing + rural < minTownPopulation)
            return 0;
        return Math.max(existing, minTownPopulation, Math.min(3000, Math.round(rural * .08)));
    }
    // Use the same available ground for the terminal political decision and for the new town.
    function townSites(h: any, R: any, C: any, _year: number, P: any, Hy: any, regionF: any) {
        const occupied = new Set(), surface = G.NavigationOverland.surface(P, Hy);
        for (const c of C.cities)
            // 同址废城仍有历史归属，不能将它的细格改给另一国的新治所。
            if (c.idx >= 0)
                occupied.add(Math.floor(c.y) * P.W + ((Math.floor(c.x)%P.W)+P.W)%P.W);
        return (cell: number) => {
            const r = R.regionOf[cell];
            if (r <= 0 || !h.domain[cell]) return null;
            const x0 = cell % h.W * 2, y0 = Math.floor(cell / h.W) * 2;
            for (let j = 0; j < 4; j++) {
                const x = x0 + (j & 1) + .5, y = y0 + (j >> 1) + .5;
                const f = Math.floor(y) * P.W + Math.floor(x);
                if ((regionF && regionF[f] !== r) || P.elev[f] <= 0 || Hy.lake[f] || occupied.has(f) || !G.Society.settlementClimateAt(h, x, y) || !surface.segment(x, y, x, y, 0))
                    continue;
                return { r, cell, x, y };
            }
            return null;
        };
    }
    function seatLand(h: any, R: any, C: any, year: number, P: any, Hy: any, regionF: any) {
        const site = townSites(h, R, C, year, P, Hy, regionF);
        const land = Array(R.nR + 1);
        for (let cell = 0; cell < h.N; cell++) {
            const r = R.regionOf[cell];
            if (r <= 0 || !h.domain[cell]) continue;
            const score = h.hab[cell] - h.slopeN[cell] + R.improvements.towns[cell];
            if (land[r] && land[r].score >= score) continue;
            const spot = site(cell);
            if (spot) land[r] = { ...spot, score };
        }
        return land;
    }
    function tradingPorts(h: any, C: any) {
        const ports: any[] = [];
        C.cities.forEach((city: any,index: number)=>{
            if(!h.settlements[city.idx]?.ancientPort || !city.r) return;
            const links: any[] = [];
            for (const routes of [C.roads,C.lanes]) for(const path of routes) {
                if(path.sa!==index && path.sb!==index) continue;
                const other=C.cities[path.sa===index ? path.sb : path.sa];
                if(!other || other===city) continue;
                links.push({other,year:path.year,sea:path.kind==='sea'});
            }
            if(links.length) ports.push({city,index,links});
        });
        return ports;
    }
    // 航运、山道和集市使本区乡民向港口集中。通商后逐步形成，战乱断航就收缩。
    // 只在未分配的城镇人口额度内转移，从不新增区块居民。
    interface PortTown {
        idx: number; r: number; founded: number; ruined: number | null;
    }
    interface TradingPort {
        city: PortTown;
        links: readonly { year: number; other: PortTown; sea: boolean }[];
    }
    function settleHarbor(port: TradingPort, year: number, rural: number) {
        const alive=G.HistoryCities.cityExists;
        if(rural<=0 || !alive(port.city,year)) return 0;
        let activity=0;
        for(const link of port.links) {
            if(year<=link.year || !alive(link.other,year)) continue;
            activity+=(link.sea ? .035 : .018)*Math.min(1,(year-link.year)/125);
        }
        return Math.round(rural*Math.min(.15,activity));
    }
    interface UrbanDistrict {
        cell: number;
        treeCity?: boolean;
        pop: number;
    }
    function cityPopulations(h: { geoV?: number; popTotal: number; settlements: UrbanDistrict[] },
        R: GeoRegions & { weight: ArrayLike<number>; nature: { oasisTowns: number[] } },
        population: ArrayLike<number>, ports: readonly TradingPort[], year: number,
        cities?: readonly { idx: number; final: number }[]) {
        const limits = Float64Array.from(population, townCapacity);
        const total = new Float64Array(R.nR + 1), exact = new Float64Array(R.nR + 1), assigned = new Float64Array(R.nR + 1), out = new Float64Array(h.settlements.length);
        // 城市史给出当年资源可支持的城镇需求。乡村实际转入量仍受本区户口上限约束。
        const demand = (s: UrbanDistrict, i: number) =>
            (h.geoV ?? 1) >= 2 && cities?.[i]?.idx === i ? cities[i].final : s.pop || 0;
        // 先从本区可入城人口中划出树中城居民，余量再按原有比例分给其他城镇。
        h.settlements.forEach((s,i) => {
            const r = R.regionOf[s.cell];
            if (!r) return;
            if (s.treeCity) {
                out[i] = Math.min(s.pop, limits[r]);
                limits[r] -= out[i];
            } else total[r] += demand(s, i);
        });
        h.settlements.forEach((s, i) => {
            const r = R.regionOf[s.cell];
            if (!r || s.treeCity)
                return;
            const baseline = R.weight[r] * h.popTotal, factor = baseline > 0 ? population[r] / baseline : 0;
            exact[r] += demand(s, i) * Math.min(factor, limits[r] / Math.max(1, total[r]));
            const n = Math.min(limits[r], Math.round(exact[r]));
            out[i] = n - assigned[r];
            assigned[r] = n;
        });
        // 荒漠居民集中在泉边。只从本区尚未分配的乡村人口中补足绿洲城。
        for (const index of R.nature.oasisTowns) {
            const r = R.regionOf[h.settlements[index].cell];
            if (!r) continue;
            const rural = Math.max(0, limits[r] - assigned[r]);
            const settled = seatResidents(out[index], rural);
            if (settled > out[index]) {
                assigned[r] += settled - out[index];
                out[index] = settled;
            }
        }
        for(const port of ports || []) {
            const r=port.city.r;
            const n=settleHarbor(port,year,limits[r]-assigned[r]);
            out[port.city.idx]+=n;
            assigned[r]+=n;
        }
        return out;
    }
    function protectSeatCities(deadlines: any, provinces: any) { for (const p of provinces)
        for (const [year, city] of p.seatCities)
            if (city >= 0)
                deadlines[city] = Math.min(deadlines[city], year); }
    function landDays(edge: any, admin: any, road: boolean, speedMul: any) {
        const walk = G.HumanAnchors.travelDays(edge, null, null);
        const arid = Math.max(0, edge.arid || 0);
        const base = road ? Math.min(walk, edge.km / (admin.road || 90) * (1 + .08 * Math.max(0, edge.rough || 0) + .55 * arid)) : walk;
        return speedMul && speedMul < 1 ? base * speedMul : base;
    }
    const control = (days: number, budget: number) => Number.isFinite(days) ? Math.round(255 * Math.max(.12, Math.min(1, 1.1 - days / budget))) : 0;
    function regionControl(end: any) {
        return end.adminControl ||= Uint8Array.from(end.adminDays, (days: number) => control(days, end.adminBudget));
    }
    function presentValue(world: any, fine: number, cell: number, wantDays: boolean) {
        const cv = world.Cv, province = cv.provinceF[fine];
        if (province < 0) {
            const k = cv.countryF[fine];
            if (k>=0 && cv.directCountries?.has(k) && cv.country[cell]===k && cv.province[cell]<0)
                return wantDays ? cv.govDays[cell] : cv.gov[cell];
            return wantDays ? Infinity : 0;
        }
        const end = world.Hc?.Pol.end;
        if (!end || cv.recalculatedProvinces?.has(province))
            return wantDays ? cv.govDays[cell] : cv.gov[cell];
        const region = world.Hc.regionF[fine];
        if (region <= 0)
            return wantDays ? Infinity : 0;
        return wantDays ? end.adminDays[region] : regionControl(end)[region];
    }
    function create({ h, R, C, admin, workEdgeSpeed, routes }: any) {
        // 按道路实际经过的地区记录最早通车年份。
        const roadYear = new Float64Array(R.edges.length).fill(Infinity);
        const waterways: WaterRoute[][] = Array.from({ length: R.nR + 1 }, () => []);
        const seaChanges = new Map<number, Set<number>>();
        const edgeAt = (a: number, b: number) => { for (let k = R.off[a]; k < R.off[a + 1]; k++)
            if (R.nbr[k] === b && !R.edges[R.eid[k]].sea)
                return R.eid[k]; return -1; };
        const regionAt = (x: number, y: number) => { if (y < 0 || y >= h.H * 2)
            return 0; const w = h.W * 2; return R.regionOf[Math.floor(y / 2) * h.W + Math.floor((((x % w) + w) % w) / 2)] || 0; };
        function addRoad(rd: { year: number; lines: readonly Float32Array[] }) {
            if (!Number.isFinite(rd.year)) return;
            for (const line of rd.lines) {
                let previous = 0;
                for (let i = 2; i < line.length; i += 2) {
                    const x = line[i - 2], y = line[i - 1], dx = line[i] - x, dy = line[i + 1] - y;
                    if (Math.abs(dx) > h.W) {
                        previous = 0;
                        continue;
                    }
                    const cuts = [0, 1];
                    if (dx)
                        for (let z = Math.floor(Math.min(x, x + dx) / 2) * 2 + 2; z < Math.max(x, x + dx); z += 2)
                            cuts.push((z - x) / dx);
                    if (dy)
                        for (let z = Math.floor(Math.min(y, y + dy) / 2) * 2 + 2; z < Math.max(y, y + dy); z += 2)
                            cuts.push((z - y) / dy);
                    cuts.sort((a, b) => a - b);
                    for (let k = 0; k + 1 < cuts.length; k++) {
                        if (cuts[k + 1] - cuts[k] < 1e-12)
                            continue;
                        const t = (cuts[k] + cuts[k + 1]) / 2, r = regionAt(x + dx * t, y + dy * t);
                        if (r !== previous) {
                            const edge = r && previous ? edgeAt(previous, r) : -1;
                            if (edge >= 0 && rd.year < roadYear[edge]) {
                                roadYear[edge] = rd.year;
                            }
                        }
                        previous = r;
                    }
                }
            }
        }
        for (const rd of C.roads) addRoad(rd);
        const citiesByRegion: any[] = Array.from({ length: R.nR + 1 }, () => []);
        C.cities.forEach((c: any, i: number) => {
            if (!c.fort && c.idx >= 0 && h.settlements[c.idx] && c.r > 0)
                citiesByRegion[c.r].push(i);
        });
        const alive = G.HistoryCities.cityExists;
        // 同一批有向航段用于货运、治所响应和迁都。远洋发现后整批更新，不能沿用未开通的回程。
        const ports = new Set<WaterPort>();
        function setRoutes(links: readonly WaterRoute[]) {
            ports.clear();
            seaChanges.clear();
            for (const list of waterways) list.length = 0;
            for (const link of links) {
                waterways[link.a].push(link);
                if (!link.oneWay) waterways[link.b].push(link);
                for (const city of [link.start, link.end]) {
                    ports.add(city);
                    const year = city.ruined;
                    if (year == null || !Number.isFinite(year)) continue;
                    const affected = seaChanges.get(year) ?? new Set<number>();
                    affected.add(link.a);
                    affected.add(link.b);
                    seaChanges.set(year, affected);
                }
            }
        }
        setRoutes(routes);
        function protectTransportCities(deadlines: Float64Array) {
            for (const road of C.roads) {
                for (const c of [road.sa, road.sb])
                    if (c >= 0)
                        deadlines[c] = Math.min(deadlines[c], road.year);
            }
            // 已参加通航计算的港镇不能事后延迟建城，否则同一条航道在回放中会晚于首次调运。
            C.cities.forEach((city: WaterPort, i: number) => {
                if (ports.has(city)) deadlines[i] = Math.min(deadlines[i], city.founded);
            });
        }
        const budget = admin.response;
        function city(r: number, year: number, popAt: (i: number, year: number) => number) { let best = -1, bp = 0; for (const i of citiesByRegion[r] || []) {
            const c = C.cities[i];
            if (!alive(c, year))
                continue;
            const p = popAt(i, year);
            if (p > bp) {
                best = i;
                bp = p;
            }
        } return best; }
        function seat(regs: any, year: number, popAt: (i: number, year: number) => number, preferred: number = -1) { if (regs.includes(preferred) && city(preferred, year, popAt) >= 0)
            return preferred; let best = -1, bp = 0; for (const r of regs) {
            const i = city(r, year, popAt);
            if (i < 0)
                continue;
            const p = popAt(i, year);
            if (p > bp) {
                best = r;
                bp = p;
            }
        } return best; }
        function rollbackLimit(r: number, year: number, popAt: (i: number, year: number) => number, max: number, previous: number = -Infinity) { let allowed = 0; if (previous < year)
            max = Math.min(max, year - previous); while (allowed < max && city(r, year - allowed - 1, popAt) >= 0)
            allowed++; return allowed; }
        function reachable({ seat, id, owner, prov, year, core, limit=budget }: any) {
            const dist = new Map([[seat, 0]]), queue = new R.Heap(32);
            queue.push(seat, 0);
            const add = (b: number, d: number) => { if ((prov && prov[b] !== id) || (core && !core.has(b)) || owner[b] !== owner[seat] || d > limit || d >= (dist.get(b) ?? Infinity))
                return; dist.set(b, d); queue.push(b, d); };
            while (queue.n) {
                const a = queue.pop(), v = queue.top;
                if (v !== dist.get(a))
                    continue;
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    const eid = R.eid[k], ed = R.edges[eid];
                    if (ed.sea)
                        continue;
                    add(R.nbr[k], v + landDays(ed, admin, roadYear[eid] <= year, workEdgeSpeed ? workEdgeSpeed[eid] : 1));
                }
                for (const link of waterways[a]) {
                    const b = link.a === a ? link.b : link.a;
                    if (link.year > year || !alive(link.start, year) || !alive(link.end, year)) continue;
                    const days = link.daysAt ? link.daysAt(year) : link.days;
                    if (days !== undefined && Number.isFinite(days) && days >= 0) add(b, v + days);
                }
            }
            return dist;
        }
        // 行省以治所的响应时限为界。迁都则沿同一批当年可用的道路和海路测算核心区，
        // 只走当年的稳定辖区，新占前线不参与计算，也不能借其抄近路。
        function capital({seat,owner,year,people,km,range,core,candidates}: any) {
            if(core.size<5 || !candidates.length)return;
            const travel = (r: number) =>reachable({seat:r,owner,year,core,limit:Infinity});
            const home=travel(seat), districts: any[] = [];
            let population=0,area=0;
            for(const r of home.keys()) {
                if(!core.has(r))continue;
                const n=people(r);
                if(!(n>0)) continue;
                population+=n;
                area+=R.area[r];
                districts.push({r,n});
            }
            if(districts.length<5)return;
            // 兼顾辖下居民、辖区面积和每个区块的固定事务，避免一座超级城市或大片荒地独占决策。
            for(const d of districts)d.weight=.77*d.n/population+.15*R.area[d.r]/area+.08/districts.length;
            function burden(r: number) {
                let sum=0;
                for(const d of districts)sum+=d.weight*(km(r,d.r)/range)**2;
                return sum;
            }
            function days(routes: any) {
                let sum=0;
                for(const d of districts)sum+=d.weight*(routes.get(d.r)??Infinity);
                return sum;
            }
            const current=days(home), load=burden(seat);
            if(current<2 || load<.06 && current<3)return;
            const offers: any[] = [];
            for(const c of candidates)if(core.has(c.r) && home.has(c.r))
                offers.push({...c,load:burden(c.r)});
            // 大国先按地理负担预选，再逐城核算实际行程，避免穷举全图最短路。
            if(offers.length>14) {
                offers.sort((a,b)=>a.load*a.penalty-b.load*b.penalty || a.r-b.r);
                offers.length=14;
            }
            let winner: any, best = .83;
            for(const c of offers) {
                const next=days(travel(c.r));
                if(current-next<Math.max(.7,current*.13))continue;
                const score=(.70*next/current+.30*(1+c.load)/(1+load))*c.penalty;
                if(score<best) {
                    best=score;
                    winner={r:c.r,city:c.city,coreCount:districts.length,before:Math.round(current*10)/10,after:Math.round(next*10)/10};
                }
            }
            return winner;
        }
        return { city, seat, rollbackLimit, reachable, capital, budget, roadYear, addRoad, setRoutes, seaChanges, protectTransportCities };
    }
    G.HistoryAdministration = { create, tradingPorts, settleHarbor, townCapacity, residentsNeeded, populationTier, minTownPopulation, seatResidents, townSites, seatLand, cityPopulations, protectSeatCities, landDays, control, regionControl, presentValue };
})(typeof self !== 'undefined' ? self : globalThis);
