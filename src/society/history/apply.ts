/* 历史与现在互为因果：世界生成时，历史从文明之初自由推演到现在，它的终局写回现在的地图。
 *  - 现在的国家、疆域、首都、国名、政体 = 历史终局中存活的政权；
 *  - 现在的省份、省名、治所 = 历史终局的行政区划；
 *  - 现在的文化、宗教分布 = 历史终局（迁徙、同化、传教之后）；
 *  - 国界与省界 = 历史区块边界在全分辨率地形上按“山川形便”细化后的结果（与时间线最后一年完全同一套边界）；
 *  - 实际治理、名义宣称、部族地带随之重算。
 * 原先人文推演生成的政治地图只作为自然倾向：历史区块按它的省份分区来切，边疆的荒野仍是部族地带。 */
(function (G: any) {
    'use strict';
    const FORM_LABEL: any = { monarchy: '君主制王国', empire: '帝国', republic: '共和国', cityRepublic: '城邦', nomadic: '游牧政体（松散）', tribal: '部落政体（松散）', primitive: '落后政体（松散）', chiefdom: '酋邦', league: '联盟', theocracy: '神权政体（政教合一）', vassal: '附庸国（自有疆土与朝廷，向宗主称臣）' };
    // 同一国家的历代政权共用一个色标；完成当代对账后，再为各时代相邻的国家分色。
    function colorCountries(R: any, Pol: any) {
        const { polities, own, end } = Pol, count = polities.length;
        const adj = Array.from({ length: count }, () => new Set<number>());
        function connect(p: number, q: number) {
            if (p >= 0 && q >= 0 && p !== q) { adj[p].add(q); adj[q].add(p); }
        }
        // 同月的所有权变更一并生效，只查看领土易手处的邻边，短暂存续的古国也参与分色。
        const changes = new Map(), owners = new Int32Array(R.nR + 1).fill(-1);
        for (let r = 1; r <= R.nR; r++) for (let k = own.off[r]; k < own.off[r + 1]; k++) {
            const year = own.year[k];
            let list = changes.get(year);
            if (!list) changes.set(year, list = []);
            list.push(r, own.owner[k]);
        }
        for (const year of [...changes.keys()].sort((a: any, b: any) => a - b)) {
            const list = changes.get(year);
            for (let i = 0; i < list.length; i += 2) owners[list[i]] = list[i + 1];
            for (let i = 0; i < list.length; i += 2) {
                const r = list[i], p = owners[r];
                if (p >= 0) for (let j = R.off[r]; j < R.off[r + 1]; j++) connect(p, owners[R.nbr[j]]);
            }
        }
        const current = Int32Array.from(end.owner, (p: any) => p >= 0 && end.countryOfP[p] >= 0 ? end.countries[end.countryOfP[p]].p : -1);
        for (const edge of R.edges) connect(current[edge.a], current[edge.b]);
        // 改朝换代、封建篡权或地名国换朝（未指定继承旧色时）与前朝添加配色排斥边，确保地图换新色以示易代
        for (let p = 0; p < count; p++) {
            const cp = polities[p].colorParent;
            for (const pa of polities[p].parents || [])
                if (pa.kind === 'dynasty' && pa.id >= 0 && pa.id < count && cp !== pa.id)
                    connect(p, pa.id);
        }
        const parent = Int32Array.from(polities, (_, i) => i), fixed: any[] = [];
        const root = (p: number) => {
            while (parent[p] !== p) { parent[p] = parent[parent[p]]; p = parent[p]; }
            return p;
        };
        for (const c of end.countries)
            if (c.color) fixed[c.p] = c.color;
        for (let p = 0; p < count; p++) {
            const previous = polities[p].colorParent;
            if (!(previous >= 0)) continue;
            const a = root(p), b = root(previous);
            if (a === b) continue;
            // 有共同边境的两个集团曾经并立，不能把它们合为同一国家。
            if (adj[a].has(b)) continue;
            // 同时存在且由作者分别指定颜色的国家具有独立身份。
            if (fixed[a] && fixed[b] && fixed[a].some((v: any, i: any) => v !== fixed[b][i])) continue;
            parent[a] = b;
            for (const neighbor of adj[a]) {
                adj[neighbor].delete(a);
                adj[neighbor].add(b);
                adj[b].add(neighbor);
            }
            adj[a].clear();
            if (fixed[a]) { fixed[b] = fixed[a]; delete fixed[a]; }
        }
        const identity = Int32Array.from(parent, (_: any, p: any) => root(p));
        const present = new Set(end.countries.map((c: any) => identity[c.p]));
        const order = [...new Set(identity)].sort((a: any, b: any) => Number(present.has(b)) - Number(present.has(a)) || adj[b].size - adj[a].size || a - b);
        const colors = G.Render.assignCountryColors(adj, order, fixed);
        // 改朝换代与篡权硬防撞：若邻国色槽耗尽导致后继王朝与直系前朝撞上同色，从可用色盘中顺选远离前朝的新色
        const sameRgb = (a: number[] | undefined, b: number[] | undefined) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
        const rgbDist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
        for (let p = 0; p < count; p++) {
            const cp = polities[p].colorParent;
            const idP = identity[p];
            if (fixed[idP]) continue;
            const forbidden: number[][] = [];
            for (const pa of polities[p].parents || []) {
                if (pa.kind === 'dynasty' && pa.id >= 0 && pa.id < count && cp !== pa.id) {
                    const pc = colors[identity[pa.id]];
                    if (pc) forbidden.push(pc);
                }
            }
            if (!forbidden.length || !forbidden.some((fc) => sameRgb(colors[idP], fc))) continue;
            let bestRgb: number[] | null = null, bestScore = -1;
            const nbColors: number[][] = [];
            for (const nb of adj[idP]) if (colors[nb]) nbColors.push(colors[nb]);
            for (let k = 0; k < 24; k++) {
                const cand: number[] = G.Render.countryInk ? G.Render.countryInk(k) : [(150 + k * 29) % 210 + 30, (120 + k * 47) % 190 + 40, (130 + k * 61) % 190 + 40];
                if (forbidden.some((fc) => sameRgb(cand, fc))) continue;
                let minD = Infinity;
                for (const fc of forbidden) minD = Math.min(minD, rgbDist(cand, fc));
                for (const nc of nbColors) minD = Math.min(minD, rgbDist(cand, nc) * 0.85);
                if (minD > bestScore) { bestScore = minD; bestRgb = cand; }
            }
            if (bestRgb) colors[idP] = bestRgb;
        }
        for (let p = 0; p < count; p++) {
            polities[p].colorIdentity = identity[p];
            polities[p].color = colors[identity[p]];
            delete polities[p].colorParent;
        }
        for (const c of end.countries) c.color = polities[c.p].color;
    }
    const LOOSE_UNIT: any = { nomadic: ['nomad', 'pastoral'], tribal: ['tribe', 'forest'], primitive: ['clan', 'foraging'] };
    function looseUnits(Cv: any, h: any, R: any, Hc: any, countries: any, state: any, regionPopulation: any, tribe: any, tribes: any) {
        const N = h.N, W = h.W, NB = h.NB, nR = R.nR, used = new Set(tribes.map((t: any) => t.name)), D = Hc.D;
        for (const c of Cv.countries || [])
            if (c && c.name)
                used.add(c.name);
        let seed = (h.seed | 0) + 4099;
        const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const libOfCiv = (c: number) => c >= 0 ? h.civLib[c] : c <= -2 && D.ancient[-2 - c] ? D.ancient[-2 - c].libObj : null;
        const regs = new Map();
        for (let r = 1; r <= nR; r++) {
            const p = Hc.Pol.end.owner[r];
            if (p < 0)
                continue;
            const k = Hc.Pol.end.countryOfP[p];
            if (k < 0 || !countries[k] || !countries[k].loose)
                continue;
            if (!regs.has(k))
                regs.set(k, []);
            regs.get(k).push(r);
        }
        const unitOfR = new Int32Array(nR + 1).fill(-1);
        for (const [k, list] of regs) {
            const c = countries[k], lib = libOfCiv(c.civ >= 0 ? c.civ : -1) || h.civLib.find(Boolean), key = LOOSE_UNIT[c.loose] || LOOSE_UNIT.tribal;
            const sufs = G.CultureExt && G.CultureExt.looseTitles ? G.CultureExt.looseTitles(lib, key[0]) : ['部'];
            // 两三块一部：从人口最多的区块起，沿陆地相邻的同国区块长成一部
            const inK = new Set(list), done = new Set(), order = list.slice().sort((a: any, b: any) => regionPopulation[b] - regionPopulation[a] || a - b), size = list.length > 12 ? 3 : 2;
            for (const r0 of order) {
                if (done.has(r0))
                    continue;
                const grp = [r0];
                done.add(r0);
                for (let i = 0; i < grp.length && grp.length < size; i++)
                    for (let kk = R.off[grp[i]]; kk < R.off[grp[i] + 1] && grp.length < size; kk++) {
                        const b = R.nbr[kk];
                        if (inK.has(b) && !done.has(b) && !R.edges[R.eid[kk]].sea) {
                            done.add(b);
                            grp.push(b);
                        }
                    }
                let name = '';
                for (let t = 0; t < 12 && (!name || used.has(name)); t++) {
                    const suf = sufs[Math.floor(rnd() * sufs.length) % sufs.length] || '部';
                    name = (lib && G.NameGen ? G.NameGen.make(lib, 'state', new Set(), rnd) : '无名') + suf;
                }
                used.add(name);
                const id = tribes.length, pop = grp.reduce((a: any, r: any) => a + regionPopulation[r], 0);
                tribes.push({ name, livelihood: key[1], pop: Math.round(pop), x: 0, y: 0, size: 0, country: k, unit: true, regions: grp.length });
                for (const r of grp)
                    unitOfR[r] = id;
            }
        }
        // 注记位置：部内离部界最远的格（部界即区块界），格数作为字号依据
        const sx = new Map();
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (!r || unitOfR[r] < 0 || state[i] < 0)
                continue;
            const u = unitOfR[r];
            tribe[i] = u;
            let o = sx.get(u);
            if (!o)
                sx.set(u, o = { n: 0, sx: 0, sy: 0, x0: i % W, cells: [] });
            o.cells.push(i);
            const y = (i / W) | 0;
            let x = i - y * W;
            if (x - o.x0 > W / 2)
                x -= W;
            if (o.x0 - x > W / 2)
                x += W;
            o.n++;
            o.sx += x;
            o.sy += y;
        }
        for (const [u, o] of sx) {
            const t = tribes[u], cx = o.sx / o.n, cy = o.sy / o.n;
            let best = -1, bd = Infinity;
            for (const i of o.cells) {
                const y = (i / W) | 0;
                let x = i - y * W;
                if (x - o.x0 > W / 2)
                    x -= W;
                if (o.x0 - x > W / 2)
                    x += W;
                const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
                if (d < bd) {
                    bd = d;
                    best = i;
                }
            }
            const by = (best / W) | 0, bx = best - by * W;
            t.x = (bx + 0.5) * 2;
            t.y = (by + 0.5) * 2;
            t.size = o.n;
        }
        void NB;
    }
    // 人口密度的落地：区块人口 ÷ 区块承载 = 区块的“开发强度”（相对全图平均的倍数）。
    //  - 强度在对数域跨区块平滑（几何平均，σ 约三格半）：十倍、几十倍的落差变成连续的等比过渡，
    //    稠密区由核心向外渐次变淡，不会在区块界上出现一刀切的深色块；
    //  - 每格的承载权重与邻近陆地的平均承载各取一半：沿河一线、绿洲一点的承载向两岸摊开，不再画出一条笔直的深色细线；
    //  - 只在原本有人居住的格（承载 > 0）落人，有人区的范围不变；全图总人口不变。
    function distributePopulation(Cv: any, h: any, R: any, regionPopulation: any) {
        const N = h.N, W = h.W, H = h.H, RB = 3, PASSES = 3;
        const lg = new Float32Array(N), wt = new Float32Array(N), cw = new Float32Array(N), land = new Float32Array(N), tmp = new Float32Array(N);
        let sumL = 0, sumW = 0;
        for (let r = 1; r <= R.nR; r++)
            if (R.weight[r] > 0 && regionPopulation[r] > 0) {
                sumL += regionPopulation[r];
                sumW += R.weight[r];
            }
        const mean = sumW > 0 ? sumL / sumW : 1;
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (!r)
                continue;
            land[i] = 1;
            cw[i] = h.weight[i] > 0 ? h.weight[i] : 0;
            if (R.weight[r] > 0 && regionPopulation[r] > 0 && h.weight[i] > 0) {
                lg[i] = Math.log(regionPopulation[r] / R.weight[r] / mean);
                wt[i] = 1;
            }
        }
        const pass = (A: any) => {
            for (let y = 0; y < H; y++) {
                const row = y * W;
                let v = 0;
                for (let k = -RB; k <= RB; k++)
                    v += A[row + ((k % W) + W) % W];
                for (let x = 0; x < W; x++) {
                    tmp[row + x] = v;
                    v += A[row + (x + RB + 1) % W] - A[row + ((x - RB) % W + W) % W];
                }
            }
            for (let x = 0; x < W; x++) {
                let v = 0;
                for (let k = 0; k <= RB && k < H; k++)
                    v += tmp[k * W + x];
                for (let y = 0; y < H; y++) {
                    A[y * W + x] = v;
                    const a = y - RB, b = y + RB + 1;
                    if (b < H)
                        v += tmp[b * W + x];
                    if (a >= 0)
                        v -= tmp[a * W + x];
                }
            }
        };
        for (let i = 0; i < N; i++)
            lg[i] *= wt[i];
        for (let it = 0; it < PASSES; it++) {
            pass(lg);
            pass(wt);
        }
        {
            const sw = Float32Array.from(cw), sl = Float32Array.from(land);
            pass(sw);
            pass(sl); // 承载权重：本格与周边陆地平均各半
            for (let i = 0; i < N; i++)
                if (cw[i] > 0)
                    cw[i] = 0.5 * cw[i] + 0.5 * (sl[i] > 0 ? sw[i] / sl[i] : cw[i]);
        }
        let before = 0, after = 0;
        const out = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (!(r && R.weight[r] > 0))
                continue;
            const a = h.area[(i / W) | 0];
            before += regionPopulation[r] * h.weight[i] / R.weight[r];
            if (!(h.weight[i] > 0) || !(regionPopulation[r] > 0) || !(wt[i] > 0))
                continue;
            out[i] = cw[i] * mean * Math.exp(lg[i] / wt[i]) / a;
            after += out[i] * a;
        }
        const k = after > 0 ? before / after : 1;
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (r && R.weight[r] > 0)
                Cv.popDensity[i] = out[i] * k;
        }
    }
    function applyTransport(Cv: any, { C, D }: any) {
        const h = Cv.hist, E = D.E;
        // 道路端点存的是地图城址编号，历史列表中还插有已消亡的古城。
        const bySite: any[] = [];
        for (const c of C.cities) if (c.idx >= 0) bySite[c.idx] = c;
        const present = (index: number) => index < 0 || G.HistoryCities.cityExists(bySite[index], E);
        const roads = C.roads.filter((r: any) => r.year <= E && present(r.sa) && present(r.sb));
        const lanes = C.lanes.filter((l: any) => l.year <= E && (l.kind === 'sea'
            ? present(l.sa) && present(l.sb)
            : l.sas.some((i: number) => present(i) && D.Y[3 * D.NN + bySite[i].r] <= E)));
        const closed = new Set();
        for (const r of [...h.roads, ...h.seaLanes, ...h.riverLanes]) {
            if (r.creation === undefined)
                for (const line of r.lines)
                    closed.add(line);
        }
        for (const r of [...roads, ...lanes])
            for (const line of r.lines)
                closed.delete(line);
        const layers = Cv.roads;
        for (const [kind, lines] of Object.entries(layers) as [string, any][]) {
            if (!lines.some((line: any) => closed.has(line)))
                continue;
            const indices = lines.map((_: any, i: any) => i).filter((i: any) => !closed.has(lines[i]));
            layers[kind] = indices.map((i: any) => lines[i]);
            if (Cv.roadSources?.[kind])
                Cv.roadSources[kind] = indices.map((i: any) => Cv.roadSources[kind][i]);
        }
        if (!Cv.creation?.layers.includes('roads'))
            Cv.stats.roads = roads.length;
        if (!Cv.creation?.layers.includes('waterways'))
            Cv.stats.seaRoutes = lanes.filter((l: any) => l.kind === 'sea').length;
    }
    // 时间线先独立推演疆域。只在终局没有本国城镇可任首府时，将本地居民点纳入城市名录。
    function completeCountrySeats(world: any, Hc: any) {
        const { Cv, P, Hy } = world, h = Cv.hist, { C, D, Pol, R, regionF } = Hc, end = Pol.end;
        const latest = Pol.human.snapshots.at(-1), population = new Float64Array(R.nR + 1);
        for (let r = 1; r <= R.nR; r++)
            for (let j = latest.offsets[r]; j < latest.offsets[r + 1]; j++)
                population[r] += latest.population[j];
        const ownerOf = (cell: number) => { const r = R.regionOf[cell], p = r > 0 ? end.owner[r] : -1; return p >= 0 ? end.countryOfP[p] : -1; };
        const { minTownPopulation, seatResidents } = G.HistoryAdministration;
        const people: any = Array.from(end.cityPopulation ?? G.HistoryAdministration.cityPopulations(h, R, population));
        const ruralIn = Float64Array.from(population, G.HistoryAdministration.townCapacity);
        h.settlements.forEach((site: any, i: any) => { ruralIn[R.regionOf[site.cell]] -= people[i]; });
        const bySite = new Map(), local: any = end.countries.map(() => []);
        const used = new Set();
        C.cities.forEach((c: any, ci: any) => {
            used.add(c.name);
            if (c.idx < 0 || !G.HistoryCities.cityExists(c, D.E))
                return;
            const site = h.settlements[c.idx], k = ownerOf(site.cell);
            const cx = ((Math.floor(c.x) % P.W) + P.W) % P.W, cy = Math.max(0, Math.min(P.H - 1, Math.floor(c.y)));
            const f = cy * P.W + cx;
            if ((regionF && regionF[f] !== c.r) || !G.Society.settlementClimateAt(h, c.x, c.y))
                return;
            bySite.set(c.idx, ci);
            if (k >= 0)
                local[k].push(ci);
        });
        const pending = new Set<number>();
        end.countries.forEach((country: { capital: number }, k: number) => {
            const ci = bySite.get(country.capital), city = C.cities[ci];
            if (!city || ownerOf(h.settlements[city.idx].cell) !== k || city.tier === 'site' || people[city.idx] < minTownPopulation)
                pending.add(k);
        });
        const fillTowns = h.histV >= 2 && !Cv.creation?.countryCells;
        if (!pending.size && !fillTowns)
            return people;
        const land = G.HistoryAdministration.seatLand(h, R, C, D.E, P, Hy, regionF);
        const best: any = new Map();
        for (let r = 1; r <= R.nR; r++) {
            const spot = land[r], owner = end.owner[r], k = owner >= 0 ? end.countryOfP[owner] : -1;
            if (!spot || !pending.has(k) || end.countries[k].p !== owner || !seatResidents(0, ruralIn[r]))
                continue;
            const score = Math.log1p(ruralIn[r]) * 10 + spot.score + (r === end.countries[k].capRegion ? .5 : 0);
            if (!best.has(k) || best.get(k).score < score)
                best.set(k, { ...spot, score });
        }
        const citiesByRegion: any = Array.from({ length: R.nR + 1 }, () => []);
        C.cities.forEach((city: any, i: any) => { if (city.r > 0)
            citiesByRegion[city.r].push(i); });
        const added: any[] = [];
        // 在区块 r 新建一座城镇（名称取当地文化库；人口来自本区乡村，已分给其他城镇的居民不重复计算）
        function foundTown(k: number, r: number, spot: any, since: number, pop: number) {
            const { cell, x, y } = spot;
            const culture = end.cult[r], lib = (culture <= -2 ? D.ancient[-2 - culture]?.libObj : h.civLib[culture]) || h.civLib[h.civ[cell] - 1] || h.LIBS[0];
            const rand = G.Noise.mulberry32(h.seed ^ Math.imul(cell + 1, 7919));
            const name = G.NameGen.make(lib, 'city', used, rand), idx = Cv.cities.length;
            const type = h.order[cell] >= 3 ? 'river-city' : 'market', tier = 'town', role = 'urban';
            const rural = ruralIn[r];
            people.push(pop);
            ruralIn[r] = Math.max(0, rural - pop);
            Cv.cities.push({ x, y, name, pop, tier, type, role, country: k, prov: -1, coastal: !!h.oceanCoast[cell], lib: lib.id, lang: Cv.language[cell], civ: Cv.culture[cell], rel: Cv.religion[cell] });
            // h.settlements 使用基础人口；时间线与当前地图记录同一批实际居民。
            const baseline = R.weight[r] * h.popTotal;
            const basePop = population[r] > 0 && baseline > 0 ? pop * baseline / population[r] : pop;
            h.settlements.push({ cell, name, pop: basePop, type, tier, role, score: h.hab[cell] });
            R.cities[r].push(idx);
            const ci = C.cities.length;
            C.cities.push({ name, names: [[since, name, 'found', k]], x, y, r, founded: since, ruined: null, cause: null, type, tier, fort: false, lost: false, ancient: -1, idx, peakPop: pop, peakYear: D.E, final: pop });
            added.push({ ci, r, since, pop, rural, others: citiesByRegion[r] });
            citiesByRegion[r] = citiesByRegion[r].concat(ci);
            return ci;
        }
        for (const k of pending) {
            const country = end.countries[k], q = Pol.polities[country.p];
            // 本国已有城镇优先，其次是有人居住的据点。保留名称、位置及历史索引。
            let ci = -1;
            const candidate = best.get(k);
            for (const i of local[k]) {
                const c = C.cities[i];
                if (end.owner[c.r] !== country.p || !seatResidents(people[c.idx], ruralIn[c.r]))
                    continue;
                const prior = C.cities[ci];
                if (!prior || people[c.idx] > people[prior.idx] ||
                    (people[c.idx] === people[prior.idx] && ruralIn[c.r] > ruralIn[prior.r]))
                    ci = i;
            }
            if (ci >= 0 && candidate) {
                const c = C.cities[ci];
                if (people[c.idx] < minTownPopulation && seatResidents(0, ruralIn[candidate.r]) > seatResidents(people[c.idx], ruralIn[c.r]))
                    ci = -1;
            }
            const r = ci >= 0 ? C.cities[ci].r : candidate?.r;
            const last = q.caps.at(-1);
            if (!r) {
                // A hand-painted polity can exist before a viable seat has been designated.
                country.capital = -1;
                if (last && last[1] >= 0) {
                    if (last[0] === D.E)
                        q.caps.pop();
                    q.caps.push([D.E, -1, country.capRegion]);
                }
                continue;
            }
            let since = last && last[1] < 0 && last[2] === r ? last[0] : D.E;
            for (let i = Pol.own.off[r]; i < Pol.own.off[r + 1]; i++)
                if (Pol.own.owner[i] === country.p && (i === Pol.own.off[r] || Pol.own.owner[i - 1] !== country.p))
                    since = Math.max(since, Pol.own.year[i]);
            if (ci < 0)
                ci = foundTown(k, r, candidate, since, seatResidents(0, ruralIn[r]));
            else {
                const city = C.cities[ci], oldPop = people[city.idx];
                if (oldPop < minTownPopulation) {
                    const pop = seatResidents(oldPop, ruralIn[r]);
                    ruralIn[r] -= pop - oldPop;
                    people[city.idx] = pop;
                    city.final = pop;
                    if (pop > city.peakPop) {
                        city.peakPop = pop;
                        city.peakYear = D.E;
                    }
                    for (const [series, count] of [[C.pop, C.popN], [C.popF, C.popNF]])
                        if (series)
                            series[(ci + 1) * count - 1] = pop;
                }
                if (city.tier === 'site')
                    city.tier = Cv.cities[city.idx].tier = h.settlements[city.idx].tier = 'town';
                since = Math.max(since, city.founded);
            }
            if (last && last[0] === since)
                q.caps.pop();
            q.caps.push([since, ci, r]);
            country.capital = C.cities[ci].idx;
            country.capRegion = r;
        }
        if (fillTowns) {
            // 1.6.5：城镇数随国土与人口增长——参照地球前工业时代“城镇数大致与人口、其次与国土成正比”的分布，
            // 低于全世界平均份额的国家在本国有人烟、尚无城镇的区块补设集镇（优先离现有城镇远的地方，城网铺开而不扎堆）。
            const nK = end.countries.length, areaK = new Float64Array(nK), popK = new Float64Array(nK), towns = new Int32Array(nK);
            const regsK: any = Array.from({ length: nK }, () => []), liveIn = new Int32Array(R.nR + 1), cityRegs: any = Array.from({ length: nK }, () => []);
            C.cities.forEach((c: any) => { if (c.r > 0 && c.idx >= 0 && G.HistoryCities.cityExists(c, D.E))
                liveIn[c.r]++; });
            for (let r = 1; r <= R.nR; r++) {
                const p = end.owner[r], k = p >= 0 ? end.countryOfP[p] : -1;
                if (k < 0)
                    continue;
                areaK[k] += R.area[r];
                popK[k] += population[r];
                regsK[k].push(r);
                towns[k] += liveIn[r];
                if (liveIn[r])
                    cityRegs[k].push(r);
            }
            let sA = 0, sP = 0, sT = 0;
            end.countries.forEach((c: any, k: any) => { if (!c.loose) {
                sA += areaK[k];
                sP += popK[k];
                sT += towns[k];
            } });
            // 全松散政体世界下无定居基准国时跳过按比例爆建，避免除以 0 产生 Infinity。
            if (sA > 0 && sP > 0) {
            const perArea = sA / Math.max(1, sT), perPop = sP / Math.max(1, sT);
            const km = (a: number, b: number) => h.gdist(R.center[a], R.center[b]) * h.cellKm;
            end.countries.forEach((country: any, k: any) => {
                const fair = 0.4 * areaK[k] / perArea + 0.6 * popK[k] / perPop;
                const want = Math.min(towns[k] + 12, Math.round(fair * (country.loose ? 0.3 : 0.8)));
                let need = want - towns[k];
                if (need <= 0)
                    return;
                const cand = regsK[k].filter((r: any) => !liveIn[r] && land[r] && seatResidents(0, ruralIn[r]) >= minTownPopulation);
                const have = cityRegs[k].slice();
                while (need > 0 && cand.length) {
                    let bi = -1, bs = -Infinity;
                    cand.forEach((r: number, i: number) => {
                        let d = 4000;
                        for (const o of have)
                            d = Math.min(d, km(r, o));
                        const v = Math.log1p(ruralIn[r]) + 2 * land[r].score + 1.2 * Math.log1p(d / 150);
                        if (v > bs) {
                            bs = v;
                            bi = i;
                        }
                    });
                    if (bi < 0) break;
                    const r = cand.splice(bi, 1)[0];
                    let since = D.E;
                    for (let i = Pol.own.off[r]; i < Pol.own.off[r + 1]; i++)
                        if (Pol.own.owner[i] === country.p && (i === Pol.own.off[r] || Pol.own.owner[i - 1] !== country.p))
                            since = Pol.own.year[i];
                    since = Math.min(D.E, Math.max(since, D.E - 400));
                    const pop = Math.max(minTownPopulation, Math.round(seatResidents(0, ruralIn[r]) * 0.6));
                    foundTown(k, r, land[r], since, pop);
                    liveIn[r]++;
                    have.push(r);
                    need--;
                }
            });
            }
        }
        // 在役水利和垦殖工程需要附近的常住人口。用本区乡村人口设集镇，随后与普通城镇一起接入路网和时间线。
        if (fillTowns && Pol.worksRaw?.length) {
            const site = G.HistoryAdministration.townSites(h, R, C, D.E, P, Hy, regionF);
            for (const work of Pol.worksRaw) {
                if (work.geom !== 'area' && !['work-levee', 'work-seawall', 'work-dam'].includes(work.proto)) continue;
                for (const seg of work.segs) {
                    const cell = seg.siteCell;
                    if (!Number.isInteger(cell) || !G.DataWorks.strength(seg.state)) continue;
                    const close = (c: any) => c.idx >= 0 && seg.regions.includes(c.r) && c.tier !== 'site' && people[c.idx] > 0 &&
                        G.HistoryCities.cityExists(c, D.E) && h.gdist(cell, h.settlements[c.idx].cell) * h.cellKm <= 55;
                    if (C.cities.some(close)) continue;
                    const candidates = [cell, ...h.NB.subarray(cell * 8, cell * 8 + 8)]
                        .filter((i: any) => i >= 0 && seg.regions.includes(R.regionOf[i]));
                    const score = (i: number) => i === cell ? -Infinity : h.hab[i] - .3 * h.gdist(cell, i);
                    candidates.sort((a: any,b: any) => score(b) - score(a));
                    for (const i of candidates) {
                        const r = R.regionOf[i], k = ownerOf(i);
                        const pop = seatResidents(0, ruralIn[r]);
                        if (k < 0 || !pop || h.gdist(cell,i) * h.cellKm > 55) continue;
                        const spot = site(i);
                        if (!spot) continue;
                        foundTown(k, r, spot, seg.done ?? seg.start, pop);
                        break;
                    }
                }
            }
        }
        if (added.length) {
            for (const [key, n, step, regions] of [['pop', C.popN, C.popStep, C.regionPop], ['popF', C.popNF, C.popStepF, C.regionPopF]]) {
                const old = C[key];
                if (!old)
                    continue;
                const next = new Float32Array(C.cities.length * n);
                next.set(old);
                for (const { ci, r, since, pop, rural, others } of added) {
                    for (let j = 0; j < n; j++) {
                        if (Math.min(D.E, j * step) < since)
                            continue;
                        const available = Math.max(0, G.HistoryAdministration.townCapacity(regions[r * n + j]) - others.reduce((sum: any, i: any) => sum + next[i * n + j], 0));
                        next[ci * n + j] = Math.round(available * pop / Math.max(1, rural));
                    }
                    next[ci * n + n - 1] = pop;
                }
                C[key] = next;
            }
        }
        end.cityPopulation = Float64Array.from(people);
        return people;
    }
    function apply(world: any, Hc: any) {
        const Cv = world.Cv, h = Cv.hist, R = Hc.R, end = Hc.Pol.end, N = h.N, W = h.W, H = h.H, NB = h.NB;
        Cv.forts = Hc.Pol.forts;
        applyTransport(Cv, Hc);
        if (!Cv.creation?.layers.includes('roads')) {
            Cv.bridges = G.Society.roadBridges(world.P, world.Hy, Cv.roads);
            Cv.stats.bridges = Cv.bridges.length;
        }
        const human = Hc.Pol.human, latest = human.snapshots[human.snapshots.length - 1];
        // 时间线的负 ID 表示古文明；若古文明延续至终局，为当前地图创建对应的真实文化实例。
        const ancientCulture = new Map();
        const registerAncient = (c: number) => { if (c > -2 || ancientCulture.has(c))
            return; const a = Hc.D.ancient[-2 - c]; if (!a)
            throw new Error('历史文化引用无效'); const ci = Cv.cultures.length; ancientCulture.set(c, ci); Cv.cultures.push({ name: a.name, species: a.species, libraryId: a.libId, style: a.libObj && a.libObj.label || a.lib, subsistence: a.type, library: a.libObj && a.libObj.label || a.lib, ancient: -2 - c }); if (Array.isArray(h.civLib) && a.libObj) h.civLib[ci] = a.libObj; };
        for (let r = 1; r <= R.nR; r++)
            registerAncient(end.cult[r]);
        for (const country of end.countries)
            registerAncient(country.civ); // 统治者文化可能没有成为任何地区的人口主体。
        const currentCulture = (c: number) => c >= 0 ? c : c <= -2 ? ancientCulture.get(c) : -1;
        const regionPopulation = new Float64Array(R.nR + 1), regionSpecies = new Int16Array(R.nR + 1).fill(-1);
        const ruralSpecies = Array(R.nR+1), ruralPopulation = new Float64Array(R.nR+1);
        for (let r = 1; r <= R.nR; r++) {
            const counts = new Map();
            ruralSpecies[r] = counts;
            for (let i = latest.offsets[r]; i < latest.offsets[r + 1]; i++) {
                const s = latest.species[i], n = latest.population[i];
                regionPopulation[r] += n;
                counts.set(s, (counts.get(s) || 0) + n);
            }
            ruralPopulation[r] = regionPopulation[r];
            let best = 0;
            for (const [s, n] of counts)
                if (n > best) {
                    best = n;
                    regionSpecies[r] = s;
                }
        }
        Cv.species = new Int16Array(N).fill(-1);
        Cv.speciesLibraries = human.species;
        const state = new Int16Array(N).fill(-1);
        let province = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (!r)
                continue;
            const p = end.owner[r];
            if (p >= 0) {
                state[i] = end.countryOfP[p];
                const v = end.prov[r];
                province[i] = v >= 0 ? end.provIdx[v] : -1;
            }
            Cv.culture[i] = currentCulture(end.cult[r]);
            Cv.species[i] = regionSpecies[r];
            if (h.domain[i])
                Cv.religion[i] = end.rel[r] >= 0 ? end.rel[r] : -1;
            if (Cv.popDensity && R.weight[r] > 0)
                Cv.popDensity[i] = regionPopulation[r] * h.weight[i] / R.weight[r] / h.area[(i / W) | 0];
        }
        // 人口密度：见 distributePopulation（对数域平滑的区块强度 × 柔化后的承载权重）
        if (Cv.popDensity)
            distributePopulation(Cv, h, R, regionPopulation);
        const cityPopulation = Hc.seatPeople ??= completeCountrySeats(world, Hc);
        G.HistoryCities.settlePeaks(Hc.C);
        // 国家
        const nK = end.countries.length, kPop = new Float64Array(nK), kArea = new Float64Array(nK), kCities = new Int32Array(nK);
        for (let i = 0; i < N; i++) {
            const k = state[i];
            if (k < 0)
                continue;
            const r = R.regionOf[i];
            kPop[k] += R.weight[r] > 0 ? h.weight[i] * regionPopulation[r] / R.weight[r] : 0;
            kArea[k] += h.area[(i / W) | 0];
        }
        h.settlements.forEach((s: any, i: any) => { const k = state[s.cell]; if (k >= 0 && cityPopulation[i] >= G.HistoryAdministration.minTownPopulation)
            kCities[k]++; });
        const toFull = (i: number) => { const y = (i / W) | 0, x = i - y * W; return [(x + 0.5) * 2, (y + 0.5) * 2]; };
        const countries = end.countries.map((c: any, k: any) => {
            const capCell = c.capital >= 0 ? h.settlements[c.capital].cell : R.center[c.capRegion];
            const links: Record<string, unknown> = {};
            const strata: SocialStratumSample | undefined = Hc.Pol.polities[c.p].strata?.at(-1);
            if (strata?.year === Hc.D.E) links['strata'] = strata;
            if (c.creation != null) {
                for (const {selected,current,field} of G.Creation.COUNTRY_LINKS) {
                    if (c[selected] == null) continue;
                    links[selected] = c[selected];
                    links[current] = field === 'civ' ? currentCulture(c[current]) :
                        field === 'language' ? Cv.language[capCell] : c[current];
                }
            }
            return { ...links, name: c.name, short: c.short, bare: c.bare, form: c.form, formLabel: c.formLabel || FORM_LABEL[c.form] || '王国', regime: c.regime, ...(c.regimeOverride && { regimeOverride:c.regimeOverride, regimeBase:c.regimeBase }), imperial: !!c.imperial, capital: c.capital, civ: currentCulture(c.civ), culture: currentCulture(c.civ),
                language: c.language ?? Cv.language[capCell], religion: c.religion, pop: Math.round(kPop[k]), area: Math.round(kArea[k]), cities: kCities[k], strength: 1, fromHistory: c.p, ...(Hc.Pol.polities[c.p].minerals ? {minerals: Hc.Pol.polities[c.p].minerals.at(-1)} : {}), community: Hc.Pol.polities[c.p].community?.at(-1), creation: c.creation, color: c.color, gov: c.gov, govKey: c.govKey, govStyle: c.govStyle, constitution:c.constitution, confederation: !!c.confederation || undefined, personalUnion: !!c.personalUnion || undefined, impAuthority: c.impAuthority, isElector: c.isElector || undefined, vassalKind: c.vassalKind || undefined, protectorate: c.protectorate || undefined, ruler: c.ruler, rulerUnresolved: !!c.rulerUnresolved, house: c.house, ideas: c.ideas || [], mil: c.mil || 0, adm: c.adm || 0, loose: c.loose || null }; // 配色与历史时间线一致
        });
        // 疆界松散的国家（都城一带仍在酋邦阶段及以前，或游牧、部落、落后政体；城邦、王国已是成形的国家）：专题图的国家图层与历史时间线一样画成由都城向外渐淡的渐变，
        // 不画硬国界——规则与时间线同一套（都城阶段 ≤ 2 或松散政体；都城阶段 ≤ 3 时 320 km、更高时 900 km 内由浓到淡）
        {
            const D = Hc.D, NNd = D.NN, stE = (r: number) => { let s = 0; for (let k = 1; k <= 8; k++)
                if (D.Y[k * NNd + r] <= D.E)
                    s = k;
                else
                    break; return s; };
            end.countries.forEach((c: any, k: any) => {
                const cr = c.capRegion;
                if (!(cr > 0))
                    return;
                const cs = stE(cr);
                if(c.regimeBase && (cs<=2 || c.regimeBase.loose))
                    Object.assign(c.regimeBase,{gradKm:cs<=3?320:900,gradCell:R.center[cr]});
                if (cs <= 2 && !c.regimeOverride || c.loose) {
                    countries[k].gradKm = c.gradKm || (cs <= 3 ? 320 : 900);
                    countries[k].gradCell = R.center[cr];
                }
            });
        }
        // 附庸独立着色，记录宗主以绘制虚线和显示宗藩关系。
        {
            const kOfP = new Map(end.countries.map((c: any, k: any) => [c.p, k]));
            end.countries.forEach((c: any, k: any) => {
                const L = c.liegeP >= 0 ? kOfP.get(c.liegeP) : undefined;
                if (L === undefined || L === k)
                    return;
                const Ld = c.liegeD >= 0 ? kOfP.get(c.liegeD) : undefined;
                countries[k].liege = Ld !== undefined ? Ld : L;
            });
        }
        // 盟约：现在仍有效的同盟（与历史时间线同源）
        {
            const kOfP = new Map(end.countries.map((c: any, k: any) => [c.p, k])), E = Hc.D.E;
            for (const A of Hc.Pol.alliances || []) {
                if (A.to != null && A.to <= E)
                    continue;
                const now = (A.roster || []).filter((x: any) => x[2] == null).map((x: any) => kOfP.get(x[0])).filter((k: any) => k !== undefined);
                if (now.length < 2)
                    continue;
                for (const k of now)
                    countries[k].allies = now.filter((x: any) => x !== k);
            }
        }
        // 国名锚点：国土内离国界最远处
        {
            const dd = new Int32Array(N).fill(1 << 30), q = new Int32Array(N);
            let hd = 0, tl = 0;
            for (let i = 0; i < N; i++) {
                if (state[i] < 0)
                    continue;
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== state[i]) {
                        dd[i] = 0;
                        q[tl++] = i;
                        break;
                    }
                }
            }
            while (hd < tl) {
                const i = q[hd++];
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && state[j] === state[i] && dd[j] > dd[i] + 1) {
                        dd[j] = dd[i] + 1;
                        q[tl++] = j;
                    }
                }
            }
            const best = new Int32Array(nK).fill(-1);
            for (let i = 0; i < N; i++) {
                const k = state[i];
                if (k >= 0 && (best[k] < 0 || dd[i] > dd[best[k]]))
                    best[k] = i;
            }
            countries.forEach((c: any, k: any) => { if (best[k] >= 0) {
                const [x, y] = toFull(best[k]);
                c.lx = x;
                c.ly = y;
                c.lsize = dd[best[k]];
            } });
        }
        let provinces = end.provinces.map((pv: any) => ({ name: pv.name, country: pv.country, seat: pv.seat, creation: pv.creation }));
        // 城市的归属、首都与省会
        // 与历史终局选治所使用同一份逐区人口分配和累计取整。
        Cv.cities.forEach((ct: any, k: any) => { const s = h.settlements[k]; if (!s)
            return;
            ct.pop = cityPopulation[k];
            // 同一批居民只能分给一座城。按该区剩余各族人口比例累计取整，乡村保留余量。
            const district=R.regionOf[s.cell], available=ruralPopulation[district], mix=[];
            if (ct.pop && available>0) {
                let sum=0, assigned=0;
                for(const [group,n] of ruralSpecies[district]) {
                    sum+=n;
                    const count=Math.round(sum/available*ct.pop)-assigned;
                    if(!count)continue;
                    ruralSpecies[district].set(group,n-count);
                    mix.push([group,count]);
                    assigned+=count;
                }
                ruralPopulation[district]-=assigned;
            }
            ct.speciesMix=mix.sort((a: any,b: any)=>b[1]-a[1] || a[0]-b[0]);
            if (ct.refuge && ct.pop>0) {
                const r=R.regionOf[s.cell], food=human.economy;
                const available=food.foodAvailable[r], demand=food.foodDemand[r];
                const budget=G.IceRefuge.year(ct.refuge,ct.pop,Hc.D.E,Hc.D.E,world.M.settings.era,ct.y<world.P.H/2,
                    demand>0 ? available/demand : 0, available>0 ? Math.min(1,food.foodImport[r]/available) : 0);
                ct.refuge={...ct.refuge,...budget};
            }
            ct.populationTier = G.HistoryAdministration.populationTier(ct.pop);
            if (ct.ancientPort || ct.refuge) ct.tier = ct.populationTier;
            ct.civ = Cv.culture[s.cell]; ct.rel = Cv.religion[s.cell]; ct.country = state[s.cell]; ct.prov = province[s.cell]; delete ct.capital; delete ct.seat; });
        if (end.religions)
            Cv.religions = end.religions.map((r: any) => Object.assign({}, r)); // 宗教库生成的宗教（含推演中分裂出的教派）
        for (const c of Hc.C.cities)
            if (c.idx >= 0 && Cv.cities[c.idx]) {
                Cv.cities[c.idx].name = c.name;
                Cv.cities[c.idx].peakPop = Math.max(Cv.cities[c.idx].pop, c.peakPop || 0);
                h.settlements[c.idx].name = c.name;
            } // 所有城市使用历史终局名称。
        countries.forEach((c: any, k: any) => { if (c.capital >= 0 && Cv.cities[c.capital])
            Cv.cities[c.capital].capital = k; });
        // 1.6.5.2 政体分省：按各国政体重划省份（hv ≥ 3 的新世界；玩家手绘省界的世界不动）
        const F = Hc.regionF, P = world.P, FN = F.length, countryF = new Int16Array(FN), provinceF = new Int16Array(FN);
        for (let f = 0; f < FN; f++) {
            const r = F[f], owner = r > 0 ? end.owner[r] : -1;
            countryF[f] = owner >= 0 ? end.countryOfP[owner] : Math.min(-1, r);
        }
        let regimeDays = null;
        if (((world.cfg && world.cfg.histV) | 0) >= 3 && G.RegimeProvinces && !(Cv.creation && Cv.creation.provinceCells)) {
            const capital = countries.map((c: any) => c.capital | 0);
            const plan = G.RegimeProvinces.partition({ h, state, countryF, countries, pop: G.RegimeProvinces.cellPopulation(Cv, h), cities: Cv.cities, capital,
                seed: (world.cfg && world.cfg.seed | 0) || h.seed | 0, classOf: G.AdminSys && G.AdminSys.classOfCountry });
            if (plan) {
                province = plan.province;
                provinces = plan.provinces;
                regimeDays = plan.days;
                Cv.recalculatedProvinces = new Set(provinces.map((_: any, i: any) => i));
            }
        }
        if (regimeDays) {
            Cv.cities.forEach((ct: any, k: any) => { const s2 = h.settlements[k]; if (s2)
                ct.prov = province[s2.cell]; });
            // 每个历史区块现在归哪一省：取区块内格数最多的省（时间线「如今」与之同源）
            const tally = new Map(), regionProvince = new Int32Array(R.nR + 1).fill(-1), bestN = new Int32Array(R.nR + 1);
            const provStride = Math.max(65536, provinces.length + 1);
            for (let i = 0; i < N; i++) {
                const r = R.regionOf[i], p = province[i];
                if (!r || p < 0)
                    continue;
                const key = r * provStride + p, n = (tally.get(key) || 0) + 1;
                tally.set(key, n);
                if (n > bestN[r]) {
                    bestN[r] = n;
                    regionProvince[r] = p;
                }
            }
            end.regionProvince = regionProvince;
        }
        // 已设省区以到真实治所的交通日数表达治理；无支撑的土地保持未设省。
        const gov = new Uint8Array(N), govDays = new Float32Array(N).fill(Infinity);
        const controlByRegion = G.HistoryAdministration.regionControl(end);
        for (let i = 0; i < N; i++) {
            const r = R.regionOf[i];
            if (!r || province[i] < 0)
                continue;
            if (regimeDays) {
                const d = regimeDays[i];
                govDays[i] = d;
                gov[i] = G.HistoryAdministration.control(d, end.adminBudget);
                continue;
            }
            if (!Number.isFinite(end.adminDays[r]))
                continue;
            govDays[i] = end.adminDays[r];
            gov[i] = controlByRegion[r];
        }
        // 名义宣称、部族与羁縻
        const nominal = Int16Array.from(state), tribe = Int16Array.from(Cv.tribe, (t: any, i: any) => state[i] < 0 ? t : -1), jimi = new Int16Array(N).fill(-1);
        const tribes = Cv.tribes.map((t: any, _i: unknown) => { const hx = Math.min(W - 1, Math.max(0, (t.x / 2) | 0)), hy = Math.min(H - 1, Math.max(0, (t.y / 2) | 0)); return state[hy * W + hx] < 0 ? t : Object.assign({}, t, { hidden: true }); });
        // 松散政体境内不设省份，各地是“某某部、某某旗、某某盟”：按历史区块把国土分成若干部，部名取统治文化的文化库
        looseUnits(Cv, h, R, Hc, countries, state, regionPopulation, tribe, tribes);
        Object.assign(Cv, { country: state, province, countries, provinces, gov, govDays, nominal, tribe, jimi, jimis: [], tribes: tribes.map((t: any) => t.hidden ? Object.assign({}, t, { x: -1e6, y: -1e6 }) : t) });
        let tribalArea = 0, claimArea = 0, inhabitedArea = 0, independentInhabitedArea = 0;
        for (let i = 0; i < N; i++)
            if (h.domain[i]) {
                const area = h.area[(i / W) | 0];
                claimArea += area;
                if (state[i] < 0)
                    tribalArea += area;
                // 与上面人口密度使用同一套最终人口分配，排除无人地和无法生存的土地。
                const r = R.regionOf[i];
                if (r && regionPopulation[r] > 0 && h.weight[i] > 0 && R.weight[r] > 0) {
                    inhabitedArea += area;
                    if (state[i] < 0)
                        independentInhabitedArea += area;
                }
            }
        // 国家总数含松散政体（游牧、部落、落后政体与酋邦，由都城向外渐淡）；另记其中松散政体的数目
        const looseK = countries.filter((c: any) => c.gradKm).length;
        Object.assign(Cv.stats, { population: Math.round(regionPopulation.reduce((a: any, b: any) => a + b, 0)), countries: nK, settlements: Cv.cities.length, looseCountries: looseK, provinces: provinces.length, tribalShare: tribalArea / Math.max(1, claimArea), independentInhabitedShare: independentInhabitedArea / Math.max(1, inhabitedArea), jimis: 0, endYear: Hc.D.E });
        if (regimeDays) {
            G.Borders.provinceBoundaries(P, world.Hy, countryF, province, provinces, Cv.cities, world.cfg.seed, provinceF);
        } else {
            for (let f = 0; f < FN; f++) {
                const r = F[f], v = countryF[f] >= 0 ? end.prov[r] : -1;
                provinceF[f] = v >= 0 ? end.provIdx[v] : Math.min(-1, countryF[f]);
            }
        }
        // 玩家在创作台画下的飞地、内陆小块领土是有意为之：按玩家国界（人文网格）核对，多数格属于该国的碎块不当作碎屑并入邻国
        // 玩家画的国界、省界是定稿：区块边界按山川细化时只能在玩家边界两侧一格之内摆动，离边界更远的格一律按玩家的归属
        {
            const PC = Cv.creation && Cv.creation.countryCells, PP = Cv.creation && Cv.creation.provinceCells, vW = Cv.W, vH = Cv.H;
            if (PC && PC.length === vW * vH) {
                const inner = (A: any, v: any) => { const y = (v / vW) | 0, x = v - y * vW, a = A[v]; for (let dy = -1; dy <= 1; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= vH)
                        continue;
                    for (let dx = -1; dx <= 1; dx++)
                        if (A[yy * vW + ((x + dx + vW) % vW)] !== a)
                            return false;
                } return true; };
                const inC = new Uint8Array(vW * vH), inP = new Uint8Array(vW * vH);
                for (let v = 0; v < inC.length; v++) {
                    if (PC[v] >= 0 && inner(PC, v))
                        inC[v] = 1;
                    if (PP && PP[v] >= 0 && inner(PP, v))
                        inP[v] = 1;
                }
                for (let f = 0; f < FN; f++) {
                    if (!(F[f] > 0))
                        continue;
                    const y = (f / P.W) | 0, x = f - y * P.W, v = Math.min(vH - 1, (y * vH / P.H) | 0) * vW + Math.min(vW - 1, (x * vW / P.W) | 0);
                    if (inC[v] && countryF[f] !== PC[v]) {
                        countryF[f] = PC[v];
                        provinceF[f] = PP && PP[v] >= 0 ? PP[v] : -1;
                    }
                    if (inP[v] && countryF[f] === PC[v] && provinceF[f] !== PP[v])
                        provinceF[f] = PP[v];
                }
            }
        }
        Cv.countryF = countryF;
        Cv.provinceF = provinceF;
        bindProvinceSeats(Cv,P,provinces,regimeDays);
        const anchors = G.Borders.anchors(provinceF, P.W, provinces.length);
        provinces.forEach((p: any, k: any) => { const a = anchors[k]; if (a) {
            p.lx = a.x;
            p.ly = a.y;
            p.lsize = a.size;
        } });
        // 遗迹：从整部推演史里提取，并标记圣城
        try {
            Cv.heritage = G.HistoryHeritage ? G.HistoryHeritage.build(Hc, Cv, h) : [];
        }
        catch (e) {
            console.warn('遗迹提取失败', e);
            Cv.heritage = [];
        }
        // 自然胜景（物理地理层）、重大工程终局细化（历史因果层）与奇观（后置演绎层）
        buildPoiLayers(world, Hc, world.cfg && world.cfg.soloRolls ? world.cfg.soloRolls.poi | 0 : 0);
    }
    function buildPoiLayers(world: { Cv?: { naturals?: unknown[]; works?: unknown[] } }, Hc: unknown, soloCount: number) {
        const Cv = world.Cv;
        if (!Cv) return;
        const shortFn = Hc && G.HistoryHeritage?.shortFor(Hc);
        try {
            Cv.naturals = G.NaturalWonders ? G.NaturalWonders.build(world, Hc) : [];
        } catch (e) { console.warn('自然胜景提取失败', e); Cv.naturals = []; }
        try {
            Cv.works = G.HistoryWorksGeo ? G.HistoryWorksGeo.build(world, Hc, shortFn) : [];
        } catch (e) { console.warn('重大工程细化失败', e); Cv.works = []; }
        if (G.HistoryWorksGeo?.earlyRail) {
            try { G.HistoryWorksGeo.earlyRail(world, Hc); }
            catch (e) { console.warn('早期铁路细化失败', e); }
        }
        rebuildWondersOnly(world, Hc, soloCount);
    }
    interface FarmWonder {
        proto:string; name:string; r:number; done:number|null; now:string;
        traits?:readonly {id:string}[]; companionWorks?:readonly string[];
    }
    interface FarmAqueduct {
        id:string; proto:string; segs:readonly { regions:readonly number[]; now:string; done:number|null }[];
    }
    interface FarmBasis {
        production:number; available:number; after:number; unitCost:number;
        bonus:number; gain:number; names:string[]|undefined;
    }
    interface FarmLedger {
        foodProduction:Float64Array; foodAvailable:Float64Array; foodAfterFort:Float64Array;
        foodDemand:Float64Array; unitCost:Float64Array; cropFood:Float64Array; farmGain:Float64Array; farmBonus:Float64Array;
        farmWorks:Record<number,string[]>; summary:{unmet:number};
        beforeWonders?:{unmet:number; regions:Record<number,FarmBasis>};
    }
    // 奇观在通史之后生成，只修正终年本区，不回写以前的粮运、人口与驻军。
    // 同类取最强，伴生渡槽提高本体效果，不再作为第二笔奖励。
    const farmWonders: Record<string,number> = {
        'city-aqueduct': .12, 'city-peak': .08, 'garden-floating': .14,
        'palace-hanging': .06, 'magic-garden': .09
    };
    function wonderHarvest(e:FarmLedger, year:number, wonders:readonly FarmWonder[], works:readonly FarmAqueduct[]) {
        const byRegion = new Map<number, Map<string, { name: string; value: number }>>();
        const aqueducts = new Map(works.filter(w => w.proto === 'work-aqueduct').map(w => [w.id, w]));
        for (const w of wonders) {
            if (!(w.r > 0 && w.done !== null && w.done <= year && e.cropFood[w.r] > 0)) continue;
            const strength = w.now === 'whole' || w.now === 'convert' ? 1 : w.now === 'hurt' ? .45 : 0;
            if (!strength) continue;
            const lift = w.traits?.some(t => t.id === 'tr-hydro-lift');
            const supplied = w.companionWorks?.some(id => aqueducts.get(id)?.segs.some(s =>
                s.regions.includes(w.r) && s.done !== null && s.done <= year && s.now === 'active'));
            const innate = farmWonders[w.proto] ?? 0;
            const value = Math.max(innate, lift ? .04 : 0, supplied ? .10 : 0) * strength;
            if (!value) continue;
            const kind = innate ? w.proto : supplied ? 'work-aqueduct' : 'tr-hydro-lift';
            const name = innate ? w.name : w.name + (supplied ? '（引水渡槽）' : '（巧械汲水）');
            let local = byRegion.get(w.r);
            if (!local) byRegion.set(w.r, local = new Map());
            if ((local.get(kind)?.value ?? 0) < value) local.set(kind, {name, value});
        }
        if (!byRegion.size && !e.beforeWonders) return e;
        // 只存受影响地区的未加成结果，重摇恢复原值，避免增产逐次累积或浮点漂移。
        const restored:FarmLedger={...e,foodProduction:e.foodProduction.slice(),foodAvailable:e.foodAvailable.slice(),
            foodAfterFort:e.foodAfterFort.slice(),unitCost:e.unitCost.slice(),farmWorks:{...e.farmWorks},
            farmBonus:e.farmBonus.slice(),farmGain:e.farmGain.slice(),summary:{...e.summary}};
        if(e.beforeWonders) {
            restored.summary.unmet=e.beforeWonders.unmet;
            for(const [id,base] of Object.entries(e.beforeWonders.regions)) {
                const r=Number(id);
                restored.foodProduction[r]=base.production;
                restored.foodAvailable[r]=base.available;
                restored.foodAfterFort[r]=base.after;
                restored.unitCost[r]=base.unitCost;
                restored.farmBonus[r]=base.bonus;
                restored.farmGain[r]=base.gain;
                if(base.names) restored.farmWorks[r]=base.names;
                else delete restored.farmWorks[r];
            }
            delete restored.beforeWonders;
        }
        const baseline:Record<number,FarmBasis>={};
        const unmet=restored.summary.unmet;
        for (const [r,local] of byRegion) {
            const production=restored.foodProduction[r], available=restored.foodAvailable[r], after=restored.foodAfterFort[r],
                unitCost=restored.unitCost[r], bonus=restored.farmBonus[r], gain=restored.farmGain[r], names=restored.farmWorks[r];
            const boost=Math.min(.45-bonus,.18,Array.from(local.values()).reduce((total,w)=>total+w.value,0));
            if(boost<=0) continue;
            baseline[r]={production,available,after,unitCost,bonus,gain,names};
            // 仅对当期收获的种植粮加成，牧猎、渔产和未单列的生计粮维持原量。
            const extra=restored.cropFood[r]*boost;
            restored.foodProduction[r]+=extra;
            restored.foodAvailable[r]+=extra;
            restored.foodAfterFort[r]+=extra;
            if(available>0) restored.unitCost[r]*=available/restored.foodAvailable[r];
            restored.farmGain[r]+=extra;
            restored.farmBonus[r]+=boost;
            restored.farmWorks[r]=[...(names??[]), ...Array.from(local.values(),w=>w.name)];
            restored.summary.unmet=Math.max(0,restored.summary.unmet-Math.min(extra,Math.max(0,e.foodDemand[r]-available)));
        }
        if(Object.keys(baseline).length) restored.beforeWonders={unmet,regions:baseline};
        return restored;
    }
    function rebuildWondersOnly(world: any, Hc: any, soloCount: number) {
        const Cv = world.Cv;
        if (!Cv) return;
        // 清理上一次奇观重摇留下的遗迹吸收标记和伴生微工程，保留自然胜景吸收与历史主体工程
        if (Array.isArray(Cv.heritage)) {
            for (const hi of Cv.heritage) {
                if (hi && hi.absorbedBy && String(hi.absorbedBy).startsWith('w_')) delete hi.absorbedBy;
            }
        }
        if (Array.isArray(Cv.works)) {
            Cv.works = Cv.works.filter((w: { geom?: string }) => w && w.geom !== 'micro');
        }
        const shortFn = Hc && G.HistoryHeritage?.shortFor(Hc);
        try {
            const res = G.HistoryWonders ? G.HistoryWonders.build(world, Hc, shortFn, soloCount) : { wonders: [], wonderLists: [], extraEvents: [] };
            Cv.wonders = res.wonders || [];
            Cv.wonderLists = res.wonderLists || [];
            Cv.wonderEvents = res.extraEvents || [];
        } catch (e) {
            console.warn('奇观推演失败', e);
            Cv.wonders = [];
            Cv.wonderLists = [];
            Cv.wonderEvents = [];
        }
        if (G.HistoryWorksGeo?.equipHarbor) {
            try { G.HistoryWorksGeo.equipHarbor(world, Hc); }
            catch (e) { console.warn('港口设施细化失败', e); }
        }
        const human = Hc?.Pol?.human;
        if (human?.economy?.farmBonus) {
            const previous = human.economy;
            human.economy = wonderHarvest(previous, Hc.D.E, Cv.wonders, Cv.works ?? []);
            if (previous === human.economy) return;
            const census = human.snapshots.at(-1);
            if (human.economy.trade && census) {
                const population = new Float64Array(Hc.R.nR + 1);
                for (let r=1;r<population.length;r++)
                    for (let i=census.offsets[r]; i<census.offsets[r+1]; i++) population[r]+=census.population[i];
                TradeAtlas.refresh(world.Geo, world.cfg, human.economy, population, Hc);
            }
            if (census?.year === Hc.D.E) {
                const terminal = { ...census, ...G.HumanEconomy.snapshotFood(Hc.D.E, human.economy) };
                human.snapshots = [...human.snapshots.slice(0, -1), terminal];
            }
        }
    }
    function bindProvinceSeats(Cv: any,P: any,provinces: any,generated: boolean) {
        const {countryF,provinceF} = Cv;
        // 先校对治所落点，再从最终细图写回城市和反向索引，保留玩家绘制的疆界。
        const cityPixel = (c: any) => Math.floor(c.y) * P.W + (Math.floor(c.x) % P.W + P.W) % P.W;
        provinces.forEach((pv: any, i: any) => {
            const seat = Cv.cities[pv.seat];
            if (!seat) return;
            const f = cityPixel(seat);
            if (pv.country !== seat.country || countryF[f] !== pv.country || seat.seat !== undefined) {
                pv.seat = -1;
                return;
            }
            if (generated) provinceF[f] = i;
            if (provinceF[f] === i) seat.seat = i;
            else pv.seat = -1;
        });
        if (generated)
            for (const c of Cv.cities)
                c.prov = provinceF[cityPixel(c)];
    }
    G.HistoryApply = { bindProvinceSeats, apply, buildPoiLayers, rebuildWondersOnly, colorCountries, completeCountrySeats, distributePopulation };
})(typeof self !== 'undefined' ? self : this);
