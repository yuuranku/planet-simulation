        // ---------- 11. 显示湖岸：湖岸沿湖面高度的等高线 ----------
        // lakeRel：相对湖面的高度（陆上 = 显示地表 − 最近湖面，湖内为负）。与海洋近岸陆架同理，岸边湖格的“水深”取相邻陆地高出湖面的平均值（2–60 m），
        // 湖岸零线因此落在两格之间、随岸坡陡缓偏移；渲染时与海岸共用 coastSurface（tanh 压缩 + 三次插值 + 零线附近的格下小岬小湾），
        // 再把近岸陆地按岸坡包络收口到湖面高度——湖岸就是湖面那条等高线，色带、晕渲与等高线都绕湖而行，不再被湖岸截断。
        // 同生湖（湖底齐平在 1 m）不再显示成按格子描出的圆角方块。只用于显示：推演仍按 lakeSoft，同一种子的河流、城市、国名不变。
        let lakeRel: any = null, lakeLv: any = null, lakeNear: any = null;
        if (!imported || authored && inputLakes?.some((v: number, i: number) => v && (cfgHyd.authoredPresent || PHyd.outlineLakes || eD[i] <= 0))) {
            ({ lakeRel, lakeLv, lakeNear } = lakeGeometry(WHyd, HHyd, eD, dispElev, lakeHyd, lakeLevel, oceanHyd, authored ? inputLakes : null, bedShift, nbHyd));
            // 旧的 0–1 湖面场（政区、道路、通行判断按格读取）改由同一湖岸导出，与显示一致
            for (let i = 0; i < NHyd; i++) {
                const v = 0.5 - 0.5 * Math.tanh(lakeRel[i] / 25);
                lakeView[i] = lakeHyd[i] ? Math.max(0.55, v) : Math.min(0.45, v);
            }
            bindLakeGeometry(lakeRel); // 显示湖岸的域扭曲：湖岸不再沿格子走（海岸不扭曲：城市、港口、河口都按推演海岸落位）
        }
        // 只在成河的格点计算。作物在暖季越缺水，这一季的实际河水在可靠度中权重就越大。
        const irrigationReliabilityHyd = annualOnly ? null : new Uint8Array(NHyd);
        if (irrigationReliabilityHyd) {
            for (let i = 0; i < NHyd; i++) {
                if (oceanHyd[i] || lakeHyd[i] || qHyd[i] < qthHyd * 0.5) continue;
                let weight = 0, available = 0;
                for (let s = 0; s < 4; s++) {
                    const t = ClHyd.Ts[s][i] - 0.0065 * Math.max(0, eD[i]);
                    const growing = Math.max(0, Math.min(1, (t - 1) / 13));
                    const deficit = Math.max(0, Math.max(40, 65 + 5.5 * t) - ClHyd.Ps[s][i]) * growing;
                    weight += deficit;
                    available += deficit * Math.min(1, qs[s][i] / qHyd[i]);
                }
                irrigationReliabilityHyd[i] = Math.round(255 * (weight > 0 ? available / weight : 1));
            }
        }
        // 河段代表断面取本段年流量最大格，排除与下游共用的汇流点。用物理格而非切角后的插值流量。
        const riverMeltShare = new Float32Array(reaches.length);
        for (let r = 0; r < reaches.length; r++) {
            const cells: number[] = reaches[r].cells;
            const joined = meta[r].kind === 'conf' ? meta[r].cell : -1;
            let peak = 0;
            for (const cell of cells) {
                if (cell === joined || qHyd[cell] <= peak) continue;
                peak = qHyd[cell];
                riverMeltShare[r] = Math.min(1, Math.max(0, qSnowHyd[cell] / peak));
            }
        }
