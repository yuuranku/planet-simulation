        // ---------- 飞地：与本土隔着他国、又远又小的零碎领地守不住，多半割让（或被邻国吞并）给包围它的国家；海外与大块的领地不在此列 ----------
        function resolveExclaves(y, final) {
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            const byP = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && !P[p].rebel) {
                    let L = byP.get(p);
                    if (!L)
                        byP.set(p, L = []);
                    L.push(r);
                }
            }
            for (const [p, regs] of byP) {
                if (regs.length < 2)
                    continue;
                const q = P[p];
                const seen = new Set(), comps = [];
                for (const s0 of regs) {
                    if (seen.has(s0) || owner[s0] !== p)
                        continue;
                    const g = [s0];
                    seen.add(s0);
                    for (let i = 0; i < g.length; i++)
                        for (let k = R.off[g[i]]; k < R.off[g[i] + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const b = R.nbr[k];
                            if (owner[b] === p && !seen.has(b)) {
                                seen.add(b);
                                g.push(b);
                            }
                        }
                    comps.push(g);
                }
                if (comps.length < 2)
                    continue;
                let main = comps.find(g => g.includes(q.cap)) || comps.reduce((a, b) => b.length > a.length ? b : a);
                const largest = comps.reduce((a, b) => b.length > a.length ? b : a);
                if (main !== largest && main.length < 0.5 * largest.length && R.landComp[main[0]] === R.landComp[largest[0]]) {
                    // 失去陆上联系时也不能让短期攻占的新地取代本土。
                    const body=largest.filter(r=>coreDistrict(q,r,y));
                    const residents=regs=>regs.reduce((s,r)=>s+human.total(r),0);
                    const city=body.length>2*main.length && residents(body)>residents(main)*1.5 ? coreRefuge(q,body,y) : -1;
                    if (city>=0 && y-C.cities[city].founded>=50) {
                        recordCapital(q,y,'exclave',C.cities[city].r,city);
                        main = largest;
                    }
                } // 都城困在一小块孤地上：迁回疆土主体
                const lc = R.landComp[main[0]];
                for (const g of comps) {
                    if (g === main || R.landComp[g[0]] !== lc)
                        continue; // 隔海的领地不算
                    let far = Infinity;
                    for (const a of g)
                        for (const b of main) {
                            const d = kmBetween(a, b);
                            if (d < far)
                                far = d;
                        }
                    if (g.length > Math.max(3, 0.3 * main.length)) { // 大块的远地：与本土相隔太远，终会自立
                        if (far <= 350 || g.length < 3 || !splitSlots() || (!final && rndX() > 0.12))
                            continue;
                        const seat = bigRegion(g, y), civ = creole(seat, q, y);
                        if (!civilized(civ) || seatCity(seat, y) < 0 && !R.pasture[seat])
                            continue;
                        const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                        P[c].org = q.org;
                        P[c].claimLin = q.lin;
                        P[c].claimUntil = y + 300;
                        P[c].coh = 0.8;
                        inheritRegions(g.map(r => [r, c]), y);
                        ev(y, 'secede', { p: c, q: p, r: seat });
                        continue;
                    }
                    const touch = new Map();
                    for (const a of g)
                        for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const o = owner[R.nbr[k]];
                            if (o !== p && live(o))
                                touch.set(o, (touch.get(o) || 0) + Math.max(1, R.edges[R.eid[k]].len || 1));
                        }
                    let to = -1, best = 0;
                    for (const [o, v] of touch)
                        if (v > best) {
                            best = v;
                            to = o;
                        }
                    if (to < 0 || topLiege(to) === topLiege(p))
                        continue;
                    if (final ? far <= 120 : rndX() > (far > 250 ? 0.45 : far > 120 ? 0.2 : 0.06))
                        continue; // 越远越难守；终局时远处的飞地一并结清
                    inheritRegions(g.map(r => [r, to]), y);
                    if (q.peakN >= 3 || P[to].peakN >= 3)
                        ev(y, 'exclave', { p: to, q: p, r: g[0], n: g.length });
                }
            }
        }
