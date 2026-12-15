        // ---- 地貌名称（参照原版 names.py / landforms.py）：高原、平原、盆地、半岛、海湾、雪山、山峰 ----
        {
            const ring = (i: number, k: number) => NB[i * 8 + k];
            const comps = (mask: any, minSize: number) => {
                const lab = new Int32Array(N), out: any[] = [];
                let id = 0;
                for (let s0 = 0; s0 < N; s0++) {
                    if (!mask[s0] || lab[s0])
                        continue;
                    id++;
                    const c = [s0];
                    lab[s0] = id;
                    for (let h = 0; h < c.length; h++)
                        for (let k = 0; k < 8; k += 2) {
                            const j = ring(c[h], k);
                            if (j >= 0 && mask[j] && !lab[j]) {
                                lab[j] = id;
                                c.push(j);
                            }
                        }
                    if (c.length >= minSize)
                        out.push(c);
                }
                return out;
            };
            // 组件内离边缘最远处作注记锚点
            const anchorOf = (c: any) => {
                const set = new Set(c), dd = new Map(), q: any[] = [];
                for (const i of c) {
                    for (let k = 0; k < 8; k += 2) {
                        const j = ring(i, k);
                        if (j < 0 || !set.has(j)) {
                            dd.set(i, 0);
                            q.push(i);
                            break;
                        }
                    }
                }
                for (let h = 0; h < q.length; h++) {
                    const i = q[h];
                    for (let k = 0; k < 8; k += 2) {
                        const j = ring(i, k);
                        if (j >= 0 && set.has(j) && !dd.has(j)) {
                            dd.set(j, dd.get(i) + 1);
                            q.push(j);
                        }
                    }
                }
                let best = c[0], bv = -1;
                for (const i of c) {
                    const v = dd.get(i) || 0;
                    if (v > bv) {
                        bv = v;
                        best = i;
                    }
                }
                return [best, bv];
            };
            const TAIL = /(群岛|半岛|地区|平原|高原|盆地|草原|山地|低地|河谷|谷地|台地|丘陵|海岸|沙漠|荒漠|湿地|岛|口|州|郡)$/;
            const base = (lib: any, key: string, re: RegExp) => { let n = drawSoc(lib, key); for (let t = 0; t < 3; t++)
                n = n.replace(re, '').replace(TAIL, ''); return n || drawSoc(lib, key); };
            // 局地起伏（5×5）与大尺度地形位置（17×17 均值）
            const relief = new Float32Array(N), tpi = new Float32Array(N);
            for (let y = 0; y < HSoc; y++)
                for (let x = 0; x < WSoc; x++) {
                    const i = y * WSoc + x;
                    if (!land[i])
                        continue;
                    let hi = -1e9, lo = 1e9, sum = 0, n = 0;
                    for (let dy = -8; dy <= 8; dy += 2) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= HSoc)
                            continue;
                        for (let dx = -8; dx <= 8; dx += 2) {
                            const j = yy * WSoc + ((x + dx) % WSoc + WSoc) % WSoc;
                            if (!land[j])
                                continue;
                            sum += e[j];
                            n++;
                            if (Math.abs(dy) <= 2 && Math.abs(dx) <= 2) {
                                if (e[j] > hi)
                                    hi = e[j];
                                if (e[j] < lo)
                                    lo = e[j];
                            }
                        }
                    }
                    relief[i] = hi > lo ? hi - lo : 0;
                    tpi[i] = n ? e[i] - sum / n : 0;
                }
            const kind = new Uint8Array(N); // 1 平原 2 高原 3 盆地
            for (let y = 0; y < HSoc; y++)
                for (let x = 0; x < WSoc; x++) {
                    const i = y * WSoc + x;
                    if (!land[i] || ice[i])
                        continue;
                    const h = e[i];
                    // 盆地：四周八个方向中至少六个方向在 14 格内抬升 400 m 以上，本身起伏不大
                    let up = 0;
                    if (relief[i] < 260 && h < 1800)
                        for (let k = 0; k < 8; k++) {
                            const dx = [1, 1, 0, -1, -1, -1, 0, 1][k], dy = [0, 1, 1, 1, 0, -1, -1, -1][k];
                            let m = -1e9;
                            for (let r = 3; r <= 14; r++) {
                                const yy = y + dy * r;
                                if (yy < 0 || yy >= HSoc)
                                    break;
                                const j = yy * WSoc + ((x + dx * r) % WSoc + WSoc) % WSoc;
                                if (!land[j]) {
                                    m = -1e9;
                                    break;
                                }
                                if (e[j] > m)
                                    m = e[j];
                            }
                            if (m > h + 400)
                                up++;
                        }
                    if (up >= 6 && tpi[i] < -120)
                        kind[i] = 3;
                    else if (h >= 800 && relief[i] < 380 && tpi[i] >= 100)
                        kind[i] = 2;
                    else if (h < 260 && relief[i] < 140)
                        kind[i] = 1;
                }
            const areaFeat = (k: number, minSize: number, limit: number, type: string, suffix: string) => {
                const cs = comps(kind.map(v => v === k ? 1 : 0), minSize).sort((a, b) => b.length - a.length).slice(0, limit);
                for (const c of cs) {
                    const [a, d] = anchorOf(c);
                    const [x, y] = toFull(a);
                    labelsSoc.push({ type, name: base(libAt(a), 'regions', /(地区|平原|高原|盆地|草原|山地)$/) + suffix, x, y, size: c.length, depth: d });
                }
            };
            areaFeat(3, 18, 10, 'basin', '盆地');
            areaFeat(2, 22, 12, 'plateau', '高原');
            areaFeat(1, 50, 14, 'plain', '平原');
            // 半岛：开运算去掉窄于约 2×5 格的陆地突出部，留下与大陆相连的部分
            {
                const R = 5, core = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    core[i] = land[i] && dCoast[i] >= R ? 1 : 0;
                const dc = bfsDist((i: number) => core[i], () => true), opened = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    opened[i] = land[i] && dc[i] <= R ? 1 : 0;
                const pen = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    pen[i] = land[i] && !opened[i] && !ice[i] ? 1 : 0;
                const cs = comps(pen, 14).filter((c: any) => c.some((i: number) => { for (let k = 0; k < 8; k += 2) {
                    const j = ring(i, k);
                    if (j >= 0 && opened[j])
                        return true;
                } return false; })).sort((a, b) => b.length - a.length).slice(0, 14);
                for (const c of cs) {
                    const [a] = anchorOf(c);
                    const [x, y] = toFull(a);
                    labelsSoc.push({ type: 'peninsula', name: base(libAt(a), 'regions', /(地区|平原|高原|盆地|草原|山地|半岛)$/) + '半岛', x, y, size: c.length });
                }
            }
            // 海湾：三面环陆的近岸海域
            {
                const bay = new Uint8Array(N);
                for (let y = 0; y < HSoc; y++)
                    for (let x = 0; x < WSoc; x++) {
                        const i = y * WSoc + x;
                        if (!sea[i] || dCoast[i] > 9)
                            continue;
                        let l = 0, n = 0;
                        for (let dy = -9; dy <= 9; dy += 3) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= HSoc)
                                continue;
                            for (let dx = -9; dx <= 9; dx += 3) {
                                if (dx * dx + dy * dy > 81)
                                    continue;
                                n++;
                                if (land[yy * WSoc + ((x + dx) % WSoc + WSoc) % WSoc])
                                    l++;
                            }
                        }
                        if (l / n >= 0.5)
                            bay[i] = 1;
                    }
                const cs = comps(bay, 10).sort((a, b) => b.length - a.length).slice(0, 16);
                for (const c of cs) {
                    const [a] = anchorOf(c);
                    let lc = a;
                    for (let r = 1; r < 12 && !(land[lc] && civ[lc]); r++) {
                        const y = (a / WSoc) | 0, x = a - y * WSoc;
                        for (let k = 0; k < 16; k++) {
                            const j = Math.min(HSoc - 1, Math.max(0, y + Math.round(Math.sin(k / 16 * 6.283) * r))) * WSoc + ((x + Math.round(Math.cos(k / 16 * 6.283) * r)) % WSoc + WSoc) % WSoc;
                            if (land[j] && civ[j]) {
                                lc = j;
                                break;
                            }
                        }
                    }
                    const [x, y] = toFull(a);
                    labelsSoc.push({ type: 'bay', name: base(libAt(lc), 'seas', /(海峡|海湾|海|湾|峡|洋)$/) + '湾', x, y, size: c.length });
                }
            }
            // 雪山：山脉中有常年积雪的高峰（不含极地冰盖）
            // 山峰：全分辨率严格局部极大、局地相对高度 ≥ 150 m，同一陆块内间距 ≥ 250 km（原版 representative_summits）
            {
                const FWd = PSoc.W, FH = PSoc.H, sel = terrainPeaks;
                const snowy: any[] = [];
                sel.forEach((p: any, rank: number) => {
                    const ci = Math.min(HSoc - 1, (p[2] / 2) | 0) * WSoc + Math.min(WSoc - 1, (p[1] / 2) | 0), lib = libAt(ci), fi = p[2] * FWd + p[1];
                    const permSnow = Cl.snow[fi] === 2 && Math.abs(90 - p[2] / FH * 180) < 62;
                    let name = peakName(drawSoc(lib, 'mountains', '山'));
                    if (permSnow && snowy.length < 18 && p[0] > 3000) {
                        name = name.replace(/(山脉|火山|雪山|山|岭|峰)$/, '') + '雪山';
                        snowy.push(rank);
                    }
                    labelsSoc.push({ type: permSnow && /雪山$/.test(name) ? 'snow' : 'peak', name, x: p[1] + 0.5, y: p[2] + 0.5, h: Math.round(p[0]), rank });
                });
            }
        }
