        // ================= 12. 边塞、关隘与商镇 =================
        progressSoc('人文 · 边塞与商镇', 0.945);
        const late = islandCamps;
        if (!options.transportCities) {
            const near = (c: number, r: number) => settlements.some((s: any) => gdist(s.cell, c) <= r) || late.some((s: any) => gdist(s.cell, c) <= r);
            // 边界防御设施由历史阶段结合实际疆界、道路绕行与供养条件建立。
            const jn: any = [];
            {
                const cnt = new Uint8Array(N);
                for (const r of roads)
                    for (const c of r.cells)
                        if (cnt[c] < 255)
                            cnt[c]++;
                for (let i = 0; i < N; i++)
                    if (cnt[i] >= 3 && stateSoc[i] >= 0 && domain[i] && canSettleAt(i))
                        jn.push(i);
            }
            jn.sort((a: any, b: any) => accessFinal[b] - accessFinal[a]);
            let trade = 0;
            for (const c of jn) {
                if (trade >= Math.round(lateReserve * 0.5))
                    break;
                if (near(c, 5))
                    continue;
                late.push({ cell: c, score: 0.35, type: 'market', tier: 'town', role: 'trade' });
                trade++;
            }

        }
