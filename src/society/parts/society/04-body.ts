        // ================= 0. 自然场 =================
        progressSoc('人文 · 自然地理', 0.865);
        const land = new Uint8Array(N), sea = new Uint8Array(N), lake = new Uint8Array(N), ice = new Uint8Array(N);
        const e = new Float32Array(N), eN = new Float32Array(N), T = new Float32Array(N), Pr = new Float32Array(N), qSoc = new Float32Array(N);
        const kop = new Uint8Array(N), biome = new Uint8Array(N), seaIce = new Uint8Array(N);
        const dryStress = new Uint8Array(N), wetStress = new Uint8Array(N), thermalStress = new Uint8Array(N), irrigationReliability = new Uint8Array(N), riverCell = new Int32Array(N).fill(-1);
        const PE = PSoc.elev, HQ = Hy.q, HL = Hy.lake, CTa = Cl.Tann, CP = Cl.Pann, CS = Cl.snow;
        const settlementTerrain: { FW: number; H: number; fineSnow: ArrayLike<number>; fineElevation: ArrayLike<number>; snowLine: ArrayLike<number>; treePixel?: number; refugeCell?: number } = { FW, H: HSoc, fineSnow: CS, fineElevation: PE, snowLine: Cl.snowLine };
        for (let y = 0; y < HSoc; y++)
            for (let x = 0; x < WSoc; x++) {
                const i = y * WSoc + x, f = (2 * y) * FW + 2 * x;
                let lc = 0, es = 0, ts = 0, ps = 0, qm = 0, lk = 0, ic = 0;
                let dryLand = 0, landTemp = 0, landRain = 0, deficit = 0, excess = 0, thermal = 0, landSample = -1;
                for (let k = 0; k < 4; k++) {
                    const j = f + (k & 1) + (k >> 1) * FW;
                    const h = PE[j];
                    if (h > 0) {
                        lc++;
                        es += h;
                        const qq = HQ[j];
                        if (qq > qm && !HL[j]) {
                            qm = qq;
                            riverCell[i] = j;
                            irrigationReliability[i] = Hy.irrigationReliability[j];
                        }
                    }
                    ts += CTa[j];
                    ps += CP[j];
                    if (h > 0 && !HL[j]) {
                      if (landSample < 0) landSample = j;
                      dryLand++;
                      landTemp += CTa[j];
                      landRain += CP[j];
                      deficit += Cl.dryStress[j];
                      excess += Cl.wetStress[j];
                      thermal += Cl.thermalStress[j];
                    }
                    lk += HL[j];
                    const sn = CS[j];
                    if (sn === 2)
                        ic++;
                    else if (sn === 4)
                        seaIce[i] = 1;
                }
                lake[i] = lk >= 2 ? 1 : 0;
                land[i] = lc >= 2 && !lake[i] ? 1 : 0;
                sea[i] = !land[i] && !lake[i] ? 1 : 0;
                ice[i] = land[i] && ic >= 2 ? 1 : 0;
                e[i] = lc ? es / lc : 0;
                eN[i] = land[i] ? clampSoc(e[i] / 6500, 0, 1) : 0;
                T[i] = dryLand && land[i] ? landTemp / dryLand : ts / 4;
                Pr[i] = dryLand && land[i] ? landRain / dryLand : ps / 4;
                if (dryLand) {
                  dryStress[i] = Math.round(deficit / dryLand);
                  wetStress[i] = Math.round(excess / dryLand);
                  thermalStress[i] = Math.round(thermal / dryLand);
                }
                qSoc[i] = qm;
                kop[i] = land[i] && landSample >= 0 ? Cl.koppen[landSample] : 255;
                biome[i] = land[i] && landSample >= 0 ? Cl.biome[landSample] : 255;
            }
        // A narrow island or an ice-free valley can be smaller than the coarse
        // water/ice majority. Represent each disconnected area at its land anchor.
        const unresolved = new Uint8Array(FW * PSoc.H);
        const coarse = (f: number) => (Math.floor(f / FW) >> 1) * WSoc + ((f % FW) >> 1);
        const worldTree = PSoc.ancient?.tree, ringSea = PSoc.ancient?.ring;
        const treePixel = worldTree ? worldTree.y * FW + worldTree.x : -1;
        const treeCell = worldTree ? coarse(treePixel) : -1;
        // 巨树干心是隆起的陆地。海岸或积雪占粗格多数时，保留板根遮护的这一个细格。
        if (worldTree && PE[treePixel] > 0 && !HL[treePixel]) {
            settlementTerrain.treePixel = treePixel;
            land[treeCell] = 1;
            sea[treeCell] = lake[treeCell] = ice[treeCell] = 0;
        }
        for (let f=0; f<unresolved.length; f++) {
            const cell = coarse(f);
            if (PE[f]>0 && !HL[f] && CS[f]!==2 && (!land[cell] || ice[cell])) unresolved[f]=1;
        }
        for (let f=0; f<unresolved.length; f++) {
            if (!unresolved[f]) continue;
            const group: number[]=[f]; unresolved[f]=0;
            let linked=false, best=f;
            for(let k=0;k<group.length;k++) {
                const a=group[k], x=a%FW, y=Math.floor(a/FW);
                if (PE[a]>PE[best]) best=a;
                for(const b of [y? a-FW:-1, y+1<PSoc.H?a+FW:-1, y*FW+(x+FW-1)%FW,y*FW+(x+1)%FW]) {
                    if(b<0 || PE[b]<=0 || HL[b] || CS[b]===2) continue;
                    const cell = coarse(b);
                    if(land[cell] && !ice[cell]) linked=true;
                    if(unresolved[b]) {unresolved[b]=0;group.push(b);}
                }
            }
            if(linked) continue;
            const i=coarse(best);
            land[i]=1; lake[i]=0; sea[i]=0; ice[i]=0;
            T[i]=CTa[best]; Pr[i]=CP[best]; eN[i]=clampSoc(e[i]/6500,0,1);
            kop[i]=Cl.koppen[best]; biome[i]=Cl.biome[best];
        }
        // 1.6.5 流域：每个河流格顺流而下到入海口（或内流湖），以出口格编号作流域号；同一条大河的上下游同属一个流域
        function riverBasins() {
            const out = new Int32Array(N).fill(-1), memo = new Int32Array(PSoc.W * PSoc.H).fill(-2), path: number[] = [];
            for (let i = 0; i < N; i++) {
                if (!order[i] || riverCell[i] < 0)
                    continue;
                let j = riverCell[i], steps = 0;
                path.length = 0;
                while (memo[j] === -2 && steps++ < 20000) {
                    path.push(j);
                    const d = Hy.down[j];
                    if (d < 0 || (PSoc.elev[d] <= 0 && !HL[d])) { // 外流湖照常穿过，流到海或内流终点为止
                        memo[j] = d >= 0 ? d : j;
                        break;
                    }
                    j = d;
                }
                const b = memo[j] >= 0 ? memo[j] : j;
                for (const k of path)
                    memo[k] = b;
                out[i] = b;
            }
            return out;
        }
        const qth = Hy.qth;
        const order = new Uint8Array(N); // 河流等级（地图尺度）
        for (let i = 0; i < N; i++)
            if (land[i] && qSoc[i] >= qth)
                order[i] = qSoc[i] >= qth * 120 ? 4 : qSoc[i] >= qth * 25 ? 3 : qSoc[i] >= qth * 5 ? 2 : 1;
        // 汇流口：上游有两个以上不同河流格汇入
        const incoming = new Uint8Array(N);
        {
            const fw = FW, seen = new Set<number>();
            for (let j = 0; j < PSoc.W * PSoc.H; j++) {
                if (Hy.q[j] < qth || PSoc.elev[j] <= 0)
                    continue;
                const d = Hy.down[j];
                if (d < 0)
                    continue;
                const a = ((((j / fw) | 0) >> 1) * WSoc) + ((j % fw) >> 1), b = ((((d / fw) | 0) >> 1) * WSoc) + ((d % fw) >> 1);
                if (a === b)
                    continue;
                const key = b * 8 + (a % 8);
                if (seen.has(key))
                    continue;
                seen.add(key);
                if (incoming[b] < 255)
                    incoming[b]++;
            }
        }
        const annualN = new Float32Array(N);
        for (let i = 0; i < N; i++)
            annualN[i] = Pr[i] / 2500;
        // 坡度（相对，原版量纲：归一化高程/格）
        const slopeN = new Float32Array(N);
        for (let y = 1; y < HSoc - 1; y++)
            for (let x = 0; x < WSoc; x++) {
                const i = y * WSoc + x;
                if (!land[i])
                    continue;
                const gx = (eN[NB[i * 8 + 4]] - eN[NB[i * 8 + 3]]) / 2, gy = (eN[NB[i * 8 + 6]] - eN[NB[i * 8 + 1]]) / 2;
                slopeN[i] = Math.hypot(gx / Math.max(0.2, cosL[y]), gy) * (KM_REF / cellKm) * 3.5;
            }
        // 海岸 / 湖岸
        const oceanCoast = new Uint8Array(N), lakeCoast = new Uint8Array(N);
        const geoSoc: GeoWorldData | undefined = cfg.geoV >= 2 && options.Geo?.geoV >= 2 ? options.Geo : undefined;
        const waterSoc: GeoWaterAccess | undefined = geoSoc && G.HydroRegime.waterAccess(geoSoc, Hy, options.K);
        const freshShore = waterSoc ? new Uint8Array(N) : lakeCoast;
        if (waterSoc) {
            // 只登记真实陆格与水面的共边。狭长内海和一格宽的湖湾可能在 2×2 表决中消失。
            for (let j = 0; j < PE.length; j++) {
                if (PE[j] <= 0 || HL[j] || CS[j] === 2) continue;
                const shore = waterSoc.shore(j);
                if (!shore) continue;
                const i = coarse(j);
                if (!land[i] || ice[i]) continue;
                if (shore & 1) oceanCoast[i] = 1;
                if (shore & 6) lakeCoast[i] = 1;
                if (shore & 4) freshShore[i] = 1;
            }
        } else for (let i = 0; i < N; i++)
            if (land[i])
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j < 0)
                        continue;
                    if (sea[j])
                        oceanCoast[i] = 1;
                    if (lake[j])
                        lakeCoast[i] = 1;
                }
        // 距海（格）
        const coastSea = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (sea[i])
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && land[j]) {
                        coastSea[i] = 1;
                        break;
                    }
                }
        const dCoast = bfsDist((i: number) => coastSea[i], () => true);
        function bfsDist(isSrc: (i: number) => number | boolean, pass: (i: number) => boolean, limit = 1e9) {
            const dist = new Float32Array(N).fill(1e9), qq = new Int32Array(N);
            let h = 0, t = 0;
            for (let i = 0; i < N; i++)
                if (isSrc(i)) {
                    dist[i] = 0;
                    qq[t++] = i;
                }
            while (h < t) {
                const i = qq[h++];
                if (dist[i] >= limit)
                    continue;
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && dist[j] > dist[i] + 1 && pass(j)) {
                        dist[j] = dist[i] + 1;
                        qq[t++] = j;
                    }
                }
            }
            return dist;
        }
        function proximity(mask: ArrayLike<number>, r: number) {
            const d = bfsDist((i) => mask[i], () => true, r + 1), out = new Float32Array(N);
            for (let i = 0; i < N; i++)
                out[i] = d[i] <= r ? 1 - d[i] / (r + 1) : 0;
            return out;
        }
        // 宜居度 / 土地潜力
        // 1.6.3 土壤：新世界（sv ≥ 1）按土类肥力计入农业潜力——冲积土、黑土、火山灰土最肥，盐碱、冻土、泥炭与石质薄土最瘦；
        // 旧世界仍按柯本带粗估，原样重放
        const domain = Uint8Array.from(land, (v, i) => v && !ice[i] ? 1 : 0);
        const geoSitesSoc: GeoSettlementSites | undefined = geoSoc && waterSoc && G.CitySite.geographicSites(geoSoc, coarse, domain, NB, Geology.maxStage(geoSoc.identity.endYear), waterSoc, cfg.resourceLibraries);
        const groundwater = new Float32Array(N);
        const portScores = geoSitesSoc?.portScores;
        const soilF = cfg.soilV >= 1 && G.Soil ? G.Soil.coarseFertility({ P: PSoc, Cl, Hy, cfg, Geo: geoSoc }, WSoc, HSoc) : null;
        const pot = new Float32Array(N), hab = new Float32Array(N);
        const waterSupplyField = new Float32Array(N), rainfedField = new Float32Array(N), soilQualityField = new Float32Array(N);
        const magicLand = magicLandUse(options.M, { W: WSoc, H: HSoc, cellKm, cosL });
        const canopyCover: Uint8Array | null = worldTree ? new Uint8Array(N) : null;
        for (let i = 0; i < N; i++) {
            if (!land[i] || ice[i])
                continue;
            const riv = order[i] ? Math.min(1, 0.45 + 0.15 * order[i]) : 0;
            // 农业需水已由暖季流量加权，手绘断流与冻结再约束可取水的月份。
            if (waterSoc && riverCell[i] >= 0)
                irrigationReliability[i] = Math.min(irrigationReliability[i], Math.round(255 * waterSoc.riverReliability(riverCell[i])));
            const riverSupply = riv * irrigationReliability[i] / 255;
            const fy = (i / WSoc) | 0, fi = 2 * fy * FW + 2 * (i % WSoc);
            let fitRain = 0, fitHeat = 0, dryCells = 0;
            for (let k = 0; k < 4; k++) {
                const j = fi + (k & 1) + (k >> 1) * FW;
                if (PE[j] <= 0 || HL[j]) continue;
                fitRain += Cl.cropRain[j]; fitHeat += Cl.cropHeat[j]; dryCells++;
                if (waterSoc && CS[j] !== 2) groundwater[i] = Math.max(groundwater[i], waterSoc.well(j));
            }
            // 井灌受提水能力所限。河、泉与同源浅井只取最有利者，不重复计算同一份补给。
            const waterSupply = geoSitesSoc ? Math.max(riverSupply, 0.55 * groundwater[i], 0.6 * freshShore[i],
                0.9 * Math.sqrt(geoSitesSoc.springSupply.get(i) || 0)) : riverSupply;
            const cells = 255 * Math.max(1, dryCells);
            const rainfed = fitRain / cells;
            const irrigated = fitHeat / cells * (0.4 + 0.54 * waterSupply) * waterSupply;
            const productiveWindow = Math.max(rainfed, irrigated);
            const fs = 1 - smoothstep(0.03, 0.14, slopeN[i]), fe = 1 - smoothstep(0.42, 0.72, eN[i]);
            const k = kop[i];
            const dry = dryStress[i] / 255, excess = wetStress[i] / 255, thermal = thermalStress[i] / 255;
            // 农田只计当季雨涝，长期河洪风险用于城址，编年灾损在事件发生时结算。
            const drought = dry * (1 - 0.65 * waterSupply), flooding = excess * fs * (0.6 + 0.4 * riv);
            const harvest = (1 - 0.30 * drought) * (1 - 0.20 * flooding) * (1 - 0.12 * thermal);
            const soilResponse = soilF ? G.Soil.cropResponse(soilF[i]) : Math.pow(k === 0 ? 0.6 : G.Climate.isPolar(k) ? 0.2 : 1, 0.78);
            waterSupplyField[i] = waterSupply;
            rainfedField[i] = rainfed;
            soilQualityField[i] = soilResponse;
            pot[i] = productiveWindow * fs * fe * soilResponse * harvest;
            if (histV >= 2) {
                // 1.6.5 农业潜力（只看气候、河流与地势，不看位置；以地球前工业时代的人口分布为参照校准系数）：
                // 干旱区的大河冲积平原靠漫灌与淤泥成为最早的粮仓；湿热雨林土壤淋溶、疫病多，前工业时代人口稀疏；
                // 夏雨温暖的冲积低地可种水稻，养活最密的人口。
                const rivSize = order[i] >= 4 ? 1 : order[i] === 3 ? 0.85 : order[i] === 2 ? 0.55 : order[i] === 1 ? 0.25 : 0;
                const lowland = fs * (1 - smoothstep(0.08, 0.3, eN[i]));
                const floodplain = rivSize * lowland;
                const flood = fitHeat / cells * (0.55 + 0.45 * irrigationReliability[i] / 255) * floodplain * (1 - 0.25 * thermal);
                const alluvial = Math.max(soilResponse, 0.9 * floodplain);
                pot[i] = Math.max(pot[i], flood * alluvial * fe);
                const tropic = k === 0 ? 0.4 : k === 1 ? 0.6 : k === 2 ? 0.76 : 1;
                if (tropic < 1) // 季风与稀树草原的河谷可以种稻、放牧；雨林里的河岸仍然湿热多病
                    pot[i] *= 1 - (1 - tropic) * (1 - (k === 0 ? 0.25 : 0.65) * floodplain);
                const paddy = smoothstep(12, 18, T[i]) * smoothstep(700, 1300, Pr[i]) * lowland * (0.45 + 0.55 * Math.max(floodplain, oceanCoast[i] ? 0.6 : 0));
                if (k >= 7) // 水稻精耕：亚热带、暖温带的夏雨低地（热带的高温多病另计在上面）
                    pot[i] = Math.min(1, pot[i] * (1 + 0.45 * paddy));
            }
            if (magicLand) {
                // 蓄水能改善旱地，仍受热量、坡度和土壤限制。宜居度只经下方食物供给项计入一次。
                const gain = magicLand(i, fy);
                const base = gain > 0 ? Math.max(pot[i], .28 * fs * fe * soilResponse * fitHeat/cells) : pot[i];
                pot[i] = clampSoc(pot[i] + gain * base, 0, 1);
            }
            if (worldTree) {
                const forest = G.WorldTree.sample(worldTree, 2*(i%WSoc)+.5,2*fy+.5);
                if (forest) {
                    // 林缘保水，浓荫与木质板根挤占耕地。可采食的林下物产仍受气候限制。
                    const {root,crown,shade}=forest;
                    if (canopyCover) canopyCover[i]=Math.round(255*crown);
                    const shelter=clampSoc(.18*crown+.12*shade,0,.28)*drought;
                    const crops=pot[i]*(1+shelter)*(1-.42*root)*(1-.29*shade);
                    const understory=crown*(1-.52*root)*fs*fe*soilResponse*(fitHeat/cells)*.34;
                    pot[i]=clampSoc(Math.max(crops,understory),0,1);
                }
            }
            const comfort = smoothstep(-6, 8, T[i]) * (1 - smoothstep(27, 33, T[i])) * (1 - 0.65 * thermal) * (histV >= 2 && k <= 1 ? 0.7 : 1);
            const freshwater = smoothstep(60, 300, Pr[i] + 400 * waterSupply) * (1 - 0.35 * drought);
            // 井泉能供饮水和抗旱，却没有河道的通行便利。咸水岸线也不能反向增加饮水。
            const access = Math.max(riverSupply, freshShore[i] ? 0.74 : 0, oceanCoast[i] || lakeCoast[i] ? 0.38 : 0);
            const safeWater = Math.max(freshwater, waterSupply, freshShore[i] ? 0.72 : 0);
            const settlement = 0.58 * pot[i] + 0.27 * comfort * (0.4 + 0.6 * fs) * safeWater +
                0.15 * access * safeWater * (0.30 + 0.70 * fitHeat / cells);
            hab[i] = clampSoc(settlement * (1 - 0.12 * flooding), 0, 1);
        }
        // 新大陆
        const newW = new Uint8Array(N);
        if (PSoc.newWorld) {
            const cf = PSoc.cW / WSoc;
            for (let y = 0; y < HSoc; y++)
                for (let x = 0; x < WSoc; x++) {
                    const c = PSoc.cores[PSoc.coreOf[Math.min(PSoc.cH - 1, (y * cf) | 0) * PSoc.cW + Math.min(PSoc.cW - 1, (x * cf) | 0)]];
                    if (c && c.isNew)
                        newW[y * WSoc + x] = 1;
                }
        }
        // 陆块
        const landComp = components(domain);
        function components(mask: ArrayLike<number>, four = false) {
            const lab = new Int32Array(N);
            let id = 0;
            const st = new Int32Array(N);
            for (let s = 0; s < N; s++) {
                if (!mask[s] || lab[s])
                    continue;
                id++;
                let t = 0;
                st[t++] = s;
                lab[s] = id;
                while (t) {
                    const i = st[--t];
                    for (let d = 0; d < 8; d++) {
                        if (four && (d === 0 || d === 2 || d === 5 || d === 7))
                            continue;
                        const j = NB[i * 8 + d];
                        if (j >= 0 && mask[j] && !lab[j]) {
                            lab[j] = id;
                            st[t++] = j;
                        }
                    }
                }
            }
            return Object.assign(lab, { count: id });
        }
        const terrainPeaks = representativePeaks(PSoc, Hy, R);
        const terrainSites = G.NaturalWonders.survey(PSoc, Cl, Hy, cfg,
            terrainPeaks.map(([h, x, y]: number[]) => ({ type: 'peak', x: x + .5, y: y + .5, h: Math.round(h) })), geoSoc, options.M);
        const siting = G.NaturalWonders.siting(terrainSites,
            { W: WSoc, H: HSoc, cellKm, cosL, land, oceanCoast, lakeCoast, slopeN, e, order, wetStress, pot });
