        // ================= 5. 自然通道与建城条件 =================
        progress('人文 · 山口与沿岸选址', 0.89);
        const broad = boxBlur(eN, 3);
        function boxBlur(a, r) { const out = new Float32Array(N), tmp = new Float32Array(N); for (let y = 0; y < H; y++) {
            let s = 0;
            for (let k = -r; k <= r; k++)
                s += a[y * W + ((k + W) % W)];
            for (let x = 0; x < W; x++) {
                tmp[y * W + x] = s / (2 * r + 1);
                s += a[y * W + ((x + r + 1) % W)] - a[y * W + ((x - r + W) % W)];
            }
        } for (let x = 0; x < W; x++)
            for (let y = 0; y < H; y++) {
                let s = 0, n = 0;
                for (let k = -r; k <= r; k++) {
                    const yy = y + k;
                    if (yy < 0 || yy >= H)
                        continue;
                    s += tmp[yy * W + x];
                    n++;
                }
                out[y * W + x] = s / n;
            } return out; }
        // 过河：进入/离开 2 级以上河流格时的桥梁代价
        const crossCost = (i, j) => { const a = order[i], b = order[j]; if (a === b)
            return 0; const m = Math.max(a, b); return m >= 4 ? 7 : m >= 3 ? 4 : m >= 2 ? 1.6 : 0.4; };
        // 成本空间 Voronoi 路网：一次多源 Dijkstra，邻接即候选边
        function buildNetwork(nodes, level, opts = {}) {
            const label = new Int32Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1);
            const hp = new Heap(N);
            const discount = opts.discount || null;
            nodes.forEach((nd, k) => { if (dist[nd.cell] === 0) {
                nd.alias = label[nd.cell];
                return;
            } label[nd.cell] = k; dist[nd.cell] = 0; hp.push(nd.cell, 0); });
            const ec = (i, j, d) => (0.5 * (roadFr[i] + roadFr[j]) * (discount ? (1 - 0.45 * Math.max(discount[i], discount[j])) : 1) + crossCost(i, j) + Math.abs(e[j] - e[i]) / 160) * DL[d] * (d === 1 || d === 6 ? 1 : cosL[(i / W) | 0] * 0.5 + 0.5); // 爬升代价：道路走河谷与山口，不直翻山体
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dist[i])
                    continue;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || roadFr[j] === Infinity)
                        continue;
                    const nc = c + ec(i, j, d);
                    if (nc < dist[j]) {
                        dist[j] = nc;
                        label[j] = label[i];
                        pred[j] = i;
                        hp.push(j, nc);
                    }
                }
            }
            const best = new Map();
            for (let i = 0; i < N; i++) {
                const a = label[i];
                if (a < 0)
                    continue;
                for (const d of [2, 4, 6, 7]) {
                    const j = NB[i * 8 + d];
                    if (j < 0)
                        continue;
                    const b = label[j];
                    if (b < 0 || b === a)
                        continue;
                    const c = dist[i] + dist[j] + ec(i, j, d);
                    const key = a < b ? a * 65536 + b : b * 65536 + a;
                    const o = best.get(key);
                    if (!o || c < o[0])
                        best.set(key, a < b ? [c, i, j] : [c, j, i]);
                }
            }
            const edges = [...best.entries()].map(([key, [c, i, j]]) => ({ a: Math.floor(key / 65536), b: key % 65536, c, i, j }));
            edges.sort((p, q2) => p.c - q2.c);
            // Regional markets justify alternate roads. Sparse hinterlands retain a physical backbone.
            const k = ROAD_NEIGHBORS[level], keep = new Set();
            const market = nodes.map(node => {
                const i = node.cell, city = node.s;
                const people = density[i] / (density[i] + Math.max(0.01, meanDensity));
                const urban = !city ? 0 : city.tier === 'metropolis' ? 1 : city.tier === 'city' ? 0.8 : 0.35;
                const clearing = 1 - 0.52 * woodland[i] / 255 - 0.20 * wetStress[i] / 255;
                return (0.54 * people + 0.30 * pot[i] + 0.16 * urban) * clearing;
            });
            const inc = Array.from({ length: nodes.length }, () => []);
            edges.forEach((edge, index) => {
                inc[edge.a].push(index);
                inc[edge.b].push(index);
            });
            for (let n = 0; n < nodes.length; n++) {
                const score = index => {
                    const edge = edges[index], other = edge.a === n ? edge.b : edge.a;
                    return edge.c / (0.72 + 0.78 * market[other]);
                };
                inc[n].sort((a, b) => score(a) - score(b) || a - b);
                const count = Math.max(1, Math.round(k - 1.55 + 3.1 * market[n]));
                for (const index of inc[n].slice(0, count)) keep.add(index);
            }
            const parent = nodes.map((_, i) => i);
            const find = x => { while (parent[x] !== x) {
                parent[x] = parent[parent[x]];
                x = parent[x];
            } return x; };
            for (const idx of keep) {
                const ed = edges[idx];
                parent[find(ed.a)] = find(ed.b);
            }
            edges.forEach((ed, idx) => { if (keep.has(idx))
                return; const ra = find(ed.a), rb = find(ed.b); if (ra !== rb) {
                parent[ra] = rb;
                keep.add(idx);
            } });
            const out = [];
            for (const idx of keep) {
                const ed = edges[idx];
                const pa = [];
                let x = ed.i;
                while (x >= 0) {
                    pa.push(x);
                    x = pred[x];
                }
                const pb = [];
                x = ed.j;
                while (x >= 0) {
                    pb.push(x);
                    x = pred[x];
                }
                out.push({ a: ed.a, b: ed.b, cost: ed.c, cells: pa.reverse().concat(pb) });
            }
            return { routes: out, label, dist, component: nodes.map((_, i) => find(i)) };
        }
        // 机会节点：发源地、海岸登陆点、河流汇口、山口、资源点
        const anchors = [];
        {
            const occ = [];
            const add = (c, kind, s) => { anchors.push({ cell: c, kind, score: s }); occ.push(c); };
            civSeeds.forEach(s => { if (s.primary)
                add(s.cell, 'hearth', s.strength); });
            const count = Math.max(4, Math.min(96, 2 * civSeeds.filter(s => s.primary).length)), spacing = Math.max(3, Math.min(W, H) / 36);
            const sel = (kind, mask, score, quota) => spacedSelect(byScore(mask, score), quota, spacing, occ.slice()).forEach(c => add(c, kind, score[c]));
            const shelter = boxBlur(Float32Array.from(domain), 2);
            const s1 = new Float32Array(N);
            for (let i = 0; i < N; i++)
                s1[i] = pot[i] + 0.6 * shelter[i];
            sel('coastal-landing', Uint8Array.from(oceanCoast, (v, i) => v && domain[i] ? 1 : 0), s1, count);
            const s2 = new Float32Array(N);
            for (let i = 0; i < N; i++)
                s2[i] = pot[i] + order[i] / 8;
            sel('river-junction', Uint8Array.from(incoming, (v, i) => v >= 2 && order[i] && domain[i] ? 1 : 0), s2, count >> 1);
            const saddle = new Uint8Array(N), s3 = new Float32Array(N);
            for (let y = 2; y < H - 2; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!domain[i] || eN[i] < 0.15)
                        continue;
                    const nn = broad[i - 2 * W], ss = broad[i + 2 * W], ee = broad[y * W + (x + 2) % W], ww = broad[y * W + (x - 2 + W) % W], b = broad[i];
                    const ns = Math.min(nn, ss) - b, ew = Math.min(ee, ww) - b;
                    if ((ns > 0 && Math.max(ee, ww) < b) || (ew > 0 && Math.max(nn, ss) < b)) {
                        saddle[i] = 1;
                        s3[i] = Math.max(ns, ew) + pot[i] * 0.1;
                    }
                }
            sel('pass', saddle, s3, count >> 1);
            const maxima = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                if (!domain[i] || pot[i] < 0.55)
                    continue;
                let m = true;
                for (let d = 0; d < 8 && m; d++) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && pot[j] > pot[i])
                        m = false;
                }
                maxima[i] = m ? 1 : 0;
            }
            sel('resource', maxima, pot, count);
        }
        // Before cities exist, accessibility comes from natural gateways and confluences.
        const gateways = new Uint8Array(N);
        for (const a of anchors)
            if (a.kind !== 'resource')
                gateways[a.cell] = 1;
        const access = proximity(gateways, Math.max(3, Math.round(Math.min(W, H) / 64)));
        const inRouteCulture = options.routeCulture == null ? null : i => options.fineCultures[i] === options.routeCulture;
        const roadFr = options.citiesOnly || theme === 'religion' ? null : new Float32Array(N);
        if (roadFr) {
            const riverCorr = proximity(order, 2);
            for (let i = 0; i < N; i++) {
                if (!domain[i] || eN[i] > 0.88) {
                    roadFr[i] = Infinity;
                    continue;
                }
                if (inRouteCulture) {
                    const p = Math.floor(i / W) * 2 * FW + (i % W) * 2;
                    if (!(inRouteCulture(p) || inRouteCulture(p + 1) || inRouteCulture(p + FW) || inRouteCulture(p + FW + 1))) {
                        roadFr[i] = Infinity;
                        continue;
                    }
                }
                const h = eN[i];
                const pull = density[i] / (density[i] + Math.max(0.01, meanDensity));
                const marsh = wetStress[i] / 255 * (1 - smoothstep(0.01, 0.055, slopeN[i]));
                const upkeep = 0.65 * woodland[i] / 255 + 0.70 * marsh + 0.45 * (1 - pull);
                roadFr[i] = Math.max(0.72, 1 + upkeep - 0.60 * pull + 12 * clamp(h - 0.25, 0, 0.75) + 60 * Math.pow(clamp(h - 0.42, 0, 0.58), 2) + 76 * slopeN[i] * 0.45 + 30 * clamp(h - broad[i], 0, 1) + 1.6 * (1 - pot[i]) - 0.48 * riverCorr[i] - 0.42 * clamp(order[i] / 3, 0, 1)) * siting.roads[i];
            }
        }
        if (theme !== 'religion')
            routeSurface = G.NavigationOverland.surface(P, Hy, inRouteCulture);
        function locatedCities(cities, scores) {
            const sites = [];
            for (const c of cities) {
                const cell = Math.floor(c.y) * W + ((Math.floor(c.x) % W) + W) % W;
                const type = c.type ?? (oceanCoast[cell] ? 'port' : lakeCoast[cell] ? 'lake-port' : order[cell] || [1, 3, 4, 6].some(d => order[NB[cell * 8 + d]]) ? 'river-city' : 'market');
                sites.push({ cell, score: Math.max(0.01, scores?.[cell] || 0.3), type,
                    tier: c.size === 'metropolis' ? 'metropolis' : c.size === 'town' ? 'town' : 'city',
                    role: 'urban', creation: c.id, name: c.name, pop: c.pop, existing: c.existing ?? (Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation)), editX: c.x * 2, editY: c.y * 2,
                    fx: c.x * 2, fy: c.y * 2, fcell: Math.floor(c.y * 2) * FW + Math.floor(c.x * 2), coastalTrue: !!oceanCoast[cell] });
            }
            return sites;
        }
        function accessibility(routes, ports) {
            const corr = new Float32Array(N);
            for (const r of routes) {
                const v = r.imp === 'trunk' ? 0.86 : r.imp === 'regional' ? 0.68 : 0.46;
                for (const c of r.cells)
                    if (corr[c] < v)
                        corr[c] = v;
            }
            for (const p of ports)
                corr[p] = Math.max(corr[p], 0.7);
            for (let pass = 0; pass < 3; pass++) {
                const nx = Float32Array.from(corr);
                for (let i = 0; i < N; i++) {
                    let m = corr[i];
                    for (const d of [1, 3, 4, 6]) {
                        const j = NB[i * 8 + d];
                        if (j >= 0 && corr[j] * 0.8 > m)
                            m = corr[j] * 0.8;
                    }
                    nx[i] = m;
                }
                corr.set(nx);
            }
            return corr;
        }
        if (options.transportKinds) {
            const sites = locatedCities(options.transportCities).filter(s => !inRouteCulture || inRouteCulture(s.fcell));
            const network = transportNetwork(sites, options.transportKinds.includes('land'), options.transportKinds.includes('water'));
            const routes = refineTransport(sites, network, sites, [], null);
            if (options.transportKinds.includes('land')) {
                const cities = sites.map(s=>({ x:s.fx, y:s.fy, tier:s.tier }));
                for (const r of connectRoads(P, Hy, cities, routes.roadRecords, routeSurface)) {
                    routes.roadRecords.push({...r, a:sites[r.sa].cell, b:sites[r.sb].cell, cells:[]});
                    routes.roadOut[r.imp].push(...r.lines);
                }
            }
            return { cities: sites, roads: routes.roadOut, hist: { roads: routes.roadRecords, seaLanes: routes.seaLanes } };
        }
