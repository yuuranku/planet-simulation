declare const progressPl: any;
declare const outlinePl: any;
declare const importedElev: any;
        // ---------- 2. 大陆地壳 ----------
        progressPl('大陆核心', 0.08);
        const [kMin, kMax] = cfg.cores;
        const K = kMin + ((rndPl() * (kMax - kMin + 1)) | 0);
        const spread = cfg.coreSpread;
        const c0lat = -15 + rndPl() * 40, c0lon = -180 + rndPl() * 360;
        const c0: [number, number, number] = fromLatLon(c0lat, c0lon);
        const polar: Record<string, any> = { N: cfg.northPole, S: cfg.southPole };
        for (const k of ['N', 'S'])
            if (polar[k] === 'random')
                polar[k] = ['land', 'ocean', 'separate'][(rndPl() * 3) | 0];
        const latLimit = (la: number) => {
            if (la > 0 && polar['N'] === 'separate')
                return la < 46;
            if (la < 0 && polar['S'] === 'separate')
                return la > -46;
            return Math.abs(la) < 62;
        };
        const coresPl: any[] = [];
        const newWorldPl = cfg.newWorld === 'random' ? rndPl() < 0.5 : !!cfg.newWorld;
        const nNew = newWorldPl ? (K >= 6 ? 2 : 1) : 0;
        const oldSpread = newWorldPl ? Math.min(spread, 75) : spread;
        for (let k = 0; k < K; k++) {
            const isNew = k >= K - nNew;
            let c = null;
            for (let t = 0; t < 400; t++) {
                let la: number, lo: number;
                if (isNew) {
                    la = -35 + rndPl() * 70;
                    lo = c0lon + 180 + (rndPl() - 0.5) * 70;
                }
                else {
                    la = c0lat + (rndPl() - 0.5) * 2 * oldSpread * 0.75;
                    lo = c0lon + (rndPl() - 0.5) * 2 * oldSpread;
                }
                if (!latLimit(la))
                    continue;
                const v: [number, number, number] = fromLatLon(la, lo);
                if (!isNew && ang(...v, ...c0) > oldSpread)
                    continue;
                let ok = true;
                for (const o of coresPl)
                    if (ang(...v, ...(o.c as [number, number, number])) < 13 + 6 / Math.sqrt(K)) {
                        ok = false;
                        break;
                    }
                if (ok || t > 380) {
                    c = v;
                    break;
                }
            }
            coresPl.push({ c, isNew, share: 0.4 + rndPl() * (isNew ? 1.6 : 1.2) });
        }
        // 极地大陆
        const polarArea: Record<string, number> = { N: 0, S: 0 };
        for (const k of ['N', 'S'])
            if (polar[k] === 'land' || polar[k] === 'separate') {
                const custom = cfg.polarArea && cfg.polarArea[k]; // 原版：留空时按种子在 2–5% 之间浮动
                polarArea[k] = custom ? custom / 100 : 0.02 + 0.03 * rndPl();
                coresPl.push({ c: fromLatLon(k === 'N' ? 90 : -90, 0), isNew: false, polar: k, fixedArea: polarArea[k] });
            }
        // 大陆结构（第 11 题）：核心按距离与聚合度并成若干“大陆组”，不同组之间留出海峡/大洋，使大陆数量随题目变化
        {
            const pMerge = [0.75, 0.3, 0.1][cfg.structIdx ?? (cfg.coreSpread <= 62 ? 0 : cfg.coreSpread >= 160 ? 2 : 1)];
            coresPl.forEach((c, k) => c.group = k);
            const root = (k: number) => { while (coresPl[k].group !== k)
                k = coresPl[k].group; return k; };
            for (let i = 0; i < coresPl.length; i++)
                for (let j = i + 1; j < coresPl.length; j++) {
                    const a = coresPl[i], b = coresPl[j];
                    if (a.polar || b.polar || a.isNew !== b.isNew)
                        continue;
                    if (ang(...(a.c as [number, number, number]), ...(b.c as [number, number, number])) < 32 && rndPl() < pMerge)
                        coresPl[root(j)].group = root(i);
                }
            coresPl.forEach((c, k) => c.group = root(k));
        }
        // 附属陆块（第 11 题 C 更多）：中等大小的微大陆，独立成组
        {
            const nFrag = [1, 3, 8][cfg.structIdx ?? 1];
            for (let f = 0; f < nFrag; f++) {
                if (!coresPl.length) break;
                const base = coresPl[(rndPl() * coresPl.length) | 0];
                if (!base || base.polar)
                    continue;
                for (let t = 0; t < 60; t++) {
                    const la = Math.max(-58, Math.min(58, (90 - Math.acos(Math.max(-1, Math.min(1, base.c[2]))) / D2RPl) + (rndPl() - 0.5) * 70)), lo = Math.atan2(base.c[1], base.c[0]) / D2RPl + (rndPl() - 0.5) * 80;
                    const v: [number, number, number] = fromLatLon(la, lo);
                    if (coresPl.some(o => ang(...v, ...(o.c as [number, number, number])) < 16))
                        continue;
                    coresPl.push({ c: v, isNew: base.isNew, share: 0.08 + rndPl() * 0.12, frag: true, group: 1000 + f });
                    break;
                }
            }
        }
        const shareSum = coresPl.reduce((s: number, c) => s + (c.fixedArea ? 0 : c.share), 0);
        const restArea = Math.max(0.08, cfg.land - polarArea['N'] - polarArea['S']);
        const safeShareSum = shareSum > 1e-9 ? shareSum : 1;
        for (const c of coresPl) {
            const rawA = c.fixedArea || restArea * c.share / safeShareSum * 1.32;
            const a = Math.min(0.9999, Math.max(1e-4, rawA));
            c.r = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * a))) / D2RPl; // 球冠半径（度）
        }
        const coastAmp = [0.3, 0.36, 0.42][cfg.coast];
        const chanDepth = 0.85, chanW = [0.1, 0.16, 0.22][cfg.structIdx ?? 1];
        // 破碎陆缘：小陆块和部分低纬大陆核心降为浅海陆架，保留厚实的大陆腹地。
        // 单独取随机序列，切换裂解强度不挪动已有陆核和岛链。
        const archipelago = V2 && !outlinePl && !importedElev && cfg.coast === 2;
        const riftNoise = archipelago ? simplex3Pl(cfg.seed + 82) : null;
        const shelves = new Set<number>();
        if (archipelago) {
            const draw = mulberry32Pl(cfg.seed + 822);
            const candidates = coresPl.slice(0, K).map((core, index) => ({
                index, score: Math.abs(core.c[2]) * 0.6 + draw() * 0.65 + core.share * 0.25
            })).sort((a, b) => a.score - b.score);
            const count = Math.round(K * [0.2, 0.38, 0.68][cfg.structIdx ?? 1]);
            for (const c of candidates.slice(0, count))
                shelves.add(c.index);
            coresPl.forEach((core, index) => { if (core.frag) shelves.add(index); });
        }
        // 岛链 / 群岛：A 完整陆缘少量，B 均衡，C 破碎陆缘丰富。近岸群岛沿陆缘排列，远洋岛弧沿弧线排列
        const islets: any[] = [];
        {
            const nCl = [3, 12, 36][cfg.coast];
            const nearCore = () => coresPl[(rndPl() * coresPl.length) | 0];
            for (let cI = 0; cI < nCl; cI++) {
                const base = nearCore();
                if (!base || base.polar)
                    continue;
                const oceanic = rndPl() < 0.35;
                const off = oceanic ? base.r + 8 + rndPl() * 18 : base.r * (0.85 + rndPl() * 0.35) + 1;
                const az = rndPl() * Math.PI * 2, blat = 90 - Math.acos(Math.max(-1, Math.min(1, base.c[2]))) / D2RPl, blon = Math.atan2(base.c[1], base.c[0]) / D2RPl;
                const la = blat + Math.cos(az) * off, lo = blon + Math.sin(az) * off / Math.max(0.3, Math.cos(blat * D2RPl));
                if (Math.abs(la) > 66)
                    continue;
                const n = 3 + ((rndPl() * (oceanic ? 9 : 7)) | 0), dir = rndPl() * Math.PI * 2, curve = (rndPl() - 0.5) * 0.25;
                // 岛弧中段隆起成主岛，向两端过渡为小岛。间距随岛径增大，保留岛间水道。
                const arc = archipelago && Math.abs(la) < 58 && (oceanic || base.frag);
                let a = dir, y = la, x = lo;
                for (let k = 0; k < n; k++) {
                    const scale = arc ? 1.15 + 3.1 * Math.sin(Math.PI * k / (n - 1)) ** 2 : 1;
                    const r = ((oceanic ? 0.18 : 0.22) + rndPl() * rndPl() * (oceanic ? 0.7 : 1.1)) * scale;
                    if (V2) {
                        // 地形 v2：岛屿按成因分型，长轴大致顺着岛链（岛弧、海岭的走向），长短轴、分叶与高度各不相同
                        const q = rndPl(), tropic = Math.abs(y) < 24;
                        const type = oceanic ? (tropic && q < 0.22 ? 'low' : q < 0.62 ? 'volcanic' : 'ridge') : (q < 0.42 ? 'fragment' : q < 0.78 ? 'ridge' : 'low');
                        const el = type === 'volcanic' ? 1 + rndPl() * 0.7 : type === 'ridge' ? 1.6 + rndPl() * 1.8 : 1.2 + rndPl() * 1.4;
                        const h = type === 'volcanic' ? 900 + rndPl() * 2000 : type === 'ridge' ? 500 + rndPl() * 1300 : type === 'fragment' ? 260 + rndPl() * 700 : 25 + rndPl() * 90;
                        const lobes = type === 'volcanic' ? 1 + (rndPl() < 0.3 ? 1 : 0) : 1 + ((rndPl() * 3) | 0);
                        // 岛链方位从北量起，岛体长轴从东量起。
                        const axis = (archipelago ? Math.PI / 2 - a : a) + (rndPl() - 0.5) * 0.9;
                        islets.push({ lat: Math.max(-70, Math.min(70, y)), lon: x, r: type === 'low' ? r * 0.75 : r, h, type, el, lobes, axis, ph: rndPl() * 1000 });
                    }
                    else
                        islets.push({ lat: Math.max(-70, Math.min(70, y)), lon: x, r, h: 900 + rndPl() * 1600 });
                    const st = (arc ? 2.35 : 2) * r + 0.5 + rndPl() * 1.4;
                    y += Math.cos(a) * st;
                    x += Math.sin(a) * st / Math.max(0.3, Math.cos(y * D2RPl));
                    a += curve + (rndPl() - 0.5) * 0.4;
                }
            }
        }
        const crust = new Float32Array(cNPl), coreOf = new Uint8Array(cNPl);
        // 低四位记录到形变陆核边缘的归一化内距。coreOf 在大洋也有值，不能用作大陆判据。
        const tectonicPl = new Uint16Array(cNPl);
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                const px = CPl.cosLat[y] * CPl.cosLon[x], py = CPl.cosLat[y] * CPl.sinLon[x], pz = CPl.sinLat[y];
                let best = -9, bk = 0;
                const sc = new Float32Array(coresPl.length);
                for (let k = 0; k < coresPl.length; k++) {
                    const c = coresPl[k];
                    const s = (c.r - ang(qx[i], qy[i], qz[i], ...(c.c as [number, number, number]))) / c.r;
                    sc[k] = s;
                    if (s > best) {
                        best = s;
                        bk = k;
                    }
                }
                let second = -9;
                for (let k = 0; k < coresPl.length; k++)
                    if (coresPl[k].group !== coresPl[bk].group && sc[k] > second)
                        second = sc[k];
                let v = best + coastAmp * fbm3Pl(nD, px * 2.6, py * 2.6, pz * 2.6, 6, 2.1, 0.55);
                // 不同大陆组之间的海峡：两组影响接近处压低
                if (second > -0.8)
                    v -= chanDepth * (1 - smoothPl(0, chanW, best - second));
                // 岛链与群岛（第 12 题）
                if (cfg.coast === 2) {
                    const relief = fbm3Pl(nE, px * 8, py * 8, pz * 8, 3);
                    v += 0.16 * relief;
                    if (riftNoise && best > -0.85 && shelves.has(bk)) {
                        // 陆架由外向内平滑变浅。沿球面连续场的零线下切海峡，
                        // 低地淹没，较高的山脊仍可连成大岛，再参与全局海陆面积标定。
                        const shelf = smoothPl(-0.85, -0.08, best);
                        const rift = Math.abs(fbm3Pl(riftNoise, px * 4.1, py * 4.1, pz * 4.1, 2));
                        const strait = 1 - smoothPl(0.035, 0.24, rift);
                        v += shelf * (-0.77 * best + 0.34 * relief - 0.87 * strait);
                    }
                }
                // 极地海峡 / 极地海洋的界线用扭曲后的纬度并叠加起伏：弯曲、宽窄不一，不再沿纬线笔直切开
                // v2：再叠中、高频两层起伏，极地海岸在数百公里尺度上转折、生出半岛与海湾，不再顺纬线拉成长直边
                const la = Math.asin(Math.max(-1, Math.min(1, qz[i]))) / D2RPl + 7 * fbm3Pl(nF, px * 2.2, py * 2.2, pz * 2.2, 3) + 2.5 * fbm3Pl(nE, px * 6, py * 6, pz * 6, 2)
                    + (V2 ? 6 * fbm3Pl(nPw, px * 5.5, py * 5.5, pz * 5.5, 3) + 3 * fbm3Pl(nPw, px * 14 + 9.1, py * 14, pz * 14, 3) : 0);
                if (la > 0 && polar['N'] === 'ocean')
                    v -= 1.4 * smoothPl(58, 74, la);
                if (la < 0 && polar['S'] === 'ocean')
                    v -= 1.4 * smoothPl(58, 74, -la);
                if (la > 0 && polar['N'] === 'separate')
                    v -= 1.6 * bump(la, 60, 4 + 2.5 * (0.5 + 0.5 * fbm3Pl(nG, px * 3, py * 3, pz * 3, 2)));
                if (la < 0 && polar['S'] === 'separate')
                    v -= 1.6 * bump(-la, 60, 4 + 2.5 * (0.5 + 0.5 * fbm3Pl(nG, px * 3, py * 3, pz * 3, 2)));
                crust[i] = v; // 先存原始值，下面按面积标定
                coreOf[i] = bk;
                if (!importedElev && !outlinePl)
                    tectonicPl[i] = Math.round(Math.max(0, Math.min(1, best)) * 15);
            }
        // 陆壳面积标定：使大陆地壳（c ≥ 0.52 ⇔ v ≥ 0.008）的面积正好对应目标陆地占比。
        // 否则地壳不足时海平面会被压进大陆坡，整块大陆被抬高数千米，变成全球高原。
        {
            const vs: number[] = [], ws: number[] = [];
            let tot = 0;
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const w = CPl.cosLat[y];
                    vs.push(crust[y * cW + x]);
                    ws.push(w);
                    tot += w;
                }
            const ord = vs.map((_, k) => k).sort((a, b) => vs[b] - vs[a]);
            let acc = 0, vq = vs[ord[0]];
            for (const k of ord) {
                acc += ws[k];
                vq = vs[k];
                if (acc >= tot * cfg.land * 0.97)
                    break;
            }
            const shift = vq - 0.008;
            for (let i = 0; i < cNPl; i++)
                crust[i] = smoothPl(-0.3, 0.3, crust[i] - shift);
        }
        // 导入图的海陆决定假想构造中的大陆/洋壳；不借用随机大陆的地壳分类。
        if (importedElev)
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const fy = Math.min(HPl - 1, Math.floor((y + 0.5) * HPl / cH)), fx = Math.min(WPl - 1, Math.floor((x + 0.5) * WPl / cW));
                    crust[y * cW + x] = importedElev[fy * WPl + fx] > 0 ? 0.85 : 0.1;
                }
        // 绘制的大陆用实际距岸距离确定大陆架与陆壳，板块速度、边缘隆升和后续
        // 地势合成仍使用同一个程序生成流程。海岸线以原生格给出，小岛也不会丢失。
        if (outlinePl)
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const i = Math.floor((y + .5) * HPl / cH) * WPl + Math.floor((x + .5) * WPl / cW);
                    const t = smoothPl(0, WPl / 48, outlinePl.distance[i]);
                    crust[y * cW + x] = outlinePl.land[i] ? .52 + .48 * t : .48 * (1 - t);
                }
