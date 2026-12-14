        // ---------- 首都与战争对城市人口的影响（终点人口不变） ----------
        // 推演用的粗采样（C.pop）与展示用的细采样（C.popF）各自乘上同一套系数
        for (const [A, nT, st] of [[C.pop, C.popN, C.popStep], [C.popF, C.popNF, C.popStepF]]) {
            if (!A)
                continue;
            const mult = new Float64Array(C.cities.length * nT).fill(1);
            for (const q of P) {
                for (let i = 0; i < q.caps.length; i++) {
                    const c = q.caps[i];
                    if (c.city < 0)
                        continue;
                    const a = c.year, b = i + 1 < q.caps.length ? q.caps[i + 1].year : (q.died === null ? E + 1 : q.died);
                    for (let j = 0; j < nT; j++) {
                        const y = Math.min(E, j * st);
                        if (y < a - 50 || y > b + 150)
                            continue;
                        const ramp = y < a ? (y - a + 50) / 50 : y > b ? 1 - (y - b) / 150 : 1, boost = 1 + 0.6 * Math.min(1, Math.max(1, q.peakN) / 12);
                        mult[c.city * nT + j] *= 1 + (boost - 1) * clamp(ramp, 0, 1);
                    }
                }
            }
            for (let k = 0; k < sacks.length; k += 3) {
                const ci = sacks[k], y0 = sacks[k + 1], sev = sacks[k + 2];
                for (let j = 0; j < nT; j++) {
                    const y = Math.min(E, j * st);
                    if (y < y0 || y > y0 + 120)
                        continue;
                    mult[ci * nT + j] *= 1 - sev * (1 - (y - y0) / 120);
                }
            }
            C.cities.forEach((c, i) => { const mE = c.lost ? 1 : mult[i * nT + nT - 1] || 1; for (let j = 0; j < nT; j++)
                A[i * nT + j] = Math.round(A[i * nT + j] * mult[i * nT + j] / mE); if (!c.lost)
                A[i * nT + nT - 1] = c.final; });
        }
