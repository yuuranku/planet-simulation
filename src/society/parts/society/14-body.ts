        // ================= 9. 国家 =================
        progressSoc('人文 · 国家形成', 0.92);
        const urban = settlements.filter((s: {tier: string}) => s.tier !== 'site');
        const mayFound = (cell: number) => civLib[civ[cell] - 1]?.social?.canFound !== false;
        const byCiv = new Map();
        for (const s of urban) {
            const c = civ[s.cell];
            if (c > 0 && mayFound(s.cell)) {
                if (!byCiv.has(c))
                    byCiv.set(c, []);
                byCiv.get(c).push(s);
            }
        }
        for (const a of byCiv.values())
            a.sort((p: { score: number }, q2: { score: number }) => q2.score - p.score);
        let stateCount = Math.min(cfg.countries, urban.length);
        const civPop = new Map(), civUrb = new Map(), civAcc = new Map();
        for (let i = 0; i < N; i++) {
            const c = civ[i];
            if (!byCiv.has(c))
                continue;
            civPop.set(c, (civPop.get(c) || 0) + weight[i]);
            civAcc.set(c, (civAcc.get(c) || 0) + weight[i] * accessFinal[i]);
        }
        for (const [c, a] of byCiv)
            civUrb.set(c, a.reduce((s: number, x: any) => s + x.score, 0));
        const shares = (m: any): any => { const t = [...m.values()].reduce((a, b) => a + b, 0) || 1; return new Map([...m].map(([k, v]) => [k, v / t])); };
        const sP = shares(civPop), sU = shares(civUrb), sA = shares(civAcc);
        const profileMul = (c: number) => ({ pastoral: 0.7, 'new-world': 0.55, tribal: 0.75, maritime: 1.15, highland: 1.1, agrarian: 1 } as any)[subsistence[c - 1]] || 1;
        const qw: any = new Map([...byCiv.keys()].map(c => [c, (0.46 * sP.get(c) + 0.36 * sU.get(c) + 0.18 * (sA.get(c) || 0)) * profileMul(c)]));
        const quotas = new Map();
        {
            const keys = [...byCiv.keys()];
            const tw = keys.reduce((s, c) => s + qw.get(c), 0) || 1;
            let used = 0;
            const rem = [];
            for (const c of keys) {
                const exact = stateCount * qw.get(c) / tw;
                let v = Math.max(1, Math.floor(exact));
                v = Math.min(v, byCiv.get(c).length);
                quotas.set(c, v);
                used += v;
                rem.push([exact - Math.floor(exact), c]);
            }
            rem.sort((a, b) => b[0] - a[0]);
            for (const [, c] of rem) {
                if (used >= stateCount)
                    break;
                if (quotas.get(c) < byCiv.get(c).length) {
                    quotas.set(c, quotas.get(c) + 1);
                    used++;
                }
            }
            stateCount = used;
        }
        // 状态形成场
        const { stateFr, stateTrans, maxDen } = administrativeCosts(accessFinal, language);
        // 有治理的核心腹地（有界可达）
        const urbanSeeds = urban.filter((s: any) => civ[s.cell] > 0).map((s: any) => ({ cell: s.cell, strength: 1, domain: civ[s.cell] }));
        const nuclei = territory(urbanSeeds, { valid: domain, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ, max: 11.5 * kmScale * 3 }).labels;
        if (PSoc.newWorld) {
            const nwSeeds = urbanSeeds.filter((sd: any) => newW[sd.cell]);
            if (nwSeeds.length) {
                const nw = territory(nwSeeds, { valid: domain, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ, max: 11.5 * kmScale * 9 }).labels;
                for (let i = 0; i < N; i++)
                    if (nw[i] && newW[i])
                        nuclei[i] = 1;
            }
        }
        // 无国家边疆（游牧、部族与弱治理带）
        const FRONTIER_FS = 2.3; // 约相当于类地世界三成的可居土地；草原荒漠、密林冻原多的世界边疆更广
        const frontier = new Uint8Array(N);
        {
            let nwFront = 0;
            if (era !== 'industrial')
                for (let i = 0; i < N; i++)
                    if (newW[i] && domain[i] && !nuclei[i])
                        nwFront++;
            // 边疆的多少由地理决定：人烟稀少、交通不便、土地贫瘠的草原、荒漠、密林、冻原与高山才是无国家的边疆（不再按问卷给定的比例划出）
            const legacyTarget = Number.isFinite(cfg.tribal) ? Math.max(0, Math.round(validCount * cfg.tribal) - nwFront) : null;
            const prop = new Float32Array(N);
            for (let i = 0; i < N; i++)
                if (domain[i]) {
                    const b = biome[i];
                    prop[i] = 0.94 * (1 - density[i] / maxDen) + 0.76 * (1 - accessFinal[i]) + 0.56 * (1 - pot[i]) + 0.48 * (b === 3 || b === 9 ? 1 : 0) + 0.42 * (b === 7 || b === 8 ? 1 : 0) + 0.32 * (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13 ? 1 : 0) + 0.58 * (b === 1 || b === 12 ? 1 : 0) + 0.42 * clampSoc((eN[i] - 0.42) / 0.34, 0, 1) + 0.3 * clampSoc((0.1 - annualN[i]) / 0.1, 0, 1) + 0.28 * (civ[i] <= 0 ? 1 : 0) - 0.16 * clampSoc(order[i] / 5, 0, 1);
                }
            const r = Math.max(4, Math.round(Math.min(WSoc, HSoc) / 54 * 1.4));
            const sup = boxBlur(Float32Array.from(domain), r), mac = boxBlur(prop, r);
            const fs = new Float32Array(N);
            for (let i = 0; i < N; i++)
                if (domain[i]) {
                    let mx = 0;
                    for (let d = 0; d < 8; d++)
                        mx = Math.max(mx, stateTrans[d * N + i]);
                    fs[i] = 0.82 * (sup[i] > 1e-6 ? mac[i] / sup[i] : 0) + 0.18 * prop[i] + 0.012 * mx;
                }
            const protectedC = new Uint8Array(N);
            for (const s of urban) {
                protectedC[s.cell] = 1;
                for (let d = 0; d < 8; d++) {
                    const j = NB[s.cell * 8 + d];
                    if (j >= 0)
                        protectedC[j] = 1;
                }
            }
            const cand = [];
            for (let i = 0; i < N; i++) {
                if (!domain[i] || protectedC[i] || nuclei[i])
                    continue;
                const rel = density[i] / Math.max(meanDensity, 1e-9);
                const settled = rel >= 0.75 || (rel >= 0.45 && (accessFinal[i] >= 0.25 || pot[i] >= 0.45));
                if (settled)
                    continue;
                cand.push(i);
            }
            cand.sort((a, b) => fs[b] - fs[a]);
            const take = legacyTarget !== null ? Math.min(legacyTarget, cand.length) : cand.filter(i => fs[i] >= FRONTIER_FS).length;
            for (let k = 0; k < take; k++)
                frontier[cand[k]] = 1;
            // 新大陆：未治理部分全部为边疆
            for (let i = 0; i < N; i++)
                if (newW[i] && domain[i] && !nuclei[i] && era !== 'industrial')
                    frontier[i] = 1;
            // 去掉零碎小块
            const comp = components(frontier), size = new Int32Array(comp.count + 1);
            for (let i = 0; i < N; i++)
                size[comp[i]]++;
            const minC = Math.max(12, Math.round(validCount * 0.0004));
            for (let i = 0; i < N; i++)
                if (frontier[i] && size[comp[i]] < minC)
                    frontier[i] = 0;
        }
        const governed = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            governed[i] = domain[i] && !frontier[i] && civ[i] > 0 ? 1 : 0;
        // 城市腹地（控制区）→ 按自然分隔切成微区
        const ctrlSeeds = urban.filter((s: any) => governed[s.cell]).map((s: any) => ({ cell: s.cell, strength: clampSoc(0.92 + 0.18 * s.score + 0.12 * accessFinal[s.cell], 0.82, 1.35), domain: civ[s.cell], s }));
        const CT = territory(ctrlSeeds, { valid: governed, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ });
        // 自然分隔：跨越强屏障（≥ 阈值）的邻接被切断
        const BARRIER = 14 * 0.35;
        const region = new Int32Array(N).fill(0);
        let nReg = 0;
        {
            const st = new Int32Array(N);
            for (let s = 0; s < N; s++) {
                if (!CT.labels[s] || region[s])
                    continue;
                nReg++;
                let t = 0;
                st[t++] = s;
                region[s] = nReg;
                const lb = CT.labels[s];
                while (t) {
                    const i = st[--t];
                    for (const d of [1, 3, 4, 6]) {
                        const j = NB[i * 8 + d];
                        if (j < 0 || region[j] || CT.labels[j] !== lb)
                            continue;
                        if (stateTrans[d * N + i] >= BARRIER)
                            continue;
                        region[j] = nReg;
                        st[t++] = j;
                    }
                }
            }
        }
        // 合并过碎的微区（< 3 格）到同腹地邻区
        const regCtrl = new Int32Array(nReg + 1), regSize = new Int32Array(nReg + 1), regRes = new Float64Array(nReg + 1), regCiv = new Int32Array(nReg + 1), regArea = new Float64Array(nReg + 1);
        for (let i = 0; i < N; i++) {
            const r = region[i];
            if (!r)
                continue;
            regCtrl[r] = CT.labels[i];
            regSize[r]++;
            regCiv[r] = civ[i];
            regArea[r] += areaSoc[(i / WSoc) | 0];
            regRes[r] += 0.52 * density[i] / maxDen + 0.28 * pot[i] + 0.2 * accessFinal[i];
        }
        for (let i = 0; i < N; i++) {
            const r = region[i];
            if (!r || regSize[r] >= 3)
                continue;
            for (const d of [1, 3, 4, 6]) {
                const j = NB[i * 8 + d];
                if (j >= 0 && region[j] && region[j] !== r && regCtrl[region[j]] === regCtrl[r] && regSize[region[j]] >= 3) {
                    region[i] = region[j];
                    break;
                }
            }
        }
        // 区块邻接图
        const edgesMap = new Map();
        for (let i = 0; i < N; i++) {
            const a = region[i];
            if (!a)
                continue;
            for (const d of [4, 6]) {
                const j = NB[i * 8 + d];
                if (j < 0)
                    continue;
                const b = region[j];
                if (!b || b === a || regCiv[a] !== regCiv[b])
                    continue;
                const key = a < b ? a * 1048576 + b : b * 1048576 + a;
                let ed = edgesMap.get(key);
                if (!ed) {
                    ed = { a: Math.min(a, b), b: Math.max(a, b), n: 0, sum: 0, hard: 0, road: 0, min: Infinity };
                    edgesMap.set(key, ed);
                }
                const v = stateTrans[d * N + i] / 0.35;
                ed.n++;
                ed.sum += v;
                if (v >= 5)
                    ed.hard++;
                ed.road += Math.min(accessFinal[i], accessFinal[j]);
                ed.min = Math.min(ed.min, v);
            }
        }
        const gEdges = [...edgesMap.values()].map(ed => { const mean = ed.sum / ed.n, hard = ed.hard / ed.n, rd = ed.road / ed.n; return { ...ed, mean, hardShare: hard, roadShare: rd, cross: Math.max(0.25, 0.85 + 0.62 * ed.min * 0.2 + 0.1 * mean * 0.2 + 0.85 * hard - 0.55 * rd) }; });
        const adj: any[] = Array.from({ length: nReg + 1 }, () => []);
        gEdges.forEach((ed: any) => { adj[ed.a].push([ed.b, ed]); adj[ed.b].push([ed.a, ed]); });
        // 区块之间的行进天数估计
        const regDays = (ed: any) => { const dist = 0.5 * (Math.sqrt(regArea[ed.a]) + Math.sqrt(regArea[ed.b])); const r = clampSoc(ed.roadShare, 0, 1); return Math.max(0.01, dist * ((1 - r) / AD.walk + r / AD.road) * (1 + 0.12 * ed.cross)); };
        // 选择国家核心（跨自然分区优先）
        const cores: any[] = [];
        for (const [c, list] of byCiv) {
            const quota = quotas.get(c) || 0;
            if (!quota)
                continue;
            let cells = 0;
            for (let i = 0; i < N; i++)
                if (governed[i] && civ[i] === c)
                    cells++;
            const minD = Math.max(1, Math.sqrt(Math.max(cells, 1) / quota) * 0.42 * 1.6);
            const ranked = list.filter((s: any) => region[s.cell]).sort((a: any, b: any) => (b.score + 0.3 * accessFinal[b.cell] + (b.tier === 'metropolis' ? 0.16 : b.tier === 'city' ? 0.08 : 0)) - (a.score + 0.3 * accessFinal[a.cell] + (a.tier === 'metropolis' ? 0.16 : a.tier === 'city' ? 0.08 : 0)));
            const sel: any[] = [], def: any[] = [];
            for (const s of ranked) {
                if (sel.length >= quota)
                    break;
                if (sel.every(o => region[o.cell] !== region[s.cell] && gdist(o.cell, s.cell) >= minD))
                    sel.push(s);
                else
                    def.push(s);
            }
            for (const s of def) {
                if (sel.length >= quota)
                    break;
                if (sel.every(o => region[o.cell] !== region[s.cell]))
                    sel.push(s);
            }
            sel.forEach(s => cores.push({ s, civ: c }));
        }
        // 国家实力
        {
            const byC = new Map();
            cores.forEach((k: any) => { if (!byC.has(k.civ))
                byC.set(k.civ, []); byC.get(k.civ).push(k); });
            for (const [c, list] of byC) {
                const vals = list.map((k: any) => k.s.score), lo = Math.min(...vals), span = Math.max(Math.max(...vals) - lo, 1e-12);
                const sorted = list.slice().sort((a: any, b: any) => b.s.score - a.s.score);
                const major = Math.max(1, Math.round(list.length * 0.18));
                list.forEach((k: any) => { k.strength = clampSoc(0.72 + 0.6 * (k.s.score - lo) / span + 0.24 * accessFinal[k.s.cell] + (sorted.indexOf(k) < major ? 0.35 : 0) + (k.s.cell === civSeeds[c - 1].cell ? 0.4 : 0), 0.68, 1.75); });
            }
        }
        // 区块图上的国家扩张（优先队列近似原版同步轮次）
        function formStates(coreList: any) {
            const owner = new Int32Array(nReg + 1), cost = new Float64Array(nReg + 1).fill(Infinity), days = new Float64Array(nReg + 1).fill(Infinity), depth = new Int32Array(nReg + 1);
            const nS = coreList.length, res = new Float64Array(nS + 1), cnt = new Int32Array(nS + 1), budget = new Float64Array(nS + 1), cap = new Float64Array(nS + 1);
            const meanArea = regArea.reduce((a: number, b: number) => a + b, 0) / Math.max(1, nReg);
            const hp = new (Heap as any)(1024), prop: any[] = [];
            coreList.forEach((k: any, idx: number) => { const st = idx + 1, r = region[k.s.cell]; if (owner[r])
                return; owner[r] = st; cost[r] = 0; days[r] = 0; res[st] = Math.max(0.05, regRes[r]); cnt[st] = 1; budget[st] = AD.response * k.strength * (1 + 0.18 * Math.log1p(regRes[r] / 10)) * (era === 'industrial' ? 3.5 : 1); });
            // 软容量：同文明区块数 × 实力权重
            {
                const civRegions = new Map();
                for (let r = 1; r <= nReg; r++)
                    civRegions.set(regCiv[r], (civRegions.get(regCiv[r]) || 0) + 1);
                const byC = new Map();
                coreList.forEach((k: any, idx: number) => { if (!byC.has(k.civ))
                    byC.set(k.civ, []); byC.get(k.civ).push(idx + 1); });
                for (const [c, sts] of byC) {
                    const w = sts.map((st: number) => Math.pow(coreList[st - 1].strength, 1.35) * Math.pow(Math.max(0.2, regRes[region[coreList[st - 1].s.cell]] / 10), 0.28));
                    const tw = w.reduce((a: number, b: number) => a + b, 0);
                    sts.forEach((st: number, k: number) => cap[st] = Math.max(1, (civRegions.get(c) || 1) * w[k] / tw));
                }
            }
            const score = (st: number, parent: number, target: number, ed: any) => {
                const k = coreList[st - 1], power = k.strength * (1 + 0.16 * Math.log1p(res[st]));
                const load = cnt[st] / cap[st], dep = depth[parent] + 1;
                const travel = (0.5 + Math.sqrt(Math.max(1, regArea[target]) / meanArea)) / Math.max(0.35, power);
                const nd = days[parent] + regDays(ed);
                return cost[parent] + ed.cross + travel + 0.3 * load * load + 0.055 * dep * dep - 0.16 * Math.log1p(regRes[target]) - 0.1 * Math.log1p(ed.n) + 0.6 * nd / Math.max(1, budget[st]);
            };
            const offer = (parent: number) => { const st = owner[parent]; for (const [t, ed] of adj[parent]) {
                if (owner[t])
                    continue;
                const nd = days[parent] + regDays(ed);
                if (nd > budget[st])
                    continue;
                prop.push([st, parent, t, ed]);
                hp.push(prop.length - 1, score(st, parent, t, ed));
            } };
            for (let r = 1; r <= nReg; r++)
                if (owner[r])
                    offer(r);
            while (hp.n) {
                const pi = hp.pop(), sv = hp.top;
                const [st, parent, t, ed] = prop[pi];
                if (owner[t])
                    continue;
                const now = score(st, parent, t, ed);
                if (now > sv + 1e-9 && hp.n && now > hp.v[0]) {
                    prop.push([st, parent, t, ed]);
                    hp.push(prop.length - 1, now);
                    continue;
                }
                owner[t] = st;
                cost[t] = now;
                days[t] = days[parent] + regDays(ed);
                depth[t] = depth[parent] + 1;
                cnt[st]++;
                res[st] += regRes[t];
                offer(t);
            }
            return { owner, days, budget };
        }
        let F = formStates(cores);
        // 边界整定：把开阔接缝上的边缘区块转给邻国，使边界落在可防御的屏障上
        function settle(owner: any, coreList: any) {
            const coreReg = new Set(coreList.map((k: any) => region[k.s.cell]));
            const members = new Map();
            for (let r = 1; r <= nReg; r++)
                if (owner[r]) {
                    if (!members.has(owner[r]))
                        members.set(owner[r], new Set());
                    members.get(owner[r]).add(r);
                }
            const energy = (r: number, cand: number) => { let en = 0; for (const [nbR, ed] of adj[r]) {
                const lw = 1 + 0.1 * Math.log1p(ed.n);
                if (owner[nbR] === cand)
                    en += Math.max(0, 0.18 * ed.mean * 0.2 + 1.8 * ed.hardShare) * lw;
                else
                    en += (4.5 * (1 - ed.hardShare) + 0.3 * Math.max(0, 5 - ed.mean * 0.2) + 0.05) * lw;
            } return en; };
            const connectedWithout = (r: number, st: number) => { const rem = members.get(st); if (!rem || rem.size <= 1)
                return false; const start = [...rem].find(x => x !== r); const seen = new Set([start]), stack = [start]; while (stack.length) {
                const c = stack.pop();
                for (const [nbR] of adj[c])
                    if (nbR !== r && rem.has(nbR) && !seen.has(nbR)) {
                        seen.add(nbR);
                        stack.push(nbR);
                    }
            } return seen.size === rem.size - 1; };
            for (let pass = 0; pass < 6; pass++) {
                let moved = 0;
                for (let r = 1; r <= nReg; r++) {
                    const def = owner[r];
                    if (!def || coreReg.has(r))
                        continue;
                    const cands = new Set<any>();
                    for (const [nbR] of adj[r])
                        if (owner[nbR] && owner[nbR] !== def)
                            cands.add(owner[nbR]);
                    if (!cands.size)
                        continue;
                    const cur = energy(r, def);
                    let best = def, bv = cur - 0.6;
                    for (const c of cands) {
                        const v = energy(r, c);
                        if (v < bv) {
                            bv = v;
                            best = c;
                        }
                    }
                    if (best !== def && connectedWithout(r, def)) {
                        owner[r] = best;
                        members.get(def).delete(r);
                        members.get(best).add(r);
                        moved++;
                    }
                }
                if (!moved)
                    break;
            }
            return owner;
        }
        F.owner = settle(F.owner, cores);
        // 每格国家
        let stateSoc = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]])
                stateSoc[i] = F.owner[region[i]] - 1;
        // 孤立的有城市区块：海运连接到母国（在响应天数内），否则独立城邦
        const cityByRegionSoc = new Map();
        urban.forEach((s: any) => { const r = region[s.cell]; if (r && !F.owner[r]) {
            if (!cityByRegionSoc.has(r) || cityByRegionSoc.get(r).score < s.score)
                cityByRegionSoc.set(r, s);
        } });
        const extraCores: any[] = [];
        for (const [r, s] of cityByRegionSoc) {
            let attached = false;
            const myPorts = seaRoutes.filter((sr: any) => settlements[sr.a] === s || settlements[sr.b] === s);
            for (const sr of myPorts) {
                const other = settlements[sr.a] === s ? settlements[sr.b] : settlements[sr.a];
                const st = stateSoc[other.cell];
                if (st >= 0 && sr.km / AD.sea < F.budget[st + 1] * 0.5 && civ[other.cell] === civ[s.cell]) { // 同文明海外领地
                    const stack = [r], seen = new Set([r]);
                    while (stack.length) {
                        const c = stack.pop();
                        F.owner[c] = st + 1;
                        for (const [nbR] of adj[c])
                            if (!F.owner[nbR] && !seen.has(nbR)) {
                                seen.add(nbR);
                                stack.push(nbR);
                            }
                    }
                    attached = true;
                    break;
                }
            }
            if (!attached && regSize[r] >= 2 && mayFound(s.cell))
                extraCores.push({ s, civ: civ[s.cell], strength: 0.8, island: true });
        }
        if (extraCores.length) {
            const base = cores.length;
            extraCores.forEach((k, idx) => { const st = base + idx + 1; const stack = [region[k.s.cell]], seen = new Set(stack); let n = 0; while (stack.length && n < 40) {
                const c: any = stack.pop();
                if (F.owner[c])
                    continue;
                F.owner[c] = st;
                n++;
                for (const [nbR] of adj[c])
                    if (!F.owner[nbR] && !seen.has(nbR)) {
                        seen.add(nbR);
                        stack.push(nbR);
                    }
            } });
            cores.push(...extraCores);
        }
        stateSoc.fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]])
                stateSoc[i] = F.owner[region[i]] - 1;
        // 仍未分配的有治理土地 → 边疆
        for (let i = 0; i < N; i++)
            if (domain[i] && stateSoc[i] < 0)
                frontier[i] = 1;
        // 去掉无供养的小国：人口过少且只有一个区块 → 并入同文明邻国或成为边疆
        {
            const sPop = new Float64Array(cores.length), sReg = new Int32Array(cores.length);
            for (let i = 0; i < N; i++)
                if (stateSoc[i] >= 0)
                    sPop[stateSoc[i]] += weight[i];
            for (let r = 1; r <= nReg; r++)
                if (F.owner[r])
                    sReg[F.owner[r] - 1]++;
            const minPop = 0.0006;
            cores.forEach((k, st) => { if (sPop[st] >= minPop || sReg[st] > 2)
                return; k.dead = true; });
            for (let r = 1; r <= nReg; r++) {
                const st = F.owner[r] - 1;
                if (st < 0 || !cores[st].dead)
                    continue;
                let best: any = -1;
                for (const [nbR, ed] of adj[r]) {
                    const o = F.owner[nbR] - 1;
                    if (o >= 0 && !cores[o].dead && regCiv[nbR] === regCiv[r] && (best === -1 || ed.cross < best[1]))
                        best = [o, ed.cross];
                }
                F.owner[r] = best !== -1 ? best[0] + 1 : 0;
            }
        }
        // 重新编号
        const aliveSoc = cores.map((k, i) => [k, i]).filter(([k]) => !k.dead);
        const remap = new Int32Array(cores.length).fill(-1);
        aliveSoc.forEach(([, i], n) => remap[i] = n);
        const finalCores = aliveSoc.map(([k]) => k);
        stateSoc.fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]]) {
                const st = remap[F.owner[region[i]] - 1];
                if (st >= 0)
                    stateSoc[i] = st;
            }
        for (let i = 0; i < N; i++) {
            frontier[i] = domain[i] && stateSoc[i] < 0 ? 1 : 0;
        }
        // 无路可达的远方不算实控：从首都沿道路计行程天数，超出行政响应很多、且离本国道路网很远的格子剥离为边疆（仍为名义宣称，交给部族）
        {
            const roadD = new Uint8Array(N).fill(255), q: any[] = [];
            for (let i = 0; i < N; i++)
                if (roadTier[i] && stateSoc[i] >= 0) {
                    roadD[i] = 0;
                    q.push(i);
                }
            for (let h = 0; h < q.length; h++) {
                const i = q[h];
                if (roadD[i] >= 6)
                    continue;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || stateSoc[j] !== stateSoc[i] || roadD[j] <= roadD[i] + 1)
                        continue;
                    roadD[j] = roadD[i] + 1;
                    q.push(j);
                }
            }
            const hp = new (Heap as any)(N), dd = new Float64Array(N).fill(Infinity);
            finalCores.forEach(k => { if (stateSoc[k.s.cell] < 0)
                return; dd[k.s.cell] = 0; hp.push(k.s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dd[i])
                    continue;
                const st = stateSoc[i], y = (i / WSoc) | 0;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || stateSoc[j] !== st)
                        continue;
                    const len = DL[d] * cellKm * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                    const sp = roadTier[j] ? AD.road : AD.walk / Math.max(1, stateFr[j] * 0.5);
                    const nc = c + len / sp;
                    if (nc < dd[j]) {
                        dd[j] = nc;
                        hp.push(j, nc);
                    }
                }
            }
            let released = 0;
            for (let i = 0; i < N; i++) {
                const st = stateSoc[i];
                if (st < 0)
                    continue;
                const k = finalCores[st];
                if (i === k.s.cell)
                    continue;
                const bud = AD.response * k.strength * (era === 'industrial' ? 3.5 : 1) * 0.35;
                if (isFinite(dd[i]) && dd[i] > bud * (G.debugSociety && G.debugSociety.k || 2.2) && roadD[i] > (G.debugSociety && G.debugSociety.r || 5)) { /* 海外领地（陆路不可达）保留 */
                    stateSoc[i] = -1;
                    frontier[i] = domain[i] || land[i] && !ice[i] ? 1 : 0;
                    released++;
                }
            }
            if (G.debugSociety) {
                G.debugSociety.released = released;
                let own = 0;
                for (let i = 0; i < N; i++)
                    if (stateSoc[i] >= 0)
                        own++;
                G.debugSociety.owned = own;
            }
        }
        const nK = finalCores.length;
        finalCores.forEach((k, st) => { stateSoc[k.s.cell] = st; frontier[k.s.cell] = 0; k.s.capital = st; });
        function attachNearshoreIslands(province: any, claimed: any) {
            // 近海岛屿归属：小岛（< 60 格）在国家海岸 250 km 内并入该国最近的省；450 km 内为名义宣称
            {
                const comp = components(land), csize = new Map(), cstate = new Map();
                for (let i = 0; i < N; i++)
                    if (comp[i]) {
                        csize.set(comp[i], (csize.get(comp[i]) || 0) + 1);
                        if (stateSoc[i] >= 0)
                            cstate.set(comp[i], 1);
                    }
                const dist = new Float32Array(N).fill(Infinity), src = new Int32Array(N).fill(-1), hp = new (Heap as any)(N), maxD = 450 / cellKm;
                for (let i = 0; i < N; i++)
                    if (stateSoc[i] >= 0) {
                        dist[i] = 0;
                        src[i] = i;
                        hp.push(i, 0);
                    }
                while (hp.n) {
                    const i = hp.pop(), d = dist[i];
                    for (let k = 0; k < 8; k++) {
                        const j = NB[i * 8 + k];
                        if (j < 0)
                            continue;
                        const nd = d + DL[k];
                        if (nd > maxD || nd >= dist[j])
                            continue;
                        if (land[j] && stateSoc[j] < 0 && cstate.get(comp[j]))
                            continue;
                        dist[j] = nd;
                        src[j] = src[i];
                        if (!land[j] || stateSoc[j] < 0)
                            hp.push(j, nd);
                    }
                }
                for (let i = 0; i < N; i++) {
                    if (!land[i] || ice[i] || stateSoc[i] >= 0 || src[i] < 0 || cstate.get(comp[i]))
                        continue;
                    const st = stateSoc[src[i]];
                    if (dist[i] * cellKm <= 250 && (csize.get(comp[i]) || 0) < 60) {
                        stateSoc[i] = st;
                        frontier[i] = 0;
                        if (province)
                            province[i] = province[src[i]];
                        if (claimed)
                            claimed[i] = st;
                    }
                    else if (claimed)
                        claimed[i] = st;
                }
            }
        }
        function countryRows(cityCounts: ArrayLike<number>) {
            const kPop = new Float64Array(nK), kArea = new Float64Array(nK), kRegions = new Int32Array(nK);
            const grassArea = new Float64Array(nK), forestArea = new Float64Array(nK);
            for (let i = 0; i < N; i++)
                if (stateSoc[i] >= 0) {
                    kPop[stateSoc[i]] += weight[i] * popTotal;
                    const a = areaSoc[(i / WSoc) | 0];
                    kArea[stateSoc[i]] += a;
                    grassArea[stateSoc[i]] += a * grazing[i] / 255;
                    forestArea[stateSoc[i]] += a * woodland[i] / 255;
                }
            for (let r = 1; r <= nReg; r++) {
                const st = F.owner[r] ? remap[F.owner[r] - 1] : -1;
                if (st >= 0)
                    kRegions[st]++;
            }
            const maxPopByCiv = new Map();
            finalCores.forEach((k, st) => maxPopByCiv.set(k.civ, Math.max(maxPopByCiv.get(k.civ) || 0, kPop[st])));
            return finalCores.map((k, st) => {
                const sub = subsistence[k.civ - 1], cities = cityCounts[st];
                let form = 'monarchy';
                const area = Math.max(1, kArea[st]);
                const pasture = 0.65 * grassArea[st] / area + 0.35 * pastureOf(k.s.cell);
                const woods = 0.65 * forestArea[st] / area + 0.35 * woodland[k.s.cell] / 255;
                const autonomy = cfg.nomadShare / 0.25;
                const nomadProb = sub === 'pastoral' ? smoothstep(0.32, 0.72, pasture) : smoothstep(0.42, 0.78, pasture) * 0.72;
                if (cities <= 6 && nr() < Math.min(0.93, nomadProb * autonomy))
                    form = 'nomadic';
                else if (sub === 'new-world' || sub === 'tribal' || (cities <= 3 && nr() < smoothstep(0.33, 0.75, woods) * 0.8 * autonomy))
                    form = cities <= 2 ? 'chiefdom' : 'league';
                else if (cities <= 1 || k.island)
                    form = sub === 'maritime' ? 'cityRepublic' : 'cityRepublic';
                else if (sub === 'maritime' && cities <= 6)
                    form = nr() < 0.5 ? 'republic' : 'league';
                if (kPop[st] >= (maxPopByCiv.get(k.civ) || 0) && kRegions[st] >= 10 && kPop[st] > popTotal * 0.03)
                    form = 'empire';
                const lib = libAt(k.s.cell), titles = lib.t[form] || lib.t.monarchy || ['国'];
                // 君主国按大小分级：小国（≤3 城，或不到本文明最大国四分之一的人口）用王国之下一级的后缀（公国、伯国、雅尔国……），文化里不设这一级的大小都叫同一个后缀（国、汗国……）
                const duchy = form === 'monarchy' && lib.t.duchy && lib.t.duchy.length && (cities <= 3 || kPop[st] < (maxPopByCiv.get(k.civ) || 0) * 0.25) ? lib.t.duchy : null;
                const base = drawSoc(lib, 'states'), r0 = nr(), title = duchy ? duchy[Math.floor(r0 * duchy.length)] : titles[Math.floor(r0 * titles.length)];
                const FORM: Record<string, string> = { monarchy: '君主制王国', empire: '帝国', republic: '共和国', cityRepublic: '城邦', nomadic: '游牧政权', chiefdom: '酋邦', league: '联盟' };
                return { name: base + title, short: base, bare: G.CultureExt && G.CultureExt.bareName ? G.CultureExt.bareName(base) : base, form, formLabel: FORM[form], capital: settlements.indexOf(k.s), civ: k.civ - 1, culture: k.civ - 1, language: Math.max(0, language[k.s.cell] - 1), religion: originRules[k.civ - 1]?.faith === 'none' ? -1 : Math.max(0, religionRaw[k.s.cell] - 1), pop: Math.round(kPop[st]), area: Math.round(kArea[st]), cities: cities, strength: k.strength };
            });
        }
        if (theme === 'country') {
            const cityCounts = new Uint32Array(nK);
            for (const site of urban)
                if (stateSoc[site.cell] >= 0)
                    cityCounts[stateSoc[site.cell]]++;
            attachNearshoreIslands(null, null);
            const countries = countryRows(cityCounts);
            const religions = siteReligion ? siteReligion.seeds.map((s: { row: Record<string, unknown> & { id?: number } }) => ({ ...s.row, creation: s.row.id })) : religionRows();
            progressSoc('人文 · 山川形便', 0.97);
            const countryF = G.Borders.countryBoundaries(PSoc, Hy, Cl, stateSoc, land, cfg.seed, urban);
            void countries;
            void religions;
            void countryF;
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { W: WSoc, H: HSoc, land, country: stateSoc, countryF, countries, religion: asLayer(religionRaw), religions };
        }
