        // ---------- 海上力量：希腊、南岛式的群岛文明 ----------
        // 陆战只走陆路；海上另算：海洋文明、商贸文化，以及疆土多在海岛与沿海的国家有海上力量，航程随时代增长。
        //  - 拓殖：附近无主的海岛渐次收入版图（南岛式的岛链扩张）；
        //  - 渡海兼并：疆土全在海岛上的小国，被航程以内更强的海上国家兼并或收为附庸——群岛由此归于一两个海上强国（雅典、塞琉、满者伯夷式），
        //    而不是一岛一国，把国家数量的份额都占在海上
        function seaStep(y: any, pw: any, cs: any) {
            const live = (p: any) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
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
            const mar = (p: any) => { if (marC[p] >= 0)
                return marC[p]; const q = PPol[p], n = Math.max(1, q.n); let m = typeOfCult(q.civ) === 'maritime' ? 1 : polStyle(q) === 'mercantile' ? 0.8 : 0; m = Math.max(m, 0.7 * coastN[p] / n, islN[p] / n); return (marC[p] = m); };
            const range = (p: any) => SEA_KM[clampPol(cs[p] || Math.max(2, sg[PPol[p].cap]), 1, 8)] * (0.5 + 0.7 * mar(p));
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
                    const km = RPol.edges[RPol.eid[k]].km;
                    if (km > range(o))
                        continue;
                    const v = pw[o] * mar(o);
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
                if (!live(v) || done.has(v) || V.n > ISL_N || !regs.every(isle))
                    continue;
                let to = -1, bv = 0;
                for (const a of regs)
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const o = owner[RPol.nbr[k]];
                        if (o === v || !live(o) || done.has(o) || topLiege(o) === topLiege(v) || allied(o, v))
                            continue;
                        if (RPol.edges[RPol.eid[k]].km > range(o))
                            continue;
                        const v2 = pw[o] * (0.4 + mar(o));
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0)
                    continue;
                const m = mar(to), need = m >= 0.5 ? 1.6 : 3;
                if ((pw[to] || 0) < need * (pw[v] || 0.01) || (cs[to] || 0) < 3)
                    continue;
                if (rndSea() > (0.03 + 0.07 * m) * boost)
                    continue;
                done.add(v);
                done.add(to);
                if (V.liege < 0 && !looseAt(V, y) && feudal(cs[to], y) && !overfull() && rndSea() < 0.4) {
                    setLiege(v, to, y, 'submit');
                    continue;
                }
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
                if (!live(v) || done.has(v) || !looseAt(V, y) || V.liege >= 0 || !regs.every(isle))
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
                        if (O.n < V.n && (pw[o] || 0) < 1.3 * (pw[v] || 0.01))
                            continue;
                        const v2 = (O.n + 1) * (1 + mar(o)) / (1 + km / 200);
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0 || rndSea() > (0.06 + 0.06 * mar(to)) * boost)
                    continue;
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
