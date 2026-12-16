        // ---------- 蛮族与羁縻 ----------
        // 称谓取自文化库：t.nomad（游牧部族）、t.tribe（部落）、t.jimi（羁縻制度）；库里没有时用通用称谓
        const TT = (lib: any, key: string, def: any) => (lib && lib.t && Array.isArray(lib.t[key]) && lib.t[key].length ? lib.t[key] : def);
        const pickT = (a: any) => a[Math.floor(nr() * a.length)];
        const rootName = (lib: any) => {
            const C = lib.c && lib.c.roots && lib.c.roots.length ? lib.c : G.CultureExt.autoComposition(lib);
            for (let t = 0; t < 40; t++) {
                const w = t % 2 ? pickT(C.roots) + pickT(C.roots) : (C.prefixes && C.prefixes.length ? pickT(C.prefixes) : '') + pickT(C.roots);
                if (w.length >= 2 && w.length <= 4 && !usedNames.has(w)) {
                    usedNames.add(w);
                    return w;
                }
            }
            return pickT(C.roots) + pickT(C.roots);
        };
        const groupInfo = (lab: any, keep?: any) => {
            const info = new Map();
            for (let i = 0; i < N; i++) {
                const g = lab[i];
                if (!g || (keep && !keep(i, g)))
                    continue;
                let o = info.get(g);
                if (!o) {
                    o = { n: 0, pop: 0, sx: 0, sy: 0, x0: i % WSoc, best: i, steppe: 0, desert: 0, forest: 0, coast: 0, high: 0, cells: [] };
                    info.set(g, o);
                }
                const y = (i / WSoc) | 0;
                let x = i - y * WSoc;
                if (x - o.x0 > WSoc / 2)
                    x -= WSoc;
                if (o.x0 - x > WSoc / 2)
                    x += WSoc;
                o.n++;
                o.pop += weight[i];
                o.sx += x;
                o.sy += y;
                o.cells.push(i);
                if (weight[i] > weight[o.best])
                    o.best = i;
                const b = biome[i], kk = kop[i];
                if (kk === 5 || kk === 6 || b === 3)
                    o.steppe++;
                else if (b === 7 || b === 8)
                    o.desert++;
                if (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13)
                    o.forest++;
                if (oceanCoast[i])
                    o.coast++;
                if (eN[i] > 0.4)
                    o.high++;
            }
            return info;
        };
        const centreOf = (o: any) => ({ x: ((((o.sx / o.n) % WSoc) + WSoc) % WSoc + 0.5) * 2, y: (o.sy / o.n + 0.5) * 2 });
        // 1) 蛮族：无主的可居土地（含无路可达而被剥离的远方）。草原荒漠 → 游牧；森林 → 部落；山地、海岸各有其称
        const tribe = new Int16Array(N).fill(-1), tribes = [];
        {
            const valid = new Uint8Array(N), fCells = [];
            for (let i = 0; i < N; i++)
                if (stateSoc[i] < 0 && land[i] && !ice[i] && (frontier[i] || hab[i] > 0.12) && biome[i] !== 0) {
                    valid[i] = 1;
                    fCells.push(i);
                }
            const want = Math.max(6, Math.min(60, Math.round(fCells.length / 350))), fsp = Math.max(8, Math.sqrt(fCells.length / want) * 0.85);
            fCells.sort((a, b) => (weight[b] - weight[a]) || (hab[b] - hab[a]));
            const fseeds = spacedSelect(fCells, want, fsp, []).map((c: any) => ({ cell: c, strength: 1 }));
            const lab = fseeds.length ? territory(fseeds, { valid, friction: civFriction, trans: phys }).labels : new Int32Array(N);
            for (const [, o] of groupInfo(lab)) {
                if (o.n < 25)
                    continue;
                const live = o.steppe + 0.4 * o.desert > o.n * 0.45 ? 'pastoral' : o.high > o.n * 0.4 ? 'highland' : o.forest > o.n * 0.35 ? 'forest' : o.coast > o.n * 0.2 ? 'maritime' : 'foraging';
                const lib = libAt(o.best);
                const suf = live === 'pastoral' ? TT(lib, 'nomad', ['部', '部落', '汗帐']) : TT(lib, 'tribe', ['部落', '部', '氏族']);
                const name = rootName(lib) + pickT(suf), c = centreOf(o);
                const id = tribes.length;
                tribes.push({ name, livelihood: live, pop: Math.round(o.pop * popTotal), x: c.x, y: c.y, size: o.n, claimedBy: claimed[o.best] });
                for (const i of o.cells)
                    tribe[i] = id;
            }
        }
        // 2) 羁縻：国内实际治理薄弱的大片地区，由土官、旗、边区等自治；名号 = 当地名 + 本国文化库的羁縻称谓
        const jimi = new Int16Array(N).fill(-1), jimis = [];
        {
            const weak = new Uint8Array(N), wcells = [];
            for (let i = 0; i < N; i++)
                if (stateSoc[i] >= 0 && land[i] && !ice[i] && gov[i] < 0.34 * 255) {
                    weak[i] = 1;
                    wcells.push(i);
                }
            const comp = new Int32Array(N), seeds: any[] = [];
            for (const s0 of wcells) {
                if (comp[s0])
                    continue;
                const list = [s0];
                comp[s0] = 1;
                for (let h = 0; h < list.length; h++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[list[h] * 8 + d];
                        if (j >= 0 && weak[j] && !comp[j] && stateSoc[j] === stateSoc[s0]) {
                            comp[j] = 1;
                            list.push(j);
                        }
                    }
                if (list.length < 40)
                    continue;
                const k = Math.max(1, Math.min(3, Math.round(list.length / 220)));
                list.sort((a, b) => weight[b] - weight[a]);
                for (const c of spacedSelect(list, k, Math.max(4, Math.sqrt(list.length / k) * 0.8), []))
                    seeds.push({ cell: c, strength: 1 });
            }
            const lab = seeds.length ? territory(seeds, { valid: weak, friction: stateFr, trans: stateTrans }).labels : new Int32Array(N);
            for (const [g, o] of groupInfo(lab, (i: any, g2: any) => stateSoc[i] === stateSoc[seeds[g2 - 1].cell])) {
                if (o.n < 20)
                    continue;
                const st = stateSoc[seeds[g - 1].cell];
                if (jimis.filter(q => q.country === st).length >= 4)
                    continue;
                const klib = libAt(finalCores[st].s.cell);
                const title = pickT(TT(klib, 'jimi', ['羁縻州', '土司', '自治领'])), name = rootName(libAt(o.best)) + title, c = centreOf(o);
                const id = jimis.length;
                jimis.push({ name, title, country: st, pop: Math.round(o.pop * popTotal), x: c.x, y: c.y, size: o.n });
                for (const i of o.cells)
                    jimi[i] = id;
            }
        }
        // 山脊线：沿山体主轴分段，每段取高处（按超出基准高度的平方加权）的重心，平滑后作为山名的排字路径（全分辨率坐标）
        const ridgeOf = (cells: any, th: number, base: number) => {
            const ca = Math.cos(th), sa = Math.sin(th);
            let mx = 0, my = 0;
            for (const c of cells) {
                mx += c[0];
                my += c[1];
            }
            mx /= cells.length;
            my /= cells.length;
            let t0 = 1e9, t1 = -1e9;
            const ts = cells.map((c: any) => { const t = (c[0] - mx) * ca + (c[1] - my) * sa; if (t < t0)
                t0 = t; if (t > t1)
                t1 = t; return t; });
            const L = t1 - t0;
            if (L < 4)
                return undefined;
            const nb = Math.max(3, Math.min(24, Math.round(L / 2.5))), bins = Array.from({ length: nb }, () => [0, 0, 0, 0]);
            cells.forEach((c: any, k: number) => { const b = Math.min(nb - 1, Math.floor((ts[k] - t0) / L * nb)), w = Math.pow(Math.max(1, c[2] - base), 2); const o = bins[b]; o[0] += c[0] * w; o[1] += c[1] * w; o[2] += w; o[3]++; });
            let P = bins.filter(o => o[3] >= 2 && o[2] > 0).map(o => [o[0] / o[2], o[1] / o[2]]);
            if (P.length < 3)
                return undefined;
            for (let it = 0; it < 3; it++)
                P = P.map((p, k) => k === 0 || k === P.length - 1 ? p : [(P[k - 1][0] + 2 * p[0] + P[k + 1][0]) / 4, (P[k - 1][1] + 2 * p[1] + P[k + 1][1]) / 4]);
            const out = [];
            for (const [x, y] of P)
                out.push(Math.round((x + 0.5) * 20) / 10, Math.round((y + 0.5) * 20) / 10);
            return out;
        };
        // 自然地名：山脉/高原、海、河、湖、大陆/岛
        const labelsSoc: any[] = [];
        // 山名分级：词库里的山名混着“××山 / ××峰 / ××山脉”，按所注对象统一结尾——山脉一律“××山脉”，山峰一律是一座山或一座峰
        const rangeName = (n: string) => /(山脉|山系)$/.test(n) ? n : /[^火雪]山$/.test(n) ? n + '脉' : n.replace(/(火山|雪山|山地|群山|岭|峰|岳|嶂|峦)$/, '') + '山脉';
        const peakName = (n: string) => /(山脉|山地|群山|山系|岭|嶂|峦)$/.test(n) ? n.replace(/(山脉|山地|群山|山系|岭|嶂|峦)$/, '') + '峰' : /(山|峰|岳|雪山)$/.test(n) ? n : n + '峰';
        {
            const mt = new Int32Array(N);
            let id = 0;
            for (let s0 = 0; s0 < N; s0++) {
                if (mt[s0] || !land[s0] || e[s0] < 1500)
                    continue;
                id++;
                const comp = [s0];
                mt[s0] = id;
                for (let h = 0; h < comp.length; h++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[comp[h] * 8 + d];
                        if (j >= 0 && !mt[j] && land[j] && e[j] >= 1500) {
                            mt[j] = id;
                            comp.push(j);
                        }
                    }
                if (comp.length < 40)
                    continue;
                const y0 = (comp[0] / WSoc) | 0, x0 = comp[0] - y0 * WSoc;
                let sx = 0, sy = 0, se = 0, best = comp[0];
                const pts = comp.map(i => { const y = (i / WSoc) | 0; let x = i - y * WSoc; if (x - x0 > WSoc / 2)
                    x -= WSoc; if (x0 - x > WSoc / 2)
                    x += WSoc; if (e[i] > e[best])
                    best = i; se += e[i]; sx += x; sy += y; return [x, y]; });
                const mx = sx / comp.length, my = sy / comp.length;
                let cxx = 0, cyy = 0, cxy = 0;
                for (const [x, y] of pts) {
                    cxx += (x - mx) ** 2;
                    cyy += (y - my) ** 2;
                    cxy += (x - mx) * (y - my);
                }
                const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), l1 = (cxx + cyy) / 2 + Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy), l2 = (cxx + cyy) / 2 - Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy);
                const plateau = se / comp.length > 2700 && Math.sqrt(l1 / Math.max(1, l2)) < 2.2;
                const cx = ((Math.round(mx) % WSoc) + WSoc) % WSoc, cy = Math.round(my), lib = libAt(cy * WSoc + cx);
                let name = drawSoc(lib, 'mountains');
                if (plateau)
                    name = name.replace(/(山脉|山地|群山|山系|山|岭|峰|岳)$/, '') + '高原';
                else
                    name = rangeName(name); // 整条山脉统一叫“××山脉”，具体的山、岭、峰留给放大后的山峰与支脉
                const [px, py] = toFull(best);
                labelsSoc.push({ type: plateau ? 'plateau' : 'range', name, x: (mx + 0.5) * 2, y: (my + 0.5) * 2, angle: th, len: Math.sqrt(l1 / comp.length) * 8, size: comp.length, peak: Math.round(e[best]), px, py, ridge: plateau ? undefined : ridgeOf(comp.map((i, k) => [pts[k][0], pts[k][1], e[i]]), th, 1500) });
            }
        }
        {
            const cand = [];
            for (let i = 0; i < N; i++)
                if (sea[i] && dCoast[i] > 6)
                    cand.push(i);
            cand.sort((a, b) => dCoast[b] - dCoast[a]);
            const seas: any[] = [];
            for (const i of cand) {
                if (seas.length >= 10)
                    break;
                if (seas.every(s => gcKm(s, i) > R * 0.8))
                    seas.push(i);
            }
            const bays = [];
            for (const i of cand) {
                if (bays.length >= 16)
                    break;
                if (dCoast[i] > 30 || dCoast[i] < 7)
                    continue;
                if (seas.concat(bays).every(s => gcKm(s, i) > R * 0.3))
                    bays.push(i);
            }
            const nearLib = (i: number) => { const y = (i / WSoc) | 0, x = i - y * WSoc; for (let r = 2; r < 90; r += 3)
                for (let k = 0; k < 16; k++) {
                    const a = k / 16 * 2 * Math.PI, xx = ((x + Math.round(Math.cos(a) * r)) % WSoc + WSoc) % WSoc, yy = y + Math.round(Math.sin(a) * r);
                    if (yy < 0 || yy >= HSoc)
                        continue;
                    const j = yy * WSoc + xx;
                    if (land[j] && civ[j] > 0)
                        return libAt(j);
                } return LIBS[0]; };
            const rank = seas.slice().sort((a, b) => dCoast[b] - dCoast[a]);
            seas.forEach(i => { const big = dCoast[i] * cellKm > 1300 && rank.indexOf(i) < 5; const [x, y] = toFull(i); let n = drawSoc(nearLib(i), 'seas'); if (big)
                n = n.replace(/(海峡|海湾|海|湾|峡)$/, '') + '洋'; labelsSoc.push({ type: big ? 'ocean' : 'sea', name: n, x, y }); });
            bays.forEach(i => { const [x, y] = toFull(i); labelsSoc.push({ type: 'sea', name: drawSoc(nearLib(i), 'seas'), x, y }); });
        }
        {
            const comp = components(land);
            const info = new Map();
            let tl = 0;
            for (let i = 0; i < N; i++)
                if (comp[i]) {
                    tl++;
                    let o = info.get(comp[i]);
                    if (!o) {
                        o = { n: 0, best: i, ice: 0 };
                        info.set(comp[i], o);
                    }
                    o.n++;
                    if (dCoast[i] > dCoast[o.best])
                        o.best = i;
                    if (ice[i])
                        o.ice++;
                }
            for (const [, o] of info) {
                const fr = o.n / tl;
                if (fr < 0.0025)
                    continue;
                const [x, y] = toFull(o.best);
                const lib = libAt(o.best);
                const big = fr > 0.04;
                let n = drawSoc(lib, 'regions').replace(/(地区|平原)$/, '');
                n += big ? (nr() < 0.5 ? '大陆' : '洲') : '岛';
                labelsSoc.push({ type: big ? 'continent' : 'island', name: n, x, y, frac: fr, polar: o.ice / o.n > 0.6 });
            }
        }
