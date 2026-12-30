        // ---- 岛屿与群岛名称：相距 ≤ 6 格的小岛归为同一群岛（≥ 3 岛称“群岛”），单独的岛按大小分级 ----
        {
            const comp = components(land), info = new Map();
            for (let i = 0; i < N; i++) {
                const k = comp[i];
                if (!k || ice[i])
                    continue;
                let o = info.get(k);
                if (!o) {
                    o = { n: 0, sx: 0, sy: 0, x0: i % WSoc, best: i };
                    info.set(k, o);
                }
                o.n++;
                let x = i % WSoc;
                if (x - o.x0 > WSoc / 2)
                    x -= WSoc;
                if (o.x0 - x > WSoc / 2)
                    x += WSoc;
                o.sx += x;
                o.sy += (i / WSoc) | 0;
                if (dCoast[i] > dCoast[o.best])
                    o.best = i;
            }
            const isl = [...info.values()].filter((o) => o.n >= 1 && o.n < 1500).map((o: any) => ({ ...o, cx: o.sx / o.n, cy: o.sy / o.n, g: -1 }));
            let ng = 0;
            for (const a of isl) {
                if (a.g >= 0)
                    continue;
                a.g = ng;
                const st = [a];
                while (st.length) {
                    const u = st.pop();
                    for (const b of isl) {
                        if (b.g >= 0)
                            continue;
                        let dx = Math.abs(b.cx - u.cx);
                        dx = Math.min(dx, WSoc - dx);
                        if (Math.hypot(dx, b.cy - u.cy) <= 6 + Math.sqrt(u.n + b.n) * 0.5) {
                            b.g = ng;
                            st.push(b);
                        }
                    }
                }
                ng++;
            }
            const groups = new Map();
            for (const a of isl) {
                if (!groups.has(a.g))
                    groups.set(a.g, []);
                groups.get(a.g).push(a);
            }
            const out: any[] = [];
            for (const [, m] of groups) {
                const n = m.reduce((s: any, o: any) => s + o.n, 0), cx = m.reduce((s: any, o: any) => s + o.cx * o.n, 0) / n, cy = m.reduce((s: any, o: any) => s + o.cy * o.n, 0) / n;
                out.push({ m, n, cx, cy });
            }
            out.sort((a: any, b: any) => b.n - a.n);
            for (const gp of out.slice(0, 90)) {
                const big = gp.m.slice().sort((a: any, b: any) => b.n - a.n)[0], arch = gp.m.length >= 3;
                if (!arch && gp.n < 2)
                    continue;
                const lib = libAt(big.best);
                let nm = drawSoc(lib, 'regions').replace(/(群岛|列岛|半岛|地区|平原|高原|盆地|草原|山地|低地|河谷|岛|州|郡)$/, '') + (arch ? (gp.m.length >= 6 ? '群岛' : '列岛') : '岛');
                const x = ((((arch ? gp.cx : big.cx) % WSoc) + WSoc) % WSoc + 0.5) * 2, y = ((arch ? gp.cy : big.cy) + 0.5) * 2;
                if (labelsSoc.some((l: any) => (l.type === 'island' || l.type === 'continent') && Math.hypot(l.x - x, l.y - y) < 4 + Math.sqrt(gp.n) * 2)) {
                    usedNames.delete(nm);
                    continue;
                } // 已有岛名 / 大陆名的不重复命名
                labelsSoc.push({ type: 'island', name: nm, x, y, size: gp.n, arch });
            }
        }
        // 主要河流与湖泊名称
        const riverNames: any[] = [];
        {
            const mouths: any[] = [];
            for (let k = 0; k < Hy.mouths.length; k += 3)
                mouths.push([Hy.mouths[k], Hy.mouths[k + 1], Hy.mouths[k + 2]]);
            mouths.sort((a, b) => b[2] - a[2]);
            for (const [x, y, qq] of mouths.slice(0, 40)) {
                const ci = Math.min(HSoc - 1, (y / 2) | 0) * WSoc + Math.min(WSoc - 1, (x / 2) | 0);
                let cell = ci;
                for (let r = 1; r < 6 && !(land[cell] && civ[cell]); r++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[ci * 8 + d];
                        if (j >= 0 && land[j] && civ[j])
                            cell = j;
                    }
                riverNames.push({ x, y, q: qq, name: riverName(libAt(cell)) });
            }
        }
        {
            const comp = components(lake);
            const info = new Map();
            for (let i = 0; i < N; i++)
                if (comp[i]) {
                    let o = info.get(comp[i]);
                    if (!o) {
                        o = { n: 0, sx: 0, sy: 0, any: i };
                        info.set(comp[i], o);
                    }
                    o.n++;
                    o.sx += i % WSoc;
                    o.sy += (i / WSoc) | 0;
                }
            for (const [, o] of info)
                if (o.n >= 12) {
                    let lib = LIBS[0];
                    for (let d = 0; d < 8; d++) {
                        const j = NB[o.any * 8 + d];
                        if (j >= 0 && civ[j] > 0) {
                            lib = libAt(j);
                            break;
                        }
                    }
                    labelsSoc.push({ type: 'lake', name: lakeName(lib), x: (o.sx / o.n + 0.5) * 2, y: (o.sy / o.n + 0.5) * 2, size: o.n });
                }
        }
        // 国家注记锚点：域内离边界最远处
        {
            const dd = new Float32Array(N).fill(1e9), qq = new Int32Array(N);
            let h = 0, t = 0;
            for (let i = 0; i < N; i++) {
                if (stateSoc[i] < 0)
                    continue;
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || stateSoc[j] !== stateSoc[i]) {
                        dd[i] = 0;
                        qq[t++] = i;
                        break;
                    }
                }
            }
            while (h < t) {
                const i = qq[h++];
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && stateSoc[j] === stateSoc[i] && dd[j] > dd[i] + 1) {
                        dd[j] = dd[i] + 1;
                        qq[t++] = j;
                    }
                }
            }
            const best = new Int32Array(nK).fill(-1);
            for (let i = 0; i < N; i++) {
                const k = stateSoc[i];
                if (k >= 0 && (best[k] < 0 || dd[i] > dd[best[k]]))
                    best[k] = i;
            }
            countries.forEach((c, k: number) => { if (best[k] >= 0) {
                const [x, y] = toFull(best[k]);
                Object.assign(c, {lx: x, ly: y, lsize: dd[best[k]]});
            } });
        }
        // 宗教：国家奉行
        const religion = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (domain[i])
                religion[i] = stateSoc[i] >= 0 && !originRules[civ[i] - 1]?.faith ? countries[stateSoc[i]].religion : religionRaw[i] - 1;
        const culture = new Int16Array(N).fill(-1), langOut = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                culture[i] = civ[i] - 1;
                langOut[i] = language[i] - 1;
            }
        // ================= 14. 城市人口与输出 =================
        populateSettlements(allSettlements);
        const cityOut = allSettlements.map((s: any, _k: number) => { const [x, y] = s.fx !== undefined ? [s.fx, s.fy] : toFull(s.cell); return { x, y, ...(s.creation != null && { creation: s.creation }), ...(s.ancientPort && {ancientPort:s.ancientPort}), ...(s.refuge && {refuge:s.refuge}), ...(s.treeCity && {treeCity:true}), name: s.name, pop: s.pop, tier: s.tier, type: s.type, role: s.role, country: stateSoc[s.cell], capital: s.capital, seat: s.seat, prov: stateSoc[s.cell] >= 0 ? province[s.cell] : -1, gate: s.gate, coastal: !!(s.coastalTrue || oceanCoast[s.cell]), lib: libAt(s.cell).id, civ: civ[s.cell] - 1, lang: language[s.cell] - 1, rel: religion[s.cell] }; });
