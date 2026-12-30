        // ---------- 大航海与殖民 ----------
        function colonize(y: number, alivePs: number[], cs: Int8Array | number[]) {
            if (!nwCoast.length || D.NAV < 0 || D.ideaBorn[D.NAV] > y)
                return;
            const coastRegs = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && RPol.coast[r] && !isNW(r)) {
                    let arr = coastRegs.get(p);
                    if (!arr)
                        coastRegs.set(p, arr = []);
                    arr.push(r);
                }
            }
            // 科技决定跨洋能力与殖民先后：只有掌握“远洋航海”思潮的旧大陆沿海国家才能远渡重洋，
            // 越早掌握远洋航海、具备海洋传统或率先进入蒸汽时代的国家，跨洋航程越远、越先抵达并殖民新大陆。
            const navYearOf = (p: number) => {
                let best = D.ideaA[D.NAV * NN + PPol[p].cap];
                const regs = coastRegs.get(p);
                if (regs)
                    for (const r of regs) {
                        const t = D.ideaA[D.NAV * NN + r];
                        if (t < best)
                            best = t;
                    }
                return best;
            };
            const hasSteamOf = (p: number) => {
                if (cs[p] >= 8)
                    return true;
                if (D.STEAM < 0)
                    return false;
                if (D.ideaA[D.STEAM * NN + PPol[p].cap] <= y)
                    return true;
                const regs = coastRegs.get(p);
                if (regs)
                    for (const r of regs)
                        if (D.ideaA[D.STEAM * NN + r] <= y)
                            return true;
                return false;
            };
            const info = new Map();
            const can = [];
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || q.liege >= 0 || isNW(q.cap) || q.n < 3)
                    continue;
                const regs = coastRegs.get(p);
                if (!regs || !regs.length)
                    continue;
                const navY = navYearOf(p);
                if (!(navY <= y))
                    continue;
                const steam = hasSteamOf(p);
                const maritime = typeOfCult(q.civ) === 'maritime';
                // 随掌握远洋航海后的经验积累与蒸汽动力提升跨洋航程
                const sailRange = (3200 + Math.min(3600, Math.max(0, y - navY) * 24)) * (maritime ? 1.25 : 1);
                const reach = steam ? Math.max(sailRange, 11500) : sailRange;
                let minKm = Infinity;
                for (const a of regs)
                    for (const b of nwCoast) {
                        const d = kmBetween(a, b);
                        if (d < minKm)
                            minKm = d;
                    }
                // 新大陆航线：本国揧有跨洋航线的旧大陆端港，船队顺着这条航道去（航程按实际航路计），并在航线的新大陆一端登陆
                let laneKm = Infinity;
                const laneNW = [];
                const arrivals = new Map<number, number>();
                let fastestDays = Infinity;
                for (const ln of nwLaneHeads())
                    if (owner[ln.ow] === p) {
                        if (seaGraphPol && ln.arc != null) {
                            const tier = G.Navigation.tierAt(D, ln.ow, y);
                            if (tier < 3) continue;
                            const days = G.Navigation.sailingDays(seaGraphPol, ln.arc, tier, opt.yearDays, geoClimatePol?.openMonths(ln.arc));
                            if (!Number.isFinite(days) || (ln.km > reach && tier < 4 && y - navY < 180)) continue;
                            const weight = landfallValuePol(ln.ow, ln.nw) / (1 + days / 24);
                            arrivals.set(ln.nw, Math.max(arrivals.get(ln.nw) ?? 0, weight));
                            fastestDays = Math.min(fastestDays, days);
                        }
                        laneNW.push(ln.nw);
                        if (ln.km < laneKm)
                            laneKm = ln.km;
                    }
                const hasLane = laneNW.length > 0;
                // 没有航线时只能估直线距离；真实航路要绕开半岛、顺风顺流，按 1.3 倍计
                if (seaGraphPol && !hasLane) continue;
                const seaKm = seaGraphPol ? laneKm : hasLane ? Math.min(laneKm, minKm * 1.3) : minKm * 1.3;
                // 跨洋能力须足以到达新大陆海岸（若海洋极宽，掌握远洋航海 180 年后或蒸汽时代后也可远征）
                if (seaKm > reach && !steam && y - navY < 180)
                    continue;
                // 科技领先度（越小越优先）：越早习得远洋航海、越早进入蒸汽/高阶段、越具海洋传统、揧有新大陆航线端港，越先开启殖民
                const techLead = navY + (seaGraphPol ? fastestDays * .6 : 0) - (steam ? 140 : 0) - (maritime ? 40 : 0) - (hasLane ? 60 : 0) - Math.max(0, cs[p] - 7) * 45;
                info.set(p, { regs, navY, steam, maritime, reach, minKm: seaKm, techLead, laneNW, arrivals });
                can.push(p);
            }
            if (!can.length && colonialAge === null) return;
            can.sort((a: number, b: number) => {
                const ia = info.get(a), ib = info.get(b);
                if (Math.abs(ia.techLead - ib.techLead) > 20)
                    return ia.techLead - ib.techLead;
                if (Math.abs(ia.minKm - ib.minKm) > 350)
                    return ia.minKm - ib.minKm;
                return (PPol[b].colBase ? 1 : 0) - (PPol[a].colBase ? 1 : 0) || PPol[b].n - PPol[a].n || a - b;
            });
            can.length = Math.min(can.length, 4 + Math.round(NW_MAX / 2)); // 远渡重洋的只是少数几个航海科技领先的强国
            if (colonialAge === null) {
                colonialAge = y;
                if (geoPol) refreshRoutesPol();
                ev(y, 'discovery', { p: can[0], r: PPol[can[0]].cap });
            }
            for (const p of can) {
                const q = PPol[p], meta = info.get(p);
                const prob = (meta.steam ? 0.24 : 0.16) * (meta.maritime ? 1.2 : 1) * q.coh;
                if (rndK() > prob)
                    continue;
                // 选登陆点：优先选择己方跨洋航程可及、距离更近的新大陆沿岸，无主或本地政权弱小处；靠近已有据点更可能
                let tot = 0;
                const w = nwCoast.map((r) => {
                    const o = owner[r];
                    if (o === p)
                        return 0;
                    let v = 0.2 + RPol.hab[r];
                    if (o >= 0) {
                        const cso = o < cs.length ? cs[o] : Math.max(2, sg[PPol[o].cap]);
                        if (!isNW(PPol[o].cap) || cso >= 6)
                            return 0;
                        v *= 0.35;
                    }
                    let d = Infinity;
                    for (const a of meta.regs) {
                        const dd = kmBetween(a, r);
                        if (dd < d)
                            d = dd;
                    }
                    if (d > meta.reach)
                        v *= meta.steam ? 0.45 : 0.08;
                    v /= 0.65 + d / Math.max(1200, meta.reach);
                    // 航线的新大陆端港附近最容易登陆
                    if (seaGraphPol) {
                        // 先在可达海岸登陆，随后才能沿同一陆块向邻近海岸推进。
                        let best = 0;
                        for (const [port, weight] of meta.arrivals) {
                            if (RPol.landComp[port] !== RPol.landComp[r]) continue;
                            const km = kmBetween(port, r);
                            if (km <= 600) best = Math.max(best, weight / (1 + km / 160));
                        }
                        if (!best) return 0;
                        v *= best * landfallValuePol(q.cap, r);
                    } else if (meta.laneNW.length) {
                        let dl = Infinity;
                        for (const n of meta.laneNW) {
                            const dd = kmBetween(n, r);
                            if (dd < dl)
                                dl = dd;
                        }
                        if (dl < 900)
                            v *= 3 - 2 * dl / 900;
                    }
                    if (q.colBase && q.colBase.has(RPol.landComp[r]))
                        v *= 2.5;
                    tot += v;
                    return v;
                });
                if (!tot || !nwCoast.length)
                    continue;
                let pick = rndK() * tot, b = -1;
                for (let i = 0; i < w.length; i++) {
                    if (!(w[i] > 0)) continue;
                    b = nwCoast[i];
                    pick -= w[i];
                    if (pick <= 0) break;
                }
                if (b < 0) continue;
                const o0 = owner[b];
                setOwner(b, p, y);
                if (o0 >= 0 && PPol[o0].died === null) {
                    if (PPol[o0].n === 0)
                        kill(o0, y, p);
                    else if (PPol[o0].cap === b)
                        moveCapital(o0, y, 'sack');
                }
                if (rndK() < 0.6)
                    setCult(b, q.civ, y);
                if (rndK() < 0.6 && rel[q.cap] >= 0)
                    setRel(b, rel[q.cap], y); // 殖民统治与传教影响
                if (!q.colBase)
                    q.colBase = new Map(), q.colSince = new Map();
                const lc = RPol.landComp[b];
                if (!q.colBase.has(lc)) {
                    q.colBase.set(lc, b);
                    q.colSince.set(lc, y);
                    ev(y, 'colony', { p, r: b, city: bigCity(b, y), first: !q.colonized });
                    q.colonized = true;
                }
            }
            // 殖民带来的发展：旧大陆国家统治下的新大陆土地逐步跟上宗主国（最多低一个阶段）
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0 || !isNW(r) || isNW(PPol[p].cap))
                    continue;
                const csp = p < cs.length ? cs[p] : Math.max(2, sg[PPol[p].cap]);
                if (csp < 7)
                    continue;
                const t = csp - 1;
                if (sg[r] < t && rndK() < 0.12) {
                    const s1 = sg[r] + 1;
                    if (D.Y[s1 * NN + r] > y)
                        D.Y[s1 * NN + r] = y;
                    for (let s2 = s1 + 1; s2 <= 8; s2++)
                        if (D.Y[s2 * NN + r] < y)
                            D.Y[s2 * NN + r] = y;
                    sg[r] = s1;
                }
            }
            // 直属据点经营满一百二十年后才有条件分治。母国能维持联系时先自治，衰弱时可以直接独立。
            if ((y / TICK) % 3 === 0)
                for (const p of alivePs) {
                    const q = PPol[p];
                    if (!q.colBase || q.died !== null || q.n <= 0 || isNW(q.cap))
                        continue;
                    for (const [lc] of [...q.colBase]) {
                        if (y - q.colSince.get(lc) < 120)
                            continue;
                        const regs = ownedRegions(p).filter(r => RPol.landComp[r] === lc && isNW(r) && r !== q.cap);
                        if (!regs.length) {
                            q.colBase.delete(lc);
                            q.colSince.delete(lc);
                            continue;
                        }
                        // 新大陆不占旧大陆的收束名额。仍遵守全局运算上限，避免新航路断绝时冻结既有据点。
                        if (regs.length < 2 || activeCountryActors.size >= ALL_CAP) continue;
                        const settled = y - q.colSince.get(lc) - 120;
                        const chance = .12 + .03 * Math.min(8, regs.length) + Math.min(.24, settled / 500);
                        if (rndK() > chance + (q.coh < .5 ? .12 : 0)) continue;
                        // 大片殖民地按各自的中心分成几块各自独立（西属美洲分出十几国，而不是一整块）
                        const k = Math.min(6, 1 + Math.floor(regs.length / 16)), inReg = new Set(regs), ranked = regs.slice().sort((a: number, b: number) => regionPop(b, y) - regionPop(a, y) || a - b), seeds = [ranked[0]];
                        for (const r of ranked) {
                            if (seeds.length >= k)
                                break;
                            if (seeds.every((s0: number) => kmBetween(s0, r) > 450))
                                seeds.push(r);
                        }
                        const part = new Map(seeds.map((s0: number, i: number) => [s0, i])), qq = seeds.slice();
                        for (let i = 0; i < qq.length; i++) {
                            const a = qq[i];
                            for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                                if (eSea[kk])
                                    continue;
                                const b = RPol.nbr[kk];
                                if (inReg.has(b) && !part.has(b)) {
                                    part.set(b, part.get(a)!);
                                    qq.push(b);
                                }
                            }
                        }
                        let left = 0;
                        for (let i = 0; i < seeds.length; i++) {
                            const piece = regs.filter((r: number) => part.get(r) === i);
                            // 人口不足的据点继续由母国管辖，不授予无法维持的自治或独立。
                            if (piece.length < 2 || activeCountryActors.size >= ALL_CAP || !viableTerritory(piece, y, false)) {
                                left += piece.length;
                                continue;
                            }
                            const seat = bigRegion(piece, y), civ = rulingCultureAtPol(q, y);
                            setCult(seat, civ, y);
                            if (rel[q.cap] >= 0)
                                setRel(seat, rel[q.cap], y); // 独立时殖民者精英掌权：首都随宗主国的文化与宗教
                            const autonomous = q.liege < 0 && q.coh >= .5 && q.n > piece.length * 2 && info.has(p);
                            const c = newPolity(y, seat, [{ id: p, kind: autonomous ? 'colony' : 'secede' }], civ);
                            PPol[c].org = q.org || y;
                            PPol[c].coh = 0.85;
                            PPol[c].colonialFrom = p;
                            PPol[c].creole = true;
                            inheritRegions(piece.map((r: number) => [r, c]), y);
                            if (autonomous) setLiege(c, p, y, 'colony');
                            else ev(y, 'independence', { p: c, q: p, r: seat });
                        }
                        left += regs.filter((r: number) => !part.has(r)).length;
                        if (left) {
                            const base = regs.find(r => owner[r] === p);
                            if (base !== undefined && owner[q.colBase.get(lc)] !== p) q.colBase.set(lc, base);
                        } else {
                            q.colBase.delete(lc);
                            q.colSince.delete(lc);
                        }
                    }
                }
        }
