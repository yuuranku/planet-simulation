        // ================= 11. 名义宣称与实际治理 =================
        progressSoc('人文 · 疆域与治理', 0.94);
        const claimSeeds: any = [], claimed = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (stateSoc[i] >= 0) {
                claimed[i] = stateSoc[i];
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && frontier[j]) {
                        claimSeeds.push({ cell: i, strength: 1, domain: 0, st: stateSoc[i] });
                        break;
                    }
                }
            }
        const claimValid = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            claimValid[i] = (frontier[i] || (land[i] && ice[i] === 0 && stateSoc[i] >= 0)) ? 1 : 0;
        if (claimSeeds.length) {
            const CLM = territory(claimSeeds, { valid: claimValid, friction: stateFr, trans: stateTrans, max: 11.5 * kmScale * 7 });
            for (let i = 0; i < N; i++)
                if (frontier[i] && CLM.labels[i])
                    claimed[i] = claimSeeds[CLM.labels[i] - 1].st;
        }
        attachNearshoreIslands(province, claimed);
        // 实际治理：从首都出发的行程天数（道路加速），超出响应预算的比例
        const gov = new Uint8Array(N), govDays = new Float32Array(N).fill(Infinity);
        {
            const hp = new (Heap as any)(N), dd = new Float64Array(N).fill(Infinity);
            finalCores.forEach((k: any, _st: unknown) => { dd[k.s.cell] = 0; hp.push(k.s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dd[i])
                    continue;
                const st = stateSoc[i];
                const y = (i / WSoc) | 0;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || stateSoc[j] !== st)
                        continue;
                    const len = DL[d] * cellKm * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                    const sp = roadTier[j] ? AD.road : AD.walk / Math.max(1, stateFr[j] * 0.5);
                    const nc = c + len / sp;
                    if (nc < dd[j]) {
                        dd[j] = nc;
                        hp.push(j, nc);
                    }
                }
            }
            for (let i = 0; i < N; i++)
                if (stateSoc[i] >= 0) {
                    govDays[i] = dd[i];
                    const k: any = finalCores[stateSoc[i]];
                    const bud = AD.response * k.strength * (era === 'industrial' ? 3.5 : 1) * 0.35;
                    gov[i] = Math.round(255 * clampSoc(1.1 - dd[i] / bud, 0.12, 1));
                }
        }
