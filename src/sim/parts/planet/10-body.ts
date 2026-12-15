        // ---------- 7. 水力侵蚀（水滴法，x 环绕） ----------
        progressPl('水力侵蚀', 0.4);
        erode(elev, WPl, HPl, Math.min(560000, (WPl * HPl * 0.17) | 0), mulberry32Pl(cfg.seed + 99), (f: number) => progressPl('水力侵蚀', 0.4 + 0.12 * f), outlinePl?.lock);
        if (outlinePl)
            outlinePl.restore(elev);
        else
            adjustSeaLevel();
        // 陆地高程分布标定（单调分位数映射，保持地形相对高低）：低地、丘陵、山地的面积比例接近类地星球
        {
            const T = [
                [[0, 0], [0.1, 25], [0.25, 90], [0.5, 260], [0.75, 650], [0.9, 1300], [0.97, 2400], [0.995, 3800]],
                [[0, 0], [0.1, 40], [0.25, 150], [0.5, 420], [0.75, 950], [0.9, 1800], [0.97, 3000], [0.995, 4500]],
                [[0, 0], [0.1, 70], [0.25, 230], [0.5, 620], [0.75, 1300], [0.9, 2300], [0.97, 3600], [0.995, 5000]]
            ][cfg.interior] || null;
            const NB = 1400, hist = new Float64Array(NB);
            let tot = 0, top = 0; // 0..14000 m，10 m 一档
            for (let y = 0; y < HPl; y++) {
                const w = FPl.cosLat[y];
                for (let x = 0; x < WPl; x++) {
                    const e = elev[y * WPl + x];
                    if (e <= 0)
                        continue;
                    const k = Math.min(NB - 1, (e / 10) | 0);
                    hist[k] += w;
                    tot += w;
                    if (e > top)
                        top = e;
                }
            }
            if (T && tot > 0) {
                const pts = T.concat([[1, Math.max(top, T[T.length - 1][1] * 1.25)]]);
                const map = new Float32Array(NB + 1);
                let acc = 0;
                // 构造活动（第 9 题）：活动越强，高海拔一侧的分位越高（山地更多更高）
                const act = Math.max(0.5, Math.min(1.9, cfg.activity || 1));
                for (const pt of pts)
                    if (pt[0] > 0.5)
                        pt[1] *= 1 + (act - 1) * 0.9 * (pt[0] - 0.5) * 2;
                for (let k = 0; k <= NB; k++) {
                    const p = Math.min(1, acc / tot);
                    let j = 1;
                    while (j < pts.length - 1 && pts[j][0] < p)
                        j++;
                    const [p0, v0] = pts[j - 1], [p1, v1] = pts[j];
                    map[k] = v0 + (v1 - v0) * (p1 > p0 ? (p - p0) / (p1 - p0) : 0);
                    if (k < NB)
                        acc += hist[k];
                }
                for (let i = 0; i < elev.length; i++) {
                    const e = elev[i];
                    if (e <= 0)
                        continue;
                    const f = Math.min(NB, e / 10), k = Math.min(NB - 1, f | 0), t = f - k;
                    elev[i] = Math.max(1, map[k] + (map[k + 1] - map[k]) * t);
                }
            }
        }
        // 碎屑小岛（第 12 题）：完整陆缘清掉 ≤8 格的碎岛，均衡清掉 ≤3 格，破碎陆缘保留
        {
            const minKeep = [9, 4, 1][cfg.coast];
            if (!outlinePl && minKeep > 1) {
                const lab = new Uint8Array(WPl * HPl), stack: number[] = [];
                for (let s0 = 0; s0 < WPl * HPl; s0++) {
                    if (elev[s0] <= 0 || lab[s0])
                        continue;
                    const comp = [s0];
                    lab[s0] = 1;
                    for (let h = 0; h < comp.length; h++) {
                        const i = comp[h], y = (i / WPl) | 0, x = i - y * WPl;
                        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= HPl)
                                continue;
                            const j = yy * WPl + ((x + dx) % WPl + WPl) % WPl;
                            if (elev[j] > 0 && !lab[j]) {
                                lab[j] = 1;
                                comp.push(j);
                            }
                        }
                    }
                    if (comp.length < minKeep)
                        for (const i of comp)
                            elev[i] = -15;
                }
                void stack;
            }
        }
