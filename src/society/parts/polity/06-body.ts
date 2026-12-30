        // ---------- 重新划省：人口繁盛的省析置新省；接收来的省，新主人（尤其异族）过些年按自己的意思重划，旧省撤销 ----------
        const rndD = mulberry32Pol((h.seed | 0) + 5353); // 独立随机流
        let PCAP = 0;
        {
            let s = 0;
            for (const c of CPol.cities)
                if (!c.lost && !c.fort)
                    s += c.final || 0;
            PCAP = 1.6 * s / Math.max(1, nPP);
        } // 一省城市人口的上限：今天一个省平均水平的 1.6 倍
        function regroup(list: any, p: number, y: number) {
            const old = new Set(list.map((X: { id: number }) => X.id)), regs = [];
            for (let r = 1; r <= nR; r++)
                if (old.has(prov[r]) && owner[r] === p)
                    regs.push(r);
            if (regs.length < 2)
                return false;
            const { byU, uOf } = connectedUnits(regs), inSet = new Set(regs);
            const st = Math.max(4, Math.min(8, stageAtPol(PPol[p].cap, y))), ts = Math.max(2, Math.round(TS[st] * (0.8 + 0.7 * rndD())));
            const units = [...byU.keys()].sort((a: any, b: any) => regionPop(bigRegion(byU.get(b), y), y) - regionPop(bigRegion(byU.get(a), y), y) || a - b);
            const done = new Set(), groups = [];
            for (const u0 of units) {
                if (done.has(u0))
                    continue;
                const grp = [u0];
                done.add(u0);
                let size = byU.get(u0).length;
                for (let i = 0; i < grp.length && size < ts; i++)
                    for (const r of byU.get(grp[i]))
                        for (let k = RPol.off[r]; k < RPol.off[r + 1] && size < ts; k++) {
                            const b = RPol.nbr[k];
                            if (!inSet.has(b) || eSea[k])
                                continue;
                            const ub = uOf(b);
                            if (done.has(ub))
                                continue;
                            done.add(ub);
                            grp.push(ub);
                            size += byU.get(ub).length;
                        }
                groups.push(grp.flatMap(u => byU.get(u)));
            }
            if (groups.length === list.length && groups.every((g: any) => { const v = prov[g[0]]; return g.every((r: any) => prov[r] === v) && PV[v].n === g.length; }))
                return false; // 与原来的划分一样
            const news = [];
            for (const g of groups) {
                const pa = [...new Set(g.map((r: any) => prov[r]))].filter(v => v >= 0), seat = seatRegion(g, y);
                if (seat < 0) {
                    for (const r of g)
                        setProv(r, -1, y);
                    continue;
                }
                const v = newProv(y, p, seat, 'redraw', pa);
                for (const r of g)
                    setProv(r, v, y);
                news.push(v);
            }
            const olds = [];
            for (const X of list)
                if (X.n === 0 && X.abolished === null) {
                    X.abolished = y;
                    X.abolishWhy = 'redraw';
                    olds.push(X.id);
                }
            ev(y, 'provRedraw', { p, olds, news, r: PPol[p].cap });
            return true;
        }
        let maxPP = 0;
        function redivide(y: any) {
            const pp = new Float64Array(PV.length), pn = new Int32Array(PV.length);
            for (let r = 1; r <= nR; r++) {
                const v = prov[r];
                if (v < 0)
                    continue;
                pn[v]++;
                pp[v] += regionPop(r, y);
            }
            for (let v = 0; v < PV.length; v++)
                if (pn[v] >= 2 && pp[v] > maxPP)
                    maxPP = pp[v];
            const nPV = PV.length;
            for (let v = 0; v < nPV; v++) {
                const X = PV[v];
                if (X.abolished !== null || pn[v] < 2 || y - Math.max(X.created, X.lastSplit === undefined ? -1e9 : X.lastSplit) < 60)
                    continue;
                const o = X.owner;
                if (o < 0 || !PPol[o].org || PPol[o].rebel || PPol[o].died !== null)
                    continue;
                if(pp[v] >= PCAP*PPol[o].charter.size/100)
                    splitProv(v, y, 2, 'pop');
            }
            const cand = new Map();
            for (const X of PV) {
                if (X.abolished !== null || X.n === 0 || X.gotAt === undefined || X.rdDone || y - X.gotAt < 30)
                    continue;
                X.rdDone = true;
                const o = X.owner;
                if (o < 0 || !PPol[o].org || PPol[o].rebel || PPol[o].died !== null)
                    continue;
                if (!cand.has(o))
                    cand.set(o, []);
                cand.get(o).push(X);
            }
            for (const [o, list] of cand) {
                if (list.length < 2)
                    continue;
                const alien = list.some((X: any) => X.gotCiv !== PPol[o].civ);
                if (rndD() < (alien ? 0.5 : 0.12))
                    regroup(list, o, y);
            }
        }
        function admin(y: any) {
            const order = Array.from({ length: nR }, (_: any, i: any) => i + 1).sort((a: any, b: any) => Number(prevProv[b] >= 0 && PV[prevProv[b]].seat === b) - Number(prevProv[a] >= 0 && PV[prevProv[a]].seat === a));
            for (const r of order) {
                const p = owner[r];
                if (p < 0 || !PPol[p].org || prov[r] >= 0 || y - occSince[r] < 20)
                    continue;
                const X = prevProv[r];
                const joinsOld = X >= 0 && (PV[X].n === 0 ? PV[X].seat === r && seatCity(r, y) >= 0 : Array.from({ length: RPol.off[r + 1] - RPol.off[r] }, (_: any, i: any) => RPol.off[r] + i).some((k: any) => !eSea[k] && prov[RPol.nbr[k]] === X));
                if (X >= 0 && PV[X].abolished === null && joinsOld && (PV[X].n === 0 || PV[X].owner === p)) {
                    const q0 = PV[X].owner;
                    if (q0 !== p) {
                        provOwner(X, p, y, 'conquer');
                        if (PV[X].n === 0)
                            ev(y, 'transfer', { pv: X, p, q: q0, r });
                    }
                    if (PV[X].n === 0) {
                        PV[X].seats.push([y, r]);
                        PV[X].seatCities.push([y, seatCity(r, y)]);
                    }
                    setProv(r, X, y);
                    continue;
                }
                const q = prevOwner[r];
                if (q >= 0 && PPol[q].died !== null && !PPol[q].org && PPol[q].peakN >= 2 && !fromStateMade.has(q)) { // 以国为省
                    const regs = [r], seen = new Set(regs);
                    for (let i = 0; i < regs.length; i++)
                        for (let k = RPol.off[regs[i]]; k < RPol.off[regs[i] + 1]; k++) {
                            const b = RPol.nbr[k];
                            if (!eSea[k] && !seen.has(b) && owner[b] === p && prov[b] < 0 && prevOwner[b] === q && y - occSince[b] >= 20) {
                                seen.add(b);
                                regs.push(b);
                            }
                        }
                    const seat = seatRegion(regs, y, PPol[q].cap);
                    if (seat >= 0) {
                        const v = newProv(y, p, seat, 'from-state', [], { fromState: q });
                        for (const k of regs)
                            setProv(k, v, y);
                        fromStateMade.add(q);
                        ev(y, 'fromState', { p, q, pv: v, r: seat });
                        continue;
                    }
                }
                let best = -1, bn = 1e9;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    const b = RPol.nbr[k];
                    if (!eSea[k] && owner[b] === p && prov[b] >= 0 && PV[prov[b]].owner === p && PV[prov[b]].n < bn) {
                        bn = PV[prov[b]].n;
                        best = prov[b];
                    }
                }
                if (best >= 0) {
                    setProv(r, best, y);
                    if (PV[best].n > MAXN[Math.max(4, Math.min(8, stageAtPol(PPol[p].cap, y)))])
                        splitProv(best, y);
                    continue;
                }
                const regs = [r], seen = new Set([r]);
                for (let i = 0; i < regs.length; i++)
                    for (let k = RPol.off[regs[i]]; k < RPol.off[regs[i] + 1]; k++) {
                        const b = RPol.nbr[k];
                        if (!eSea[k] && !seen.has(b) && owner[b] === p && prov[b] < 0 && y - occSince[b] >= 20) {
                            seen.add(b);
                            regs.push(b);
                        }
                    }
                const seat = seatRegion(regs, y);
                if (seat >= 0) {
                    const v = newProv(y, p, seat, 'establish');
                    for (const k of regs)
                        setProv(k, v, y);
                }
            }
            for (const X of PV)
                if (X.abolished === null && X.n === 0 && y - X.zeroSince >= 80) {
                    X.abolished = y;
                    X.abolishWhy = 'empty';
                } // 空了八十年无人收复：撤省
            if (y < E && (y / TICK) % 5 === 0)
                redivide(y);
        }
        // 战争可能切断一个省。治所所在连片保留原省，其余连片各自建省。
        function separateFragments(y: number) {
            const seen = new Uint8Array(nR + 1), fragments = new Map();
            for (let start = 1; start <= nR; start++) {
                const v = prov[start];
                if (v < 0 || seen[start])
                    continue;
                const regs = [start];
                seen[start] = 1;
                for (let i = 0; i < regs.length; i++)
                    for (let k = RPol.off[regs[i]]; k < RPol.off[regs[i] + 1]; k++) {
                        const b = RPol.nbr[k];
                        if (!eSea[k] && !seen[b] && prov[b] === v) {
                            seen[b] = 1;
                            regs.push(b);
                        }
                    }
                if (!fragments.has(v))
                    fragments.set(v, []);
                fragments.get(v).push(regs);
            }
            for (const [v, groups] of fragments) {
                if (groups.length < 2)
                    continue;
                const X = PV[v];
                for (const regs of groups) {
                    if (regs.includes(X.seat))
                        continue;
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    const nv = newProv(y, X.owner, seat, 'split', [v]);
                    for (const r of regs)
                        setProv(r, nv, y);
                }
            }
        }
        function enforceProvinces(y: number, daysOut?: Float64Array | null, changedSea?: ReadonlySet<number>) {
            const groups = new Map<number, number[]>();
            for (let r = 1; r <= nR; r++) {
                const v = prov[r];
                if (v < 0)
                    continue;
                const group = groups.get(v);
                if (group) group.push(r);
                else groups.set(v, [r]);
            }
            for (const [v, regs] of groups) {
                const X = PV[v], seat = seatRegion(regs, y, X.seat);
                if (seat < 0) {
                    for (const r of regs)
                        setProv(r, -1, y);
                    continue;
                }
                if (seat !== X.seat) {
                    X.seat = seat;
                    X.seats.push([y, seat]);
                    X.seatCities.push([y, seatCity(seat, y)]);
                    X._rev = (X._rev || 0) + 1;
                }
                else {
                    const city = seatCity(seat, y);
                    if (X.seatCities[X.seatCities.length - 1]?.[1] !== city)
                        X.seatCities.push([y, city]);
                }
                if (!daysOut && X._checked === X._rev && !(changedSea && regs.some(r => changedSea.has(r))))
                    continue;
                const distances = administration.reachable({ seat, id: v, owner, prov, year: y });
                for (const r of regs) {
                    const d = distances.get(r);
                    if (d === undefined)
                        setProv(r, -1, y);
                    else if (daysOut)
                        daysOut[r] = d;
                }
                X._checked = X._rev;
            }
        }
        function secedeProvince(p: number, y: number, reachP: number) {
            const q = PPol[p];
            let best = -1, bs = 0;
            for (const X of PV) {
                if (X.abolished !== null || X.owner !== p || X.n === 0 || prov[q.cap] === X.id)
                    continue;
                const sc = kmBetween(X.seat, q.cap) / reachP + (cult[X.seat] !== q.civ ? 0.6 : 0);
                if (sc > bs) {
                    bs = sc;
                    best = X.id;
                }
            }
            if (best < 0 || bs < 1)
                return;
            const X = PV[best], civ = creole(X.seat, q, y);
            if (!civilized(civ)) {
                releaseTribes(p, Array.from({ length: nR }, (_, i) => i + 1).filter((r: any) => prov[r] === best && owner[r] === p), y);
                q.coh = Math.max(0, q.coh - 0.04);
                return;
            }
            if (!splitSlots())
                return;
            const c = newPolity(y, X.seat, [{ id: p, kind: 'secede' }], civ);
            PPol[c].org = y;
            PPol[c].claimLin = q.lin;
            PPol[c].claimUntil = y + 300;
            PPol[c].coh = 0.8;
            inheritRegions(Array.from({ length: nR }, (_, i) => i + 1).filter((r: any) => prov[r] === best && owner[r] === p).map((r: any) => [r, c]), y);
            q.coh = Math.max(0, q.coh - 0.04);
            ev(y, 'provSecede', { p: c, q: p, pv: best, r: X.seat });
        }
        // 普通远疆分封与狭长走廊分封共用同一组全球、宗主名额。
        function hasProtectorateSlotPol(p: number): boolean {
            const globalLimit = Math.max(8, Math.floor(targetAt(curY) * 0.16));
            const localLimit = PPol[p].n >= 22 ? 3 : 2;
            let globalCount = 0, localCount = 0;
            for (const x of currentPolities) {
                if (x.died !== null || x.n <= 0 || (!x.protectorate && x.vassalKind !== 'protectorate')) continue;
                if (!x.rebel && ++globalCount >= globalLimit) return false;
                if (x.liege === p && ++localCount >= localLimit) return false;
            }
            return true;
        }
        // 远疆/草原/地广人稀/跨海/超距走廊主动建置独立附庸：都护府、独立总督区、边疆伯爵领、镇守府、远征兀鲁思等（随宗主政体与文化走）
        function establishFrontierProtectorate(p: number, y: number, reachP: number, isPastoral: boolean, steppeCount: number, isModern: boolean, forceFinal = false): boolean {
            const q = PPol[p];
            if (!q || q.died !== null || q.rebel || q.liege >= 0 || q.n < 8)
                return false;
            if (nomadAt(q, y) || looseAt(q, y))
                return false;
            const cooldown = q.n >= 14 ? 30 : 40;
            if (!forceFinal && y - (q.lastProtectorate || -1e9) < cooldown)
                return false;
            // 按目标国数与全球都护府总数双限流，不再被收束期 overfull() 一刀切死
            if (!hasProtectorateSlotPol(p))
                return false;
            if (curY >= convStart && !splitSlots(1))
                return false;
            const own = ownedRegions(p);
            if (own.length < 8)
                return false;
            // 沿本国陆地边计算到首都的真实国内陆路行程（识别绕大海湾狭长走廊与跨海飞地）
            const routeKm = new Map<number, number>([[q.cap, 0]]);
            const rQueue: number[] = [q.cap];
            for (let qi = 0; qi < rQueue.length; qi++) {
                const a = rQueue[qi];
                const da = routeKm.get(a)!;
                for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                    if (eSea[k]) continue;
                    const b = RPol.nbr[k];
                    if (owner[b] !== p) continue;
                    const nd = da + Math.max(1, RPol.edges[RPol.eid[k]].km || kmBetween(a, b));
                    if (nd < (routeKm.get(b) ?? Infinity)) {
                        routeKm.set(b, nd);
                        rQueue.push(b);
                    }
                }
            }
            // 统计跨海/陆路断连片区大小，避免把 1 格零星海岛误建为都护府
            const detachedSize = new Map<number, number>();
            const detSeen = new Set<number>();
            for (const r0 of own) {
                if (routeKm.has(r0) || detSeen.has(r0)) continue;
                const comp = [r0];
                detSeen.add(r0);
                for (let ci = 0; ci < comp.length; ci++) {
                    const a = comp[ci];
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        if (eSea[k]) continue;
                        const b = RPol.nbr[k];
                        if (owner[b] === p && !routeKm.has(b) && !detSeen.has(b)) {
                            detSeen.add(b);
                            comp.push(b);
                        }
                    }
                }
                for (const r of comp) detachedSize.set(r, comp.length);
            }
            const totalPop = own.reduce((s: number, r: number) => s + human.total(r), 0);
            const totalArea = own.reduce((s: number, r: number) => s + Math.max(1, RPol.area[r] || 1), 0);
            const avgDens = totalPop / Math.max(1, totalArea);
            const overstretched = (q.admFill || 0) > 0.80;
            const steppePressure = !isPastoral && !isModern && steppeCount >= 2;
            const farStraightTh = Math.max(760 * geographicScale, reachP * (forceFinal ? 0.56 : 0.48));
            const farRouteTh = Math.max(1050 * geographicScale, reachP * (forceFinal ? 0.72 : 0.62));
            let seed = -1, bestScore = 0, reasonTerrain: 'steppe' | 'frontier' = 'frontier';
            for (const r of own) {
                if (r === q.cap || (prov[q.cap] >= 0 && prov[r] === prov[q.cap]) ||
                    (isNW(r) && q.colBase?.has(RPol.landComp[r])))
                    continue;
                const d = kmBetween(r, q.cap);
                const rk = routeKm.get(r) ?? Infinity;
                const dens = human.total(r) / Math.max(1, RPol.area[r] || 1);
                const isSteppe = !isPastoral && !isModern && RPol.pasture[r] >= 0.32;
                const sparse = dens < avgDens * 0.68;
                const alienFrontier = cult[r] !== q.civ && d > Math.max(460 * geographicScale, reachP * 0.36);
                const farCorridor = Number.isFinite(rk) && (rk > farRouteTh || (rk > Math.max(720 * geographicScale, d * 1.48) && d > 360 * geographicScale));
                const farStraight = d > farStraightTh;
                const overseasBlock = !Number.isFinite(rk) && (detachedSize.get(r) || 0) >= 3 && d > Math.max(520 * geographicScale, reachP * 0.34);
                const eligible = forceFinal
                    ? (farCorridor || farStraight || overseasBlock)
                    : (farCorridor || farStraight || overseasBlock || (overstretched && d > reachP * 0.42) || (steppePressure && isSteppe && d > reachP * 0.28) || (sparse && d > reachP * 0.34) || alienFrontier);
                if (!eligible)
                    continue;
                const effDist = Number.isFinite(rk) ? Math.max(d, rk * 0.85) : d * 1.25;
                const sc = (effDist / Math.max(1, reachP)) * (isSteppe ? 1.45 : 1) * (overseasBlock ? 1.35 : farCorridor ? 1.3 : 1) * (sparse ? 1.2 : 1) * (bigCity(r, y) >= 0 ? 1.15 : 0.92);
                if (sc > bestScore) {
                    bestScore = sc;
                    seed = r;
                    reasonTerrain = isSteppe ? 'steppe' : 'frontier';
                }
            }
            if (seed < 0)
                return false;
            const seedRk = routeKm.get(seed) ?? Infinity;
            const seedStraight = kmBetween(seed, q.cap);
            const group: number[] = [seed];
            const inGroup = new Set<number>([seed]);
            const seedComp = RPol.landComp[seed];
            const maxSize = Math.min(10, Math.max(3, Math.floor(own.length * 0.30)));
            const minGroupDist = Math.max(300 * geographicScale, Math.min(seedStraight * 0.55, reachP * 0.32));
            const minGroupRoute = Number.isFinite(seedRk) ? Math.max(560 * geographicScale, seedRk * 0.62) : Infinity;
            // 紧凑贪心扩块：每次优先纳入与已选块体接壤边最多、离治所较近的远疆区块，避免拆出的都护府自身拉成细长条
            while (group.length < maxSize) {
                const candTouch = new Map<number, number>();
                for (const a of group) {
                    neighbors(a, (b: number, ed: { sea?: boolean }) => {
                        if (ed.sea || owner[b] !== p || inGroup.has(b)) return;
                        if (b === q.cap || (prov[q.cap] >= 0 && prov[b] === prov[q.cap])) return;
                        if (RPol.landComp[b] !== seedComp) return;
                        candTouch.set(b, (candTouch.get(b) || 0) + 1);
                    });
                }
                let bestB = -1, bestBScore = -Infinity;
                const radiusRef = Math.max(140 * geographicScale, reachP * 0.26);
                for (const [b, touchCnt] of candTouch) {
                    const db = kmBetween(b, q.cap);
                    const rkb = routeKm.get(b) ?? Infinity;
                    const densB = human.total(b) / Math.max(1, RPol.area[b] || 1);
                    const farEnough = !Number.isFinite(seedRk)
                        ? !Number.isFinite(rkb)
                        : (rkb >= minGroupRoute || db >= Math.max(minGroupDist, reachP * 0.44));
                    const ok = reasonTerrain === 'steppe'
                        ? (RPol.pasture[b] >= 0.28 && db >= minGroupDist * 0.75) || (farEnough && densB < avgDens * 0.85)
                        : farEnough || (db > minGroupDist && (densB < avgDens * 0.85 || cult[b] !== q.civ));
                    if (!ok) continue;
                    const dSeed = kmBetween(b, seed);
                    if (group.length >= 3 && touchCnt === 1 && dSeed > radiusRef * 2.15) continue;
                    const scB = touchCnt * 2.4 - dSeed / radiusRef + (farEnough ? 0.55 : 0);
                    if (scB > bestBScore) {
                        bestBScore = scB;
                        bestB = b;
                    }
                }
                if (bestB < 0) break;
                inGroup.add(bestB);
                group.push(bestB);
            }
            if (group.length < 2 || own.length - group.length < 5)
                return false;
            // 确保切出远疆后母国本土主体仍与首都连通（不在走廊中段截断）
            if (Number.isFinite(seedRk)) {
                const capReach = new Set<number>([q.cap]);
                const cq = [q.cap];
                for (let ci = 0; ci < cq.length; ci++) {
                    const a = cq[ci];
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        if (eSea[k]) continue;
                        const b = RPol.nbr[k];
                        if (owner[b] === p && !inGroup.has(b) && !capReach.has(b)) {
                            capReach.add(b);
                            cq.push(b);
                        }
                    }
                }
                const remainingLand = own.filter((r: number) => !inGroup.has(r) && routeKm.has(r)).length;
                if (capReach.size < remainingLand)
                    return false;
            }
            const lordCiv = rulingCultureAtPol(q, y);
            if (!civilized(lordCiv))
                return false;
            // 驻防地必须能维持一座治所，避免建置当月就因无人定居而归还部族。
            if (!viableTerritory(group, y, false))
                return false;
            const localCiv = cult[seed];
            const pCiv = localCiv >= 0 && civilized(localCiv) ? localCiv : lordCiv;
            establishMarchPol(p, y, seed, group, lordCiv, pCiv, reasonTerrain);
            q.coh = Math.min(1.1, q.coh + 0.06);
            return true;
        }
        // 远疆和走廊分治共享一次建置。设立者决定称号，接任者继承该段建制。
        function establishMarchPol(p: number, y: number, seat: number, regions: readonly number[],
            lordCiv: number, localCiv: number, terrain: 'steppe' | 'frontier') {
            const q = PPol[p];
            const term = G.CultureExt.frontierVassalTerm(cultureDefPol(lordCiv), q.charter);
            const id = newPolity(y, seat, [{ id: p, kind: 'protectorate' }], localCiv);
            const march = PPol[id];
            march.org = y;
            if (typeOfCult(localCiv) !== 'pastoral') {
                march.nomad = false;
                march.settled = y;
                march.settledCiv = localCiv;
            }
            march.coh = .80;
            march.protectorate = { ...term, lord: p, founder: p, created: y, terrain };
            inheritRegions(regions.map(r => [r, id]), y);
            setLiege(id, p, y, 'protectorate', true);
            q.lastProtectorate = y;
            ev(y, 'protectorate', { p, q: id, r: seat, title: term.label, suffix: term.suffix, terrain });
        }
        function confedMemberPol(q: { died: number | null; n: number; rebel?: boolean; protectorate?: object | null; vassalKind?: string | null }): boolean {
            return q.died === null && q.n > 0 && !q.rebel && G.AdminSys.canJoinConfederation(q);
        }
        // 同轮可能有改朝、改奉和解附。随 setLiege 更新宗主名下的索引，查在位和疆域时仍以当刻为准。
        const subjectIdsPol = new Map<number, Set<number>>();
        function hasSubjectsPol(p: number) {
            const ids = subjectIdsPol.get(p);
            if (ids) for (const id of ids)
                if (PPol[id].died === null && PPol[id].liege === p) return true;
            return false;
        }
        function countConfedMembersPol(lordId: number): number {
            let n = 0;
            const ids = subjectIdsPol.get(lordId);
            if (ids) for (const id of ids)
                if (PPol[id].liege === lordId && confedMemberPol(PPol[id])) n++;
            return n;
        }
        // 共主邦联（神罗式）主动将过大的直辖外围拆分为独立成员诸侯国
        function devolveConfedMembers(p: number, y: number, reachP: number): boolean {
            const q = PPol[p];
            // 排除远疆都护府，只统计真正的邦联诸侯成员
            const vassals = currentPolities.filter(x => x.liege === p && confedMemberPol(x));
            const needGrow = vassals.length < 4;
            if (!isConfederationPolity(q) || q.n < (needGrow ? 5 : 7))
                return false;
            // 建置新成员和分封远疆都占分裂名额，避免终年额外造出一批小国。
            if (curY >= convStart && !splitSlots(1))
                return false;
            if (!needGrow && curY >= convStart && overfull())
                return false;
            if (vassals.length >= 10)
                return false;
            const own = ownedRegions(p);
            const far = own
                .filter((r: number) => r !== q.cap && (prov[q.cap] < 0 || prov[r] !== prov[q.cap]))
                .sort((a: number, b: number) => kmBetween(b, q.cap) - kmBetween(a, q.cap));
            if (!far.length)
                return false;
            const seed = far[0];
            if (kmBetween(seed, q.cap) < Math.max(120, reachP * 0.22) || kmBetween(seed, q.cap) > Math.max(1250 * geographicScale, reachP * 0.95))
                return false;
            const group: number[] = [seed];
            const inGroup = new Set<number>([seed]);
            const targetSize = needGrow
                ? Math.min(3, Math.max(1, Math.floor(own.length * 0.22)))
                : Math.min(4, Math.max(2, Math.floor(own.length * 0.22)));
            for (let i = 0; i < group.length && group.length < targetSize; i++) {
                const a = group[i];
                neighbors(a, (b: number, ed: { sea?: boolean }) => {
                    if (group.length >= targetSize || ed.sea || owner[b] !== p || inGroup.has(b))
                        return;
                    if (b === q.cap || (prov[q.cap] >= 0 && prov[b] === prov[q.cap]))
                        return;
                    inGroup.add(b);
                    group.push(b);
                });
            }
            const minGroup = needGrow ? 1 : 2;
            if (group.length < minGroup || own.length - group.length < 3)
                return false;
            const civ = creole(seed, q, y);
            if (!civilized(civ))
                return false;
            const c = newPolity(y, seed, [{ id: p, kind: 'confed' }], civ);
            const Cq = PPol[c];
            Cq.org = y;
            Cq.nomad = false;
            Cq.settled = y;
            Cq.settledCiv = civ;
            Cq.coh = 0.78;
            Cq.electorOf = vassals.length < 7 ? p : -1;
            inheritRegions(group.map((r: number) => [r, c]), y);
            setLiege(c, p, y, 'confed', true);
            ev(y, 'confedSplit', { p, q: c, r: seed });
            return true;
        }
        // 共主邦联选侯推举：支持帝位与全邦联宗藩箭头向新选侯平滑翻转
        function electConfederationLeader(p: number, y: number): number {
            const q = PPol[p];
            if (!isConfederationPolity(q))
                return p;
            // 远疆都护府/边区不参与选侯推举，也不计入共主邦联成员
            const members = currentPolities.filter(x => x.liege === p && confedMemberPol(x))
                .sort((a, b) => b.n - a.n || a.id - b.id);
            if (members.length < 4)
                return p;
            const electorCount = Math.max(1, Math.min(7, Math.max(3, Math.floor(members.length * 0.55))));
            const electors = members.slice(0, electorCount);
            for (const m of members) m.electorOf = electors.includes(m) ? p : -1;
            const candidates: { id: number; score: number }[] = [
                { id: p, score: (q.n * 1.35 + (q.crown !== undefined ? 4 : 0)) * (0.65 + (q.impAuthority ?? 0.55) * 0.7) * (0.8 + 0.45 * rndPol()) }
            ];
            for (const el of electors.slice(0, 3)) {
                if (el.republic || el.theo !== undefined || el.nomad) continue;
                candidates.push({ id: el.id, score: el.n * (0.9 + 0.5 * rndPol()) * (el.coh + 0.25) });
            }
            candidates.sort((a, b) => b.score - a.score);
            const winner = candidates[0].id;
            q.lastElection = y;
            if (winner === p)
                return p;
            const W = PPol[winner];
            W.confedSince = q.confedSince ?? y;
            W.impAuthority = clampPol((q.impAuthority ?? 0.55) - 0.08, 0.15, 0.9);
            W.lastElection = y;
            W.electorOf = -1;
            if (q.crown !== undefined) {
                const s = q.crown;
                uncrown(p, y);
                crown(winner, y, null, -1, s);
            }
            q.confedSince = undefined;
            setLiege(winner, -1, y, 'election', true);
            for (const m of members) {
                if (m.id === winner) continue;
                setLiege(m.id, winner, y, 'election', true);
                if (electors.includes(m)) m.electorOf = winner;
            }
            setLiege(p, winner, y, 'election', true);
            q.electorOf = winner;
            // 同年移交共主资格，避免前任在下一次政体审议前仍保留选侯制度；若新主未承接邦联政体则清理悬空选侯状态。
            assessGovernment(p, y);
            assessGovernment(winner, y);
            if (!isConfederationPolity(W)) {
                W.confedSince = undefined;
                W.impAuthority = undefined;
                for (const m of members) if (m.electorOf === winner) m.electorOf = -1;
                if (q.electorOf === winner) q.electorOf = -1;
                ev(y, 'confedEnd', { p: winner, q: p, r: W.cap });
                return winner;
            }
            ev(y, 'electEmperor', { p: winner, old: p, electors: electors.map((e) => e.id), r: W.cap });
            return winner;
        }
        // 邦联地理连通与距离半径校验：被他国彻底隔断或远离共主首都的飞地成员脱盟独立，避免邦联横跨大半大陆隔空拉成员
        function pruneDetachedConfedMembers(y: number, final = false) {
            const maxConfedKm = Math.max(1450 * geographicScale, 1300);
            for (const head of currentPolities) {
                if (!isConfederationPolity(head)) continue;
                const members = currentPolities.filter(x => x.liege === head.id && confedMemberPol(x));
                if (!members.length) continue;
                const realmIds = new Set<number>([head.id, ...members.map((m) => m.id)]);
                // 从共主首都出发，仅沿邦联成员共同陆地疆域（及窄海峡 <= 180km）做连通 BFS
                const reachRegs = new Set<number>([head.cap]);
                const qRegs: number[] = [head.cap];
                for (let i = 0; i < qRegs.length; i++) {
                    const a = qRegs[i];
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        const b = RPol.nbr[k];
                        if (reachRegs.has(b)) continue;
                        if (eSea[k] && RPol.edges[RPol.eid[k]].km > 180 * geographicScale) continue;
                        if (realmIds.has(owner[b])) {
                            reachRegs.add(b);
                            qRegs.push(b);
                        }
                    }
                }
                const connectedPolities = new Set<number>();
                for (const r of reachRegs) connectedPolities.add(owner[r]);
                for (const m of members) {
                    const disconnected = !connectedPolities.has(m.id);
                    const distKm = kmBetween(m.cap, head.cap);
                    const tooFar = distKm > maxConfedKm;
                    if (!disconnected && !tooFar) continue;
                    if (final || rndPol() < (disconnected ? 0.42 : 0.25)) {
                        setLiege(m.id, -1, y, 'free');
                    }
                }
                // 超出紧密共治范围后逐期解藩，先放最远的成员。
                if (members.length > 10) {
                    const left = members.filter(x => x.liege === head.id);
                    if (left.length > 10) {
                        left.sort((a, b) => kmBetween(b.cap, head.cap) - kmBetween(a.cap, head.cap) || a.n - b.n);
                        for (const extra of left.slice(0, Math.min(1, left.length - 10))) {
                            setLiege(extra.id, -1, y, 'free');
                        }
                    }
                }
            }
        }
