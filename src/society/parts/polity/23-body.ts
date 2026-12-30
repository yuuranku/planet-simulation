        // ---------- 海上力量：希腊、南岛式的群岛文明 ----------
        // 陆战只走陆路；海上另算：海洋文明、商贸文化，以及疆土多在海岛与沿海的国家有海上力量，航程随时代增长。
        //  - 拓殖：附近无主的海岛渐次收入版图（南岛式的岛链扩张）；
        //  - 渡海兼并：疆土全在海岛上的小国，被航程以内更强的海上国家兼并或收为附庸——群岛由此归于一两个海上强国（雅典、塞琉、满者伯夷式），
        //    而不是一岛一国，把国家数量的份额都占在海上
        function seaStep(y: number, pw: ArrayLike<number>, cs: ArrayLike<number>) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const coastN = new Float64Array(PPol.length), islN = new Float64Array(PPol.length);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                if (RPol.coast[r])
                    coastN[p]++;
                if (isle(r))
                    islN[p]++;
            }
            const marC = new Float64Array(PPol.length).fill(-1);
            const mar = (p: number) => { if (marC[p] >= 0)
                return marC[p]; const q = PPol[p], n = Math.max(1, q.n); let m = typeOfCult(q.civ) === 'maritime' ? 1 : polStyle(q) === 'mercantile' ? 0.8 : 0; m = Math.max(m, 0.7 * coastN[p] / n, islN[p] / n); return (marC[p] = m); };
            const csOf = (p: number) => p < cs.length ? cs[p] : Math.max(2, sg[PPol[p].cap]);
            const pwOf = (p: number) => p < pw.length && pw[p] > 0 ? pw[p] : Math.max(0.05, PPol[p].n * (0.35 + PPol[p].coh));
            const range = (p: number) => SEA_KM[clampPol(csOf(p), 1, 8)] * (0.5 + 0.7 * mar(p));
            const boost = overfull() ? 2 : 1; // 收束期国家太多：海上兼并更频繁
            // 拓殖无主的海岛
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || !isle(r) || !habitable(r) || sg[r] < 1)
                    continue;
                let to = -1, bv = 0;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    if (!eSea[k])
                        continue;
                    const o = owner[RPol.nbr[k]];
                    if (!live(o) || looseAt(PPol[o], y) === 'primitive' || nwBlock(o, r, y))
                        continue;
                    if ((PPol[o].admFill || 0) >= 0.95 || PPol[o].n >= Math.max(18, 3.8 * regionsPerCountry))
                        continue;
                    const km = RPol.edges[RPol.eid[k]].km;
                    if (km > range(o))
                        continue;
                    const v = pwOf(o) * mar(o) * seaAccessPol(RPol.nbr[k], r, y, km);
                    if (v > bv) {
                        bv = v;
                        to = o;
                    }
                }
                if (to >= 0 && rndSea() < 0.04 + 0.12 * mar(to)) {
                    setOwner(r, to, y);
                    ev(y, 'islandSettle', { p: to, r, n: 1, regions: [r] });
                }
            }
            // 渡海兼并：疆土全在海岛上的小国
            const byP = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0) {
                    let L = byP.get(p);
                    if (!L)
                        byP.set(p, L = []);
                    L.push(r);
                }
            }
            const done = new Set();
            for (const [v, regs] of byP) {
                const V = PPol[v];
                if (!live(v) || done.has(v) || V.n > ISL_N || !regs.every(isle) || protectedFromMergerPol(V, y))
                    continue;
                let to = -1, bv = 0;
                for (const a of regs)
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const o = owner[RPol.nbr[k]];
                        if (o === v || !live(o) || done.has(o) || PPol[o].liege >= 0 || topLiege(o) === topLiege(v) || allied(o, v))
                            continue;
                        if (RPol.edges[RPol.eid[k]].km > range(o))
                            continue;
                        const v2 = pwOf(o) * (0.4 + mar(o)) * seaAccessPol(RPol.nbr[k], a, y, RPol.edges[RPol.eid[k]].km);
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0)
                    continue;
                // 校验接收方行政承载与规模上限，防止大型陆权或海上巨兽无上限跨海吞并整片群岛
                if ((PPol[to].admFill || 0) >= 0.92 || PPol[to].n >= Math.max(18, 3.6 * regionsPerCountry))
                    continue;
                const m = mar(to), need = m >= 0.5 ? 1.6 : 3;
                if (pwOf(to) < need * pwOf(v) || csOf(to) < 3)
                    continue;
                if (rndSea() > (0.03 + 0.07 * m) * boost)
                    continue;
                if (peacefulRecv.has(to) || peacefulRecv.has(v))
                    continue;
                done.add(v);
                done.add(to);
                const toIsMainlandPower = PPol[to].n >= 10 && islN[to] < PPol[to].n * 0.35;
                if (V.liege < 0 && !looseAt(V, y) && (toIsMainlandPower || (feudal(csOf(to), y) && !overfull())) && rndSea() < (toIsMainlandPower ? 0.65 : 0.4)) {
                    setLiege(v, topLiege(to), y, 'submit');
                    continue;
                }
                peacefulRecv.add(to);
                inheritOwned(v, to, y);
                for (const X of PPol)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, to, y, 'dynasty', true);
                if (V.liege >= 0)
                    setLiege(v, -1, y, 'annexV', true);
                kill(v, y, to, 'integrate');
                ev(y, 'islandAnnex', { p: to, q: v, r: regs[0] });
            }
            // 海岛诸部会盟：群岛上的部落联盟、诸部隔着不远的海峡归附更大的一部或近旁的海上国家（南岛式的跨岛酋邦），群岛不会一岛一部
            for (const [v, regs] of byP) {
                const V = PPol[v];
                if (!live(v) || done.has(v) || !looseAt(V, y) || V.liege >= 0 || V.vas.at(-2) === y || !regs.every(isle))
                    continue;
                let to = -1, bv = 0;
                for (const a of regs)
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const o = owner[RPol.nbr[k]];
                        if (o === v || !live(o) || done.has(o) || PPol[o].liege >= 0)
                            continue;
                        const km = RPol.edges[RPol.eid[k]].km, O = PPol[o];
                        if (km > Math.max(SEA_LINK * (looseAt(PPol[o], y) ? 2 : 1.6), range(o)))
                            continue;
                        if (O.n < V.n || (O.n === V.n && pwOf(o) < 1.3 * pwOf(v)))
                            continue;
                        const oIsLoose = !!steppeOrLooseAt(O, y);
                        // 防止已成形的大型海权/陆权通过海岛诸部会盟无上限白吞整片赤道群岛部落
                        if (!oIsLoose) {
                            const maxHostN = (O.jungleNow || 0) >= 0.28 ? Math.max(14, 2.0 * regionsPerCountry) : Math.max(16, 2.8 * regionsPerCountry);
                            if ((O.admFill || 0) >= 0.88 || O.n >= maxHostN || peacefulRecv.has(o))
                                continue;
                        }
                        const peerBoost = oIsLoose ? 1.85 : 0.75;
                        const v2 = (O.n + 1) * (1 + mar(o)) * peerBoost / (1 + km / 200) * seaAccessPol(RPol.nbr[k], a, y, km);
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0 || rndSea() > (0.06 + 0.06 * mar(to)) * boost)
                    continue;
                if (!steppeOrLooseAt(PPol[to], y)) peacefulRecv.add(to);
                done.add(v);
                done.add(to);
                inheritOwned(v, to, y);
                for (const X of PPol)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, to, y, 'dynasty', true);
                kill(v, y, to, 'integrate');
                ev(y, looseAt(PPol[to], y) ? 'looseJoin' : 'islandAnnex', { p: to, q: v, r: regs[0] });
            }
        }
