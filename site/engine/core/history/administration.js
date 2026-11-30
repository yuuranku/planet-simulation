/* Province travel uses real existing road/sea links and terrain travel in days. */
(function (G) {
    'use strict';
    // The settlement generator uses 500 residents for a permanent town.
    const minTownPopulation = 500;
    function seatResidents(existing, rural) {
        if (existing + rural < minTownPopulation)
            return 0;
        return Math.max(existing, minTownPopulation, Math.min(3000, Math.round(rural * .08)));
    }
    // Use the same available ground for the terminal political decision and for the new town.
    function seatLand(h, R, C, year, P, Hy, regionF) {
        const occupied = new Set(), land = Array(R.nR + 1);
        for (const c of C.cities)
            if (c.idx >= 0 && G.HistoryCities.cityExists(c, year))
                occupied.add(Math.floor(c.y) * P.W + Math.floor(c.x));
        for (let cell = 0; cell < h.N; cell++) {
            const r = R.regionOf[cell];
            if (r <= 0 || !h.domain[cell])
                continue;
            const score = h.hab[cell] - h.slopeN[cell];
            if (land[r] && land[r].score >= score)
                continue;
            const x0 = cell % h.W * 2, y0 = Math.floor(cell / h.W) * 2;
            for (let j = 0; j < 4; j++) {
                const x = x0 + (j & 1) + .5, y = y0 + (j >> 1) + .5;
                const f = Math.floor(y) * P.W + Math.floor(x);
                if ((regionF && regionF[f] !== r) || P.elev[f] <= 0 || Hy.lake[f] || occupied.has(f) || !G.Society.settlementClimateAt(h, x, y))
                    continue;
                land[r] = { r, cell, x, y, score };
                break;
            }
        }
        return land;
    }
    function cityPopulations(h, R, population) {
        const total = new Float64Array(R.nR + 1), exact = new Float64Array(R.nR + 1), assigned = new Float64Array(R.nR + 1), out = new Float64Array(h.settlements.length);
        h.settlements.forEach(s => { const r = R.regionOf[s.cell]; if (r)
            total[r] += s.pop || 0; });
        h.settlements.forEach((s, i) => {
            const r = R.regionOf[s.cell];
            if (!r)
                return;
            const baseline = R.weight[r] * h.popTotal, factor = baseline > 0 ? population[r] / baseline : 0;
            exact[r] += (s.pop || 0) * Math.min(factor, population[r] / Math.max(1, total[r]));
            const n = Math.min(population[r], Math.round(exact[r]));
            out[i] = n - assigned[r];
            assigned[r] = n;
        });
        return out;
    }
    function protectSeatCities(deadlines, provinces) { for (const p of provinces)
        for (const [year, city] of p.seatCities)
            if (city >= 0)
                deadlines[city] = Math.min(deadlines[city], year); }
    function landDays(edge, admin, road) {
        const walk = G.HumanAnchors.travelDays(edge, null, null);
        return road ? Math.min(walk, edge.km / (admin.road || 90) * (1 + .05 * Math.max(0, edge.rough || 0))) : walk;
    }
    const control = (days, budget) => Number.isFinite(days) ? Math.round(255 * Math.max(.12, Math.min(1, 1.1 - days / budget))) : 0;
    function regionControl(end) {
        return end.adminControl ||= Uint8Array.from(end.adminDays, days => control(days, end.adminBudget));
    }
    function presentValue(world, fine, cell, wantDays) {
        const cv = world.Cv, province = cv.provinceF[fine];
        if (province < 0)
            return wantDays ? Infinity : 0;
        const end = world.Hc?.Pol.end;
        if (!end || cv.recalculatedProvinces?.has(province))
            return wantDays ? cv.govDays[cell] : cv.gov[cell];
        const region = world.Hc.regionF[fine];
        if (region <= 0)
            return wantDays ? Infinity : 0;
        return wantDays ? end.adminDays[region] : regionControl(end)[region];
    }
    function create({ h, R, D, C, admin }) {
        const roadYear = new Float64Array(R.edges.length).fill(Infinity), sea = Array.from({ length: R.nR + 1 }, () => []), seaChanges = new Map();
        const edgeAt = (a, b) => { for (let k = R.off[a]; k < R.off[a + 1]; k++)
            if (R.nbr[k] === b && !R.edges[R.eid[k]].sea)
                return R.eid[k]; return -1; };
        const regionAt = (x, y) => { if (y < 0 || y >= h.H * 2)
            return 0; const w = h.W * 2; return R.regionOf[Math.floor(y / 2) * h.W + Math.floor((((x % w) + w) % w) / 2)] || 0; };
        for (const rd of C.roads) {
            const source = h.roads[rd.id];
            if (!source || !Number.isFinite(rd.year))
                continue;
            for (const line of source.lines || []) {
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
                        if (r && previous && r !== previous) {
                            const edge = edgeAt(previous, r);
                            if (edge >= 0)
                                roadYear[edge] = Math.min(roadYear[edge], rd.year);
                        }
                        previous = r;
                    }
                }
            }
        }
        const citiesByRegion = Array.from({ length: R.nR + 1 }, () => []);
        C.cities.forEach((c, i) => {
            if (!c.fort && c.idx >= 0 && h.settlements[c.idx] && c.r > 0)
                citiesByRegion[c.r].push(i);
        });
        const alive = G.HistoryCities.cityExists;
        const adminLanes = [];
        for (const lane of C.lanes) {
            if (lane.kind !== 'sea' || !(lane.km > 0) || D.NAV < 0)
                continue;
            const ca = C.cities[lane.sa], cb = C.cities[lane.sb], a = ca.r, b = cb.r;
            if (a === b)
                continue;
            const nav = D.NAV * D.NN, year = Math.max(lane.year, D.ideaA[nav + a], D.ideaA[nav + b]);
            if (year > D.E || !alive(ca, year) || !alive(cb, year))
                continue;
            const link = { a, b, ca, cb, year, days: lane.km / (admin.sea || 160) };
            sea[a].push(link);
            sea[b].push(link);
            adminLanes.push(lane);
            for (const c of [ca, cb])
                if (Number.isFinite(c.ruined)) {
                    if (!seaChanges.has(c.ruined))
                        seaChanges.set(c.ruined, new Set());
                    seaChanges.get(c.ruined).add(a);
                    seaChanges.get(c.ruined).add(b);
                }
        }
        function protectTransportCities(deadlines) {
            for (const road of C.roads) {
                for (const c of [road.sa, road.sb])
                    if (c >= 0)
                        deadlines[c] = Math.min(deadlines[c], road.year);
            }
            for (const lane of adminLanes) {
                // Retiming cannot delay an existing link already used by the province simulation.
                const deadline = Math.floor((lane.year - lane.delay) * 12 + 1e-7) / 12;
                for (const c of [lane.sa, lane.sb])
                    deadlines[c] = Math.min(deadlines[c], deadline);
            }
        }
        const budget = admin.response;
        function city(r, year, popAt) { let best = -1, bp = 0; for (const i of citiesByRegion[r] || []) {
            const c = C.cities[i];
            if (!alive(c, year))
                continue;
            const p = popAt(i, year);
            if (p > bp) {
                best = i;
                bp = p;
            }
        } return best; }
        function seat(regs, year, popAt, preferred = -1) { if (regs.includes(preferred) && city(preferred, year, popAt) >= 0)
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
        function rollbackLimit(r, year, popAt, max, previous = -Infinity) { let allowed = 0; if (previous < year)
            max = Math.min(max, year - previous); while (allowed < max && city(r, year - allowed - 1, popAt) >= 0)
            allowed++; return allowed; }
        function reachable({ seat, id, owner, prov, year }) {
            const dist = new Map([[seat, 0]]), queue = new R.Heap(32);
            queue.push(seat, 0);
            const add = (b, d) => { if (prov[b] !== id || owner[b] !== owner[seat] || d > budget || d >= (dist.get(b) ?? Infinity))
                return; dist.set(b, d); queue.push(b, d); };
            while (queue.n) {
                const a = queue.pop(), v = queue.top;
                if (v !== dist.get(a))
                    continue;
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    const ed = R.edges[R.eid[k]];
                    if (ed.sea)
                        continue;
                    add(R.nbr[k], v + landDays(ed, admin, roadYear[R.eid[k]] <= year));
                }
                for (const link of sea[a]) {
                    const b = link.a === a ? link.b : link.a;
                    if (link.year > year || !alive(link.ca, year) || !alive(link.cb, year))
                        continue;
                    add(b, v + link.days);
                }
            }
            return dist;
        }
        return { city, seat, rollbackLimit, reachable, budget, roadYear, seaChanges, protectTransportCities };
    }
    G.HistoryAdministration = { create, minTownPopulation, seatResidents, seatLand, cityPopulations, protectSeatCities, landDays, control, regionControl, presentValue };
})(typeof self !== 'undefined' ? self : globalThis);
