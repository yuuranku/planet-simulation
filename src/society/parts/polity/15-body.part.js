        // ---------- 草原：诸部难以统一；偶有雄主统一草原、挥师入侵农耕之地——入主成功则定居封建化，否则雄主死后诸部离散、退回草原；
        //            前近代农耕国家直辖的草原诸部容易叛离，多半只能册封为藩 ----------
        function steppeKid(c, y, parentNomad) {
            const Q = P[c];
            if (typeOfCult(Q.civ) !== 'pastoral' && !parentNomad && R.pasture[Q.cap] < 0.45)
                return;
            let sw = 0, aw = 0, best = -1, bp = -1;
            for (let r = 1; r <= nR; r++)
                if (owner[r] === c) {
                    const w = R.weight[r] + 1e-6;
                    aw += w;
                    if (isSteppe(r)) {
                        sw += w;
                        if (R.pasture[r] > bp) {
                            bp = R.pasture[r];
                            best = r;
                        }
                    }
                }
            if (aw <= 0)
                return;
            const sh = sw / aw;
            if (sh >= 0.6 && Q.n >= 2 && rnd() < (typeOfCult(Q.civ) === 'pastoral' ? 0.9 : 0.5)) {
                Q.nomad = true;
                delete Q.settled;
                delete Q.settledCiv;
                delete Q._settledRegion;
                delete Q.leftSteppe;
                if (R.pasture[Q.cap] < 0.3 && best >= 0) {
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
        function nomadSplit(p, y, regs, kind) {
            const q = P[p], k = Math.min(4, 1 + Math.floor(regs.length / 5), 1 + splitSlots()), seeds = [q.cap];
            const ranked = regs.filter(r => r !== q.cap).sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b);
            for (const r of ranked) {
                if (seeds.length >= k)
                    break;
                if (seeds.every(s => kmBetween(s, r) > 300))
                    seeds.push(r);
            }
            if (seeds.length < 2)
                return [];
            const set = new Set(regs), part = new Map(), queue = [];
            seeds.forEach((s, i) => { part.set(s, i); queue.push(s); });
            for (let i = 0; i < queue.length; i++) {
                const a = queue[i];
                for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                    const b = R.nbr[kk];
                    if (set.has(b) && !part.has(b) && owner[b] === p) {
                        part.set(b, part.get(a));
                        queue.push(b);
                    }
                }
            }
            const kids = [];
            for (let i = 1; i < seeds.length; i++) {
                const c = newPolity(y, seeds[i], [{ id: p, kind }], rulingCultureAt(q, y));
                P[c].nomad = true;
                delete P[c].settled;
                delete P[c].settledCiv;
                delete P[c]._settledRegion;
                delete P[c].leftSteppe;
                P[c].coh = 0.6;
                kids.push(c);
            }
            inheritRegions(regs.filter(r => part.get(r) > 0 && owner[r] === p).map(r => [r, kids[part.get(r) - 1]]), y);
            return kids.filter(c => P[c].n > 0 || (P[c].died = y, false));
        }
        function steppeStep(y, alivePs, ptype, modP) {
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                // 1. 大汗崛起：草原诸部偶有雄主出，号令诸部
                if (q.horde === undefined && nomadAt(q, y) && !modP[p] && q.n >= 2 && q.coh >= 0.5 && y - (q.lastHorde || -1e9) >= 200 && rnd() < 0.004 * Math.min(2.5, q.n / 3)) {
                    q.horde = y;
                    q.hordeEnd = y + 40 + Math.floor(rnd() * 6) * 10;
                    q.coh = Math.max(q.coh, 1);
                    q.hordeLost = 0;
                    if (q.liege >= 0)
                        setLiege(p, -1, y, 'free', true);
                    ev(y, 'horde', { p, r: q.cap });
                }
                if (q.horde !== undefined) {
                    // 2. 大汗在位：相邻的游牧部族纷纷归附
                    if (y < q.hordeEnd) {
                        const nb = new Set();
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p)
                                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                                    const o = owner[R.nbr[k]];
                                    if (o >= 0 && o !== p)
                                        nb.add(o);
                                }
                        for (const v of nb) {
                            const V = P[v];
                            if (V.died !== null || V.rebel || V.horde !== undefined || !nomadAt(V, y) || V.n > q.n || rnd() > 0.35)
                                continue;
                            inheritOwned(v, p, y);
                            for (const X of P)
                                if (X.died === null && X.liege === v)
                                    setLiege(X.id, p, y, 'dynasty', true);
                            if (V.liege >= 0)
                                setLiege(v, -1, y, 'free', true);
                            if (V.peakN >= 2)
                                ev(y, 'hordeJoin', { p, q: v, r: V.cap });
                            kill(v, y, p, 'integrate');
                        }
                        continue;
                    }
                    // 3. 大汗死：入主成功的已定居封建化（草原故地可能另立汗国）；没有成功的诸部离散、退回草原
                    delete q.horde;
                    q.lastHorde = y;
                    if (!nomadAt(q, y)) {
                        const home = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p && isSteppe(r) && cult[r] >= 0 && typeOfCult(cult[r]) === 'pastoral' && kmBetween(r, q.cap) > 400)
                                home.push(r);
                        if (home.length >= 3 && rnd() < 0.6) {
                            const far = home.sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], grp = [far], seen = new Set(grp), hs = new Set(home);
                            for (let i = 0; i < grp.length; i++)
                                for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                                    const b = R.nbr[k];
                                    if (hs.has(b) && !seen.has(b)) {
                                        seen.add(b);
                                        grp.push(b);
                                    }
                                }
                            if (grp.length >= 3 && splitSlots()) {
                                const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                                P[c].nomad = true;
                                delete P[c].settled;
                                delete P[c].settledCiv;
                                delete P[c]._settledRegion;
                                delete P[c].leftSteppe;
                                P[c].coh = 0.8;
                                for (const r of grp)
                                    setOwner(r, c, y);
                                ev(y, 'steppeHome', { p: c, q: p, r: far });
                            }
                        }
                        continue;
                    }
                    let gave = 0;
                    const left = [];
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p && R.pasture[r] < 0.35)
                            left.push(r);
                    const rest = [];
                    for (const r of left) {
                        const o = prevOwner[r];
                        if (o >= 0 && o !== p && P[o].died === null && !P[o].rebel && P[o].n > 0) {
                            setOwner(r, o, y);
                            gave++;
                        }
                        else
                            rest.push(r);
                    }
                    const rs = new Set(rest), seen = new Set();
                    for (const r0 of rest) {
                        if (seen.has(r0) || owner[r0] !== p || r0 === q.cap)
                            continue;
                        const grp = [r0];
                        seen.add(r0);
                        for (let i = 0; i < grp.length; i++)
                            for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                                const b = R.nbr[k];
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
                        P[c].coh = 0.8;
                        for (const r of grp)
                            setOwner(r, c, y);
                        gave += grp.length;
                        ev(y, 'secede', { p: c, q: p, r: seat });
                    }
                    const st = [];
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
                if (ptype[p] !== 'pastoral' && !modP[p] && countrySlots()) {
                    const sp = ownedRegions(p).filter(r => r !== q.cap && isSteppe(r) && cult[r] >= 0 && typeOfCult(cult[r]) === 'pastoral');
                    if (!sp.length || rnd() > (0.02 + 0.006 * Math.min(10, sp.length)) * (1.4 - Math.min(1, q.coh)))
                        continue; // 草原越大，越难羁縻
                    const far = sp.sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], ss = new Set(sp), grp = [far], seen = new Set(grp);
                    for (let i = 0; i < grp.length && grp.length < 14; i++)
                        for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                            const b = R.nbr[k];
                            if (ss.has(b) && !seen.has(b) && grp.length < 14) {
                                seen.add(b);
                                grp.push(b);
                            }
                        }
                    const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                    P[c].nomad = true;
                    delete P[c].settled;
                    delete P[c].settledCiv;
                    delete P[c]._settledRegion;
                    delete P[c].leftSteppe;
                    P[c].coh = 0.75;
                    for (const r of grp)
                        setOwner(r, c, y);
                    const trib = q.coh > 0.6 && q.liege < 0 && rnd() < 0.6;
                    if (trib)
                        setLiege(c, p, y, 'tributary', true);
                    ev(y, 'steppeRevolt', { p: c, q: p, r: far, n: grp.length, trib });
                }
            }
        }
