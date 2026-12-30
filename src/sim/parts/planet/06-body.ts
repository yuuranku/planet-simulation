        // ---------- 3. 板块边界与构造作用 ----------
        progressPl('板块边界', 0.14);
        const bOther = new Int32Array(cNPl).fill(-1), bConv = new Float32Array(cNPl), bShear = new Float32Array(cNPl);
        const cellXYZ = (i: number): [number, number, number] => { const y = (i / cW) | 0, x = i % cW; return [CPl.cosLat[y] * CPl.cosLon[x], CPl.cosLat[y] * CPl.sinLon[x], CPl.sinLat[y]]; };
        const boundaryCells: number[] = [];
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x, p = plate[i];
                const nb = [y * cW + (x + 1) % cW, y * cW + (x - 1 + cW) % cW];
                if (y > 0)
                    nb.push(i - cW);
                if (y < cH - 1)
                    nb.push(i + cW);
                let bestC = 0, found = false;
                for (const j of nb) {
                    const q = plate[j];
                    if (q === p)
                        continue;
                    const a = cellXYZ(i), b = cellXYZ(j);
                    let nx = b[0] - a[0], ny = b[1] - a[1], nz = b[2] - a[2];
                    const dd = nx * a[0] + ny * a[1] + nz * a[2];
                    nx -= dd * a[0];
                    ny -= dd * a[1];
                    nz -= dd * a[2];
                    const nl = Math.hypot(nx, ny, nz) || 1;
                    nx /= nl;
                    ny /= nl;
                    nz /= nl;
                    const va = vel(p, ...a), vb = vel(q, ...a);
                    const rx = va[0] - vb[0], ry = va[1] - vb[1], rz = va[2] - vb[2];
                    const conv = rx * nx + ry * ny + rz * nz;
                    const sh = Math.hypot(rx - conv * nx, ry - conv * ny, rz - conv * nz);
                    if (!found || Math.abs(conv) > Math.abs(bestC)) {
                        bestC = conv;
                        bOther[i] = j;
                        bConv[i] = conv;
                        bShear[i] = sh;
                        found = true;
                    }
                }
                if (found)
                    boundaryCells.push(i);
            }
        // 同板块内多源 BFS：最近的边界格
        const src = new Int32Array(cNPl).fill(-1);
        // 最近边界点：按真实球面角距离做 8 邻域 Dijkstra 传播（近似精确的 Voronoi），
        // 距离场连续，不会出现四方向洪泛造成的横竖直线台阶
        {
            const dist = new Float32Array(cNPl).fill(Infinity), PX = new Float32Array(cNPl), PY = new Float32Array(cNPl), PZ = new Float32Array(cNPl);
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x;
                    PX[i] = CPl.cosLat[y] * CPl.cosLon[x];
                    PY[i] = CPl.cosLat[y] * CPl.sinLon[x];
                    PZ[i] = CPl.sinLat[y];
                }
            for (const i of boundaryCells) {
                src[i] = i;
                dist[i] = 0;
            }
            const relax = (i: number, j: number) => { const s0 = src[j]; if (s0 < 0 || plate[j] !== plate[i])
                return; const d = 1 - (PX[i] * PX[s0] + PY[i] * PY[s0] + PZ[i] * PZ[s0]); if (d < dist[i]) {
                dist[i] = d;
                src[i] = s0;
            } };
            for (let pass = 0; pass < 4; pass++) { // 正反两向光栅扫描，按真实球面距离传递最近边界点（无堆、固定开销）
                if (pass % 2 === 0) {
                    for (let y = 0; y < cH; y++)
                        for (let x = 0; x < cW; x++) {
                            const i = y * cW + x;
                            relax(i, y * cW + (x - 1 + cW) % cW);
                            if (y > 0) {
                                relax(i, i - cW);
                                relax(i, (y - 1) * cW + (x - 1 + cW) % cW);
                                relax(i, (y - 1) * cW + (x + 1) % cW);
                            }
                        }
                }
                else {
                    for (let y = cH - 1; y >= 0; y--)
                        for (let x = cW - 1; x >= 0; x--) {
                            const i = y * cW + x;
                            relax(i, y * cW + (x + 1) % cW);
                            if (y < cH - 1) {
                                relax(i, i + cW);
                                relax(i, (y + 1) * cW + (x + 1) % cW);
                                relax(i, (y + 1) * cW + (x - 1 + cW) % cW);
                            }
                        }
                }
            }
        }
        const mScale = Math.pow(6400 / cfg.radius, 0.4) * [0.85, 1, 1.25][cfg.interior] * (0.75 + 0.25 * cfg.activity);
        const uplift = new Float32Array(cNPl);
        const volcanoes: number[] = [];
        for (let i = 0; i < cNPl; i++) {
            const b = src[i];
            if (b < 0)
                continue;
            const a = cellXYZ(i), bb = cellXYZ(b);
            const d = ang(...a, ...bb);
            if (d > 14)
                continue;
            const conv = bConv[b], o = bOther[b];
            const own = crust[b] > 0.5, oth = crust[o] > 0.5;
            // [0..3] 核内距，[4..5] 边界，[6..7] 地壳组合，[8] 上盘，[9..15] 衰减后的形变强度。
            const kind = conv > .05 ? 1 : conv < -.05 ? 2 : 3;
            const upper = own || (!oth && plate[i] > plate[o]);
            const scaleKm = kind === 1 ? 430 : 280;
            const attenuation = Math.exp(-d * D2RPl * cfg.radius / scaleKm);
            const rate = kind === 3 ? bShear[b] : Math.abs(conv);
            const intensity = Math.round(127 * attenuation * (.38 + .62 * Math.min(1, rate / .85)));
            tectonicPl[i] |= kind << 4 | (1 + Number(own) + Number(oth)) << 6 | Number(upper) << 8 | intensity << 9;
            let u = 0;
            if (conv > 0.05) {
                const S = Math.min(1.6, conv / 0.9);
                if (own && oth)
                    u = S * (4000 * bump(d, 0.6, 3.0) + 1500 * bump(d, 4, 6));
                else if (own && !oth)
                    u = S * (3900 * bump(d, 1.6, 2.2) - 600 * bump(d, 0, 0.6));
                else if (!own && oth)
                    u = -S * 3600 * bump(d, 0, 1.1);
                else
                    u = plate[i] > plate[o] ? S * (3700 * bump(d, 1.5, 1.0) - 1200 * bump(d, 0, 0.5)) : -S * 3800 * bump(d, 0, 0.9);
                if (i === b && ((own && !oth) || (!own && !oth && plate[i] > plate[o])) && rndPl() < 0.08)
                    volcanoes.push(i);
            }
            else if (conv < -0.05) {
                const S = Math.min(1.6, -conv / 0.9);
                if (own)
                    u = S * (-1000 * bump(d, 0, 1.2) + 450 * bump(d, 1.8, 1.0));
                else
                    u = S * 1900 * bump(d, 0, 4.5);
            }
            else {
                u = bShear[b] * 380 * bump(d, 0, 1.0) * (fbm3Pl(nF, a[0] * 6, a[1] * 6, a[2] * 6, 2) > 0 ? 1 : -0.6);
            }
            uplift[i] = u * mScale;
        }
        if (importedElev)
            // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
            return plateData();
