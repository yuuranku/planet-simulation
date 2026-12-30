        // ---------- 草原：诸部难以统一；偶有雄主统一草原、挥师入侵农耕之地——入主成功则定居封建化，否则雄主死后诸部离散、退回草原；
        //            前近代农耕国家直辖的草原诸部容易叛离，多半只能册封为藩 ----------
        function steppeKid(c: number, y: number, parentNomad: any) {
            const Q = PPol[c];
            if (typeOfCult(Q.civ) !== 'pastoral' && !parentNomad && RPol.pasture[Q.cap] < 0.45)
                return;
            let sw = 0, aw = 0, best = -1, bp = -1;
            for (let r = 1; r <= nR; r++)
                if (owner[r] === c) {
                    const w = RPol.weight[r] + 1e-6;
                    aw += w;
                    if (isSteppe(r)) {
                        sw += w;
                        if (RPol.pasture[r] > bp) {
                            bp = RPol.pasture[r];
                            best = r;
                        }
                    }
                }
            if (aw <= 0)
                return;
            const sh = sw / aw;
            if (sh >= 0.6 && Q.n >= 2 && rndPol() < (typeOfCult(Q.civ) === 'pastoral' ? 0.9 : 0.5)) {
                Q.nomad = true;
                delete Q.settled;
                delete Q.settledCiv;
                delete Q._settledRegion;
                delete Q.leftSteppe;
                if (RPol.pasture[Q.cap] < 0.3 && best >= 0) {
                    Q.cap = best;
                    Q.caps[Q.caps.length - 1] = { year: Q.caps[Q.caps.length - 1].year, city: bigCity(best, y), r: best };
                }
            }
            else if (sh < 0.4 && Q.nomad && Q.settled === undefined) {
                Q.settled = y;
                Q.settledCiv = settleCivOf(Q.cap, Q.civ);
                if (Q.settledCiv !== Q.civ && Q.settledCiv === cult[Q.cap])
                    Q._settledRegion = Q.cap;
                Q.leftSteppe = true;
            }
        }
        function nomadSplit(p: any, y: number, regs: any, kind: any) {
            const q = PPol[p], k = Math.min(4, 1 + Math.floor(regs.length / 5), 1 + splitSlots(3)), seeds = [q.cap];
            const ranked = regs.filter((r: any) => r !== q.cap).sort((a: any, b: any) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b);
            for (const r of ranked) {
                if (seeds.length >= k)
                    break;
                if (seeds.every((s: any) => kmBetween(s, r) > 300))
                    seeds.push(r);
            }
            if (seeds.length < 2)
                return [];
            const set = new Set(regs), part = new Map(), queue: any[] = [];
            seeds.forEach((s: any, i: any) => { part.set(s, i); queue.push(s); });
            for (let i = 0; i < queue.length; i++) {
                const a = queue[i];
                for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                    const b = RPol.nbr[kk];
                    if (set.has(b) && !part.has(b) && owner[b] === p) {
                        part.set(b, part.get(a));
                        queue.push(b);
                    }
                }
            }
            const kids: any[] = [];
            for (let i = 1; i < seeds.length; i++) {
                const c = newPolity(y, seeds[i], [{ id: p, kind }], rulingCultureAtPol(q, y));
                PPol[c].nomad = true;
                delete PPol[c].settled;
                delete PPol[c].settledCiv;
                delete PPol[c]._settledRegion;
                delete PPol[c].leftSteppe;
                PPol[c].coh = 0.6;
                kids.push(c);
            }
            inheritRegions(regs.filter((r: any) => part.get(r) > 0 && owner[r] === p).map((r: any) => [r, kids[part.get(r) - 1]]), y);
            return kids.filter((c: any) => PPol[c].n > 0 || (PPol[c].died = y, false));
        }
        function steppeStep(y: number, alivePs: any, ptype: any, modP: any) {
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                // 1. 大汗崛起：草原诸部偶有雄主出，号令诸部（大汗在世与间隔按统治物种寿命温和缩放）
                const hordeSp = clampPol(Math.pow(speciesDynastyScale(q, y), 0.78), 0.5, 4.0);
                if (q.horde === undefined && nomadAt(q, y) && !modP[p] && q.n >= 2 && q.coh >= 0.5 && y - (q.lastHorde || -1e9) >= Math.round(200 * hordeSp) && rndPol() < 0.004 * Math.min(2.5, q.n / 3)) {
                    q.horde = y;
                    q.hordeEnd = y + Math.max(20, Math.round((40 + Math.floor(rndPol() * 6) * 10) * hordeSp / 10) * 10);
                    q.coh = Math.max(q.coh, 1);
                    q.hordeLost = 0;
                    if (q.liege >= 0)
                        setLiege(p, -1, y, 'free', true);
                    ev(y, 'horde', { p, r: q.cap });
                }
                if (q.horde !== undefined) {
                    // 2. 大汗在位：相邻的游牧部族纷纷归附
                    if (y < q.hordeEnd) {
                        const nb = new Set<any>();
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p)
                                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                                    const o = owner[RPol.nbr[k]];
                                    if (o >= 0 && o !== p)
                                        nb.add(o);
                                }
                        const baseN = q.n, maxHordeN = Math.max(36, Math.round(regionsPerCountry * 3.8));
                        let joinedThisTick = 0, addedThisTick = 0;
                        for (const v of nb) {
                            if (joinedThisTick >= 2 || q.n >= maxHordeN) break;
                            const V = PPol[v];
                            // 以回合初规模为上限、单回合至多兼并两部且单部不可反超自身，避免大汗一回合内链式滚雪球十倍瞬移
                            if (V.died !== null || V.rebel || V.horde !== undefined || !nomadAt(V, y) || V.n > Math.max(4, Math.floor(baseN * 0.85)) || addedThisTick + V.n > Math.max(10, Math.floor(baseN * 1.1)) || rndPol() > 0.35)
                                continue;
                            const vn = V.n;
                            inheritOwned(v, p, y);
                            for (const X of PPol)
                                if (X.died === null && X.liege === v)
                                    setLiege(X.id, p, y, 'dynasty', true);
                            if (V.liege >= 0)
                                setLiege(v, -1, y, 'free', true);
                            if (V.peakN >= 2)
                                ev(y, 'hordeJoin', { p, q: v, r: V.cap });
                            kill(v, y, p, 'integrate');
                            joinedThisTick++;
                            addedThisTick += vn;
                        }
                        continue;
                    }
                    // 3. 大汗死：入主成功的已定居封建化（草原故地可能另立汗国）；没有成功的诸部离散、退回草原
                    delete q.horde;
                    q.lastHorde = y;
                    if (!nomadAt(q, y)) {
                        const home: any[] = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p && isSteppe(r) && cult[r] >= 0 && civilized(cult[r]) && typeOfCult(cult[r]) === 'pastoral' && kmBetween(r, q.cap) > 400)
                                home.push(r);
                        if (home.length >= 3 && rndPol() < 0.6) {
                            const far = home.sort((a: any, b: any) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], grp = [far], seen = new Set(grp), hs = new Set(home);
                            for (let i = 0; i < grp.length; i++)
                                for (let k = RPol.off[grp[i]]; k < RPol.off[grp[i] + 1]; k++) {
                                    const b = RPol.nbr[k];
                                    if (hs.has(b) && !seen.has(b)) {
                                        seen.add(b);
                                        grp.push(b);
                                    }
                                }
                            if (grp.length >= 3 && splitSlots()) {
                                const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                                PPol[c].nomad = true;
                                delete PPol[c].settled;
                                delete PPol[c].settledCiv;
                                delete PPol[c]._settledRegion;
                                delete PPol[c].leftSteppe;
                                PPol[c].coh = 0.8;
                                for (const r of grp)
                                    setOwner(r, c, y);
                                ev(y, 'steppeHome', { p: c, q: p, r: far });
                            }
                        }
                        continue;
                    }
                    let gave = 0;
                    const left: number[] = [];
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p && RPol.pasture[r] < 0.35)
                            left.push(r);
                    const rest: number[] = [];
                    for (const r of left) {
                        const o = prevOwner[r];
                        if (o >= 0 && o !== p && PPol[o].died === null && !PPol[o].rebel && PPol[o].n > 0) {
                            setOwner(r, o, y);
                            gave++;
                        }
                        else
                            rest.push(r);
                    }
                    if (q.died === null && q.n === 0)
                        kill(p, y, -1, 'quiet');
                    else if (q.died === null && q.n > 0 && owner[q.cap] !== p)
                        moveCapital(p, y, 'sack');
                    const rs = new Set(rest), seen = new Set();
                    for (const r0 of rest) {
                        if (seen.has(r0) || owner[r0] !== p || r0 === q.cap)
                            continue;
                        const grp = [r0];
                        seen.add(r0);
                        for (let i = 0; i < grp.length; i++)
                            for (let k = RPol.off[grp[i]]; k < RPol.off[grp[i] + 1]; k++) {
                                const b = RPol.nbr[k];
                                if (rs.has(b) && !seen.has(b) && owner[b] === p && b !== q.cap) {
                                    seen.add(b);
                                    grp.push(b);
                                }
                            }
                        const seat = bigRegion(grp, y), civ = civOfNew(seat);
                        if (!civilized(civ)) {
                            releaseTribes(p, grp, y);
                            gave += grp.length;
                            continue;
                        }
                        if (!countrySlots())
                            continue;
                        const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                        PPol[c].coh = 0.8;
                        for (const r of grp)
                            setOwner(r, c, y);
                        gave += grp.length;
                        ev(y, 'secede', { p: c, q: p, r: seat });
                    }
                    const st: any[] = [];
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p)
                            st.push(r);
                    const kids = q.n >= 4 ? nomadSplit(p, y, st, 'split') : [];
                    q.coh = Math.min(q.coh, 0.45);
                    const lostCrown = q.crown !== undefined;
                    if (lostCrown)
                        uncrown(p, y); // 草原上的帝号系于大汗一身：诸部离散，帝号随之断绝
                    ev(y, 'hordeFall', { p, kids, r: q.cap, gave, lostCrown });
                    continue;
                }
                // 4. 前近代农耕国家直辖的草原：诸部叛离，另立汗国（国势尚强时多半册封为藩）
                if (ptype[p] !== 'pastoral' && !modP[p]) {
                    const sp = ownedRegions(p).filter((r: number) => r !== q.cap && isSteppe(r) && cult[r] >= 0 && civilized(cult[r]) && typeOfCult(cult[r]) === 'pastoral');
                    if (!sp.length || !countrySlots(1) || rndPol() > (0.02 + 0.006 * Math.min(10, sp.length)) * (1.4 - Math.min(1, q.coh)))
                        continue; // 草原越大，越难羁縻
                    const far = sp.sort((a: any, b: any) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], ss = new Set(sp), grp = [far], seen = new Set(grp);
                    for (let i = 0; i < grp.length && grp.length < 14; i++)
                        for (let k = RPol.off[grp[i]]; k < RPol.off[grp[i] + 1]; k++) {
                            const b = RPol.nbr[k];
                            if (ss.has(b) && !seen.has(b) && grp.length < 14) {
                                seen.add(b);
                                grp.push(b);
                            }
                        }
                    const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                    PPol[c].nomad = true;
                    delete PPol[c].settled;
                    delete PPol[c].settledCiv;
                    delete PPol[c]._settledRegion;
                    delete PPol[c].leftSteppe;
                    PPol[c].coh = 0.75;
                    for (const r of grp)
                        setOwner(r, c, y);
                    const trib = q.coh > 0.6 && q.liege < 0 && rndPol() < 0.6;
                    if (trib)
                        setLiege(c, p, y, 'tributary', true);
                    ev(y, 'steppeRevolt', { p: c, q: p, r: far, n: grp.length, trib });
                }
            }
        }
