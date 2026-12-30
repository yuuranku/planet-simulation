        // ---------- 省份：以“现在的省”为积木（区块不跨现在的省界），历史上的省由若干积木拼成 ----------
        const presentProv = opt.provinces || [], nPP = presentProv.length;
        const unitOf = new Int32Array(nR + 1).fill(-1);
        let nU = nPP;
        for (let r = 1; r <= nR; r++)
            if (RPol.prov[r] >= 0)
                unitOf[r] = RPol.prov[r];
        for (let r = 1; r <= nR; r++) {
            if (unitOf[r] >= 0 || RPol.weight[r] <= 0)
                continue;
            const u = nU++, q = [r];
            unitOf[r] = u; // 边疆：同一分区里 4 块一组
            for (let i = 0; i < q.length && q.length < 4; i++)
                for (let k = RPol.off[q[i]]; k < RPol.off[q[i] + 1] && q.length < 4; k++) {
                    const b = RPol.nbr[k];
                    if (unitOf[b] < 0 && RPol.weight[b] > 0 && RPol.zoneOfRegion[b] === RPol.zoneOfRegion[r]) {
                        unitOf[b] = u;
                        q.push(b);
                    }
                }
        }
        const prov = new Int32Array(nR + 1).fill(-1), prevProv = new Int32Array(nR + 1).fill(-1), prevOwner = new Int32Array(nR + 1).fill(-1), occSince = new Float64Array(nR + 1);
        const PV: any[] = [], pvLog: any[] = [], fromStateMade = new Set();
        const unrest = new Float32Array(nR + 1), cause = new Uint8Array(nR + 1), famine = new Float32Array(nR + 1), tradition = new Uint8Array(nR + 1), memLin = new Int32Array(nR + 1).fill(-1);
        const rndU = mulberry32Pol((h.seed | 0) + 4242), unrestSamples: any[] = [], lastFam = new Float64Array(nR + 1).fill(-1e9), calmUntil = new Float64Array(nR + 1);
        // 大航海与殖民：新大陆（与旧大陆隔海、很晚才被卷入的大陆）
        const landCompN = new Map();
        for (let r = 1; r <= nR; r++)
            landCompN.set(RPol.landComp[r], (landCompN.get(RPol.landComp[r]) || 0) + 1);
        // 海岛：所在陆块不超过 ISL_N 个区块（大陆、大岛之外的群岛与孤岛）
        const ISL_N = Math.max(4, Math.round(nR * 0.01)), isle = (r: number) => (landCompN.get(RPol.landComp[r]) || 0) <= ISL_N;
        const SEA_LINK = 250; // 群岛诸部隔海结盟的最远航程（km）
        const looseSize = Math.max(3, Math.round(regionsPerCountry * 2.2)); // 部落联盟、游牧部族地广人稀，一部的地盘比定居国家大
        // 收束时各类国家的大致份额：松散政体随边疆、草原的多少而定（与原先的预留同一尺度），海岛国家不超过海岛人烟应得的份额
        let islandHab = 0, habN = 0;
        for (let r = 1; r <= nR; r++)
            if (RPol.weight[r] > 0) {
                habN++;
                if ((landCompN.get(RPol.landComp[r]) || 0) <= Math.max(4, Math.round(nR * 0.01)))
                    islandHab++;
            }
        // 松散政体（含都城仍在酋邦阶段的政权）在国家总数里的份额（第 22 题）：多出来的并入更大的部落联盟或被邻国收服，不足时余下的部族之地继续结盟
        const fadedGoal = Math.round(totalLimit * nomadShare), islandGoal = Math.max(1, Math.round(totalLimit * (habN ? islandHab / habN : 0)));
        const rndLoose = mulberry32Pol((h.seed | 0) + 91031), rndSea = mulberry32Pol((h.seed | 0) + 91043), rndConv = mulberry32Pol((h.seed | 0) + 91057);
        const unownedPocket = (r0: number, cap: number) => { const g = [r0], seen = new Set(g); for (let i = 0; i < g.length && g.length < cap; i++)
            for (let k = RPol.off[g[i]]; k < RPol.off[g[i] + 1]; k++) {
                if (eSea[k])
                    continue;
                const b = RPol.nbr[k];
                if (owner[b] < 0 && !seen.has(b) && RPol.weight[b] > 0) {
                    seen.add(b);
                    g.push(b);
                }
            } return g.length; };
        const isNW = (r: number) => RPol.newW[r] > 0.5, nwCoast: number[] = [];
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && RPol.coast[r] && RPol.weight[r] > 0)
                nwCoast.push(r);
        // 新大陆航线：现世海运网里连接旧大陆与新大陆的跨洋航线（ow 旧大陆端港区块、nw 新大陆端港区块、km 实际航程）
        const mineralsPol = geoPol && geoSummaryPol
            ? G.HumanEconomy.strategicResources(geoPol, RPol, opt.fullTerrain.cfg.resourceLibraries, opt.reserved) : null;
        const seaGraphPol = geoPol?.transport;
        const seaArcsPol = (from: number, to: number): readonly number[] =>
            seaGraphPol ? G.Navigation.seaArcs(seaGraphPol, from, to) : [];
        function landfallValuePol(from: number, to: number): number {
            if (!geoPol || !geoSummaryPol) return 1;
            const s = geoSummaryPol, ports = geoPol.ports, port = s.bestPortId[to];
            const cold = s.coldestMonthT[from] < -3 || !!s.iceMonthMask[from];
            const harbor = port < 0 ? 0 : ports.score[port] / 255 * (cold && !ports.iceMonthMask[port] ? 1.8 : .5);
            const ore = mineralsPol?.opportunity(owner[from], to)?.score ?? 0;
            return 1 + harbor + (cold ? .9 : .45) * ore;
        }
        // 有向弧约束真实航道，禁止借单向回程逆渡。无班船的近岸岛隙只许短程小艇登陆。
        function seaAccessPol(from: number, to: number, year: number, distance: number): number {
            if (!seaGraphPol || !geoSummaryPol) return 1;
            const tier = G.Navigation.tierAt(D, from, year);
            let days = Infinity;
            const arcs = seaArcsPol(from, to);
            for (const id of arcs)
                days = Math.min(days, G.Navigation.sailingDays(seaGraphPol, id, tier, opt.yearDays, geoClimatePol?.openMonths(id)));
            if (!arcs.length && !seaArcsPol(to, from).length && distance <= SEA_LINK) {
                const ice = geoSummaryPol.iceMonthMask;
                if ((ice[from] | ice[to]) !== 4095) days = distance / 35 + 2;
            }
            return landfallValuePol(from, to) / (1 + days / 18);
        }
        let nwLanes: { ow: number; nw: number; km: number; arc?: number }[] | null = null;
        const nwLaneHeads = () => {
            if (nwLanes)
                return nwLanes;
            nwLanes = [];
            if (seaGraphPol) {
                for (let arc = 0; arc < seaGraphPol.arcCount; arc++) {
                    const ow = seaGraphPol.fromRegion[arc], nw = seaGraphPol.toRegion[arc];
                    if (seaGraphPol.mode[arc] >= 4 && !isNW(ow) && isNW(nw))
                        nwLanes.push({ ow, nw, arc, km: seaGraphPol.distanceKm[arc] });
                }
                return nwLanes;
            }
            for (const ln of h.seaLanes || []) {
                const a = CPol.cities[ln.sa], b = CPol.cities[ln.sb];
                if (!a?.r || !b?.r || isNW(a.r) === isNW(b.r))
                    continue;
                const na = isNW(a.r);
                nwLanes.push({ ow: na ? b.r : a.r, nw: na ? a.r : b.r, km: ln.km > 0 ? ln.km : kmBetween(a.r, b.r) });
            }
            return nwLanes;
        };
        // 新大陆：大片土地到现在仍是无主的部族之地（现在的地图上只注部族名），本土政权少而晚——到近代也不过十个上下，越近现在越多；
        // 它们不占开局所选的国家名额（名额留给旧大陆），扩张也有限度；殖民者只能从殖民据点一步步向内陆推进
        let nwHab = 0;
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && RPol.weight[r] > 0)
                nwHab++;
        const NW_MAX = nwHab ? clampPol(Math.round(40 * nwHab / Math.max(1, habN)), 2, 10) : 0;
        let nwT0 = Infinity;
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && RPol.weight[r] > 0 && Y[2 * NN + r] < nwT0)
                nwT0 = Y[2 * NN + r];
        const nwProg = (y: number) => isFinite(nwT0) ? clampPol((y - nwT0) / Math.max(300, E - nwT0), 0, 1) : 0;
        const nwCapAt = (y: number) => !NW_MAX || y < nwT0 ? 0 : Math.max(1, Math.round(NW_MAX * Math.pow(nwProg(y), 1.6))); // 当年新大陆本土政权（含部落联盟）的上限
        const nwSizeAt = (y: number) => Math.max(3, Math.round(nwHab * 0.3 / Math.max(1, NW_MAX) * (0.3 + 0.7 * nwProg(y)))); // 一个本土政权最多领有的区块
        const nwNatQ = (q: { cap: number; creole?: boolean }) => isNW(q.cap) && !q.creole; // 新大陆本土政权（殖民地独立的移民国家另算）
        const nwNativeN = () => { let n = 0; for (const id of activeCountryActors.keys())
            if (nwNatQ(PPol[id]))
                n++; return n; };
        const inQuota = (q: { cap: number }) => !isNW(q.cap); // 计入国家名额的：都城在旧大陆的国家
        const nwBlock = (p: number, b: number, y: number) => {
            if (!isNW(b) || owner[b] >= 0)
                return false;
            const q = PPol[p];
            if (nwNatQ(q))
                return q.n >= nwSizeAt(y);
            if (!isNW(q.cap)) {
                const lc = RPol.landComp[b], cb = q.colBase && q.colBase.get(lc);
                if (cb === undefined)
                    return true;
                return kmBetween(cb, b) > 140 + (sg[q.cap] >= 8 || (D.STEAM >= 0 && D.ideaA[D.STEAM * NN + q.cap] <= y) ? 2.6 : 1.1) * (y - q.colSince.get(lc));
            }
            return kmBetween(q.cap, b) > 220 + 1.2 * (y - q.born);
        };
        const rndK = mulberry32Pol((h.seed | 0) + 6161);
        let colonialAge: number | null = null;
        const vuln = new Float32Array(nR + 1);
        for (let r = 1; r <= nR; r++)
            vuln[r] = RPol.weight[r] > 0 ? 0.1 + 0.45 * RPol.arid[r] + 0.25 * RPol.semiArid[r] + (RPol.river[r] >= 3 ? 0.2 : 0) : 0;
        const TS = [0, 0, 0, 0, 4, 4, 4, 3, 1], MAXN = [0, 0, 0, 0, 8, 8, 7, 6, 5]; // 各阶段一省的目标与上限（区块数）
        function setProv(r: number, v: number, y: number) {
            if (prov[r] === v)
                return;
            const old = prov[r];
            if (old >= 0) {
                const X = PV[old];
                X.n--;
                X._rev = (X._rev || 0) + 1;
                if (!X.n)
                    X.zeroSince = y;
            }
            prov[r] = v;
            if (v >= 0) {
                PV[v].n++;
                PV[v]._rev = (PV[v]._rev || 0) + 1;
            }
            pvLog.push(r, y, v);
            if (old >= 0 && PV[old].seat === r && PV[old].n) {
                const regs: number[] = [];
                for (let k = 1; k <= nR; k++)
                    if (prov[k] === old)
                        regs.push(k);
                const seat = seatRegion(regs, y);
                if (seat < 0) {
                    PV[old].seat = -1;
                    for (const k of regs)
                        setProv(k, -1, y);
                }
                else {
                    PV[old].seat = seat;
                    PV[old].seats.push([y, seat]);
                    PV[old].seatCities.push([y, seatCity(seat, y)]);
                }
            }
        }
        function provOwner(v: number, p: number, y: number, kind: any) { const X = PV[v]; if (X.owner === p)
            return; const o0 = X.owner; X.owner = p; X._rev = (X._rev || 0) + 1; X.hist.push(y, p, kind); if ((kind === 'conquer' || kind === 'inherit') && o0 >= 0 && PPol[o0]) {
            X.gotAt = y;
            X.gotCiv = PPol[o0].civ;
            X.rdDone = false;
        } } // 记下易主：新主人日后可能重划
        function newProv(y: number, p: number, seat: number, kind: any, parents?: any, extra?: any) {
            const city = seatCity(seat, y);
            if (city < 0)
                throw Error('建省缺少当年有效治所');
            const id = PV.length;
            PV.push(Object.assign({ id, created: y, abolished: null, owner: p, seat, seats: [[y, seat]], seatCities: [[y, city]], kind, parents: parents || [], children: [], n: 0, hist: [y, p, kind], stage: stageAtPol(seat, y), present: -1, fromState: -1, zeroSince: y }, extra || {}));
            for (const pa of PV[id].parents)
                if (PV[pa])
                    PV[pa].children.push(id);
            return id;
        }
        function foundingWeightPol(r: number, y: number) {
            if (!habitable(r)) return 0;
            const support = 1 - harsh[r] * harsh[r] * 1.9;
            if (!geoClimatePol) return support;
            return support * geoClimatePol.founding(r) * mineralsPol.founding(r, stageAtPol(r, y), geoClimatePol.waterStress[r]);
        }
        const bigRegion = (list: readonly number[], y: number, founding = false) => {
            let b = list[0], bv = -1;
            for (const r of list) {
                // 诸部初结盟时考察水源与洪泛。普通人口排序与行省整合仍读实际人口。
                const suitability = founding ? foundingWeightPol(r, y) : 1;
                const v = regionPop(r, y) * suitability + RPol.weight[r] * 1e-3;
                if (v > bv) {
                    bv = v;
                    b = r;
                }
            }
            return b;
        };
        // 同一现今省份也可能包含不相邻区块；按陆路连通分量构造积木。
        function connectedUnits(regs: readonly number[]) {
            const remaining = new Set(regs), byU = new Map(), unit = new Map();
            let id = 0;
            for (const start of regs) {
                if (!remaining.delete(start))
                    continue;
                const group = [start], original = unitOf[start];
                for (let i = 0; i < group.length; i++)
                    for (let k = RPol.off[group[i]]; k < RPol.off[group[i] + 1]; k++) {
                        const b = RPol.nbr[k];
                        if (!eSea[k] && remaining.has(b) && original >= 0 && unitOf[b] === original) {
                            remaining.delete(b);
                            group.push(b);
                        }
                    }
                byU.set(id, group);
                for (const r of group)
                    unit.set(r, id);
                id++;
            }
            return { byU, uOf: (r: number) => unit.get(r) };
        }
        function organize(p: number, y: number, quiet: boolean) {
            const own: number[] = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === p)
                    own.push(r);
            const { byU, uOf } = connectedUnits(own);
            const units = [...byU.keys()].sort((a: any, b: any) => (regionPop(bigRegion(byU.get(b), y), y)) - (regionPop(bigRegion(byU.get(a), y), y)) || a - b);
            const done = new Set(), ts = TS[Math.max(4, Math.min(8, stageAtPol(PPol[p].cap, y)))] * Math.sqrt(PPol[p].charter.size/100);
            let made = 0;
            for (const u0 of units) {
                if (done.has(u0))
                    continue;
                const grp = [u0];
                done.add(u0);
                let size = byU.get(u0).length;
                for (let i = 0; i < grp.length && size < ts; i++)
                    for (const r of byU.get(grp[i])) {
                        for (let k = RPol.off[r]; k < RPol.off[r + 1] && size < ts; k++) {
                            const b = RPol.nbr[k];
                            if (owner[b] !== p || eSea[k])
                                continue;
                            const ub = uOf(b);
                            if (done.has(ub))
                                continue;
                            done.add(ub);
                            grp.push(ub);
                            size += byU.get(ub).length;
                        }
                    }
                const regs = grp.flatMap((u: any) => byU.get(u)), seat = seatRegion(regs, y);
                if (seat < 0)
                    continue;
                const v = newProv(y, p, seat, 'establish');
                for (const r of regs)
                    setProv(r, v, y);
                made++;
            }
            PPol[p].org = y;
            if (made >= 2 && !quiet)
                ev(y, 'organize', { p, n: made, r: PPol[p].cap });
        }
        function splitProv(v: number, y: number, minRegs?: number, why?: any) {
            const X = PV[v], regs: number[] = [];
            for (let r = 1; r <= nR; r++)
                if (prov[r] === v)
                    regs.push(r);
            if (regs.length < (minRegs || 4))
                return;
            X.lastSplit = y;
            let s2 = -1, bv = -1;
            for (const r of regs) {
                if (r === X.seat || seatCity(r, y) < 0)
                    continue;
                const d = kmBetween(r, X.seat), val = (regionPop(r, y) + 1) * d;
                if (val > bv) {
                    bv = val;
                    s2 = r;
                }
            }
            if (s2 < 0)
                return;
            const part = new Map<any, any>([[X.seat, 0], [s2, 1]]), q = [X.seat, s2];
            for (let i = 0; i < q.length; i++) {
                const a = q[i];
                for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                    const b = RPol.nbr[k];
                    if (!eSea[k] && prov[b] === v && !part.has(b)) {
                        part.set(b, part.get(a));
                        q.push(b);
                    }
                }
            }
            const nv = newProv(y, X.owner, s2, 'split', [v], why ? { why } : undefined);
            let moved = 0;
            for (const r of regs)
                if (part.get(r) === 1) {
                    setProv(r, nv, y);
                    moved++;
                }
            if (moved)
                ev(y, 'provSplit', { pv: v, nv, p: X.owner, r: s2, pop: why === 'pop' });
        }
