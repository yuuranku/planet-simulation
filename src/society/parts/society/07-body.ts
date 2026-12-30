        // ================= 通用：连续前沿领土扩张（原版 simulate_territories） =================
        function territory(seeds: any, o: any) {
            const valid = o.valid, fr = o.friction, tr = o.trans, road = o.road, oc = o.owner || null, maxC = o.max || Infinity;
            const labels = new Int32Array(N).fill(0), cost = new Float64Array(N).fill(Infinity), acc = new Uint8Array(N);
            const hp = new (Heap as any)(N);
            const seedAt = new Map<any, any>();
            seeds.forEach((s: any, k: any) => { if (cost[s.cell] === 0)
                return; labels[s.cell] = k + 1; cost[s.cell] = 0; seedAt.set(s.cell, k + 1); hp.push(s.cell, 0); });
            const frx = (i: any) => road ? fr[i] * (1 - 0.15 * road[i]) : fr[i];
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (acc[i] || c !== cost[i])
                    continue;
                acc[i] = 1;
                const lb = labels[i], sd = seeds[lb - 1], dom = sd.domain || 0, sm = sd.steppe && o.steppeMul ? o.steppeMul : null;
                const str = (sd.strength || 1) / (sm ? sm[i] : 1); // 草原文明：在草原上推进快，进入森林与农耕区较慢（允许溢出，离开草原的政权在历史推演中会定居）
                const fi = frx(i);
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || acc[j] || !valid[j])
                        continue;
                    const fs = seedAt.get(j);
                    if (fs !== undefined && fs !== lb)
                        continue;
                    if (oc) {
                        const req = oc[j];
                        if (req > 0 && req !== dom)
                            continue;
                    }
                    const strJ = sm ? (sd.strength || 1) / (0.5 * (sm[i] + sm[j])) : str;
                    const edge = 0.5 * (fi + frx(j)) / strJ + (tr ? tr[d * N + i] : 0);
                    let nc = c + edge * DL[d];
                    const peers: any = (FRONT_PEERS as any)[d];
                    if (peers) { // 三角前沿连续到达时间
                        for (const [pd, dy, dx] of peers) {
                            const yj = (j / WSoc) | 0, py = yj + dy;
                            if (py < 0 || py >= HSoc)
                                continue;
                            let px = j - yj * WSoc + dx;
                            if (px < 0)
                                px += WSoc;
                            else if (px >= WSoc)
                                px -= WSoc;
                            const p = py * WSoc + px;
                            if (!acc[p] || labels[p] !== lb)
                                continue;
                            const diff = c - cost[p];
                            const cross = tr ? tr[(7 - pd) * N + p] : 0;
                            const slow = Math.max(edge, 0.5 * (frx(p) + frx(j)) / strJ + cross);
                            if (diff < 0 || diff >= slow / Math.SQRT2)
                                continue;
                            const cand = c + Math.sqrt(slow * slow - diff * diff);
                            if (cand < nc)
                                nc = cand;
                        }
                    }
                    if (nc > maxC)
                        continue;
                    if (nc < cost[j] - 1e-12 || (Math.abs(nc - cost[j]) <= 1e-12 && lb < labels[j])) {
                        cost[j] = nc;
                        labels[j] = lb;
                        hp.push(j, nc);
                    }
                }
            }
            return { labels, cost };
        }
        function spacedSelect(order: any, count: any, minDist: any, occupied: any) {
            const out: any[] = [], BS = Math.max(4, Math.ceil(minDist)), grid = new Map<any, any>();
            const key = (x: any, y: any) => Math.floor(y / BS) * 100000 + Math.floor(x / BS);
            const add = (i: any) => { const y = (i / WSoc) | 0, x = i - y * WSoc, k = key(x, y); if (!grid.has(k))
                grid.set(k, []); grid.get(k).push(i); };
            for (const i of occupied)
                add(i);
            const rc = Math.ceil(minDist / BS) + 1;
            for (const i of order) {
                if (out.length >= count)
                    break;
                const y = (i / WSoc) | 0, x = i - y * WSoc;
                let ok = true;
                for (let by = -rc; by <= rc && ok; by++)
                    for (let bx = -rc; bx <= rc && ok; bx++) {
                        const L = grid.get(key(((x + bx * BS) % WSoc + WSoc) % WSoc, y + by * BS));
                        if (!L)
                            continue;
                        for (const o of L)
                            if (gdist(o, i) < minDist) {
                                ok = false;
                                break;
                            }
                    }
                if (!ok)
                    continue;
                out.push(i);
                occupied.push(i);
                add(i);
            }
            return out;
        }
        const byScore = (mask: any, score: any) => { const a: any[] = []; for (let i = 0; i < N; i++)
            if (mask[i] && isFinite(score[i]))
                a.push(i); a.sort((p: any, q2: any) => score[q2] - score[p] || p - q2); return a; };
        // 文化库：使用世界设置里冻结的所选文化库（与原版一致：至少一个；按生计大类匹配）
        const LIBS = G.NameGen.libraries(cfg);
        const nr = mulberry32(cfg.seed + 7);
        const usedNames = new Set((options.preserveCities || []).map((c: any) => c.name));
        const drawSoc = G.NameGen.drawer(usedNames, nr);
        const draftLibrary = (row: any) => G.NameGen.draftLibrary(row, LIBS, cfg.seed);
        function administrativeCosts(accessFinal: any, language: any) {
            const stateFr = new Float32Array(N);
            let maxDen = 0;
            for (let i = 0; i < N; i++)
                if (density[i] > maxDen)
                    maxDen = density[i];
            for (let i = 0; i < N; i++)
                stateFr[i] = domain[i] ? Math.max(0.25, 1 + 7.2 * eN[i] * eN[i] + 18 * slopeN[i] + 1.9 * (1 - pot[i]) + 2.6 * (1 - hab[i]) - 0.08 * (order[i] ? 1 : 0) - 0.22 * density[i] / (maxDen || 1) - 0.68 * accessFinal[i]) : 0;
            const stateTrans = new Float32Array(8 * N);
            for (let d = 0; d < 8; d++)
                for (let i = 0; i < N; i++) {
                    if (!land[i])
                        continue;
                    const j = NB[i * 8 + d];
                    if (j < 0 || !land[j])
                        continue;
                    const oi = order[i], oj = order[j], mb = (oi >= 2) !== (oj >= 2), amb = (oi >= 3) !== (oj >= 3), rs = Math.max(oi, oj);
                    let p = 3.65 * phys[d * N + i];
                    const physRiver = (amb ? 5 + 2.8 * clampSoc(rs - 2, 0, 3) : 0) + (mb ? 1.8 : 0);
                    p -= (3.65 - 2.75) * physRiver;
                    const rd = Math.min(accessFinal[i], accessFinal[j]);
                    p *= mb ? 1 - 0.1 * rd : 1 - 0.15 * rd;
                    if (mb)
                        p += 11 + 2.2 * clampSoc(rs - 2, 0, 3);
                    if (language && language[i] > 0 && language[j] > 0 && language[i] !== language[j])
                        p += 8;
                    stateTrans[d * N + i] = Math.max(0, p) * 0.35; // 本网格格距较大：按比例缩放到与摩擦同量级
                }
            return { stateFr, stateTrans, maxDen };
        }
        function draftLandRoutes(roads: any) {
            const routes: any[] = [];
            for (const road of roads) {
                if (road.kind !== 'land' || road.needsRebuild)
                    continue;
                const cells: any[] = [];
                G.Creation.forEachRoadCell(road.pts, 1, (x: any, y: any) => {
                    const cell = y * WSoc + (x % WSoc + WSoc) % WSoc;
                    if (land[cell] && cells[cells.length - 1] !== cell)
                        cells.push(cell);
                });
                routes.push({ cells, imp: road.cls });
            }
            return routes;
        }
        function draftAccessibility(roads: any, cities: any) {
            const ports = cities.filter((c: any) => c.type === 'port' || c.type === 'island-port' || c.type === 'lake-port')
                .map((c: any) => Math.floor(c.y) * WSoc + (Math.floor(c.x) % WSoc + WSoc) % WSoc);
            return accessibility(draftLandRoutes(roads), ports);
        }
        // 自动划省早于全世界选城。两条入口共用同一套城址占用规则。
        const sitePixel = (x: number,y: number) => Math.floor(y)*FW+((Math.floor(x)%FW)+FW)%FW;
        const occupiedSites = new Set();
        let routeSurface: any;
        if (options.provinceDraft) {
            progressSoc('人文 · 按现有国界和交通划省', 0.93);
            const draft = options.provinceDraft;
            for (const c of draft.cities) occupiedSites.add(sitePixel(c.x*2,c.y*2));
            routeSurface = G.NavigationOverland.surface(PSoc, Hy);
            const access = draftAccessibility(draft.roads || [], draft.cities);
            const movement = administrativeCosts(access, draft.language);
            const seats = provinceSeatScores({ hab, pot, oceanCoast, order, portScores });
            const libraries = new Map((draft.cultures || []).map((c: any) => [c.id, draftLibrary(c)]));
            const families = new Map((draft.languages || []).map((l: any) => [l.id, l.culture]));
            for (const name of draft.usedNames || [])
                usedNames.add(name);
            void movement;
            void seats;
            void libraries;
            void families;
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return provincesWithin(draft, movement, access, [], seats, (cell: any) => drawSoc(libraries.get(families.get(draft.language?.[cell])) || libraries.get(draft.culture?.[cell]) || LIBS[0], 'provinces'), seats);
        }
