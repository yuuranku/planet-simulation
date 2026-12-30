        // ================= 7. 城市选址（配额 + 缺口审计） =================
        progressSoc(options.transportCities ? '人文 · 读取现有城址' : '人文 · 城市选址', 0.9);
        // 时令河仍是交通走廊，但通水不足八个月的河段不能扩散常年取水便利。
        const streams = Uint8Array.from(order, (v, i) => v > 0 && (!waterSoc || waterSoc.riverReliability(riverCell[i]) >= 2 / 3) ? 1 : 0);
        const major = Uint8Array.from(order, v => v >= 2 ? 1 : 0);
        const sc = Math.min(WSoc, HSoc);
        const riverAccess = proximity(streams, Math.max(2, Math.min(12, Math.round(sc / 96)))), majorAccess = proximity(major, Math.max(2, Math.min(10, Math.round(sc / 110))));
        const lakeAccess = waterSoc ? freshShore : proximity(lake, Math.max(1, Math.min(5, Math.round(sc / 180))));
        const confluence = proximity(Uint8Array.from(incoming, (v, i) => v >= 2 && order[i] ? 1 : 0), Math.max(2, Math.min(8, Math.round(sc / 144))));
        if (!waterSoc) {
            let ref = 1;
            const qs: number[] = [];
            for (let i = 0; i < N; i++)
                if (domain[i] && qSoc[i] > 0)
                    qs.push(qSoc[i]);
            qs.sort((a, b) => a - b);
            ref = Math.max(1, qs[Math.floor(qs.length * 0.96)] || 1);
            for (let i = 0; i < N; i++)
                if (domain[i])
                    groundwater[i] = clampSoc(Math.log1p(qSoc[i]) / Math.log1p(ref), 0, 1) * (0.52 + 0.48 * smoothstep(150, 900, Pr[i]));
        }
        const fresh = new Float32Array(N);
        for (let i = 0; i < N; i++)
            fresh[i] = domain[i] ? Math.max(riverAccess[i], lakeAccess[i], groundwater[i]) : 0;
        if (geoSitesSoc) for (const [i, flow] of geoSitesSoc.springSupply)
            fresh[i] = Math.max(fresh[i], Math.sqrt(flow));
        const riverBank = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (domain[i] && (order[i] || [1, 3, 4, 6].some((d: any) => { const j = NB[i * 8 + d]; return j >= 0 && order[j]; })))
                riverBank[i] = 1;
        const riverCorridor = Uint8Array.from(majorAccess, (v: any, i: any) => v > 0 && domain[i] ? 1 : 0);
        const sacred = new Uint8Array(N);
        relSeeds.forEach((s: any) => sacred[s.cell] = 1);
        const junction = new Uint8Array(N), landing = new Uint8Array(N);
        for (const a of anchors) {
            if (a.kind === 'river-junction' || a.kind === 'pass')
                junction[a.cell] = 1;
            if (a.kind === 'coastal-landing')
                landing[a.cell] = 1;
        }
        const ir = Math.max(2, Math.min(12, Math.round(sc / 96)));
        const pSacred = proximity(sacred, ir), pJunction = proximity(junction, ir), pLanding = proximity(landing, ir);
        const layout = new Float32Array(N);
        {
            const lr = mulberry32(cfg.seed + 77);
            for (let i = 0; i < N; i++)
                layout[i] = lr() * 2 - 1;
            const b = boxBlur(layout, 2);
            let m = 0;
            for (let i = 0; i < N; i++)
                m = Math.max(m, Math.abs(b[i]));
            for (let i = 0; i < N; i++)
                layout[i] = b[i] / (m || 1);
        }
        const siteScore = new Float32Array(N);
        if (options.M) G.MagicCivil.attract(options.M, WSoc, HSoc, siting.towns);
        for (let i = 0; i < N; i++) {
            if (!domain[i] || !civ[i] || !canSettleAt(i) || (options.siteCulture != null && options.draftCultures.layer[i] !== options.siteCulture)) {
                siteScore[i] = -Infinity;
                continue;
            }
            const riverScore = 0.58 * riverAccess[i] + 0.42 * majorAccess[i];
            const dryNeed = clampSoc((0.16 - annualN[i]) / 0.16, 0, 1);
            const terrainPen = 0.62 * clampSoc(slopeN[i] / 0.06, 0, 1) + 0.38 * clampSoc((eN[i] - 0.48) / 0.3, 0, 1);
            const human = 0.16 * access[i] + 0.05 * influence[i] / 3 + 0.08 * pSacred[i] + 0.07 * pJunction[i] + 0.04 * pLanding[i];
            siteScore[i] = 0.4 * popRel[i] + 0.15 * pot[i] + 0.14 * hab[i] + 0.1 * fresh[i] + 0.03 * riverScore + 0.03 * confluence[i] + 0.05 * oceanCoast[i] + 0.06 * lakeCoast[i] + 0.1 * hab[i]
                - 0.18 * dryNeed * (1 - fresh[i]) - 0.22 * terrainPen + human + 0.035 * layout[i] + siting.towns[i];
            if (geoSitesSoc && geoSoc) {
                // 同一人文格常含河滩和台地。按实际陆地覆盖计风险，轻度泛滥保留滨水优势。
                const f = 2 * (Math.floor(i / WSoc) * FW + i % WSoc);
                let exposed = 0, count = 0;
                for (let k = 0; k < 4; k++) {
                    const j = f + (k & 1) + (k >> 1) * FW;
                    if (PE[j] <= 0 || HL[j] || CS[j] === 2) continue;
                    exposed += geoSoc.surface.flood[j];
                    count++;
                }
                // 内海港与盐湖港只有交通优势。极旱地即使邻近矿藏，也须有可饮用的本地水源。
                if (!count || (Pr[i] < 80 && !freshShore[i] && groundwater[i] < .12 &&
                    !geoSitesSoc.springSupply.has(i) && !(riverBank[i] && riverAccess[i] >= .5))) {
                    siteScore[i] = -Infinity;
                    continue;
                }
                siteScore[i] -= 0.1 * (exposed / (255 * count)) ** 2;
                if (geoSitesSoc.portScores[i])
                    siteScore[i] += 0.24 * (geoSitesSoc.portScores[i] / 255 - 0.32);
                siteScore[i] += 0.28 * (geoSitesSoc.mine.get(i) || 0);
            }
        }
        const watered = (i: number) => (fresh[i] >= .26 || ((oceanCoast[i] || lakeCoast[i]) &&
            (!waterSoc || Pr[i] >= 150 || fresh[i] >= .12))) && popRel[i] >= popFloor * .45;
        const urbanValid = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            urbanValid[i] = urbanPhysical[i] && civ[i] && isFinite(siteScore[i]) && (popRel[i] >= popFloor || watered(i)) ? 1 : 0;
        if (options.suitabilityOnly) {
            const values = new Float32Array(N);
            let low = Infinity, high = -Infinity;
            for (let i = 0; i < N; i++)
                if (urbanValid[i]) {
                    low = Math.min(low, siteScore[i]);
                    high = Math.max(high, siteScore[i]);
                }
            for (let i = 0; i < N; i++)
                if (urbanValid[i])
                    values[i] = 0.01 + 0.99 * (siteScore[i] - low) / (high - low || 1);
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { values, seatScores: provinceSeatScores({ hab, pot, oceanCoast, order, portScores }) };
        }
        let eligibleCells = 0, settledArea = 0, residents = 0;
        for (let i = 0; i < N; i++) {
            eligibleCells += urbanValid[i];
            if (!domain[i] || (options.siteCulture != null && options.draftCultures.layer[i] !== options.siteCulture))
                continue;
            const people = weight[i] * popTotal;
            residents += people;
            // 极稀疏的土地按实际供养人口折算服务范围。面积以平方公里计，与地图分辨率无关。
            settledArea += Math.min(areaSoc[Math.floor(i / WSoc)], people / 2);
        }
        const estimate = residents / 125000 + settledArea / 100000;
        const target = Math.min(eligibleCells, Math.max(1, Math.round(cfg.towns || estimate)));
        const lateReserve = Math.round(target * .07), preservedCells = new Set();
        // 海峡先由两岸地形确定。预留成对的港址后，其余城市按同一套间距、人口与供养规则生成。
        const straitSites: any = [], straitPorts = new Map();
        interface OasisSoc {
            cell: number; x: number; y: number; px: number; py: number; q: number; elev: number; score: number;
            water?: number; spring?: number;
        }
        const oasisSites = new Map<number, OasisSoc>();
        // 远古地貌优先在有居民供养、确有临海陆格的岸段留出港址。
        // 城市仍由通常的文明、政权、人口、道路与历史流程生成。
        const ancientPorts = new Map();
        function reserveHarbor(kind: any, ax: any, ay: any, radius: any) {
            if (!Number.isFinite(ax) || !Number.isFinite(ay) || straitPorts.size >= target) return;
            const reach = Math.max(5, Math.min(36, Math.ceil(radius*.56)));
            const cos = Math.max(.22,Math.sin(Math.PI*(ay+.5)/PSoc.H));
            let best: any;
            for (let dy=-reach; dy<=reach; dy++) {
                const y=ay+dy;
                if (y<=0 || y>=PSoc.H-1) continue;
                const range=Math.ceil(reach/cos);
                for (let dx=-range; dx<=range; dx++) {
                    const x=(ax+dx+FW)%FW, j=y*FW+x, i=coarse(j), d=Math.hypot(dx*cos,dy);
                    if (d>reach || PE[j]<=0 || HL[j] || !domain[i] || !civ[i] || !Number.isFinite(siteScore[i]) ||
                    i===treeCell || ancientPorts.has(i) || !oceanCoast[i] || !settlementClimateAt(settlementTerrain,x+.5,y+.5)) continue;
                    let open=false, inland=0;
                    for (const k of [j-FW,j+FW,y*FW+(x+1)%FW,y*FW+(x+FW-1)%FW]) {
                        if (PE[k]<=0 && !HL[k] && CS[k]!==4) open=true;
                        if (PE[k]>0 && !HL[k] && CS[k]!==2) inland++;
                    }
                    if (!open || !inland || !supportsTown(i)) continue;
                    // 窗口里的水格必须能驶向海面，不能只数近旁四格。
                    let landing=false;
                    for(let k=0;k<8;k++) {
                        const q=NB[i*8+k];
                        if(q>=0 && sea[q] && !seaIce[q]) {landing=true;break;}
                    }
                    // 岛外隔水的耕地不能算进港址的陆路腹地。
                    const row=(i/WSoc)|0,col=i%WSoc;
                    let food=0;
                    for(let v=Math.max(0,row-2);v<=Math.min(HSoc-1,row+2);v++)for(let u=-2;u<=2;u++) {
                        const q=v*WSoc+(col+u+WSoc)%WSoc;
                        if(landComp[q]===landComp[i]) food+=weight[q]*popTotal/(1+Math.hypot(u,v-row));
                    }
                    const quality=2*hab[i]+pot[i]+.38*inland-.005*PE[j]-9*slopeN[i]-.77*d+
                        (landing ? 2.6 : 0)+Math.log1p(food/800)+.55*Math.log1p(weight[i]*popTotal/200);
                    if (!best || quality>best.quality) best={i,j,quality};
                }
            }
            if (!best) return;
            straitPorts.set(best.i,best.j);
            ancientPorts.set(best.i,kind);
            siteScore[best.i] += .24;
        }
        // 沙漠水源和城址在修路前配对。保留水边的可居住陆格，城镇仍须满足最低供养条件。
        function selectOasisTowns(limit: number) {
            if (!limit) return;
            const candidates: OasisSoc[] = [];
            const desert = (i: number) => Cl.biome[i] === 7 || Cl.biome[i] === 8;
            for (let y = 4; y < PSoc.H - 4; y++) for (let x = 0; x < FW; x++) {
                const i = y * FW + x;
                if (PE[i] <= 0 || HL[i]) continue;
                const index = geoSitesSoc?.springIndex.get(i);
                if (!desert(i) && index === undefined) continue;
                // flow 是相对补给强度。折为选址用的等效供水量，不写回水系，也不与同源河流相加。
                const flow = index !== undefined && waterSoc ? waterSoc.spring(i) : 0;
                const river = waterSoc && !waterSoc.riverOpen(i) ? 0 : HQ[i];
                const q = Math.max(river, qth * 3 * flow);
                if (q <= qth * .35) continue;
                const cell = (y >> 1) * WSoc + (x >> 1);
                if (!urbanPhysical[cell] || !Number.isFinite(siteScore[cell]) || oceanCoast[cell] || lakeCoast[cell]) continue;
                let dry = 0;
                for (let dy = -3; dy <= 3; dy += 2) for (let dx = -3; dx <= 3; dx += 2)
                    if (desert((y + dy) * FW + (x + dx + FW) % FW)) dry++;
                if (dry < (flow ? 5 : 9) || !supportsTown(cell)) continue;
                const px = (flow ? x : x ^ 1) + .5, py = (flow ? y : y ^ 1) + .5;
                if (!settlementClimateAt(settlementTerrain, px, py) || !routeSurface.segment(px, py, x+.5, y+.5, 0)) continue;
                const score = dry * Math.log1p(q / qth) * (1 + Math.max(0, siteScore[cell]));
                candidates.push({ cell, x: x+.5, y: y+.5, px, py, q, elev: PE[i],
                    ...(index !== undefined && geoSoc && { water: i, spring: geoSoc.springs.kind[index] }),
                    // 有常年河水时只奖励泉源额外提供的水量，让独立复出口优先成为绿洲。
                    score: score + 16 * Math.max(0, flow - river / (3 * qth)) });
            }
            candidates.sort((a, b) => b.score - a.score);
            const spacing = G.DataNaturals.BY_ID['nat-oasis'].minSpacingKm * clampSoc(R / 6371, .55, 1.6);
            for (const site of candidates) {
                if ([...straitPorts.keys()].some((c: any) => gdist(c, site.cell) * cellKm < 360)) continue;
                if ([...oasisSites.keys()].some(c => gdist(c, site.cell) * cellKm < spacing)) continue;
                oasisSites.set(site.cell, site);
                if (oasisSites.size >= limit) break;
            }
        }
        function selectStraitPorts(limit: any) {
            if (!limit) return;
            const wrap = (x: any) => (x + FW) % FW;
            const at = (x: any, y: any) => y * FW + wrap(x);
            const open = (i: any) => PE[i] <= 0 && !HL[i] && CS[i] !== 2;
            const viable = (c: any) => oceanCoast[c] && urbanValid[c] && domain[c] && supportsTown(c);
            const candidates: any = [];
            for (let a = 0; a < N; a++) {
                if (!viable(a)) continue;
                const x0 = (a % WSoc) * 2, y0 = Math.floor(a / WSoc) * 2;
                if (y0 < 8 || y0 >= PSoc.H - 16) continue;
                for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + 2; x++) {
                    const i = at(x, y);
                    if (PE[i] <= 0 || HL[i] || CS[i] === 2) continue;
                    for (const [dx, dy] of [[1, 0], [0, 1]]) {
                        let d = 1;
                        while (d <= 8 && open(at(x + d*dx, y + d*dy))) d++;
                        if (d < 3 || d > 8) continue;
                        const bx = wrap(x + d*dx), by = y + d*dy, j = at(bx, by);
                        const b = Math.floor(by / 2)*WSoc + Math.floor(bx / 2);
                        if (PE[j] <= 0 || HL[j] || CS[j] === 2 || !viable(b)) continue;
                        const mx = x + dx*Math.floor(d/2), my = y + dy*Math.floor(d/2);
                        // 沿水道纵向须通海，两个出口还要向侧方展开，排除狭长海湾的尽头。
                        let clear = true, spread = 0;
                        for (const side of [-1, 1]) {
                            for (let k = 1; k <= 6; k++)
                                if (!open(at(mx - side*k*dy, my + side*k*dx))) { clear = false; break; }
                            if (!clear) break;
                            let width = 0;
                            for (let t = -5; t <= 5; t++)
                                if (open(at(mx - side*6*dy + t*dx, my + side*6*dx + t*dy))) width++;
                            if (width <= d - 1) { clear = false; break; }
                            spread += width;
                        }
                        if (!clear) continue;
                        const score = Math.min(siteScore[a], siteScore[b]) + .02*(spread - 2*d) - .0004*(PE[i]+PE[j]);
                        candidates.push({ x: wrap(mx)+.5, y: my+.5, heading: dx ? Math.PI/2 : 0,
                            cells: [a,b], banks: [i,j], score, width: d-1 });
                    }
                }
            }
            candidates.sort((a: any,b: any) => b.score - a.score);
            for (const s of candidates) {
                if (s.cells.some((cell: any)=>ancientPorts.has(cell))) continue;
                if (straitSites.some((o: any) => gdist(o.cells[0], s.cells[0])*cellKm < 1250)) continue;
                straitSites.push(s);
                s.cells.forEach((cell: any,k: any) => straitPorts.set(cell,s.banks[k]));
                if (straitSites.length >= limit) break;
            }
        }
        function selectSettlements() {
            const spacing = Math.max(1, Math.sqrt(eligibleCells / (Math.max(1, target) * Math.PI)) * 0.58 * Math.sqrt(4)); // 本网格更粗，按 4 倍格面积补偿
            const strategic = target >= 40;
            const qn = (f: any) => strategic ? Math.round(target * f) : 0;
            const gatewayN = qn(0.025), coastN = qn(0.075), riverN = qn(0.035), lakeN = qn(0.04), valleyN = qn(0.065), plainN = qn(0.39);
            const baseN = target - gatewayN - coastN - riverN - lakeN - valleyN - plainN;
            // Editor supplementation passes existing settlements into the same selection,
            // spacing and coverage checks used for a newly generated world.
            const preservedCities = new Map();
            for (const c of options.preserveCities || []) {
                if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || c.y < 0 || c.y >= HSoc)
                    throw Error('城市「' + (c.name || '未命名') + '」位置无效');
                const cell = Math.floor(c.y) * WSoc + ((Math.floor(c.x) % WSoc + WSoc) % WSoc);
                preservedCells.add(cell);
                if (!preservedCities.has(cell))
                    preservedCities.set(cell, []);
                preservedCities.get(cell).push(c);
            }
            const occupied = Array.from(preservedCells);
            const resolved: any = occupied.map((cell: any) => [cell, siteScore[cell], null, 'urban']);
            const push = (cells: any, scoreArr: any, forced: any, cat: any) => cells.forEach((c: any) => resolved.push([c, scoreArr[c], forced, cat]));
            const budget = (count: any) => options.preserveCities?.length ? Math.max(0, Math.min(count, target - resolved.length)) : count;
            if (!preservedCells.size && !options.citiesOnly) {
                if (worldTree) reserveHarbor('root',worldTree.portX,worldTree.portY,worldTree.radius);
                if (ringSea && !ringSea.basin) reserveHarbor('strait',ringSea.mouthX,ringSea.mouthY,ringSea.radius);
            }
            if (!preservedCells.size && strategic) selectStraitPorts(Math.min(9, Math.max(1,Math.floor(target*.0125))));
            for (const cell of straitPorts.keys()) {
                occupied.push(cell);
                resolved.push([cell, siteScore[cell], 'port', 'urban']);
            }
            if (!preservedCells.size && routeSurface && G.DataNaturals) {
                const quota = Math.round(G.DataNaturals.BY_ID['nat-oasis'].quota[1] * clampSoc(R / 6371, .55, 1.6));
                selectOasisTowns(Math.min(quota, geoSoc ? Math.ceil(target / 30) : Math.floor(target / 30), Math.max(0, baseN - straitPorts.size)));
            }
            for (const cell of oasisSites.keys()) {
                occupied.push(cell);
                resolved.push([cell, siteScore[cell], 'oasis', 'urban']);
            }
            // 浅井聚落沿枯季仍有稳定补给的旱地分布。占用普通城镇名额，不虚构天然绿洲、泉眼或河道。
            const urbanOrder = byScore(urbanValid, siteScore);
            let ordinary = baseN - straitPorts.size - oasisSites.size;
            if (waterSoc && ordinary > 0 && !preservedCells.size) {
                const wells = urbanOrder.filter((i: number) => Pr[i] < 250 && groundwater[i] >= .26 &&
                    !freshShore[i] && !riverBank[i] && !geoSitesSoc?.springSupply.has(i) && supportsTown(i));
                const towns = spacedSelect(wells, Math.min(ordinary, Math.round(target * .02)), spacing, occupied);
                for (const i of towns)
                    resolved.push([i, siteScore[i], oceanCoast[i] ? 'port' : lakeCoast[i] ? 'lake-port' : 'oasis', 'urban']);
                ordinary -= towns.length;
            }
            push(spacedSelect(urbanOrder, budget(ordinary), spacing, occupied), siteScore, null, 'urban');
            // 海峡/内海出口的门户港
            const narrow = new Uint8Array(N);
            for (let i = 0; i < N; i++)
                if (sea[i]) {
                    const n_ = NB[i * 8 + 1], s_ = NB[i * 8 + 6], e_ = NB[i * 8 + 4], w_ = NB[i * 8 + 3];
                    if ((n_ >= 0 && s_ >= 0 && land[n_] && land[s_]) || (land[e_] && land[w_]))
                        narrow[i] = 1;
                }
            const gatewayReach = proximity(narrow, Math.max(3, Math.min(12, Math.round(sc / 120))));
            const gScore = new Float32Array(N), gValid = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                gValid[i] = oceanCoast[i] && domain[i] && civ[i] && gatewayReach[i] >= 0.32 && eN[i] < 0.64 && slopeN[i] < 0.095 ? 1 : 0;
                gScore[i] = gValid[i] ? siteScore[i] + 0.3 * gatewayReach[i] + 0.12 * hab[i] + 0.08 * fresh[i] : -Infinity;
            }
            push(spacedSelect(byScore(gValid, gScore), budget(gatewayN), Math.max(1.5, spacing * 0.58), occupied), gScore, 'port', 'urban');
            const coastScore = Float32Array.from(siteScore, (v: any, i: any) => oceanCoast[i] ? v : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(oceanCoast, (v: any, i: any) => v && domain[i] && civ[i] ? 1 : 0), coastScore), budget(coastN), Math.max(2, spacing * 0.78), occupied), coastScore, null, 'urban');
            const rvScore = Float32Array.from(siteScore, (v: any, i: any) => riverBank[i] || riverCorridor[i] ? v + 0.2 * confluence[i] : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(riverCorridor, (v: any, i: any) => (v || riverBank[i]) && civ[i] ? 1 : 0), rvScore), budget(riverN), Math.max(2, spacing * 0.72), occupied), rvScore, null, 'urban');
            const lkScore = Float32Array.from(siteScore, (v: any, i: any) => lakeCoast[i] ? v + 0.24 : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(lakeCoast, (v: any, i: any) => v && domain[i] && civ[i] ? 1 : 0), lkScore), budget(lakeN), Math.max(2, spacing * 0.72), occupied), lkScore, null, 'urban');
            const valleyValid = new Uint8Array(N), vScore = new Float32Array(N).fill(-Infinity);
            for (let i = 0; i < N; i++)
                if (domain[i] && civ[i] && riverAccess[i] >= 0.34 && pot[i] >= 0.4 && popRel[i] >= popFloor * 0.42 && hab[i] >= 0.32 && (annualN[i] >= 0.07 || fresh[i] >= 0.55) && eN[i] < 0.54 && slopeN[i] < 0.058) {
                    valleyValid[i] = 1;
                    vScore[i] = siteScore[i] + 0.22 * hab[i] + 0.18 * riverAccess[i] + 0.12 * confluence[i] + 0.08 * (1 - clampSoc(slopeN[i] / 0.058, 0, 1));
                }
            push(spacedSelect(byScore(valleyValid, vScore), budget(valleyN), Math.max(2, spacing * 0.58), occupied), vScore, null, 'urban');
            const plainValid = new Uint8Array(N), plScore = new Float32Array(N).fill(-Infinity);
            for (let i = 0; i < N; i++)
                if (domain[i] && civ[i] && !oceanCoast[i] && !lakeCoast[i] && !order[i] && pot[i] >= 0.52 && popRel[i] >= popFloor * 0.24 && hab[i] >= 0.48 && eN[i] < 0.43 && slopeN[i] < 0.036) {
                    plainValid[i] = 1;
                    plScore[i] = siteScore[i] + 0.24 * pot[i] + 0.14 * hab[i] + 0.1 * popRel[i] + 0.06 * fresh[i];
                }
            push(spacedSelect(byScore(plainValid, plScore), budget(plainN), Math.max(1.2, spacing * 0.52), occupied), plScore, 'market', 'plain-town');
            const missing = target - resolved.length;
            if (missing > 0)
                push(spacedSelect(byScore(urbanValid, siteScore), missing, 1, occupied), siteScore, null, 'urban');
            // 缺口审计：长海岸、长河段、行政空白（按预算逐个补点）
            const strategicCoast = new Set(), strategicRiver = new Set(), adminCentres = new Set();
            function gapAudit(domainMask: any, isCovered: any, radius: any, budget: any, scoreFn: any, forced: any, set: any) {
                const cov = bfsDist((i: any) => isCovered(i), () => true, radius + 1), qq = new Int32Array(N);
                const cand: any = [];
                for (let i = 0; i < N; i++)
                    if (domainMask[i] && (options.siteCulture == null || options.draftCultures.layer[i] === options.siteCulture)) {
                        const v = scoreFn(i);
                        if (isFinite(v))
                            cand.push([i, v]);
                    }
                cand.sort((p: any, q2: any) => q2[1] - p[1]);
                const minGap = Math.max(6, radius), half = Math.max(2, radius >> 1);
                let ptr = 0;
                for (let k = 0; k < budget; k++) {
                    let best = -1;
                    while (ptr < cand.length) {
                        const [i] = cand[ptr];
                        if (cov[i] <= radius) {
                            ptr++;
                            continue;
                        }
                        // 局部缺口规模：半径一半范围内未覆盖的同类格数
                        let gap = 0;
                        const y = (i / WSoc) | 0, x = i - y * WSoc;
                        for (let dy = -half; dy <= half && gap < minGap; dy++) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= HSoc)
                                continue;
                            for (let dx = -half; dx <= half; dx++) {
                                const j = yy * WSoc + ((x + dx) % WSoc + WSoc) % WSoc;
                                if (domainMask[j] && cov[j] > radius)
                                    gap++;
                            }
                        }
                        ptr++;
                        if (gap >= Math.min(minGap, half * 2)) {
                            best = i;
                            break;
                        }
                    }
                    if (best < 0)
                        break;
                    resolved.push([best, scoreFn(best), forced, 'urban']);
                    occupied.push(best);
                    set.add(best);
                    let h = 0, t = 0;
                    cov[best] = 0;
                    qq[t++] = best;
                    while (h < t) {
                        const i = qq[h++];
                        if (cov[i] >= radius + 1)
                            continue;
                        for (const d of [1, 3, 4, 6]) {
                            const j = NB[i * 8 + d];
                            if (j >= 0 && cov[j] > cov[i] + 1) {
                                cov[j] = cov[i] + 1;
                                qq[t++] = j;
                            }
                        }
                    }
                }
            }
            if (strategic) {
                const isPort = new Uint8Array(N);
                const refresh = () => { isPort.fill(0); for (const [c] of resolved)
                    if (oceanCoast[c])
                        isPort[c] = 1; };
                refresh();
                const usableCoast = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    usableCoast[i] = oceanCoast[i] && domain[i] && civ[i] && eN[i] < 0.66 && slopeN[i] < 0.1 && (pot[i] >= 0.18 || popRel[i] >= popFloor * 0.38 || fresh[i] >= 0.26) ? 1 : 0;
                gapAudit(usableCoast, (i: any) => { if (isPort[i])
                    return true; return false; }, Math.max(9, Math.min(17, Math.round(sc / 56))), Math.max(10, Math.min(36, Math.round(target * 0.06))), (i: any) => siteScore[i] + 0.12 * fresh[i], 'port', strategicCoast);
                const majorRiver = Uint8Array.from(order, (v: any, i: any) => v >= 3 && domain[i] && civ[i] ? 1 : 0);
                const onRiver = new Uint8Array(N);
                for (const [c] of resolved)
                    if (riverAccess[c] >= 0.56)
                        onRiver[c] = 1;
                gapAudit(majorRiver, (i: any) => onRiver[i], Math.max(12, Math.min(22, Math.round(sc / 48))), Math.max(4, Math.min(14, Math.round(target * 0.025))), (i: any) => (urbanValid[i] ? rvScore[i] : -1e9), 'river-city', strategicRiver);
                const adminDomain = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    adminDomain[i] = domain[i] && civ[i] && weight[i] > 0 && pot[i] >= 0.08 && hab[i] >= 0.14 && eN[i] < 0.68 && slopeN[i] < 0.09 ? 1 : 0;
                const prov = resolved.filter((r: any) => r[3] === 'urban').sort((a: any, b: any) => b[1] - a[1]);
                const metroN0 = Math.min(28, Math.max(8, Math.round(Math.sqrt(prov.length) * 1.45)));
                prov.slice(0, Math.min(prov.length, metroN0 + Math.max(12, Math.round(prov.length * 0.3)))).forEach((r: any) => adminCentres.add(r[0]));
                strategicCoast.forEach((c: any) => adminCentres.add(c));
                strategicRiver.forEach((c: any) => adminCentres.add(c));
                gapAudit(adminDomain, (i: any) => adminCentres.has(i), Math.max(12, Math.min(29, Math.round(sc / 36))), Math.max(16, Math.min(72, Math.round(target * 0.14))), (i: any) => siteScore[i] + 0.14 * fresh[i] + 0.1 * hab[i] + 0.08 * pot[i], null, adminCentres);
            }
            // 每个有供养的独立陆块至少一个聚落；每个主要文明/语言/信仰区至少一个
            {
                const rep = new Set(resolved.map((r: any) => landComp[r[0]]));
                const best = new Map();
                for (let i = 0; i < N; i++)
                    if (urbanPhysical[i] && civ[i] && isFinite(siteScore[i]) && !rep.has(landComp[i])) {
                        const b = best.get(landComp[i]);
                        if (b === undefined || siteScore[i] > siteScore[b])
                            best.set(landComp[i], i);
                    }
                const lp = new Float64Array(landComp.count + 1);
                for (let i = 0; i < N; i++)
                    lp[landComp[i]] += weight[i];
                for (const [k, c] of best)
                    if (lp[k] * popMax >= 500 * 4)
                        resolved.push([c, siteScore[c], oceanCoast[c] ? 'island-port' : null, 'urban']);
            }
            for (const [field, seeds] of [[civ, civSeeds], [language, langSeeds], [religionRaw, relSeeds]]) {
                const rep = new Set(resolved.map((r: any) => field[r[0]]));
                seeds.forEach((_s: unknown, k: any) => { const id = k + 1; if (rep.has(id))
                    return; let b = -1; for (let i = 0; i < N; i++)
                    if (field[i] === id && urbanPhysical[i] && isFinite(siteScore[i]) && (b < 0 || siteScore[i] > siteScore[b]))
                        b = i; if (b >= 0) {
                    resolved.push([b, siteScore[b], null, 'urban']);
                    rep.add(id);
                } });
            }
            // 去重 + 城镇最低供养
            const seenCell = new Set();
            const finalSites: any = [];
            resolved.sort((a: any, b: any) => b[1] - a[1]);
            for (const r of resolved) {
                if (seenCell.has(r[0]))
                    continue;
                if (!preservedCells.has(r[0]) && (!canSettleAt(r[0]) || (waterSoc && !Number.isFinite(siteScore[r[0]])) || !supportsTown(r[0])))
                    continue;
                seenCell.add(r[0]);
                finalSites.push(r);
            }
            if (finalSites.length < target) { // 补足城镇数量目标
                for (const mult of [0.45, 0.3, 0.18]) {
                    if (finalSites.length >= target)
                        break;
                    const extra = spacedSelect(byScore(urbanValid, siteScore), target - finalSites.length, Math.max(1, spacing * mult), finalSites.map((r: any) => r[0]));
                    extra.forEach((c: any) => { if (!seenCell.has(c) && supportsTown(c)) {
                        seenCell.add(c);
                        finalSites.push([c, siteScore[c], null, 'urban']);
                    } });
                }
                finalSites.sort((a: any, b: any) => b[1] - a[1]);
            }
            const urbanR = finalSites.filter((r: any) => r[3] === 'urban'), plainR = finalSites.filter((r: any) => r[3] === 'plain-town');
            const metroN = Math.min(28, Math.max(8, Math.round(Math.sqrt(urbanR.length) * 1.45)));
            const cityLimit = Math.min(urbanR.length, metroN + Math.max(12, Math.round(urbanR.length * 0.3)));
            const settlements: any = [];
            urbanR.concat(plainR).forEach((r: any, rank: number) => {
                const [c, score, forced, cat] = r;
                let type = ancientPorts.has(c) ? 'port' : oasisSites.has(c) ? 'oasis' : forced || (oceanCoast[c] ? 'port' : lakeCoast[c] ? 'lake-port' : riverBank[c] ? 'river-city' : annualN[c] < 0.065 ? 'oasis' : 'market');
                let tier = cat === 'plain-town' ? 'town' : rank < metroN ? 'metropolis' : rank < cityLimit ? 'city' : 'town';
                if (tier === 'town' && ((type === 'port' || type === 'island-port') && gatewayReach[c] >= 0.32 || straitPorts.has(c) || oasisSites.has(c) || strategicRiver.has(c) || strategicCoast.has(c) || adminCentres.has(c)))
                    tier = 'city';
                const prior = preservedCities.get(c);
                if (prior)
                    for (const site of prior)
                        settlements.push({ cell: c, score, type: site.type ?? type, tier: site.size ?? tier,
                            role: 'urban', creation: site.id, existing: site.existing, editX: site.x * 2, editY: site.y * 2 });
                else
                    settlements.push({ cell: c, score, type, tier, role: 'urban',
                        ...(ancientPorts.has(c) && { ancientPort: ancientPorts.get(c) }) });
            });
            return settlements;
        }
        const settlements = options.transportCities ? locatedCities(options.transportCities, siteScore) : selectSettlements();
        // 树城的城心就是中空树干的圆心。外缘的根港仍使用自己的岸线坐标。
        if (worldTree) {
            const fx = worldTree.x+.5, fy = worldTree.y+.5, cell = treeCell, fcell = treePixel;
            const existing = settlements.find((s: any)=>s.cell===cell && (s.editX===undefined || (s.editX===fx && s.editY===fy)));
            // 手工锁定整张城市清单时只关联已有城镇，其余世界保留唯一树城。
            if (existing || (!options.transportCities && canSettleAt(cell))) {
                const town = existing || {cell,score:Number.isFinite(siteScore[cell]) ? siteScore[cell] : .35};
                if (!existing) settlements.push(town);
                if (town.editX === undefined) Object.assign(town,{fx,fy,fcell});
                Object.assign(town,{treeCity:true,type:'market',tier:'town',role:'urban'});
            }
        }
        if (options.M?.settings.terrain && options.M.settings.enabled && !options.transportCities && !options.citiesOnly && !options.authored && !preservedCells.size) {
            const refuge = G.IceRefuge.select({ P: PSoc, Cl, Hy, M:options.M, domain, civ, weight, popTotal, pot, oceanCoast, seaIce,
                cosL, cellKm, supportsTown, settlements, surface:routeSurface });
            if (refuge && canSettleAt(refuge.cell)) {
                settlementTerrain.refugeCell = refuge.fcell;
                settlements.push(refuge);
            }
        }
        // A permanent island harbour must exist before the shipping graph is built.
        // Fishing camps remain map sites. Use support and physical area at all resolutions.
        const islandCamps: any = [];
        if (!options.transportCities) {
            const comp = components(land, true), groups = new Map();
            for (let i = 0; i < N; i++) {
                const id = comp[i];
                if (!id) continue;
                let group = groups.get(id);
                if (!group) { group = { area: 0, people: 0, cells: [], sites: [] }; groups.set(id, group); }
                group.area += areaSoc[(i / WSoc) | 0];
                group.people += weight[i] * popTotal;
                if (group.area <= 2000000 && domain[i] && civ[i] > 0 && !ice[i] && canSettleAt(i) && (!waterSoc || Number.isFinite(siteScore[i]))) group.cells.push(i);
            }
            for (const site of settlements) groups.get(comp[site.cell])?.sites.push(site.cell);
            for (const group of groups.values()) {
                if (group.area > 2000000 || group.people < 20) continue;
                const want = Math.min(4, Math.ceil(group.area / 52000)) - group.sites.length;
                if (want <= 0) continue;
                group.cells.sort((a: any, b: any) => oceanCoast[b] - oceanCoast[a] || (pot[b] + hab[b]) - (pot[a] + hab[a]) || a - b);
                let made = 0;
                for (const cell of group.cells) {
                    if (made >= want) break;
                    if (group.sites.some((other: any) => gdist(other, cell) < 3)) continue;
                    const port = !!oceanCoast[cell], town = !made && group.people >= 650;
                    const site = { cell, score: 0.25, type: port ? 'island-port' : 'market', tier: town ? 'town' : 'site', role: 'island' };
                    if (town) settlements.push(site);
                    else islandCamps.push(site);
                    group.sites.push(cell);
                    made++;
                }
            }
        }
