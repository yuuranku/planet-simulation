        // ---------- 9. 小型湖泊（亚网格，矢量绘制）：冰蚀湖区、河漫滩牛轭湖、湿润小洼地、湿地水塘 ----------
        // 每项 [x, y, 半径(格), 种子, 层级]：层级 1 = 区域级起显示，2 = 地方级起显示
        const small: number[] = [];
        if (!surveyed) {
            const rr = G.Noise.mulberry32(cfgHyd.seed + 4040), nL = G.Noise.simplex2(cfgHyd.seed + 4041), lf = cfgHyd.lakeFactor || 1;
            const okAt = (x: number, y: number, r: number) => { for (let k = 0; k < 8; k++) {
                const a = k / 8 * 6.283, px = x + Math.cos(a) * r * 1.2, py = y + Math.sin(a) * r * 1.2;
                const yy = Math.min(HHyd - 1, Math.max(0, Math.floor(py))), xx = ((Math.floor(px) % WHyd) + WHyd) % WHyd, j = yy * WHyd + xx;
                if (eHyd[j] <= 3 || lakeHyd[j] || locked && locked[j] || stream[j] && qHyd[j] > qthHyd * 3)
                    return false;
            } return true; };
            const occ = new Set<number>(), cellKey = (x: number, y: number) => ((y / 1.5) | 0) * 100000 + ((x / 1.5) | 0);
            const placed = new Map<number, [number, number, number][]>(), gk = (gx: number, gy: number) => gy * 100000 + gx; // 已放小湖的空间网格：小湖之间必须留出间距，不互相重叠（否则像“湖中湖”）
            const clear = (x: number, y: number, r: number) => { const gx = Math.floor(x / 2), gy = Math.floor(y / 2); for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const L = placed.get(gk(((gx + dx) % (WHyd >> 1) + (WHyd >> 1)) % (WHyd >> 1), gy + dy));
                    if (L)
                        for (const o of L) {
                            let ddx = Math.abs(o[0] - x);
                            ddx = Math.min(ddx, WHyd - ddx);
                            if (Math.hypot(ddx, o[1] - y) < (o[2] + r) * 1.6 + 0.25)
                                return false;
                        }
                } return true; };
            const add = (x: number, y: number, r: number, tier: number) => { const key = cellKey(x, y); if (occ.has(key) || !okAt(x, y, r) || !clear(x, y, r))
                return; occ.add(key); const g = gk(Math.floor(x / 2) % (WHyd >> 1), Math.floor(y / 2)); let bucket = placed.get(g); if (!bucket) { bucket = []; placed.set(g, bucket); } bucket.push([x, y, r]); small.push(x, y, r, (rr() * 1e6) | 0, tier); };
            for (let i = 0; i < NHyd; i += 1) {
                if (oceanHyd[i] || lakeHyd[i] || locked && locked[i])
                    continue;
                const y = (i / WHyd) | 0, x = i - y * WHyd, t = ClHyd.Tann[i], p = ClHyd.Pann[i], h = eHyd[i];
                {
                    let nearLake = false;
                    for (let dy = -2; dy <= 2 && !nearLake; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= HHyd)
                            continue;
                        for (let dx = -2; dx <= 2; dx++) {
                            const j = yy * WHyd + ((x + dx) % WHyd + WHyd) % WHyd;
                            if (lakeHyd[j] || oceanHyd[j]) {
                                nearLake = true;
                                break;
                            }
                        }
                    }
                    if (nearLake)
                        continue;
                } // 不放在大湖的湖心岛上
                if (ClHyd.snow[i] === 2)
                    continue;
                let rel = 0;
                for (let k = 0; k < 8; k += 2) {
                    const j = nbHyd(i, k);
                    if (j >= 0)
                        rel = Math.max(rel, Math.abs(eHyd[j] - h));
                }
                let dens = 0, rMax = 0.35;
                // 冰蚀湖区：凉而湿、低平（芬兰、加拿大地盾）——斑块状分布
                if (t > -9 && t < 7 && p > 350 && h < 700 && rel < 90) {
                    const patch = nL(x * 0.06, y * 0.06) * 0.5 + 0.5;
                    dens = Math.max(dens, 0.85 * patch * patch * Math.min(1, (p - 350) / 300));
                    rMax = 0.62;
                }
                // 河漫滩牛轭湖：大河两侧低平处
                if (qHyd[i] > qthHyd * 25 && rel < 40 && h < 500 && p > 400)
                    dens = Math.max(dens, 0.12);
                // 湿地水塘
                if (wetland[i])
                    dens = Math.max(dens, 0.1);
                dens *= lf * 1.6;
                if (dens <= 0 || rr() > dens)
                    continue;
                const r = 0.07 + rr() * rr() * (rMax - 0.07);
                add(x + 0.2 + rr() * 0.6, y + 0.2 + rr() * 0.6, r, r > 0.22 ? 1 : 2);
            }
        }
        const termLake = new Uint8Array(NHyd);
        meta.forEach((m, k) => { if (m.kind === 'lake' && m.cell >= 0 && lakeHyd[m.cell]) {
            if (tiers[k] <= 2)
                termLake[m.cell] = 1;
            else if (!termLake[m.cell])
                termLake[m.cell] = 2;
        } });
        const basinOutlets = topB.map(([cell, weightedArea]: any) => {
            const kind = oceanHyd[down[cell]] ? 'ocean' : lakeHyd[cell] ? 'lake' : 'inland';
            return { cell, kind, areaKm2: Math.round(weightedArea / mmKm2PerYear) };
        });
        const lakeSize = new Uint16Array(NHyd), seenLake = new Uint8Array(NHyd);
        let landArea = 0, lakeArea = 0;
        for (let i = 0; i < NHyd; i++) {
            const area = cellA[(i / WHyd) | 0];
            if (lakeHyd[i] || eD[i] > 0)
                landArea += area;
            if (!lakeHyd[i])
                continue;
            lakeArea += area;
            if (seenLake[i])
                continue;
            const cells = [i];
            seenLake[i] = 1;
            for (let h = 0; h < cells.length; h++)
                for (let k = 0; k < 8; k += 2) {
                    const j = nbHyd(cells[h], k);
                    if (j >= 0 && lakeHyd[j] && !seenLake[j]) {
                        seenLake[j] = 1;
                        cells.push(j);
                    }
                }
            // Keep a lake at the zoom level of the river that feeds it.
            const keep = cells.some(j => termLake[j] === 1), fed = cells.some(j => termLake[j] === 2);
            const size = keep ? 65535 : Math.min(65535, fed ? Math.max(8, cells.length) : cells.length);
            for (const j of cells)
                lakeSize[j] = size;
        }
