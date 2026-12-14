        // ---------- 思潮：兴起与大国接纳（写进编年史） ----------
        {
            D.IDEAS.forEach((I, k) => {
                // 魔法思潮按人口与灾害实际结算，不提前到这些事实之前的月份。
                if (I.arcane) return;
                const yb = D.ideaBorn[k];
                if (!(yb < INF) || yb > E)
                    return;
                for (const r of D.ideaOrigins[k]) {
                    const date = D.ideaA[k * NN + r];
                    if (date <= E) ev(date, 'idea', { k, r, city: bigCity(r, date) });
                }
                // 大国接纳：都城所在之地接纳的那一年
                for (const q of P) {
                    if (q.rtype)
                        continue;
                    const endY = q.died === null ? E : q.died;
                    let t = INF;
                    for (let i = 0; i < q.caps.length && t >= INF; i++) {
                        const c = q.caps[i], a = c.year, b = i + 1 < q.caps.length ? q.caps[i + 1].year : endY, ya = D.ideaA[k * NN + c.r];
                        const yy = Math.max(a, ya);
                        if (ya < INF && yy < b)
                            t = yy;
                    }
                    if (t < INF)
                        (q.ideaAdopt = q.ideaAdopt || []).push([k, G.HistoryDate.ceil(t)]);
                    if (q.peakN >= NAMEBIG && t < INF && t > q.born + 5 && t > yb + 5)
                        ev(G.HistoryDate.ceil(t), 'adopt', { p: q.id, k, r: q.cap });
                }
            });
        }
