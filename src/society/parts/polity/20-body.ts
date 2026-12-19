        // ---------- 大航海与殖民 ----------
        function colonize(y: number, alivePs: number[], cs: Int8Array | number[]) {
            if (!nwCoast.length)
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
            const navYearOf = (p: any) => {
                if (D.NAV < 0)
                    return INFPol;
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
            const hasSteamOf = (p: any) => {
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
                if (q.died !== null || q.rebel || isNW(q.cap) || q.n < 3)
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
                for (const ln of nwLaneHeads())
                    if (owner[ln.ow] === p) {
                        laneNW.push(ln.nw);
                        if (ln.km < laneKm)
                            laneKm = ln.km;
                    }
                const hasLane = laneNW.length > 0;
                // 没有航线时只能估直线距离；真实航路要绕开半岛、顺风顺流，按 1.3 倍计
                const seaKm = hasLane ? Math.min(laneKm, minKm * 1.3) : minKm * 1.3;
                // 跨洋能力须足以到达新大陆海岸（若海洋极宽，掌握远洋航海 180 年后或蒸汽时代后也可远征）
                if (seaKm > reach && !steam && y - navY < 180)
                    continue;
                // 科技领先度（越小越优先）：越早习得远洋航海、越早进入蒸汽/高阶段、越具海洋传统、揧有新大陆航线端港，越先开启殖民
                const techLead = navY - (steam ? 140 : 0) - (maritime ? 40 : 0) - (hasLane ? 60 : 0) - Math.max(0, cs[p] - 7) * 45;
                info.set(p, { regs, navY, steam, maritime, reach, minKm: seaKm, techLead, laneNW });
                can.push(p);
            }
            if (!can.length)
                return;
            can.sort((a: any, b: any) => {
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
                        if (!isNW(PPol[o].cap) || cs[o] >= 6)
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
                    if (meta.laneNW.length) {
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
                let pick = rndK() * tot, b = nwCoast[0];
                for (let i = 0; i < w.length && pick > 0; i++) {
                    pick -= w[i];
                    b = nwCoast[i];
                }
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
                if (p < 0 || !isNW(r) || isNW(PPol[p].cap) || cs[p] < 7)
                    continue;
                const t = cs[p] - 1;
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
            // 殖民地独立：殖民满一百二十年，宗主国越虚弱越可能
            if ((y / TICK) % 3 === 0)
                for (const p of alivePs) {
                    const q = PPol[p];
                    if (!q.colBase || q.died !== null)
                        continue;
                    for (const [lc] of [...q.colBase]) {
                        if (y - q.colSince.get(lc) < 120)
                            continue;
                        const regs = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p && RPol.landComp[r] === lc)
                                regs.push(r);
                        if (!regs.length) {
                            q.colBase.delete(lc);
                            continue;
                        }
                        if (regs.length < 2 || rndK() > 0.06 + 0.02 * Math.min(10, regs.length) + (q.coh < 0.5 ? 0.12 : 0))
                            continue;
                        if (!splitSlots())
                            continue;
                        // 大片殖民地按各自的中心分成几块各自独立（西属美洲分出十几国，而不是一整块）
                        const k = Math.min(6, 1 + Math.floor(regs.length / 16)), inReg = new Set(regs), ranked = regs.slice().sort((a: any, b: any) => regionPop(b, y) - regionPop(a, y) || a - b), seeds = [ranked[0]];
                        for (const r of ranked) {
                            if (seeds.length >= k)
                                break;
                            if (seeds.every((s0: number) => kmBetween(s0, r) > 450))
                                seeds.push(r);
                        }
                        const part = new Map(seeds.map((s0: any, i: any) => [s0, i])), qq = seeds.slice();
                        for (let i = 0; i < qq.length; i++) {
                            const a = qq[i];
                            for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                                if (eSea[kk])
                                    continue;
                                const b = RPol.nbr[kk];
                                if (inReg.has(b) && !part.has(b)) {
                                    part.set(b, part.get(a));
                                    qq.push(b);
                                }
                            }
                        }
                        let left = 0;
                        for (let i = 0; i < seeds.length; i++) {
                            const piece = regs.filter((r: any) => part.get(r) === i);
                            if (piece.length < 2 || !splitSlots()) {
                                left += piece.length;
                                continue;
                            }
                            const seat = bigRegion(piece, y), civ = rulingCultureAtPol(q, y);
                            setCult(seat, civ, y);
                            if (rel[q.cap] >= 0)
                                setRel(seat, rel[q.cap], y); // 独立时殖民者精英掌权：首都随宗主国的文化与宗教
                            const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                            PPol[c].org = q.org || y;
                            PPol[c].coh = 0.85;
                            PPol[c].colonialFrom = p;
                            PPol[c].creole = true;
                            inheritRegions(piece.map((r: any) => [r, c]), y);
                            ev(y, 'independence', { p: c, q: p, r: seat });
                        }
                        left += regs.filter((r: any) => !part.has(r)).length;
                        if (left)
                            q.colSince.set(lc, y - 90);
                        else
                            q.colBase.delete(lc);
                    }
                }
        }
