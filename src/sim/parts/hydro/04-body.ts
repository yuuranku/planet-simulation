declare const lakeSource: any;
        // ---------- 1. 填洼（真实地形）+ 按水量平衡定湖面 ----------
        progressHyd('水系汇流', 0.8);
        const filled = new Float32Array(NHyd);
        const hasLandNb = (i: number) => touchesLand(i, nbHyd, oceanHyd);
        const from = new Int32Array(NHyd), popOrder = new Int32Array(NHyd);
        let nPop = 0;
        function priorityFlood(levels: any, mask: any, track: any) {
            const n = floodToOutletsMasked(eHyd, WHyd, HHyd, oceanHyd, filled, levels, mask, track ? from : null, track ? popOrder : null, authored);
            if (track)
                nPop = n;
        }
        const authored = surveyed || !!(PHyd.editedLakes || imported?.editor);
        const outletLevels = new Float32Array(NHyd), outletMask = new Uint8Array(NHyd);
        for (let i = 0; i < NHyd; i++) {
            if (oceanHyd[i]) { outletMask[i] = 1; outletLevels[i] = eHyd[i]; }
            else if (!authored && inputLakes && inputLakes[i]) { outletMask[i] = 1; outletLevels[i] = 0; }
        }
        priorityFlood(outletLevels, outletMask, true);
        // ---- 湖泊：水量平衡（参照真实湖泊：湖面约占无冰陆地 1.8%，≥1 万 km² 的湖约 20 个） ----
        // 集水区来水：沿填洼排水树（水流向淹没父格）累积年径流；单位 mm·km²
        const cellKm0 = 2 * Math.PI * cfgHyd.radius / WHyd, cellA = new Float32Array(HHyd);
        for (let y = 0; y < HHyd; y++)
            cellA[y] = cellKm0 * cellKm0 * PHyd.F.cosLat[y];
        const Q0 = new Float32Array(NHyd);
        for (let i = 0; i < NHyd; i++)
            if (!oceanHyd[i])
                Q0[i] = runoffSeasons(ClHyd, i, eD[i]) * cellA[(i / WHyd) | 0];
        for (let k = nPop - 1; k >= 0; k--) {
            const i = popOrder[k], f = from[i];
            if (f >= 0 && !oceanHyd[f])
                Q0[f] += Q0[i];
        }
        const lakeFactor = cfgHyd.lakeFactor || 1;
        const lakeHyd = new Uint8Array(NHyd), endo = new Uint8Array(NHyd), lakeLevel = new Float32Array(NHyd), carvedLake: any[] = [];
        let kept: any, bedShift: any, drawnBanks: any;
        if (authored) {
            ({ kept, bedShift } = editedLakeConstraints(eD, WHyd, HHyd, inputLakes, filled, lakeSource, lakeHyd, lakeLevel, null, !!PHyd.outlineLakes, cfgHyd.authoredPresent));
            for (let i = 0; i < NHyd; i++)
                if (lakeHyd[i]) {
                    if (eD[i] <= 0)
                        eHyd[i] = lakeLevel[i] + Math.min(-.5, eD[i]);
                    if (kept?.[i] >= 2)
                        endo[i] = +(lakeSource.down[i] < 0);
                    if (bedShift?.has(i))
                        eHyd[i] += bedShift.get(i);
                    if (surveyed) {
                        eHyd[i] = lakeLevel[i];
                        if (imported.terminalLakes.has(i)) endo[i] = 1;
                    }
                }
        }
        else if (inputLakes)
            for (let i = 0; i < NHyd; i++)
                if (inputLakes[i] && eHyd[i] <= 0)
                    lakeHyd[i] = endo[i] = 1;
        {
            const comp = new Int32Array(NHyd).fill(-1);
            let id = 0;
            for (let s0 = 0; s0 < NHyd; s0++) {
                if (oceanHyd[s0] || inputLakes && inputLakes[s0] || comp[s0] >= 0 || filled[s0] - eHyd[s0] <= 0.5)
                    continue;
                const lv = filled[s0], list = [s0];
                comp[s0] = id;
                let hasDrawnShore = false;
                for (let h = 0; h < list.length; h++)
                    for (let k = 0; k < 8; k++) {
                        const j = nbHyd(list[h], k);
                        if (j < 0 || oceanHyd[j])
                            continue;
                        if (inputLakes && inputLakes[j]) {
                            if (authored && (eD[j] <= 0 || cfgHyd.authoredPresent || PHyd.outlineLakes) && filled[j] === lv)
                                hasDrawnShore = true;
                        }
                        else if (comp[j] < 0 && filled[j] - eHyd[j] > 0.5 && Math.abs(filled[j] - lv) < 0.01) {
                            comp[j] = id;
                            list.push(j);
                        }
                    }
                id++;
                // The player already supplied this basin's water footprint. Its dry banks
                // still drain through the flood tree, including low islands and peninsulas.
                if (hasDrawnShore) {
                    drawnBanks ||= new Uint8Array(NHyd);
                    for (const i of list)
                        drawnBanks[i] = 1;
                    continue;
                }
                if (kept) {
                    let low = -1, open = false;
                    for (const i of list)
                        if (kept[i] >= 2) {
                            if (low < 0 || eHyd[i] < eHyd[low])
                                low = i;
                            const j = lakeSource.down[i];
                            if (j >= 0 && !lakeSource.lake[j])
                                open = true;
                        }
                    if (low >= 0) {
                        // Use the regular outlet solver for a through-flowing lake. Its
                        // saved footprint and level already supply the inundation result.
                        if (open)
                            carvedLake.push({ low, L: lakeLevel[low], lv, list, keep: true, retained: true });
                        continue;
                    }
                }
                // 受保护盆地保留内流终点；不得在独立排水层强行开出穿过锁定山口的河谷。
                if (locked && list.some(i => locked[i])) {
                    let low = list[0];
                    for (const i of list)
                        if (eHyd[i] < eHyd[low])
                            low = i;
                    endo[low] = 1;
                    lakeLevel[low] = eHyd[low];
                    continue;
                }
                if (list.length < 5)
                    continue;
                const born = seed && list.some(i => seed[i]); // 与海洋一起生成的湖盆
                let emin = Infinity, pm = 0, tm = 0, AD = 0, Qin = 0, low = list[0];
                for (const i of list) {
                    if (eHyd[i] < emin) {
                        emin = eHyd[i];
                        low = i;
                    }
                    pm += ClHyd.Pann[i];
                    tm += ClHyd.Tann[i];
                    AD += cellA[(i / WHyd) | 0];
                    if (Q0[i] > Qin)
                        Qin = Q0[i];
                }
                pm /= list.length;
                tm /= list.length;
                const depth = lv - emin;
                if (depth < 2)
                    continue;
                // 编辑器地形：笔刷与画陆地时的低地起伏留下的封闭洼地，除非够大够深（约 10 万平方公里以上、深 40 米以上，才像真实的内流盆地），
                // 一律不成湖，被流水切穿，河流照常流向下游入海；玩家用“画湖泊”画的湖不受影响
                if (surveyed || cfgHyd.authoredPresent || editorTerrain && (list.length < Math.max(60, NHyd * 0.00012) || depth < 40)) {
                    carvedLake.push({ low, L: emin + 0.2, lv, list, keep: false });
                    continue;
                }
                // 湖面平衡面积 = 来水 /（湖面蒸发 − 湖面降水）
                const E = Math.max(350, Math.min(2200, 700 + 55 * tm)), net = E - pm;
                const AL = (net <= 40 ? Infinity : Qin / net * 0.5) * lakeFactor; // 0.5：浅水滩、盐沼与地下渗漏
                const sorted = list.slice().sort((a, b) => eHyd[a] - eHyd[b]);
                if (G.LAKEDBG && AD > 5e4)
                    G.LAKEDBG.push({ AD: Math.round(AD), AL: Math.round(AL), Qin: Math.round(Qin), net: Math.round(net), depth: Math.round(depth), n: list.length, pm: Math.round(pm), tm: Math.round(tm) });
                let L: any;
                if (!born && AL < AD * 0.92 && pm >= 600) {
                    carvedLake.push({ low, L: emin + 0.2, lv, list, keep: false });
                    continue;
                } // 湿润区的封闭小洼地会被流水切穿、泥沙填平，不成“只进不出”的死水湖
                if (AL < AD * 0.92) { // 内流湖：自低向高蓄到平衡面积。极干旱处（年降水 < 180 mm）只是季节性盐沼，不成常年湖；尾闾湖只占终端洼地的一部分
                    const AL2 = pm < 180 ? Math.min(AL, AD * 0.03) : Math.min(AL, AD * (born ? 1 : 0.2)); // 湖盆：按水量平衡蓄水，不再只占洼地两成 // 极干旱：最低处只有季节性盐湖（尾闾），但仍是水流终点
                    if (editorTerrain) { // 编辑器地形：尾闾湖从盆地最低点向上蓄水，连成一片（不在盆底各个小坑里各积一洼），其余小坑的水经填平的地表流进这片湖
                        const inL = new Uint8Array(0), mark = new Map<any, any>(), hq = new (HeapHyd as any)(256), got: any[] = [];
                        for (const i of list)
                            mark.set(i, 1);
                        hq.push(low, eHyd[low]);
                        mark.set(low, 2);
                        let acc = 0, top = eHyd[low];
                        while (hq.n && (acc < AL2 || got.length < 2)) {
                            const i = hq.pop();
                            got.push(i);
                            acc += cellA[(i / WHyd) | 0];
                            if (eHyd[i] > top)
                                top = eHyd[i];
                            for (let k2 = 0; k2 < 8; k2++) {
                                const j = nbHyd(i, k2);
                                if (j >= 0 && mark.get(j) === 1) {
                                    mark.set(j, 2);
                                    hq.push(j, eHyd[j]);
                                }
                            }
                        }
                        L = top + 0.3;
                        for (const i of got) {
                            lakeHyd[i] = 1;
                            endo[i] = 1;
                            lakeLevel[i] = L;
                        }
                        void inL;
                    }
                    else {
                        let acc = 0, k = 0;
                        for (; k < sorted.length && acc < AL2; k++)
                            acc += cellA[(sorted[k] / WHyd) | 0];
                        if (k < 2)
                            k = Math.min(sorted.length, 2);
                        L = eHyd[sorted[Math.min(sorted.length - 1, k - 1)]] + 0.3;
                        for (const i of list)
                            if (eHyd[i] < L) {
                                lakeHyd[i] = 1;
                                endo[i] = 1;
                                lakeLevel[i] = L;
                            }
                    }
                }
                else { // 外流湖：来水有余。宽浅洼地会被大河切穿、泥沙填平（如刚果、亚马孙盆地），只有相对深的洼地（裂谷、冰蚀盆地）留住大湖
                    const rho = depth / Math.sqrt(AD); // 起伏比 m/km：贝加尔、苏必利尔 > 1，宽浅盆地 < 0.2
                    const frac = born ? 1 : Math.min(0.85, Math.max(0, (rho - 0.22) / 1.6)) * Math.pow(lakeFactor, 0.8); // 湖盆：来水有余即蓄满到溢出口
                    const target = AD * (born ? 1.01 : Math.min(0.95, frac));
                    let acc = 0, k = 0;
                    for (; k < sorted.length && acc < target; k++)
                        acc += cellA[(sorted[k] / WHyd) | 0];
                    const n = k;
                    L = n >= 4 ? eHyd[sorted[k - 1]] + 0.3 : emin + 0.2;
                    carvedLake.push({ low, L, lv, list, keep: n >= 4 });
                }
            }
        }
        // 出口下切：从洼地最低处沿排水树走向出口，把高出湖面的格削到湖面以下，形成真实的出口河谷
        const breach = new Set(); // 外流湖出口下切线，以及后面筛出的干地河道。
        for (const c of carvedLake) {
            let x = c.low, k = 0, g = 0;
            while (x >= 0 && !oceanHyd[x] && g++ < 4000) {
                if (locked && locked[x])
                    break;
                const tgt = c.L - 0.05 * (k + 1);
                if (eHyd[x] > c.L - 0.01) {
                    if (eHyd[x] > tgt) {
                        eHyd[x] = tgt;
                        k++;
                        if (c.keep)
                            breach.add(x);
                    }
                }
                else if (k > 0 && eHyd[x] < tgt && filled[x] < c.lv - 0.01)
                    break;
                x = from[x];
            }
        } // 只在离开本洼地、到达更低处后停止
        outletLevels.fill(0);
        outletMask.fill(0);
        for (let i = 0; i < NHyd; i++) {
            if (oceanHyd[i]) { outletMask[i] = 1; outletLevels[i] = eHyd[i]; }
            else if (endo[i] || (!surveyed && authored && inputLakes?.[i] && lakeHyd[i])) { outletMask[i] = 1; outletLevels[i] = lakeLevel[i]; }
        }
        priorityFlood(outletLevels, outletMask, surveyed);
        if (G.LAKEDBG)
            for (const c of carvedLake)
                if (c.list.length > 900)
                    G.LAKEDBG.push({ carved: c.list.length, L: Math.round(c.L), lowE: Math.round(eHyd[c.low]), filledLow: Math.round(filled[c.low]), keep: c.keep });
        for (const c of carvedLake)
            if (c.keep && !c.retained)
                for (const i of c.list)
                    if (filled[i] - eHyd[i] > 0.3) {
                        lakeHyd[i] = 1;
                        lakeLevel[i] = filled[i];
                    }
        const fixedLakes: any[] = [];
        {
            const seen = new Uint8Array(NHyd);
            for (let s = 0; s < NHyd; s++) {
                if (!lakeHyd[s] || seen[s])
                    continue;
                const c = [s];
                seen[s] = 1;
                for (let h = 0; h < c.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nbHyd(c[h], k);
                        if (j >= 0 && lakeHyd[j] && !seen[j]) {
                            seen[j] = 1;
                            c.push(j);
                        }
                    }
                if (authored && c.some(i => inputLakes?.[i] || kept?.[i] >= 2))
                    fixedLakes.push(c);
                else if (c.length < 6 && !c.some(i => endo[i] || inputLakes?.[i]))
                    for (const i of c) {
                        lakeHyd[i] = 0;
                        endo[i] = 0;
                    }
            }
        } // 尾闾湖和手绘湖不论大小都保留
