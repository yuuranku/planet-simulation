        const { roadOut, routeList, seaLanes, builtSea, riverLanes, refineStats, weldStats, weldLinks, roadRecords } = refineTransport(settlements, network, allSettlements, cityOut, stateSoc);
        // 早期划区用粗路网，现世交通表只登记实际成路经过的格子。
        roadTier.fill(0);
        for (const r of routeList) if (r.mode==='road') {
            const rank = r.imp==='trunk' ? 1 : r.imp==='regional' ? 2 : 3;
            for (const c of r.cells) if (!roadTier[c] || rank<roadTier[c]) roadTier[c]=rank;
        }
        let tribalArea = 0, claimArea = 0;
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                claimArea += areaSoc[(i / WSoc) | 0];
                if (stateSoc[i] < 0)
                    tribalArea += areaSoc[(i / WSoc) | 0];
            }
        const stats = {
            worldName: drawSoc(LIBS[(cfg.seed >>> 0) % LIBS.length] || LIBS[0], 'regions').replace(/(地区|平原|高原)$/, ''),
            population: Math.round(popTotal), popRange: [popMin, popMax], supportRange: [capMin, capMax], countries: nK, provinces: provinces.length,
            settlements: cityOut.length, townTarget: target, cultures: culturesSoc.length, languages: languages.length, religions: religions.length, tribalShare: tribalArea / Math.max(1, claimArea),
            landArea: Math.round(claimArea), cellKm, era, eraLabel: AD.label, tribes: tribes.length, jimis: jimis.length, roads: routeList.length - builtSea.length, seaRoutes: builtSea.length, bridges: 0, roadBuild: Object.assign({}, refineStats, weldStats)
        };
        // ---- 细部自然地名（放在所有原有命名之后，不改变已有地名）：支脉、丘陵、各级河流 ----
        {
            const comps8 = (mask: (i: number) => unknown, minN: number) => {
                const lab = new Int32Array(N), out: any[] = [];
                let id = 0;
                for (let s0 = 0; s0 < N; s0++) {
                    if (!mask(s0) || lab[s0])
                        continue;
                    id++;
                    const c = [s0];
                    lab[s0] = id;
                    for (let h = 0; h < c.length; h++)
                        for (let d = 0; d < 8; d++) {
                            const j = NB[c[h] * 8 + d];
                            if (j >= 0 && !lab[j] && mask(j)) {
                                lab[j] = id;
                                c.push(j);
                            }
                        }
                    if (c.length >= minN)
                        out.push(c);
                }
                return out;
            };
            const geom = (comp: number[]) => {
                const y0 = (comp[0] / WSoc) | 0, x0 = comp[0] - y0 * WSoc;
                let sx = 0, sy = 0, best = comp[0];
                const pts = comp.map((i: number) => { const y = (i / WSoc) | 0; let x = i - y * WSoc; if (x - x0 > WSoc / 2)
                    x -= WSoc; if (x0 - x > WSoc / 2)
                    x += WSoc; if (e[i] > e[best])
                    best = i; sx += x; sy += y; return [x, y, e[i]]; });
                const mx = sx / comp.length, my = sy / comp.length;
                let cxx = 0, cyy = 0, cxy = 0;
                for (const [x, y] of pts) {
                    cxx += (x - mx) ** 2;
                    cyy += (y - my) ** 2;
                    cxy += (x - mx) * (y - my);
                }
                const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), l1 = (cxx + cyy) / 2 + Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy);
                return { pts, mx, my, th, len: Math.sqrt(l1 / comp.length) * 8, best, cell: Math.round(my) * WSoc + ((Math.round(mx) % WSoc) + WSoc) % WSoc };
            };
            const fine: any[] = [];
            // 支脉：大山脉内部更高的一段（阈值取山脉基准与主峰之间），只在放大后出现
            for (const par of comps8((i: number) => land[i] && e[i] >= 1500, 150)) {
                let pk = 0;
                for (const i of par)
                    if (e[i] > pk)
                        pk = e[i];
                const thr = 1500 + 0.42 * (pk - 1500), inPar = new Uint8Array(N);
                for (const i of par)
                    inPar[i] = 1;
                for (const c of comps8((i: number) => inPar[i] && e[i] >= thr, 10)) {
                    if (c.length > par.length * 0.6)
                        continue;
                    const g = geom(c), [x, y] = toFull(c.reduce((b: any, i: any) => e[i] > e[b] ? i : b, c[0]));
                    fine.push({ type: 'ridge', g, size: c.length, base: thr, peak: Math.round(e[g.best]), x, y });
                }
            }
            // 丘陵：不含 1500 m 以上山体的独立低山丘陵区
            const hill = new Uint8Array(N);
            for (let i = 0; i < N; i++)
                hill[i] = land[i] && !ice[i] && e[i] >= 550 ? 1 : 0;
            for (const c of comps8((i: number) => hill[i], 18)) {
                if (c.some((i: number) => e[i] >= 1500))
                    continue;
                const g = geom(c);
                fine.push({ type: 'hills', g, size: c.length, base: 550, peak: Math.round(e[g.best]) });
            }
            fine.sort((a: {size:number}, b: {size:number}) => b.size - a.size);
            let nRidge = 0, nHill = 0;
            for (const f of fine) {
                if (f.type === 'ridge' ? nRidge++ >= 70 : nHill++ >= 60)
                    continue;
                const lib = libAt(f.g.cell);
                let name = drawSoc(lib, 'mountains', f.type === 'ridge' ? '岭' : '山');
                if (f.type === 'hills')
                    name = name.replace(/(山脉|山地|群山|山系|山|岭|峰|岳)$/, '') + (f.size > 60 ? '丘陵' : '岭');
                else if (/(山脉|山地|群山|山系)$/.test(name))
                    name = name.replace(/(山脉|山地|群山|山系)$/, '') + '岭'; // 支脉是山脉里的一段山岭，不再叫“山脉”
                else if (!/(山|岭|峰|岳|嶂|峦|梁|岗|冈|坂|ー)$/.test(name))
                    name += '岭';
                const [x, y] = [(f.g.mx + 0.5) * 2, (f.g.my + 0.5) * 2];
                labelsSoc.push({ type: f.type, name, x, y, angle: f.g.th, len: f.g.len, size: f.size, peak: f.peak, ridge: ridgeOf(f.g.pts, f.g.th, f.base) });
            }
            // 各级河流：原有的 40 条大河认领各自的干流，其余干支流按长度依次命名（放大逐级显示）
            const RV = Hy.rivers, stems = RV.stems || [], rp = RV.pts, ro = RV.offs;
            const endOf = (st: any) => { const r = st.r[0], k = ro[r + 1] - 1; return [rp[k * 7], rp[k * 7 + 1]]; };
            const taken = new Set();
            riverNames.forEach((rn: any) => { let bi = -1, bd = 5; stems.forEach((st: any, si: number) => { if (st.mouth !== 'ocean' || taken.has(si))
                return; const [x, y] = endOf(st), d = Math.hypot(x - rn.x, y - rn.y); if (d < bd) {
                bd = d;
                bi = si;
            } }); if (bi >= 0) {
                taken.add(bi);
                rn.stem = bi;
                rn.tier = stems[bi].tier;
                rn.km = stems[bi].km;
            } });
            const midOf = (st: any) => { let n = 0; for (const r of st.r)
                n += ro[r + 1] - ro[r]; let h = n / 2; for (let j = st.r.length - 1; j >= 0; j--) {
                const r = st.r[j], m = ro[r + 1] - ro[r];
                if (h < m) {
                    const k = ro[r] + Math.floor(h);
                    return [rp[k * 7], rp[k * 7 + 1]];
                }
                h -= m;
            } return endOf(st); };
            const minKm = 2 * Math.PI * R * 0.0005, cand = stems.map((st: any, si: number) => [st, si]).filter(([st, si]: any) => !taken.has(si) && (st.tier <= 2 || st.km >= minKm)).sort((a: any, b: any) => a[0].tier - b[0].tier || b[0].km - a[0].km).slice(0, 2200);
            for (const [st, si] of cand) {
                const [x, y] = midOf(st), ci = Math.min(HSoc - 1, Math.max(0, (y / 2) | 0)) * WSoc + ((((x / 2) | 0) % WSoc) + WSoc) % WSoc;
                let cell = ci;
                if (!(land[cell] && civ[cell]))
                    for (let d = 0; d < 8; d++) {
                        const j = NB[ci * 8 + d];
                        if (j >= 0 && land[j] && civ[j]) {
                            cell = j;
                            break;
                        }
                    }
                riverNames.push({ x, y, q: 0, name: riverName(libAt(cell)), stem: si, tier: st.tier, km: st.km, minor: 1 });
            }
        }
        // 历史推演（core/history.js）所需的中间量：只留在 Worker 内，不随 ready 消息发往页面
        const hist = {
            ...settlementTerrain,
            // 人口账本只携带居民的生理和天赋数据，产地与起源规则保存在世界配置中。
            speciesLibraries: speciesLibraries.map(({id, label, description, color, temperature, mountainMobility, foodNeed, traits, life, spaces, magicAffinity}: PlanetSpecies) =>
                ({id, label, description, color, temperature, mountainMobility, foodNeed, traits, life, spaces, ...(magicAffinity !== undefined && { magicAffinity })})),
            founders, terrainSites, ...(portScores && { portScores }), aridity: dryStress, excessWater: wetStress, straitSites, oasisSites: Array.from(oasisSites.values()),
            W: WSoc, H: HSoc, N, FW, R, cellKm, lat, cosL, area: areaSoc, NB, gdist, era: cfg.era | 0, seed: cfg.seed, endYear: cfg.endYear || 0,
            land, ice, domain, oceanCoast, dCoast, e, eN, slopeN, T, Pr, kop, biome, order, grazing, woodland, pot, hab, weight, density, newW, stateFr,
            geoV: cfg.geoV >= 2 ? 2 : 1, histV, basin: histV >= 2 ? riverBasins() : null, civ, civCost: CV.cost, civSeeds: civSeeds.map((s: { cell: number; primary?: boolean }) => ({ cell: s.cell, primary: s.primary })), civLib, subsistence,
            relSeeds: relSeeds.map((s: { cell: number }) => s.cell), relRaw: religionRaw, relCost: RG.cost, religion, culture,
            country: stateSoc, province, frontier, claimed,
            settlements: allSettlements.map((s: any) => ({ cell: s.cell, ...(s.ancientPort && {ancientPort:s.ancientPort}), ...(s.creation != null && { creation: s.creation }), ...(s.refuge && {refuge:s.refuge}), ...(s.treeCity && {treeCity:true}), name: s.name, pop: s.pop, score: s.score || 0, tier: s.tier, type: s.type, role: s.role, capital: s.capital, seat: s.seat, newSeat: !!s.newSeat })),
            LIBS, usedNames, popTotal,
            // 道路：两端的格与聚落（用于推算修建年代），以及最终绘制的全分辨率折线
            ...(G.debugSociety && G.debugSociety.roadConnections ? { roadConnections: weldLinks } : {}),
            seaLanes, riverLanes,
            roads: roadRecords
        };
