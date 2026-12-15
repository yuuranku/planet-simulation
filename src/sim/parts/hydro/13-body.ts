        // ---------- 10. 显示地表与水系对齐（湖面、出口河谷、封闭洼地） ----------
        // 汇流只在副本上下切、填洼，显示地表若原样保留，湖边会露出一圈比湖面还低的湖床（双线性插值把湖底带到岸上，形成绿色洼环与一圈圈闭合等高线），
        // 未成湖的洼地成了“坑”，河流也像是翻过山脊流出。这里把显示地表改成与水系一致：
        //  1) 湖面格取湖面高度：岸边插值不再掉进湖底；缩小时隐藏的小湖显示为与湖面齐平的低地；
        //  2) 沿外流湖出口与已成河的干地下切线开出 V 形河谷，让显示的河道沿谷地流下；
        //  3) 其余封闭洼地以湖面、海洋为出口填平到溢出高度（泥沙充填的平地），河流经溢出口流出，与汇流一致。
        let dispElev = imported && imported.faithful && !editorTerrain && !authored ? eD : null;
        if (lakeSource?.preserveRelief) {
            dispElev = Float32Array.from(lakeSource.surface);
            for (let i = 0; i < NHyd; i++) {
                if (lakeHyd[i] && !lakeSource.lake[i]) dispElev[i] = Math.max(0.5, lakeLevel[i]);
                if (!lakeHyd[i] && lakeSource.lake[i]) dispElev[i] = eD[i];
            }
        }
        if (!dispElev) {
            const disp = Float32Array.from(eD), isW = new Uint8Array(NHyd);
            for (let i = 0; i < NHyd; i++) {
                if (oceanHyd[i]) {
                    isW[i] = 1;
                    continue;
                }
                if (lakeHyd[i]) {
                    if (lakeLevel[i] > 0)
                        disp[i] = Math.max(0.5, lakeLevel[i]);
                    if (lakeLevel[i] > 0 || inputLakes?.[i])
                        isW[i] = 1;
                }
                else if (!cfgHyd.authoredPresent && stream[i] && !drawnChannels?.has(i) && eHyd[i] < eD[i])
                    breach.add(i);
            }
            const RB = 2.5;
            for (const x of (breach as any)) {
                const base = Math.max(0.5, eHyd[x]), cut = eD[x] - base;
                if (!(cut > 0))
                    continue;
                const y = (x / WHyd) | 0, xx = x - y * WHyd;
                // Give the smoothed river a continuous valley floor across diagonal steps.
                const floorWidth = stream[x] && !drawnChannels?.has(x) ? 1.35 : 0;
                for (let dy = -2; dy <= 2; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= HHyd)
                        continue;
                    for (let dx = -2; dx <= 2; dx++) {
                        const j = yy * WHyd + ((xx + dx) % WHyd + WHyd) % WHyd;
                        if (isW[j] || locked?.[j])
                            continue;
                        const t = Math.max(0, (Math.hypot(dx, dy) - floorWidth) / (RB - floorWidth));
                        if (t > 1)
                            continue;
                        const v = base + (eD[j] - base) * t * t;
                        if (v < disp[j])
                            disp[j] = Math.max(0.5, v);
                    }
                }
            }
            if (lakeSource) {
                // Carry the visible base relief through the same displacement as the brush.
                // The drainage surface was already filled above; dry hand-drawn hollows
                // remain hollows on the map. Preserve actual lake surfaces and outlet cuts.
                for (let i = 0; i < NHyd; i++) {
                    if (isW[i])
                        continue;
                    const surface = lakeSource.lake[i] ? eD[i] :
                        G.TerrainImport.editedDisplay(lakeSource.before[i], eD[i], lakeSource.surface[i], false, false);
                    disp[i] = disp[i] < eD[i] ? Math.min(disp[i], surface) : surface;
                }
            }
            else if (!editorTerrain) {
                const hp = new (HeapHyd as any)(1 << 16), done = new Uint8Array(NHyd);
                for (let i = 0; i < NHyd; i++) {
                    const y = (i / WHyd) | 0;
                    if (isW[i] || y === 0 || y === HHyd - 1) {
                        done[i] = 1;
                        if (!oceanHyd[i] || hasLandNb(i))
                            hp.push(i, disp[i]);
                    }
                }
                while (hp.n) {
                    const i = hp.pop(), fi = disp[i];
                    for (let k = 0; k < 8; k++) {
                        const j = nbHyd(i, k);
                        if (j < 0 || done[j])
                            continue;
                        done[j] = 1;
                        if (disp[j] < fi + 0.01)
                            disp[j] = fi + 0.01;
                        hp.push(j, disp[j]);
                    }
                }
            }
            dispElev = disp;
        } // 只用于显示设色、晕渲与等高线：推演（城市、国家、地名）仍用原地表，同一种子推演结果不变
        if (inputLakes) {
            for (let i = 0; i < NHyd; i++) {
                if (locked && locked[i] && !(authored && lakeHyd[i]))
                    dispElev[i] = eD[i];
                if (inputLakes[i])
                    lakeSize[i] = 65535;
            }
            if (imported && !imported.editor)
                G.Noise.bindTerrain(dispElev, imported);
        }
