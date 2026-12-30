        // ---------- 人口账本的非常之死：战乱、破城、饥荒、瘟疫、民变——每一笔都记在当年当地，编年史与人口图读同一本账 ----------
        const SHOCK = ['war', 'sack', 'famine', 'plague', 'revolt', 'persecution', 'genocide', 'magic'];
        if (geoPol) SHOCK.push('disaster');
        const NS = SHOCK.length;
        const disasterCausePol: Record<DisasterKind, 'disaster' | 'magic' | 'famine'> = {
            quake: 'disaster', tsunami: 'disaster', volcano: 'disaster', cyclone: 'disaster', flood: 'disaster',
            drought: 'disaster', blizzard: 'disaster', arcane: 'magic', locust: 'famine', famine: 'famine'
        };
        const sampleDisastersPol = geoPol && GeoSubstrate.disasterSampler(geoPol, RPol, opt.fullTerrain, h.seed);
        const disasterPressurePol = new Float32Array(geoPol ? nR + 1 : 0);
        const shockAcc = new Map<number, number>(), shockLog: number[] = [], cumShock = new Float64Array((nR + 1) * NS);
        const shockEventIdPol: Record<number, string> = {}, shockTimePol: Record<number, number> = {};
        const noteShock = (r: number, n: number, c: number, fact?: DisasterFact) => {
            if (c < 0 || c >= NS) throw new RangeError('人口死因编号越界：' + c);
            if (!(n > 0)) return;
            const k = r * NS + c;
            if (fact) {
                // 同一轮同一区也会发生多场灾害。事实逐行记入，禁止按死因合并后丢失来源。
                const row = shockLog.length / 4;
                shockEventIdPol[row] = fact.eventId;
                shockTimePol[row] = fact.occurredAt;
                shockLog.push(Math.floor(fact.occurredAt), r, c, n);
            } else shockAcc.set(k, (shockAcc.get(k) || 0) + n);
            cumShock[k] += n;
        };
        const flushShocks = (y: number) => {
            for (const [k, n] of shockAcc) shockLog.push(y, (k / NS) | 0, k % NS, n);
            shockAcc.clear();
        };
        function shock(r: number, frac: number, cause: string, _y: number, fact?: DisasterFact) {
            if (!(frac > 0) || !(r > 0) || !human.total(r))
                return 0;
            const f = Math.min(0.9, frac);
            let n = 0;
            for (const g of human.groups(r)) {
                const k = Math.floor(g.population * f);
                if (k > 0)
                    n -= human.adjust(r, g.species, g.culture, g.religion, -k);
            }
            if (n) {
                deaths += n;
                noteShock(r, n, SHOCK.indexOf(cause), fact);
            }
            return n;
        }
        // 灾疫接在本期自然条件和上期实物交付之间。事件、死亡和城市人口共用地区人口账。
        let previousTradePol: TradeFrame | undefined;
        function applyPlagues(year: number) {
            const event: { origin: number; impact: Float64Array } | undefined = G.HistoryCities.outbreak({
                year, years: Math.min(TICK, E - year), seed: h.seed, graph: RPol,
                people: (r: number) => human.total(r), urban: (r: number) => regionPop(r, year),
                roads: administration.roadYear, trade: previousTradePol,
                environment: geoSummaryPol?.vectorHabitatPotential, supply: supplyPol
            });
            previousTradePol = undefined;
            if (!event) return;
            const { origin, impact } = event;
            const city = bigCity(origin, year);
            if (city < 0) return;
            const losses = new Map<number, number>();
            const regions: number[] = [];
            let dead = 0;
            for (let r = 1; r <= nR; r++) {
                const n = shock(r, impact[r], 'plague', year);
                if (!n) continue;
                regions.push(r);
                dead += n;
                const state = owner[r];
                if (state >= 0) losses.set(state, (losses.get(state) ?? 0) + n);
            }
            if (!dead) return;
            const kids = [...losses].filter(([, n]) => n >= dead * 0.1 || n >= 200000)
                .sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p]) => p);
            const place = G.HistoryCities.reference(city);
            const spread = regions.length > 1 ? '，波及 ' + regions.length + ' 区' : '';
            const text = place + '暴发大疫' + spread + '，死者约 ' + fmtHeadPol(dead);
            const plague = CPol.plagues.length;
            CPol.plagues.push({ year, x: RPol.cx[origin], y: RPol.cy[origin], dead });
            CPol.events.push({ year, kind: 'plague', r: origin, text, plague, dead, kids, regions, major: true });
        }
        const humanMs = { food: 0, population: 0, cultureReligion: 0 };
        for (let r = 1; r <= nR; r++)
            initialPopulation += human.total(r);
        if (!initialPopulation)
            throw new Error('所选种族无法在任何人文区块建立人口，请调整种族适温或世界气候');
        const tradeFramesPol: TradeFrame[] = [];
        // 每次推演独立持有各区存量。以期初人口安排本期采收，未建国时期也会采收和再生。
        const renewalPol = geoPol && geoSummaryPol && opt.fullTerrain.cfg.resourceLibraries?.length
            ? ResourceRules.renewableSupply(geoPol, opt.fullTerrain.cfg.resourceLibraries,
                opt.fullTerrain.cfg.speciesLibraries ?? [], RPol) : undefined;
        // 即使没有跨国商路，矿区、饮水和缺粮地区也在每个历史步结算。
        const supplyPol = renewalPol ? ResourceBalance.supply(nR + 1) : undefined;
        const resourcePeriodPol = (year: number): ResourcePeriod => ({
            R: RPol, stages: sg, year,
            ...(geoClimatePol && { water: geoClimatePol.water }),
            ...(renewalPol && { land: renewalPol.land, stocks: renewalPol.stocks })
        });
        function foodFactorsPol(year: number) {
            if (!geoPol) return;
            const period = resourcePeriodPol(year);
            renewalPol?.update(year, Math.min(TICK, E - year), r => human.total(r), period);
            const cfg = opt.fullTerrain.cfg;
            return ResourceRules.foodFactors(geoPol, cfg.resourceLibraries ?? [], cfg.speciesLibraries ?? [], period);
        }
        const recentWar = new Map<number, number>();
        const warKey = (a: number, b: number) => a < b ? a * 65536 + b : b * 65536 + a;
        const freightRoadSpeedPol = opt.admin.road >= 120 ? 64 : 32;
        const tradePolicyPol = (year: number): TradePolicy | undefined => geoPol && geoSummaryPol ? {
            owner, roadYear: administration.roadYear, roadSpeed: freightRoadSpeedPol,
            capture: !!supplyPol || year === E || year % 100 === 0,
            embargo: (a,b) => year - (recentWar.get(warKey(a,b)) ?? -Infinity) < 20
        } : undefined;
        // 常规历史步和终年重算走同一路径，终年的开采、采收时长为零。
        function allocateFoodPol(year: number) {
            return G.HumanEconomy.allocate({
                R: RPol, human, species, popTotal: h.popTotal, stage: sg, year,
                potentialAt: carryOf, beforeFarm: worksSim?.beforeFarm, foodFactors: foodFactorsPol(year),
                effectsAt: groupEffects, routesAtSea, trade: tradePolicyPol(year)
            });
        }
        const recordHuman = (y: number, through = y, ledger = lastFood) => {
            let population = 0;
            for (let r = 1; r <= nR; r++)
                population += human.total(r);
            if (population !== initialPopulation + births - deaths)
                throw new Error(`人文人口守恒失败：${y} 年`);
            const s = human.snapshot(y);
            s.calculatedThroughYear = through;
            s.ledger = { initial: initialPopulation, births, deaths, migrated, population };
            if (ledger) Object.assign(s, G.HumanEconomy.snapshotFood(y, ledger, supplyPol?.relief));
            humanSnapshots.push(s);
            snapshotBytes += s.offsets.byteLength + s.species.byteLength + s.culture.byteLength + s.religion.byteLength + s.population.byteLength;
            peakGroups = Math.max(peakGroups, s.population.length);
            if (s.localFood)
                snapshotBytes += s.localFood.demand.byteLength + s.localFood.available.byteLength;
        };
        // 宗教：来自宗教库（类型、传播方式、派别与异端）；推演中可能发生教派分裂，新教派追加在列表末尾
        const RELS = (opt.religions || []).map((r: any, f: number) => Object.assign({}, r, { founded: D.relFounded[f], origin: D.relOrigin[f], parent: -1, depth: 0, kind: 'root', root: f }));
        const rndRel = mulberry32Pol((h.seed | 0) + 60617); // 独立随机流：只在写有教义的宗教上取用
        const HERESY_W = { head: 3, structure: 2, theocracy: 2, tenure: 2, appointment: 2, pluralism: 2, celibacy: 1.5, marriage: 1, function: 1 };
        const pickW = (items: any, w: any) => { let t = 0; for (const x of items)
            t += w(x); let d = rndRel() * t; for (const x of items) {
            d -= w(x);
            if (d <= 0)
                return x;
        } return items[items.length - 1]; };
        let nRel = RELS.length;
        const RCAP = nRel + 40, relOn = new Uint8Array(RCAP), relCnt = new Float64Array(RCAP), holyOf = new Int32Array(nR + 1).fill(-1);
        RELS.forEach((o: any, f: number) => { if (o.origin)
            holyOf[o.origin] = f; o.cult = o.origin ? RPol.civ[o.origin] : -1; o.usedBr = new Set(); o.lastSchism = -1e9; });
        // 相同种族、有效文化和宗教的组共享已编译效果；地方吸收产生新文化对象，自然形成新缓存键。
        const bundles = species.map(() => new Map());
        function groupEffects(r: number, g: { species: number; culture: number; religion: number }, culture = effectiveCulture(r, g.culture)) {
            let byReligion = bundles[g.species].get(culture);
            if (!byReligion)
                bundles[g.species].set(culture, byReligion = []);
            // 教派只追加，编号稳定。第 0 格留给尚无信仰的组。
            const index = g.religion + 1;
            let result = byReligion[index];
            if (!result) {
                result = G.HumanRules.combine(species[g.species], culture, g.religion >= 0 ? RELS[g.religion] : null);
                byReligion[index] = result;
            }
            return result;
        }
        function regionEffects(r: number) {
            const total = human.total(r), out = { combat: 0, attack: 0, defense: 0, assimilation: 0, culturalResistance: 0, religiousSpread: 0, religiousResistance: 0, tolerance: 0, governance: 0, autonomy: 0, constructionCost: 0 };
            if (!total)
                return out;
            const groups = human.view(r);
            if (groups.length === 1)
                return groupEffects(r, groups[0]);
            for (const g of groups) {
                const e = groupEffects(r, g), w = g.population / total;
                out.combat += e.combat * w;
                out.attack += e.attack * w;
                out.defense += e.defense * w;
                out.assimilation += e.assimilation * w;
                out.culturalResistance += e.culturalResistance * w;
                out.religiousSpread += e.religiousSpread * w;
                out.religiousResistance += e.religiousResistance * w;
                out.tolerance += e.tolerance * w;
                out.governance += e.governance * w;
                out.autonomy += e.autonomy * w;
                out.constructionCost += e.constructionCost * w;
            }
            return out;
        }
        const holyWars = G.HolyWar.create(), rndHoly = mulberry32Pol((h.seed | 0) + 99451);
        const military = G.Military.create({ R: RPol, terrain: h, fullTerrain: opt.fullTerrain, human, species, effectsAt: groupEffects, cultureAt: effectiveCulture,
            geo: geoPol, frontier: geoClimatePol,
            rules: opt.militaryRules, yearDays: opt.yearDays, random: mulberry32Pol((h.seed | 0) + 99469), onDeaths(n: number, g: {source: number}) { deaths += n; if (n) {
                sync(g.source, lastHumanTick);
                noteShock(g.source, n, 0);
            } } }); // 阵亡、病亡、饿死的兵士也记在战乱名下
        const SPREAD_N: Record<string, number> = { missionary: 1.35, ethnic: 1, syncretic: 0.85 }, SPREAD_S: Record<string, number> = { missionary: 1.15, ethnic: 1, syncretic: 0.8 };
        const relTypeOf = (f: number) => f >= 0 && RELS[f] ? RELS[f].type : null, relSpreadOf = (f: number) => f >= 0 && RELS[f] ? RELS[f].spread : null;
        const ethnicMul = (f: number, r: number) => relSpreadOf(f) === 'ethnic' && RELS[f].cult >= 0 && cult[r] !== RELS[f].cult ? 0.25 : 1; // 民族宗教：难以传给外族
        // 只在本地第一次出现该文化、目标宗教已经成立时赋予初始信仰。
        // 其余时期与普通信仰共用传播、改宗和征服规则。
        const initialFaithPol = new Map<string, number>();
        RELS.forEach((faith: {lib?: string}, i: number) => {
            if (faith.lib && !initialFaithPol.has(faith.lib)) initialFaithPol.set(faith.lib, i);
        });
        const receivedFaithPol = new Uint8Array(nR + 1);
        // 每条有向边沿人口组的原顺序保存接触和传播倍率。人口、总量仍逐期读取，不能预乘或累计。
        interface SpreadPol { species: number; culture: unknown; faith: number; pilgrimage: boolean; contact: number; multiplier: number }
        const faithContactsPol = new Array<SpreadPol[]>(RPol.nbr.length);
        function stepCR(y: number, gf: number) {
            const started = Date.now();
            const influence = new Array(nR+1), influenceAt = (r: number) => influence[r] ||= regionEffects(r);
            const changeCulture = (r: number, c: number, fraction: number) => { setCult(r, c, y, fraction); influence[r]=null; };
            for (let f = 0; f < nRel; f++)
                if (!relOn[f] && y >= RELS[f].founded && RELS[f].origin) {
                    relOn[f] = 1;
                    setRel(RELS[f].origin, f, y, 0.6, -1);
                }
            for (let r = 1; r <= nR; r++) {
                // 文化
                const c = cult[r], fin = RPol.civ[r];
                if (c === -1) {
                    const b = cultAt(r, y);
                    if (b !== -1)
                        changeCulture(r, b, 0.3);
                    else if (sg[r] >= 1) { // 文明的前沿：邻区已成形的文化随交往、通婚、贸易向外推进，农耕越成熟越容易接受
                        let nb = 0, bc = -1, bn = 0;
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            if (eSea[k])
                                continue;
                            nb++;
                            const x = cult[RPol.nbr[k]];
                            if (x === -1 || x === bc || (x <= -2 && ancientFallen.has(-2 - x)))
                                continue;
                            let n = 0;
                            for (let j = RPol.off[r]; j < RPol.off[r + 1]; j++)
                                if (!eSea[j] && cult[RPol.nbr[j]] === x)
                                    n++;
                            if (n > bn) {
                                bn = n;
                                bc = x;
                            }
                        }
                        if (bc !== -1 && rndC() < 0.1 * (0.6 + sg[r] / 4) * bn / nb)
                            changeCulture(r, bc, 0.3);
                    }
                }
                else if (c <= -2 && y >= D.ancientEnd[r])
                    changeCulture(r, cultAt(r, y), 0.3);
                // 文明国统治下的无文明居民也逐步同化；占领本身不改写居民文化。
                {
                    const p = owner[r];
                    if (p >= 0) {
                        const rc = rulingCultureAtPol(PPol[p], y);
                        if (rc !== cult[r] && cultureDefPol(rc) && !(rc <= -2 && ancientFallen.has(-2 - rc))) { // 同一种族内部可以随长期统治改变文明认同
                            let pr = isNW(r) && (!isNW(PPol[p].cap) || PPol[p].colonialFrom !== undefined) ? 0.07 : 0.009 * clampPol((y - linOwnSince[r] - 100) / 300, 0, 1) * (sg[r] >= 5 ? 1.4 : 1);
                            if (v2 && pr > 0 && !isNW(r)) {
                                // 1.6.5 文化入侵更显著：长期统治（六十年起）开始同化；统治者更开化、或身为帝国、首都文化强势时同化更快（希腊化、汉化、阿拉伯化、拉丁化式的文化圈扩张）
                                const lead = Math.max(0, sg[PPol[p].cap] - sg[r]), em = imperial.has(p) ? 1.5 : 1;
                                pr = 0.016 * clampPol((y - linOwnSince[r] - 60) / 240, 0, 1) * (sg[r] >= 5 ? 1.3 : 1) * (1 + 0.45 * lead) * em;
                            }
                            pr *= G.HumanRules.multiplier(influenceAt(PPol[p].cap).assimilation) / G.HumanRules.multiplier(influenceAt(r).culturalResistance);
                            if (rc === fin)
                                pr *= 1 + 3 * gf;
                            if (c === fin)
                                pr *= 1 - 0.85 * gf;
                            if (cult[r] === -1)
                                pr = Math.max(pr, 0.22); /* 尚无成形文化的编户之民：入籍、读书、服役，几代人就随了统治者的文化 */
                            if (pr > 0 && rndC() < pr)
                                changeCulture(r, rc, cult[r] === -1 ? 0.3 : 0.15);
                        }
                    }
                    // 本地已有主流文化：尚未归化的少数早期居民逐代融入
                    if (cult[r] !== -1 && human.share(r, 'culture', -1) > 0) {
                        human.convert(r, 'culture', cult[r], 0.2, -1);
                        sync(r, y);
                        influence[r]=null;
                    }
                    if (gf > 0 && cult[r] !== fin && fin >= 0) {
                        let nb = 0, nf = 0;
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            nb++;
                            if (cult[RPol.nbr[k]] === fin)
                                nf++;
                        }
                        if (nf && rndC() < 0.006 * gf * nf / nb)
                            setCult(r, fin, y);
                    }
                }
                // 宗教：有文化的地方才有信仰；邻近的宗教传教扩散，国教在本国推行改宗
                if (cult[r] === -1 || sg[r] < 1)
                    continue;
                if (!receivedFaithPol[r]) {
                    const faith = cultureDefPol(cult[r])?.social?.faith;
                    const idx = initialFaithPol.get(faith);
                    if (idx === undefined || rel[r] >= 0) receivedFaithPol[r] = 1;
                    else if (relOn[idx]) {
                        setRel(r, idx, y, 1, -1);
                        receivedFaithPol[r] = 1;
                    }
                }
                if (rel[r] >= 0 && human.share(r, 'religion', -1) > 0) {
                    human.convert(r, 'religion', rel[r], 0.15, -1);
                    sync(r, y);
                } // 主流宗教已立：仍守原始宗教的人群逐代皈依
                const cur = rel[r], rf = RPol.rel[r];
                if (cur >= 0 && holyOf[r] === cur)
                    continue;
                relCnt.fill(0);
                let nb = 0; /* 宗教发源地（圣地）不改宗 */
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const b = RPol.nbr[k], total = human.total(b);
                    nb++;
                    if (!total)
                        continue;
                    const contacts = faithContactsPol[k] ||= [];
                    let i = 0;
                    for (const group of human.view(b)) {
                        const g = group.religion;
                        if (g < 0)
                            continue;
                        const culture = effectiveCulture(b, group.culture), pilgrimage = holyOf[b] === g || holyOf[r] === g;
                        let row = contacts[i];
                        // 改宗、群组增减、地方吸收与新设圣地均按当期来源复核。
                        if (!row || row.species !== group.species || row.culture !== culture || row.faith !== g || row.pilgrimage !== pilgrimage) {
                            const contact = G.HumanAnchors.contact(RPol, b, r, RPol.edges[RPol.eid[k]], culture, RELS[g], pilgrimage);
                            const multiplier = G.HumanRules.multiplier(groupEffects(b, group, culture).religiousSpread);
                            contacts[i] = row = { species: group.species, culture, faith: g, pilgrimage, contact, multiplier };
                        }
                        relCnt[g] += group.population / total * row.contact * row.multiplier;
                        i++;
                    }
                }
                let best = -1, bp = 0;
                const resistance = G.HumanRules.multiplier(influenceAt(r).religiousResistance);
                for (let g = 0; g < nRel; g++) {
                    if (!relCnt[g])
                        continue;
                    let pr = (1 - Math.pow(1 - (cur === -1 ? 0.32 : 0.05) * (SPREAD_N[relSpreadOf(g)] || 1) * ethnicMul(g, r), relCnt[g])) / resistance;
                    if (g === rf)
                        pr *= 1 + 3 * gf;
                    if (cur === rf)
                        pr *= 1 - 0.85 * gf;
                    if (pr > bp) {
                        bp = pr;
                        best = g;
                    }
                }
                const p = owner[r];
                if (p >= 0) {
                    const sr = PPol[p].theoRel !== undefined ? PPol[p].theoRel : rel[PPol[p].cap];
                    if (sr >= 0) {
                        let pr = (PPol[p].theo !== undefined ? 1.8 : 1) * (SPREAD_S[relSpreadOf(sr)] || 1) * ethnicMul(sr, r) * (isNW(r) && (!isNW(PPol[p].cap) || PPol[p].colonialFrom !== undefined) ? 0.15 : (v2 ? (imperial.has(p) ? 0.085 : 0.065) * clampPol((y - linOwnSince[r]) / 150, 0.3, 1) : 0.04 * clampPol((y - linOwnSince[r]) / 200, 0.25, 1)) * (cur === -1 ? 2.5 : 1)); // 1.6.5 国教随征服推行得更快：宗教版图跟着帝国的疆界走
                        pr *= G.HumanRules.multiplier(influenceAt(PPol[p].cap).religiousSpread) / resistance;
                        if (sr === rf)
                            pr *= 1 + 3 * gf;
                        if (cur === rf)
                            pr *= 1 - 0.85 * gf;
                        if (pr > bp) {
                            bp = pr;
                            best = sr;
                        }
                    }
                }
                if (best >= 0 && rndC() < bp) {
                    setRel(r, best, y, cur === -1 ? 0.3 : 0.15);
                    influence[r]=null;
                }
            }
            humanMs.cultureReligion += Date.now() - started;
        }
        // 对相邻区块比较迁移阻力与生存条件；同一轮先规划再执行，避免一轮走过多条边。
        const sg = new Int8Array(nR + 1);
        const peoples=G.HistoryPeoples.create({h,R: RPol,D,P: PPol,owner,human,species,origin:opt.origin,stage:sg,
            magic:opt.magic,speciesOf,cfg:opt.fullTerrain.cfg,carryOf,effectiveCulture,regionEffects,unrest,famine,sync,cultureNames:opt.cultureNames,
            onMove:(n: number)=>{migrated+=n;},onDeath:(r: number,n: number,cause: string)=>{deaths+=n;noteShock(r,n,SHOCK.indexOf(cause));}});
        let firstWinter: { city: number; year: number } | undefined;
        // 孤立微型聚落按人口组留存不足一人的生死余数。组消失后，同地新居民不继承旧账。
        const migrationMinimum = 50;
        const vitalCarry = new WeakMap<object, { birth: number; death: number; born: number; dead: number }>();
        function settleVitals(group: { population: number }, expectedBirths: number, expectedDeaths: number) {
            let entry = vitalCarry.get(group);
            if (!entry) {
                entry = { birth: 0, death: 0, born: 0, dead: 0 };
                vitalCarry.set(group, entry);
            }
            entry.birth += expectedBirths;
            entry.death += expectedDeaths;
            entry.born = Math.floor(entry.birth + 1e-12);
            entry.dead = Math.min(group.population + entry.born, Math.floor(entry.death + 1e-12));
            entry.birth = Math.max(0, entry.birth - entry.born);
            entry.death = Math.max(0, entry.death - entry.dead);
            return entry;
        }
        type Passage = { viable: boolean; cost: number; days: number; risk: number; reason: string };
        function dryPassage(route: Passage, extra: number, cost: number): Passage {
            return extra > 0 ? { ...route, cost, reason: extra >= 35 ? '井泉枯减，沿途需携水' : route.reason } : route;
        }
        interface PassageGroup {
            routes: Passage[];
            turn: number;
            best: number;
            bestScore: number;
            bestRoute: Passage | undefined;
            shelter: { b: number; route: Passage; free: number; merit: number } | undefined;
        }
        let migrationTurn = 0;
        function stepHuman(y: number, settle?: () => void) {
            migrationTurn++;
            lastHumanTick = y;
            applyPlagues(y);
            const tide = opt.magic && opt.magic.start(y,capK,human,bigCity,owner);
            peoples.advance(y,tide);
            type Move = [number, number, { species: number; culture: number; religion: number }, number,
                Passage, boolean?, number?];
            const started = Date.now(), moves: Move[] = [], dirty = new Set<number>();
            const food = allocateFoodPol(y);
            const afterFood = Date.now();
            humanMs.food += afterFood - started;
            lastFood = food;
            const winter=opt.magic && opt.magic.winter(y,CPol,human,food);
            if(winter && !firstWinter) firstWinter={city:winter.city,year:y};
            if (settle) settle();
            else if (supplyPol && geoPol) {
                // 城邦出现以前也有生计和应急采集，不建立国家账册。
                const people = Float64Array.from(owner, (_, r) => human.total(r));
                const finishProduction = ResourceBalance.startPeriod(geoPol, opt.fullTerrain.cfg, resourcePeriodPol(y), people, food.farmBonus);
                TradeAtlas.record(geoPol, opt.fullTerrain.cfg, y, owner, people, food, {}, undefined,
                    food.foodAvailable, undefined, finishProduction(), supplyPol);
            }
            const shortages = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++) {
                // 救急只抵口粮缺口，不得转成军粮、粮食出口和常规产量。
                const missing = Math.max(0, food.foodDemand[r] - food.foodAvailable[r] - (supplyPol?.relief[r] ?? 0));
                shortages[r] = food.foodDemand[r] > 0 ? missing / food.foodDemand[r] : 0;
            }
            // 边疆迁徙先按当期粮账与上期灾情结算，随后才允许军队扣除军需。
            geoClimatePol?.frontier(shortages, food, disasterPressurePol, r => {
                const p = owner[r];
                return p >= 0 && nomadAt(PPol[p], y) ? p : -1;
            });
            for (let r = 1; r <= nR; r++) {
                const population = human.total(r);
                if (!population)
                    continue;
                const shortage = shortages[r], exposed=winter && winter.r===r;
                // 占用率：当地人口 / 这个时代、这种治理下能养活的人口。空余越多，孩子越容易养大（战乱、瘟疫之后的恢复）；超过上限则死亡率上升
                const occupancy = population / carryOf(r), room = Math.max(0, 1 - occupancy);
                // 已扣除到岸量。缺水与寒区缺燃料只施加有限的额外生存压力，不再计作饥荒。
                const cold = geoSummaryPol ? clampPol((10 - geoSummaryPol.coldestMonthT[r]) / 30, 0, 1) : 0;
                const exposure = supplyPol ? 0.001 * supplyPol.waterGap[r] + 0.0006 * cold * supplyPol.fuelGap[r] : 0;
                // 逐水草迁徙每轮最多转移 2%。整区都不足以迁出一人时，已建聚落靠自然增长延续。
                const isolated = geoClimatePol && population < migrationMinimum &&
                    cityIn[r].some((i: number) => alivePol(CPol.cities[i], y));
                const u = Math.min(1, Math.max(0, unrest[r] || 0)), fam = Math.min(1, famine[r] || 0); // 民怨与灾年：少生、多死
                const groups = human.view(r);
                for (let i = 0; i < groups.length; i++) {
                    const g = groups[i], oldPopulation = g.population;
                    const s = species[g.species];
                    const here = habitat[g.species][r];
                    const def = effectiveCulture(r, g.culture);
                    const effects = groupEffects(r, g, def);
                    const birthsDue = oldPopulation * (0.010 + 0.035 * room) * (1 - 0.5 * shortage) * (1 - 0.4 * u) * (1 - 0.4 * fam) * G.HumanRules.multiplier(effects.birthRate);
                    const deathsDue = oldPopulation * (0.010 + exposure + shortage * 0.02 + Math.min(0.03, Math.max(0, occupancy - 1) * 0.03) + 0.008 * u + (1 - here) * 0.002) * G.HumanRules.multiplier(effects.deathRate);
                    const ledger = isolated ? settleVitals(g, birthsDue, deathsDue) : null;
                    const born = ledger ? ledger.born : Math.floor(birthsDue);
                    const dead = ledger ? ledger.dead : Math.min(oldPopulation + born, Math.floor(deathsDue));
                    if (born !== dead) {
                        human.adjust(r, g.species, g.culture, g.religion, born - dead);
                        if (!g.population) i--; // 小聚落的生死余数可能耗尽一个组，后面的组依次前移。
                    }
                    births += born;
                    deaths += dead;
                    if (oldPopulation < migrationMinimum)
                        continue; // 本轮最多迁出 2%，不足一人自然无法迁移
                    let byCulture: Map<number, PassageGroup> | undefined = migrationRoutes.get(def);
                    if (!byCulture)
                        migrationRoutes.set(def, byCulture = new Map());
                    // 一次按出发地和种族定位整组行程。邻接边依次排列，国内和越境分开。
                    const origin = r * species.length + g.species;
                    let choice = byCulture.get(origin);
                    if (!choice)
                        byCulture.set(origin, choice = { routes: [], turn: 0, best: -1, bestScore: 0, bestRoute: undefined, shelter: undefined });
                    // 同轮同一出发地、种族与有效文化只比较一次邻地，下一轮重算气候与通行权。
                    if (choice.turn !== migrationTurn) {
                        const routes = choice.routes;
                        let best = -1, bestScore = 0, bestRoute: Passage | undefined;
                        let shelter: PassageGroup['shelter'];
                        const pressure = Math.min(1, Math.max(0, occupancy - 0.7)) * 0.3;
                        const first = RPol.off[r];
                        for (let k = first; k < RPol.off[r + 1]; k++) {
                            const b = RPol.nbr[k], edge = RPol.edges[RPol.eid[k]];
                            if (edge.sea)
                                continue;
                            const border = owner[b] >= 0 && owner[r] !== owner[b];
                            const routeKey = (k - first) * 2 + (border ? 1 : 0);
                            let route = routes[routeKey];
                            if (!route) {
                                route = G.HumanAnchors.migration(s, RPol, r, b, edge, def, border ? { risk: 0.03, tollDays: 1 } : null);
                                routes[routeKey] = route;
                            }
                            if (!route.viable || peoples.plural && (!RPol.weight[b] || !peoples.allows(b,g.species,g.culture)))
                                continue;
                            const suitability = habitat[g.species][b];
                            let gain = suitability - here + pressure + (shortage - shortages[b]) * 0.4;
                            if (geoClimatePol && shortages[b] <= shortage)
                                gain += geoClimatePol.pull(r, b) * (geoClimatePol.collapse[r] ? 2 : .85);
                            const winterSite = exposed && shortages[b] <= shortage && RPol.weight[b] > 0 && suitability > .2;
                            // 路费非负，最终得分不可能高于正收益；越冬另按空余人口和栖居条件评选。
                            if (!winterSite && gain <= bestScore && route.cost >= 0)
                                continue;
                            const extra = geoClimatePol ? geoClimatePol.dryDistance(r, b, edge.km) : 0;
                            // 只为当轮胜出的行程保存枯水加价，常年行程不变。
                            const cost = extra > 0 ? route.cost * (1 + .35 * Math.min(1, extra / 100)) : route.cost;
                            if (winterSite) {
                                const free = Math.floor(carryOf(b) - human.total(b));
                                const merit = (suitability + 1 - shortages[b]) / (1 + cost / 30);
                                if (free > 0 && (!shelter || merit > shelter.merit))
                                    shelter = { b, route: dryPassage(route, extra, cost), free, merit };
                            }
                            const score = gain / (1 + cost / 30);
                            if (score > bestScore) {
                                bestScore = score;
                                best = b;
                                bestRoute = dryPassage(route, extra, cost);
                            }
                        }
                        choice.turn = migrationTurn;
                        choice.best = best;
                        choice.bestScore = bestScore;
                        choice.bestRoute = bestRoute;
                        choice.shelter = shelter;
                    }
                    const { best, bestScore, bestRoute } = choice;
                    const normal=best>0 ? Math.floor(oldPopulation * Math.min(0.02, bestScore * 0.01)) : 0;
                    if(!normal && !choice.shelter) continue;
                    if (normal && bestRoute) {
                        // 同一路线扣除这场白灾带来的增量，保留原来的迁徙上限与可行性约束。
                        const pull = geoClimatePol && shortages[best] <= shortage ? geoClimatePol.flight(r, best) : 0;
                        const extra = pull * (geoClimatePol?.collapse[r] ? 2 : .85) / (1 + bestRoute.cost / 30);
                        const ordinary = extra ? Math.floor(oldPopulation * Math.min(.02, Math.max(0, bestScore - extra) * .01)) : normal;
                        moves.push([r, best, g, normal, bestRoute, false, ordinary]);
                    }
                    if(exposed && choice.shelter) {
                        const {b,route,free}=choice.shelter;
                        const reserved=winter.destinations.get(b)||0;
                        const n=Math.min(Math.floor(oldPopulation*winter.rate),Math.floor(.02*oldPopulation)-normal,
                            free-reserved-(best===b ? normal : 0));
                        if(n>0) {
                            winter.destinations.set(b,reserved+n);
                            moves.push([r,b,g,n,route,true]);
                        }
                    }
                }
                if (human.groupCount(r) > 1)
                    sync(r, y);
            }
            // 只保留原排序的前四条，人口和两端相同则先到者优先。
            type Journey = { year: number; from: number; to: number; species: number; culture: number; religion: number;
                population: number; costDays: number; travelDays: number; risk: number; reason: string };
            const evidence: Journey[] = [];
            if(winter) winter.destinations.clear();
            const flights = new Map<number, { from: number; to: number; population: number; cause: BlizzardCause }>();
            for (const [a, b, g, n, route, overwinter, ordinary] of moves)
                if (n) {
                    const moved = human.move(a, b, g.species, g.culture, g.religion, n);
                    migrated += moved;
                    if(overwinter && moved) {
                        winter.moved+=moved;
                        winter.destinations.set(b,(winter.destinations.get(b)||0)+moved);
                    }
                    if (tide) {
                        if (a === tide.r) tide.left += moved;
                        if (b === tide.r) tide.arrived += moved;
                    }
                    if (moved) {
                        dirty.add(a);
                        dirty.add(b);
                        const flight = moved - (ordinary ?? moved);
                        const cause = flight > 0 ? geoClimatePol?.blizzardCause(a) : undefined;
                        let rank = evidence.length;
                        while (!cause && rank > 0) {
                            const prior = evidence[rank - 1];
                            if (prior.population > moved || prior.population === moved &&
                                (prior.from < a || prior.from === a && prior.to <= b)) break;
                            rank--;
                        }
                        if (!cause && rank >= 4) continue;
                        const record = { year: y, from: a, to: b, species: g.species, culture: g.culture, religion: g.religion,
                            population: moved, costDays: route.cost, travelDays: route.days, risk: route.risk };
                        if (cause) {
                            // 灾后迁徙单独留证，不被普通迁徙的前四条截断。编年按同一段路线合并族群。
                            humanMigration.push({ ...record, reason: '白灾避荒', ...cause, displaced: flight });
                            const key = a * (nR + 1) + b;
                            const prior = flights.get(key);
                            if (prior) prior.population += flight;
                            else flights.set(key, { from: a, to: b, population: flight, cause });
                            continue;
                        }
                        evidence.splice(rank, 0, { ...record, reason: overwinter ? "冰缘越冬" : geoClimatePol && geoClimatePol.pull(a, b) > .2 ? "逐水草避荒" : route.reason });
                        if (evidence.length > 4)
                            evidence.pop();
                    }
                }
            for (const r of dirty)
                sync(r, y);
            if (tide) opt.magic.record(tide,human,food);
            if (winter) opt.magic.recordWinter(winter);
            for (const { from, to, population, cause } of flights.values())
                ev(y, 'pastureFlight', { p: owner[from], q: owner[to], r: to, from, to, population, ...cause });
            humanMigration.push(...evidence); // 记录规模最大的迁移用于解释；人口账本包含所有迁移
            // 邻地往来可带来文化特征：记录接收地、双方文化、来源及年代；不创建新文化。
            const exchangeInfluence = new Map<number, ReturnType<typeof regionEffects>>(), exchangeInfluenceAt = (r: number) => { if (!exchangeInfluence.has(r))
                exchangeInfluence.set(r, regionEffects(r)); return exchangeInfluence.get(r); };
            if (y % 100 === 0)
                for (let r = 1; r <= nR; r++) {
                    const target = cult[r];
                    if (target === -1 || !human.total(r))
                        continue;
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const b = RPol.nbr[k], source = cult[b];
                        if (source === -1 || source === target || speciesOf(source) !== speciesOf(target))
                            continue;
                        const edge = RPol.edges[RPol.eid[k]], src = effectiveCulture(b, source), dst = effectiveCulture(r, target);
                        if (!src || !dst)
                            continue;
                        let contact = 0;
                        const sourceTotal = human.total(b);
                        for (const group of human.view(b)) {
                            const faith = group.religion >= 0 ? RELS[group.religion] : null;
                            contact += group.population / sourceTotal * G.HumanAnchors.contact(RPol, b, r, edge, effectiveCulture(b, group.culture), faith, false);
                        }
                        if (contact <= 0)
                            continue;
                        const shift = Math.min(0.05, contact * 0.02 * G.HumanRules.multiplier(exchangeInfluenceAt(b).assimilation) / G.HumanRules.multiplier(exchangeInfluenceAt(r).culturalResistance));
                        const changed = human.convert(r, 'culture', source, shift, target);
                        if (!changed)
                            continue;
                        sync(r, y);
                        exchangeInfluence.delete(r);
                        for (const trait of G.HumanRules.TRAITS) {
                            if (trait.scope !== 'culture')
                                continue;
                            const id = trait.id;
                            if (trait.conflicts.some((other: string) => G.HumanRules.strength(effectiveCulture(r, target), other) > 0))
                                continue;
                            const strength = G.HumanRules.strength(src, id);
                            if (strength <= G.HumanRules.strength(dst, id))
                                continue;
                            const key = target*(nR+1)+r, marker = `${key},${id}`;
                            if (exchanged.has(marker))
                                continue;
                            if (!localTraits.has(key))
                                localTraits.set(key, new Map());
                            localTraits.get(key).set(id, strength);
                            localEffective.delete(key);
                            localRegion[r] = 1;
                            exchanged.add(marker);
                            humanExchange.push({ year: y, region: r, sourceRegion: b, sourceCulture: source, targetCulture: target, trait: id, strength });
                        }
                    }
                }
            humanMs.population += Date.now() - afterFood;
        }
        function creole(seat: number, q: { rulingCulture?: [number, number][] }, y: number) { const civ = rulingCultureAtPol(q, y); return isNW(seat) && typeOfCult(civ) !== 'new-world' ? civ : civOfNew(seat); } // 殖民地分立出来的是移民国家：随母国的文明
        function newPolity(y: number, cap: number, parents: { id: number; kind: string }[], civ: number, lin?: number) {
            if (!civilized(civ))
                throw new Error('无文明居民不能建立国家');
            const id = PPol.length;
            PPol.push({ id, born: y, died: null, cap, caps: [{ year: y, city: bigCity(cap, y), r: cap }], parents: parents || [], children: [], civ, initialCiv: civ, _initialRegion: civ !== -1 && cult[cap] === civ ? cap : -1, lin: lin === undefined ? linSeq++ : lin,
                institutions: [], ethos: [], dynStart: y, heldRegions: new Set(), coh: 0.8, n: 0, peakN: 0, peakYear: y, claimLin: -1, claimUntil: 0, restored: false, heirOf: -1, ext: [], liege: -1, vas: [], protectorate: null, confedSince: undefined, impAuthority: 0.55, electorOf: -1, vassalKind: null, lastProtectorate: -1e9, lastElection: y });
            currentPolities.push(PPol[id]);
            // 文明类型只是倾向，不是定局：草原文明在草原上建立的国家多半是游牧汗国，但也会有定居的王国、城邦，日后也能走向封建、共和；
            // 其他文明在草原腹地也偶有游牧政权。称号一律取该文明文化库里对应政体的叫法（lib.t：monarchy / empire / republic / cityRepublic / nomadic……）。
            // 游牧与否主要看土地：草原腹地几乎都是游牧部族（绿洲城邦是少数），半农半牧之地两者参半，农耕之地即便是草原文明也是定居王朝
            if (civ !== undefined) {
                const Q = PPol[id], past = typeOfCult(civ) === 'pastoral', pa = RPol.pasture[cap], u = rndN();
                const mode = cultureDefPol(civ)?.social?.mode;
                let looseNb = 0, solidNb = 0;
                for (let k = RPol.off[cap]; k < RPol.off[cap + 1]; k++) {
                    if (eSea[k]) continue;
                    const o = owner[RPol.nbr[k]];
                    if (o >= 0 && PPol[o] && PPol[o].died === null && !PPol[o].rebel) {
                        if (steppeOrLooseAt(PPol[o], y)) looseNb++;
                        else solidNb++;
                    }
                }
                const surroundedInSteppe = !RPol.coast[cap] && looseNb >= 2 && solidNb === 0 && (pa >= 0.34 || (RPol.pot[cap] < 0.44 && forestCommunity(cap) > 0.30));
                if (surroundedInSteppe && (!parents || !parents.length)) {
                    Q.loose = pa >= 0.38 ? 'nomadic' : 'tribal';
                    Q.nomad = Q.loose === 'nomadic';
                } else if (mode === 'settled') {
                    if (!RPol.coast[cap] && pa >= 0.54 && RPol.pot[cap] < 0.36 && solidNb === 0) {
                        Q.nomad = true;
                        Q.loose = 'nomadic';
                    } else {
                        Q.nomad = false;
                    }
                } else if ((past || mode === 'nomad') && pa < 0.3) {
                    Q.nomad = false;
                    Q.settled = y;
                    Q.settledCiv = settleCivOf(cap, civ);
                    if (Q.settledCiv !== civ && Q.settledCiv === cult[cap])
                        Q._settledRegion = cap;
                    Q.leftSteppe = true;
                } // 草原之外建立的国家：生来就是定居王朝（用当地文明的称号）
                else
                    Q.nomad = past || mode === 'nomad'
                        ? mode === 'nomad' || u < Math.min(0.94, clampPol((pa - 0.28) / 0.42, 0, 1) * 0.94 * economyPrior)
                        : pa >= 0.42 && u < Math.min(0.82, clampPol((pa - 0.42) / 0.36, 0, 1) * 0.80 * economyPrior);
                if (!Q.nomad && !Q.loose && forestCommunity(cap) > 0.40 && stageAtPol(cap, y) <= 4 && bigCity(cap, y) < 0) {
                    const chance = (forestCommunity(cap) - 0.34) * economyPrior;
                    if (u > 1 - chance) Q.loose = 'tribal';
                }
            }
            for (const pa of PPol[id].parents)
                if (PPol[pa.id])
                    PPol[pa.id].children.push({ id, kind: pa.kind });
            peoples.register(PPol[id]);
            assessGovernment(id,y);
            PPol[id].creole = PPol[id].parents.some((pa: any) => PPol[pa.id] && (PPol[pa.id].creole || PPol[pa.id].colonialFrom !== undefined));
            return id;
        }
        // ---------- 王朝周期律与物种寿命尺度（以人类 1.0× 为基准，所有预设与自定义物种自动读取 life 参数） ----------
        const biologicalYearPol = ((opt.fullTerrain?.cfg?.yearDays || 365.25) * (opt.fullTerrain?.cfg?.day || 24)) / (365.25 * 24);
        const rulingSpeciesOf = (q: typeof PPol[number], y: number) => {
            const cu = rulingCultureAtPol(q, y);
            const s = cu === -1 ? human.dominant(q.cap, 'species') : speciesOf(cu);
            return s >= 0 && species[s] ? species[s] : (species[0] || G.HumanRules.SPECIES[0]);
        };
        const speciesDynastyScale = (q: typeof PPol[number], y: number) => {
            const sp = rulingSpeciesOf(q, y);
            return G.HumanRules.dynastyScale ? G.HumanRules.dynastyScale(sp?.life, biologicalYearPol) : 1;
        };
        // 罕见长寿特例（如日本式孤立岛国或高险纯一山国）：天然天险自保、疆域紧凑无行政过载、文化高度纯一，受帝国冗官与外患冲击远轻
        const isIsolatedRealm = (q: typeof PPol[number], foreignFrac: number, over: number) => {
            if (q.n < 1 || over > 0.04 || foreignFrac > 0.08)
                return false;
            const compSize = landCompN.get(RPol.landComp[q.cap]) || 0;
            const compactLimit = Math.max(12, Math.round(regionsPerCountry * 1.35));
            if (q.n > compactLimit)
                return false;
            if (compSize >= 1 && compSize <= Math.max(20, Math.round(nR * 0.045)) && q.n >= compSize * 0.72)
                return true;
            // 深山天险且疆域极紧凑、文化高度纯一的孤绝山国（如不丹/瑞士原型）
            return q.n <= 5 && foreignFrac <= 0.03 && (q.rugNow ?? rug[q.cap] ?? 0.5) >= 0.68;
        };
        const dynastyCycle = (q: typeof PPol[number], y: number, foreignFrac = 0, over = 0) => {
            const spScale = speciesDynastyScale(q, y);
            const loose = !!looseAt(q, y);
            const nomad = nomadAt(q, y);
            const elective = !!(q.republic || q.charter?.elective || isConfederationPolity(q));
            const isolated = !loose && !nomad && isIsolatedRealm(q, foreignFrac, over);
            const style = polStyle(q);
            let regimeK = loose || nomad ? 0.72 : elective ? 1.28 : q.theo !== undefined ? 1.18 : style === 'bureaucratic' ? 0.94 : 1.04;
            if (isolated)
                regimeK *= 1.85;
            return { spScale, cycle: 240 * spScale * regimeK, isolated, elective, loose, nomad };
        };
