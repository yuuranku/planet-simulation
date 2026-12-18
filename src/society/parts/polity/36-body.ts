        // ---------- 终局：现在的国家与省份（写回现在的地图） ----------
        const FORMS: any = { city: 'cityRepublic', kingdom: 'monarchy', empire: 'empire', nomad: 'nomadic', chief: 'chiefdom', theo: 'theocracy', vassal: 'vassal', tribal: 'tribal', primitive: 'primitive' };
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
        const settleIdx = (ci: any) => ci >= 0 && CPol.cities[ci] ? CPol.cities[ci].idx : -1;
        const nowCountries = aliveNow.map(q => {
            const f = q.republic ? 'republic' : FORMS[formOf(q, nAt(q, E), stageAtPol(capAtPol(q, E).r, E), vasAt(q, E), E)] || 'monarchy'; // 与国名（nameAt）用同一套输入，国名与政体一致
            const lk = looseKind(q);
            return { p: q.id, loose: lk, name: nameAt(q.id, E), short: q.short, bare: q.bare && q.bare !== q.short ? q.bare : undefined, form: f, formLabel: f === 'republic' ? '共和国' : formLabelOf(q, E), regime: regimeOf(q, E), imperial: empAtPol(q, E), capRegion: q.cap, capital: settleIdx(q.caps.at(-1).city), civ: rulingCultureAtPol(q, E), religion: q.theoRel !== undefined ? q.theoRel : rel[q.cap], n: q.n, liegeP: q.liege >= 0 && PPol[q.liege].died === null ? topLiege(q.id) : -1, liegeD: q.liege >= 0 && PPol[q.liege].died === null ? q.liege : -1, gov: q.gov.length ? q.gov[q.gov.length - 1][1] : '', govKey: q.gov.length ? q.gov[q.gov.length - 1][2] : '', govStyle: q.govStyle, ruler: q.rulers.length ? q.rulers[q.rulers.length - 1] : null, house: q.houseName, rulers: q.rulers.length, ideas: D.IDEAS.map((I: any, k: any) => D.ideaA[k * NN + q.cap] <= E ? I.name : null).filter(Boolean), mil: milAt(q.cap, E), adm: admAt(q.cap, E) };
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
        const religionsOut = RELS.map((F0: any, _f: unknown) => ({ ...(F0.creation != null && { creation: F0.creation }), name: F0.name, lib: F0.lib, libLabel: F0.libLabel, type: F0.type, spread: F0.spread, color: F0.color, symbol: F0.symbol, relic: F0.relic, holy: F0.holy, holyList: F0.holyList, clergy: F0.clergy, branches: F0.branches, heresies: F0.heresies, traits: F0.traits, doctrines: F0.doctrines, pontiffs: F0.pontiffs, kind: F0.kind || (F0.parent >= 0 ? 'branch' : 'root'), root: F0.root, diff: F0.diff, extinct: F0.extinct, overtook: F0.overtook, founded: G.HistoryDate.ceil(F0.founded), origin: F0.origin, parent: F0.parent }));
        const end = { cityPopulation: terminalCityPopulation, religions: religionsOut, owner: Int32Array.from(owner), prov: Int32Array.from(prov), adminDays, adminBudget: administration.budget, cult: Int32Array.from(cult), rel: Int32Array.from(rel), countryOfP, provIdx, countries: nowCountries, provinces: nowProvinces };
        const finalFood = G.HumanEconomy.allocate({ R: RPol, human, species, popTotal: h.popTotal, stage: sg, potentialAt: carryOf, effectsAt: groupEffects, routesAtSea, year:E }), guards = new Float64Array(nR + 1);
        const finalPopulation = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++)
            finalPopulation[r] = human.total(r);
        fortManager.step({ year: E, owner, population: finalPopulation, food: finalFood, allowBuild: false });
        military.beginTick({ year: E, food: finalFood, owner, forts: fortManager.forts, account: false });
        military.endTick();
        for (const fort of fortManager.forts) {
            const last = fort.log[fort.log.length - 1];
            guards[fort.region] = last[1];
        }
        const foodAfterFort = Float64Array.from(finalFood.foodAvailable);
        const economy = { foodDemand: finalFood.foodDemand, foodProduction: finalFood.foodProduction, foodImport: finalFood.foodImport, foodExport: finalFood.foodExport, foodExportLoss: finalFood.foodExportLoss, foodAvailable: finalFood.foodAvailable, foodAfterFort, militaryExtra: finalFood.militaryExtra, militaryLaborLoss: finalFood.militaryLaborLoss, unitCost: finalFood.unitCost, guards, summary: finalFood.summary, guardModel: '道路边界要塞按区域图绕行和本区当期粮食余量维持驻守，不模拟精确山口。' };
        // 编年史只记战争的结局：同一对交战方前后相隔不过五年的连续战役合为一场战争，一条记下谁与谁、几年、几战、得失何地；
        // 集结、行军、接敌、战术与伤亡这些过程留在战事簿（军事面板）里，不进大事记
        const campaignEvents = [], ownership = { off, year: chgY, owner: chgO };
        {
            const EP = new Map(), episodes = [], GAP = 5;
            const camps = military.output().campaigns.filter((c: any) => c.battle).sort((a: any, b: any) => a.resultTime - b.resultTime);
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
            const placeIn = (r: any, y: any) => { const ci = bigCity(r, y); return ci >= 0 ? cityNamePol(ci) : ''; };
            const CN = (n: any) => n <= 10 ? '〇一二三四五六七八九十'[n] : String(n);
            const places = (regs: any, y: any) => {
                const named = [...new Set(regs.map((r: any) => placeIn(r, y)).filter(Boolean))];
                const k = regs.length;
                return named.length ? named.slice(0, 2).join('、') + (k > Math.min(2, named.length) ? `等${CN(k)}地` : '') : `${CN(k)}处边地`;
            };
            const fights = (n: any) => n === 1 ? '一战' : `前后${CN(n)}战`;
            const nm = (p: any, t: any) => nameAt(p, Math.max(PPol[p].born, Math.min(PPol[p].died === null ? E : PPol[p].died, t)));
            const yr = (t: any) => Math.floor(t);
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
                campaignEvents.push({ year: G.HistoryDate.time(t), kind: 'campaign', campaign: ep.first, p: ep.a, q: ep.d, r: ep.r, n: ep.n, gain, w: win, wn: win < 0 ? 0 : Math.max(gA.length, gD.length), text, brief, major });
            }
        }
