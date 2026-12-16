        // ================= 2. 物理过渡代价（山脊 / 陡坎 / 大河两岸） =================
        progressSoc('人文 · 自然分隔', 0.875);
        const phys = new Float32Array(8 * N);
        for (let i = 0; i < N; i++) {
            if (!land[i])
                continue;
            const h = eN[i], oi = order[i];
            for (let d = 0; d < 8; d++) {
                const j = NB[i * 8 + d];
                if (j < 0 || !land[j])
                    continue;
                const ht = eN[j], relief = Math.abs(ht - h), ridge = Math.max(ht, h);
                let crest = 0;
                for (let s = 1; s <= 2; s++) {
                    let b = i, a = j;
                    let ok = true;
                    for (let k = 0; k < s && ok; k++) {
                        b = NB[b * 8 + (7 - d)];
                        if (b < 0 || !land[b])
                            ok = false;
                    }
                    for (let k = 0; k < s && ok; k++) {
                        a = NB[a * 8 + d];
                        if (a < 0 || !land[a])
                            ok = false;
                    }
                    if (!ok)
                        continue;
                    const sup = Math.min(h - eN[b], ht - eN[a]);
                    if (sup > 0)
                        crest = Math.max(crest, sup / s);
                }
                const oj = order[j], bank = (oi >= 3) !== (oj >= 3), sec = (oi >= 2) !== (oj >= 2), rs = Math.max(oi, oj);
                phys[d * N + i] = 34 * Math.pow(relief * 3, 1.2) + 52 * crest * 3 * (1 + 2 * clampSoc(ridge - 0.4, 0, 0.6)) + (bank ? 5 + 2.8 * clampSoc(rs - 2, 0, 3) : 0) + (sec ? 1.8 : 0);
            }
        }
        const civFriction = new Float32Array(N);
        for (let i = 0; i < N; i++)
            civFriction[i] = land[i] ? Math.max(0.25, 1 + 6.2 * eN[i] * eN[i] + 2.6 * (1 - pot[i]) + 3.8 * (1 - hab[i]) + 4.2 * slopeN[i]) : 0;
