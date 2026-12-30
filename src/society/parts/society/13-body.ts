        // ================= 8. 道路网重建（经过城市）与海运 =================
        // 城址落到真实地物上：港口贴海岸线、湖港贴湖岸、河城落在河道上（全分辨率）
        {
            const FHh = PSoc.H, PEe = PSoc.elev, HQq = Hy.q, HLk = Hy.lake, HLs = Hy.lakeSoft;
            const isSeaF = (j: number) => PEe[j] <= 0 && !HLk[j];
            // 港口靠岸时优先选有陆侧出口的岸段。邻近的离岸岩礁不能抢走大陆城址。
            const outlets = new Map<number, number>();
            function shorePenalty(start: number) {
                const known = outlets.get(start);
                if (known !== undefined) return known;
                const cells = new Set([start]);
                for (const i of cells) {
                    const x=i%FW, y=Math.floor(i/FW);
                    for (const d of [1,3,4,6]) {
                        const xx=(x+DX[d]+FW)%FW, yy=y+DY[d], j=yy*FW+xx;
                        if (yy<0 || yy>=FHh || cells.has(j) || PEe[j]<=0 || HLk[j]) continue;
                        if (routeSurface.segment(x+.5,y+.5,xx+.5,yy+.5,0)) {
                            cells.add(j);
                            if (cells.size >= 8) break;
                        }
                    }
                    if (cells.size>=8) break;
                }
                const penalty=Math.max(0,8-cells.size)*1.4;
                outlets.set(start,penalty);
                return penalty;
            }
            const bilF = (A: any, x: any, y: any) => A === PEe ? G.Noise.coastSurface(A, FW, FHh, x, y) : G.Noise.surface(A, FW, FHh, x, y);
            // 普通候选的岸段惩罚非负。先试近处能尽早收紧上界，同分仍按原先从北到南、从西到东的次序。
            const siteOffsets: { dx: number; dy: number; order: number; delta: number }[] = [];
            for (let dy = -4; dy <= 5; dy++)
                for (let dx = -4; dx <= 5; dx++)
                    siteOffsets.push({ dx, dy, order: siteOffsets.length, delta: (dx - .5) ** 2 + (dy - .5) ** 2 });
            siteOffsets.sort((a, b) => a.delta - b.delta);
            for (const st of settlements) {
                if (st.editX !== undefined) {
                    st.fx = st.editX;
                    st.fy = st.editY;
                    st.fcell = Math.floor(st.fy) * FW + Math.floor(st.fx);
                    st.coastalTrue = !!oceanCoast[st.cell];
                    continue;
                }
            if (st.refuge || st.treeCity) continue;
                const oasis = oasisSites.get(st.cell);
                if (oasis) {
                    st.fx = oasis.px;
                    st.fy = oasis.py;
                    st.fcell = Math.floor(st.fy) * FW + Math.floor(st.fx);
                    continue;
                }
                const y0 = ((st.cell / WSoc) | 0) * 2, x0 = (st.cell % WSoc) * 2, cx = x0 + 1, cy = y0 + 1;
                if (waterSoc && st.type === 'oasis' && groundwater[st.cell] >= .26) {
                    // 井水供养的城镇应落在可掘井的那一侧，不把邻格盐滩或旱地当成取水点。
                    const f = y0 * FW + x0;
                    let best = 0;
                    for (const j of [f, f + 1, f + FW, f + FW + 1]) {
                        const flow = waterSoc.well(j), x = j % FW + .5, y = Math.floor(j / FW) + .5;
                        if (flow <= best || PEe[j] <= 0 || HLk[j] || !settlementClimateAt(settlementTerrain, x, y)) continue;
                        st.fx = x;
                        st.fy = y;
                        st.fcell = j;
                        best = flow;
                    }
                    if (best) continue;
                }
                let best: [number, number, number] | null = null, bd = 1e9, bestOrder = Infinity;
                const want = st.type === 'port' || st.type === 'island-port' || oceanCoast[st.cell] ? 'sea' : st.type === 'lake-port' ? 'lake' : st.type === 'river-city' ? 'river' : null;
                if (want) {
                    for (const { dx, dy, order, delta } of siteOffsets) {
                        const yy = y0 + dy;
                        if (yy < 1 || yy >= FHh - 1)
                            continue;
                        const xx = ((x0 + dx) % FW + FW) % FW, j = yy * FW + xx;
                        if (PEe[j] <= 0 || HLk[j] || CS[j] === 2)
                            continue;
                        const straitPreferred = straitPorts.get(st.cell) === j;
                        const geoPreferred = !straitPreferred && want === 'sea' && geoSitesSoc?.portCell.get(st.cell) === j;
                        if (!straitPreferred && !geoPreferred && (delta > bd || (delta === bd && order >= bestOrder)))
                            continue;
                        let tx: number | null = null, ty: number | null = null;
                        if (want === 'river') {
                            if (HQq[j] < qth)
                                continue;
                            tx = xx + 0.5;
                            ty = yy + 0.5;
                        }
                        else
                            for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                                const k = (yy + oy) * FW + ((xx + ox) % FW + FW) % FW;
                                if (want === 'sea' ? isSeaF(k) : HLk[k]) {
                                    // 沿该方向求连续地表的真实岸线交点，城址退到岸线内侧（陆上），不落进水里
                                    const wet = (t: any) => { const px = xx + 0.5 + ox * t, py = yy + 0.5 + oy * t; return want === 'sea' ? bilF(PEe, px, py) <= 0 : bilF(HLs, px, py) >= 0.5; };
                                    let lo = 0, hi = 1;
                                    for (let it = 0; it < 20; it++) {
                                        const m = (lo + hi) / 2;
                                        if (wet(m))
                                            hi = m;
                                        else
                                            lo = m;
                                    }
                                    const margin = st.ancientPort ? Math.min(.22, 1.8 / cellKm) : .22;
                                    let t = Math.max(0, lo - margin);
                                    while (t > 0 && (wet(t) || (want === 'sea' && bilF(PEe, xx + 0.5 + ox * t, yy + 0.5 + oy * t) < 0.2)))
                                        t -= 0.05;
                                    tx = xx + 0.5 + ox * Math.max(0, t);
                                    ty = yy + 0.5 + oy * Math.max(0, t);
                                    break;
                                }
                            }
                        if (tx === null || ty === null || !settlementClimateAt(settlementTerrain, tx, ty))
                            continue;
                        const d = straitPreferred ? (cfg.geoV >= 2 ? -2 : -1) : geoPreferred ? -1 : delta +
                            (want !== 'river' && st.role !== 'island' ? shorePenalty(j) : 0);
                        if (d < bd || (d === bd && order < bestOrder)) {
                            bd = d;
                            bestOrder = order;
                            best = [tx, ty, j];
                        }
                    }
                }
                if (best) {
                    st.fx = best[0];
                    st.fy = best[1];
                    st.fcell = best[2];
                    if (want === 'sea')
                        st.coastalTrue = true;
                }
                else {
                    st.fx = cx;
                    st.fy = cy;
                    st.fcell = cy * FW + cx;
                }
            }
        }
        // Resolve the shared map/transport shoreline before any road takes its endpoints.
        // 两个城址若吸附到同一像素，后写入的区块会抹掉先前的国籍。先给手绘锚点留位。
        for (const s of settlements)
            if (s.editX !== undefined || s.treeCity) occupiedSites.add(s.fcell);
        function settleOnLand(st: any) {
            if (st.editX !== undefined || st.treeCity)
                return true;
            const [x, y] = st.fx === undefined ? toFull(st.cell) : [st.fx, st.fy];
            const dry = (px: any, py: any) => py >= 0 && py < PSoc.H && !occupiedSites.has(sitePixel(px,py)) && settlementClimateAt(settlementTerrain, px, py)
                && routeSurface.segment(px, py, Math.floor(px)+.5, Math.floor(py)+.5, 0);
            function place(px: any, py: any) {
                st.fx = (px % FW + FW) % FW;
                st.fy = py;
                st.fcell = Math.floor(py) * FW + Math.floor(st.fx);
                occupiedSites.add(st.fcell);
                return true;
            }
            if (dry(x, y)) {
                const c = st.cell;
                // 普通内陆市镇在原社会格内择平缓低地。每格独立取样，方向均匀，不推进其他推演的随机序列。
                if (st.type === 'market' && st.role === 'urban' && st.creation == null && !st.refuge && !st.ancientPort &&
                    !oceanCoast[c] && !lakeCoast[c] && !riverBank[c] && !oasisSites.has(c) &&
                    x === (c % WSoc) * 2 + 1 && y === Math.floor(c / WSoc) * 2 + 1) {
                    const random = mulberry32(cfg.seed ^ Math.imul(c + 1, 0x9e3779b1));
                    const phase = random() * Math.PI * 2;
                    const height = (u: any, v: any) => G.Noise.surface(PSoc.elev, FW, PSoc.H, u, v);
                    let bx = x, by = y, best = Infinity;
                    for (let k = 0; k < 6; k++) {
                        const a = phase + k * Math.PI / 3, r = .2 + .55 * random();
                        const px = x + r * Math.cos(a), py = y + r * Math.sin(a), f = sitePixel(px, py);
                        if (Hy.q[f] >= qth || Hy.lake[f] || PSoc.elev[f] <= 0 || !dry(px, py) ||
                            !routeSurface.segment(x, y, px, py, 0) || G.Noise.coastSurface(PSoc.elev, FW, PSoc.H, px, py, true) <= 0 ||
                            G.Noise.surface(Hy.lakeView || Hy.lakeSoft, FW, PSoc.H, px, py) >= .35) continue;
                        const z = height(px, py);
                        const relief = Math.hypot(height(px + .15, py) - height(px - .15, py),
                            height(px, py + .15) - height(px, py - .15));
                        const score = relief + .08 * z;
                        if (score < best) { best = score; bx = px; by = py; }
                    }
                    return place(bx, by);
                }
                return place(x, y);
            }
            for (let step = 1; step <= 40; step++) {
                const r = step / 10;
                for (let k = 0; k < 24; k++) {
                    const angle = k * Math.PI / 12, dx = Math.cos(angle), dy = Math.sin(angle);
                    if (dry(x + dx * r, y + dy * r) && dry(x + dx * (r + 0.12), y + dy * (r + 0.12)))
                        return place(x + dx * r, y + dy * r);
                }
            }
            return false;
        }
        for (let i = settlements.length - 1; i >= 0; i--)
            if (!settleOnLand(settlements[i]))
                settlements.splice(i, 1);
        function nameSettlements(sites: any) {
            for (const site of sites) {
                const lib = libAt(site.cell);
                site.name = drawSoc(lib, 'cities');
                const suffixes = G.CultureExt?.ext(lib).places?.port;
                if ((site.type === 'port' || site.type === 'island-port') && suffixes?.length && nr() < 0.25) {
                    const suffix = suffixes[Math.floor(nr() * suffixes.length)];
                    if (!site.name.endsWith(suffix) && site.name.length <= 4 && !usedNames.has(site.name + suffix)) {
                        site.name += suffix;
                        usedNames.add(site.name);
                    }
                }
            }
        }
        function populateSettlements(sites: any) {
            const urbanShare = era === 'industrial' ? 0.24 : 0.11;
            const tierWeight: any = { metropolis: 3.2, city: 1.4, town: 0.55, site: 0.12 };
            let totalWeight = 0;
            for (const site of sites) {
                const y = Math.floor(site.cell / WSoc), x = site.cell % WSoc;
                let localWeight = 0;
                for (let row = Math.max(0, y - 2); row <= Math.min(HSoc - 1, y + 2); row++) {
                    for (let dx = -2; dx <= 2; dx++)
                        localWeight += weight[row * WSoc + (x + dx + WSoc) % WSoc];
                }
                site.lw = localWeight * tierWeight[site.tier] * (site.capital !== undefined ? 1.6 : 1);
                totalWeight += site.lw;
            }
            for (const site of sites) {
                const population = totalWeight ? popTotal * urbanShare * site.lw / totalWeight : 0;
                site.pop = Math.max(site.tier === 'site' ? 300 : 500, Math.round(population / 100) * 100);
                if (site.treeCity) site.pop = 4500 + Math.round(2000 * mulberry32(worldTree.seed ^ 0x238f7b17)());
            }
        }
        if (options.citiesOnly) {
            const sites = settlements.filter((st: any) => !preservedCells.has(st.cell));
            nameSettlements(sites);
            populateSettlements(settlements);
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { target, cities: sites.map((st: any) => ({ x: st.fx / 2, y: st.fy / 2, size: st.tier, name: st.name, type: st.type, pop: st.pop })) };
        }
        function transportNetwork(settlements: any, landRoutes: any, waterRoutes: any) {
            progressSoc(options.transportKinds?.length === 1 ? (landRoutes ? '人文 · 陆路选线' : '人文 · 水路选线') : '人文 · 道路与海运', 0.91);
            const cityNodes: any[] = [], usedTransportCells = new Set<any>();
            for (const s of settlements) {
                const c = { x: s.fx / 2, y: s.fy / 2, name: s.name, existing: s.editX === undefined || s.existing };
                const anchor = anchorCity(c, usedTransportCells);
                s.isolated = anchor < 0;
                if (!s.isolated)
                    cityNodes.push({ cell: anchor, kind: 'city', s });
            }
            const allNodes = cityNodes.length >= 2 ? cityNodes.concat(anchors.filter((a: any) => a.kind !== 'resource' && (!inRouteCulture || Number.isFinite(roadFr[a.cell])))) : cityNodes;
            const net = landRoutes ? buildNetwork(allNodes, cfg.transport) : { routes: [], component: [] };
            const citiesInComponent = new Uint32Array(allNodes.length);
            for (let i = 0; i < cityNodes.length; i++)
                citiesInComponent[net.component[i]]++;
            const tierRank = (s: any) => !s ? -1 : s.tier === 'metropolis' ? 2 : s.tier === 'city' ? 1 : 0;
            const roads: any = net.routes.filter((r: any) => citiesInComponent[net.component[r.a]] >= 2)
                .map((r: any) => ({ ...r, imp: 'local', mode: 'road' }));
            // 剪掉通向无人锚点的断头路：发源地、登陆点、河口、山口只是选线的中途点；没有城镇、又只连着一条路的锚点，连同这条路一起删掉（反复剪，直到每条路的两端都是城镇或路口）
            {
                const isTown = (n: any) => !!allNodes[n].s;
                let changed = true;
                while (changed) {
                    changed = false;
                    const deg = new Int32Array(allNodes.length);
                    for (const r of roads) {
                        deg[r.a]++;
                        deg[r.b]++;
                    }
                    for (let k = roads.length - 1; k >= 0; k--) {
                        const r = roads[k];
                        if ((!isTown(r.a) && deg[r.a] <= 1) || (!isTown(r.b) && deg[r.b] <= 1)) {
                            deg[r.a]--;
                            deg[r.b]--;
                            roads.splice(k, 1);
                            changed = true;
                        }
                    }
                }
            }
            // 网络分级：干道连通所有大都会与发源地；每座城市以区域道路接入干道；其余为地方道路（各级显示时均连通）
            {
                const nN = allNodes.length, adjR: any = Array.from({ length: nN }, () => []);
                roads.forEach((r: any, k: any) => { adjR[r.a].push([r.b, k, r.cost]); adjR[r.b].push([r.a, k, r.cost]); });
                const isTrunkNode = (n: any) => (allNodes[n].s && allNodes[n].s.tier === 'metropolis') || allNodes[n].kind === 'hearth';
                const lab = new Int32Array(nN).fill(-1), dist = new Float64Array(nN).fill(Infinity), predE = new Int32Array(nN).fill(-1), predN = new Int32Array(nN).fill(-1), hp = new (Heap as any)(64);
                function seedRoute(n: any) {
                    if (dist[n] === 0) return;
                    lab[n] = n;
                    dist[n] = 0;
                    predN[n] = predE[n] = -1;
                    hp.push(n, 0);
                }
                function propagateRoutes() {
                    while (hp.n) {
                        const u = hp.pop(), du = hp.top;
                        if (du !== dist[u])
                            continue;
                        for (const [v, k, c] of adjR[u]) {
                            const nd = du + c;
                            if (nd < dist[v]) {
                                dist[v] = nd;
                                lab[v] = lab[u];
                                predE[v] = k;
                                predN[v] = u;
                                hp.push(v, nd);
                            }
                        }
                    }
                }
                for (let n = 0; n < nN; n++)
                    if (isTrunkNode(n)) seedRoute(n);
                propagateRoutes();
                const markPath = (n: any, imp: any) => { let g = 0; while (n >= 0 && predE[n] >= 0 && g++ < 10000) {
                    const r = roads[predE[n]];
                    if (imp === 'trunk' || r.imp === 'local')
                        r.imp = imp;
                    n = predN[n];
                } };
                // 干道：在“干道节点 Voronoi”之间取最小生成树，再给每个节点补最近的一条
                const cand = new Map<any, any>();
                roads.forEach((r: any, k: any) => { const la = lab[r.a], lb = lab[r.b]; if (la < 0 || lb < 0 || la === lb)
                    return; const c = dist[r.a] + dist[r.b] + r.cost, key = Math.min(la, lb) + ':' + Math.max(la, lb); const o = cand.get(key); if (!o || c < o.c)
                    cand.set(key, { c, k, la, lb }); });
                const list = [...cand.values()].sort((p: any, q2: any) => p.c - q2.c), par = new Map<any, any>(), find = (x: any) => { while (par.has(x) && par.get(x) !== x)
                    x = par.get(x); return x; };
                const nearest = new Map<any, any>();
                for (const ed of list) {
                    for (const t of [ed.la, ed.lb])
                        if (!nearest.has(t))
                            nearest.set(t, ed);
                    const ra = find(ed.la), rb = find(ed.lb);
                    const take = ra !== rb || nearest.get(ed.la) === ed || nearest.get(ed.lb) === ed;
                    if (ra !== rb)
                        par.set(ra, rb);
                    if (!take)
                        continue;
                    const r = roads[ed.k];
                    r.imp = 'trunk';
                    markPath(r.a, 'trunk');
                    markPath(r.b, 'trunk');
                }
                // 没有都会或发源地的陆块也要有区域中心，避免全岛城市只在三级路层可见。
                const centers = new Map<any, any>();
                for (let i=0; i<cityNodes.length; i++) {
                    if (lab[i]>=0) continue;
                    const group = net.component[i], old = centers.get(group);
                    if (old === undefined || (allNodes[i].s.pop || 0) > (allNodes[old].s.pop || 0)) centers.set(group, i);
                }
                for (const i of centers.values()) seedRoute(i);
                // 区域道路就近汇入已经选定的整条干线。
                for (const r of roads) {
                    if (r.imp !== 'trunk') continue;
                    seedRoute(r.a);
                    seedRoute(r.b);
                }
                propagateRoutes();
                for (let n = 0; n < nN; n++) {
                    const st = allNodes[n].s;
                    if (st && st.tier !== 'town')
                        markPath(n, 'regional');
                } // 登陆点不是聚落，不再单独拉区域道路
                // 分级显示不留断头：每一级（干道 / 区域道路及以上）在无人锚点处只剩一条时，这条降一级，直到锚点在每一级都是 0 条或 ≥2 条
                const RK: any = { trunk: 0, regional: 1, local: 2 }, DOWN = ['regional', 'local'];
                for (let pass = 0, changed = true; changed && pass < 50; pass++) {
                    changed = false;
                    for (const lvl of [0, 1]) {
                        const cnt = new Int32Array(nN), last = new Int32Array(nN).fill(-1);
                        roads.forEach((r: any, k: any) => { if (RK[r.imp] > lvl)
                            return; for (const n of [r.a, r.b]) {
                            cnt[n]++;
                            last[n] = k;
                        } });
                        for (let n = 0; n < nN; n++)
                            if (cnt[n] === 1 && !allNodes[n].s) {
                                const r = roads[last[n]];
                                r.imp = DOWN[RK[r.imp]];
                                changed = true;
                            }
                    }
                }
            }
            const backbone = roads.filter((r: any) => r.imp !== 'local');
            const local = roads.filter((r: any) => r.imp === 'local');
            const busy = allNodes.map((n: any) => density[n.cell] > meanDensity * 1.5);
            const plan = localRoadPlan(allNodes, backbone, local, [4.5, 3.6, 2.9][cfg.transport], busy);
            const reserveRoads = roads.filter((r: any) => !plan.has(r));
            const retainedRoads = roads.filter((r: any) => plan.has(r));
            // 海运：受季风风场与表层洋流共同塑造的航道网（顺洋流/信风形成环流双轨干线，季风海区形成夏去冬返季风航道，支线港口汇入主航道而非简单港口直连）
            const shippingWater = Uint8Array.from(sea, (v: any, i: any) => v || (lake[i] ? 2 : 0));
            const ports = settlements.map((s: any, k: any) => [s, k]).filter(([s]: any) => s.type === 'port' || s.type === 'island-port' || s.type === 'lake-port' || s.coastalTrue || (oceanCoast[s.cell] && s.tier !== 'town') || lakeCoast[s.cell] || s.isolated);
            const seaRoutes: any[] = [], coastalAlternatives: any[] = [];
            if (waterRoutes) {
                const portWater: any[] = [];
                for (const [s, k] of ports) {
                    // Seed at the fine water cell the city can actually board from. Across
                    // an isthmus the closest coarse neighbour can belong to a different bay.
                    let best = -1, distance = Infinity;
                    const requiredWater = s.type === 'lake-port' ? 2 : s.type === 'port' || s.type === 'island-port' ? 1 : 0;
                    const cx = Math.floor(s.fx), cy = Math.floor(s.fy);
                    for (let dy = -3; dy <= 3; dy++)
                        for (let dx = -3; dx <= 3; dx++) {
                            const y = cy + dy + .5;
                            if (y < 0 || y >= PSoc.H)
                                continue;
                            const x = cx + dx + .5, d = (x - s.fx) ** 2 + (y - s.fy) ** 2;
                            if (d >= distance || d > 9)
                                continue;
                            const c = Math.floor(y / 2) * WSoc + ((Math.floor(x / 2) % WSoc) + WSoc) % WSoc, medium = shippingWater[c];
                            if (!medium || (requiredWater && medium !== requiredWater) || seaIce[c] || !routeSurface.berth(s.fx, s.fy, x, y, medium))
                                continue;
                            best = c;
                            distance = d;
                        }
                    if (best >= 0)
                        portWater.push({ cell: best, k, s, lake: shippingWater[best] === 2 });
                }
                if (portWater.length >= 2) {
                    // 从气候场双线性采样表层洋流与四季风到人文半分辨率网格（+x 向东，+y 向南，故北向分量取负）
                    const weather = Cl.weather;
                    const hasWeather = !!(weather && weather.curU && weather.U && weather.U.length >= 4);
                    const shipEra = G.Navigation?.maritimeEra
                        ? G.Navigation.maritimeEra(cfg.endYear, era, cfg.geoV)
                        : {
                            tier: era === 'industrial' ? 4 : 3, steam: era === 'industrial',
                            maxKm: era === 'industrial' ? 9600 : 5000, maxOceanHubKm: era === 'industrial' ? 13800 : 6600,
                            hubLimit: era === 'industrial' ? 28 : 20, curWeight: era === 'industrial' ? 0.22 : 0.62,
                            windWeight: era === 'industrial' ? 0.11 : 0.50, calmPen: era === 'industrial' ? 0 : 0.42,
                            stormPen: era === 'industrial' ? 0 : 0.045, openPenBase: era === 'industrial' ? 0 : 0.022,
                            openCoastBand: era === 'industrial' ? 0 : 5, openDeepMul: era === 'industrial' ? 0.92 : 0.95,
                            flowMin: era === 'industrial' ? 0.58 : 0.30, flowMax: era === 'industrial' ? 1.75 : 3.6,
                            rejectAvgMul: era === 'industrial' ? 1.38 : 1.32, gyreSplit: era !== 'industrial',
                            hubCrossLand: true, hWeight: era === 'industrial' ? 0.52 : 0.32, maxIter: era === 'industrial' ? 420000 : 320000
                        };
                    const isInd = shipEra.steam;
                    const quarters = cfg.geoV >= 2;
                    const winds = () => Array.from({ length: 4 }, (_, s) =>
                        new Float32Array(hasWeather && (quarters || s % 2) ? N : 0));
                    const windX = winds(), windY = winds();
                    const iceWindow = geoSoc ? new Uint16Array(N) : null;
                    let curX: Float32Array, curY: Float32Array, curSpd: Float32Array, monIdx: Float32Array;
                    const easeCell = new Float32Array(hasWeather ? N : 0);
                    if (hasWeather) {
                        const cW = weather.cW, cH = weather.cH;
                        curX = new Float32Array(N);
                        curY = new Float32Array(N);
                        curSpd = new Float32Array(N);
                        monIdx = new Float32Array(N);
                        const sampleW = (arr: ArrayLike<number>, fx: number, fy: number) => {
                            const x0 = ((Math.floor(fx) % cW) + cW) % cW, x1 = (x0 + 1) % cW;
                            const y0 = Math.max(0, Math.min(cH - 1, Math.floor(fy))), y1 = Math.min(cH - 1, y0 + 1);
                            const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
                            const r0 = y0 * cW, r1 = y1 * cW;
                            return (arr[r0 + x0] * (1 - tx) + arr[r0 + x1] * tx) * (1 - ty) + (arr[r1 + x0] * (1 - tx) + arr[r1 + x1] * tx) * ty;
                        };
                        const { curU, curV, U, V, monsoon } = weather;
                        for (let y = 0; y < HSoc; y++) {
                            const fy = (y + 0.5) * cH / HSoc - 0.5;
                            for (let x = 0; x < WSoc; x++) {
                                const i = y * WSoc + x;
                                if (shippingWater[i] !== 1)
                                    continue;
                                const fx = (x + 0.5) * cW / WSoc - 0.5;
                                const cx0 = sampleW(curU, fx, fy), cy0 = -sampleW(curV, fx, fy);
                                const u1 = sampleW(U[1], fx, fy), v1 = -sampleW(V[1], fx, fy);
                                const u3 = sampleW(U[3], fx, fy), v3 = -sampleW(V[3], fx, fy);
                                const m1 = monsoon ? sampleW(monsoon[1], fx, fy) : 0;
                                const m3 = monsoon ? sampleW(monsoon[3], fx, fy) : 0;
                                const cs = Math.hypot(cx0, cy0);
                                const s1 = Math.hypot(u1, v1), s3 = Math.hypot(u3, v3);
                                curX[i] = cx0;
                                curY[i] = cy0;
                                curSpd[i] = cs;
                                windX[1][i] = u1;
                                windY[1][i] = v1;
                                windX[3][i] = u3;
                                windY[3][i] = v3;
                                if (quarters) {
                                    windX[0][i] = sampleW(U[0], fx, fy);
                                    windY[0][i] = -sampleW(V[0], fx, fy);
                                    windX[2][i] = sampleW(U[2], fx, fy);
                                    windY[2][i] = -sampleW(V[2], fx, fy);
                                    if (iceWindow && geoSoc) iceWindow[i] = geoSoc.coarse.iceMonthMask[Math.floor(fy + .5) * cW + Math.floor(fx + .5)];
                                }
                                // 季风逆转指数：冬夏风向反转且风速可观，或海陆季风分量冬夏差显著
                                const revCos = (s1 > 1.8 && s3 > 1.8) ? -(u1 * u3 + v1 * v3) / (s1 * s3) : 0;
                                const mDiff = Math.abs(m1 - m3);
                                const mon = clampSoc(Math.max(0, revCos) * 0.72 + clampSoc((mDiff - 0.45) / 2.2, 0, 1) * 0.55, 0, 1);
                                monIdx[i] = mon;
                                // 航道亲和度：强洋流带、强季风区与稳定信风/西风带更容易吸引远洋航道，无风带偏慢
                                const bestWind = Math.max(s1, s3);
                                const calm = bestWind < 2.4 ? 1.28 : 1;
                                const highway = 1 - Math.min(0.32, cs * 0.42 + mon * 0.16 + (bestWind > 5 ? 0.08 : 0));
                                easeCell[i] = calm * highway;
                            }
                        }
                    }
                    // 各向异性的海运步长代价，按季节与方向分别求解。
                    const stepHeadingX = new Float64Array(HSoc * 8), stepHeadingY = new Float64Array(HSoc * 8);
                    const stepLength = new Float64Array(HSoc * 8);
                    for (let y = 0; y < HSoc; y++) {
                        const cl = Math.max(0.12, cosL[y]);
                        for (let d = 0; d < 8; d++) {
                            const dxp = DX[d] * cl, dyp = DY[d], nrm = Math.hypot(dxp, dyp) || 1;
                            stepHeadingX[y * 8 + d] = dxp / nrm;
                            stepHeadingY[y * 8 + d] = dyp / nrm;
                            stepLength[y * 8 + d] = DL[d] * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                        }
                    }
                    const laneCnt = new Uint16Array(N), laneDirX = new Float32Array(N), laneDirY = new Float32Array(N);
                    const seaStepMul = (i: number, j: number, y: number, d: number, seasonMode: number, isLake: boolean) => {
                        if (isLake || !hasWeather) {
                            const cf = dCoast[j] <= 1 ? 1.25 : 0.96;
                            return cf * (laneCnt[j] ? 0.7 : 1);
                        }
                        const hx = stepHeadingX[y * 8 + d], hy = stepHeadingY[y * 8 + d];
                        const cu = 0.5 * (curX[i] + curX[j]), cv = 0.5 * (curY[i] + curY[j]);
                        const cAlong = cu * hx + cv * hy;
                        const cNorm = clampSoc(cAlong / 0.46, -1.75, 1.95);
                        const curMul = Math.exp(-shipEra.curWeight * cNorm);
                        const wx = 0.5 * (windX[seasonMode][i] + windX[seasonMode][j]);
                        const wy = 0.5 * (windY[seasonMode][i] + windY[seasonMode][j]);
                        const wAlong = wx * hx + wy * hy, wSpd = Math.hypot(wx, wy);
                        const wNorm = clampSoc(wAlong / 8.2, -1.55, 1.55);
                        const calmPen = shipEra.calmPen > 0 && wSpd < 2.6 ? 1 + shipEra.calmPen * (1 - wSpd / 2.6) : 1;
                        const stormPen = shipEra.stormPen > 0 && wSpd > 14 && wAlong < -1.5 ? 1 + shipEra.stormPen * (wSpd - 14) : 1;
                        const windMul = Math.exp(-shipEra.windWeight * wNorm) * calmPen * stormPen;
                        const flowMul = clampSoc(curMul * windMul, shipEra.flowMin, shipEra.flowMax);
                        // 时代决定远洋能力：青铜/古典时代船只忌惮深海离岸；大航海时代借顺风洋流放开远洋；近现代蒸汽轮无惧无风带与深海
                        const reef = dCoast[j] <= 1 ? (shipEra.tier <= 1 ? 1.12 : 1.26) : 1;
                        let openPen = shipEra.openDeepMul;
                        if (shipEra.openPenBase > 0 && dCoast[j] > shipEra.openCoastBand) {
                            const extraOff = Math.min(18, dCoast[j] - shipEra.openCoastBand);
                            if (shipEra.tier <= 1) {
                                // 早期桨帆船离岸即大幅增阻，仅在顺风季风海区略微缓解
                                const relief = flowMul < 0.78 ? 0.65 : 1;
                                openPen = 1 + shipEra.openPenBase * extraOff * relief;
                            }
                            else if (shipEra.tier === 2) {
                                // 中世纪商船可在顺风海区离岸，但仍对大洋深处偏谨慎
                                openPen = flowMul < 0.80 ? 1 + shipEra.openPenBase * 0.35 * extraOff : 1 + shipEra.openPenBase * extraOff * clampSoc((flowMul - 0.72) / 0.65, 0.3, 1.15);
                            }
                            else {
                                // 大航海时代：顺流顺风的远洋不再被离岸惩罚压回海岸
                                openPen = flowMul < 0.86 ? shipEra.openDeepMul : 1 + shipEra.openPenBase * Math.min(12, extraOff) * clampSoc((flowMul - 0.82) / 0.65, 0, 1);
                            }
                        }
                        // 同向干道汇流成束；反向航道不吸附，从而在信风/西风与洋流环流带自然拉开双轨环线
                        let bundle = 1;
                        if (laneCnt[j] > 0) {
                            const align = laneDirX[j] * hx + laneDirY[j] * hy;
                            bundle = align > 0.35 ? 0.86 : align < -0.25 ? 1.03 : 0.96;
                        }
                        return flowMul * reef * openPen * bundle;
                    };
                    // 1) 按洋流/季风航道亲和度做海上成本 Voronoi，发现自然通航邻接
                    const label = new Int32Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1), hp = new (Heap as any)(N);
                    portWater.forEach((p: any, k: any) => {
                        if (dist[p.cell] === 0)
                            return;
                        label[p.cell] = k;
                        dist[p.cell] = 0;
                        hp.push(p.cell, 0);
                    });
                    const sc2 = (i: any) => {
                        const coastal = dCoast[i] <= 1 ? (shipEra.tier <= 1 ? 1.15 : 1.35) : dCoast[i] <= 4 ? 1 : (shipEra.tier <= 1 ? 1 + 0.08 * Math.min(12, dCoast[i] - 3) : shipEra.steam ? 0.88 : 0.92);
                        if (hasWeather && shippingWater[i] === 1)
                            return coastal * (shipEra.steam ? (0.85 + 0.15 * easeCell[i]) : easeCell[i]);
                        return coastal;
                    };
                    while (hp.n) {
                        const i = hp.pop(), c = hp.top;
                        if (c !== dist[i])
                            continue;
                        const y = (i / WSoc) | 0;
                        for (let d = 0; d < 8; d++) {
                            const j = NB[i * 8 + d];
                            if (j < 0 || shippingWater[j] !== shippingWater[i] || seaIce[j])
                                continue;
                            const len = stepLength[y * 8 + d];
                            const nc = c + len * sc2(j);
                            if (nc < dist[j]) {
                                dist[j] = nc;
                                label[j] = label[i];
                                pred[j] = i;
                                hp.push(j, nc);
                            }
                        }
                    }
                    const best = new Map<any, any>();
                    for (let i = 0; i < N; i++) {
                        const a = label[i];
                        if (a < 0)
                            continue;
                        for (const d of [2, 4, 6, 7]) {
                            const j = NB[i * 8 + d];
                            if (j < 0 || shippingWater[i] !== shippingWater[j])
                                continue;
                            const b = label[j];
                            if (b < 0 || b === a)
                                continue;
                            const c = dist[i] + dist[j] + 1;
                            const key = a < b ? a * 65536 + b : b * 65536 + a;
                            const o = best.get(key);
                            if (!o || c < o[0])
                                best.set(key, a < b ? [c, i, j] : [c, j, i]);
                        }
                    }
                    // 2) 远洋枢纽候选：航程上限与枢纽规模随历史时代提升（古典仅近海季风，大航海跨洋，近现代蒸汽轮可全球跨洋直航）
                    const maxKm = shipEra.maxKm;
                    const maxOceanHubKm = shipEra.maxOceanHubKm;
                    // 用真实可通航海洋连通分量判断两座大港是否位于同一片连通海洋
                    const seaBody = new Int32Array(N).fill(-1);
                    if (shipEra.hubLimit > 0 && maxOceanHubKm > 0) {
                        const bfsQ = new Int32Array(N);
                        let bid = 0;
                        for (const p of portWater) {
                            if (p.lake || seaBody[p.cell] >= 0 || shippingWater[p.cell] !== 1 || seaIce[p.cell])
                                continue;
                            let head = 0, tail = 0;
                            seaBody[p.cell] = bid;
                            bfsQ[tail++] = p.cell;
                            while (head < tail) {
                                const u = bfsQ[head++];
                                for (let d = 0; d < 8; d++) {
                                    const v = NB[u * 8 + d];
                                    if (v >= 0 && seaBody[v] < 0 && shippingWater[v] === 1 && !seaIce[v]) {
                                        seaBody[v] = bid;
                                        bfsQ[tail++] = v;
                                    }
                                }
                            }
                            bid++;
                        }
                    }
                    // Neighbouring ports share a catchment. A smaller port on another
                    // coast can be a regional hub without outranking every port worldwide.
                    const hubPorts: any[] = [];
                    if (shipEra.hubLimit && maxOceanHubKm) {
                        const pool = portWater.map((p: any, idx: any) => ({ p, idx, distance: Infinity,
                            rank: 0.65 + tierRank(p.s) * 0.36 + 0.45 * pot[p.s.cell] + (p.s.ancientPort ? .75 : 0) +
                                (p.s.type === 'port' || p.s.type === 'island-port' ? 0.24 : 0) }))
                            .filter((h: any) => !h.p.lake && seaBody[h.p.cell] >= 0);
                        const radius = Math.min(2400, maxOceanHubKm * 0.45);
                        while (hubPorts.length < shipEra.hubLimit && pool.length) {
                            let bestIndex = 0, bestScore = -1;
                            for (const [i, h] of pool.entries()) {
                                const score = h.rank * (0.12 + 0.88 * Math.min(1, h.distance / radius));
                                if (score > bestScore) { bestScore = score; bestIndex = i; }
                            }
                            const hub = pool.splice(bestIndex, 1)[0];
                            hubPorts.push(hub);
                            for (const h of pool) if (seaBody[h.p.cell] === seaBody[hub.p.cell])
                                h.distance = Math.min(h.distance, gcKm(h.p.cell, hub.p.cell));
                        }
                    }
                    for (let hi = 0; hi < hubPorts.length; hi++) {
                        const A = hubPorts[hi];
                        for (let hj = hi + 1; hj < hubPorts.length; hj++) {
                            const B = hubPorts[hj];
                            if (seaBody[A.p.cell] < 0 || seaBody[A.p.cell] !== seaBody[B.p.cell])
                                continue;
                            const key = A.idx < B.idx ? A.idx * 65536 + B.idx : B.idx * 65536 + A.idx;
                            if (best.has(key))
                                continue;
                            const gkm = gcKm(A.p.cell, B.p.cell);
                            if (gkm < 550 || gkm > maxOceanHubKm)
                                continue;
                            // 估测跨洋风流是否顺畅（取中点附近的流/风强度；大航海与近现代允许绕过半岛/海角连线）
                            const ay = (A.p.cell / WSoc) | 0, ax = A.p.cell - ay * WSoc;
                            const by = (B.p.cell / WSoc) | 0, bx = B.p.cell - by * WSoc;
                            let ddx = bx - ax;
                            if (ddx > WSoc / 2) ddx -= WSoc;
                            if (ddx < -WSoc / 2) ddx += WSoc;
                            const mx = ((Math.round(ax + ddx * 0.5) % WSoc) + WSoc) % WSoc, my = Math.round((ay + by) * 0.5);
                            const mi = my * WSoc + mx;
                            const midOpen = shippingWater[mi] === 1 && !seaIce[mi];
                            if (!midOpen && !shipEra.hubCrossLand)
                                continue;
                            const weatherEase = hasWeather && midOpen ? (shipEra.steam ? (0.86 + 0.14 * easeCell[mi]) : Math.min(1.05, easeCell[mi] * 1.05)) : (midOpen ? 1.0 : 1.18);
                            const estC = (gkm / cellKm) * weatherEase;
                            best.set(key, A.idx < B.idx ? [estC, -1, -1, 1] : [estC, -1, -1, 1]);
                        }
                    }
                    // 2b) 新大陆航线：掌握远洋航海（大航海帆船、蒸汽轮船）的时代，新大陆沿岸的主要港口各自与跨洋最近的旧大陆大港开辟跨洋航线。
                    //     新大陆港口多是部落聚落，排不进上面的大港枢纽，单靠枢纽对连接不到新大陆。
                    //     这些航线在历史时间线上要等到远洋航海与新大陆发现之后才开通，并决定哪些国家的船队最先抵达新大陆。
                    if (PSoc.newWorld && shipEra.tier >= 3 && maxOceanHubKm > 0) {
                        const isNWPort = (p: any) => !p.lake && newW[p.s.cell] === 1 && seaBody[p.cell] >= 0;
                        const isOWPort = (p: any) => !p.lake && newW[p.s.cell] !== 1 && seaBody[p.cell] >= 0;
                        const rankOf = (p: any) => tierRank(p.s) * 1000 + (p.s.score || 0) + (p.s.type === 'port' || p.s.type === 'island-port' ? 400 : 0);
                        const nwPorts = portWater.map((p: any, idx: any) => ({ p, idx, rank: rankOf(p) })).filter((h: any) => isNWPort(h.p)).sort((a: any, b: any) => b.rank - a.rank || a.idx - b.idx);
                        const owPorts = portWater.map((p: any, idx: any) => ({ p, idx, rank: rankOf(p) })).filter((h: any) => isOWPort(h.p)).sort((a: any, b: any) => b.rank - a.rank || a.idx - b.idx).slice(0, 60);
                        // 新大陆登陆港：彼此相隔足够远，覆盖新大陆不同海岸
                        const nwPick: any[] = [], nwMax = shipEra.steam ? 7 : 5, nwGap = shipEra.steam ? 1300 : 1700;
                        for (const h of nwPorts) {
                            if (nwPick.length >= nwMax)
                                break;
                            if (nwPick.every((o: any) => gcKm(o.p.cell, h.p.cell) >= nwGap))
                                nwPick.push(h);
                        }
                        const perNW = shipEra.steam ? 3 : 2;
                        for (const B of nwPick) {
                            const near = owPorts.filter((A: any) => seaBody[A.p.cell] === seaBody[B.p.cell])
                                .map((A: any) => ({ A, km: gcKm(A.p.cell, B.p.cell) }))
                                .filter((o: any) => o.km >= 450 && o.km <= maxOceanHubKm)
                                .sort((a: any, b: any) => (a.km - a.A.rank * 0.35) - (b.km - b.A.rank * 0.35));
                            for (const { A, km } of near.slice(0, perNW)) {
                                const key = A.idx < B.idx ? A.idx * 65536 + B.idx : B.idx * 65536 + A.idx;
                                const prev = best.get(key);
                                const estC = km / cellKm;
                                best.set(key, [prev ? Math.min(prev[0], estC) : estC, prev ? prev[1] : -1, prev ? prev[2] : -1, 1, 1]);
                            }
                        }
                    }
                    const edges = [...best.entries()].map(([key, v]: any) => ({
                        a: Math.floor(key / 65536), b: key % 65536, c: v[0], i: v[1], j: v[2], hub: !!v[3], nw: !!v[4]
                    })).filter((ed: any) => ed.c * cellKm < (ed.hub ? maxOceanHubKm : maxKm))
                        .sort((p: any, q2: any) => p.c - q2.c || p.a - q2.a || p.b - q2.b);
                    // 3) 选线：先以大港干线与自然通航骨架连通，再择优补全真正顺风省程的跨洋/季风干线，避免小港间密密麻麻硬连
                    const kk = Math.max(1, ROAD_NEIGHBORS[cfg.transport]);
                    const nP = portWater.length, par = new Int32Array(nP).map((_: any, i: any) => i), deg = new Int32Array(nP), padj: any = Array.from({ length: nP }, () => []);
                    const find = (x: any) => { while (par[x] !== x) {
                        par[x] = par[par[x]];
                        x = par[x];
                    } return x; };
                    const netDist = (a: any, b: any, lim: any) => { const d = new Map<any, any>([[a, 0]]), hp2 = new (Heap as any)(64); hp2.push(a, 0); while (hp2.n) {
                        const u = hp2.pop(), du = hp2.top;
                        if (du !== d.get(u))
                            continue;
                        if (u === b)
                            return du;
                        if (du > lim)
                            break;
                        for (const [v, w] of padj[u]) {
                            const nd = du + w;
                            if (nd < (d.get(v) ?? Infinity)) {
                                d.set(v, nd);
                                hp2.push(v, nd);
                            }
                        }
                    } return Infinity; };
                    const chosen: any[] = [];
                    for (const ed of edges) {
                        const ra = find(ed.a), rb = find(ed.b);
                        const essential = ra !== rb;
                        const majorPair = tierRank(portWater[ed.a].s) + tierRank(portWater[ed.b].s) >= 3;
                        const detourRatio = ed.hub ? (shipEra.steam ? 1.32 : 1.48) : majorPair ? 1.38 : 1.55;
                        const degLim = majorPair ? kk + (shipEra.steam ? 2 : 1) : Math.min(2, kk);
                        if (essential)
                            par[ra] = rb;
                        else if (!ed.nw && (Math.min(deg[ed.a], deg[ed.b]) >= degLim || netDist(ed.a, ed.b, ed.c * detourRatio) <= ed.c * detourRatio))
                            continue;
                        deg[ed.a]++;
                        deg[ed.b]++;
                        padj[ed.a].push([ed.b, ed.c]);
                        padj[ed.b].push([ed.a, ed.c]);
                        chosen.push({ ...ed, essential });
                    }
                    // 4) 有向季风与洋流 A*：对每一对港口同时推演“夏航季 / 冬航季”的去程与返程
                    const stamp = new Int32Array(N), gS = new Float64Array(N), from = new Int32Array(N), hpA = new (Heap as any)(4096);
                    // 多次改进的格子在堆中可能有多条记录，同一代价只需展开一次。
                    const pending = new Uint8Array(N);
                    let stampN = 0;
                    const hWeight = shipEra.hWeight;
                    const hx = (i: number, t: number) => {
                        const yi = (i / WSoc) | 0, yt = (t / WSoc) | 0;
                        let dx = Math.abs((i - yi * WSoc) - (t - yt * WSoc));
                        dx = Math.min(dx, WSoc - dx);
                        return Math.hypot(dx * Math.min(cosL[yi], cosL[yt]), yi - yt) * hWeight;
                    };
                    const routeDir = (s0: number, t0: number, seasonMode: number, isLake: boolean, maxIter = shipEra.maxIter) => {
                        const monthBit = 1 << ((2 + 3 * seasonMode) % 12);
                        if (!isLake && iceWindow && ((iceWindow[s0] | iceWindow[t0]) & monthBit)) return null;
                        stampN++;
                        hpA.n = 0;
                        stamp[s0] = stampN;
                        pending[s0] = 1;
                        gS[s0] = 0;
                        from[s0] = -1;
                        hpA.push(s0, hx(s0, t0));
                        for (let it = 0; hpA.n && it < maxIter; it++) {
                            const i = hpA.pop();
                            if (i === t0)
                                break;
                            if (!pending[i]) continue;
                            pending[i] = 0;
                            const gi = gS[i], y = (i / WSoc) | 0;
                            for (let d = 0; d < 8; d++) {
                                const j = NB[i * 8 + d];
                                if (j < 0 || shippingWater[j] !== shippingWater[i] || seaIce[j])
                                    continue;
                                // 步长和航行系数均为正，已达更低代价的邻格无需再算风向与洋流。
                                const seen = stamp[j] === stampN;
                                if (seen && gi >= gS[j]) continue;
                                if (iceWindow && (iceWindow[j] & monthBit)) continue;
                                const len = stepLength[y * 8 + d];
                                const ng = gi + len * seaStepMul(i, j, y, d, seasonMode, isLake);
                                if (seen && ng >= gS[j])
                                    continue;
                                stamp[j] = stampN;
                                pending[j] = 1;
                                gS[j] = ng;
                                from[j] = i;
                                hpA.push(j, ng + hx(j, t0));
                            }
                        }
                        if (stamp[t0] !== stampN)
                            return null;
                        const path: number[] = [];
                        for (let x = t0; x >= 0; x = from[x])
                            path.push(x);
                        path.reverse();
                        // 统计该航段的真实距离、平均顺流/顺风增益与季风指数
                        let km = 0, rawLen = 0, curAssist = 0, windAssist = 0, monSum = 0;
                        for (let k = 1; k < path.length; k++) {
                            const a = path[k - 1], b = path[k];
                            const stepKm = gcKm(a, b);
                            km += stepKm;
                            const ya = (a / WSoc) | 0, xa = a - ya * WSoc, yb = (b / WSoc) | 0, xb = b - yb * WSoc;
                            let dx = xb - xa;
                            if (dx > WSoc / 2) dx -= WSoc;
                            if (dx < -WSoc / 2) dx += WSoc;
                            const dy = yb - ya, cl = Math.max(0.12, cosL[ya]);
                            const dxp = dx * cl, nrm = Math.hypot(dxp, dy) || 1;
                            rawLen += nrm;
                            if (hasWeather && !isLake) {
                                const ux = dxp / nrm, uy = dy / nrm;
                                const cu = 0.5 * (curX[a] + curX[b]), cv = 0.5 * (curY[a] + curY[b]);
                                const wx = 0.5 * (windX[seasonMode][a] + windX[seasonMode][b]);
                                const wy = 0.5 * (windY[seasonMode][a] + windY[seasonMode][b]);
                                curAssist += (cu * ux + cv * uy) * stepKm;
                                windAssist += (wx * ux + wy * uy) * stepKm;
                                monSum += monIdx[b] * stepKm;
                            }
                        }
                        const denom = Math.max(1, km);
                        return {
                            path, km, cost: gS[t0], season: seasonMode,
                            avgMul: rawLen > 0 ? gS[t0] / rawLen : 1,
                            curScore: curAssist / denom,
                            windScore: windAssist / denom,
                            monScore: monSum / denom
                        };
                    };
                    const recordLane = (path: readonly number[], weight: number = 1) => {
                        for (let k = 1; k < path.length; k++) {
                            const a = path[k - 1], b = path[k];
                            const ya = (a / WSoc) | 0, xa = a - ya * WSoc, yb = (b / WSoc) | 0, xb = b - yb * WSoc;
                            let dx = xb - xa;
                            if (dx > WSoc / 2) dx -= WSoc;
                            if (dx < -WSoc / 2) dx += WSoc;
                            const dy = yb - ya, dxp = dx * Math.max(0.12, cosL[ya]), nrm = Math.hypot(dxp, dy) || 1;
                            const ux = dxp / nrm, uy = dy / nrm;
                            const prev = laneCnt[b];
                            const next = prev + weight;
                            laneDirX[b] = (laneDirX[b] * prev + ux * weight) / next;
                            laneDirY[b] = (laneDirY[b] * prev + uy * weight) / next;
                            laneCnt[b] = Math.min(65000, next);
                        }
                    };
                    const pathDivergence = (pA: readonly number[], pB: readonly number[]) => {
                        const samples = 14;
                        let sum = 0, maxD = 0, cnt = 0;
                        const stepB = Math.max(1, Math.floor(pB.length / 40));
                        for (let s = 2; s < samples - 1; s++) {
                            const ca = pA[Math.floor(s * (pA.length - 1) / samples)];
                            const ya = (ca / WSoc) | 0, xa = ca - ya * WSoc;
                            let bestD = Infinity;
                            for (let j = 0; j < pB.length; j += stepB) {
                                const cb = pB[j], yb = (cb / WSoc) | 0, xb = cb - yb * WSoc;
                                let dx = Math.abs(xa - xb);
                                dx = Math.min(dx, WSoc - dx);
                                const dd = Math.hypot(dx * cosL[ya], ya - yb);
                                if (dd < bestD)
                                    bestD = dd;
                            }
                            if (bestD < Infinity) {
                                sum += bestD;
                                if (bestD > maxD)
                                    maxD = bestD;
                                cnt++;
                            }
                        }
                        return { mean: cnt ? sum / cnt : 0, max: maxD };
                    };
                    function localPassage(ed: any, limitKm: any): any {
                        if (ed.i < 0 || ed.j < 0) return null;
                        const fromA: any[] = [], fromB: any[] = [], A = portWater[ed.a], B = portWater[ed.b];
                        for (let k = ed.i; k >= 0; k = pred[k]) fromA.push(k);
                        for (let k = ed.j; k >= 0; k = pred[k]) fromB.push(k);
                        const path = fromA.reverse().concat(fromB);
                        let km = 0, offshore = 0;
                        for (let i = 1; i < path.length; i++) {
                            km += gcKm(path[i - 1], path[i]);
                            offshore = Math.max(offshore, dCoast[path[i]] * cellKm);
                        }
                        if (km > limitKm || (!A.lake && shipEra.tier <= 1 && offshore > 180)) return null;
                        return { a: A.k, b: B.k, cells: [A.s.cell, ...path, B.s.cell], km,
                            imp: 'regional', mode: 'sea', lake: A.lake, flow: A.lake ? 'lake' : 'coastal', oneWay: false, season: quarters ? -1 : 0 };
                    }
                    // Keep alternate local approaches for ports cut off by the fine shoreline.
                    const primaryPairs = new Set(chosen.map((ed: any) => ed.a * 65536 + ed.b));
                    const reserves = new Uint8Array(nP);
                    for (const ed of edges) {
                        if (ed.i < 0 || ed.j < 0 || (reserves[ed.a] >= 2 && reserves[ed.b] >= 2) || primaryPairs.has(ed.a * 65536 + ed.b)) continue;
                        const link = localPassage(ed, Math.min(1550, maxKm));
                        if (link) { coastalAlternatives.push(link); reserves[ed.a]++; reserves[ed.b]++; }
                    }
                    // 大港干线先铺，奠定洋流与季风主航道；中小港口随后并入主航道
                    chosen.sort((p: any, q2: any) => (tierRank(portWater[q2.a].s) + tierRank(portWater[q2.b].s)) - (tierRank(portWater[p.a].s) + tierRank(portWater[p.b].s)) || p.c - q2.c);
                    for (const ed of chosen) {
                        const A = portWater[ed.a], B = portWater[ed.b];
                        const isLake = A.lake || B.lake;
                        const imp = (tierRank(A.s) + tierRank(B.s) >= 3 || ed.hub) ? 'trunk' : 'regional';
                        const laneW = imp === 'trunk' ? 2 : 1;
                        if (!isLake && ed.c * cellKm < 400 && !ed.hub) {
                            const local = localPassage(ed, Math.min(420, maxKm));
                            if (local && local.cells.every((cell: any) => dCoast[cell] * cellKm <= 100)) {
                                local.imp = imp;
                                recordLane(local.cells.slice(1, -1), laneW);
                                seaRoutes.push(local);
                                continue;
                            }
                        }
                        if (isLake || !hasWeather) {
                            let res = routeDir(A.cell, B.cell, 1, isLake, 180000);
                            const local = res ? { a: A.k, b: B.k, cells: [A.s.cell, ...res.path, B.s.cell], km: res.km,
                                mode: 'sea', lake: isLake, flow: isLake ? 'lake' : 'coastal', oneWay: false, season: quarters ? -1 : 0 } : localPassage(ed, maxKm);
                            if (local && local.km <= maxKm) {
                                local.imp = imp;
                                recordLane(local.cells.slice(1, -1), laneW);
                                seaRoutes.push(local);
                            }
                            continue;
                        }
                        // 各方向独立择季。旧版保持夏冬的求路顺序和同分优先级。
                        const bestPassage = (from: number, to: number) => {
                            const results = (quarters ? [0, 1, 2, 3] : [1, 3]).map(s => routeDir(from, to, s, false));
                            const valid = results.filter(r => r !== null).sort((a, b) => a.cost - b.cost);
                            return [valid[0], valid.at(-1)];
                        };
                        const [ab, abOther] = bestPassage(A.cell, B.cell);
                        const [ba, baOther] = bestPassage(B.cell, A.cell);
                        if (!ab && !ba) {
                            const local = localPassage(ed, maxKm);
                            if (local) { local.imp = imp; seaRoutes.push(local); }
                            continue;
                        }
                        // 航程上限校验：避免早期时代绕出远超当时船只能力的超远洋航线
                        const routeCapKm = (ed.hub ? maxOceanHubKm : maxKm) * 1.28;
                        const bestKm = Math.min(ab ? ab.km : Infinity, ba ? ba.km : Infinity);
                        if (bestKm > routeCapKm && !(ed.essential && bestKm <= Math.max(maxKm * 1.4, 1500)))
                            continue;
                        // 非必需捷径若去返双程都严重逆风逆流（无季风/洋流助力），舍弃硬连
                        if (!ed.essential && !ed.nw && ab && ba && Math.min(ab.avgMul, ba.avgMul) > shipEra.rejectAvgMul)
                            continue;
                        if (ab && ba) {
                            const div = pathDivergence(ab.path, ba.path);
                            const minKm = Math.min(ab.km, ba.km);
                            const divScale = WSoc / 1088;
                            const isGyreSplit = shipEra.gyreSplit && minKm >= 480 && div.mean >= 6.5 * divScale && div.max >= 12 * divScale;
                            const isIndSplit = isInd && minKm >= 2400 && div.mean >= 11.0 * divScale && div.max >= 20 * divScale;
                            if (isGyreSplit || isIndSplit) {
                                // 洋流/信风/西风环流双轨：去程与返程分别顺着不同的流带与风带弯曲成环
                                recordLane(ab.path, laneW);
                                recordLane(ba.path, laneW);
                                seaRoutes.push({ a: A.k, b: B.k, cells: [A.s.cell].concat(ab.path, [B.s.cell]), km: ab.km, imp, mode: 'sea', lake: false, flow: 'gyre', oneWay: true, season: ab.season });
                                seaRoutes.push({ a: B.k, b: A.k, cells: [B.s.cell].concat(ba.path, [A.s.cell]), km: ba.km, imp, mode: 'sea', lake: false, flow: 'gyre', oneWay: true, season: ba.season });
                            }
                            else {
                                // 季风往返航道：冬夏换季反航、处于真正季风逆转海区且换季带来可观省程；否则按洋流主干或沿岸航线归类
                                const abGain = abOther ? (abOther.cost - ab.cost) / Math.max(1e-6, abOther.cost) : 0;
                                const baGain = baOther ? (baOther.cost - ba.cost) / Math.max(1e-6, baOther.cost) : 0;
                                const monsoonFlip = minKm >= 260 && ab.season !== ba.season && Math.max(ab.monScore, ba.monScore) >= 0.34 && (abGain >= 0.10 || baGain >= 0.10);
                                const pick = ab.cost <= ba.cost ? ab : ba;
                                const fromPort = pick === ab ? A : B, toPort = pick === ab ? B : A;
                                const strongCur = minKm >= 260 && pick.curScore >= 0.14;
                                const flow = monsoonFlip ? 'monsoon' : strongCur ? 'current' : 'coastal';
                                const oneWay = !monsoonFlip && (Math.abs(ab.avgMul - ba.avgMul) > 0.24 || (strongCur && Math.abs(ab.cost - ba.cost) / Math.max(1e-6, Math.min(ab.cost, ba.cost)) > 0.18));
                                recordLane(pick.path, laneW);
                                seaRoutes.push({ a: fromPort.k, b: toPort.k, cells: [fromPort.s.cell].concat(pick.path, [toPort.s.cell]), km: pick.km, imp, mode: 'sea', lake: false, flow, oneWay, season: pick.season });
                            }
                        }
                        else {
                            const pick = (ab || ba)!, fromPort = ab ? A : B, toPort = ab ? B : A;
                            recordLane(pick.path, laneW);
                            seaRoutes.push({ a: fromPort.k, b: toPort.k, cells: [fromPort.s.cell].concat(pick.path, [toPort.s.cell]), km: pick.km, imp, mode: 'sea', lake: false, flow: pick.curScore >= 0.16 ? 'current' : 'coastal', oneWay: true, season: pick.season });
                        }
                    }
                }
            }
            return { allNodes, roads: retainedRoads, reserveRoads, ports, seaRoutes, coastalAlternatives };
        }
        function countryTransport(draft: any) {
            const ports = settlements.map((site: any, i: any) => [site, i]).filter(([s]: any) => s.type === 'port' || s.type === 'island-port' || s.type === 'lake-port' || s.coastalTrue);
            const cityIndex = new Map<any, any>(settlements.map((s: any, i: any) => [s.creation, i]));
            const seaRoutes: any[] = [];
            for (const road of draft) {
                if (road.kind !== 'water' || road.needsRebuild || !cityIndex.has(road.a) || !cityIndex.has(road.b))
                    continue;
                let km = 0;
                for (let i = 2; i < road.pts.length; i += 2) {
                    let dx = road.pts[i] - road.pts[i - 2];
                    dx -= WSoc * Math.round(dx / WSoc);
                    const dy = road.pts[i + 1] - road.pts[i - 1], lat = (0.5 - (road.pts[i + 1] + road.pts[i - 1]) / (2 * HSoc)) * Math.PI;
                    km += cellKm * Math.hypot(dx * Math.cos(lat), dy);
                }
                seaRoutes.push({ a: cityIndex.get(road.a), b: cityIndex.get(road.b), km });
            }
            return { roads: draftLandRoutes(draft), ports, seaRoutes, coastalAlternatives: [] };
        }
        const network = options.countryRoads ? countryTransport(options.countryRoads) : transportNetwork(settlements, true, true);
        const { roads, ports, seaRoutes } = network;
        const allNodes: any = 'allNodes' in network ? network.allNodes : undefined;
        const roadTier = new Uint8Array(N);
        for (const r of roads) {
            const t = r.imp === 'trunk' ? 1 : r.imp === 'regional' ? 2 : 3;
            for (const c of r.cells)
                if (!roadTier[c] || roadTier[c] > t)
                    roadTier[c] = t;
        }
        const accessFinal = accessibility(roads, ports.map(([s]: any) => s.cell));
        // 桥梁：道路穿越 2 级以上河流
