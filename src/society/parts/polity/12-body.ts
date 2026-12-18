        // ---------- 时间轴 ----------
        let ys = Infinity;
        for (const cr of D.cradles)
            ys = Math.min(ys, Y[3 * NN + cr.region]);
        for (let r = 1; r <= nR; r++)
            ys = Math.min(ys, Y[3 * NN + r]);
        ys = Math.min(E, Math.max(0, Math.floor((isFinite(ys) && ys < 1e8 ? ys : E * 0.3) / TICK) * TICK));
        // 收束期：末尾约一成半的年代（至少三百年），国家数量从这时起才向目标收拢
        convStart = Math.max(ys + TICK, Math.floor((E - Math.max(300, Math.round((E - ys) * 0.15))) / TICK) * TICK);
        // 历史一路自由推演到现在：不再向事先生成的地图收拢；现在的政治地图由历史的终局写回（见 apply.js）
        const T0 = E + TICK, TG = Infinity;
        const v = new Float64Array(nR + 1);
        const habitable = (r: number) => RPol.weight[r] > 0 && !peoples.closed[r];
        const ancientFallen = new Set();
        const NAMEBIG = 8 * scale;
        const threshold = yearlyPrograms?.['politics.empireThreshold'];
        const originalThreshold = Math.round((opt.fullTerrain.cfg.empireSize ?? 20) * scale);
        const EMPN = threshold ? Math.max(1,Math.min(nR+1,Math.round(threshold(originalThreshold,scale)))) : originalThreshold; // 称帝所需的规模
        const stepStage = (y: number) => {
            for (let r = 1; r <= nR; r++) {
                let s0 = sg[r];
                while (s0 < 8 && Y[(s0 + 1) * NN + r] <= y)
                    s0++;
                sg[r] = s0;
                // 承载之限随发展阶段逐步抬高：两个阶段之间按进度等比过渡；停在本阶段的地方，农具与水利的改良只能再多养活一成二
                const a = s0 ? Y[s0 * NN + r] : 0, b = s0 < 8 ? Y[(s0 + 1) * NN + r] : 1e9;
                let k = CAPK[s0];
                if (s0 < 8)
                    k *= b < 1e8 ? Math.pow(CAPK[s0 + 1] / CAPK[s0], clampPol((y - a) / Math.max(1, b - a), 0, 1)) : 1 + 0.12 * clampPol((y - a) / 1000, 0, 1);
                capK[r] = k;
            }
        };
        // 区块人口逐十年记账（与展示用的细采样同一套年份：0、10、20 …… 现在）：人口图、城市人口、国家户口都读这一本
        const PSTEP = 10, nTp = Math.ceil(E / PSTEP) + 1, popRec = new Float32Array((nR + 1) * nTp);
        const pIdx = (y: any) => y >= E ? nTp - 1 : Math.max(0, Math.min(nTp - 1, Math.round(y / PSTEP))); // 末点是“现在”（现在不一定是十的整数倍）
        const recordPop = (y: any) => {
            const j = pIdx(y);
            for (let r = 1; r <= nR; r++) {
                if (peoples.closed[r] && human.total(r)) throw Error('魔灾封闭区出现居民');
                popRec[r * nTp + j] = human.total(r);
            }
            if (y < E) peoples.census(y);
        };
        const recPopAt = (r: any, y: any) => popRec[r * nTp + pIdx(y)];
        // Sparse tribal leagues can emerge before the first city-state.
        for (let y = 0; y < ys; y += TICK) {
            stepStage(y);
            stepHuman(y);
            stepCR(y, 0);
            if (y > 0 && y % 30 === 0) formLoose(y, false);
            flushShocks(y);
            recordPop(y);
            if (y % 100 === 0 || peoples.changed(y))
                recordHuman(y);
        }
