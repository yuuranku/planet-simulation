        // ================= 1. 自然承载人口（粮食当量模型） =================
        progressSoc('人文 · 承载人口', 0.87);
        const yearEarthDays = cfg.yearDays * cfg.day / 24;
        const idealDensity = (cfg.foodMultiplier ?? 1) * YIELD[era] * 100 * 1000 * 3340 * 0.25 * 0.5 / ((cfg.foodDaily ?? 2100) * yearEarthDays); // 人/km²·单位潜力面积
        // 先按生境形成相连的原始聚居区。此时尚未选定任何文明、语言或宗教。
        const founders = new Int16Array(N).fill(-1);
        const habitats = speciesLibraries.map((_: unknown, k: number) => simplex2((cfg.seed | 0) + 12719 + k * 1879));
        const support = new Float64Array(N);
        let total = 0;
        for (let i = 0; i < N; i++) {
            if (!domain[i] || hab[i] <= 0)
                continue;
            const y = (i / WSoc) | 0, a = areaSoc[y], res = Math.pow(hab[i], cfg.habitatExponent ?? 1.1);
            let s = Math.pow(pot[i], 1.55) * res * a;
            // 非农生计：采集、游牧、海岸（取最大值，不叠加）
            const b = biome[i];
            const forag = (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13 || b === 1) ? 0.6 + 0.4 * smoothstep(300, 1500, Pr[i]) : 0.3;
            // 游牧承载：半干旱草原（BS）与温带草原最宜放牧；湿润的稀树草原多为农牧兼营；真正的荒漠（BW）只能稀疏放牧
            const kk = kop[i], past = (kk === 5 || kk === 6) ? 1 : (b === 3 || b === 14) ? 0.85 : b === 6 ? 0.5 : kk === 2 ? 0.45 : kk === 4 ? 0.22 : kk === 3 ? 0.12 : 0.1;
            const coastal = oceanCoast[i] ? (seaIce[i] ? 0.4 : 1) : 0;
            for (const [o, dens] of [[forag, 0.06], [past, 0.22], [coastal, 0.18]])
                s = Math.max(s, o * dens / idealDensity * res * a);
            if (worldTree || ringSea && !ringSea.basin) {
                // 板根林果、潮间带贝场和海峡渔场也是食物来源。与农作竞争劳力，仍只取收益最高的一项。
                const x=2*(i%WSoc)+.5, yy=y*2+.5;
                const reach=(cx: any,cy: any,radius: any)=>{
                    const dx=Math.abs(x-cx);
                    return 1-smoothstep(.4,1,Math.hypot(Math.min(dx,FW-dx)*cosL[y],yy-cy)/radius);
                };
                const forest=canopyCover ? canopyCover[i]/255 : 0;
                const estuary=worldTree && coastal ? reach(worldTree.portX,worldTree.portY,Math.max(4,.52*worldTree.radius)) : 0;
                const strait=ringSea && !ringSea.basin && coastal ? reach(ringSea.mouthX,ringSea.mouthY,Math.max(4,.38*ringSea.radius)) : 0;
                const food=Math.max(forest*(.72+.64*forag),coastal*(4.8*estuary+3.6*strait));
                if(food>0) {
                    const warm=smoothstep(-8,12,T[i]);
                    s=Math.max(s,food*(.32+.68*warm)*a*(.38+.62*res)/idealDensity);
                }
            }
            if (newW[i])
                s *= histV >= 2 ? 0.12 + 0.3 * pot[i] * hab[i] : 0.18 + 0.32 * pot[i] * hab[i];
            // Shared land has one food budget: species do not each get a copy.
            // The best feasible physiology sets the initial potential; actual consumption
            // and allocation by population are resolved by HumanEconomy in history.
            let physiology = 0, bestFit = 0;
            for (let k = 0; k < speciesLibraries.length; k++) {
                const fit = G.HumanAnchors.temperatureFit(speciesLibraries[k], T[i]);
                if (fit <= .02) continue;
                const score = fit * (speciesLibraries.length === 1 ? 1 : 1 + .74 * habitats[k]((i % WSoc) * 15 / WSoc, y * 15 / WSoc));
                if (score > bestFit) {
                    bestFit = score;
                    founders[i] = k;
                    physiology = fit;
                }
            }
            if (physiology <= 0.02)
                continue;
            support[i] = s * physiology * (capacityRules.length ? localValue(i,1,capacityRules,4) : 1);
            if(supportProgram) support[i]=clampSoc(supportProgram(support[i],pot[i],T[i],Pr[i],biome[i],a,physiology,coastal),0,Math.max(1,a)*100);
            total += support[i];
        }
        // 树心周围的菌圃、林果和根下蓄水供养一个小镇。只补足本格欠缺的承载量。
        if (worldTree && domain[treeCell]) {
            const extra = Math.max(0, 8000 / idealDensity - support[treeCell]);
            support[treeCell] += extra;
            total += extra;
        }
        function livelihoodFields(density: ArrayLike<number>, meanDensity: number) {
            const grazing = new Uint8Array(N), woodland = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                if (!domain[i]) continue;
                const b = biome[i], k = kop[i];
                const steppe = k === 5 || k === 6;
                const cover = b === 3 ? 1 : b === 9 ? 0.83 : b === 14 ? 0.72 :
                    b === 12 ? 0.55 : steppe ? 0.9 : b === 6 ? 0.44 : b === 1 ? 0.22 :
                    (b === 7 || b === 8) ? 0.17 : 0.05;
                const water = Math.max(smoothstep(50, 300, Pr[i]), 0.65 * irrigationReliability[i] / 255, lakeCoast[i] ? 0.64 : 0);
                const farm = smoothstep(0.29, 0.77, pot[i]);
                const gentle = 1 - 0.73 * smoothstep(0.05, 0.20, slopeN[i]);
                const forage = cover * (0.17 + 0.83 * water) * gentle * (1 - 0.78 * farm);
                grazing[i] = Math.round(255 * forage);
                const canopy = b === 2 ? 1 : b === 13 ? 0.88 : b === 4 || b === 5 || b === 11 ? 0.78 : b === 10 ? 0.59 : b === 14 ? 0.36 : 0;
                const market = density[i] / (density[i] + Math.max(0.01, meanDensity));
                const riverMarket = order[i] >= 3 ? 0.18 : 0;
                woodland[i] = Math.round(255 * canopy * (1 - 0.76 * farm) * (1 - 0.40 * market - riverMarket));
                if (canopyCover?.[i]) woodland[i] = Math.max(woodland[i], canopyCover[i]);
            }
            return { grazing, woodland };
        }
        if (options.geographyOnly) {
            const weight = Float32Array.from(support, value => total > 0 ? value / total : 0);
            void weight;
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { agri: pot, hab, land, ice, oceanCoast, order, weight, domain, area: areaSoc, eN, slopeN,
                ...(options.historyTerrain && { e, T, Pr, kop, biome, dCoast, basin: riverBasins(),
                    ...livelihoodFields(options.historyTerrain.density, options.historyTerrain.meanDensity) }),
                aridity: dryStress, excessWater: wetStress,
                supportRange: [Math.floor(total * idealDensity * .75), Math.ceil(total * idealDensity * 1.25)],
                ...(options.authored && { W: WSoc, H: HSoc, N, R, cellKm, NB, cosL, era, admin: AD }) };
        }
        const ERA_RANGE = [[1e8, 1.6e8], [2.5e8, 4e8], [6.5e8, 9.5e8]][cfg.popIdx !== undefined ? cfg.popIdx : cfg.era]; // 人口规模（与文明时代分开）
        const eraMax = cfg.populationEraCap ?? ERA_RANGE[1];
        const capMin = Math.floor(total * idealDensity * 0.75 * (cfg.capacityBaseline ?? 1));
        const capMax = Math.ceil(total * idealDensity * 1.25 * (cfg.capacityBaseline ?? 1));
        const { popMin, popMax } = G.PopulationCapacity.bounds(total * idealDensity * 0.75, total * idealDensity * 1.25, {
            popMode: cfg.popMode, popRange: cfg.popRange, eraMax, baseline: cfg.capacityBaseline, absoluteMax: cfg.populationCapMax,
        });
        const popTotal = (popMin + popMax) / 2;
        if (!(popTotal > 0))
            throw new Error('所选种族无法在这个世界建立人口，请调整种族适温或世界气候');
        const weight = new Float32Array(N), density = new Float32Array(N);
        let wmax = 0;
        for (let i = 0; i < N; i++) {
            weight[i] = total > 0 ? support[i] / total : 0;
            density[i] = weight[i] * popTotal / areaSoc[(i / WSoc) | 0];
            if (weight[i] > wmax)
                wmax = weight[i];
        }
        const popRel = new Float32Array(N);
        for (let i = 0; i < N; i++)
            popRel[i] = weight[i] / wmax;
        let meanDensity = 0, domArea = 0;
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                const a = areaSoc[(i / WSoc) | 0];
                meanDensity += density[i] * a;
                domArea += a;
            }
        meanDensity /= Math.max(1, domArea);
        const posPop: number[] = [];
        for (let i = 0; i < N; i++)
            if (popRel[i] > 0)
                posPop.push(popRel[i]);
        posPop.sort((a, b: any) => a - b);
        const popFloor = posPop.length ? posPop[Math.floor(posPop.length * 0.22)] : 0;
        // 城镇最低供养（500 人）
        const supportsTown = (i: number) => { let s = 0; const y = (i / WSoc) | 0, x = i - y * WSoc; for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
                const yy = y + dy;
                if (yy < 0 || yy >= HSoc)
                    continue;
                s += weight[yy * WSoc + ((x + dx + WSoc) % WSoc)];
            } const allowed = s * popMax * 0.25 >= 500;
            return townProgram ? townProgram(+allowed,T[i],Pr[i],biome[i],pot[i],support[i],+!!oceanCoast[i]) > 0 : allowed; };
