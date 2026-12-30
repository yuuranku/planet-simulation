        // ---------- 思潮与国力：军事思潮决定战场上的优势，治理思潮决定官僚体系的水平；只是加成，人口与疆土仍是根本 ----------
        const MILW: Record<string, number> = { iron: 1, feudal: 0.5, gunpowder: 1.5, manufactory: 0.5 }, ADMW: Record<string, number> = { bureau: 1, law: 0.5, coin: 0.5, academy: 0.5, print: 0.5 };
        if (opt.magic) ADMW['mageGuild'] = .35;
        const milAt = (r: number, y: number) => { let m = 0; for (const id in MILW)
            if (has(id, r, y))
                m += MILW[id]; return m; };
        const admAt = (r: number, y: number) => { let m = 0; for (const id in ADMW)
            if (has(id, r, y))
                m += ADMW[id]; return m; };
        const ideaShare = new Float64Array(D.IDEAS.length);
        let shareYear = -1e9, totW = 0;
        for (let r = 1; r <= nR; r++)
            totW += RPol.weight[r];
        const lagAt = (r: number, y: number) => { let n = 0; for (let k = 0; k < D.IDEAS.length; k++)
            if (ideaShare[k] > 0.5 && !D.IDEAS[k].opt && D.ideaA[k * NN + r] > y)
                n++; return n; }; // 世上过半人口已接纳、此地尚未接纳的思潮
        const ruinYears = [...new Set<number>(CPol.cities.map((c: {ruined?: number}) => c.ruined).filter((y: number) => Number.isFinite(y) && y >= ys && y <= E))].sort((a, b) => a - b);
        let ruinCursor = 0;
        const enforceRuinsThrough = (y: number) => { while (ruinCursor < ruinYears.length && ruinYears[ruinCursor] <= y) {
            const t = ruinYears[ruinCursor++];
            enforceProvinces(t, null, (administration as any).seaChanges.get(t));
        } };
        // 同盟在本轮战事与政局尘埃落定之后缔结，下轮起适用。名单按入盟、退盟月份查询。
        const rndA = mulberry32Pol((h.seed | 0) + 31337), alliances: any = [], allyOf = new Map(), pactEnd = new Map();
        const allianceOf = (p: number) => alliances[allyOf.get(p)];
        let currentFactorsPol: NeedFactors = {};
        const currentGuardsPol = new Float64Array(nR + 1);
        function countGuardsPol() {
            currentGuardsPol.fill(0);
            for (const fort of fortManager.forts)
                currentGuardsPol[fort.region] = fort.log[fort.log.length - 1][1];
            return currentGuardsPol;
        }
        // 国别账本按结算年记载，不能随战争回拨。灾后仅追踪该次人口损失最大的一区。
        const recovering = new Map<number, { fact: DisasterFact; population: number }>();
        const recoveries: { fact: DisasterFact; r: number; p: number; year: number; population: number }[] = [];
        function reviewRecovery(year: number) {
            for (const [r, base] of recovering) {
                if (year <= base.fact.occurredAt) continue;
                if (human.total(r) >= base.population) {
                    recoveries.push({ ...base, year, r, p: owner[r] });
                    recovering.delete(r);
                }
            }
        }
        type ReserveWarning = { year: number; p: number; renewable: boolean; reserves: { id: string; label: string; remaining: number }[] };
        const reserveWarnings = new Map<string, ReserveWarning>();
        const warned = new Map<string, Set<number>>();
        const stockHistoryPol = new Map<number, ResourceStockRecord[]>();
        function recordStocksPol(year: number, owners: ArrayLike<number>, market?: MineralMarketSnapshot) {
            const stocks = ResourceRules.combineStocks(renewalPol?.stocks, market?.stocks);
            const entries: ResourceItem[] = opt.fullTerrain.cfg.resourceLibraries ?? [];
            const records = new Map<number, ResourceStockRecord>();
            for (const { id, label, unit } of entries) {
                const s = stocks[id];
                if (!s) continue;
                const totals = new Map<number, ResourceStockRecord['rows'][number]>();
                const initial = new Map<number, number>();
                for (let r = 1; r <= nR; r++) {
                    const p = owners[r];
                    if (!s.initial[r] || p < 0) continue;
                    let row = totals.get(p);
                    if (!row) {
                        if (!records.has(p)) records.set(p, {year, rows:[]});
                        row = { id, label, unit, reserve:0, quantity:0 };
                        records.get(p)!.rows.push(row);
                        totals.set(p,row);
                    }
                    initial.set(p, (initial.get(p) ?? 0) + s.initial[r]);
                    row.reserve += s.remaining[r];
                    row.quantity += s.quantity[r];
                    if (s.regeneration) row.regeneration = (row.regeneration ?? 0) + s.regeneration[r];
                }
                // 只比较当年同一批产地的剩余量和初始量，割地不等于资源耗尽。
                const seen = warned.get(id) ?? new Set<number>();
                warned.set(id, seen);
                for (const [p, row] of totals) {
                    const remaining = row.reserve / initial.get(p)!;
                    if (remaining > 0.25 || row.quantity <= (row.regeneration ?? 0) || seen.has(p)) continue;
                    seen.add(p);
                    // 同一批产地可能同时供应肉和毛皮。只合并纪事，不累加或去掉单项读数。
                    const renewable = !!s.regeneration, key = [year, p, renewable].join('/');
                    if (!reserveWarnings.has(key)) reserveWarnings.set(key, { year, p, renewable, reserves: [] });
                    reserveWarnings.get(key)!.reserves.push({ id, label, remaining });
                }
            }
            // 失去最后一处产地时留空帧，避免沿用旧边界的读数。
            for (const [p, frames] of stockHistoryPol)
                if (!records.has(p) && frames.at(-1)?.rows.length) frames.push({year,rows:[]});
            for (const [p, frame] of records) {
                const frames = stockHistoryPol.get(p) ?? [];
                frames.push(frame);
                stockHistoryPol.set(p,frames);
            }
            return stocks;
        }
        function mineralSupplyPol(year: number, report: boolean, population: Float64Array, food: TradeFood & { foodAvailable: ArrayLike<number> }, guards: Float64Array, period = resourcePeriodPol(year)): MineralMarketSnapshot | undefined {
            if (!mineralsPol || !geoClimatePol || !geoPol) return;
            const cfg = opt.fullTerrain.cfg;
            // 专用矿物先按国内各用途的留用量报价。粮食品种在矿物可用量确定后才拆单。
            const economy = {
                foodDemand: food.foodDemand, foodProduction: food.foodProduction,
                foodAfterFort: food.foodAvailable, foodImport: food.foodImport,
                farmBonus: food.farmBonus, needFactors: currentFactorsPol, guards
            };
            return mineralsPol.update(year, PPol, owner, sg, (r: number) => population[r], geoClimatePol.waterStress, famine, routesAtSea,
                (p: number, q: number) => year - (recentWar.get(warKey(p, q)) ?? -Infinity) < 20, report, administration.roadYear, freightRoadSpeedPol,
                { cfg, population, economy, period, ...(supplyPol && { furnace: supplyPol.furnace }), settled: (r: number) => bigCity(r, year) >= 0 }, Math.min(TICK, E - year));
        }
        const allied = (a: number, b: number) => allyOf.has(a) && allyOf.get(a) === allyOf.get(b);
        function closeMember(A: typeof alliances[number], p: number, y: number) {
            for (const m of A.members)
                if (m !== p)
                    pactEnd.set(warKey(m, p), y);
            A.members.delete(p);
            allyOf.delete(p);
            A.roster.findLast((x: [number, number, number]) => x[0] === p)[2] = y;
        }
        function endAlliance(A: any, y: number, why: any) {
            const [p, q] = A.members;
            for (const m of A.members)
                closeMember(A, m, y);
            A.to = y;
            ev(y, 'allianceEnd', { p, q, a: A.id, why, r: PPol[p].cap });
        }
        function signAlliance(a: number, b: number, against: number, y: number) {
            const A = { id: alliances.length, from: y, to: null, against, members: new Set([a, b]), roster: [[a, y, null], [b, y, null]], founders: [a, b] };
            alliances.push(A);
            allyOf.set(a, A.id);
            allyOf.set(b, A.id);
            ev(y, 'alliance', { p: a, q: b, a: A.id, against, r: PPol[a].cap });
        }
        function allianceStep(y: number, alivePs: number[], pw: Float64Array, reach: Float64Array) {
            const free = (p: any) => PPol[p].died === null && PPol[p].n > 0 && PPol[p].liege < 0;
            const left = new Set();
            for (const id of new Set(allyOf.values())) {
                const A = alliances[id], T = A.against;
                for (const m of A.members) {
                    if (free(m))
                        continue;
                    const why = PPol[m].died !== null || !PPol[m].n ? 'perish' : 'vassal';
                    if (A.members.size === 2) {
                        for (const p of A.members) left.add(p);
                        endAlliance(A, y, why);
                        break;
                    }
                    closeMember(A, m, y);
                    ev(y, 'allianceLeave', { p: m, a: A.id, why, r: PPol[m].cap });
                }
                if (A.to !== null)
                    continue;
                const age = y - A.from;
                let why;
                if (T >= 0 && !free(T))
                    why = 'threat';
                else if (y < E) {
                    let sum = 0;
                    for (const m of A.members)
                        sum += pw[m] || 0;
                    if (T >= 0 && pw[T] < .55 * sum && rndA() < .25)
                        why = 'threat';
                    else if (age > 100 && (T < 0 || pw[T] < 1.3 * sum) && rndA() < .06 * age / 100)
                        why = 'age';
                }
                if (why) {
                    for (const p of A.members) left.add(p);
                    endAlliance(A, y, why);
                }
            }
            if (y === E || (y - ys) % 20)
                return;
            const nb = new Map();
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0)
                    continue;
                for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const q = owner[RPol.nbr[k]];
                    if (q < 0 || q === p)
                        continue;
                    let st = nb.get(p);
                    if (!st)
                        nb.set(p, st = new Set());
                    st.add(q);
                }
            }
            const ok = (p: any) => free(p) && !PPol[p].rebel && PPol[p].horde === undefined && PPol[p].born < y && !left.has(p);
            const friendly = (a: any, b: any) => {
                const key = warKey(a, b);
                return y - (recentWar.get(key) ?? -Infinity) >= 40 && y - (pactEnd.get(key) ?? -Infinity) >= 80;
            };
            const affinity = (a: any, b: any) => {
                const faith = rel[PPol[a].cap];
                return (faith >= 0 && faith === rel[PPol[b].cap] ? 1.5 : 1) * (PPol[a].civ === PPol[b].civ ? 1.25 : 1);
            };
            // 强邻压境时，选有共同边境、文化纽带或互援距离合适的伙伴。扩盟时核对全体成员和共同对手。
            const threats = alivePs.filter((t: any) => ok(t) && PPol[t].n >= 4).sort((a: any, b: any) => pw[b] - pw[a] || a - b).slice(0, 12);
            for (const T of threats) {
                const near = [...(nb.get(T) || [])].filter(p => ok(p) && pw[p] < .7 * pw[T] && (!allyOf.has(p) || allianceOf(p).against === T));
                let best = null;
                for (let i = 0; i < near.length; i++)
                    for (let j = i + 1; j < near.length; j++) {
                        const a = near[i], b = near[j], A = allianceOf(a) || allianceOf(b);
                        if (A) {
                            const newcomer = A.members.has(a) ? b : a;
                            if (allyOf.has(newcomer) || A.members.size >= 5 || [...A.members].some(m => !friendly(m, newcomer)))
                                continue;
                        }
                        else if (!friendly(a, b))
                            continue;
                        const adj = nb.get(a)?.has(b);
                        if (!adj && kmBetween(PPol[a].cap, PPol[b].cap) > 2.2 * Math.max(reach[a], reach[b]))
                            continue;
                        const sc = Math.min(2.5, pw[T] / Math.max(1e-6, pw[a] + pw[b])) * (adj ? 1 : .6) * affinity(a, b);
                        if (!best || sc > best.sc)
                            best = { a, b, sc };
                    }
                if (!best) continue;
                // 还没有形成领土王国的城邦，更倾向于联手抵御强邻。
                const cities = sg[PPol[best.a].cap] === 3 && sg[PPol[best.b].cap] === 3;
                if (rndA() > (cities ? .32 : .16) * best.sc) continue;
                const { a, b } = best, A = allianceOf(a) || allianceOf(b);
                if (A) {
                    const [p, q] = A.members.has(a) ? [b, a] : [a, b];
                    A.members.add(p);
                    A.roster.push([p, y, null]);
                    allyOf.set(p, A.id);
                    ev(y, 'allianceJoin', { p, q, a: A.id, against: T, r: PPol[p].cap });
                }
                else
                    signAlliance(a, b, T, y);
            }
            // 即使没有世界强权，势均力敌的邻国也会互保。边境多事时更有动力，同宗同源者优先。
            for (const a of alivePs) {
                if (!ok(a) || allyOf.has(a) || !nb.has(a))
                    continue;
                const near = [...nb.get(a)];
                const embattled = near.some(b => y - (recentWar.get(warKey(a, b)) ?? -Infinity) < 40);
                if (rndA() > (embattled ? .06 : .025))
                    continue;
                let partner = -1, best = 0;
                for (const b of near) {
                    if (!ok(b) || allyOf.has(b) || !friendly(a, b))
                        continue;
                    const ratio = Math.min(pw[a], pw[b]) / Math.max(pw[a], pw[b]);
                    if (ratio < .25)
                        continue;
                    const score = Math.sqrt(ratio) * affinity(a, b);
                    if (score > best) {
                        best = score;
                        partner = b;
                    }
                }
                if (partner >= 0)
                    signAlliance(a, partner, -1, y);
            }
        }
        // 互保只响应防守，攻守同盟也仅联手进攻约定的共同对手。援军从仍有兵可调的接壤地区出发。
        // 支援必须有接壤且本轮尚未易手的出兵地。实际征募、伤亡与补给统一由军史结算。
        function allyForces(me: number, foe: number, b: number, attacking: boolean, stageOf: (id: number) => number, startOwner: Int32Array) {
            const out: {p: number; source: number; edge: number; stage: number; cohesion: number}[] = [];
            if (foe < 0) return out;
            const ruler = PPol[me].liege;
            const sponsor = !attacking && ruler >= 0 && PPol[me].vassalKind !== 'tributary' && ruler !== topLiege(foe);
            const A = allianceOf(me);
            const support = sponsor ? [ruler] : ruler < 0 && A && (!attacking || foe === A.against) ? A.members : null;
            if (!support) return out;
            const enemy = topLiege(foe);
            for (const a of support) {
                if (a === me || PPol[a].died !== null || !PPol[a].n || PPol[a].liege >= 0 || a === enemy)
                    continue;
                let src = -1, edge = -1, strongest = 0;
                for (let k = RPol.off[b]; k < RPol.off[b + 1]; k++) {
                    const r = RPol.nbr[k];
                    if (eSea[k] || owner[r] !== a || startOwner[r] !== a)
                        continue;
                    const strength = military.frontierStrength(r);
                    if (strength > strongest) {
                        strongest = strength;
                        src = r;
                        edge = RPol.eid[k];
                    }
                }
                if (src >= 0)
                    out.push({ p: a, source: src, edge, stage: stageOf(a), cohesion: PPol[a].coh });
                if (out.length >= 3)
                    break;
            }
            return out;
        }
        let setbacks = new Map();
        // 地形和河道在本次推演内固定。基础行军日程不含本地军种修正。
        const travelDaysPol = Float64Array.from(RPol.edges, edge => G.HumanAnchors.travelDays(edge, null, null));
        const reportEvery = TICK * Math.max(1, Math.ceil((E - ys) / (60 * TICK)));
        let bestPriority = new Float64Array(), bestA = new Int32Array(), bestB = new Int32Array();
        for (let y = ys; y <= E; y += TICK) {
            currentPolities = currentPolities.filter(q => q.died === null);
            if (opt.progress && (y - ys) % reportEvery === 0) {
                opt.progress(`历史 · 列国演变（第 ${y} / ${E} 年）`, 0.968 + 0.003 * (y - ys) / Math.max(1, E - ys));
            }
            curY = y;
            peacefulRecv.clear();
            // 新占领地在本轮结算时才移交，不能倒过来当作数月前的集结地。
            const startOwner = owner.slice();
            {
                let n = 0;
                for (const q of currentPolities)
                    if (q.died === null && q.n > 0 && faded(q) && inQuota(q))
                        n++;
                fadedLive = n;
                if (y >= convStart && convFrom < 0) {
                    convFrom = solidN();
                    fadedFrom = n;
                }
            } // 收束的起点：这一年实际有多少国家、多少松散政体
            enforceRuinsThrough(y);
            stepStage(y);
            opt.roadPlan?.step(y, owner, currentPolities, administration.addRoad);
            const sampleTrade = geoSummaryPol && y < E && y % 100 === 0;
            // 承载力使用上一轮实际留用与到岸矿物。本轮人口和粮食确定后，再结算当期矿运。
            // 治理对承载之限的影响：成形的朝廷兴修水利、平抑粮价（治理思潮越多越能养人）；起义军控制区与无主的城邦之地养不了那么多人
            {
                const gk = new Map();
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    let k = 1;
                    if (p >= 0) {
                        const q = PPol[p];
                        if (q.rebel)
                            k = 0.9;
                        else if (q.org != null) {
                            k = gk.get(p);
                            if (k === undefined) {
                                k = 1 + 0.03 * admAt(q.cap, y);
                                gk.set(p, k);
                            }
                            k *= 0.92 + 0.08 * clampPol((y - linOwnSince[r]) / 150, 0, 1);
                        }
                    } // 新附之地田亩未复，久治之地垦殖尽辟
                    else if (sg[r] >= 3)
                        k = 0.85;
                    govK[r] = k * (1 + peoples.strength(p)) * (1 + (mineralsPol?.capacity(p,r) ?? 0));
                }
            }
            const fortPopulation = new Float64Array(nR + 1);
            stepHuman(y, () => {
                for (let r = 1; r <= nR; r++) fortPopulation[r] = human.total(r);
                // 各地年产量与驻军、阶层分开计算，在矿物报价前汇合。
                const currentPeriod = resourcePeriodPol(y);
                const finishProduction = geoPol && supplyPol
                    ? ResourceBalance.startPeriod(geoPol, opt.fullTerrain.cfg, currentPeriod, fortPopulation, lastFood.farmBonus)
                    : undefined;
                fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood });
                // 结算读取本期人口、所属国和阶层。仅普查年追加历史记录。
                if (geoPol && (sampleTrade || supplyPol)) {
                    const strata = recordStrataPol(y, startOwner, lastFood, sampleTrade ? 'census' : 'current');
                    currentFactorsPol = TradeAtlas.factors(startOwner, human, species, strata);
                }
                military.beginTick({ year: y, food: lastFood, owner, supply: mineralsPol?.equipment, forts: fortManager.forts });
                const assigned = countGuardsPol();
                const period = finishProduction?.() ?? currentPeriod;
                const market = mineralSupplyPol(y, !!sampleTrade, fortPopulation, lastFood, assigned, period);
                if (!geoPol || !geoSummaryPol) return;
                if (sampleTrade) recordStocksPol(y, startOwner, market);
                // 每轮先兑现民用与贸易，再算生死迁徙。百年普查仅影响存档明细，不决定有无成交。
                if (!sampleTrade && !supplyPol && !lastFood.flows?.length && !lastFood.domestic?.length) return;
                // 终年战后还要按新边界核价，不能提前把同年新备的炉料投入本年冶炼。
                const delivered = y === E && supplyPol ? { ...supplyPol, furnace: new Float64Array(nR + 1) } : supplyPol;
                const frame = TradeAtlas.record(geoPol, opt.fullTerrain.cfg, y, startOwner, fortPopulation,
                    lastFood, currentFactorsPol, market, lastFood.foodAvailable, assigned, period, delivered);
                if (y < E) {
                    previousTradePol = frame;
                    if (sampleTrade || frame.food.length)
                        tradeFramesPol.push(TradeAtlas.archive(frame, !!sampleTrade));
                }
            });
            reviewRecovery(y);
            stepCR(y, 0);
            reviewInstitutions(y);
            for (let r = 1; r <= nR; r++) {
                const s0 = sg[r];
                v[r] = (human.total(r) / Math.max(1, h.popTotal) / wmean) * SFV[s0];
            }
            // 古文明衰亡：其政权凝聚力崩溃，随后由继承文明的王朝取代
            D.ancient.forEach((a: any, ai: any) => { if (y >= a.fall && !ancientFallen.has(ai)) {
                ancientFallen.add(ai);
                for (const q of currentPolities)
                    if (q.died === null && q.civ === -2 - ai)
                        q.coh = 0.05;
            } });
            // 1. 城邦兴起：各大陆当年合格候选轮流尝试，避免区块编号决定先后。
            const landCandidates = new Map();
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || sg[r] < 3 || !habitable(r) || !human.total(r) || !civilized(civOfNew(r)) || (colonialAge !== null && isNW(r)))
                    continue;
                const tp = typeOfCult(civOfNew(r));
                if (!(tp === 'pastoral' && RPol.pasture[r] >= .35) && !cityIn[r].some((i: number) => alivePol(CPol.cities[i], y)))
                    continue;
                const lc = RPol.landComp[r];
                let list = landCandidates.get(lc);
                if (!list)
                    landCandidates.set(lc, list = []);
                list.push(r);
            }
            const groups = [...landCandidates.values()];
            for (const list of groups)
                for (let i = list.length - 1; i > 0; i--) {
                    const j = Math.floor(rndFoundOrder() * (i + 1));
                    [list[i], list[j]] = [list[j], list[i]];
                }
            for (let i = groups.length - 1; i > 0; i--) {
                const j = Math.floor(rndFoundOrder() * (i + 1));
                [groups[i], groups[j]] = [groups[j], groups[i]];
            }
            let nwN = nwNativeN();
            const nwCap = nwCapAt(y);
            for (let k = 0, more = true; more && foundSlots(); k++) {
                more = false;
                for (const group of groups) {
                    if (k >= group.length)
                        continue;
                    more = true;
                    if (!foundSlots())
                        break;
                    const r = group[k];
                    if (owner[r] >= 0)
                        continue;
                    if (isNW(r) && nwN >= nwCap)
                        continue; // 新大陆：本土政权寥寥，名额有限
                    // 初筛和邻国复筛使用同一次修正后的抽签，避免复筛抹掉供水优势。
                    const roll = rndFound() / ((isNW(r) ? .3 : 1) * foundingWeightPol(r, y)), cityAge = sg[r] === 3;
                    if (roll >= (cityAge ? .14 : .08))
                        continue; // 城邦时代：城邦林立
                    let near = false, looseNb = 0, solidNb = 0;
                    for (let j = RPol.off[r]; j < RPol.off[r + 1]; j++) {
                        const b = RPol.nbr[j];
                        if (!RPol.edges[RPol.eid[j]].sea && owner[b] >= 0) {
                            const ob = owner[b];
                            if (PPol[ob].n > 3)
                                near = true;
                            if (steppeOrLooseAt(PPol[ob], y))
                                looseNb++;
                            else if (!PPol[ob].rebel)
                                solidNb++;
                        }
                    }
                    // 游牧/部落海洋腹地：四面只有游牧与部落、不临外海且非肥沃农耕大河核心时，不孤立刷出实心定居小国
                    if (!RPol.coast[r] && looseNb >= 2 && solidNb === 0 && (RPol.pasture[r] >= 0.30 || RPol.pot[r] < 0.48 || forestCommunity(r) > 0.34))
                        continue;
                    // 大国身旁一两块无主的零碎之地、对岸大国近在咫尺的小岛：不另立小国，留给邻国收编（不会出现满地一城之国）
                    if ((near || sg[r] >= 5) && sg[r] >= 4 && (landCompN.get(RPol.landComp[r]) || 0) > 2 && unownedPocket(r, 3) < 3)
                        continue;
                    if ((landCompN.get(RPol.landComp[r]) || 0) <= 2) {
                        let cross = false;
                        for (let j = RPol.off[r]; j < RPol.off[r + 1]; j++) {
                            const b = RPol.nbr[j];
                            if (RPol.edges[RPol.eid[j]].sea && RPol.edges[RPol.eid[j]].km <= 260 && owner[b] >= 0 && PPol[owner[b]].n >= 3) {
                                cross = true;
                                break;
                            }
                        }
                        if (cross && sg[r] >= 4)
                            continue;
                    }
                    // 群岛：同一文明的岛国就在附近（一程航路以内）时，多半由它渡海拓殖，不在每座小岛上另立一国
                    if (isle(r)) {
                        let kin = false;
                        for (let j = RPol.off[r]; j < RPol.off[r + 1]; j++) {
                            if (!eSea[j] || RPol.edges[RPol.eid[j]].km > SEA_LINK)
                                continue;
                            const o = owner[RPol.nbr[j]];
                            if (o >= 0 && PPol[o].died === null && !PPol[o].rebel && PPol[o].civ === civOfNew(r)) {
                                kin = true;
                                break;
                            }
                        }
                        if (kin && rndFound() < .8)
                            continue;
                    }
                    if (roll < (cityAge ? (near ? .05 : .14) : (near ? .03 : .08))) {
                        const p = newPolity(y, r, [], civOfNew(r));
                        PPol[p].cityBorn = sg[r] <= 3;
                        setOwner(r, p, y);
                        if (nwNatQ(PPol[p]))
                            nwN++;
                    }
                }
            }
            // 1b. 无主之地上的诸部结成松散政体；已有的部落联盟出现城邑则归于一统
            if ((y - ys) % 30 === 0)
                formLoose(y);
            looseRise(y);
            // 2. 国力
            const alivePs: number[] = [];
            for (const q of currentPolities)
                if (q.died === null && q.n > 0)
                    alivePs.push(q.id);
            let pw = new Float64Array(PPol.length), cs = new Int8Array(PPol.length), reach = new Float64Array(PPol.length), cap = new Float64Array(PPol.length);
            const ptype: string[] = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] >= 0)
                    pw[owner[r]] += v[r];
            for (const p of alivePs) {
                const q = PPol[p];
                if(q.born===y||q.looseUntil===y)assessGovernment(p,y);
                applyJurisdictions(p,y);
                cs[p] = Math.max(2, sg[q.cap]);
                ptype[p] = livelihoodAtPol(q, y);
                pw[p] = Math.max(0.05, pw[p]) * (0.35 + q.coh);
                const nomadEdge = ptype[p] === 'pastoral' ? Math.max(0, Math.min(1, (7 - cs[p]) / 2)) : 0; // 骑射之利随时代消退，近代早期不再
                if (ptype[p] === 'pastoral')
                    pw[p] *= 1 + 0.8 * nomadEdge; // 全民皆兵：牧民人口虽少，控弦之士多
                reach[p] = REACH[cs[p]] * geographicScale * (1 + 0.6 * nomadEdge) * (0.8 + 0.3 * q.coh);
                cap[p] = Math.max(1, regionsPerCountry * .85, CAP[cs[p]] * scale * geographicScale * geographicScale * (1 + 0.4 * nomadEdge));
                {
                    const X = eraOfPolRun(cs[p])!;
                    reach[p] *= X.reach*q.charter.reach;
                    cap[p] *= X.cap*q.charter.capacity;
                    pw[p] *= q.charter.force*(.88+.2*q.fiscal.central);
                    if (v2) { // 1.6.5：治国之能也决定规模上限与投送距离——善治之国能守住更大的疆土
                        const k = craftOf(q);
                        cap[p] *= k;
                        reach[p] *= Math.sqrt(k);
                    }
                }
                if (q.horde !== undefined) {
                    pw[p] *= 1.8;
                    reach[p] *= 1.5;
                    cap[p] = Math.max(cap[p] * 2.5, CAP[5] * scale);
                }
            } // 大汗在位：诸部合一，兵锋所向
            if (y - shareYear >= 50) {
                shareYear = y;
                ideaShare.fill(0);
                for (let r = 1; r <= nR; r++) {
                    const w = RPol.weight[r];
                    if (!w)
                        continue;
                    for (let k = 0; k < ideaShare.length; k++)
                        if (D.ideaA[k * NN + r] <= y)
                            ideaShare[k] += w;
                }
                for (let k = 0; k < ideaShare.length; k++)
                    ideaShare[k] /= Math.max(1e-9, totW);
            }
            const mil = new Float64Array(PPol.length), adm = new Float64Array(PPol.length), lag = new Float64Array(PPol.length);
            for (const p of alivePs) {
                const c = PPol[p].cap;
                mil[p] = milAt(c, y);
                adm[p] = admAt(c, y);
                lag[p] = lagAt(c, y);
                PPol[p].milNow = mil[p];
                PPol[p].admNow = adm[p];
                pw[p] *= 1 + 0.04 * adm[p] + peoples.strength(p); // 治理思潮：赋税与动员
                reach[p] *= 1 + 0.08 * adm[p] + peoples.strength(p);
                cap[p] *= 1 + 0.08 * adm[p];
            } // 官僚与驿传：管得更远、更大
            for (const p of alivePs) {
                const L = PPol[p].liege;
                if (L < 0 || PPol[L].died !== null || !PPol[L].n) continue;
                const contribution = pw[p] * G.AdminSys.subjectShare(PPol[p].vassalKind);
                pw[p] -= contribution;
                pw[L] += contribution;
            }
            const realm = new Int32Array(PPol.length).fill(-1);
            for (const p of alivePs)
                realm[p] = topLiege(p);
            const sph: ReturnType<typeof sphereOf>[] = [];
            for (const p of alivePs)
                sph[p] = sphereOf(PPol[p]);
            let modP = new Uint8Array(PPol.length);
            for (const p of alivePs)
                modP[p] = cs[p] >= 7 || has('gunpowder', PPol[p].cap, y) ? 1 : 0; // 近代：火器与常备军，可以实控草原
            // 本轮内改朝、分裂、草原叛立等可能新建政权；按需扩容定长工作数组，防止后续阶段越界读出 undefined
            const syncNewPolities = () => {
                const oldLen = pw.length, nextLen = PPol.length;
                if (nextLen <= oldLen)
                    return;
                const pw2 = new Float64Array(nextLen), cs2 = new Int8Array(nextLen), reach2 = new Float64Array(nextLen), cap2 = new Float64Array(nextLen), modP2 = new Uint8Array(nextLen);
                pw2.set(pw);
                cs2.set(cs);
                reach2.set(reach);
                cap2.set(cap);
                modP2.set(modP);
                for (let r = 1; r <= nR; r++) {
                    const o = owner[r];
                    if (o >= oldLen)
                        pw2[o] += v[r];
                }
                for (let p = oldLen; p < nextLen; p++) {
                    const q = PPol[p];
                    if (q.died !== null || q.n <= 0)
                        continue;
                    cs2[p] = Math.max(2, sg[q.cap]);
                    ptype[p] = livelihoodAtPol(q, y);
                    pw2[p] = Math.max(0.05, pw2[p]) * (0.35 + q.coh);
                    const nomadEdge = ptype[p] === 'pastoral' ? Math.max(0, Math.min(1, (7 - cs2[p]) / 2)) : 0;
                    if (ptype[p] === 'pastoral')
                        pw2[p] *= 1 + 0.8 * nomadEdge;
                    reach2[p] = REACH[cs2[p]] * geographicScale * (1 + 0.6 * nomadEdge) * (0.8 + 0.3 * q.coh);
                    cap2[p] = Math.max(1, regionsPerCountry * .85, CAP[cs2[p]] * scale * geographicScale * geographicScale * (1 + 0.4 * nomadEdge));
                    const X = eraOfPolRun(cs2[p])!;
                    const ch = q.charter, fi = q.fiscal;
                    reach2[p] *= X.reach * (ch ? ch.reach : 1);
                    cap2[p] *= X.cap * (ch ? ch.capacity : 1);
                    pw2[p] *= (ch ? ch.force : 1) * (fi ? .88 + .2 * fi.central : 1);
                    if (v2) {
                        const k = craftOf(q);
                        cap2[p] *= k;
                        reach2[p] *= Math.sqrt(k);
                    }
                    if (q.horde !== undefined) {
                        pw2[p] *= 1.8;
                        reach2[p] *= 1.5;
                        cap2[p] = Math.max(cap2[p] * 2.5, CAP[5] * scale);
                    }
                    const admP = admAt(q.cap, y);
                    pw2[p] *= 1 + 0.04 * admP + peoples.strength(p);
                    reach2[p] *= 1 + 0.08 * admP + peoples.strength(p);
                    cap2[p] *= 1 + 0.08 * admP;
                    modP2[p] = cs2[p] >= 7 || has('gunpowder', q.cap, y) ? 1 : 0;
                }
                pw = pw2;
                cs = cs2;
                reach = reach2;
                cap = cap2;
                modP = modP2;
            };
            // 地形、荒漠与湿热密林摩擦：富饶平原之国管得更远、更大，山地、湿热密林山谷与无水大漠/极寒极地难以支撑超大直辖集权
            {
                const sum = new Float64Array(PPol.length), sumH = new Float64Array(PPol.length), sumJ = new Float64Array(PPol.length), cnt = new Float64Array(PPol.length);
                for (let r = 1; r <= nR; r++) {
                    const o = owner[r];
                    if (o >= 0) {
                        sum[o] += rug[r];
                        sumH[o] += harsh[r];
                        sumJ[o] += jungle[r];
                        cnt[o]++;
                    }
                }
                for (const p of alivePs) {
                    const q = PPol[p];
                    q.rugNow = (sum[p] + 2 * rug[q.cap]) / (cnt[p] + 2);
                    q.harshNow = (sumH[p] + 2 * harsh[q.cap]) / (cnt[p] + 2);
                    q.jungleNow = (sumJ[p] + 2 * jungle[q.cap]) / (cnt[p] + 2);
                    if (looseAt(q, y))
                        continue;
                    const m = q.rugNow - 0.5;
                    const hPen = q.harshNow;
                    const jPen = q.jungleNow;
                    cap[p] *= (1 - 1.2 * m) * Math.max(0.36, 1 - 0.62 * hPen) * Math.max(0.48, 1 - 0.52 * jPen);
                    reach[p] *= (1 - 0.8 * m) * Math.max(0.45, 1 - 0.48 * hPen) * Math.max(0.55, 1 - 0.44 * jPen);
                    if (hPen > 0.22)
                        pw[p] *= Math.max(0.55, 1 - 0.45 * (hPen - 0.22));
                }
            }
            imperialStep(y, alivePs, pw, cs, modP);
            for (const p of imperial.keys()) {
                if (PPol[p].died !== null)
                    continue;
                const b = impB(p), m = (PPol[p].rugNow || 0.5) - 0.5;
                pw[p] *= 1 + 0.3 * b;
                reach[p] *= 1 + 0.6 * b * (1 - m);
                cap[p] *= 1 + 2 * b * (1 - 1.2 * m);
            } // 帝国：驿道、常备军与行省，管得更远、更大
            for (const p of alivePs)
                PPol[p].reachNow = reach[p];
            // 行政容量：一国能有效治理的土地是有限的。每块领土按离都城（海外领土按殖民据点）的距离折算行政负担——都城附近记 1，
            // 到“行政半径”处记 2，再远按距离平方加重；容量由时代、治理思潮、官僚制决定，并有按全世界可居土地计的硬上限
            // （古典帝国最多约占可居土地的半成上下，近代大国稍大，游牧帝国羁縻诸部、可以更大）。超过容量：赋税兵源收不上来（国力打折）、
            // 无力再扩张、凝聚力持续流失、远省离心割据——帝国在这里自然停下，而不是一路吞到大陆的另一头
            {
                const admLoad = new Float64Array(PPol.length), admKm = new Float64Array(PPol.length);
                for (const p of alivePs)
                    admKm[p] = Math.max(150, ADM_KM_K * reach[p]);
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    if (p < 0 || !(admKm[p] > 0))
                        continue;
                    const q = PPol[p];
                    let d = kmBetween(q.cap, r);
                    const cb = q.colBase && q.colBase.get(RPol.landComp[r]);
                    if (cb !== undefined && RPol.landComp[q.cap] !== RPol.landComp[r])
                        d = Math.min(d, kmBetween(cb, r));
                    const x = d / admKm[p];
                    const remote=1-localRemit[r];
                    const overseasTax = RPol.landComp[r] !== RPol.landComp[q.cap] ? 0.45 : 0;
                    admLoad[p] += 1+x*x*(.65+.75*remote)+.14*remote + .95*harsh[r] + .72*jungle[r] + overseasTax;
                }
                for (const p of alivePs) {
                    const q = PPol[p];
                    q.admFill = 0;
                    if (q.rebel || looseAt(q, y) || !(admLoad[p] > 0))
                        continue;
                    const craftCap = clampPol(1.52 + Math.max(0, (48 - targetCountries) / 48) * 0.65, 1.52, 2.15);
                    const share = ADM_SHARE[clampPol(cs[p], 2, 8)] * admShareK * (q.horde !== undefined || ptype[p] === 'pastoral' ? 1.45 : 1) * (polStyle(q) === 'bureaucratic' ? 1.12 : 1) * (1 + 0.04 * Math.min(4, adm[p]))
                        * (v2 ? Math.min(craftCap, craftOf(q)) * (1 + .16 * impB(p)) : 1);
                    const k = clampPol(cs[p], 2, 8), admCap = Math.max(regionsPerCountry * 0.85, Math.min(cap[p], habN * share, ADM_RPC[k] * regionsPerCountry * share * (bids.has(p) ? 1.22 : 1) / (ADM_SHARE[k] * admShareK))), fill = admLoad[p] / admCap;
                    q.admFill = fill;
                    cap[p] = Math.min(cap[p], Math.max(1, admCap * q.n / admLoad[p])); // 折回区块数：同样的容量，疆域越狭长、越分散，能管的区块越少
                    if (fill > 1)
                        pw[p] /= Math.sqrt(Math.min(4, fill));
                }
            }
            // 军制：都城接纳的军事思潮 + 政体；据此募集常备兵、部署驻地
            {
                const list = [];
                for (const p of alivePs) {
                    const q = PPol[p], c = q.cap;
                    const key = q.rebel ? 'levy' : G.Military.systemFor({ obligation:q.charter.clauses[5], ideas: (id: string) => has(id, c, y), stage: cs[p], pastoral: ptype[p] === 'pastoral', style: polStyle(q) });
                    const L = q.msys || (q.msys = []);
                    if (!L.length || L[L.length - 1][1] !== key)
                        L.push([y, key]);
                    list.push({ p, sys: key, stage: cs[p], cap: c, localMuster, horse: has('horse', c, y), siege: has('siegecraft', c, y) });
                }
                military.deploy(list);
            }
            const gf = 0;
            const presentOf = (p: number) => RPol.country[PPol[p].cap];
            // 圣战只选择战争目标，动员、粮食和胜负全部由统一军事账本结算。
            const emitWarEnds = () => { for (const w of holyWars.drain())
                if (w.status === 'failed')
                    ev(y, 'holyWarFail', { p: w.attacker, q: w.defender, r: w.target, f: w.religion, war: w.id, reason: w.reason }); };
            holyWars.advance({ year: y, owner, alive: (p: number) => !!PPol[p] && PPol[p].died === null && PPol[p].n > 0 });
            emitWarEnds();
            const candidates = new Map();
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || PPol[p].rebel || startOwner[a] !== p)
                    continue;
                const f = PPol[p].theoRel !== undefined ? PPol[p].theoRel : rel[PPol[p].cap];
                if (f < 0 || !RELS[f] || !(G.HumanRules.effects(RELS[f]).holyWar > 0))
                    continue;
                const believers = human.share(a, 'religion', f);
                if (!(believers > 0))
                    continue;
                for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const b = RPol.nbr[k], q = owner[b];
                    if (q < 0 || q === p || realm[p] === realm[q] || PPol[q].rebel || startOwner[b] !== q || allied(p, q))
                        continue;
                    const pop = human.total(b);
                    if (!pop)
                        continue;
                    const foreignShare = Math.max(0, 1 - human.share(b, 'religion', f) - human.share(b, 'religion', -1));
                    if (foreignShare < 0.5)
                        continue;
                    const edge = RPol.edges[RPol.eid[k]], days = Math.max(0, edge.km || 0) / 24 * (1 + 0.22 * Math.max(0, edge.rough || 0));
                    if (military.remaining(a) < 1)
                        continue;
                    const score = foreignShare / (1 + days / 30), prior = candidates.get(p);
                    if (!prior || score > prior.score)
                        candidates.set(p, { p, q, a, b, f, believers, foreignShare, days, score, edge: RPol.eid[k] });
                }
            }
            for (const x of candidates.values())
                if (rndHoly() < 0.12) {
                    const w = holyWars.start({ year: y, attacker: x.p, defender: x.q, source: x.a, target: x.b, religion: x.f, trait: 1, foreignShare: x.foreignShare, believerShare: x.believers, adjacent: true, sea: false, owner });
                    if (w) {
                        w.travelDays = x.days;
                        w.edge = x.edge;
                        w.foreignShare = x.foreignShare;
                        w.believerShare = x.believers;
                        ev(y, 'holyWarStart', { p: x.p, q: x.q, r: x.b, f: x.f, war: w.id });
                    }
                }
            // 3. 进攻：每个政权在边界上找最有把握的目标
            // 同一目标只保留一条最合适的进军路线。国力决定远征能力，边境兵源和道路决定哪一线能打。
            const strength = new Float64Array(nR + 1).fill(-1), lastSetbacks = setbacks;
            setbacks = new Map();
            const estimate = (r: number) => strength[r] >= 0 ? strength[r] : (strength[r] = military.frontierStrength(r));
            const localOdds = (a: number, b: number, guards: number, days: number, raidEdge?: number) =>
                ((raidEdge === undefined ? estimate(a) : military.frontierStrength(a, raidEdge)) + 1) /
                (estimate(b) + guards + 1) / (1 + days / 30);
            // 每轮 bestN 从零开始，仅其标记的前缀有效。
            const KB = 8, nP = PPol.length, slots = nP * KB;
            const pw7 = new Float64Array(nP), bestN = new Uint8Array(nP);
            if (bestPriority.length < slots) {
                bestPriority = new Float64Array(slots * 2);
                bestA = new Int32Array(slots * 2);
                bestB = new Int32Array(slots * 2);
            }
            const attackFactor = new Float64Array(nR + 1), defenseFactor = new Float64Array(nR + 1);
            // 只在本轮选定进军路线时取值。兵员与人口结算从选路之后开始。
            function prepareCombat(r: number) {
                if (attackFactor[r]) return;
                const factors = G.HolyWar.combatFactors(regionEffects(r));
                attackFactor[r] = factors.attack;
                defenseFactor[r] = factors.defense;
            }
            for (const p of alivePs)
                pw7[p] = Math.pow(pw[p], 0.7);
            const capOf = new Int32Array(nP);
            for (const p of alivePs)
                capOf[p] = PPol[p].cap;
            // 海上力量：海洋文明、商贸文化，以及疆土多在海岛与沿海的国家有舰队，航程随时代增长。渡海进攻先要渡过海峡（对方有舰队就先打一场海战），再登陆作战
            const coastN = new Float64Array(nP), islN = new Float64Array(nP), coastPop = new Float64Array(nP);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                if (RPol.coast[r]) {
                    coastN[p]++;
                    coastPop[p] += human.total(r);
                }
                if (isle(r))
                    islN[p]++;
            }
            const marOf = new Float64Array(nP), seaReach = new Float64Array(nP);
            for (const p of alivePs) {
                const q = PPol[p], n = Math.max(1, q.n);
                let m = typeOfCult(q.civ) === 'maritime' ? 1 : polStyle(q) === 'mercantile' ? 0.8 : 0;
                m = Math.max(m, 0.7 * coastN[p] / n, islN[p] / n);
                if (looseAt(q, y) === 'primitive')
                    m *= 0.6;
                if (nomadAt(q, y))
                    m *= 0.2;
                marOf[p] = m;
                seaReach[p] = q.rebel || !coastN[p] ? 0 : SEA_KM[clampPol(cs[p], 1, 8)] * (0.5 + 0.7 * m) * (islN[p] >= n * 0.5 ? 1.25 : 1);
            }
            // 连年绝粮的牧区不能再远征。避荒后仍困守的部落交给本轮既有危机、分裂流程。
            const raidPull = (a: number, b: number, p: number, q: number, sea: number | boolean) => {
                if (!geoClimatePol || sea || ptype[p] !== 'pastoral') return 0;
                // 白灾所迫的劫粮只指向实际有余粮的农耕邻邦，仍受盟约、路程、守军和军粮约束。
                const farm = q >= 0 && ptype[q] === 'agrarian' && !isSteppe(b) && sg[b] >= 2;
                return geoClimatePol.raid(a, b, farm);
            };
            const raidPressure = geoClimatePol ? new Float32Array(nP) : null;
            const stricken = geoClimatePol ? new Uint32Array(nP) : null;
            if (geoClimatePol && stricken) {
                for (let a = 1; a <= nR; a++) {
                    const p = owner[a];
                    if (p >= 0 && ptype[p] === 'pastoral' && geoClimatePol.collapse[a]) {
                        stricken[p]++;
                        // 饥荒与灾亡已由人口账结算，这里只抑制出兵并传递政权危机。
                    }
                }
            }
            const fleetOf = (p: number) => p < 0 || !coastN[p] ? 0 : Math.min(600, Math.round(coastPop[p] * (0.12 + marOf[p]) * 0.0005 * (0.6 + 0.08 * cs[p]))); // 可出海作战的船只
            // 扩张前轻量预计算每个区块的本国陆地邻接度、各国等效半径与到首都的真实国内陆路距离，抑制绕高山/绕海湾拉出蛇形长条国
            const ownDeg = new Uint8Array(nR + 1);
            const polAreaKm2 = new Float64Array(nP);
            const ownRouteKm = new Float32Array(nR + 1);
            ownRouteKm.fill(Infinity);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0) continue;
                polAreaKm2[p] += Math.max(1, RPol.area[r] || 1);
                let d = 0;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    if (!eSea[k] && owner[RPol.nbr[k]] === p) d++;
                }
                ownDeg[r] = d;
            }
            const polEqRad = new Float32Array(nP);
            const rkQueue: number[] = [];
            for (const p of alivePs) {
                polEqRad[p] = Math.sqrt(Math.max(1, polAreaKm2[p]) / Math.PI);
                const q0 = PPol[p];
                if (q0.rebel || q0.n < 4) continue;
                rkQueue.length = 0;
                const capR = capOf[p];
                if (capR >= 1 && capR <= nR && owner[capR] === p) {
                    ownRouteKm[capR] = 0;
                    rkQueue.push(capR);
                }
                if (q0.colBase) {
                    for (const baseR of q0.colBase.values()) {
                        if (baseR >= 1 && baseR <= nR && owner[baseR] === p && ownRouteKm[baseR] > 0) {
                            ownRouteKm[baseR] = 0;
                            rkQueue.push(baseR);
                        }
                    }
                }
                for (let qi = 0; qi < rkQueue.length; qi++) {
                    const u = rkQueue[qi];
                    const du = ownRouteKm[u];
                    for (let k = RPol.off[u]; k < RPol.off[u + 1]; k++) {
                        if (eSea[k]) continue;
                        const nb = RPol.nbr[k];
                        if (owner[nb] !== p) continue;
                        const nd = du + Math.max(1, RPol.edges[RPol.eid[k]].km || kmBetween(u, nb));
                        if (nd + 1 < ownRouteKm[nb]) {
                            ownRouteKm[nb] = nd;
                            rkQueue.push(nb);
                        }
                    }
                }
            }
            // 边境逐边评分阶段不改疆域或政体，实际攻防在全部候选排好序后结算。
            const crowdedFrontier = y >= convStart && overfull();
            // 按区号评估候选，全部选路完成后才按原国家顺序交战。
            function rankAttacks(a: number): void {
                const p = owner[a];
                if (p < 0 || startOwner[a] !== p)
                    return;
                const attacker = PPol[p], rebel = attacker.rebel;
                for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                    const b = RPol.nbr[kk], sea = eSea[kk];
                    const q = owner[b];
                    if (q === p || startOwner[b] !== q || (q < 0 && !habitable(b)) || RPol.weight[b] <= 0 || sg[b] < 1)
                        continue;
                    if (geoClimatePol && (geoClimatePol.collapse[a] || (sea && !military.openMonths(a, b))))
                        continue;
                    const defender = q >= 0 ? PPol[q] : undefined;
                    const eid = RPol.eid[kk], edge = RPol.edges[eid];
                    if (sea && (q < 0 || defender.rebel || rebel || marOf[p] < 0.25 || edge.km > seaReach[p]))
                        continue; // 渡海作战：须有舰队、在航程以内，只打有主之地（无主的海岛另由拓殖收入版图）
                    if (sea && RPol.landComp[a] === RPol.landComp[b]) {
                        // 同一大陆隔着海湾相望的对手：若目标在陆地上尚未与本国接壤，禁止普通国家隔湾跳占造出陆断飞地
                        let landTouchB = false;
                        for (let k2 = RPol.off[b]; k2 < RPol.off[b + 1]; k2++) {
                            if (!eSea[k2] && owner[RPol.nbr[k2]] === p) {
                                landTouchB = true;
                                break;
                            }
                        }
                        if (!landTouchB && !(marOf[p] >= 0.78 && cs[p] >= 6 && edge.km >= 420 * geographicScale))
                            continue;
                    }
                    if (q < 0 && nwBlock(p, b, y))
                        continue; // 新大陆的无主之地：本土政权扩张有限，殖民者只能从据点逐步推进
                    if (rebel ? q !== attacker.target : (q >= 0 && defender.rebel && defender.target !== p))
                        continue; // 起义军只与朝廷交战
                    if (rebel && attacker.rebelGoal === 'independence' && q >= 0 && b === defender.cap)
                        continue; // 独立派争取地方自治，不攻击母国都城。
                    if (q >= 0 && realm[p] === realm[q] && realm[p] >= 0 && !confedRivalsPol(p, q, realm[p], y))
                        continue;
                    if (q >= 0 && !defender.rebel && !canAttackOutsidePol(p, q, b, y)) continue;
                    if (q >= 0 && allied(p, q))
                        continue; // 盟国互不攻伐
                    // 先排除兵力不足且无明确战事目标的边境，保留下来的候选才计算投送、地形和盟军优势。
                    const bid = bids.get(p);
                    const jointAttack = q >= 0 && allianceOf(p)?.against === q;
                    const guards = fortManager.effect(b, eid);
                    const routeDays = travelDaysPol[eid];
                    const holy = holyWars.goal(p, a, b, q);
                    const attraction = raidPull(a, b, p, q, sea);
                    const support = localOdds(a, b, guards, routeDays, !holy && attraction >= .18 ? eid : undefined);
                    const committed = holy || rebel || coreLin[b] === attacker.lin || bid?.land.has(b);
                    // 惨败后若局势未改，先休整一轮。收复故土、起义和已有明确目标的战争仍可冒险。
                    const setback = lastSetbacks.get(p * (nR + 1) + b);
                    if (!committed && !jointAttack && q >= 0 && (support < .15 || (setback?.foe === q && support < Math.max(1, setback.support * 1.5))))
                        continue;
                    const capDistB = kmBetween(capOf[p], b);
                    const cb = attacker.colBase, lcB = RPol.landComp[b], dk = cb && cb.has(lcB) && RPol.landComp[capOf[p]] !== lcB ? Math.min(capDistB, kmBetween(cb.get(lcB), b)) : capDistB; // 海外殖民地：从殖民据点向内陆投送
                    const edgeKm = Math.max(1, edge.km || kmBetween(a, b));
                    const routeDk = !sea && Number.isFinite(ownRouteKm[a]) ? ownRouteKm[a] + edgeKm : dk;
                    const effDk = !sea ? Math.max(dk, routeDk * 0.88) : dk;
                    let att = pw7[p] * Math.exp(-effDk / reach[p]) * (sea ? 0.4 + 0.5 * Math.min(1, marOf[p]) : 1); // 渡海登陆：海上力量越强越善于跨海投送
                    // 绕过高山/高原/内海拉长补给走廊：真实陆路显著长于球面直线时叠加后勤衰减
                    if (!sea && !rebel && routeDk > dk * 1.40 && routeDk > 550 * geographicScale)
                        att *= Math.max(0.24, 1 - 0.58 * Math.min(1, (routeDk / Math.max(1, dk) - 1.30) / 1.15));
                    if (cs[p] >= 7 && isNW(b) && !isNW(capOf[p]))
                        att *= 1 + 0.5 * Math.max(0, cs[p] - (q >= 0 ? cs[q] : sg[b])); // 殖民者的技术优势
                    if (rebel) {
                        att *= 0.95 + Math.max(0, 0.5 - defender.coh) * 2;
                        if (attacker.rtype === 'peasant')
                            att *= 1 + 0.8 * Math.exp(-kmBetween(b, capOf[q]) / 700);
                    } // 朝廷越虚弱越难挡；农民军向都城推进
                    else if (q >= 0 && defender.rebel)
                        att *= 0.6 + attacker.coh;
                    if (jointAttack) {
                        const AL = allianceOf(p);
                        for (const al of AL.members) {
                            if (al === p || !(pw7[al] > 0))
                                continue;
                            let touch = false;
                            for (let k2 = RPol.off[b]; k2 < RPol.off[b + 1]; k2++)
                                if (!eSea[k2] && owner[RPol.nbr[k2]] === al) {
                                    touch = true;
                                    break;
                                }
                            if (touch)
                                att += 0.35 * pw7[al] * Math.exp(-kmBetween(capOf[al], b) / Math.max(1, reach[al]));
                        }
                    } // 盟军夹击
                    {
                        const f = attacker.admFill || 0;
                        if (f > 0.72)
                            att *= f < 1 ? 1 - 1.8 * (f - 0.72) : 0.52 * Math.exp(-3.4 * (f - 1));
                        else if (attacker.n >= cap[p])
                            att *= 0.32;
                        // 超巨帝国扩张边际阻尼：避免单一国家滚雪球吞下大半块大陆
                        const giantRef = Math.max(16, 4.2 * regionsPerCountry);
                        if (!rebel && attacker.horde === undefined && attacker.n > giantRef)
                            att *= Math.max(0.32, Math.pow(giantRef / attacker.n, 1.1));
                    } // 行政容量将满：再打下来的地也管不住
                    att *= 1 - 0.9 * (rug[b] - 0.5); // 兵锋先向平原：平原一马平川，山地易守难攻、得之难治
                    // 领土紧凑度：优先合围收口、填补凹角；严抑从细颈端点单格向外拉出蛇形长条
                    if (!rebel && !sea) {
                        let landNb = 0, ownNb = 0;
                        for (let k2 = RPol.off[b]; k2 < RPol.off[b + 1]; k2++) {
                            if (eSea[k2]) continue;
                            landNb++;
                            if (owner[RPol.nbr[k2]] === p) ownNb++;
                        }
                        if (!looseAt(attacker, y) && landNb >= 3 && ownNb * 3 >= landNb * 2)
                            att *= 1.55;
                        else if (ownNb >= 3)
                            att *= 1.30;
                        else if (ownNb === 2)
                            att *= 1.16;
                        else if (ownNb === 1 && attacker.n >= 5) {
                            const isCoreClaim = coreLin[b] === attacker.lin || (attacker.claimLin >= 0 && coreLin[b] === attacker.claimLin && y < attacker.claimUntil);
                            const tinyTargetState = q >= 0 && !defender.rebel && defender.n <= 3;
                            if (!isCoreClaim) {
                                const capDistA = kmBetween(capOf[p], a);
                                const extending = capDistB > capDistA * 1.02;
                                const narrowNeck = ownDeg[a] <= 2;
                                const elongRatio = effDk / Math.max(180 * geographicScale, polEqRad[p] * 1.32);
                                const softHorde = attacker.horde !== undefined || nomadAt(attacker, y);
                                if (narrowNeck && extending)
                                    att *= (softHorde || tinyTargetState) ? 0.62 : Math.max(0.16, 0.40 / Math.max(1, elongRatio * 0.88));
                                else if (narrowNeck && !tinyTargetState)
                                    att *= softHorde ? 0.72 : 0.48;
                                else if (extending && elongRatio > 1.28 && !tinyTargetState)
                                    att *= softHorde ? 0.66 : Math.max(0.30, 1 / Math.pow(elongRatio, 1.22));
                                else if (attacker.n >= 6 && !softHorde && !tinyTargetState)
                                    att *= 0.78;
                                // 已经沿陆路远离首都超 1500km 仍单格向外捅触手时，叠加绝对距离阻尼（不受晚近大投送半径豁免）
                                if (!softHorde && extending && routeDk > 1500 * geographicScale)
                                    att *= Math.max(0.22, (1500 * geographicScale) / routeDk);
                            }
                        }
                    }
                    if (!rebel && !looseAt(attacker, y)) {
                        const X = eraOfPolRun(cs[p])!;
                        if (q < 0 || looseAt(defender, y))
                            att *= X.wild; // 向蛮荒拓展：城邦与王国把部族之地、无主之地收入版图
                        else if (!defender.rebel && defender.civ === attacker.civ && !imperial.has(q))
                            att *= X.kin; // 同族诸邦的统一：王国统一诸城，前近代统一同族诸侯
                        if (imperial.has(p) && !imperial.has(q))
                            att *= 1 + 0.5 * impB(p);
                    } // 帝国兵威
                    if (ptype[p] !== 'pastoral' && !modP[p] && isSteppe(b))
                        att *= 0.5; // 前近代的农耕国家深入草原：补给难继，牧民远遁
                    if (!modP[p] && !looseAt(attacker, y) && RPol.frontier[b] >= 0.5 && (q < 0 || looseAt(defender, y)))
                        att *= 0.55; // 密林、荒漠、冻原上的部族之地：前近代的国家难以征服
                    // 穿越无水荒漠、严寒极地或湿热热带密林山谷作战：受补给极限与热带疫病瘴疠约束
                    if (!rebel && harsh[b] >= 0.35)
                        att *= Math.max(0.32, 1 - (modP[p] ? 0.38 : 0.65) * harsh[b]);
                    if (!rebel && !sea && (edge.arid || 0) >= 0.35)
                        att *= Math.max(0.4, 1 - 0.55 * (edge.arid || 0));
                    if (!rebel && jungle[b] >= 0.25)
                        att *= Math.max(0.42, 1 - (modP[p] ? 0.30 : 0.52) * jungle[b]);
                    if (!rebel && !sea && (edge.jungle || 0) >= 0.25)
                        att *= Math.max(0.44, 1 - (modP[p] ? 0.28 : 0.50) * (edge.jungle || 0));
                    if (attacker.horde !== undefined && q >= 0 && ptype[q] !== 'pastoral')
                        att *= 1.3; // 大汗南下
                    {
                        const mg = mil[p] - (q >= 0 ? mil[q] : milAt(b, y));
                        att *= clampPol(Math.pow(1.18, mg), 0.65, 1.6);
                    } // 军事思潮的差距：有优势，但不决定胜负
                    if (q >= 0 && defender.theo !== undefined && rel[capOf[p]] >= 0 && rel[capOf[p]] === rel[defender.cap] && !rebel)
                        att *= 0.4; // 同信仰的国家不愿攻打本教的教国
                    if (bid) att *= b === bid.seat ? 3 : bid.land.has(b) ? 1.85 + .4 * attacker.coh : .68;
                    if (attacker.claimLin >= 0 && coreLin[b] === attacker.claimLin && y < attacker.claimUntil)
                        att *= 1.5; // 法统宣称
                    if (coreLin[b] === attacker.lin)
                        att *= 1.4; // 收复故土
                    if (q >= 0 && cs[p] === 5 && !rebel && sph[p] !== undefined && sph[p] === sph[q] && attacker.n >= defender.n && (attacker.admFill || 0) < 0.8)
                        att *= 1.3; // 古典时代：同一文明圈的强国志在一统
                    if (q >= 0 && crowdedFrontier && !rebel && !defender.rebel && defender.n <= Math.max(4, Math.round(0.6 * regionsPerCountry)) && attacker.n >= defender.n * 2 && (attacker.admFill || 0) < 0.9)
                        att *= 1.22; // 近代整合期：强邻优先通过真实战事逐步兼并碎片小邦，而非全靠和平收束一键归并
                    if (gf > 0) {
                        const kp = presentOf(p);
                        if (kp >= 0)
                            att *= RPol.country[b] === kp ? 1 + gf : 1 - 0.6 * gf;
                    }
                    let def;
                    if (q >= 0) {
                        const dq = kmBetween(capOf[q], b);
                        def = pw7[q] * Math.exp(-dq / reach[q]) * (1 + 0.25 * eRough[kk]) * (coreLin[b] === defender.lin ? 1.3 : 1) * (sea ? 1 + 0.5 * Math.min(1, marOf[q]) : 1);
                        if (defender.liege >= 0 && defender.vassalKind !== 'tributary' && realm[q] !== realm[p] && realm[q] >= 0 && PPol[realm[q]].died === null) {
                            const L = realm[q];
                            def += 0.5 * pw7[L] * Math.exp(-kmBetween(capOf[L] || PPol[L].cap, b) / Math.max(1, reach[L]));
                        } // 宗主出兵相护
                        if (allyOf.has(q))
                            for (const al of allianceOf(q).members)
                                if (al !== q && pw7[al] > 0)
                                    def += 0.4 * pw7[al] * Math.exp(-kmBetween(capOf[al] || PPol[al].cap, b) / Math.max(1, reach[al])); // 盟国来援
                        if (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' && cs[p] >= 4 && cs[p] <= 6 && !has('gunpowder', capOf[q], y))
                            att *= 1.3;
                    } // 对方有了火器，骑射之利不再
                    else
                        def = (v[b] * 0.5 + 0.06) * (sg[b] >= 3 ? 1.4 : 1) * (sg[b] <= 1 ? 0.5 : 1);
                    prepareCombat(a);
                    prepareCombat(b);
                    att *= attackFactor[a];
                    def *= defenseFactor[b];
                    if (guards)
                        def *= 1 + 20 * guards / Math.max(1, human.total(b));
                    const ratio = att / Math.max(1e-6, def), base = p * KB;
                    let n = bestN[p];
                    if (raidPressure && attraction > raidPressure[p]) raidPressure[p] = attraction;
                    const ore = !committed && attraction < .18 && q >= 0 ? mineralsPol?.opportunity(p,b) : undefined;
                    const priority = ratio * (1 + .35 * (ore?.score ?? 0)) * (1 + 2 * attraction) * (holy ? 1.5 : 1) * Math.sqrt(clampPol(support, .1, 4)) / (1 + routeDays / 30);
                    if (n === KB && priority <= bestPriority[base + KB - 1])
                        continue;
                    let i = 0;
                    while (i < n && bestB[base + i] !== b)
                        i++;
                    if (i < n && priority <= bestPriority[base + i])
                        continue;
                    if (i === n)
                        i = n < KB ? n++ : KB - 1;
                    while (i > 0 && (bestPriority[base + i - 1] < priority || (bestPriority[base + i - 1] === priority && bestB[base + i - 1] > b))) {
                        bestPriority[base + i] = bestPriority[base + i - 1];
                        bestB[base + i] = bestB[base + i - 1];
                        bestA[base + i] = bestA[base + i - 1];
                        i--;
                    }
                    bestPriority[base + i] = priority;
                    bestB[base + i] = b;
                    bestA[base + i] = a;
                    bestN[p] = n;
                }
            }
            for (let a = 1; a <= nR; a++) rankAttacks(a);
            const flipped = new Uint8Array(nR + 1), lost = new Float64Array(PPol.length), won = new Float64Array(PPol.length), migr = new Map(), lostBy = new Map();
            alivePs.sort((x, z) => pw[z] - pw[x] || x - z);
            function resolveAttacks(p: number): void {
                const q0 = PPol[p];
                if (q0.died !== null || !bestN[p])
                    return;
                if (stricken && stricken[p] * 2 >= q0.n) return;
                if (!q0.rebel && q0.horde === undefined && !imperial.has(p) && rndPol() > (0.25 + 0.25 * q0.coh) * eraOfPolRun(cs[p])!.att * q0.charter.aggression * (1 + (raidPressure?.[p] ?? 0)))
                    return;
                {
                    const f = q0.rebel ? 0 : (q0.admFill || 0);
                    if (f > 0.85 && rndPol() > Math.exp(-4 * (f - 0.85)))
                        return;
                } // 行政容量将满：朝廷无意、也无力再开边
                const tries = Math.min(q0.horde !== undefined ? 6 : 5, 1 + Math.floor(Math.sqrt(q0.n) / 2.2) + (q0.horde !== undefined ? 2 : 0) + (imperial.has(p) ? ((q0.admFill || 0) < 0.76 ? 2 : 1) : 0)); // 大汗：连年南下；帝国在容量接近饱和时放缓开边，超巨国每轮攻势封顶防雪球失控
                for (let t = 0, done = 0; t < bestN[p] && done < tries; t++) {
                    const b = bestB[p * KB + t];
                    if (flipped[b] || owner[b] === p)
                        continue;
                    const q = owner[b];
                    const source = bestA[p * KB + t];
                    const sameTop = q >= 0 && topLiege(p) === topLiege(q);
                    const confedTop = sameTop ? PPol[topLiege(p)] : null;
                    const confedCivilWar = sameTop && confedRivalsPol(p, q, confedTop.id, y);
                    if (q >= 0 && !PPol[q].rebel && !canAttackOutsidePol(p, q, b, y)) continue;
                    if (owner[source] !== p || q0.born >= y || startOwner[b] !== q || (q >= 0 && (PPol[q].born >= y || PPol[q].died !== null || (sameTop && !confedCivilWar))))
                        continue;
                    let edge = -1;
                    for (let k = RPol.off[source]; k < RPol.off[source + 1]; k++)
                        if (RPol.nbr[k] === b) {
                            edge = RPol.eid[k];
                            break;
                        }
                    const candidate = bigCity(b, y), ci = candidate >= 0 && alivePol(CPol.cities[candidate], y - TICK) ? candidate : -1;
                    const holy = holyWars.objective(p, source, b, q), objective = holy ? 'holy-war' : raidPull(source, b, p, q, RPol.edges[edge].sea) >= .18 ? 'raid' : coreLin[b] === q0.lin ? 'homeland' : ci >= 0 ? 'city' : 'border';
                    const cpop = ci >= 0 ? popAtPol(ci, y) : 0, isCap = q >= 0 && PPol[q].cap === b;
                    const city = ci >= 0 ? { i: ci, pop: cpop, capital: isCap, walls: sg[b] >= 3 && (cpop >= 3000 || isCap) } : null;
                    const stageOf = (a: number) => Math.max(2, sg[PPol[a].cap]), allies = { attacker: q0.rebel ? [] : allyForces(p, q, b, true, stageOf, startOwner), defender: q >= 0 && !PPol[q].rebel ? allyForces(q, p, b, false, stageOf, startOwner) : [] };
                    // 本轮此前的攻守可能已征走同一地区的人。按尚可调动的实数复核，不能把同一批兵算给几支队伍。
                    const available = military.frontierStrength(source, objective === 'raid' ? edge : undefined) +
                        allies.attacker.reduce((n: number, a: { source: number }) => n + military.frontierStrength(a.source), 0);
                    if (available < 1 || (!holy && !q0.rebel && q >= 0 && available < .2 * military.frontierStrength(b)))
                        continue;
                    done++;
                    const seaEdge = edge >= 0 && RPol.edges[edge].sea, naval = seaEdge ? { attacker: { mar: marOf[p], ships: fleetOf(p) }, defender: { mar: q >= 0 ? marOf[q] : 0, ships: fleetOf(q) } } : undefined;
                    const campaign = military.resolve({ year: y, attacker: p, defender: q, source, target: b, edge, naval, contest: opt.magic?.contest, cede: q >= 0 && !isCap && !holy && !q0.rebel && !PPol[q].rebel && pw[p] >= 3 * pw[q], stage: cs[p], defenderStage: q >= 0 ? cs[q] : sg[b], cohesion: q0.coh, defenderCohesion: q >= 0 ? PPol[q].coh : .6, objective, religion: holy ? holy.religion : undefined, city, allies });
                    if (campaign.battle && q >= 0 && !q0.rebel && !bids.get(p)?.land.has(b) &&
                        (objective === 'city' || objective === 'border')) {
                        const resource = mineralsPol?.opportunity(p,b);
                        if (resource) campaign.resourceGoal = resource.key;
                    }
                    if (objective === 'raid' && campaign.battle) {
                        const cause = geoClimatePol?.blizzardCause(source);
                        if (cause) {
                            Object.assign(campaign, cause);
                            ev(y, 'pastureRaid', { p, q, r: b, from: source, to: b, campaignId: campaign.id, ...cause });
                        }
                    }
                    // 未能出征不结怨；盟军也必须有实际参战记录。
                    if (q >= 0 && (campaign.battle || campaign.status === 'won')) {
                        recentWar.set(warKey(p, q), y);
                        for (const al of campaign.allies?.attacker || [])
                            recentWar.set(warKey(al.p, q), y);
                        for (const al of campaign.allies?.defender || []) {
                            recentWar.set(warKey(al.p, p), y);
                            for (const other of campaign.allies.attacker)
                                recentWar.set(warKey(al.p, other.p), y);
                        }
                        if (campaign.status === 'failed') {
                            const army = campaign.forces.attacker;
                            if (army.deaths.combat >= .1 * army.mobilized || army.mobilized < campaign.forces.defender.mobilized * .5) {
                                const support = localOdds(source, b, fortManager.effect(b, edge), travelDaysPol[edge]);
                                setbacks.set(p * (nR + 1) + b, { foe: q, support });
                            }
                        }
                    }
                    holyWars.battle(campaign);
                    if (campaign.status !== 'won')
                        continue;
                    if (q >= 0 && !PPol[q].rebel && !q0.rebel && ptype[p] !== 'pastoral' && !modP[p] && ptype[q] === 'pastoral' && PPol[q].horde === undefined && q0.liege < 0 && PPol[q].liege < 0 && PPol[q].n <= Math.max(4, Math.floor(q0.n * 1.25)) && rndPol() < 0.75) { // 前近代：击败体量相当或更弱的游牧政权多半只令其称臣纳贡，册封为藩（小国不得靠单场边战收服巨型草原帝国）
                        if (!holy && !hasSubjectsPol(q)) {
                            flipped[b] = 1;
                            setLiege(q, p, y, 'tributary');
                            military.setControl(campaign, q, 'tributary');
                            continue;
                        }
                    }
                    const isFrontierSubj = q >= 0 && (cult[PPol[q].cap] !== q0.civ || rug[b] > 0.52 || jungle[b] >= 0.26);
                    const confedCanAdd = isConfederationPolity(q0) && q >= 0 && countConfedMembersPol(p) < 10 && kmBetween(PPol[q].cap, q0.cap) <= Math.max(1250 * geographicScale, reach[p] * 0.95);
                    // 传统边疆册封与后期干预不同。只有已形成工场或工业核心的强国才扶植卫星国。
                    const industrial = cs[p] >= 8 || has('manufactory', capOf[p], y);
                    const intervene = q >= 0 && industrial && cs[q] >= 4 && pw[p] >= 2 * pw[q];
                    const allowVassal = feudal(cs[p], y) || confedCanAdd || intervene || (cs[p] >= 4 && isFrontierSubj && PPol[q].n <= 6);
                    if (q >= 0 && !PPol[q].rebel && !q0.rebel && allowVassal && q0.liege < 0 && PPol[q].liege < 0 && PPol[q].n <= Math.max(4, (confedCanAdd ? 0.7 : 0.5) * q0.n) && rndPol() < (confedCanAdd ? 0.72 : (feudal(cs[p], y) ? 0.6 : 0.38)) * (({ feudal: 1.3, bureaucratic: 0.72 } as any)[polStyle(q0)] || 1) * (1 + 2 * (rug[b] - 0.5) + 0.85 * jungle[b])) { // 邦联、封建时代或异族/山地/湿热密林边邦：优先收为独立成员或曼荼罗式朝贡附庸而非直接吞并
                        if (!holy && !hasSubjectsPol(q)) {
                            flipped[b] = 1;
                            const kind = confedCanAdd ? 'confed' : intervene ? 'satellite'
                                : feudal(cs[p], y) ? 'submit' : 'tributary';
                            setLiege(q, p, y, kind);
                            military.setControl(campaign, q, 'vassal');
                            continue;
                        }
                    }
                    if (confedCivilWar && confedTop) {
                        confedTop.impAuthority = clampPol((confedTop.impAuthority ?? 0.55) - 0.025, 0.05, 1);
                    }
                    flipped[b] = 1;
                    setOwner(b, p, y);
                    won[p]++;
                    const resist = worksSim ? worksSim.borderResist(edge, b, ptype[p] === 'pastoral' && ptype[q] !== 'pastoral', !!seaEdge) : 0;
                    if (campaign.battle)
                        shock(b, (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' ? 0.05 : 0.025) * (1 - resist), 'war', y);
                    if (isNW(b) && !isNW(PPol[p].cap) && cs[p] >= 7) {
                        if (rndK() < 0.4)
                            setCult(b, PPol[p].civ, y);
                        if (rndK() < 0.4 && rel[PPol[p].cap] >= 0)
                            (setRel as any)(b, rel[PPol[p].cap], y);
                    } // 殖民统治的文化与传教影响
                    if (ptype[p] === 'pastoral' && PPol[p].civ !== cult[b] && rndC() < (v[b] < 0.6 ? 0.55 : 0.3) * pastureFit(b)) {
                        for (let k = RPol.off[b]; k < RPol.off[b + 1]; k++) {
                            const a = RPol.nbr[k];
                            if (owner[a] === p && moveCult(a, b, PPol[p].civ, y, RPol.edges[RPol.eid[k]])) {
                                migr.set(p, (migr.get(p) || 0) + 1);
                                break;
                            }
                        }
                    }
                    if (q >= 0) {
                        lost[q]++;
                        {
                            let m = lostBy.get(q);
                            if (!m)
                                lostBy.set(q, m = new Map());
                            m.set(p, (m.get(p) || 0) + 1);
                        }
                        const Q = PPol[q];
                        if (b === Q.cap && PPol[p].rebel && PPol[p].target === q && PPol[p].rebelGoal === 'overthrow') {
                            overthrow(p, q, y, b);
                            continue;
                        } // 起义军攻入都城：推翻王朝
                        if (b === Q.cap) { // 攻破都城
                            const city = ci;
                            if (city >= 0 && campaign.battle) {
                                sacks.push(city, y, 0.45);
                                const dead = shock(b, 0.07, 'sack', y);
                                if (Q.peakN >= 3)
                                    ev(y, 'sack', { p, q, city, r: b, dead, gun: has('gunpowder', capOf[p], y) && !has('gunpowder', capOf[q], y) });
                                if (worksSim && worksSim.enabled)
                                    worksSim.onSack(y, b, ev);
                            }
                            if (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' && Q.n >= 4 && cs[q] >= 4) { // 外族入主
                                const allQ = ownedRegions(q);
                                // 若农耕帝国体量远超游牧部族，仅占领旧都及毗邻近半核心区，旧朝残部迁都偏安（避免小部一回合瞬吞整座巨型帝国）
                                const maxSwallow = Math.max(12, Math.floor(PPol[p].n * (PPol[p].horde !== undefined ? 1.8 : 1.3)));
                                const partialTake = allQ.length > maxSwallow;
                                let inherited: number[];
                                if (partialTake) {
                                    const takeN = Math.max(4, Math.min(maxSwallow, Math.ceil(allQ.length * 0.45)));
                                    // 从旧都沿陆路 BFS 由近及远取核心连片疆土
                                    const qSet = new Set(allQ), picked: number[] = [], seenQ = new Set<number>();
                                    const seeds = allQ.filter(r => kmBetween(r, b) <= 600).sort((x, z) => kmBetween(x, b) - kmBetween(z, b));
                                    const bfs = seeds.length ? [seeds[0]] : [allQ[0]];
                                    seenQ.add(bfs[0]);
                                    for (let bi = 0; bi < bfs.length && picked.length < takeN; bi++) {
                                        const cur = bfs[bi];
                                        picked.push(cur);
                                        const nbrs: number[] = [];
                                        for (let kk = RPol.off[cur]; kk < RPol.off[cur + 1]; kk++) {
                                            const nb = RPol.nbr[kk];
                                            if (!eSea[kk] && qSet.has(nb) && !seenQ.has(nb)) {
                                                seenQ.add(nb);
                                                nbrs.push(nb);
                                            }
                                        }
                                        nbrs.sort((x, z) => kmBetween(x, b) - kmBetween(z, b));
                                        for (const nb of nbrs) bfs.push(nb);
                                    }
                                    inherited = picked;
                                } else {
                                    inherited = allQ;
                                }
                                inheritRegions(inherited.map(r => [r, p]), y);
                                for (const r of inherited) {
                                    flipped[r] = 1;
                                    if (PPol[p].civ !== cult[r] && rndC() < 0.25 * pastureFit(r))
                                        setCult(r, PPol[p].civ, y);
                                }
                                if (Q.n === 0) {
                                    ev(y, 'nomad', { p, q, r: b, city });
                                    kill(q, y, p, 'nomadic');
                                } else {
                                    moveCapital(q, y, 'sack');
                                }
                                if (PPol[q].org && !PPol[p].org)
                                    PPol[p].org = y;
                                // 只有被攻灭的农耕国在疆域或人口上具足分量（>= 新版图 18% 疆域或 >= 28% 人口，且 peakN >= 6），
                                // 游牧汗国才会迁都旧都并改行农耕定居；顺手吞并边境小邦不会让整座大草原帝国“被弹丸小城反向夺舍”。
                                let takenPop = 0, totalPop = 0;
                                for (const r of inherited)
                                    takenPop += human.total(r);
                                for (let r = 1; r <= nR; r++)
                                    if (owner[r] === p)
                                        totalPop += human.total(r);
                                const worthySeat = Q.peakN >= 6 && (inherited.length >= Math.max(6, Math.floor(PPol[p].n * 0.18)) || (totalPop > 0 && takenPop >= totalPop * 0.28));
                                if (worthySeat && rndPol() < 0.6) {
                                    PPol[p].cap = b;
                                    PPol[p].caps.push({ year: y, city, r: b });
                                    PPol[p].lastCapMove = y;
                                    if (PPol[p].settled === undefined) {
                                        PPol[p].settled = y;
                                        PPol[p].settledCiv = civilized(cult[b]) ? cult[b] : PPol[p].civ;
                                        if (PPol[p].settledCiv !== PPol[p].civ)
                                            PPol[p]._settledRegion = b;
                                        if (RPol.pasture[b] < 0.3)
                                            PPol[p].leftSteppe = true;
                                    }
                                } /* 入主并定都旧都：改行定居王朝 */
                            }
                            else if (imperial.has(p) && consolidate() && (PPol[p].admFill || 0) < 0.78 && PPol[p].n < Math.max(20, 5.2 * regionsPerCountry) && !Q.rebel && Q.liege < 0 && Q.n > 0 && Q.n <= Math.max(5, 0.25 * PPol[p].n) && !hasSubjectsPol(q)) { // 帝国攻破一国都城：容量未饱和时举国并入版图，设为行省
                                const taken = ownedRegions(q);
                                inheritRegions(taken.map(r => [r, p]), y);
                                for (const r of taken)
                                    flipped[r] = 1;
                                kill(q, y, p);
                            }
                            else if (Q.n > 0)
                                moveCapital(q, y, 'sack');
                        }
                        else {
                            const city = ci;
                            if (city >= 0 && campaign.battle && rndPol() < 0.3) {
                                sacks.push(city, y, 0.25);
                                shock(b, 0.035, 'sack', y);
                            }
                        }
                        if (Q.n === 0 && !Q.rebel)
                            kill(q, y, p);
                    }
                }
            }
            for (const p of alivePs) resolveAttacks(p);
            for (const [p, n] of migr)
                if (n >= 2)
                    ev(y, 'migrate', { p, c: PPol[p].civ, n, r: PPol[p].cap });
            // 大国兵败失地：一步之内被同一敌国夺去三块以上、且过一成的疆土（亡国的另有吐并之事）
            for (const [q, m] of lostBy) {
                const Q = PPol[q];
                if (Q.died !== null || Q.rebel || Q.peakN < NAMEBIG || y - (Q.lastDefeat || -1e9) < 50)
                    continue;
                let bp = -1, bn = 0;
                for (const [p, c] of m)
                    if (c > bn) {
                        bn = c;
                        bp = p;
                    }
                if (bp < 0 || PPol[bp].rebel || bn < 3 || bn < 0.12 * (Q.n + bn))
                    continue;
                Q.lastDefeat = y;
                ev(y, 'defeat', { p: bp, q, n: bn, r: Q.cap });
            }
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.peakN < NAMEBIG * 0.6)
                    continue;
                const sr = q.theoRel !== undefined ? q.theoRel : rel[q.cap];
                if (q.stateRel === undefined)
                    q.stateRel = sr;
                else if (sr !== q.stateRel) {
                    q.stateRel = sr;
                    if (sr >= 0)
                        ev(y, 'convert', { p, f: sr, r: q.cap });
                }
            }
            // 4. 凝聚力、核心领土与危机
            const foreignN = new Float64Array(PPol.length), steppeN = new Float64Array(PPol.length);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                const cu = cult[r];
                if (cu !== PPol[p].civ && cu !== -1)
                    foreignN[p]++;
                if (isSteppe(r) && cu >= 0 && typeOfCult(cu) === 'pastoral')
                    steppeN[p]++;
            }
            function reviewCohesion(p: number): void {
                const q = PPol[p];
                if (q.died !== null || q.n === 0) {
                    if (q.died === null && !q.rebel)
                        kill(p, y, -1);
                    return;
                }
                if (q.rebel) {
                    q.coh = 0.75;
                    return;
                }
                const foreign = foreignN[p];
                const foreignFrac = foreign / Math.max(1, q.n);
                const saved = peoples.govern(q,y,lost[p]);
                // cap 已按距离和行政容量折减。只计算一次未能覆盖的比例，极端飞地也不能让惩罚无限放大。
                const over = Math.max(0, 1 - cap[p] / q.n);
                // 真实本朝龄（仅在真正易代/换王室或护国法术延缓时变动，不被普通危机清零）与距上次危机年数分开核算
                const dynAge = Math.max(0, y - (q.dynStart + saved));
                const sinceCrisis = Math.max(0, y - Math.max(q.dynStart + saved, q.lastCrisis?.year ?? q.born));
                const dc = dynastyCycle(q, y, foreignFrac, over);
                const phase = dynAge / Math.max(40, dc.cycle);
                const shock = successionShock(dynAge, sinceCrisis, dc.cycle, dc.elective, dc.loose);
                // 王朝周期律积弊：开国盛世期（前 0.42 个周期）零积弊，中后期随土地兼并、官僚冗员与宗室膨胀递进施压；
                // 选举/共和制及整岛一统的孤立国家（如日本/威尼斯式特例）积弊显著较缓，允许极少数特殊政权跨越七八百年乃至千年。
                const decayPhase = Math.max(0, phase - 0.42);
                const sizeDrag = 1 + 0.25 * Math.min(1.5, Math.max(0, q.n / Math.max(10, regionsPerCountry) - 0.7));
                const resilience = (dc.elective ? 0.75 : 1) * (dc.isolated ? 0.34 : 1);
                let cycleDecay = decayPhase > 0 ? Math.min(0.16, (0.058 * decayPhase + 0.056 * decayPhase * decayPhase) * sizeDrag * resilience) : 0;
                const realmPhase = Math.max(0, y - q.born) / Math.max(60, dc.cycle);
                if (!dc.isolated && realmPhase > 1.35)
                    cycleDecay += Math.min(0.075, 0.042 * (realmPhase - 1.35));
                // 中兴后的整顿收益逐渐消退，既不重置国祚也不刷新王朝年龄。
                if (q.revived !== undefined)
                    cycleDecay *= 1 - .6 * Math.max(0, 1 - (y - q.revived) / 80);
                const gst = polStyle(q), era = eraOfPolRun(cs[p])!;
                const ib = impB(p), mr = (q.rugNow ?? 0.5) - 0.5;
                const burden = 0.112 * era.over * (1 - 0.6 * ib) * (1 + 1.2 * mr);
                const relief = 0.005 * adm[p] + (gst === 'bureaucratic' ? 0.016 : 0);
                q.coh += 0.016 + 0.01 * ib - 0.004 * mr + era.coh + 0.0015 * adm[p] - 0.003 * Math.min(4, lag[p])
                    - (gst === 'tribal' ? 0.003 : 0) - Math.min(0.11, Math.max(0, burden - relief) * over)
                    - (cs[p] >= 7 ? 0.022 : 0.012) * foreignFrac * q.charter.foreignCost
                    - 0.02 * Math.min(3, lost[p]) + 0.006 * Math.min(3, won[p]) - cycleDecay - shock - 0.01 * rndPol();
                if (q.theo !== undefined && phase < 1.0)
                    q.coh += 0.006; // 神权前中期以教统民较为稳固；步入暮年后同样受教权腐化周期制约
                if (isConfederationPolity(q)) {
                    const authDelta = (won[p] > 0 ? 0.015 : 0) + (q.coh > 0.6 ? 0.012 : -0.018) - (lost[p] > 0 ? 0.02 : 0) - 0.008 * Math.max(0, foreignFrac - 0.3);
                    q.impAuthority = clampPol((q.impAuthority ?? 0.55) + authDelta, 0.05, 1);
                    if (y - (q.lastElection ?? q.born) >= Math.round(45 * clampPol(dc.spScale, 0.5, 4.0)) && rndPol() < 0.25)
                        electConfederationLeader(p, y);
                }
                if ((q.charter?.id === 'zhou' || q.charter?.id === 'dual') && q.coh > 0.72 && q.n >= 8 && y - q.born >= 80 && rndPol() < 0.012 && !q.reformedZhou) {
                    q.reformedZhou = y;
                    q.coh = Math.min(1.1, q.coh + 0.08);
                    ev(y, 'zhouReform', { p, r: q.cap });
                }
                if (ptype[p] !== 'pastoral' && !modP[p])
                    q.coh -= 0.03 * steppeN[p] / q.n; // 直辖草原诸部：叛服无常，耗费甚巨
                // 连片边荒难以持续供养驻军。游动部族依赖的固定征收较少。
                const frontierBurden = Math.max(0, q.harshNow - .24);
                q.coh -= frontierBurden * (dc.loose || dc.nomad ? .035 : .105);
                q.coh = clampPol(q.coh+q.charter.cohesion, 0, 1.2);
                if (q.horde !== undefined)
                    q.coh = Math.max(q.coh, 0.75); // 大汗在世：诸部慑服
                if (q.peakN >= Math.min(NAMEBIG, majorRealm)) { // 中衰时记录当期主要压力
                    if (q.coh < 0.3 && !q.decayed && y - q.born >= 60 && y - (q.lastDecay || -1e9) >= 100) {
                        q.decayed = true;
                        q.lastDecay = y;
                        const why = lost[p] >= 2 ? 'war' : over > 0.25 ? 'over' : shock ? 'succession' : foreign / q.n > 0.4 ? 'foreign' : lag[p] >= 2 ? 'lag' : 'court';
                        ev(y, 'decay', { p, why, r: q.cap });
                    }
                    else if (q.coh > 0.65)
                        q.decayed = false;
                }
                if (q.eraCs <= 5 && cs[p] >= 6 && (q.n >= 0.8 * EMPN || q.crown !== undefined))
                    classicalTransition(p, y);
                q.eraCs = cs[p];
                if (stricken && stricken[p] * 2 >= q.n) q.coh = Math.min(.1, q.coh);
                // 收复土地只能给整顿争取时间。连续三轮能管、能养、没再净失地，才记作中兴。
                if (q.trough) {
                    const low = q.trough;
                    low.n = Math.min(low.n, q.n);
                    const rebuilding = q.n >= Math.max(low.n + 2, low.peak * .75) &&
                        q.liege < 0 && q.coh >= .3 && q.admFill <= 1 && q.n >= low.previous && !dc.loose;
                    low.previous = q.n;
                    let available = 0, required = 0;
                    if (rebuilding && lastFood) {
                        for (const r of q.heldRegions) {
                            available += lastFood.foodAvailable[r];
                            required += lastFood.foodDemand[r];
                        }
                    }
                    if (required > 0 && available >= .85 * required) {
                        low.stable++;
                        // 财赋恢复只抵消部分积弊，战争、灾害、继承冲击照常结算。
                        q.coh = Math.min(1.2, q.coh + Math.min(.12, .8 * cycleDecay + .025));
                    } else low.stable = 0;
                    if (low.stable >= 3 && q.coh >= .55) {
                        ev(y, 'revival', { p, r: q.cap, n: q.n, low: low.n, peak: low.peak });
                        q.trough = undefined;
                        q.waneLv = 0;
                        q.orderReview = undefined;
                        q.revived = y;
                    }
                }
                if (q.coh < 0.18) {
                    q.orderReview = undefined;
                    crisis(p, y, cap[p], foreign / q.n);
                } else if (q.orderReview && y >= q.orderReview.year + 2 * TICK) {
                    // 两轮过后仍稳定才记作平息。持续的行政过载不能靠反复宣告中兴来消解。
                    if (q.coh >= 0.65 && q.n >= 2 && y - (q.lastOrder ?? -Infinity) >= 100) {
                        ev(y, 'restoreOrder', { p, r: q.cap, why: q.orderReview.why });
                        q.lastOrder = y;
                    }
                    q.orderReview = undefined;
                }
            }
            for (const p of alivePs) reviewCohesion(p);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && y - linOwnSince[r] >= 150)
                    coreLin[r] = PPol[p].lin;
            }
            // 由盛转衰：疆土跌到鼎盛时的六成、三成以下时各记一笔；重新兴盛后再衰可以再记
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || !q.n || q.peakN < Math.min(NAMEBIG, majorRealm))
                    continue;
                const lv = q.waneLv || 0;
                if (q.peakN >= majorRealm && q.n <= .6 * q.peakN && !q.trough && !looseAt(q, y))
                    q.trough = { n: q.n, previous: q.n, peak: q.peakN, stable: 0 };
                if (q.n >= 0.9 * q.peakN && !q.trough) {
                    q.waneLv = 0;
                    continue;
                }
                if (lv < 2 && q.n <= 0.33 * q.peakN) {
                    q.waneLv = 2;
                    ev(y, 'wane', { p, lv: 2, n: q.n, peak: q.peakN, r: q.cap });
                }
                else if (lv < 1 && q.n <= 0.6 * q.peakN) {
                    q.waneLv = 1;
                    ev(y, 'wane', { p, lv: 1, n: q.n, peak: q.peakN, r: q.cap });
                }
            }
            steppeStep(y, alivePs, ptype, modP);
            syncNewPolities();
            reviewCapitals(y, alivePs, ptype);
            reviewTheocracy(y, alivePs, ptype);
            schismStep(y, alivePs);
            heresyStep(y);
            // 4d. 宗藩的维系、脱离与撤藩
            function reviewVassal(v: number): void {
                const V = PPol[v];
                if (V.died !== null || V.liege < 0)
                    return;
                let L = V.liege;
                if (PPol[L].died !== null) {
                    const succ = PPol[L].children.find((c: { kind: string; id: number }) => c.kind === 'dynasty' && PPol[c.id].died === null);
                    if (succ) {
                        setLiege(v, succ.id, y, 'dynasty', true);
                        L = succ.id;
                    }
                    else {
                        setLiege(v, -1, y, 'free');
                        return;
                    }
                }
                if (V.n === 0)
                    return;
                const Lq = PPol[L], csL = Math.max(2, sg[Lq.cap]), late = csL >= 7 || worldEra(y) >= 7 ? 1 : 0, held = y - (V.vasSince ?? y);
                const isConfed = confedMemberPol(V) && isConfederationPolity(Lq);
                const isProt = V.vassalKind === 'protectorate' || !!V.protectorate;
                const mV = (V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5;
                const alienSubj = cult[V.cap] !== Lq.civ || mV > 0.05;
                // 共主邦联成员：强选侯不轻易脱离（而是竞逐帝位）；普通附庸在后期也保留历史朝贡/藩属存续率
                const pFreeBase = isConfed
                    ? (Lq.impAuthority ?? 0.55) < 0.16 && Lq.coh < 0.28 ? 0.08 : (V.n > 1.6 * Lq.n ? 0.03 : 0.002)
                    : (1 + mV) * 0.005 + 0.09 * Math.max(0, 0.4 - Lq.coh) + (V.n > 0.55 * Lq.n ? 0.035 : 0) + (V.n > Lq.n ? 0.28 : 0) + 0.011 * late;
                // 海外自治地在宗主衰弱或本地壮大后更易脱离。卫星国的依附取决于双方的实际力量。
                const colony = V.vassalKind === 'colony', satellite = V.vassalKind === 'satellite';
                const pFree = isProt ? pFreeBase * .25
                    : colony ? (held < 40 ? 0 : pFreeBase + Math.max(0, .65 - Lq.coh) * .25 + Math.min(.06, held / 4000))
                    : satellite ? pFreeBase + (pw[L] < 1.5 * pw[v] ? .22 : 0)
                    : pFreeBase;
                const lMod = L < modP.length ? modP[L] : (csL >= 7 || has('gunpowder', Lq.cap, y) ? 1 : 0);
                const steppeV = nomadAt(V, y) && !nomadAt(Lq, y) && !lMod; // 草原藩属：前近代的农耕宗主无力改土归流
                const lstyle = polStyle(Lq), lateK = lstyle === 'feudal' ? 0.010 : lstyle === 'bureaucratic' ? 0.032 : 0.022; /* 封建宗主很少撤藩，官僚帝国对异文化/山地藩属也保留朝贡体制 */
                const maxAnnexV = Math.min(Math.max(10, Math.round(1.6 * regionsPerCountry)), Math.max(3, Math.floor(Lq.n * 0.55)));
                const canAnnexSize = V.n <= maxAnnexV && (Lq.admFill || 0) < 0.98 && !peacefulRecv.has(L);
                // overfull 会遍历各国。先按关系和年限排除不可撤藩的情况，仍按原顺序抽取撤藩和脱离共用的随机数。
                const pAnnexBase = (!canAnnexSize || steppeV || colony || satellite || V.vassalKind === 'tributary' || (isProt && held < 320))
                    ? 0
                    : isConfed
                      ? ((Lq.impAuthority ?? 0.55) > 0.82 && held >= 150 && V.n <= 0.3 * Lq.n ? 0.008 : 0)
                      : (G.Institutions.isConfederation(Lq.charter) ? .23 : 1) * (alienSubj ? 0.5 : 1) * (1 - 0.8 * mV) * ((held >= 80 && V.n <= Lq.n * 0.45 && overfull() ? 0.014 : 0) + (held >= 140 && Lq.coh > 0.58 && V.n <= 0.32 * Lq.n ? 0.012 + lateK * late : late && held >= 90 && V.n <= 0.45 * Lq.n ? lateK * 0.75 : 0)); /* 集权时代：温和撤藩；山地、异族与大型藩属多长期保留附庸 */
                const pAnnex = isProt ? pAnnexBase * .14 : pAnnexBase;
                const roll = rndPol();
                if (roll < pAnnex) {
                    peacefulRecv.add(L);
                    inheritOwned(v, L, y);
                    for (const X of currentPolities)
                        if (X.died === null && X.liege === v)
                            setLiege(X.id, L, y, 'dynasty', true);
                    setLiege(v, -1, y, 'annexV');
                    kill(v, y, L, 'integrate');
                }
                else if (roll < pAnnex + pFree)
                    setLiege(v, -1, y, 'free');
                // 宗主已有工业和投送能力，才能把维持数十年的朝贡关系转为外交控制。
                else if (V.vassalKind === 'tributary' && held >= 40 && V.n <= 6 && cs[v] >= 4 &&
                    pw[L] > 3.6 * pw[v] && (csL >= 8 || has('manufactory', Lq.cap, y)) &&
                    kmBetween(Lq.cap, V.cap) <= reach[L])
                    setLiege(v, L, y, 'satellite');
            }
            for (const v of alivePs) reviewVassal(v);
            // 4e. 封建时代：弱小邻国向强邻称臣；邻接共主邦联的同族/同教小国可更易和平入盟
            for (const v of alivePs) {
                const V = PPol[v];
                if (V.died !== null || V.rebel || V.liege >= 0 || V.n === 0 || V.n > 6 || cs[v] < 3)
                    continue;
                if (hasSubjectsPol(v))
                    continue;
                const vDef = cultureDefPol(V.civ);
                const vFam = vDef?.fam || vDef?.template || '';
                const vRel = rel[V.cap];
                let best = -1, bp = 0, bestConfed = -1, bc = 0, curM = 0;
                for (const r of ownedRegions(v)) {
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        const o = owner[RPol.nbr[k]];
                        if (o < 0 || o === v || PPol[o].rebel || PPol[o].died !== null)
                            continue;
                        const confedHead = PPol[o].liege >= 0 ? topLiege(o) : o;
                        if (confedHead >= 0 && confedHead !== v && isConfederationPolity(PPol[confedHead]) && !eSea[k] && kmBetween(V.cap, PPol[confedHead].cap) <= Math.max(1250 * geographicScale, reach[confedHead] * 0.95)) {
                            const oDef = cultureDefPol(PPol[confedHead].civ);
                            const oFam = oDef?.fam || oDef?.template || '';
                            const sameKin = PPol[confedHead].civ === V.civ || (!!vFam && vFam === oFam) || (vRel >= 0 && vRel === rel[PPol[confedHead].cap]);
                            const members = countConfedMembersPol(confedHead);
                            const hPow = pw[confedHead] * (1 + 0.2 * Math.min(5, members));
                            if (members < 10 && sameKin && hPow > bc) {
                                bc = hPow;
                                bestConfed = confedHead;
                                curM = members;
                            }
                        }
                        if (PPol[o].liege >= 0)
                            continue;
                        if ((feudal(cs[o], y) || (cs[o] >= 5 && V.n <= 4 && (cult[V.cap] !== PPol[o].civ || (V.rugNow ?? 0.5) > 0.52))) && pw[o] > bp) {
                            bp = pw[o];
                            best = o;
                        }
                    }
                }
                if (bestConfed >= 0 && bc > 1.35 * pw[v] && rndPol() < (curM >= 1 && curM < 5 ? 0.24 : 0.14)) {
                    setLiege(v, bestConfed, y, 'confed');
                    continue;
                }
                if (best >= 0 && bp > 3.6 * pw[v] && rndPol() <= (feudal(cs[best], y) ? 0.06 : 0.04) * (1 + 1.5 * ((V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5)))
                    setLiege(v, best, y, cs[v] >= 4 && (cs[best] >= 8 || has('manufactory', PPol[best].cap, y))
                        ? 'satellite' : feudal(cs[best], y) ? 'submit' : 'tributary');
            }
            // 4f. 联姻继承与归并：一两块地的小国紧邻十倍于己的强国，久之或因联姻承袭、或被和平归并（不经战事）
            const full = overfull(); // 国家多于目标（中世纪割据之后）：近代的兼并与联姻承袭更频繁，小国更难自存
            let merging = curY < convStart || full;
            for (const v of alivePs) {
                const V = PPol[v], nat = cs[v] >= 7 && merging;
                if (V.died !== null || V.rebel || V.n === 0 || V.n > (full || nat ? 4 : 2) || V.liege >= 0 || V.vas.at(-2) === y || cs[v] < 4 || y - V.born < 40 || rndPol() > (full ? 0.1 : nat ? 0.07 : 0.04))
                    continue; /* 前近代：同族小邦渐次并入近代国家 */
                if (hasSubjectsPol(v))
                    continue;
                let best = -1, bp = 0;
                for (const r of ownedRegions(v)) {
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const o = owner[RPol.nbr[k]];
                        if (o < 0 || o === v || PPol[o].rebel || PPol[o].died !== null || PPol[o].liege >= 0)
                            continue;
                        if (pw[o] > bp) {
                            bp = pw[o];
                            best = o;
                        }
                    }
                }
                if (best < 0 || bp < (nat && PPol[best].civ === V.civ ? 3.5 : full ? 5 : 10) * pw[v] || (V.n > (full ? 4 : 2) && !(nat && PPol[best].civ === V.civ)))
                    continue;
                if (V.n > PPol[best].n || V.n > Math.max(2, Math.floor(PPol[best].n * 0.4)) || (PPol[best].admFill || 0) >= 0.96 || peacefulRecv.has(best) || peacefulRecv.has(v))
                    continue;
                peacefulRecv.add(best);
                inheritOwned(v, best, y);
                kill(v, y, best, 'integrate');
                merging = consolidate();
                ev(y, 'union', { p: best, q: v, r: PPol[best].cap });
            }
            if ((y / TICK) % 2 === 0) {
                imperialAbsorb(y, pw, cs);
                apoikiaStep(y, cs);
            }
            // 4b. 行政建制：古典时代起初置行省；新占领土地军管后设制；王朝衰弱时远省割据
            enforceProvinces(y);
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                if (!q.org && cs[p] >= 5 && q.n >= 3 && !nomadAt(q, y) && !looseAt(q, y))
                    (organize as any)(p, y); // 游牧政权不设行省：各部各领其地
                else if (isConfederationPolity(q) && q.n >= 5 && ((q.admFill || 0) > 0.48 || q.n >= 6) && (y / TICK) % 2 === 0 && rndPol() < 0.62 && devolveConfedMembers(p, y, reach[p]))
                    continue; // 神罗式邦联主动拆出外围诸侯成员
                else if (cs[p] >= 4 && q.n >= 8 && !(isNW(q.cap) && typeOfCult(q.civ) === 'new-world') && (y / TICK) % 2 === 0 && ((q.admFill || 0) > 0.78 || (ptype[p] !== 'pastoral' && !modP[p] && steppeN[p] >= 2) || q.n >= 9) && rndPol() < 0.48 && establishFrontierProtectorate(p, y, reach[p], ptype[p] === 'pastoral', steppeN[p], !!modP[p]))
                    continue; // 古典时代起大型国家向远疆/绕海走廊/跨海飞地/草原/地广人稀处主动建置都护府、独立总督区、边疆伯爵领
                else if (q.org && q.n >= 6 && (q.admFill || 0) > 1.02 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rndPol() < Math.min(0.55, 0.34 * ((q.admFill || 0) - 0.96)) * (1 + 0.65 * (q.jungleNow || 0)) * (1 - 0.35 * impB(p)) * (['county', 'exam', 'diwan', 'roman'].includes(q.charter?.id || '') ? 0.65 : 1))
                    secedeProvince(p, y, reach[p] * 0.45); // 鞭长莫及：最远的省份自立（湿热密林多流域区离心倾向更强）
                else if (q.org && q.coh < 0.35 && q.n >= 6 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rndPol() < 0.12 * eraOfPolRun(cs[p])!.split*q.charter.split * (1 - 0.8 * impB(p)) * (1 + 1.2 * ((q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5) + 0.75 * (q.jungleNow || 0)) * (['rank', 'iqta'].includes(q.charter?.id || '') && lost[p] >= 2 ? 1.5 : 1))
                    secedeProvince(p, y, reach[p]);
            }
            incorporatePockets(y, cap);
            resolveExclaves(y);
            resolveEnclavedStates(y, false);
            if ((y / TICK) % 2 === 0) {
                resolveSnakeCorridors(y, false);
                pruneDetachedConfedMembers(y, false);
            }
            syncNewPolities();
            if ((y / TICK) % 2 === 0)
                seaStep(y, pw, cs);
            convergeStep(y, pw, cs);
            syncNewPolities();
            admin(y);
            if (worksSim && worksSim.enabled && y % 20 === 0) {
                worksSim.step(y, { owner, alivePs, cs, sg, ptype, has, ev, bigCity, popOf: (r: number) => human.total(r), TICK: 20, nomadAt, looseAt });
            }
            unrestStep(y, alivePs, cs, cap, reach);
            colonize(y, alivePs, cs);
            nwTrim(y);
            separateFragments(y);
            enforceProvinces(y);
            if ((y / TICK) % 2 === 0) {
                const a = new Uint8Array(nR + 1);
                for (let r = 1; r <= nR; r++)
                    a[r] = Math.min(255, Math.round(unrest[r] * 255));
                unrestSamples.push(y, a);
            }
            // 5. 复国：同文明的政权夺回已亡之国四分之三以上的核心
            // 可复之国（亡于 60–600 年前、曾为大国、留有核心故地）按文明分组，组内保持原顺序；这些条件在本轮内不变，逐国比对时不必再扫全部政权
            if ((y / TICK) % 5 === 0) {
                const lost = new Map();
                for (const X of PPol) {
                    if (X.died === null || X.restored || X.peakN < NAMEBIG || y - X.died < 60 || y - X.died > 600 || !X.coreAtDeath || X.coreAtDeath.length < 4)
                        continue;
                    let l = lost.get(X.civ);
                    if (!l)
                        lost.set(X.civ, l = []);
                    l.push(X);
                }
                if (lost.size)
                    for (const p of alivePs) {
                        const q = PPol[p];
                        if (q.died !== null || q.restoreOf !== undefined || q.rebel)
                            continue;
                        const cand = lost.get(q.civ);
                        if (!cand)
                            continue;
                        for (const X of cand) {
                            if (X.died >= q.born || X.restored || X.lin === q.lin || q.n < X.coreAtDeath.length)
                                continue;
                            let own = 0;
                            for (const r of X.coreAtDeath)
                                if (owner[r] === p)
                                    own++;
                            if (own >= 0.75 * X.coreAtDeath.length && linkRestoration(PPol, p, X.id, y, owner, 0.75)) {
                                q.coh = Math.min(1.2, q.coh + 0.3);
                                ev(y, 'restore', { p, q: X.id, r: q.cap });
                                if (X.crownS !== undefined && q.crown === undefined && q.liege < 0 && !crownOf.has(X.crownS) && crownOf.size < EMPMAX)
                                    crown(p, y, 'restore', X.id, X.crownS); // 复国：重奉故国的帝统
                                break;
                            }
                        }
                    }
            }
            // 5b. 法统随土地：据有一个已绝国统的大半核心故地、并定都其中的政权，承继这一法统——国统不认国号与血统，认的是这片土地与都城
            //     （秦、汉、魏、晋、隋、唐一脉相承；墨洛温、加洛林、卡佩相继统治法兰克之地；正统、倭马亚、阿拔斯相继为哈里发）
            if ((y / TICK) % 5 === 0) {
                const linAlive = new Set<number>();
                for (const q of currentPolities) {
                    if (q.died === null && q.n > 0 && !q.rebel)
                        linAlive.add(q.lin);
                }
                const coreN = new Map();
                for (let r = 1; r <= nR; r++) {
                    const L = coreLin[r];
                    if (L >= 0)
                        coreN.set(L, (coreN.get(L) || 0) + 1);
                }
                for (const p of alivePs) {
                    const q = PPol[p];
                    if (q.died !== null || q.rebel || q.n < 3 || q.liege >= 0)
                        continue;
                    const L = coreLin[q.cap];
                    if (L < 0 || L === q.lin || linAlive.has(L))
                        continue;
                    const total = coreN.get(L) || 0;
                    if (total < 4)
                        continue;
                    let held = 0;
                    for (const r of q.heldRegions)
                        if (coreLin[r] === L && owner[r] === p)
                            held++;
                    if (held < 0.5 * total)
                        continue;
                    let last = -1;
                    for (const X of PPol)
                        if (X.lin === L && X.died !== null && (last < 0 || X.died > PPol[last].died))
                            last = X.id;
                    // 故国核心须构成新政权版图的实质主体（>= 25% 疆域），或故国曾为天下大帝国且仍据足够核心，
                    // 避免巨型外域帝国只因占领角落弹丸小国就被错嫁进小国的国统传承。
                    const majorPredecessor = last >= 0 && PPol[last].peakN >= EMPN && held >= Math.max(6, Math.floor(q.n * 0.15));
                    if (held < Math.max(4, Math.floor(q.n * 0.25)) && !majorPredecessor)
                        continue;
                    // 只有承继者本身（及其后继）转入这一法统；它此前的世系仍是自己的国统，不与旧法统的历代交错在一起
                    const old = q.lin;
                    for (const X of PPol) {
                        if (X.died === null && X.lin === old)
                            X.lin = L;
                        if (X.claimLin === old)
                            X.claimLin = L;
                    }
                    for (let r = 1; r <= nR; r++) {
                        if (coreLin[r] === old)
                            coreLin[r] = L;
                        if (memLin[r] === old)
                            memLin[r] = L;
                    }
                    q.mandateOf = last;
                    q.mandateYear = y;
                    linAlive.add(L);
                    q.coh = Math.min(1.2, q.coh + 0.1);
                    if (last >= 0)
                        ev(y, 'mandate', { p, q: last, r: q.cap });
                }
            }
            // 6. 统一：城邦时代的政权吞并多座城邦，建立王国
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.unified || !q.cityBorn)
                    continue;
                if (q.n >= 4 && cs[p] >= 4) {
                    q.unified = true;
                    ev(y, 'unify', { p, r: q.cap, n: q.n });
                }
            }
            // 6b. 帝统：本文化圈首屈一指的大国称帝（同一文化圈一个、全世界至多 EMPMAX 个）；公国晋为王国
            crownStep(y, alivePs, cs);
            // 6c. 古典时代的大一统：一国据有本文明圈（同一文化库、同一大陆）六成以上的国土
            if ((y / TICK) % 5 === 0) {
                const tot = new Map(), top = new Map();
                for (const p of alivePs) {
                    const q = PPol[p];
                    if (q.died !== null || q.rebel || !q.n)
                        continue;
                    const s0 = sph[p];
                    if (s0 === -1 || s0 === undefined)
                        continue;
                    tot.set(s0, (tot.get(s0) || 0) + q.n);
                    const t0 = top.get(s0);
                    if (t0 === undefined || q.n > PPol[t0].n)
                        top.set(s0, p);
                }
                for (const [s0, p] of top) {
                    const q = PPol[p];
                    if (cs[p] !== 5 || q.hegemon !== undefined || q.n < 2 * KINGN || q.n < 0.6 * tot.get(s0))
                        continue;
                    q.hegemon = y;
                    q.coh = Math.min(1.2, q.coh + 0.15);
                    ev(y, 'hegemony', { p, r: q.cap, n: q.n, sc: sphereCivs(q) });
                }
            }
            // 7. 规模采样（单国视角用）
            if ((y / TICK) % 5 === 0)
                for (const q of currentPolities)
                    if (q.died === null && q.n > 0)
                        q.ext.push(y, q.n);
            enforceProvinces(y);
            // 目标必须确由本轮战斗占领且此时仍在手；建立独立教国不改变人口。
            for (const w of holyWars.settle({ year: y, owner })) {
                if (!countrySlots()) {
                    ev(y, 'holyWarConquest', { p: w.attacker, q: w.defender, r: w.target, f: w.religion, war: w.id });
                    continue;
                }
                const prevO = owner[w.target];
                const p = newPolity(y, w.target, [{ id: w.attacker, kind: 'holyWar' }], rulingCultureAtPol(PPol[w.attacker], y));
                PPol[p].theo = y;
                PPol[p].theoRel = w.religion;
                PPol[p].stateRel = w.religion;
                setOwner(w.target, p, y);
                if (prevO >= 0 && prevO !== p && PPol[prevO].died === null) {
                    if (PPol[prevO].n === 0)
                        (kill as (id: number, year: number, by: number) => void)(prevO, y, p);
                    else if (PPol[prevO].cap === w.target)
                        moveCapital(prevO, y, 'sack');
                }
                w.createdPolity = p;
                const campaign = military.campaignById(w.campaignId);
                if (campaign)
                    military.setControl(campaign, p, 'holy-state');
                ev(y, 'holyWarWon', { p, q: w.defender, r: w.target, f: w.religion, war: w.id });
            }
            emitWarEnds();
            // 只剩无城无人的荒地（城邑都已失去或湮废）的政权无以为继：残余荒地复归部族，政权就此消亡（荒地无人可攻，否则会永远留着“一块荒地之国”）
            if ((y / TICK) % 2 === 0) {
                for (const q of currentPolities) {
                    if (q.died !== null || q.rebel || !q.n) continue;
                    const regs = ownedRegions(q.id);
                    if (viableTerritory(regs, y, !!looseAt(q, y))) continue;
                    releaseTribes(q.id, regs, y);
                    for (const X of currentPolities)
                        if (X.died === null && X.liege === q.id)
                            setLiege(X.id, -1, y, 'free', true);
                }
            }
            // 失去最后一块疆土的政权就此覆亡（割让、分裂、割据、殖民地独立等途径也可能让一国失尽疆土）
            for (const q of currentPolities)
                if (q.died === null && q.n === 0 && !q.rebel && q.born < y)
                    kill(q.id, y, -1);
            // 战争或割据可能改变同年归属；日志取本轮结束后的属主，不再建新堡。
            for (let r = 1; r <= nR; r++)
                fortPopulation[r] = human.total(r);
            fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood, allowBuild: false, refreshOnly: true });
            military.endTick();
            if (partitions.length) reunionStep(y);
            if (y < E) allianceStep(y, alivePs, pw, reach);
            flushShocks(y);
            recordPop(y);
            for (const q of currentPolities) if(q.died===null&&q.n>0&&(q.born===y||q.theo===y||q.settled===y||q.rebelUntil===y||q.rebelSince===y))
                assessGovernment(q.id,y);
            recordAuthorityPol(y);
            trackPolityPop(y);
            if (y < E && (y % 100 === 0 || peoples.changed(y) || y + TICK > E))
                recordHuman(y);
        }
        if (E % PSTEP) {
            stepStage(E);
            recordPop(E);
        } // 最后一轮不足十年：末点就是现在
