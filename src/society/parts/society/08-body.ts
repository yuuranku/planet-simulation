        // ================= 3. 文明发源地与范围 =================
        progressSoc('人文 · 文明发源地', 0.88);
        const urbanPhysical = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            urbanPhysical[i] = domain[i] && eN[i] < 0.72 && slopeN[i] < 0.105 ? 1 : 0;
        const civScore = new Float32Array(N);
        for (let i = 0; i < N; i++)
            civScore[i] = domain[i] ? 0.5 * popRel[i] + 0.25 * pot[i] + 0.15 * hab[i] + 0.1 * (order[i] ? 1 : 0) + 0.04 * n2((i % WSoc) * 0.2, ((i / WSoc) | 0) * 0.2) : -Infinity;
        const buildable = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            buildable[i] = urbanPhysical[i] && founders[i] >= 0 && popRel[i] >= popFloor * 0.6 ? 1 : 0;
        let nBuild = 0;
        for (let i = 0; i < N; i++)
            nBuild += buildable[i];
        // 生境交界处减慢文明扩张。跨种族贸易和迁徙仍由独立的交通与人口模拟处理。
        if (speciesLibraries.length > 1)
            for (let i = 0; i < N; i++) {
                if (founders[i] < 0) continue;
                const west = i % WSoc ? i - 1 : i + WSoc - 1, north = i < WSoc ? i : i - WSoc;
                if (founders[west] >= 0 && founders[i] !== founders[west] || founders[north] >= 0 && founders[i] !== founders[north])
                    civFriction[i] *= 1.22;
            }
        const civOrder = byScore(buildable, civScore);
        let validCount = 0;
        for (let i = 0; i < N; i++)
            validCount += domain[i];
        // The agricultural field already includes soils, growing seasons and dependable irrigation.
        // Store these two distinct livelihoods once for culture origins, regional history and roads.
        const grazing = new Uint8Array(N), woodland = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            if (!domain[i]) continue;
            const b = biome[i], k = kop[i];
            const steppe = k === 5 || k === 6;
            const cover = b === 3 ? 1 : b === 9 ? 0.83 : b === 14 ? 0.72 :
                b === 12 ? 0.55 : steppe ? 0.9 : b === 6 ? 0.44 : b === 1 ? 0.22 :
                (b === 7 || b === 8) ? 0.17 : 0.05;
            const water = Math.max(smoothstep(50, 300, Pr[i]), 0.65 * irrigationReliability[i] / 255, lakeCoast[i] ? 0.64 : 0);
            const farm = smoothstep(0.29, 0.77, pot[i]);
            const gentle = 1 - 0.73 * smoothstep(0.05, 0.20, slopeN[i]);
            const forage = cover * (0.17 + 0.83 * water) * gentle * (1 - 0.78 * farm);
            grazing[i] = Math.round(255 * forage);
            const canopy = b === 2 ? 1 : b === 13 ? 0.88 : b === 4 || b === 5 || b === 11 ? 0.78 : b === 10 ? 0.59 : b === 14 ? 0.36 : 0;
            const market = density[i] / (density[i] + Math.max(0.01, meanDensity));
            const riverMarket = order[i] >= 3 ? 0.18 : 0;
            woodland[i] = Math.round(255 * canopy * (1 - 0.76 * farm) * (1 - 0.40 * market - riverMarket));
            if (canopyCover?.[i]) woodland[i] = Math.max(woodland[i], canopyCover[i]);
        }
        const pastureOf = (i: any) => grazing[i] / 255;
        function generateCultureOrigins() {
            const civTarget = Math.max(1, Math.min(cfg.cultures, nBuild));
            // 按陆块人口分配发源地配额（每个有足够人口的陆块至少一个）
            const compPop = new Float64Array(landComp.count + 1);
            for (let i = 0; i < N; i++)
                if (landComp[i])
                    compPop[landComp[i]] += weight[i];
            const candidateByComp = new Map();
            for (const i of civOrder) {
                const k = landComp[i];
                if (!candidateByComp.has(k))
                    candidateByComp.set(k, []);
                candidateByComp.get(k).push(i);
            }
            const compOrder = [...compPop.keys()].filter((k: any) => k > 0 && compPop[k] > 0.004 && candidateByComp.has(k)).sort((a: any, b: any) => compPop[b] - compPop[a]);
            const compQuota = new Map();
            let left = civTarget;
            for (const k of compOrder)
                if (left > 0) {
                    compQuota.set(k, 1);
                    left--;
                }
            while (left > 0 && compOrder.length) {
                let best = compOrder[0], bv = -1;
                for (const k of compOrder) {
                    const v = compPop[k] / (compQuota.get(k) + 1);
                    if (v > bv) {
                        bv = v;
                        best = k;
                    }
                }
                compQuota.set(best, compQuota.get(best) + 1);
                left--;
            }
            const hearthCells: any = [], occH: any = [], placed = new Map(), exhausted = new Set();
            const minHD = Math.max(1, Math.sqrt(validCount / civTarget) * 0.45);
            for (const [k, qn] of compQuota) {
                const selected = spacedSelect(candidateByComp.get(k), qn, minHD, occH);
                hearthCells.push(...selected);
                placed.set(k, selected.length);
                if (selected.length < qn)
                    exhausted.add(k);
            }
            // 被间距限制占用不了的配额交给仍有候选的陆块，不产生无人区种子。
            while (hearthCells.length < civTarget) {
                let best = 0, bv = -1;
                for (const k of compOrder)
                    if (!exhausted.has(k)) {
                        const v = compPop[k] / ((placed.get(k) || 0) + 1);
                        if (v > bv) {
                            best = k;
                            bv = v;
                        }
                    }
                if (!best)
                    break;
                const selected = spacedSelect(candidateByComp.get(best), 1, minHD, occH);
                if (!selected.length) {
                    exhausted.add(best);
                    continue;
                }
                hearthCells.push(selected[0]);
                placed.set(best, (placed.get(best) || 0) + 1);
            }
        // 各聚居带先有种族，再形成文明。没有发源地的种族从自己的宜居格中选址。
        if (speciesLibraries.length > 1) {
            const represented = new Set(hearthCells.map((i: any) => founders[i]));
            for (const cell of civOrder) {
                const s = founders[cell];
                if (s < 0 || represented.has(s)) continue;
                hearthCells.push(cell);
                represented.add(s);
                if (represented.size === speciesLibraries.length) break;
            }
        }
            const civSeeds: any = hearthCells.map((c: any, _k: unknown) => ({ cell: c, strength: 0.88 + 0.2 * civScore[c], primary: true }));
            let CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            // 未被触及的有人口陆块：独立地方文化
            {
                const unreached = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    unreached[i] = domain[i] && !CV.labels[i] && founders[i] >= 0 && weight[i] > 0 ? 1 : 0;
                const comp = components(unreached), best = new Map();
                for (let i = 0; i < N; i++)
                    if (comp[i]) {
                        const b = best.get(comp[i]);
                        if (b === undefined || civScore[i] > civScore[b])
                            best.set(comp[i], i);
                    }
                const cpop = new Float64Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    if (comp[i])
                        cpop[comp[i]] += weight[i];
                let added = 0;
                let sizeC = new Int32Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    sizeC[comp[i]]++;
                for (const [k, cell] of best)
                    if (cpop[k] > 0.004 && sizeC[k] >= 60 && added < Math.max(2, Math.round(civTarget * 0.5))) {
                        civSeeds.push({ cell, strength: 0.8, primary: false });
                        added++;
                    }
                if (added)
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            }
            // 草原游牧文明：发源地按人口与地力挑选，总落在农耕沃土上；而大片连续的草原（BS 半干旱草原、温带草原）
            // 历来自成一系——游牧民族是草原的主人。只有足够大的草原才会孕育游牧文明，荒漠（BW）不算草原。
            // 数量随草原规模而定，最多约为文明数的 1/7，不再因为“干旱”就把大片疆域判成游牧。
            let steppeMul = null;
            {
                const steppe = new Uint8Array(N);
                let nDom = 0;
                for (let i = 0; i < N; i++) {
                    if (!domain[i])
                        continue;
                    nDom++;
                    if (!newW[i] && eN[i] <= 0.38 && pastureOf(i) >= 0.65 && weight[i] > 0)
                        steppe[i] = 1;
                }
                const comp = components(steppe), size = new Int32Array(comp.count + 1), best = new Int32Array(comp.count + 1).fill(-1);
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k)
                        continue;
                    size[k]++;
                }
                // 种子取草原腹地（离草原边缘远）里人口最多的格
                const inner = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    if (steppe[i]) {
                        let all = 1;
                        for (let d = 0; d < 8 && all; d++) {
                            const j = NB[i * 8 + d];
                            if (j >= 0 && !steppe[j])
                                all = 0;
                        }
                        inner[i] = all;
                    }
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k || !inner[i])
                        continue;
                    if (best[k] < 0 || weight[i] > weight[best[k]])
                        best[k] = i;
                }
                const minSize = Math.max(30, nDom * 0.0045), maxN = Math.max(1, Math.round(civTarget / 7));
                const ks = [];
                for (let k = 1; k <= comp.count; k++)
                    if (size[k] >= minSize && best[k] >= 0)
                        ks.push(k);
                ks.sort((a: any, b: any) => size[b] - size[a]);
                const occ = civSeeds.map((sd: any) => sd.cell);
                let added = 0;
                for (const k of ks) {
                    if (added >= maxN)
                        break;
                    const cand = [];
                    for (let i = 0; i < N; i++)
                        if (comp[i] === k && inner[i] && founders[i] >= 0)
                            cand.push(i);
                    cand.sort((p: any, q: any) => weight[q] - weight[p] || p - q);
                    const sp = spacedSelect(cand, 1, minHD * 0.8, occ);
                    if (!sp.length)
                        continue;
                    civSeeds.push({ cell: sp[0], strength: 0.85, primary: false, steppe: true });
                    added++;
                }
                if (added) {
                    steppeMul = new Float32Array(N);
                    for (let i = 0; i < N; i++) {
                        const v = pastureOf(i);
                        steppeMul[i] = v >= 0.5 ? 1.2 : v >= 0.2 ? 0.85 : biome[i] === 7 || biome[i] === 8 ? 0.7 : 0.55;
                    }
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys, steppeMul });
                }
            }
            return { civSeeds, CV };
        }
        // A draft's culture IDs are stable editor IDs. Convert its inhabited regions to
        // the native seed order and measure influence with the world's own travel costs.
        function readCultureOrigins(draft: any) {
            const rows: any = new Map(draft.cultures.map((c: any) => [c.id, c])), best = new Map();
            for (let i = 0; i < N; i++) {
                const id = draft.layer[i];
                if (domain[i] && rows.has(id) && (!best.has(id) || civScore[i] > civScore[best.get(id)]))
                    best.set(id, i);
            }
            if (options.languageScope) {
                // Multiple authored civilizations can occupy distinct fine pixels of one
                // simulation cell. They each retain an origin even without a coarse majority.
                for (let f = 0; f < options.fineCultures.length; f++) {
                    const id = options.fineCultures[f];
                    if (!best.has(id) && rows.has(id) && PSoc.elev[f] > 0 && !Hy.lake[f])
                        best.set(id, (Math.floor(f / FW) >> 1) * WSoc + ((f % FW) >> 1));
                }
            }
            if (!best.size)
                return null;
            const civSeeds = [], ids = new Map();
            for (const row of rows.values()) {
                if (!best.has(row.id))
                    continue;
                let cell = best.get(row.id);
                if (row.origin) {
                    const at = Math.floor(row.origin[1]) * WSoc + ((Math.floor(row.origin[0]) % WSoc + WSoc) % WSoc);
                    if (domain[at] && draft.layer[at] === row.id)
                        cell = at;
                }
                civSeeds.push({ cell, primary: true, strength: Number.isFinite(civScore[cell]) ? 0.88 + 0.2 * civScore[cell] : 1, row });
                ids.set(row.id, civSeeds.length);
            }
            const owner = Int32Array.from(draft.layer, (id: any) => ids.get(id) || 0);
            const CV = territory(civSeeds.map((s: any, k: any) => ({ ...s, domain: k + 1 })), { valid: domain, friction: civFriction, trans: phys, owner });
            for (let i = 0; i < N; i++)
                if (owner[i] && (domain[i] || options.languageScope?.has(draft.layer[i])))
                    CV.labels[i] = owner[i];
            return { civSeeds, CV };
        }
        const { civSeeds, CV } = (options.draftCultures && readCultureOrigins(options.draftCultures)) || generateCultureOrigins();
        // 远离大陆的岛屿：经海路由最近的有人陆地传播（沿岸与跨海航行），使群岛也有文化、语言与宗教归属。
        // 跨海代价 1.6 倍于陆路，最远约 1500 km；更远的孤岛仍保持无人。
        function fillIslands(T: any) {
            const lab = T.labels, cost = T.cost, dist = new Float32Array(N).fill(Infinity), carry = new Int32Array(N), cc = new Float64Array(N), hp = new (Heap as any)(N), maxD = 1500 / cellKm;
            for (let i = 0; i < N; i++)
                if (lab[i] > 0) {
                    dist[i] = 0;
                    carry[i] = lab[i];
                    cc[i] = isFinite(cost[i]) ? cost[i] : 0;
                    hp.push(i, 0);
                }
            while (hp.n) {
                const i = hp.pop(), d = dist[i];
                for (let k = 0; k < 8; k++) {
                    const j = NB[i * 8 + k];
                    if (j < 0 || ice[j] || lab[j] > 0)
                        continue;
                    const step = DL[k] * (land[j] ? 1 : 1.6), nd = d + step;
                    if (nd > maxD || nd >= dist[j])
                        continue;
                    dist[j] = nd;
                    carry[j] = carry[i];
                    cc[j] = cc[i] + step * 2.2;
                    hp.push(j, nd);
                }
            }
            let n = 0;
            for (let i = 0; i < N; i++)
                if (domain[i] && !lab[i] && carry[i] > 0) {
                    lab[i] = carry[i];
                    cost[i] = cc[i];
                    n++;
                }
            return n;
        }
        fillIslands(CV);
        const civ = CV.labels; // 1..nCiv
        const nCiv = civSeeds.length;
        const influence = new Uint8Array(N);
        {
            const byCiv: any = Array.from({ length: nCiv + 1 }, () => []);
            for (let i = 0; i < N; i++)
                if (civ[i] && Number.isFinite(CV.cost[i]))
                    byCiv[civ[i]].push(CV.cost[i]);
            const qs = byCiv.map((a: any) => { a.sort((x: any, y: any) => x - y); return [a[Math.floor(a.length * 0.34)] || 0, a[Math.floor(a.length * 0.72)] || 0]; });
            for (let i = 0; i < N; i++)
                if (civ[i])
                    influence[i] = CV.cost[i] <= qs[civ[i]][0] ? 3 : CV.cost[i] <= qs[civ[i]][1] ? 2 : 1;
        }
        // 生计类型：看文明的整片疆域里“人住在哪里”。草原（BS、温带草原）是牧场；荒漠（BW）只算很小的放牧价值——
        // 荒漠里的人口集中在河谷与绿洲，以灌溉农业为生（古埃及式），不能因为疆域大半是沙漠就判成游牧。
        // 按人口（承载）加权为主、面积为辅；大河沿岸与良田不计为牧场。
        const aridShare = new Float64Array(nCiv + 1);
        {
            const n = new Float64Array(nCiv + 1), pw = new Float64Array(nCiv + 1), ps = new Float64Array(nCiv + 1), wsum = new Float64Array(nCiv + 1);
            for (let i = 0; i < N; i++) {
                const k = civ[i];
                if (!k || !land[i])
                    continue;
                const v = pastureOf(i);
                n[k]++;
                ps[k] += v;
                pw[k] += v * weight[i];
                wsum[k] += weight[i];
            }
            for (let k = 1; k <= nCiv; k++)
                aridShare[k] = n[k] ? 0.65 * (wsum[k] > 0 ? pw[k] / wsum[k] : 0) + 0.35 * ps[k] / n[k] : 0;
        }
        const subsistence = civSeeds.map((s: any, k: any) => {
            if (s.row?.subsistence)
                return s.row.subsistence;
            const c = s.cell, b = biome[c];
            if (newW[c])
                return 'new-world';
            if (eN[c] > 0.38)
                return 'highland';
            if (s.steppe || aridShare[k + 1] >= 0.5 || (aridShare[k + 1] >= 0.32 && (kop[c] === 5 || kop[c] === 6 || b === 3) && !order[c] && pot[c] < 0.35))
                return 'pastoral'; // 人口以草原牧场为主，或起源于贫瘠且无河的草原
            if (oceanCoast[c] || dCoast[c] <= 2)
                return pot[c] > 0.45 ? 'agrarian' : 'maritime';
            if (woodland[c] >= 140 || pot[c] < 0.25)
                return 'tribal';
            return 'agrarian';
        });
        const libFor = (() => {
            const usedLib = new Set();
            return (cat: any) => {
                let pool = LIBS.filter((l: any) => l.cat === cat && !usedLib.has(l.id));
                if (!pool.length)
                    pool = LIBS.filter((l: any) => l.cat === cat);
                if (!pool.length)
                    pool = LIBS.filter((l: any) => !usedLib.has(l.id) && l.cat !== 'new-world');
                if (!pool.length)
                    pool = LIBS.filter((l: any) => l.cat !== 'new-world');
                if (!pool.length)
                    pool = LIBS;
                const l = pool[Math.floor(nr() * pool.length)];
                usedLib.add(l.id);
                return l;
            };
        })();
        const civLib = civSeeds.map((s: any, k: any) => s.row ? draftLibrary(s.row) : libFor(subsistence[k]));
        const libAt = (cell: any) => (siteLanguage && langLib[language[cell] - 1]) || civLib[civ[cell] - 1] || langLib[language?.[cell] - 1] || LIBS[0];
        const shortDraw = (lib: any, key: any, max: any) => G.NameGen.shortDraw(drawSoc, lib, key, max);
        function cultureRows() {
            return civSeeds.map((s: any, k: any) => {
                const lib = civLib[k];
                const row = s.row ? { ...s.row, creation: s.row.id } : {
                    name: shortDraw(lib, 'states', 4) + '文明', style: lib.label,
                    subsistence: subsistence[k], primary: s.primary,
                    species: speciesLibraries[founders[s.cell]].id
                };
                G.HumanRules.cultureSpecies(speciesLibraries, row);
                return { ...row, library: lib.label, libraryId: lib.id };
            });
        }
        function languageRows() {
            const used = new Set(options.languageUsedNames), pools = new Map();
            return langSeeds.map((s: any, k: any) => {
                let name = s.row?.name;
                if (!name && options.languageScope) {
                    const id = civSeeds[langFamily[k] - 1].row.id;
                    if (!pools.has(id)) {
                        const rnd = mulberry32(cfg.seed ^ Math.imul(id, 7919));
                        pools.set(id, { rnd, draw: G.NameGen.drawer(used, rnd) });
                    }
                    const pool = pools.get(id);
                    name = G.NameGen.languageName(langLib[k], pool.draw, used, pool.rnd);
                }
                name ||= shortDraw(langLib[k], 'regions', 4) + '语';
                return { ...(s.row && { creation: s.row.id }), name, family: langFamily[k] - 1, culture: langFamily[k] - 1 };
            });
        }
        function religionRows() {
            // 宗教：从所选宗教库生成；按发源地文明的生计大类与写实 / 架空风格匹配库，尽量不重复
            const RLIBS = G.ReligionLibrary.selected(cfg), usedR = new Map();
            return relSeeds.map((s: any, k: any) => {
                const lib = libAt(s.cell), cat = civ[s.cell] > 0 ? subsistence[civ[s.cell] - 1] : lib.cat, fantasy = lib.mode === 'fantasy';
                const score = (rl: any) => (rl.cats && rl.cats.includes(cat) ? 2 : 0) + ((rl.mode === 'fantasy') === fantasy ? 1.5 : 0) - 2.5 * (usedR.get(rl.id) || 0) + nr() * 0.8;
                let rl = null, bs = -1e9;
                for (const x of RLIBS) {
                    const v = score(x);
                    if (v > bs) {
                        bs = v;
                        rl = x;
                    }
                }
                if (!rl)
                    return { name: shortDraw(lib, 'regions', 3) + '教', type: 'polytheist', spread: 'missionary' };
                const nUsed = usedR.get(rl.id) || 0;
                usedR.set(rl.id, nUsed + 1);
                const name = G.ReligionLibrary.nameFor(rl, usedNames, nUsed, () => shortDraw(lib, 'regions', 3), nr);
                usedNames.add(name);
                const col = rl.color ? rl.color.map((v: any, i: any) => Math.max(0, Math.min(255, Math.round(v + (nUsed ? (i === nUsed % 3 ? 38 : -14) * Math.min(2, nUsed) : 0))))) : null;
                return { name, ...G.ReligionLibrary.attributes(rl, rl.type, nUsed + k), color: col };
            });
        }
        const theme = options.theme;
        const asLayer = (field: any) => Int16Array.from(field, (v: any, i: any) => domain[i] ? v - 1 : -1);
        if (theme === 'culture')
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { W: WSoc, H: HSoc, land, culture: asLayer(civ), cultures: cultureRows() };
