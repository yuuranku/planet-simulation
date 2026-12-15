        // ---------- 海岸地貌（按成因）：岬湾、峡湾、溺谷、沙坝潟湖 ----------
        progressPl('海岸地貌', 0.52);
        if (!outlinePl) {
            const N0 = WPl * HPl, nb4 = (i: number, k: number) => { const y = (i / WPl) | 0, x = i - y * WPl; if (k === 0)
                return y * WPl + (x + 1) % WPl; if (k === 1)
                return y * WPl + (x - 1 + WPl) % WPl; if (k === 2)
                return y > 0 ? i - WPl : -1; return y < HPl - 1 ? i + WPl : -1; };
            const bfs = (src: (i: number) => boolean, pass: (i: number) => boolean, maxD: number) => {
                const d = new Uint8Array(N0).fill(255), q = new Int32Array(N0);
                let h = 0, t = 0;
                for (let i = 0; i < N0; i++)
                    if (src(i)) {
                        d[i] = 0;
                        q[t++] = i;
                    }
                while (h < t) {
                    const i = q[h++];
                    if (d[i] >= maxD)
                        continue;
                    for (let k = 0; k < 4; k++) {
                        const j = nb4(i, k);
                        if (j >= 0 && d[j] === 255 && pass(j)) {
                            d[j] = d[i] + 1;
                            q[t++] = j;
                        }
                    }
                }
                return d;
            };
            const latOf = (y: number) => 90 - (y + 0.5) / HPl * 180, cm = [0.55, 1, 1.8][cfg.coast];
            const s3a = simplex3Pl(cfg.seed + 7001), s3b = simplex3Pl(cfg.seed + 7002), rc = mulberry32Pl(cfg.seed + 7003), k2 = WPl / (2 * Math.PI);
            // 球面三维噪声（经度无缝），频率以“每格”为单位
            const sph = (S: any, x: number, y: number, f: number, o: number) => { const yy = Math.min(HPl - 1, Math.max(0, y | 0)), xx = ((x | 0) % WPl + WPl) % WPl, c = FPl.cosLat[yy], sc = f * k2; return S(c * FPl.cosLon[xx] * sc + o, c * FPl.sinLon[xx] * sc, FPl.sinLat[yy] * sc); };
            const nC = (x: number, y: number, f: number, o: number = 0) => sph(s3a, x, y, f, o), nC2 = (x: number, y: number, f: number, o: number = 0) => sph(s3b, x, y, f, o);
            let dSea = bfs(i => elev[i] <= 0, i => elev[i] > 0, 30), dLand = bfs(i => elev[i] > 0, i => elev[i] <= 0, 8);
            // 1) 岬角与海湾：沿岸岩性软硬交替（低频噪声），软岩后退成湾、硬岩突出成岬；只改变近岸低地与浅海
            const amp = [16, 30, 48][cfg.coast];
            for (let y = 0; y < HPl; y++)
                for (let x = 0; x < WPl; x++) {
                    const i = y * WPl + x, dl = dSea[i], ds = dLand[i];
                    if (!(elev[i] > 0 ? dl <= 4 : ds <= 3))
                        continue;
                    const d = elev[i] > 0 ? dl : ds;
                    const n = nC(x, y, 0.06) * 0.55 + nC(x, y, 0.17, 40) * 0.3 + nC2(x, y, 0.45) * 0.15;
                    elev[i] += amp * n * (1 - d / 5);
                }
            dSea = bfs(i => elev[i] <= 0, i => elev[i] > 0, 30);
            // 沿最陡下降走到海，返回路径（未入海则 null）
            const descend = (s: number, maxLen: number) => {
                const path = [s];
                let c = s;
                for (let k = 0; k < maxLen; k++) {
                    let best = -1, bv = elev[c];
                    const y = (c / WPl) | 0, x = c - y * WPl;
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++) {
                            if (!dx && !dy)
                                continue;
                            const yy = y + dy;
                            if (yy < 0 || yy >= HPl)
                                continue;
                            const j = yy * WPl + ((x + dx) % WPl + WPl) % WPl;
                            if (elev[j] < bv) {
                                bv = elev[j];
                                best = j;
                            }
                        }
                    if (best < 0)
                        return null;
                    path.push(best);
                    c = best;
                    if (elev[c] <= 0)
                        return path;
                }
                return null;
            };
            const carved: number[] = [], spaced = (c: number, r: number) => { const y = (c / WPl) | 0, x = c - y * WPl; return carved.every(o => { const oy = (o / WPl) | 0; let dx = Math.abs(o - oy * WPl - x); dx = Math.min(dx, WPl - dx); return Math.hypot(dx, oy - y) >= r; }); };
            // 下切成楔形湾：湾口宽、向内收窄变浅（宽度以格计），横剖面呈 U / V 形
            const carve = (path: number[], inland: number, deep: number, shallow: number, r0: number, r1: number) => {
                const n = Math.min(path.length - 1, inland);
                for (let k = 0; k < n; k++) {
                    const c = path[path.length - 2 - k], f = k / Math.max(1, n - 1), r = r0 * (1 - f) + r1 * f, cy = (c / WPl) | 0, cx = c - cy * WPl, R = Math.ceil(r);
                    for (let dy = -R; dy <= R; dy++) {
                        const yy = cy + dy;
                        if (yy < 0 || yy >= HPl)
                            continue;
                        for (let dx = -R; dx <= R; dx++) {
                            const d = Math.hypot(dx, dy);
                            if (d > r)
                                continue;
                            const j = yy * WPl + ((cx + dx) % WPl + WPl) % WPl;
                            const target = -(shallow + (deep - shallow) * (1 - f)) * (1 - 0.75 * (d / r) * (d / r));
                            if (target < elev[j])
                                elev[j] = target;
                        }
                    }
                }
                carved.push(path[path.length - 1]);
            };
            // 2) 峡湾：高纬（|纬度| > 48°）山地海岸，冰川沿谷下切到海平面以下，形成又深又长的窄湾
            // 3) 溺谷（里亚斯式）：中纬丘陵海岸，河谷下段被海水淹没
            for (let y = 2; y < HPl - 2; y++) {
                const la = Math.abs(latOf(y));
                for (let x = 0; x < WPl; x++) {
                    const i = y * WPl + x, d = dSea[i];
                    if (elev[i] <= 0)
                        continue;
                    if (la > 48 && la < 78 && d >= 8 && d <= 22 && elev[i] > 450) {
                        if (rc() > 0.012 * cm || !spaced(i, 5))
                            continue;
                        const p = descend(i, 60);
                        if (p && p.length > 6)
                            carve(p, 26, 320, 25, 1.6, 0.7);
                    }
                    else if (la > 18 && la < 52 && d >= 4 && d <= 10 && elev[i] > 110 && elev[i] < 1300) {
                        if (rc() > 0.006 * cm || !spaced(i, 4))
                            continue;
                        const p = descend(i, 30);
                        if (p && p.length > 4)
                            carve(p, 9, 70, 6, 2.2, 0.8);
                    }
                }
            }
            // （沙坝岛与潟湖远小于一个格子，不在格网上硬造，以免沿岸出现一排方齿）
            void dSea;
        }
        // 近岸陆架：紧邻陆地的海格水深与相邻陆地高度相当（上限 60 m），第二圈不超过 120 m。
        // 这样海陆零线落在两格之间（不贴着陆地格边走出台阶），等高线、分层设色、河口与港口共用同一连续地表。
        {
            const ring = new Uint8Array(WPl * HPl);
            for (let y = 0; y < HPl; y++)
                for (let x = 0; x < WPl; x++) {
                    const i = y * WPl + x;
                    if (elev[i] > 0)
                        continue;
                    let sum = 0, n = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= HPl)
                            continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            const v = elev[yy * WPl + ((x + dx) % WPl + WPl) % WPl];
                            if (v > 0) {
                                sum += v;
                                n++;
                            }
                        }
                    }
                    if (n) {
                        ring[i] = 1;
                        elev[i] = -Math.min(-elev[i], Math.max(2, Math.min(60, sum / n)));
                    }
                }
            for (let y = 0; y < HPl; y++)
                for (let x = 0; x < WPl; x++) {
                    const i = y * WPl + x;
                    if (elev[i] > 0 || ring[i])
                        continue;
                    let near = false;
                    for (let dy = -1; dy <= 1 && !near; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= HPl)
                            continue;
                        for (let dx = -1; dx <= 1; dx++)
                            if (ring[yy * WPl + ((x + dx) % WPl + WPl) % WPl]) {
                                near = true;
                                break;
                            }
                    }
                    if (near)
                        elev[i] = -Math.min(-elev[i], 120);
                }
        }
