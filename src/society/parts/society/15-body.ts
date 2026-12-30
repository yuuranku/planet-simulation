        // ================= 10. 省份 =================
        progressSoc('人文 · 省份', 0.93);
        function partitionProvinces(state: any, nK: any, urban: any, { stateFr, stateTrans }: any, accessFinal: any, targetCount?: any, allowSeedTowns: any = !options.transportCities) {
            const factor = [0.65, 1, 1.4][cfg.admin] || 1;
            const sCities: any = Array.from({ length: nK }, () => []), sArea = new Float64Array(nK), sPop2 = new Float64Array(nK);
            urban.forEach((s: any) => { const st = state[s.cell]; if (st >= 0)
                sCities[st].push(s); });
            for (let i = 0; i < N; i++)
                if (state[i] >= 0) {
                    sArea[state[i]] += areaSoc[(i / WSoc) | 0];
                    sPop2[state[i]] += weight[i];
                }
            const totPop2 = sPop2.reduce((a, b) => a + b, 0);
            const provTarget = Math.max(nK, targetCount || Math.round(urban.length * 0.32 * factor));
            // 先有国家、再分省：每个国家按“人口为主、面积兜底”定省数；城市不够时在人口相对集中处新设县城为省会
            const provSeeds: any = [], provState: any = [], provSeat: any = [], newSeats: any = [];
            const sCells: any = Array.from({ length: nK }, () => []);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0 && !ice[i])
                    sCells[state[i]].push(i);
            const cellsPerProv = sCells.reduce((a: any, b: any) => a + b.length, 0) / Math.max(1, provTarget);
            for (let st = 0; st < nK; st++) {
                const cells = sCells[st];
                if (!cells.length)
                    continue;
                const list = sCities[st].slice().sort((a: any, b: any) => Number(b.capital === st) - Number(a.capital === st) || b.score - a.score);
                const popShare = sPop2[st] / Math.max(1e-9, totPop2);
                const nPop = provTarget * popShare, nArea = cells.length / (cellsPerProv * 2.6); // 稀疏地区的省最多约为平均面积的 2.6 倍
                let n = Math.round(Math.max(nPop * 0.85 + nArea * 0.15, nArea));
                const jit = ((st * 2654435761) >>> 0) / 4294967296 - 0.5, floorN = cells.length >= 30 ? (0.95 * Math.log2(cells.length / 18) + jit) * Math.sqrt(factor) : 1; // 面积保底随面积连续增长（对数），带个体差异
                if (!targetCount)
                    n = Math.max(n, Math.round(floorN));
                else if (nK === 1)
                    n = targetCount;
                n = Math.max(1, Math.min(n, Math.floor(cells.length / 9) || 1));
                const meanDen = sPop2[st] / Math.max(1e-9, sArea[st]);
                const relDen = (c: number) => Math.min(3, (weight[c] / areaSoc[(c / WSoc) | 0]) / Math.max(1e-12, meanDen));
                const sepAt = (c: any, base: any) => base * Math.max(0.35, Math.min(2.2, Math.pow(1 / Math.max(0.05, relDen(c)), 0.5)));
                const chosen = list.length ? [list[0]] : [];
                let sep = Math.sqrt(sArea[st] / n) / cellKm * 0.62;
                for (let pass = 0; pass < 5 && chosen.length < n; pass++) {
                    for (const c0 of list) {
                        if (chosen.length >= n)
                            break;
                        if (chosen.includes(c0))
                            continue;
                        if (chosen.every((o: any) => gdist(o.cell, c0.cell) >= Math.min(sepAt(o.cell, sep), sepAt(c0.cell, sep))))
                            chosen.push(c0);
                    }
                    sep *= 0.72;
                }
                // 补足：在离现有省会最远、且人口相对集中的地方新设县城
                const seedCells = chosen.map((c0: any) => c0.cell);
                while (allowSeedTowns && chosen.length < n) {
                    let best = -1, bv = -1, bd = 0;
                    for (let k = 0; k < cells.length; k += cells.length > 3000 ? 2 : 1) {
                        const c = cells[k];
                        let md = seedCells.length ? Infinity : 1e3;
                        for (const o of seedCells) {
                            const d = gdist(o, c);
                            if (d < md)
                                md = d;
                        }
                        const v = md * Math.pow(0.3 + relDen(c), 0.35) * (0.6 + 0.4 * hab[c]);
                        if (v > bv) {
                            bv = v;
                            best = c;
                            bd = md;
                        }
                    }
                    if (best < 0 || (seedCells.length && bd < 3.5))
                        break;
                    let c = best, cv = -1;
                    {
                        const y0 = (best / WSoc) | 0, x0 = best - y0 * WSoc;
                        for (let dy = -2; dy <= 2; dy++)
                            for (let dx = -2; dx <= 2; dx++) {
                                const yy = y0 + dy;
                                if (yy < 0 || yy >= HSoc)
                                    continue;
                                const j = yy * WSoc + ((x0 + dx) % WSoc + WSoc) % WSoc;
                                if (state[j] !== st || ice[j])
                                    continue;
                                const v = seatScore(hab[j], pot[j], oceanCoast[j], order[j], portScores?.[j]);
                                if (v > cv) {
                                    cv = v;
                                    c = j;
                                }
                            }
                    }
                    const seat = { cell: c, score: 0.3, type: oceanCoast[c] ? 'port' : order[c] ? 'river-city' : 'market', tier: 'town', role: 'seat', newSeat: true };
                    if (!settleOnLand(seat))
                        break;
                    newSeats.push(seat);
                    chosen.push(seat);
                    seedCells.push(c);
                }
                chosen.forEach((c0: any, k: any) => { provSeeds.push({ cell: c0.cell, strength: k === 0 ? 1.15 : 1, domain: st + 1 }); provState.push(st); provSeat.push(c0); c0.seat = provSeeds.length - 1; });
            }
            const stOwner = new Int32Array(N);
            for (let i = 0; i < N; i++)
                stOwner[i] = state[i] + 1;
            const stateValid = Uint8Array.from(state, (v: any) => v >= 0 ? 1 : 0);
            // 省域扩张：人口越稠密代价越高 → 稠密区的省小而紧凑，稀疏区的省辽阔
            const provFr = new Float32Array(N);
            {
                let md = 0;
                for (let i = 0; i < N; i++)
                    if (density[i] > md)
                        md = density[i];
                for (let i = 0; i < N; i++)
                    provFr[i] = stateFr[i] * (1 + 2.2 * Math.sqrt(density[i] / Math.max(1e-9, md)));
            }
            const PV = territory(provSeeds, { valid: stateValid, friction: provFr, trans: stateTrans, road: accessFinal, owner: stOwner });
            const province = new Int16Array(N).fill(-1);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0)
                    province[i] = PV.labels[i] ? PV.labels[i] - 1 : -1;
            // 飞地：取同国最近省
            for (let i = 0; i < N; i++)
                if (state[i] >= 0 && province[i] < 0) {
                    const st = state[i];
                    let b = -1, bd = 1e9;
                    provSeeds.forEach((p: any, k: any) => { if (provState[k] !== st)
                        return; const dd = gdist(p.cell, i); if (dd < bd) {
                        bd = dd;
                        b = k;
                    } });
                    province[i] = b;
                }
            return { province, provSeeds, provState, provSeat, newSeats, sCities };
        }
        function provincesWithin(draft: any, movement: any, access: any, urban: any, siteScore: any, nameAt: any, seatScores: any) {
            const countries = draft.countries;
            const index: any = new Map(countries.map((c: any, i: any) => [c.creation, i]));
            const coarse = new Int32Array(N).fill(-1), fine = new Int32Array(FW * PSoc.H).fill(-1);
            const first = new Int32Array(countries.length).fill(-1);
            for (let i = 0; i < N; i++) {
                const f = Math.floor(i / WSoc) * 2 * FW + (i % WSoc) * 2;
                let best = -1, votes = 0;
                for (const j of [f, f + 1, f + FW, f + FW + 1]) {
                    const id = draft.country[j], owner = index.get(id);
                    if (!draft.land[j] || owner === undefined)
                        continue;
                    fine[j] = owner;
                    if (first[owner] < 0)
                        first[owner] = j;
                    const weight = Number(draft.country[f] === id) + Number(draft.country[f + 1] === id) +
                        Number(draft.country[f + FW] === id) + Number(draft.country[f + FW + 1] === id);
                    if (weight > votes) {
                        best = owner;
                        votes = weight;
                    }
                }
                coarse[i] = best;
            }
            const sites = draft.cities.length ? draft.cities.map((c: any) => {
                const cell = Math.floor(c.y) * WSoc + ((Math.floor(c.x) % WSoc + WSoc) % WSoc);
                return { cell, score: Number.isFinite(siteScore[cell]) ? siteScore[cell] : 0,
                    capital: c.capital ? coarse[cell] : undefined };
            }).filter((s: any) => s.cell >= 0 && s.cell < N && coarse[s.cell] >= 0) : urban.filter((s: any) => coarse[s.cell] >= 0).map((s: any) => ({ ...s }));
            const { province, provSeeds, provState } = partitionProvinces(coarse, countries.length, sites, movement, access, draft.count, true);
            const byCountry = countries.map(() => []);
            provState.forEach((st: any, k: any) => byCountry[st].push(k));
            // A country can occupy only the minority pixels of every 2x2 block.
            // Give it its own province, including islands smaller than one simulation cell.
            for (let st = 0; st < countries.length; st++)
                if (!byCountry[st].length && first[st] >= 0) {
                    const f = first[st], cell = (Math.floor(f / FW) >> 1) * WSoc + ((f % FW) >> 1);
                    byCountry[st].push(provSeeds.length);
                    provSeeds.push({ cell });
                    provState.push(st);
                }
            const provinces = provSeeds.map((s: any, k: any) => ({ name: nameAt(s.cell), country: provState[k], cell: s.cell }));
            const fixed = draft.cities.map((c: any) => ({ x: c.x * 2, y: c.y * 2 }));
            const provinceF = G.Borders.provinceBoundaries(PSoc, Hy, fine, province, provinces, fixed, cfg.seed, new Int32Array(fine.length));
            return { human: { W: FW, H: PSoc.H, land: draft.land, layers: { country: fine, province: provinceF } },
                countries, province, seatScores, provinces, cities: [] };
        }
        const generatedProvinces = options.countryDraft && provincesWithin(options.countryDraft, { stateFr, stateTrans }, accessFinal, urban, siteScore, (cell: number) => drawSoc(libAt(cell), 'provinces'), provinceSeatScores({ hab, pot, oceanCoast, order, portScores }));
        const { province, provSeeds, provState, provSeat, newSeats, sCities } = partitionProvinces(stateSoc, nK, urban, { stateFr, stateTrans }, accessFinal);
        for (const seat of newSeats)
            settlements.push(seat);
        // 接入路网：沿道路代价寻最近的既有道路，修一条地方道路（新设县城、边塞共用）
        function linkToRoads(site: any) {
            const dist = new Map(), pred = new Map(), hp = new (Heap as any)(256);
            dist.set(site.cell, 0);
            hp.push(site.cell, 0);
            let hit = -1;
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c > dist.get(i))
                    continue;
                if (roadTier[i] && i !== site.cell) {
                    hit = i;
                    break;
                }
                if (c > 400)
                    break;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || roadFr[j] === Infinity)
                        continue;
                    const nc = c + 0.5 * (roadFr[i] + roadFr[j]) * DL[d];
                    if (nc < (dist.has(j) ? dist.get(j) : Infinity)) {
                        dist.set(j, nc);
                        pred.set(j, i);
                        hp.push(j, nc);
                    }
                }
            }
            if (hit < 0)
                return false;
            const path: any = [];
            let x = hit;
            while (x !== undefined) {
                path.push(x);
                x = pred.get(x);
            }
            path.reverse();
            const a = allNodes.push({ cell: site.cell, kind: 'city', s: site }) - 1, b = allNodes.push({ cell: hit, kind: 'junction' }) - 1;
            roads.push({ a, b, cells: path, imp: 'local', mode: 'road' });
            for (const c of path)
                if (!roadTier[c])
                    roadTier[c] = 3;
            return true;
        }
        for (const seat of newSeats) {
            linkToRoads(seat);
        }
