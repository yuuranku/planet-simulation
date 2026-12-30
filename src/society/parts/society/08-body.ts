        // ================= 3. 文明发源地与范围 =================
        progressSoc('人文 · 文明发源地', 0.88);
        const urbanPhysical = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            urbanPhysical[i] = domain[i] && eN[i] < 0.72 && slopeN[i] < 0.105 ? 1 : 0;
        const civScore = new Float32Array(N);
        for (let i = 0; i < N; i++)
            civScore[i] = domain[i] ? 0.5 * popRel[i] + 0.25 * pot[i] + 0.15 * hab[i] + 0.1 * (order[i] ? 1 : 0) + 0.04 * n2((i % WSoc) * 0.2, ((i / WSoc) | 0) * 0.2) : -Infinity;
        const buildable = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            buildable[i] = urbanPhysical[i] && founders[i] >= 0 && popRel[i] >= popFloor * 0.6 ? 1 : 0;
        let nBuild = 0;
        for (let i = 0; i < N; i++)
            nBuild += buildable[i];
        // 生境交界处减慢文明扩张。跨种族贸易和迁徙仍由独立的交通与人口模拟处理。
        if (speciesLibraries.length > 1)
            for (let i = 0; i < N; i++) {
                if (founders[i] < 0) continue;
                const west = i % WSoc ? i - 1 : i + WSoc - 1, north = i < WSoc ? i : i - WSoc;
                if (founders[west] >= 0 && founders[i] !== founders[west] || founders[north] >= 0 && founders[i] !== founders[north])
                    civFriction[i] *= 1.22;
            }
        const civOrder = byScore(buildable, civScore);
        let validCount = 0;
        for (let i = 0; i < N; i++)
            validCount += domain[i];
        // The agricultural field already includes soils, growing seasons and dependable irrigation.
        // Store these two distinct livelihoods once for culture origins, regional history and roads.
        const grazing = new Uint8Array(N), woodland = new Uint8Array(N);
        const geoBlizzard = geoSoc?.coarse?.hazard?.blizzard;
        const geoCW = geoSoc?.identity.cW || 0, geoCH = geoSoc?.identity.cH || 0;
        for (let i = 0; i < N; i++) {
            if (!domain[i]) continue;
            const b = biome[i], k = kop[i];
            const steppe = k === 5 || k === 6;
            const cover = b === 3 ? 1 : b === 9 ? 0.83 : b === 14 ? 0.54 :
                b === 12 ? 0.34 : steppe ? 0.9 : b === 6 ? 0.26 : b === 1 ? 0.22 :
                (b === 7 || b === 8) ? 0.17 : 0.05;
            const water = Math.max(smoothstep(50, 300, Pr[i]), 0.65 * irrigationReliability[i] / 255, freshShore[i] ? 0.64 : 0,
                waterSoc ? Math.max(0.5 * groundwater[i], geoSitesSoc?.springSupply.get(i) || 0) : 0);
            const farm = smoothstep(0.29, 0.77, pot[i]);
            const gentle = 1 - 0.73 * smoothstep(0.05, 0.20, slopeN[i]);
            let blizzardMul = 1;
            if (geoBlizzard && geoCW && geoCH) {
                const y = (i / WSoc) | 0, x = i - y * WSoc;
                const j = Math.min(geoCH - 1, Math.floor((y * geoCH) / HSoc)) * geoCW + Math.min(geoCW - 1, Math.floor((x * geoCW) / WSoc));
                blizzardMul = 1 - 0.22 * (geoBlizzard[j] / 255);
            }
            const forage = cover * (0.17 + 0.83 * water) * gentle * (1 - 0.78 * farm) * blizzardMul;
            grazing[i] = Math.round(255 * forage);
            const canopy = b === 2 ? 1 : b === 13 ? 0.88 : b === 4 || b === 5 || b === 11 ? 0.78 : b === 10 ? 0.59 : b === 14 ? 0.36 : 0;
            const market = density[i] / (density[i] + Math.max(0.01, meanDensity));
            const riverMarket = order[i] >= 3 ? 0.18 : 0;
            woodland[i] = Math.round(255 * canopy * (1 - 0.76 * farm) * (1 - 0.40 * market - riverMarket));
            if (canopyCover?.[i]) woodland[i] = Math.max(woodland[i], canopyCover[i]);
        }
        const pastureOf = (i: number) => grazing[i] / 255;
        const ORIGIN_CATS_SOC: readonly OriginCategory[] = ['agrarian', 'pastoral', 'maritime', 'highland', 'tribal', 'new-world'];
        const isOriginCatSoc = (v: string | undefined): v is OriginCategory =>
            v !== undefined && (ORIGIN_CATS_SOC as readonly string[]).includes(v);
        const isForestBiomeSoc = (b: number) => b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13;
        const isSteppeBase = new Uint8Array(N);
        const landCompSize = new Int32Array(landComp.count + 1);
        for (let i = 0; i < N; i++) {
            if (!domain[i]) continue;
            if (landComp[i]) landCompSize[landComp[i]]++;
            if (!newW[i] && !isForestBiomeSoc(biome[i]) && (biome[i] === 3 || biome[i] === 9 || kop[i] === 5 || kop[i] === 6 || pastureOf(i) >= 0.45))
                isSteppeBase[i] = 1;
        }
        const portOpenMonths = new Uint8Array(N);
        if (geoSoc) {
            const { ports } = geoSoc;
            const countOpen = (iceMask: number) => {
                let frozen = 0;
                for (let bits = iceMask; bits; bits &= bits - 1) frozen++;
                return 12 - frozen;
            };
            for (let p = 0; p < ports.count; p++) {
                const i = coarse(ports.cell[p]);
                if (!domain[i]) continue;
                const open = countOpen(ports.iceMonthMask[p]);
                if (open > portOpenMonths[i]) portOpenMonths[i] = open;
            }
        }
        const profileCache = new Map<number, OriginGeoContext>();
        function originProfileAt(c: number, steppeSeed = false): OriginGeoContext {
            const cacheKey = steppeSeed ? c + N : c;
            const cached = profileCache.get(cacheKey);
            if (cached) return cached;
            const cy = (c / WSoc) | 0, cx = c - cy * WSoc;
            let pSum = pastureOf(c), pCnt = 1, maxRelief = 0;
            let seaNear = 0, seaTotal = 0;
            for (let d = 0; d < 8; d++) {
                const j = NB[c * 8 + d];
                if (j < 0) continue;
                seaTotal++;
                if (land[j]) {
                    pSum += pastureOf(j);
                    pCnt++;
                    const diff = Math.abs(e[j] - e[c]);
                    if (diff > maxRelief) maxRelief = diff;
                } else {
                    seaNear++;
                }
            }
            let sCount = 0;
            let ringSea = seaNear, ringTotal = seaTotal;
            for (let dy = -2; dy <= 2; dy++) {
                const yy = cy + dy;
                if (yy < 0 || yy >= HSoc) continue;
                for (let dx = -2; dx <= 2; dx++) {
                    const xx = (cx + dx + WSoc) % WSoc;
                    const j = yy * WSoc + xx;
                    if (isSteppeBase[j]) sCount++;
                    if (Math.abs(dy) === 2 || Math.abs(dx) === 2) {
                        ringTotal++;
                        if (!land[j]) ringSea++;
                    }
                }
            }
            const compSz = landComp[c] ? landCompSize[landComp[c]] : 1000;
            const islandBonus = compSz <= 24 ? 0.35 : compSz <= 80 ? 0.18 : compSz <= 180 ? 0.08 : 0;
            const coastalExposure = oceanCoast[c]
                ? clampSoc((ringTotal ? ringSea / ringTotal : 0) * 1.15 + islandBonus, 0, 1)
                : 0;
            const portScore = portScores
                ? portScores[c] / 255
                : oceanCoast[c]
                  ? clampSoc(0.25 + 0.45 * coastalExposure + (order[c] >= 2 ? 0.18 : 0) - 0.3 * smoothstep(0.04, 0.12, slopeN[c]), 0.15, 0.85)
                  : 0;
            const fisheryScore = fishery
                ? clampSoc(fishery[c] / Math.max(1, areaSoc[cy] * 0.25), 0, 1)
                : oceanCoast[c]
                  ? (seaIce[c] ? 0.25 : 0.55)
                  : 0;
            let alluvialOrLoess = false, floodplain = false, mountainRock = false;
            let mineScore = geoSitesSoc?.mine.get(c) || 0;
            if (geoSoc) {
                const fy = cy * 2, fx = cx * 2;
                for (let k = 0; k < 4; k++) {
                    const f = (fy + (k >> 1)) * FW + fx + (k & 1);
                    if (PE[f] <= 0 || HL[f]) continue;
                    const reg = geoSoc.surface.regolithAndConfidence[f] & 15;
                    const rock = geoSoc.surface.rockDisplay[f] & 15;
                    if (reg & 3) alluvialOrLoess = true;
                    if (geoSoc.surface.flood[f] >= 16) floodplain = true;
                    if (!(reg & 1) && (rock === 1 || rock === 2 || rock === 3 || rock === 5 || rock === 6))
                        mountainRock = true;
                }
            } else {
                floodplain = order[c] >= 2 && slopeN[c] < 0.04 && eN[c] < 0.22;
            }
            const ctx = G.HumanAnchors.evaluateOriginGeography({
                newWorld: Boolean(newW[c]),
                biome: biome[c],
                kop: kop[c],
                elevM: e[c],
                eN: eN[c],
                slopeN: slopeN[c],
                localReliefM: maxRelief,
                oceanCoast: Boolean(oceanCoast[c]),
                seaIce: Boolean(seaIce[c]),
                portScore,
                ...(geoSoc && { portOpenMonths: portOpenMonths[c] }),
                fisheryScore,
                coastalExposure,
                pot: pot[c],
                soilQuality: soilQualityField[c],
                waterSupply: waterSupplyField[c],
                rainfed: rainfedField[c],
                riverOrder: order[c],
                alluvialOrLoess,
                floodplain,
                pasture: pastureOf(c),
                localPasture: pSum / pCnt,
                steppeNeighbors: sCount,
                steppeSeed,
                woodland: woodland[c] / 255,
                canopy: canopyCover ? canopyCover[c] / 255 : 0,
                mountainRock,
                mineScore
            });
            profileCache.set(cacheKey, ctx);
            return ctx;
        }
        const socialOrigins = G.HumanAnchors.socialOrigins(speciesLibraries, LIBS, cfg.seed, cfg);
        const speciesCats: Set<OriginCategory>[] = speciesLibraries.map((_: PlanetSpecies, s: number) => socialOrigins.categoriesFor(s));
        const isSpecializedSpecies = (s: number) => s >= 0 && !speciesCats[s].has('agrarian') && speciesCats[s].size > 0;
        const speciesGeoScore = (i: number) => {
            const s = founders[i];
            const base = civScore[i];
            if (!isSpecializedSpecies(s)) return base;
            const profile = originProfileAt(i);
            let bestFit = 0, bestSoft = 0;
            for (const cat of speciesCats[s]) {
                if (profile.fit[cat] > bestFit) bestFit = profile.fit[cat];
                if (profile.softFit[cat] > bestSoft) bestSoft = profile.softFit[cat];
            }
            return bestFit > 0 ? base + 0.65 * bestFit : base - 0.8 + 0.3 * bestSoft;
        };
        const specialistCivOrder = speciesLibraries.some((_: PlanetSpecies, s: number) => isSpecializedSpecies(s))
            ? civOrder.slice().sort((a: number, b: number) => speciesGeoScore(b) - speciesGeoScore(a) || a - b)
            : civOrder;
        function generateCultureOrigins() {
            const civTarget = Math.max(1, Math.min(cfg.cultures, nBuild));
            // 按陆块人口分配发源地配额（每个有足够人口的陆块至少一个）
            const compPop = new Float64Array(landComp.count + 1);
            for (let i = 0; i < N; i++)
                if (landComp[i])
                    compPop[landComp[i]] += weight[i];
            const candidateByComp = new Map<number, number[]>();
            for (const i of specialistCivOrder) {
                const k = landComp[i];
                let list = candidateByComp.get(k);
                if (!list) {
                    list = [];
                    candidateByComp.set(k, list);
                }
                list.push(i);
            }
            const allPopComps = [...compPop.keys()].filter((k: number) => k > 0 && compPop[k] > 0 && candidateByComp.has(k)).sort((a: number, b: number) => compPop[b] - compPop[a]);
            const compOrder = allPopComps.filter((k: number) => compPop[k] > 0.004);
            if (!compOrder.length) compOrder.push(...allPopComps);
            const compQuota = new Map<number, number>();
            let left = civTarget;
            for (const k of compOrder)
                if (left > 0) {
                    compQuota.set(k, 1);
                    left--;
                }
            while (left > 0 && compOrder.length) {
                let best = compOrder[0], bv = -1;
                for (const k of compOrder) {
                    const v = compPop[k] / ((compQuota.get(k) || 0) + 1);
                    if (v > bv) {
                        bv = v;
                        best = k;
                    }
                }
                compQuota.set(best, (compQuota.get(best) || 0) + 1);
                left--;
            }
            const hearthCells: number[] = [], occH: number[] = [], placed = new Map<number, number>(), exhausted = new Set<number>();
            const minHD = Math.max(1, Math.sqrt(validCount / civTarget) * 0.45);
            for (const [k, qn] of compQuota) {
                const selected = spacedSelect(candidateByComp.get(k), qn, minHD, occH);
                hearthCells.push(...selected);
                placed.set(k, selected.length);
                if (selected.length < qn)
                    exhausted.add(k);
            }
            // 被间距限制占用不了的配额交给仍有候选的陆块，不产生无人区种子。
            while (hearthCells.length < civTarget) {
                let best = 0, bv = -1;
                for (const k of compOrder)
                    if (!exhausted.has(k)) {
                        const v = compPop[k] / ((placed.get(k) || 0) + 1);
                        if (v > bv) {
                            best = k;
                            bv = v;
                        }
                    }
                if (!best)
                    break;
                const selected = spacedSelect(candidateByComp.get(best), 1, minHD, occH);
                if (!selected.length) {
                    exhausted.add(best);
                    continue;
                }
                hearthCells.push(selected[0]);
                placed.set(best, (placed.get(best) || 0) + 1);
            }
            // 各聚居带先有种族，再形成文明。没有发源地的种族从自身适宜生境中选址。
            if (speciesLibraries.length > 1) {
                const represented = new Set(hearthCells.map((i: number) => founders[i]));
                for (const cell of specialistCivOrder) {
                    const s = founders[cell];
                    if (s < 0 || represented.has(s)) continue;
                    hearthCells.push(cell);
                    represented.add(s);
                    if (represented.size === speciesLibraries.length) break;
                }
            }
            // 保障启用的海洋/山地生计在发源地集合中获得代表席位（替换冗余次级农耕点，不增加总数）。
            if (civTarget >= 6) {
                const ensureNicheHearth = (cat: 'maritime' | 'highland', minFit: number) => {
                    if (!speciesCats.some(set => set.has(cat))) return;
                    if (hearthCells.some(c => !newW[c] && originProfileAt(c).fit[cat] >= minFit)) return;
                    const speciesCount = new Map<number, number>();
                    for (const c of hearthCells) {
                        const s = founders[c];
                        speciesCount.set(s, (speciesCount.get(s) || 0) + 1);
                    }
                    let victimIdx = -1, victimScore = Infinity;
                    for (let idx = hearthCells.length - 1; idx >= 0; idx--) {
                        const c = hearthCells[idx];
                        const comp = landComp[c], s = founders[c];
                        if ((placed.get(comp) || 0) < 2 || (speciesCount.get(s) || 0) < 2) continue;
                        if (newW[c] || originProfileAt(c).natural !== 'agrarian') continue;
                        const sc = civScore[c];
                        if (sc < victimScore) {
                            victimScore = sc;
                            victimIdx = idx;
                        }
                    }
                    if (victimIdx < 0) return;
                    const occOther = hearthCells.filter((_, idx) => idx !== victimIdx);
                    const cands: [number, number][] = [];
                    for (const i of civOrder) {
                        if (newW[i] || founders[i] < 0 || !speciesCats[founders[i]].has(cat)) continue;
                        const f = originProfileAt(i).fit[cat];
                        if (f < minFit) continue;
                        cands.push([i, f * 0.7 + civScore[i] * 0.3]);
                    }
                    cands.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
                    const picked = spacedSelect(cands.map(p => p[0]), 1, minHD * 0.85, occOther);
                    if (!picked.length) return;
                    const oldCell = hearthCells[victimIdx];
                    const nextCell = picked[0];
                    placed.set(landComp[oldCell], (placed.get(landComp[oldCell]) || 1) - 1);
                    placed.set(landComp[nextCell], (placed.get(landComp[nextCell]) || 0) + 1);
                    hearthCells[victimIdx] = nextCell;
                };
                ensureNicheHearth('maritime', 0.58);
                ensureNicheHearth('highland', 0.55);
            }
            const civSeeds: { cell: number; strength: number; primary: boolean; steppe?: boolean; row?: NameCulture & { species?: string; origin?: [number, number] } }[] =
                hearthCells.map((c: number) => ({ cell: c, strength: 0.88 + 0.2 * civScore[c], primary: true }));
            let CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            // 未被触及的有人口陆块：独立地方文化
            {
                const unreached = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    unreached[i] = domain[i] && !CV.labels[i] && founders[i] >= 0 && weight[i] > 0 ? 1 : 0;
                const comp = components(unreached), best = new Map<number, number>();
                for (let i = 0; i < N; i++)
                    if (comp[i]) {
                        const b = best.get(comp[i]);
                        if (b === undefined || civScore[i] > civScore[b])
                            best.set(comp[i], i);
                    }
                const cpop = new Float64Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    if (comp[i])
                        cpop[comp[i]] += weight[i];
                let added = 0;
                const sizeC = new Int32Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    sizeC[comp[i]]++;
                for (const [k, cell] of best)
                    if (cpop[k] > 0.004 && sizeC[k] >= 60 && added < Math.max(2, Math.round(civTarget * 0.5))) {
                        civSeeds.push({ cell, strength: 0.8, primary: false });
                        added++;
                    }
                if (added)
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            }
            // 草原游牧文明：仅当存在支持游牧生计的启用文化/物种时，在合格的大片连续草原腹地孕育游牧文明。
            let steppeMul: Float32Array | null = null;
            if (speciesCats.some(set => set.has('pastoral'))) {
                const steppe = new Uint8Array(N);
                let nDom = 0;
                for (let i = 0; i < N; i++) {
                    if (!domain[i])
                        continue;
                    nDom++;
                    if (
                        !newW[i] &&
                        founders[i] >= 0 &&
                        speciesCats[founders[i]].has('pastoral') &&
                        pastureOf(i) >= 0.45 &&
                        originProfileAt(i).fit.pastoral >= 0.42 &&
                        weight[i] > 0
                    )
                        steppe[i] = 1;
                }
                const comp = components(steppe), size = new Int32Array(comp.count + 1), best = new Int32Array(comp.count + 1).fill(-1);
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k)
                        continue;
                    size[k]++;
                }
                // 种子取草原腹地（离草原边缘远）里人口最多的格
                const inner = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    if (steppe[i]) {
                        let all = 1;
                        for (let d = 0; d < 8 && all; d++) {
                            const j = NB[i * 8 + d];
                            if (j >= 0 && !steppe[j])
                                all = 0;
                        }
                        inner[i] = all;
                    }
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k || !inner[i])
                        continue;
                    if (best[k] < 0 || weight[i] > weight[best[k]])
                        best[k] = i;
                }
                const minSize = Math.max(30, nDom * 0.0045), maxN = Math.max(1, Math.round(civTarget / 7));
                const ks: number[] = [];
                for (let k = 1; k <= comp.count; k++)
                    if (size[k] >= minSize && best[k] >= 0)
                        ks.push(k);
                ks.sort((a, b) => size[b] - size[a]);
                const occ = civSeeds.map(sd => sd.cell);
                let added = 0;
                for (const k of ks) {
                    if (added >= maxN)
                        break;
                    const cand: number[] = [];
                    for (let i = 0; i < N; i++)
                        if (comp[i] === k && inner[i] && founders[i] >= 0 && speciesCats[founders[i]].has('pastoral'))
                            cand.push(i);
                    cand.sort((p, q) => weight[q] - weight[p] || p - q);
                    const sp = spacedSelect(cand, 1, minHD * 0.8, occ);
                    if (!sp.length)
                        continue;
                    civSeeds.push({ cell: sp[0], strength: 0.85, primary: false, steppe: true });
                    added++;
                }
                if (added) {
                    steppeMul = new Float32Array(N);
                    for (let i = 0; i < N; i++) {
                        const v = pastureOf(i);
                        steppeMul[i] = v >= 0.5 ? 1.2 : v >= 0.2 ? 0.85 : biome[i] === 7 || biome[i] === 8 ? 0.7 : 0.55;
                    }
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys, steppeMul });
                }
            }
            return { civSeeds, CV };
        }
        // A draft's culture IDs are stable editor IDs. Convert its inhabited regions to
        // the native seed order and measure influence with the world's own travel costs.
        function readCultureOrigins(draft: {
            cultures: (NameCulture & { species?: string; src?: string; origin?: [number, number] })[];
            layer: ArrayLike<number>;
        }) {
            const rows = new Map(draft.cultures.map(c => [c.id, c])), best = new Map();
            for (let i = 0; i < N; i++) {
                const id = draft.layer[i];
                if (!domain[i] || !rows.has(id)) continue;
                const prev = best.get(id);
                const hasFounder = founders[i] >= 0;
                const prevHasFounder = prev !== undefined && founders[prev] >= 0;
                if (prev === undefined || (hasFounder && !prevHasFounder) || (hasFounder === prevHasFounder && civScore[i] > civScore[prev]))
                    best.set(id, i);
            }
            if (options.languageScope) {
                // Multiple authored civilizations can occupy distinct fine pixels of one
                // simulation cell. They each retain an origin even without a coarse majority.
                for (let f = 0; f < options.fineCultures.length; f++) {
                    const id = options.fineCultures[f];
                    if (!best.has(id) && rows.has(id) && PSoc.elev[f] > 0 && !Hy.lake[f])
                        best.set(id, (Math.floor(f / FW) >> 1) * WSoc + ((f % FW) >> 1));
                }
            }
            if (!best.size)
                return null;
            const civSeeds = [], ids = new Map();
            for (const row of rows.values()) {
                if (!best.has(row.id))
                    continue;
                let cell = best.get(row.id);
                if (row.origin) {
                    const oy = Math.max(0, Math.min(HSoc - 1, Math.floor(row.origin[1])));
                    const ox = ((Math.floor(row.origin[0]) % WSoc) + WSoc) % WSoc;
                    const at = oy * WSoc + ox;
                    if (domain[at] && draft.layer[at] === row.id && (founders[at] >= 0 || founders[cell] < 0))
                        cell = at;
                }
                civSeeds.push({ cell, primary: true, strength: Number.isFinite(civScore[cell]) ? 0.88 + 0.2 * civScore[cell] : 1, row });
                ids.set(row.id, civSeeds.length);
            }
            const owner = Int32Array.from(draft.layer, (id: number) => ids.get(id) || 0);
            const CV = territory(civSeeds.map((s: { cell: number; primary: boolean; strength: number; row?: unknown }, k: number) => ({ ...s, domain: k + 1 })), { valid: domain, friction: civFriction, trans: phys, owner });
            for (let i = 0; i < N; i++)
                if (owner[i] && (domain[i] || options.languageScope?.has(draft.layer[i])))
                    CV.labels[i] = owner[i];
            return { civSeeds, CV };
        }
        const { civSeeds, CV } = (options.draftCultures && readCultureOrigins(options.draftCultures)) || generateCultureOrigins();
        // 远离大陆的岛屿：经海路由最近的有人陆地传播（沿岸与跨海航行），使群岛也有文化、语言与宗教归属。
        // 跨海代价 1.6 倍于陆路，最远约 1500 km；更远的孤岛仍保持无人。
        function fillIslands(T: any) {
            const lab = T.labels, cost = T.cost, dist = new Float32Array(N).fill(Infinity), carry = new Int32Array(N), cc = new Float64Array(N), hp = new (Heap as any)(N), maxD = 1500 / cellKm;
            for (let i = 0; i < N; i++)
                if (lab[i] > 0) {
                    dist[i] = 0;
                    carry[i] = lab[i];
                    cc[i] = isFinite(cost[i]) ? cost[i] : 0;
                    hp.push(i, 0);
                }
            while (hp.n) {
                const i = hp.pop(), d = dist[i];
                for (let k = 0; k < 8; k++) {
                    const j = NB[i * 8 + k];
                    if (j < 0 || ice[j] || lab[j] > 0)
                        continue;
                    const step = DL[k] * (land[j] ? 1 : 1.6), nd = d + step;
                    if (nd > maxD || nd >= dist[j])
                        continue;
                    dist[j] = nd;
                    carry[j] = carry[i];
                    cc[j] = cc[i] + step * 2.2;
                    hp.push(j, nd);
                }
            }
            let n = 0;
            for (let i = 0; i < N; i++)
                if (domain[i] && !lab[i] && carry[i] > 0) {
                    lab[i] = carry[i];
                    cost[i] = cc[i];
                    n++;
                }
            return n;
        }
        fillIslands(CV);
        const civ = CV.labels; // 1..nCiv
        const nCiv = civSeeds.length;
        const influence = new Uint8Array(N);
        {
            const byCiv: any = Array.from({ length: nCiv + 1 }, () => []);
            for (let i = 0; i < N; i++)
                if (civ[i] && Number.isFinite(CV.cost[i]))
                    byCiv[civ[i]].push(CV.cost[i]);
            const qs = byCiv.map((a: any) => { a.sort((x: any, y: any) => x - y); return [a[Math.floor(a.length * 0.34)] || 0, a[Math.floor(a.length * 0.72)] || 0]; });
            for (let i = 0; i < N; i++)
                if (civ[i])
                    influence[i] = CV.cost[i] <= qs[civ[i]][0] ? 3 : CV.cost[i] <= qs[civ[i]][1] ? 2 : 1;
        }
        // 起源生计与文化库统一由发源地及其核心邻域的地理基座画像决定，不再被扩张后的疆域均值反判。
        const fallbackSpeciesAt = (cell: number): number => {
            if (founders[cell] >= 0 && founders[cell] < speciesLibraries.length) return founders[cell];
            let bestIdx = 0, bestFit = -1;
            const tCell = Cl.temp[cell];
            for (let si = 0; si < speciesLibraries.length; si++) {
                const sp = speciesLibraries[si];
                if (!sp?.intelligent) continue;
                const fit = G.HumanRules.temperatureFit ? G.HumanRules.temperatureFit(sp, tCell) : 0;
                if (fit > bestFit) { bestFit = fit; bestIdx = si; }
            }
            return bestIdx;
        };
        const originProfiles = civSeeds.map((s: { cell: number; steppe?: boolean }) => originProfileAt(s.cell, Boolean(s.steppe)));
        const originSpecies = civSeeds.map((s: { cell: number; row?: { species?: string } }) => {
            const idx = s.row?.species ? G.HumanRules.cultureSpecies(speciesLibraries, s.row) : founders[s.cell];
            return idx >= 0 && idx < speciesLibraries.length ? idx : fallbackSpeciesAt(s.cell);
        });
        const originRules = civSeeds.map((s: { cell: number; row?: { libraryId?: string; src?: string } }, k: number) => {
            // 地理选出的地名库仍由下方 draftLibrary 在许可库内解析。社会倾向按发源地单独抽取。
            const geographic = s.row && G.HumanRules.geographicCultureLibrary(speciesLibraries[originSpecies[k]], s.row);
            return socialOrigins.sample(originSpecies[k], s.cell, geographic ? undefined : s.row?.libraryId, originProfiles[k]);
        });
        const originAvailable = civSeeds.map((s: { cell: number; row?: { libraryId?: string } }, k: number) =>
            socialOrigins.available(originSpecies[k], s.row?.libraryId ? undefined : s.cell, s.row?.libraryId ? undefined : originProfiles[k]));
        const pickCategoryFromPool = (pool: CultureLibraryInput[], profile: OriginGeoContext): OriginCategory => {
            if (profile.newWorld) return 'new-world';
            const cats = new Set<OriginCategory>();
            for (const l of pool) cats.add(isOriginCatSoc(l.cat) ? l.cat : 'agrarian');
            if (cats.has(profile.natural) && profile.fit[profile.natural] > 0) return profile.natural;
            let bestCat: OriginCategory = profile.natural, bestScore = -1;
            for (const cat of cats) {
                if (cat === 'new-world') continue;
                const sc = profile.fit[cat];
                if (sc > bestScore) {
                    bestScore = sc;
                    bestCat = cat;
                }
            }
            if (bestScore > 0) return bestCat;
            bestScore = -1;
            for (const cat of cats) {
                if (cat === 'new-world') continue;
                const sc = profile.softFit[cat];
                if (sc > bestScore) {
                    bestScore = sc;
                    bestCat = cat;
                }
            }
            return bestCat;
        };
        const subsistence = civSeeds.map((s: { cell: number; row?: { subsistence?: string } }, k: number) => {
            const mode = originRules[k]?.mode;
            const profile = originProfiles[k];
            if (s.row?.subsistence) {
                if (mode === 'nomad') return 'pastoral';
                if (mode === 'settled' && s.row.subsistence === 'pastoral') return 'agrarian';
                return s.row.subsistence;
            }
            if (newW[s.cell])
                return 'new-world';
            const rule = originRules[k];
            if (rule && rule.id !== '*') {
                if (rule.mode === 'nomad') return profile.fit.pastoral > 0 ? 'pastoral' : profile.natural;
                const picked = originAvailable[k].find((l: CultureLibraryInput) => l.id === rule.id) || LIBS.find((l: CultureLibraryInput) => l.id === rule.id);
                if (rule.mode === 'settled' && picked?.cat === 'pastoral')
                    return profile.fit.agrarian > 0 ? 'agrarian' : profile.natural;
                return isOriginCatSoc(picked?.cat) ? picked.cat : profile.natural;
            }
            return pickCategoryFromPool(originAvailable[k], profile);
        });
        const libFor = (() => {
            const usedLib = new Set<string>();
            const famCount = new Map<string, number>();
            const famKey = (l: CultureLibraryInput) => (G.CultureExt?.famOfLib ? G.CultureExt.famOfLib(l) : (l.id || 'other'));
            const balanceByFamily = (items: CultureLibraryInput[]) => {
                if (items.length <= 1) return items;
                let minUse = Infinity;
                for (const l of items) {
                    const c = famCount.get(famKey(l)) || 0;
                    if (c < minUse) minUse = c;
                }
                const balanced = items.filter((l) => (famCount.get(famKey(l)) || 0) <= minUse);
                return balanced.length ? balanced : items;
            };
            return (cat: string, libraries: CultureLibraryInput[], preferred: string | undefined, profile: OriginGeoContext) => {
                let pool = preferred && preferred !== '*' ? libraries.filter(l => l.id === preferred) : [];
                const explicitPreferred = pool.length > 0;
                if (!pool.length)
                    pool = libraries.filter(l => l.cat === cat && !usedLib.has(l.id));
                if (!pool.length)
                    pool = libraries.filter(l => l.cat === cat);
                if (!pool.length) {
                    const rankPool = (items: CultureLibraryInput[], field: 'fit' | 'softFit') => {
                        const candidates = items.filter(l => profile.newWorld || l.cat !== 'new-world');
                        const list = candidates.length ? candidates : items;
                        const scoreOf = (l: CultureLibraryInput) => profile[field][isOriginCatSoc(l.cat) ? l.cat : 'agrarian'];
                        let maxScore = -1;
                        for (const l of list) {
                            const sc = scoreOf(l);
                            if (sc > maxScore) maxScore = sc;
                        }
                        if (field === 'fit' && maxScore <= 0) return [];
                        return list.filter(l => scoreOf(l) >= maxScore * 0.9);
                    };
                    const unused = libraries.filter(l => !usedLib.has(l.id));
                    pool = rankPool(unused, 'fit');
                    if (!pool.length) pool = rankPool(libraries, 'fit');
                    if (!pool.length) pool = rankPool(unused, 'softFit');
                    if (!pool.length) pool = rankPool(libraries, 'softFit');
                    if (!pool.length) pool = libraries;
                }
                if (!explicitPreferred)
                    pool = balanceByFamily(pool);
                const l = pool[Math.floor(nr() * pool.length)];
                usedLib.add(l.id);
                const fk = famKey(l);
                famCount.set(fk, (famCount.get(fk) || 0) + 1);
                return l;
            };
        })();
        const civLib = civSeeds.map((s: { cell: number; row?: { libraryId?: string; subsistence?: string; id?: number; name?: string } }, k: number) => {
            const social = originRules[k], available = originAvailable[k];
            const lib = s.row && (s.row.libraryId || !social || social.id === '*')
                ? G.NameGen.draftLibrary({ ...(s.row as NameCulture), subsistence: subsistence[k] }, available, cfg.seed)
                : libFor(subsistence[k], available, social?.id, originProfiles[k]);
            if (!s.row?.subsistence && !newW[s.cell]) {
                const effCat = social?.mode === 'nomad' && originProfiles[k].fit.pastoral > 0
                    ? 'pastoral'
                    : social?.mode === 'settled' && lib.cat === 'pastoral'
                      ? (originProfiles[k].fit.agrarian > 0 ? 'agrarian' : originProfiles[k].natural)
                      : isOriginCatSoc(lib.cat)
                        ? lib.cat
                        : originProfiles[k].natural;
                subsistence[k] = effCat;
            }
            return social ? { ...lib, social } : lib;
        });
        const canSettleAt = (cell: number) => civLib[civ[cell] - 1]?.social?.settles !== false;
        const libAt = (cell: any) => (siteLanguage && langLib[language[cell] - 1]) || civLib[civ[cell] - 1] || langLib[language?.[cell] - 1] || LIBS[0];
        const shortDraw = (lib: NameLib, key: string, max: number) => G.NameGen.shortDraw(drawSoc, lib, key, max);
        function cultureRows() {
            return civSeeds.map((s: { cell: number; primary: boolean; row?: NameCulture }, k: number) => {
                const lib = civLib[k];
                const row = s.row ? { ...s.row, creation: s.row.id } : {
                    name: shortDraw(lib, 'states', 4) + '文明', style: lib.social?.label || lib.label,
                    subsistence: subsistence[k], primary: s.primary,
                    species: speciesLibraries[originSpecies[k]].id
                };
                G.HumanRules.cultureSpecies(speciesLibraries, row);
                return { ...row, ...(lib.social && {social: lib.social}), library: lib.label, libraryId: lib.id };
            });
        }
        function languageRows() {
            const used = new Set(options.languageUsedNames), pools = new Map();
            return langSeeds.map((s: any, k: any) => {
                let name = s.row?.name;
                if (!name && options.languageScope) {
                    const id = civSeeds[langFamily[k] - 1].row.id;
                    if (!pools.has(id)) {
                        const rnd = mulberry32(cfg.seed ^ Math.imul(id, 7919));
                        pools.set(id, { rnd, draw: G.NameGen.drawer(used, rnd) });
                    }
                    const pool = pools.get(id);
                    name = G.NameGen.languageName(langLib[k], pool.draw, used, pool.rnd);
                }
                name ||= shortDraw(langLib[k], 'regions', 4) + '语';
                return { ...(s.row && { creation: s.row.id }), name, family: langFamily[k] - 1, culture: langFamily[k] - 1 };
            });
        }
        function religionRows() {
            // 宗教：从所选宗教库生成；按发源地文明的生计大类与写实 / 架空风格匹配库，尽量不重复
            const RLIBS = G.ReligionLibrary.selected(cfg), usedR = new Map();
            return relSeeds.map((s: any, k: any) => {
                const lib = libAt(s.cell), cat = civ[s.cell] > 0 ? subsistence[civ[s.cell] - 1] : lib.cat, fantasy = lib.mode === 'fantasy';
                const score = (rl: any) => (rl.cats && rl.cats.includes(cat) ? 2 : 0) + ((rl.mode === 'fantasy') === fantasy ? 1.5 : 0) - 2.5 * (usedR.get(rl.id) || 0) + nr() * 0.8;
                let rl = null, bs = -1e9;
                for (const x of RLIBS) {
                    if (s.faith && x.id !== s.faith) continue;
                    const v = score(x);
                    if (v > bs) {
                        bs = v;
                        rl = x;
                    }
                }
                if (!rl)
                    return { name: shortDraw(lib, 'regions', 3) + '教', type: 'polytheist', spread: 'missionary' };
                const nUsed = usedR.get(rl.id) || 0;
                usedR.set(rl.id, nUsed + 1);
                const name = G.ReligionLibrary.nameFor(rl, usedNames, nUsed, () => shortDraw(lib, 'regions', 3), nr);
                usedNames.add(name);
                const col = rl.color ? rl.color.map((v: any, i: any) => Math.max(0, Math.min(255, Math.round(v + (nUsed ? (i === nUsed % 3 ? 38 : -14) * Math.min(2, nUsed) : 0))))) : null;
                return { name, ...G.ReligionLibrary.attributes(rl, rl.type, nUsed + k), color: col };
            });
        }
        const theme = options.theme;
        const asLayer = (field: ArrayLike<number>) => Int16Array.from(field, (v, i) => domain[i] ? v - 1 : -1);
        if (theme === 'culture')
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { W: WSoc, H: HSoc, land, culture: asLayer(civ), cultures: cultureRows() };
