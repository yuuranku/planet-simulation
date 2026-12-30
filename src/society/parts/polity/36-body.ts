        // ---------- 终局：现在的国家与省份（写回现在的地图） ----------
        const FORMS: Record<string,string> = { city: 'cityRepublic', kingdom: 'monarchy', empire: 'empire', nomad: 'nomadic', chief: 'chiefdom', theo: 'theocracy', vassal: 'vassal', tribal: 'tribal', primitive: 'primitive' };
        const aliveNow = PPol.filter(q => q.died === null && q.n > 0 && !q.rebel).sort((a, b) => b.n - a.n || a.id - b.id);
        const countryOfP = new Int32Array(PPol.length).fill(-1);
        aliveNow.forEach((q, i) => countryOfP[q.id] = i);
        // 起义军独立前仍属于其反叛的国家；军事与历史记录保留实际控制方。
        for (const q of PPol)
            if (q.died === null && q.n > 0 && q.rebel) {
                const country = countryOfP[q.target];
                if (country < 0)
                    throw new Error('起义军缺少存续的所属国家');
                countryOfP[q.id] = country;
            }
        const settleIdx = (ci: number) => ci >= 0 && CPol.cities[ci] ? CPol.cities[ci].idx : -1;
        const nowCountries = aliveNow.map(q => {
            const f = q.republic ? 'republic' : FORMS[formOf(q, nAt(q, E), stageAtPol(capAtPol(q, E).r, E), vasAt(q, E), E)] || 'monarchy'; // 与国名（nameAt）用同一套输入，国名与政体一致
            const lk = looseKind(q);
            const liegeD = q.liege >= 0 && PPol[q.liege]?.died === null ? q.liege : -1;
            const liegeP = liegeD >= 0 ? topLiege(q.id) : -1;
            // 远疆都护府/总督区/边区不算共主邦联成员，也不参与选侯；总计 >= 5 国（共主 + >=4 成员）方为共主邦联，2~3 国同君联合为联统
            const directMembers = aliveNow.filter(m => m.liege === q.id && confedMemberPol(m));
            const memberCount = directMembers.length;
            const confederation = isConfederationPolity(q) && memberCount >= 4;
            const personalUnion = isConfederationPolity(q) && memberCount >= 1 && memberCount <= 3;
            const protectorate = q.protectorate && liegeD >= 0 ? { ...q.protectorate } : null;
            const lordQ = liegeD >= 0 ? PPol[liegeD] : null;
            const lordIsConfed = !!(lordQ && isConfederationPolity(lordQ) && aliveNow.filter(m => m.liege === lordQ.id && confedMemberPol(m)).length >= 4);
            const elector = liegeD >= 0 && confedMemberPol(q) && lordIsConfed && q.electorOf === liegeD;
            return { p: q.id, loose: lk, name: nameAt(q.id, E), short: q.short, bare: q.bare && q.bare !== q.short ? q.bare : undefined, form: f, formLabel: f === 'republic' ? '共和国' : formLabelOf(q, E), regime: regimeOf(q, E), imperial: empAtPol(q, E), capRegion: q.cap, capital: settleIdx(q.caps.at(-1).city), civ: rulingCultureAtPol(q, E), religion: q.theoRel !== undefined ? q.theoRel : rel[q.cap], n: q.n, liegeP, liegeD, vassalKind: liegeD >= 0 ? (q.vassalKind || 'submit') : null, confederation, personalUnion: personalUnion || undefined, impAuthority: confederation ? +(q.impAuthority ?? 0.55).toFixed(2) : undefined, isElector: elector || undefined, protectorate, gov: q.gov.length ? q.gov[q.gov.length - 1][1] : '', govKey: q.gov.length ? q.gov[q.gov.length - 1][2] : '', govStyle: q.govStyle, constitution:{...q.institutions.at(-1), ethics:q.charter.ethics, fiscal:q.fiscal}, ruler: q.rulers.length ? q.rulers[q.rulers.length - 1] : null, house: q.houseName, rulers: q.rulers.length, ideas: D.IDEAS.map((I: {name:string}, k: number) => D.ideaA[k * NN + q.cap] <= E ? I.name : null).filter(Boolean), mil: milAt(q.cap, E), adm: admAt(q.cap, E) };
        });
        const provIdx = new Int32Array(PV.length).fill(-1), nowProvinces = [];
        for (const X of PV) {
            if (X.n <= 0 || X.abolished !== null)
                continue;
            const regs = [];
            for (let r = 1; r <= nR; r++)
                if (prov[r] === X.id)
                    regs.push(r);
            if (!regs.length)
                continue;
            const own = owner[regs[0]], seatR = X.seat;
            if (!regs.includes(seatR) || seatCity(seatR, E) < 0)
                throw Error('终局省份缺少有效治所');
            provIdx[X.id] = nowProvinces.length;
            nowProvinces.push({ pv: X.id, name: X.name, country: own >= 0 ? countryOfP[own] : -1, seatRegion: seatR, seat: settleIdx(seatCity(seatR, E)) });
        }
        const religionsOut = RELS.map((F0: Record<string, unknown> & { parent: number; founded: number }) => ({ ...(F0['creation'] != null && { creation: F0['creation'] }), name: F0['name'], lib: F0['lib'], libLabel: F0['libLabel'], type: F0['type'], spread: F0['spread'], color: F0['color'], symbol: F0['symbol'], relic: F0['relic'], holy: F0['holy'], holyList: F0['holyList'], clergy: F0['clergy'], branches: F0['branches'], heresies: F0['heresies'], traits: F0['traits'], doctrines: F0['doctrines'], pontiffs: F0['pontiffs'], kind: F0['kind'] || (F0.parent >= 0 ? 'branch' : 'root'), root: F0['root'], diff: F0['diff'], extinct: F0['extinct'], overtook: F0['overtook'], founded: G.HistoryDate.ceil(F0.founded), origin: F0['origin'], parent: F0.parent }));
        const end = { cityPopulation: terminalCityPopulation, religions: religionsOut, owner: Int32Array.from(owner), prov: Int32Array.from(prov), adminDays, adminBudget: administration.budget, cult: Int32Array.from(cult), rel: Int32Array.from(rel), countryOfP, provIdx, countries: nowCountries, provinces: nowProvinces };
        // 整十年末轮的生死迁徙，以及树中城、治所补户均已完成。按终局人口重分同一时刻的水量。
        if (renewalPol) geoClimatePol?.refreshWater(sg, worksSim, r => human.total(r), renewalPol.irrigationDemand);
        const finalFood = allocateFoodPol(E);
        const finalPopulation = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++)
            finalPopulation[r] = human.total(r);
        fortManager.step({ year: E, owner, population: finalPopulation, food: finalFood, allowBuild: false });
        military.beginTick({ year: E, food: finalFood, owner, supply: mineralsPol?.equipment, forts: fortManager.forts, account: false });
        military.endTick();
        const guards = countGuardsPol();
        if (geoPol && geoSummaryPol)
            currentFactorsPol = TradeAtlas.factors(owner, human, species, recordStrataPol(E, owner, finalFood));
        const finalMineralMarketPol = mineralSupplyPol(E, true, finalPopulation, finalFood, guards);
        const resourceStocks = geoPol && geoSummaryPol ? recordStocksPol(E, owner, finalMineralMarketPol) : undefined;
        const foodAfterFort = Float64Array.from(finalFood.foodAvailable);
        let commerce;
        if (geoPol && geoSummaryPol) {
            const needFactors = currentFactorsPol;
            const latest = TradeAtlas.record(geoPol, opt.fullTerrain.cfg, E, owner.slice(), finalPopulation,
                finalFood, needFactors, finalMineralMarketPol, foodAfterFort, guards, { ...resourcePeriodPol(E), ...(resourceStocks && { stocks: resourceStocks }) }, supplyPol);
            tradeFramesPol.push(latest);
            commerce = {
                ...(renewalPol && { land: renewalPol.land }),
                ...(geoClimatePol && { water: geoClimatePol.water }),
                ...(supplyPol && { supply: supplyPol }),
                needFactors, goodsTrade: latest.goods,
                trade: { frames: tradeFramesPol, links: finalFood.links, domesticLinks: finalFood.domesticLinks }
            };
        }
        for (const q of PPol) {
            if (q.strata) polities[q.id].strata = q.strata;
            if (stockHistoryPol.has(q.id)) polities[q.id].resourceStocks = stockHistoryPol.get(q.id);
            if (q.minerals) polities[q.id].minerals = q.minerals;
        }
        const harvest = geoPol && {
            farmBonus: finalFood.farmBonus,
            cropFood: finalFood.cropFood,
            farmGain: Float64Array.from(finalFood.cropFood as Float64Array, (v, r) => v * finalFood.farmBonus[r]),
            farmWorks: worksSim?.farmNames() ?? {}
        };
        const economy = {
            ...commerce, ...harvest,
            ...(resourceStocks && { resourceStocks }),
            ...(finalMineralMarketPol && { mineralMarket: finalMineralMarketPol }),
            foodDemand: finalFood.foodDemand, foodProduction: finalFood.foodProduction,
            foodImport: finalFood.foodImport, foodExport: finalFood.foodExport, foodExportLoss: finalFood.foodExportLoss,
            foodAvailable: finalFood.foodAvailable, foodAfterFort, militaryExtra: finalFood.militaryExtra,
            militaryLaborLoss: finalFood.militaryLaborLoss, unitCost: finalFood.unitCost, guards, summary: finalFood.summary,
            guardModel: '道路边界要塞按区域图绕行和本区当期粮食余量维持驻守，不模拟精确山口。'
        };
        // 人口按最近一次生死迁徙结算，终年粮账按战后实际边界和驻军重算。
        recordHuman(E, lastHumanTick, economy);
        // 编年史只记战争的结局：同一对交战方前后相隔不过五年的连续战役合为一场战争，一条记下谁与谁、几年、几战、得失何地；
        // 集结、行军、接敌、战术与伤亡这些过程留在战事簿（军事面板）里，不进大事记
        const campaignEvents = [], ownership = { off, year: chgY, owner: chgO };
        {
            const EP = new Map(), episodes = [], GAP = 5;
            const camps = military.output().campaigns.filter((c: { battle?: unknown }) => c.battle).sort((a: { resultTime: number }, b: { resultTime: number }) => a.resultTime - b.resultTime);
            for (const c of camps) {
                // 同月还可能分封、改朝或转交第三国。战场胜负不变，战事簿按月末实控方记载。
                if (c.status === 'won') {
                    const settled = G.HistoryQuery.logAt(ownership, c.target, c.resultTime, 'owner');
                    if (settled !== c.control.to)
                        military.setControl(c, settled, 'transfer');
                }
                const a = c.attacker, d = c.defender, key = d < 0 ? 'L' + a : (a < d ? a + ':' + d : d + ':' + a);
                let ep = EP.get(key);
                if (!ep || c.startTime - ep.end > GAP) {
                    ep = { a, d, start: c.startTime, end: c.resultTime, n: 0, conquests: new Map(), winsA: 0, first: c.id, r: c.target, allies: new Set(), sub: false };
                    EP.set(key, ep);
                    episodes.push(ep);
                }
                if (c.resourceGoal && !ep.mine) ep.mine = { key: c.resourceGoal, r: c.target, attacker: a, campaign: c.id };
                ep.n++;
                if (c.startTime < ep.start) {
                    ep.start = c.startTime;
                    ep.first = c.id;
                }
                ep.end = Math.max(ep.end, c.resultTime);
                if (c.battle.winner === ep.a)
                    ep.winsA++;
                if (c.naval) {
                    ep.sea = true;
                    if (c.naval.fought)
                        ep.navalN = (ep.navalN || 0) + 1;
                }
                if (c.status === 'won') {
                    if (c.control.kind === 'tributary' || c.control.kind === 'vassal')
                        ep.sub = true;
                    else if (c.control.to === a && !ep.conquests.has(c.target))
                        ep.conquests.set(c.target, d);
                }
                if (c.allies)
                    for (const side of ['attacker', 'defender'])
                        for (const x of c.allies[side] || [])
                            ep.allies.add(x.p);
            }
            const placeIn = (r: number, y: number) => { const ci = bigCity(r, y); return ci >= 0 ? cityNamePol(ci) : ''; };
            const CN = (n: number) => n <= 10 ? '〇一二三四五六七八九十'[n] : String(n);
            const places = (regs: number[], y: number) => {
                const named = [...new Set(regs.map(r => placeIn(r, y)).filter(Boolean))];
                const k = regs.length;
                return named.length ? named.slice(0, 2).join('、') + (k > Math.min(2, named.length) ? `等${CN(k)}地` : '') : `${CN(k)}处边地`;
            };
            const fights = (n: number) => n === 1 ? '一战' : `前后${CN(n)}战`;
            const nm = (p: number, t: number) => nameAt(p, Math.max(PPol[p].born, Math.min(PPol[p].died === null ? E : PPol[p].died, t)));
            const yr = (t: number) => Math.floor(t);
            for (const ep of episodes) {
                // 按战争结束时实际保有的土地记功。同一地反复易手、收复原地或转交第三国都不重复计入。
                const t = ep.end, gA = [], gD = [];
                for (const [r, from] of ep.conquests) {
                    const to = G.HistoryQuery.logAt(ownership, r, t, 'owner');
                    if (to === ep.a && from === ep.d)
                        gA.push(r);
                    else if (ep.d >= 0 && to === ep.d && from === ep.a)
                        gD.push(r);
                }
                const gain = gA.length + gD.length;
                ep.r = (gD.length > gA.length ? gD : gA)[0] ?? ep.r;
                const range = yr(ep.start) < yr(ep.end) ? `（${yr(ep.start)}—${yr(ep.end)} 年）` : '';
                let text, brief, major = false;
                if (ep.d < 0) { // 向无主的部族之地用兵：零星拓地不记，成片收服才记一笔
                    if (gA.length < 3)
                        continue;
                    const A = nm(ep.a, t);
                    text = `${A}向边地用兵${range}，收服${CN(gA.length)}处部族之地`;
                    brief = `${A}拓地${CN(gA.length)}处`;
                }
                else {
                    const namedGain = gain === 1 && placeIn(ep.r, t);
                    if (!ep.sub && !(gain >= 2 || (gain === 1 && (namedGain || big(ep.a) || big(ep.d))) || (!gain && ep.n >= 4)))
                        continue; // 零星的边境摩擦、一两场无果的冲突不入大事记
                    const [W, Lz, gw, gl] = gD.length > gA.length ? [ep.d, ep.a, gD, gA] : [ep.a, ep.d, gA, gD], Wn = nm(W, t), Ln = nm(Lz, t);
                    const al = [...ep.allies].filter(x => x !== ep.a && x !== ep.d && PPol[x]).slice(0, 2).map(x => nm(x, t)), alT = al.length ? `，${al.join('、')}亦出兵相助` : '';
                    if (ep.sub && !gain)
                        continue; // 战败称臣已由宗藩事件记下
                    const seaT = ep.navalN ? `（其中海战${CN(ep.navalN)}场）` : '', crossT = ep.sea ? '隔海' : '';
                    if (gain) {
                        text = `${Wn}与${Ln}${crossT}交兵${range}，${fights(ep.n)}${seaT}，${Wn}取${places(gw, t)}${gl.length ? `，${Ln}亦得${places(gl, t)}` : ''}${alT}`;
                        brief = gl.length ? `${Wn}取${CN(gw.length)}地，${Ln}得${CN(gl.length)}地` : `${Wn}自${Ln}手中取得${CN(gw.length)}地`;
                        major = gw.length >= 4 || (gw.length >= 2 && (big(W) || big(Lz)));
                    }
                    else {
                        const A = nm(ep.a, t), B = nm(ep.d, t);
                        const outcome = ep.winsA === 0 ? B + '连战皆捷' : ep.winsA === ep.n ? A + '连战皆捷' : '双方互有胜负';
                        text = `${A}与${B}${crossT}交兵${range}，${fights(ep.n)}${seaT}，${outcome}，双方均未拓地${alT}`;
                        brief = `${A}与${B}交兵，双方均未拓地`;
                    }
                }
                const win = gD.length === gA.length ? -1 : gD.length > gA.length ? ep.d : ep.a;
                if (ep.mine) {
                    const mine = ep.mine, key: ResourceKey = mine.key;
                    text += '，' + nm(mine.attacker,t) + '亦图取得' + Geology.names[key] + '产地';
                }
                campaignEvents.push({ ...(ep.mine ? {mine: ep.mine} : {}), year: G.HistoryDate.time(t), kind: 'campaign', campaign: ep.first, p: ep.a, q: ep.d, r: ep.r, n: ep.n, gain, w: win, wn: win < 0 ? 0 : Math.max(gA.length, gD.length), text, brief, major });
            }
        }
        // 月份、国名、商路和储量都已结算，编年只读取当年的记录，不占用推演随机数。
        const inOffice = (p: number, y: number) => {
            const q = PPol[p];
            return q && q.born <= y && (q.died === null || y < q.died) &&
                (q.rebelSince === undefined || (q.rebelUntil != null && y >= q.rebelUntil));
        };
        type Constitution = { id: string; name: string; reason: string };
        for (const q of PPol) {
            const terms: [number, string, string, string, Constitution][] = q.gov;
            let last = -Infinity;
            for (let i = 1; i < terms.length; i++) {
                const [year,,,, rule] = terms[i], [, , , , prior] = terms[i - 1];
                if (!inOffice(q.id, year) || terms[i + 1]?.[0] === year || rule.id === prior.id ||
                    rule.name === prior.name || year - last < 50) continue;
                const p = q.id;
                texts.push({ kind: 'institution', year, p, r: capAtPol(q, year).r, major: true,
                    before: prior.id, after: rule.id, reason: rule.reason,
                    text: nameAt(p, year) + '由「' + prior.name + '」改行「' + rule.name + '」。' + rule.reason });
                last = year;
            }
        }
        const calamities: Record<DisasterKind, string> = {
            quake: '地震', tsunami: '海啸', volcano: '火山喷发', cyclone: '风暴', flood: '洪水',
            drought: '旱灾', blizzard: '雪灾', arcane: '魔潮', locust: '蝗灾', famine: '饥荒'
        };
        for (const { fact, year, p, r, population } of recoveries) {
            const city = bigCity(r, year);
            const place = city >= 0 ? cityNamePol(city) + '一带' : '受灾地区';
            const country = inOffice(p, year) ? p : undefined;
            const where = (country === undefined ? '' : nameAt(country, year)) + place;
            texts.push({ kind: 'disasterRecovery', year, p: country, r, major: true, sourceEventId: fact.eventId,
                sourceYear: fact.occurredAt, population,
                text: where + '户口渐复，已回升至第' + G.HistoryDate.year(fact.occurredAt) + '年' + calamities[fact.dk] + '前的水平' });
        }
        for (const { year, p, reserves, renewable } of reserveWarnings.values()) {
            if (!inOffice(p, year)) continue;
            const amounts = reserves.map(({ label, remaining }) =>
                label + (remaining < 0.01 ? '不足1%' : '约' + Math.round(remaining * 100) + '%')).join('、');
            const cause = renewable ? '采取过度，生息不及' : '矿脉渐竭';
            texts.push({ kind: 'stockPressure', year, p, r: capAtPol(PPol[p], year).r, reserves, renewable, major: true,
                text: nameAt(p, year) + cause + '，以境内产地初始储量计，余' + amounts });
        }
        // 只在全品类调查年比较进口额，避免把其他年份的单独粮运误报为商路兴衰。
        if (commerce) {
            const goods: ResourceItem[] = opt.fullTerrain.cfg.resourceLibraries ?? [];
            const labels = new Map(goods.map(item => [item.id, item.label]));
            labels.set('@food', '粮食');
            const lastImport = new Map<number, TradeSettlement>();
            for (const frame of tradeFramesPol) {
                if (!frame.census) continue;
                const {year} = frame;
                const imports = new Map<number, { total: number; leading: TradeSettlement }>();
                for (const row of TradeAtlas.settle(frame, goods)) {
                    const group = imports.get(row.to) ?? { total: 0, leading: row };
                    group.total += row.value;
                    if (row.value > group.leading.value) group.leading = row;
                    imports.set(row.to, group);
                }
                for (const [p, { total, leading }] of imports) {
                    const { from: q, good, mode, value } = leading;
                    if (value < 0.5 * total || !inOffice(p, year) || !inOffice(q, year)) continue;
                    const prior = lastImport.get(p);
                    if (prior?.from === q && prior.good === good && prior.mode === mode) continue;
                    lastImport.set(p, leading);
                    const share = Math.round(100 * value / total);
                    const route = mode === 'sea' ? '海运' : mode === 'river' ? '河运' : '陆运';
                    texts.push({ kind: 'tradeImport', year, p, q, good, mode, r: capAtPol(PPol[p], year).r,
                        major: true, share, text: nameAt(p, year) + '经' + route + '从' + nameAt(q, year) +
                            '购入' + labels.get(good) + '，一宗即占当年进口额的' + share + '%' });
                }
            }
        }
