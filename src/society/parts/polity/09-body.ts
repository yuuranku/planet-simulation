        // ---------- 宗藩：附庸保有自己的疆土与朝廷，向宗主称臣纳贡；同一宗藩体系内互不攻伐 ----------
        function setLiege(v: any, l: any, y: any, kind: any, quiet?: any) {
            const V = PPol[v];
            if (V.liege === l)
                return;
            const old = V.liege;
            V.liege = l;
            V.vas.push(y, l);
            V.vasSince = y;
            if (l >= 0 && V.crown !== undefined)
                uncrown(v, y, 'vassal', l); // 向他国称臣：去帝号
            if (!quiet) {
                if (l >= 0)
                    ev(y, 'vassal', { p: l, q: v, r: V.cap, how: kind || 'submit' });
                else if (old >= 0)
                    ev(y, kind === 'annexV' ? 'vassalAnnex' : 'vassalFree', { p: old, q: v, r: V.cap });
            }
        }
        // 世界所处的大时代（时间轴顶部的分期，按人口领先的那部分世界所处的阶段划分，随各地发展快慢而定，不是固定年份）
        const worldEra = (y: any) => D.eraAt[Math.min(D.eraAt.length - 1, Math.max(0, Math.floor(y / D.eraStep)))] || 0;
        // 封建宗藩：封建阶段的政权；世界进入封建时代后，尚在王国、帝国阶段的政权也行分封；世界进入前近代后不再新封附庸
        const feudal = (st: any, y: any) => { const we = worldEra(y); return we < 7 && (st === 6 || (st >= 4 && st <= 5 && we === 6)); };
        const topLiege = (p: any) => { let x = p; for (let g = 0; g < 8 && PPol[x].liege >= 0; g++)
            x = PPol[x].liege; return x; };
        function setOwner(r: any, p: any, y: any, keep?: any) {
            const old = owner[r];
            if (old === p)
                return;
            const pv = prov[r];
            if (!keep) {
                if (pv >= 0) {
                    prevProv[r] = pv;
                    setProv(r, -1, y);
                }
                prevOwner[r] = old;
                occSince[r] = y;
            }
            owner[r] = p;
            log.push(r, y, p);
            if (old >= 0) {
                if (PPol[old].n === 1)
                    trackCountry(PPol[old], -1);
                PPol[old].n--;
            }
            if (p >= 0) {
                PPol[p].heldRegions.add(r);
                if (PPol[p].n === 0)
                    trackCountry(PPol[p], 1);
                PPol[p].n++;
                if (PPol[p].rebel)
                    PPol[p].lastRebelGain = y;
                if (PPol[p].n > PPol[p].peakN) {
                    PPol[p].peakN = PPol[p].n;
                    PPol[p].peakYear = y;
                }
            }
            const nl = p >= 0 ? PPol[p].lin : -1, ol = old >= 0 ? PPol[old].lin : -1;
            if (nl !== ol)
                linOwnSince[r] = y;
        }
        // 整批处理疆域继承：同一省被不同国家分走时，按实际去向拆分，
        // 治所所在部分延续原省，其余部分成为新省。整省易主则保留原省身份。
        function inheritRegions(moves: any, y: any) {
            const dest: any = new Map(moves.filter(([r, p]: any) => owner[r] !== p));
            if (!dest.size)
                return;
            const affected: any = new Set();
            for (const r of dest.keys())
                if (prov[r] >= 0)
                    affected.add(prov[r]);
            for (const v of affected) {
                const X = PV[v], groups = new Map();
                for (let r = 1; r <= nR; r++)
                    if (prov[r] === v) {
                        const p = dest.has(r) ? dest.get(r) : owner[r];
                        if (!groups.has(p))
                            groups.set(p, []);
                        groups.get(p).push(r);
                    }
                let keepOwner = dest.has(X.seat) ? dest.get(X.seat) : owner[X.seat];
                if (!groups.has(keepOwner) || keepOwner < 0)
                    keepOwner = [...groups.keys()].find((p: any) => p >= 0);
                for (const [p, regs] of groups) {
                    if (p < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    if (p === keepOwner) {
                        provOwner(v, p, y, 'inherit');
                        continue;
                    }
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    const nv = newProv(y, p, seat, 'split', [v]);
                    for (const r of regs)
                        setProv(r, nv, y);
                }
                if (X.n && prov[X.seat] !== v) {
                    const regs: any[] = [];
                    for (let r = 1; r <= nR; r++)
                        if (prov[r] === v)
                            regs.push(r);
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                    }
                    else {
                        X.seat = seat;
                        X.seats.push([y, seat]);
                        X.seatCities.push([y, seatCity(seat, y)]);
                    }
                }
            }
            for (const [r, p] of dest)
                setOwner(r, p, y, true);
        }
        function releaseTribes(p: any, regs: any, y: any) {
            if (!regs.length)
                return;
            inheritRegions(regs.map((r: any) => [r, -1]), y);
            ev(y, 'tribalFree', { p, r: regs[0], n: regs.length, regions: regs });
        }
        function inheritOwned(from: any, to: any, y: any) {
            const moves: any[] = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === from)
                    moves.push([r, to]);
            inheritRegions(moves, y);
        }
        // 城陷、分裂或旧城消失时不能等待下一次复核。先在尚存的本土核心内找能供养朝廷的城镇。
        function coreRefuge(q: any, regions: any, y: any, finalSeats?: any) {
            let choice = -1, residents = G.HistoryAdministration.minTownPopulation - 1;
            for (const r of regions) {
                if (!coreDistrict(q, r, y)) continue;
                const i = finalSeats ? finalSeats[r] : bigCity(r, y);
                if (i < 0 || CPol.cities[i].tier === 'site') continue;
                const n = capitalPopulation(i, y);
                if (n > residents) { choice = i; residents = n; }
            }
            return choice;
        }
        function moveCapital(p: any, y: any, why: any, to?: any) {
            const q = PPol[p];
            if (to === undefined) {
                const city = coreRefuge(q, ownedRegions(p), y);
                if (city >= 0)
                    return recordCapital(q, y, why, CPol.cities[city].r, city);
            }
            let best = to === undefined ? -1 : to, bv = -1;
            if (best < 0)
                for (let r = 1; r <= nR; r++)
                    if (owner[r] === p) {
                        const v = regionPop(r, y) + RPol.weight[r] * 1e-3;
                        if (v > bv) {
                            bv = v;
                            best = r;
                        }
                    }
            if (best < 0 || (best === q.cap && why !== 'found'))
                return;
            recordCapital(q, y, why, best, bigCity(best, y));
        }
        function recordCapital(q: any, y: any, why: any, r: any, city: any, move?: any) {
            if (q.cap === r && q.caps.at(-1).city === city)
                return;
            q.lastCapMove = y;
            q.cap = r;
            q.caps.push({ year: y, city, r });
            if (q.peakN >= 3 && city >= 0)
                ev(y, 'capital', { p: q.id, city, r, why, move });
        }
        function kill(q: any, y: any, by: any, kind?: any) {
            const Q = PPol[q];
            if (Q.died !== null)
                return;
            Q.died = y;
            if (by >= 0 && PPol[by] && !PPol[by].rebel)
                redirectRebels(q, by, y, -1);
            Q.coreAtDeath = historicalCores(Q.heldRegions, coreLin, Q.lin);
            Q.heldRegions.clear();
            if (by >= 0) {
                Q.children.push({ id: by, kind: kind === 'integrate' || kind === 'nomadic' ? 'conquer' : kind || 'conquer' });
                if (Q.peakN >= 3 && kind !== 'integrate')
                    ev(y, 'annex', { p: by, q, r: Q.cap, n: Q.peakN });
            }
            else if (kind !== 'quiet' && Q.peakN >= 3)
                ev(y, 'perish', { p: q, r: Q.cap }); // 失去最后的疆土而亡
            if (Q.crown !== undefined) {
                const s = Q.crown;
                uncrown(q, y);
                const B = by >= 0 ? PPol[by] : null; // 帝统：灭其国者若是同一文化圈的大国（或整国入主的外族），承袭帝统
                if (B && B.died === null && B.crown === undefined && !B.rebel && B.liege < 0 && !B.republic && (sphereOf(B) === s || kind === 'nomadic') && B.n >= 0.5 * EMPN && !crownOf.has(s))
                    crown(by, y, kind === 'nomadic' ? 'nomad' : 'conquer', q, s);
            }
        }
