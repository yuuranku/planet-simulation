        // ---------- 帝统：帝国不是一种政体，而是文化圈里最高的法理名分（天无二日）——同一文化圈同一时间只有一个帝号，全世界的帝国也有定数；
        //            称帝要先成为本文化圈首屈一指的大国；帝号一旦确立便是法理，国势衰微也不失去，只随亡国、称臣而废，或由改朝换代、承袭、复国传下去 ----------
        const crownOf = new Map(); // 文化圈 → 当前的帝统所在
        const EMPMAX = clampPol(Math.round(((opt.cultureNames && opt.cultureNames.length) || 12) / 3), 2, 7);
        // 法理圈 = 文化库（文化组）× 大陆：用同一个文化库的各文明共享一套名号与法统，同一块大陆上只容一个帝号（自定义世界常让几个文明共用一个库）；
        // 隔海的另一块大陆、海岛自成一圈（如日本之于中国）。入主定居的政权争的是所入主之地的帝统
        // 不同种族可以使用同一套姓名，不能因此合并文明圈或继承王朝。
        const libKeyOf = (c: any) => {
            const lib = cultureDefPol(c);
            return lib ? 'lib:' + speciesOf(c) + ':' + lib.id : 'civ:' + c;
        };
        const civOfSphere = (q: any) => q.settled !== undefined && q.settledCiv !== undefined && q.settledCiv !== -1 ? q.settledCiv : q.civ;
        const sphereOf = (q: any) => { const c = civOfSphere(q); return c === -1 ? -1 : libKeyOf(c) + '@' + RPol.landComp[q.cap]; };
        const sphereCivs = (q: any) => { const c = civOfSphere(q), key = libKeyOf(c), lc = RPol.landComp[q.cap], out: any[] = []; if (c < 0)
            return [c]; (opt.cultureNames || []).forEach((_: any, k: any) => { const hr = D.hearthR ? D.hearthR[k] : 0; if (libKeyOf(k) === key && (!hr || RPol.landComp[hr] === lc))
            out.push(k); }); if (!out.includes(c))
            out.unshift(c);
        else {
            out.splice(out.indexOf(c), 1);
            out.unshift(c);
        } return out; };
        function crown(p: any, y: any, how: any, from: any, s?: any) { const q = PPol[p]; if (s === undefined)
            s = sphereOf(q); q.crown = s; q.crownS = s; crownOf.set(s, p); (q.emp = q.emp || []).push(y, null); if (how)
            ev(y, 'crown', { p, q: from, r: q.cap, how, sc: sphereCivs(q) }); }
        const lostAt = new Map(); // 文化圈 → [年份, 失去帝号者]：同一步里继起称帝的，与之对齐到同一月
        function uncrown(p: any, y: any, why?: any, by?: any) { const q = PPol[p]; if (q.crown === undefined)
            return; if (crownOf.get(q.crown) === p)
            crownOf.delete(q.crown); lostAt.set(q.crown, [y, p]); delete q.crown; q.emp[q.emp.length - 1] = y; if (why)
            ev(y, 'uncrown', { p, q: by, r: q.cap, why }); }
        const KINGN = Math.max(4, Math.round(3 * scale)); // 由公国晋为王国的规模
        function crownStep(y: any, alivePs: any, cs: any) {
            for (const [, p] of [...crownOf])
                if (PPol[p].died !== null)
                    uncrown(p, PPol[p].died);
            const top = new Map();
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || !q.n)
                    continue;
                const s = sphereOf(q);
                if (!top.has(s) || q.n > top.get(s))
                    top.set(s, q.n);
            }
            const cand: any[] = [];
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || !q.n)
                    continue;
                if (q.king === undefined && q.n >= KINGN) {
                    q.king = y;
                    if (y > q.born && !q.rtype)
                        ev(y, 'regal', { p, r: q.cap });
                } // 起义军割据成国：直接称王，不记“晋为王国” // 公国 → 王国
                if (q.crown !== undefined || q.liege >= 0 || q.republic)
                    continue;
                const s = sphereOf(q);
                if (s === -1 || crownOf.has(s) || q.n < top.get(s))
                    continue; // 须是本文化圈首屈一指的大国
                const nom = nomadAt(q, y);
                // 严酷荒漠、极寒带或重度湿热密林带难以支撑起常设跨洲大一统帝国
                if (!nom && ((q.harshNow || 0) >= 0.42 || (q.jungleNow || 0) >= 0.48))
                    continue;
                if (nom ? !(cs[p] >= 3 && q.horde !== undefined && q.n >= 0.33 * EMPN) : !(cs[p] >= 5 && q.n >= EMPN))
                    continue; // 游牧帝国：大汗号令诸部即可称尊
                cand.push(p);
            }
            cand.sort((a: any, b: any) => PPol[b].n - PPol[a].n || a - b);
            for (const p of cand) {
                if (crownOf.size >= EMPMAX + (nomadAt(PPol[p], y) ? 1 : 0))
                    continue;
                const s = sphereOf(PPol[p]);
                if (crownOf.has(s))
                    continue;
                const la = lostAt.get(s);
                crown(p, y, 'proclaim', la && la[0] === y ? la[1] : undefined);
            } // 草原帝国来去匆匆，可以多占一席
        }
        // Only bounded, reachable unclaimed pockets can be incorporated. Borders of
        // existing states change through recorded political or military actions.
        const rndFrontier = mulberry32Pol((h.seed | 0) + 79147);
        const rndFoundOrder = mulberry32Pol((h.seed | 0) + 81473), rndFound = mulberry32Pol((h.seed | 0) + 81479);
        function incorporatePockets(y: number, cap: ArrayLike<number>) {
            const countryArea = new Float64Array(PPol.length);
            let totalArea = 0;
            for (let r = 1; r <= nR; r++) {
                totalArea += RPol.area[r];
                if (owner[r] >= 0)
                    countryArea[owner[r]] += RPol.area[r];
            }
            const provinceReach = new Map(), capitalReach = new Map();
            const edgeDays = (edge: any, id: any) => administration.roadYear[id] <= y ? Math.min(G.HumanAnchors.travelDays(edge, null, null), edge.km / opt.admin.road * (1 + .05 * Math.max(0, edge.rough || 0))) : G.HumanAnchors.travelDays(edge, null, null);
            const entryDays = (p: any, r: any) => {
                const v = prov[r], X = v >= 0 ? PV[v] : null;
                if (X && X.abolished === null && owner[X.seat] === p && seatCity(X.seat, y) >= 0) {
                    if (!provinceReach.has(v))
                        provinceReach.set(v, administration.reachable({ seat: X.seat, id: v, owner, prov, year: y }));
                    return provinceReach.get(v).get(r) ?? Infinity;
                }
                if (!capitalReach.has(p)) {
                    const dist = new Map([[PPol[p].cap, 0]]), queue = new RPol.Heap(32);
                    queue.push(PPol[p].cap, 0);
                    while (queue.n) {
                        const a = queue.pop(), cost = queue.top;
                        if (dist.get(a) !== cost)
                            continue;
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            const b = RPol.nbr[k], edge = RPol.edges[RPol.eid[k]];
                            if (edge.sea || owner[b] !== p)
                                continue;
                            const days = cost + edgeDays(edge, RPol.eid[k]);
                            if (days > administration.budget || days >= (dist.get(b) ?? Infinity))
                                continue;
                            dist.set(b, days);
                            queue.push(b, days);
                        }
                    }
                    capitalReach.set(p, dist);
                }
                return capitalReach.get(p).get(r) ?? Infinity;
            };
            const candidates = G.HistoryTerritory.pockets({ R: RPol, owner,
                eligible: (r: number) => RPol.area[r] > 0 && habitable(r) && human.total(r) > 0,
                live: (p: any) => PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0,
                maxRegions: (p: any) => Math.min(8, Math.max(1, Math.floor(PPol[p].n * .15))),
                maxArea: (p: any) => Math.max(totalArea / Math.max(1, nR), countryArea[p] * .15),
                budget: (_p: unknown) => administration.budget,
                entryDays,
                edgeDays: (edge: any) => G.HumanAnchors.travelDays(edge, null, null)
            });
            const grouped = new Map();
            for (const pocket of candidates) {
                if (pocket.regions.some((r: any) => nwBlock(pocket.owner, r, y)))
                    continue;
                let regions = grouped.get(pocket.owner);
                if (!regions)
                    grouped.set(pocket.owner, regions = []);
                for (const r of pocket.regions) {
                    setOwner(r, pocket.owner, y);
                    regions.push(r);
                }
            }
            for (const [p, regions] of grouped)
                ev(y, 'territoryIntegrate', { p, r: regions[0], n: regions.length, regions });
            // 陆上相邻的居民区可逐步归附文明政权；部族原有文化不会因此立即改变。
            // 须从稳定边境出发，且在行政可达范围内；先收集候选，避免同一轮连锁扩张。
            const offers = new Map();
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || y - linOwnSince[r] < TICK || !habitable(r) || !human.total(r))
                    continue;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    const a = RPol.nbr[k], p = owner[a], edge = RPol.edges[RPol.eid[k]];
                    if (edge.sea || p < 0 || nwBlock(p, r, y) || PPol[p].died !== null || PPol[p].rebel || PPol[p].coh < .6 || !Number.isFinite(cap[p]) || PPol[p].n >= cap[p] * 1.5 || sg[PPol[p].cap] < 3 || y - linOwnSince[a] < 30)
                        continue;
                    const days = entryDays(p, a) + edgeDays(edge, RPol.eid[k]);
                    if (days > administration.budget)
                        continue;
                    // 优先归附与本国多面相邻的凹角无主地，抑制沿无人区边界单格拉出细长飘带
                    let ownNb = 0, ownDegA = 0;
                    for (let k2 = RPol.off[r]; k2 < RPol.off[r + 1]; k2++) {
                        if (!RPol.edges[RPol.eid[k2]].sea && owner[RPol.nbr[k2]] === p) ownNb++;
                    }
                    for (let k2 = RPol.off[a]; k2 < RPol.off[a + 1]; k2++) {
                        if (!RPol.edges[RPol.eid[k2]].sea && owner[RPol.nbr[k2]] === p) ownDegA++;
                    }
                    let chance = cult[r] === rulingCultureAtPol(PPol[p], y) ? .80 : cult[r] === -1 ? .32 : .06;
                    let shapeFactor = ownNb >= 2 ? (1 + 0.35 * Math.min(3, ownNb - 1)) : 1;
                    if (ownNb === 1 && PPol[p].n >= 5 && !looseAt(PPol[p], y)) {
                        const extending = kmBetween(PPol[p].cap, r) > kmBetween(PPol[p].cap, a) * 1.02;
                        if (ownDegA <= 1 && extending && PPol[p].n >= 7)
                            continue;
                        if (ownDegA <= 2 && extending) {
                            chance *= 0.35;
                            shapeFactor *= 0.25;
                        } else {
                            shapeFactor *= 0.65;
                        }
                    }
                    const score = chance * shapeFactor / (1 + days / administration.budget);
                    let list = offers.get(p);
                    if (!list)
                        offers.set(p, list = []);
                    const prev = list.find((o: any) => o.r === r);
                    if (!prev)
                        list.push({ r, chance, score });
                    else if (score > prev.score)
                        prev.score = score;
                }
            }
            for (const [p, list] of offers) {
                list.sort((a: any, b: any) => b.score - a.score || a.r - b.r);
                for (const offer of list.slice(0, 2))
                    if (owner[offer.r] < 0 && PPol[p].n < cap[p] * 1.5 && rndFrontier() < offer.chance) {
                        setOwner(offer.r, p, y);
                        ev(y, 'frontierAffiliation', { p, r: offer.r });
                    }
            }
        }
