        // ---------- 9. 小型湖泊（亚网格，矢量绘制）：冰蚀湖区、河漫滩牛轭湖、湿润小洼地、湿地水塘 ----------
        // 每项 [x, y, 半径(格), 种子, 层级]：层级 1 = 区域级起显示，2 = 地方级起显示
        const small = [];
        if (!surveyed) {
            const rr = G.Noise.mulberry32(cfg.seed + 4040), nL = G.Noise.simplex2(cfg.seed + 4041), lf = cfg.lakeFactor || 1;
            const okAt = (x, y, r) => { for (let k = 0; k < 8; k++) {
                const a = k / 8 * 6.283, px = x + Math.cos(a) * r * 1.2, py = y + Math.sin(a) * r * 1.2;
                const yy = Math.min(H - 1, Math.max(0, py | 0)), xx = ((px | 0) % W + W) % W, j = yy * W + xx;
                if (e[j] <= 3 || lake[j] || locked && locked[j] || stream[j] && q[j] > qth * 3)
                    return false;
            } return true; };
            const occ = new Set(), cellKey = (x, y) => ((y / 1.5) | 0) * 100000 + ((x / 1.5) | 0);
            const placed = new Map(), gk = (gx, gy) => gy * 100000 + gx; // 已放小湖的空间网格：小湖之间必须留出间距，不互相重叠（否则像“湖中湖”）
            const clear = (x, y, r) => { const gx = Math.floor(x / 2), gy = Math.floor(y / 2); for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const L = placed.get(gk(((gx + dx) % (W >> 1) + (W >> 1)) % (W >> 1), gy + dy));
                    if (L)
                        for (const o of L) {
                            let ddx = Math.abs(o[0] - x);
                            ddx = Math.min(ddx, W - ddx);
                            if (Math.hypot(ddx, o[1] - y) < (o[2] + r) * 1.6 + 0.25)
                                return false;
                        }
                } return true; };
            const add = (x, y, r, tier) => { const key = cellKey(x, y); if (occ.has(key) || !okAt(x, y, r) || !clear(x, y, r))
                return; occ.add(key); const g = gk(Math.floor(x / 2) % (W >> 1), Math.floor(y / 2)); (placed.get(g) || placed.set(g, []).get(g)).push([x, y, r]); small.push(x, y, r, (rr() * 1e6) | 0, tier); };
            for (let i = 0; i < N; i += 1) {
                if (ocean[i] || lake[i] || locked && locked[i])
                    continue;
                const y = (i / W) | 0, x = i - y * W, t = Cl.Tann[i], p = Cl.Pann[i], h = e[i];
                {
                    let nearLake = false;
                    for (let dy = -2; dy <= 2 && !nearLake; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -2; dx <= 2; dx++) {
                            const j = yy * W + ((x + dx) % W + W) % W;
                            if (lake[j] || ocean[j]) {
                                nearLake = true;
                                break;
                            }
                        }
                    }
                    if (nearLake)
                        continue;
                } // 不放在大湖的湖心岛上
                if (Cl.snow[i] === 2)
                    continue;
                let rel = 0;
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(i, k);
                    if (j >= 0)
                        rel = Math.max(rel, Math.abs(e[j] - h));
                }
                let dens = 0, rMax = 0.35;
                // 冰蚀湖区：凉而湿、低平（芬兰、加拿大地盾）——斑块状分布
                if (t > -9 && t < 7 && p > 350 && h < 700 && rel < 90) {
                    const patch = nL(x * 0.06, y * 0.06) * 0.5 + 0.5;
                    dens = Math.max(dens, 0.85 * patch * patch * Math.min(1, (p - 350) / 300));
                    rMax = 0.62;
                }
                // 河漫滩牛轭湖：大河两侧低平处
                if (q[i] > qth * 25 && rel < 40 && h < 500 && p > 400)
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
        const termLake = new Uint8Array(N);
        meta.forEach((m, k) => { if (m.kind === 'lake' && m.cell >= 0 && lake[m.cell]) {
            if (tiers[k] <= 2)
                termLake[m.cell] = 1;
            else if (!termLake[m.cell])
                termLake[m.cell] = 2;
        } });
        const basinOutlets = topB.map(([cell, weightedArea]) => {
            const kind = ocean[down[cell]] ? 'ocean' : lake[cell] ? 'lake' : 'inland';
            return { cell, kind, areaKm2: Math.round(weightedArea / mmKm2PerYear) };
        });
        const lakeSize = new Uint16Array(N), seenLake = new Uint8Array(N);
        let landArea = 0, lakeArea = 0;
        for (let i = 0; i < N; i++) {
            const area = cellA[(i / W) | 0];
            if (lake[i] || eD[i] > 0)
                landArea += area;
            if (!lake[i])
                continue;
            lakeArea += area;
            if (seenLake[i])
                continue;
            const cells = [i];
            seenLake[i] = 1;
            for (let h = 0; h < cells.length; h++)
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(cells[h], k);
                    if (j >= 0 && lake[j] && !seenLake[j]) {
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
