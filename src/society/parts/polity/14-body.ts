        // ---------- 思潮与国力：军事思潮决定战场上的优势，治理思潮决定官僚体系的水平；只是加成，人口与疆土仍是根本 ----------
        const IDX: Record<string, number> = {};
        D.IDEAS.forEach((I: { id: string }, k: number) => IDX[I.id] = k);
        const MILW: Record<string, number> = { iron: 1, feudal: 0.5, gunpowder: 1.5, manufactory: 0.5 }, ADMW: Record<string, number> = { bureau: 1, law: 0.5, coin: 0.5, academy: 0.5, print: 0.5 };
        if (opt.magic) ADMW['mageGuild'] = .35;
        const has = (id: string, r: number, y: number) => IDX[id] !== undefined && D.ideaA[IDX[id] * NN + r] <= y;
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
        const ruinYears: any = [...new Set(CPol.cities.map((c: any) => c.ruined).filter((y: any) => Number.isFinite(y) && y >= ys && y <= E))].sort((a: any, b: any) => a - b);
        let ruinCursor = 0;
        const enforceRuinsThrough = (y: any) => { while (ruinCursor < ruinYears.length && ruinYears[ruinCursor] <= y) {
            const t = ruinYears[ruinCursor++];
            enforceProvinces(t, null, (administration as any).seaChanges.get(t));
        } };
        // 同盟在本轮战事与政局尘埃落定之后缔结，下轮起适用。名单按入盟、退盟月份查询。
        const rndA = mulberry32Pol((h.seed | 0) + 31337), alliances: any = [], allyOf = new Map(), recentWar = new Map(), pactEnd = new Map();
        const warKey = (a: number, b: number) => a < b ? a * 65536 + b : b * 65536 + a;
        const allianceOf = (p: any) => alliances[allyOf.get(p)];
        const allied = (a: any, b: any) => allyOf.has(a) && allyOf.get(a) === allyOf.get(b);
        function closeMember(A: any, p: any, y: number) {
            for (const m of A.members)
                if (m !== p)
                    pactEnd.set(warKey(m, p), y);
            A.members.delete(p);
            allyOf.delete(p);
            A.roster.findLast((x: any) => x[0] === p)[2] = y;
        }
        function endAlliance(A: any, y: any, why: any) {
            const [p, q] = A.members;
            for (const m of A.members)
                closeMember(A, m, y);
            A.to = y;
            ev(y, 'allianceEnd', { p, q, a: A.id, why, r: PPol[p].cap });
        }
        function signAlliance(a: any, b: any, against: any, y: any) {
            const A = { id: alliances.length, from: y, to: null, against, members: new Set([a, b]), roster: [[a, y, null], [b, y, null]], founders: [a, b] };
            alliances.push(A);
            allyOf.set(a, A.id);
            allyOf.set(b, A.id);
            ev(y, 'alliance', { p: a, q: b, a: A.id, against, r: PPol[a].cap });
        }
        function allianceStep(y: any, alivePs: any, pw: any, reach: any) {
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
                if (!best || rndA() > .16 * best.sc)
                    continue;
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
        function allyForces(me: any, foe: any, b: any, attacking: any, stageOf: any, startOwner: any) {
            const out: any = [], A = allianceOf(me);
            if (!A || foe < 0 || (attacking && foe !== A.against))
                return out;
            for (const a of A.members) {
                if (a === me || PPol[a].died !== null || !PPol[a].n || PPol[a].liege >= 0 || a === topLiege(foe))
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
        const reportEvery = TICK * Math.max(1, Math.ceil((E - ys) / (60 * TICK)));
        let bestPriority = new Float64Array(), bestA = new Int32Array(), bestB = new Int32Array();
        for (let y = ys; y <= E; y += TICK) {
            currentPolities = currentPolities.filter(q => q.died === null);
            if (opt.progress && (y - ys) % reportEvery === 0) {
                opt.progress(`历史 · 列国演变（第 ${y} / ${E} 年）`, 0.968 + 0.003 * (y - ys) / Math.max(1, E - ys));
            }
            curY = y;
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
                    govK[r] = k * (1 + peoples.strength(p));
                }
            }
            stepHuman(y);
            stepCR(y, 0);
            const fortPopulation = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++)
                fortPopulation[r] = human.total(r);
            fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood });
            military.beginTick({ year: y, food: lastFood, owner, forts: fortManager.forts });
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
                if (!(tp === 'pastoral' && RPol.pasture[r] >= .35) && !cityIn[r].some((i: any) => alivePol(CPol.cities[i], y)))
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
                    const roll = rndFound() / (isNW(r) ? .3 : 1), cityAge = sg[r] === 3;
                    if (roll >= (cityAge ? .14 : .08))
                        continue; // 城邦时代：城邦林立
                    let near = false;
                    for (let j = RPol.off[r]; j < RPol.off[r + 1]; j++) {
                        const b = RPol.nbr[j];
                        if (!RPol.edges[RPol.eid[j]].sea && owner[b] >= 0 && PPol[owner[b]].n > 3) {
                            near = true;
                            break;
                        }
                    }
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
                formLoose(y, false);
            looseRise(y);
            // 2. 国力
            const alivePs = [];
            for (const q of currentPolities)
                if (q.died === null && q.n > 0)
                    alivePs.push(q.id);
            const pw = new Float64Array(PPol.length), cs = new Int8Array(PPol.length), reach = new Float64Array(PPol.length), cap = new Float64Array(PPol.length), ptype = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] >= 0)
                    pw[owner[r]] += v[r];
            for (const p of alivePs) {
                const q = PPol[p];
                cs[p] = Math.max(2, sg[q.cap]);
                {
                    const tc = typeOfCult(q.civ);
                    ptype[p] = (nomadAt as any)(q) ? 'pastoral' : tc === 'pastoral' ? 'agrarian' : tc;
                } /* 只有仍在游牧的政权才算游牧；定居（含生来定居）的草原文明国家按农耕国家推演 */
                pw[p] = Math.max(0.05, pw[p]) * (0.35 + q.coh);
                const nomadEdge = ptype[p] === 'pastoral' ? Math.max(0, Math.min(1, (7 - cs[p]) / 2)) : 0; // 骑射之利随时代消退，近代早期不再
                if (ptype[p] === 'pastoral')
                    pw[p] *= 1 + 0.8 * nomadEdge; // 全民皆兵：牧民人口虽少，控弦之士多
                reach[p] = REACH[cs[p]] * geographicScale * (1 + 0.6 * nomadEdge) * (0.8 + 0.3 * q.coh);
                cap[p] = Math.max(1, regionsPerCountry * .85, CAP[cs[p]] * scale * geographicScale * geographicScale * (1 + 0.4 * nomadEdge));
                {
                    const X: any = eraOfPolRun(cs[p]);
                    reach[p] *= X.reach;
                    cap[p] *= X.cap;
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
                if (L >= 0 && PPol[L].died === null)
                    pw[L] += 0.25 * pw[p];
            } // 附庸纳贡
            const realm = new Int32Array(PPol.length).fill(-1);
            for (const p of alivePs)
                realm[p] = topLiege(p);
            const sph = [];
            for (const p of alivePs)
                sph[p] = sphereOf(PPol[p]);
            const modP = new Uint8Array(PPol.length);
            for (const p of alivePs)
                modP[p] = cs[p] >= 7 || has('gunpowder', PPol[p].cap, y) ? 1 : 0; // 近代：火器与常备军，可以实控草原
            // 地形：平原之国管得更远、更大，山地之国规模受限
            {
                const sum = new Float64Array(PPol.length), cnt = new Float64Array(PPol.length);
                for (let r = 1; r <= nR; r++) {
                    const o = owner[r];
                    if (o >= 0) {
                        sum[o] += rug[r];
                        cnt[o]++;
                    }
                }
                for (const p of alivePs) {
                    const q = PPol[p];
                    q.rugNow = (sum[p] + 2 * rug[q.cap]) / (cnt[p] + 2);
                    if (looseAt(q, y))
                        continue;
                    const m = q.rugNow - 0.5;
                    cap[p] *= 1 - 1.2 * m;
                    reach[p] *= 1 - 0.8 * m;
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
                    admLoad[p] += 1 + x * x;
                }
                for (const p of alivePs) {
                    const q = PPol[p];
                    q.admFill = 0;
                    if (q.rebel || looseAt(q, y) || !(admLoad[p] > 0))
                        continue;
                    const share = ADM_SHARE[clampPol(cs[p], 2, 8)] * admShareK * (q.horde !== undefined || ptype[p] === 'pastoral' ? 1.6 : 1) * (polStyle(q) === 'bureaucratic' ? 1.15 : 1) * (1 + 0.05 * Math.min(4, adm[p]))
                        * (v2 ? craftOf(q) * (imperial.has(p) ? 1.35 : 1) * (polStyle(q) === 'bureaucratic' ? 1.15 : 1) : 1);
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
                    const key = q.rebel ? 'levy' : G.Military.systemFor({ ideas: (id: any) => has(id, c, y), stage: cs[p], pastoral: ptype[p] === 'pastoral', style: polStyle(q) });
                    const L = q.msys || (q.msys = []);
                    if (!L.length || L[L.length - 1][1] !== key)
                        L.push([y, key]);
                    list.push({ p, sys: key, stage: cs[p], cap: c, horse: has('horse', c, y), siege: has('siegecraft', c, y) });
                }
                military.deploy(list);
            }
            const gf = 0;
            const presentOf = (p: any) => RPol.country[PPol[p].cap];
            // 圣战只选择战争目标，动员、粮食和胜负全部由统一军事账本结算。
            const emitWarEnds = () => { for (const w of holyWars.drain())
                if (w.status === 'failed')
                    ev(y, 'holyWarFail', { p: w.attacker, q: w.defender, r: w.target, f: w.religion, war: w.id, reason: w.reason }); };
            holyWars.advance({ year: y, owner, alive: (p: any) => !!PPol[p] && PPol[p].died === null && PPol[p].n > 0 });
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
            const estimate = (r: any) => strength[r] >= 0 ? strength[r] : (strength[r] = military.frontierStrength(r));
            const localOdds = (a: any, b: any, guards: any, days: any) => (estimate(a) + 1) / (estimate(b) + guards + 1) / (1 + days / 30);
            // 每轮 bestN 从零开始，仅其标记的前缀有效。
            const KB = 8, nP = PPol.length, slots = nP * KB;
            const pw7 = new Float64Array(nP), bestN = new Uint8Array(nP);
            if (bestPriority.length < slots) {
                bestPriority = new Float64Array(slots * 2);
                bestA = new Int32Array(slots * 2);
                bestB = new Int32Array(slots * 2);
            }
            const attackFactor = new Float64Array(nR + 1), defenseFactor = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++) {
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
            const fleetOf = (p: any) => p < 0 || !coastN[p] ? 0 : Math.min(600, Math.round(coastPop[p] * (0.12 + marOf[p]) * 0.0005 * (0.6 + 0.08 * cs[p]))); // 可出海作战的船只
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || startOwner[a] !== p)
                    continue;
                for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                    const b = RPol.nbr[kk], sea = eSea[kk];
                    const q = owner[b];
                    if (q === p || startOwner[b] !== q || RPol.weight[b] <= 0 || sg[b] < 1)
                        continue;
                    if (sea && (q < 0 || PPol[q].rebel || PPol[p].rebel || marOf[p] < 0.25 || RPol.edges[RPol.eid[kk]].km > seaReach[p]))
                        continue; // 渡海作战：须有舰队、在航程以内，只打有主之地（无主的海岛另由拓殖收入版图）
                    if (q < 0 && nwBlock(p, b, y))
                        continue; // 新大陆的无主之地：本土政权扩张有限，殖民者只能从据点逐步推进
                    if (PPol[p].rebel ? q !== PPol[p].target : (q >= 0 && PPol[q].rebel && PPol[q].target !== p))
                        continue; // 起义军只与朝廷交战
                    if (PPol[p].rebel && PPol[p].rebelGoal === 'independence' && q >= 0 && b === PPol[q].cap)
                        continue; // 独立派争取地方自治，不攻击母国都城。
                    if (q >= 0 && realm[p] === realm[q] && realm[p] >= 0)
                        continue; // 宗主与附庸、同一宗主的附庸之间互不攻伐
                    if (q >= 0 && allied(p, q))
                        continue; // 盟国互不攻伐
                    const cb = PPol[p].colBase, lcB = RPol.landComp[b], dk = cb && cb.has(lcB) && RPol.landComp[capOf[p]] !== lcB ? Math.min(kmBetween(capOf[p], b), kmBetween(cb.get(lcB), b)) : kmBetween(capOf[p], b); // 海外殖民地：从殖民据点向内陆投送
                    let att = pw7[p] * Math.exp(-dk / reach[p]) * (sea ? 0.4 + 0.5 * Math.min(1, marOf[p]) : 1); // 渡海登陆：海上力量越强越善于跨海投送
                    if (cs[p] >= 7 && isNW(b) && !isNW(capOf[p]))
                        att *= 1 + 0.5 * Math.max(0, cs[p] - (q >= 0 ? cs[q] : sg[b])); // 殖民者的技术优势
                    if (PPol[p].rebel) {
                        att *= 0.95 + Math.max(0, 0.5 - PPol[q].coh) * 2;
                        if (PPol[p].rtype === 'peasant')
                            att *= 1 + 0.8 * Math.exp(-kmBetween(b, capOf[q]) / 700);
                    } // 朝廷越虚弱越难挡；农民军向都城推进
                    else if (q >= 0 && PPol[q].rebel)
                        att *= 0.6 + PPol[p].coh;
                    const jointAttack = q >= 0 && allianceOf(p)?.against === q;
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
                        const f = PPol[p].admFill || 0;
                        if (f > 0.75)
                            att *= f < 1 ? 1 - 1.6 * (f - 0.75) : 0.6 * Math.exp(-3 * (f - 1));
                        else if (PPol[p].n >= cap[p])
                            att *= 0.35;
                    } // 行政容量将满：再打下来的地也管不住
                    att *= 1 - 0.9 * (rug[b] - 0.5); // 兵锋先向平原：平原一马平川，山地易守难攻、得之难治
                    if (!PPol[p].rebel && !looseAt(PPol[p], y)) {
                        const X: any = eraOfPolRun(cs[p]);
                        if (q < 0 || looseAt(PPol[q], y))
                            att *= X.wild; // 向蛮荒拓展：城邦与王国把部族之地、无主之地收入版图
                        else if (!PPol[q].rebel && PPol[q].civ === PPol[p].civ && !imperial.has(q))
                            att *= X.kin; // 同族诸邦的统一：王国统一诸城，前近代统一同族诸侯
                        if (imperial.has(p) && !imperial.has(q))
                            att *= 1 + 0.5 * impB(p);
                    } // 帝国兵威
                    if (ptype[p] !== 'pastoral' && !modP[p] && isSteppe(b))
                        att *= 0.5; // 前近代的农耕国家深入草原：补给难继，牧民远遁
                    if (!modP[p] && !looseAt(PPol[p], y) && RPol.frontier[b] >= 0.5 && (q < 0 || looseAt(PPol[q], y)))
                        att *= 0.55; // 密林、荒漠、冻原上的部族之地：前近代的国家难以征服
                    if (PPol[p].horde !== undefined && q >= 0 && ptype[q] !== 'pastoral')
                        att *= 1.3; // 大汗南下
                    {
                        const mg = mil[p] - (q >= 0 ? mil[q] : milAt(b, y));
                        att *= clampPol(Math.pow(1.18, mg), 0.65, 1.6);
                    } // 军事思潮的差距：有优势，但不决定胜负
                    if (q >= 0 && PPol[q].theo !== undefined && rel[capOf[p]] >= 0 && rel[capOf[p]] === rel[PPol[q].cap] && !PPol[p].rebel)
                        att *= 0.4; // 同信仰的国家不愿攻打本教的教国
                    const bid = bids.get(p);
                    if (bid) att *= bid.land.has(b) ? 1.85 + .4 * PPol[p].coh : .68;
                    if (PPol[p].claimLin >= 0 && coreLin[b] === PPol[p].claimLin && y < PPol[p].claimUntil)
                        att *= 1.5; // 法统宣称
                    if (coreLin[b] === PPol[p].lin)
                        att *= 1.4; // 收复故土
                    if (q >= 0 && cs[p] === 5 && !PPol[p].rebel && sph[p] !== undefined && sph[p] === sph[q] && PPol[p].n >= PPol[q].n && (PPol[p].admFill || 0) < 0.8)
                        att *= 1.3; // 古典时代：同一文明圈的强国志在一统
                    if (gf > 0) {
                        const kp = presentOf(p);
                        if (kp >= 0)
                            att *= RPol.country[b] === kp ? 1 + gf : 1 - 0.6 * gf;
                    }
                    let def;
                    if (q >= 0) {
                        const dq = kmBetween(capOf[q], b);
                        def = pw7[q] * Math.exp(-dq / reach[q]) * (1 + 0.25 * eRough[kk]) * (coreLin[b] === PPol[q].lin ? 1.3 : 1) * (sea ? 1 + 0.5 * Math.min(1, marOf[q]) : 1);
                        if (PPol[q].liege >= 0 && realm[q] >= 0 && PPol[realm[q]].died === null) {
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
                    att *= attackFactor[a];
                    def *= defenseFactor[b];
                    const guards = fortManager.effect(b, RPol.eid[kk]);
                    if (guards)
                        def *= 1 + 20 * guards / Math.max(1, human.total(b));
                    const routeDays = G.HumanAnchors.travelDays(RPol.edges[RPol.eid[kk]], null, null);
                    const support = localOdds(a, b, guards, routeDays);
                    const holy = holyWars.goal(p, a, b, q);
                    const committed = holy || PPol[p].rebel || coreLin[b] === PPol[p].lin || bid?.land.has(b);
                    // 惨败后若局势未改，先休整一轮。收复故土、起义和已有明确目标的战争仍可冒险。
                    const setback = lastSetbacks.get(p * (nR + 1) + b);
                    if (!committed && !jointAttack && q >= 0 && (support < .15 || (setback?.foe === q && support < Math.max(1, setback.support * 1.5))))
                        continue;
                    const ratio = att / Math.max(1e-6, def), base = p * KB;
                    let n = bestN[p];
                    const priority = ratio * (holy ? 1.5 : 1) * Math.sqrt(clampPol(support, .1, 4)) / (1 + routeDays / 30);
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
            const flipped = new Uint8Array(nR + 1), lost = new Float64Array(PPol.length), won = new Float64Array(PPol.length), migr = new Map(), lostBy = new Map();
            alivePs.sort((x, z) => pw[z] - pw[x] || x - z);
            for (const p of alivePs) {
                const q0 = PPol[p];
                if (q0.died !== null || !bestN[p])
                    continue;
                if (!q0.rebel && q0.horde === undefined && !imperial.has(p) && rndPol() > (0.25 + 0.25 * q0.coh) * (eraOfPolRun(cs[p]) as any).att)
                    continue;
                {
                    const f = q0.rebel ? 0 : (q0.admFill || 0);
                    if (f > 0.85 && rndPol() > Math.exp(-4 * (f - 0.85)))
                        continue;
                } // 行政容量将满：朝廷无意、也无力再开边
                const tries = 1 + Math.floor(Math.sqrt(q0.n) / 2) + (q0.horde !== undefined ? 2 : 0) + (imperial.has(p) ? ((q0.admFill || 0) < 0.85 ? 4 : 1) : 0); // 大汗：连年南下
                for (let t = 0, done = 0; t < bestN[p] && done < tries; t++) {
                    const b = bestB[p * KB + t];
                    if (flipped[b] || owner[b] === p)
                        continue;
                    const q = owner[b];
                    const source = bestA[p * KB + t];
                    if (owner[source] !== p || q0.born >= y || startOwner[b] !== q || (q >= 0 && (PPol[q].born >= y || PPol[q].died !== null || topLiege(p) === topLiege(q))))
                        continue;
                    let edge = -1;
                    for (let k = RPol.off[source]; k < RPol.off[source + 1]; k++)
                        if (RPol.nbr[k] === b) {
                            edge = RPol.eid[k];
                            break;
                        }
                    const candidate = bigCity(b, y), ci = candidate >= 0 && alivePol(CPol.cities[candidate], y - TICK) ? candidate : -1;
                    const holy = holyWars.objective(p, source, b, q), objective = holy ? 'holy-war' : coreLin[b] === q0.lin ? 'homeland' : ci >= 0 ? 'city' : 'border';
                    const cpop = ci >= 0 ? popAtPol(ci, y) : 0, isCap = q >= 0 && PPol[q].cap === b;
                    const city = ci >= 0 ? { i: ci, pop: cpop, capital: isCap, walls: sg[b] >= 3 && (cpop >= 3000 || isCap) } : null;
                    const stageOf = (a: any) => Math.max(2, sg[PPol[a].cap]), allies = { attacker: q0.rebel ? [] : allyForces(p, q, b, true, stageOf, startOwner), defender: q >= 0 && !PPol[q].rebel ? allyForces(q, p, b, false, stageOf, startOwner) : [] };
                    // 本轮此前的攻守可能已征走同一地区的人。按尚可调动的实数复核，不能把同一批兵算给几支队伍。
                    const available = military.frontierStrength(source) + allies.attacker.reduce((n: any, a: any) => n + military.frontierStrength(a.source), 0);
                    if (available < 1 || (!holy && !q0.rebel && q >= 0 && available < .2 * military.frontierStrength(b)))
                        continue;
                    done++;
                    const seaEdge = edge >= 0 && RPol.edges[edge].sea, naval = seaEdge ? { attacker: { mar: marOf[p], ships: fleetOf(p) }, defender: { mar: q >= 0 ? marOf[q] : 0, ships: fleetOf(q) } } : undefined;
                    const campaign = military.resolve({ year: y, attacker: p, defender: q, source, target: b, edge, naval, contest: opt.magic?.contest, cede: q >= 0 && !isCap && !holy && !q0.rebel && !PPol[q].rebel && pw[p] >= 3 * pw[q], stage: cs[p], defenderStage: q >= 0 ? cs[q] : sg[b], cohesion: q0.coh, defenderCohesion: q >= 0 ? PPol[q].coh : .6, objective, religion: holy ? holy.religion : undefined, city, allies });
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
                                const support = localOdds(source, b, fortManager.effect(b, edge), G.HumanAnchors.travelDays(RPol.edges[edge], null, null));
                                setbacks.set(p * (nR + 1) + b, { foe: q, support });
                            }
                        }
                    }
                    holyWars.battle(campaign);
                    if (campaign.status !== 'won')
                        continue;
                    if (q >= 0 && !PPol[q].rebel && !q0.rebel && ptype[p] !== 'pastoral' && !modP[p] && ptype[q] === 'pastoral' && PPol[q].horde === undefined && q0.liege < 0 && PPol[q].liege < 0 && rndPol() < 0.75) { // 前近代：击败游牧政权多半只令其称臣纳贡，册封为藩，不能直辖
                        if (!holy && !currentPolities.some(X => X.died === null && X.liege === q)) {
                            flipped[b] = 1;
                            setLiege(q, p, y, 'tributary');
                            military.setControl(campaign, q, 'tributary');
                            continue;
                        }
                    }
                    if (q >= 0 && !PPol[q].rebel && !q0.rebel && feudal(cs[p], y) && q0.liege < 0 && PPol[q].liege < 0 && !PPol[q].vasOf && PPol[q].n <= Math.max(4, 0.5 * q0.n) && rndPol() < 0.6 * (({ feudal: 1.3, bureaucratic: 0.6 } as any)[polStyle(q0)] || 1) * (1 + 2 * (rug[b] - 0.5))) { // 山地诸侯据险，多半收为附庸 // 封建时代：不吞并，收为附庸
                        if (!holy && !currentPolities.some(X => X.died === null && X.liege === q)) {
                            flipped[b] = 1;
                            setLiege(q, p, y, 'submit');
                            military.setControl(campaign, q, 'vassal');
                            continue;
                        }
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
                                const inherited = [];
                                for (let r = 1; r <= nR; r++)
                                    if (owner[r] === q)
                                        inherited.push(r);
                                inheritRegions(inherited.map(r => [r, p]), y);
                                for (const r of inherited) {
                                    flipped[r] = 1;
                                    if (PPol[p].civ !== cult[r] && rndC() < 0.25 * pastureFit(r))
                                        setCult(r, PPol[p].civ, y);
                                }
                                ev(y, 'nomad', { p, q, r: b, city });
                                kill(q, y, p, 'nomadic');
                                if (PPol[q].org && !PPol[p].org)
                                    PPol[p].org = y;
                                if (rndPol() < 0.6) {
                                    PPol[p].cap = b;
                                    PPol[p].caps.push({ year: y, city, r: b });
                                    PPol[p].lastCapMove = y;
                                    if (PPol[p].settled === undefined && Q.peakN >= 6) {
                                        PPol[p].settled = y;
                                        PPol[p].settledCiv = cult[b];
                                        if (cult[b] !== -1 && cult[b] !== PPol[p].civ)
                                            PPol[p]._settledRegion = b;
                                        if (RPol.pasture[b] < 0.3)
                                            PPol[p].leftSteppe = true;
                                    }
                                } /* 入主并定都旧都：改行定居王朝 */
                            }
                            else if (imperial.has(p) && consolidate() && (PPol[p].admFill || 0) < 0.9 && !Q.rebel && Q.liege < 0 && Q.n > 0 && Q.n <= Math.max(6, 0.3 * PPol[p].n) && !currentPolities.some(X => X.died === null && X.liege === q)) { // 帝国攻破一国都城：举国并入版图，设为行省
                                const taken = [];
                                for (let r = 1; r <= nR; r++)
                                    if (owner[r] === q)
                                        taken.push(r);
                                inheritRegions(taken.map(r => [r, p]), y);
                                for (const r of taken)
                                    flipped[r] = 1;
                                (kill as any)(q, y, p);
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
                            (kill as any)(q, y, p);
                    }
                }
            }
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
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.n === 0) {
                    if (q.died === null && !q.rebel)
                        (kill as any)(p, y, -1);
                    continue;
                }
                if (q.rebel) {
                    q.coh = 0.75;
                    continue;
                }
                const foreign = foreignN[p];
                const saved = peoples.govern(q,y,lost[p]);
                const over = q.n / cap[p] - 1, age = Math.max(0,y - q.dynStart - saved);
                q.coh += 0.0015 * adm[p] + 0.0035 * adm[p] * Math.max(0, over) - 0.003 * Math.min(4, lag[p]); // 治理思潮使国家稳固、减轻疆域过大之累；落后于时代的思潮则人心浮动
                {
                    const ov = Math.max(0, (q.admFill || 0) - 1);
                    q.coh -= 0.03 * ov + 0.05 * ov * ov;
                } // 超出行政容量：远方的赋税、军令、司法都要层层转手，地方坐大
                const gst = polStyle(q);
                q.coh += (gst === 'bureaucratic' ? 0.0105 * Math.max(0, over) : 0) - (gst === 'tribal' ? 0.003 : 0); // 官僚制较能维系大国；部族制易离散
                const ib = impB(p), mr = (q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5;
                q.coh += 0.016 + 0.01 * ib - 0.004 * mr + (eraOfPolRun(cs[p]) as any).coh - 0.035 * (eraOfPolRun(cs[p]) as any).over * (1 - 0.6 * ib) * (1 + 1.2 * mr) * Math.max(0, over) - (cs[p] >= 7 ? 0.022 : 0.012) * (foreign / q.n) - 0.02 * Math.min(3, lost[p]) + 0.006 * Math.min(3, won[p]) - dynWear(q, age) - 0.01 * rndPol();
                if (q.theo !== undefined)
                    q.coh += 0.006; // 神权：以教统民，较为稳固
                if (ptype[p] !== 'pastoral' && !modP[p])
                    q.coh -= 0.03 * steppeN[p] / q.n; // 直辖草原诸部：叛服无常，耗费甚巨
                q.coh = clampPol(q.coh, 0, 1.2);
                if (q.horde !== undefined)
                    q.coh = Math.max(q.coh, 0.75); // 大汗在世：诸部慑服
                if (q.peakN >= NAMEBIG) { // 中衰：凝聚力跌落时记下衰落的缘由（王朝老去、疆域过广、兵败、异族离心、落后于时代）
                    if (q.coh < 0.3 && !q.decayed && y - q.born >= 60 && y - (q.lastDecay || -1e9) >= 100) {
                        q.decayed = true;
                        q.lastDecay = y;
                        const why = age > 0.7 * (q.mandate || 165) ? 'age' : over > 0.3 ? 'over' : lost[p] >= 2 ? 'war' : foreign / q.n > 0.4 ? 'foreign' : lag[p] >= 2 ? 'lag' : 'court';
                        ev(y, 'decay', { p, why, r: q.cap });
                    }
                    else if (q.coh > 0.65)
                        q.decayed = false;
                }
                // 古典秩序的崩解：都城一带由古典时代步入中世纪时，大帝国内外交困（豪强坐大、蛮族入侵、瘟疫），凝聚力骤降，多半随之瓦解
                if (q.eraCs !== undefined && q.eraCs <= 5 && cs[p] >= 6 && (q.n >= 0.8 * EMPN || q.crown !== undefined) && !q.antique) {
                    q.antique = y;
                    q.coh = Math.min(q.coh, 0.12 + 0.12 * rndPol());
                    ev(y, 'eraCrisis', { p, r: q.cap, why: crisisWhy(p, steppeN[p] > 0 || rndPol() < 0.35), n: q.n });
                }
                q.eraCs = cs[p];
                if (q.coh < 0.18)
                    crisis(p, y, cap[p], foreign / q.n);
            }
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && y - linOwnSince[r] >= 150)
                    coreLin[r] = PPol[p].lin;
            }
            // 由盛转衰：疆土跌到鼎盛时的六成、三成以下时各记一笔；重新兴盛后再衰可以再记
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.rebel || !q.n || q.peakN < NAMEBIG)
                    continue;
                const lv = q.waneLv || 0;
                if (q.n >= 0.9 * q.peakN) {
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
            reviewCapitals(y, alivePs, ptype);
            reviewTheocracy(y, alivePs, ptype);
            schismStep(y, alivePs);
            heresyStep(y);
            // 4d. 宗藩的维系、脱离与撤藩
            for (const v of alivePs) {
                const V = PPol[v];
                if (V.died !== null || V.liege < 0)
                    continue;
                let L = V.liege;
                if (PPol[L].died !== null) {
                    const succ = PPol[L].children.find((c: any) => c.kind === 'dynasty' && PPol[c.id].died === null);
                    if (succ) {
                        setLiege(v, succ.id, y, 'dynasty', true);
                        L = succ.id;
                    }
                    else {
                        setLiege(v, -1, y, 'free');
                        continue;
                    }
                }
                if (V.n === 0)
                    continue;
                const Lq = PPol[L], csL = Math.max(2, sg[Lq.cap]), late = csL >= 7 || worldEra(y) >= 7 ? 1 : 0, held = y - (V.vasSince || y);
                const mV = (V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5, pFree = (1 + mV) * 0.006 + 0.1 * Math.max(0, 0.4 - Lq.coh) + (V.n > 0.5 * Lq.n ? 0.04 : 0) + (V.n > Lq.n ? 0.3 : 0) + 0.025 * late; /* 附庸比宗主还大：很快脱离 */
                const steppeV = nomadAt(V, y) && !nomadAt(Lq, y) && !modP[L]; // 草原藩属：前近代的农耕宗主无力改土归流
                const lstyle = polStyle(Lq), lateK = lstyle === 'feudal' ? 0.012 : lstyle === 'bureaucratic' ? 0.05 : 0.03; /* 封建宗主（神圣罗马帝国式）很少撤藩，官僚帝国才大举改土归流 */
                const pAnnex = steppeV ? 0 : (1 - 0.8 * mV) * ((overfull() && held >= 60 && V.n <= Lq.n ? 0.03 : 0) + (held >= 120 && Lq.coh > 0.55 && V.n <= 0.35 * Lq.n ? 0.015 + lateK * late : late && held >= 60 && V.n <= Lq.n ? lateK : 0)); /* 集权时代：撤藩直辖；山地附庸据险自保，更难撤藩 */
                const roll = rndPol();
                if (roll < pAnnex) {
                    inheritOwned(v, L, y);
                    for (const X of currentPolities)
                        if (X.died === null && X.liege === v)
                            setLiege(X.id, L, y, 'dynasty', true);
                    setLiege(v, -1, y, 'annexV');
                    kill(v, y, L, 'integrate');
                }
                else if (roll < pAnnex + pFree)
                    setLiege(v, -1, y, 'free');
            }
            // 4e. 封建时代：弱小邻国向强邻称臣（国力相差四倍以上）
            for (const v of alivePs) {
                const V = PPol[v];
                if (V.died !== null || V.rebel || V.liege >= 0 || V.n === 0 || V.n > 6 || cs[v] < 3 || rndPol() > 0.05 * (1 + 1.5 * ((V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5)))
                    continue;
                if (currentPolities.some(X => X.died === null && X.liege === v))
                    continue;
                let best = -1, bp = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== v)
                        continue;
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        const o = owner[RPol.nbr[k]];
                        if (o < 0 || o === v || PPol[o].rebel || PPol[o].died !== null || PPol[o].liege >= 0 || !feudal(cs[o], y))
                            continue;
                        if (pw[o] > bp) {
                            bp = pw[o];
                            best = o;
                        }
                    }
                }
                if (best >= 0 && bp > 4 * pw[v])
                    setLiege(v, best, y, 'submit');
            }
            // 4f. 联姻继承与归并：一两块地的小国紧邻十倍于己的强国，久之或因联姻承袭、或被和平归并（不经战事）
            const full = overfull(); // 国家多于目标（中世纪割据之后）：近代的兼并与联姻承袭更频繁，小国更难自存
            for (const v of alivePs) {
                const V = PPol[v], nat = cs[v] >= 7 && consolidate();
                if (V.died !== null || V.rebel || V.n === 0 || V.n > (full || nat ? 4 : 2) || V.liege >= 0 || cs[v] < 4 || y - V.born < 40 || rndPol() > (full ? 0.1 : nat ? 0.07 : 0.04))
                    continue; /* 前近代：同族小邦渐次并入近代国家 */
                if (currentPolities.some(X => X.died === null && X.liege === v))
                    continue;
                let best = -1, bp = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== v)
                        continue;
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
                inheritOwned(v, best, y);
                kill(v, y, best, 'integrate');
                ev(y, 'union', { p: best, q: v, r: PPol[best].cap });
            }
            if ((y / TICK) % 2 === 0) {
                imperialAbsorb(y, pw, cs);
                apoikiaStep(y, cs);
            }
            // 4b. 行政建制：古典时代起初置行省；新占领土地军管后设制；王朝衰弱时远省割据
            (enforceProvinces as any)(y);
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                if (!q.org && cs[p] >= 5 && q.n >= 3 && !nomadAt(q, y) && !looseAt(q, y))
                    (organize as any)(p, y); // 游牧政权不设行省：各部各领其地
                else if (q.org && q.n >= 6 && (q.admFill || 0) > 1.1 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rndPol() < Math.min(0.45, 0.3 * (q.admFill - 1)) * (1 - 0.4 * impB(p)))
                    secedeProvince(p, y, reach[p] * 0.45); // 鞭长莫及：最远的省份自立
                else if (q.org && q.coh < 0.35 && q.n >= 6 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rndPol() < 0.12 * (eraOfPolRun(cs[p]) as any).split * (1 - 0.8 * impB(p)) * (1 + 1.2 * ((q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5)))
                    secedeProvince(p, y, reach[p]);
            }
            incorporatePockets(y, cap);
            resolveExclaves(y);
            if ((y / TICK) % 2 === 0)
                seaStep(y, pw, cs);
            convergeStep(y, pw, cs);
            admin(y);
            if (worksSim && worksSim.enabled && y % 20 === 0) {
                worksSim.step(y, { owner, alivePs, cs, sg, ptype, has, ev, bigCity, popOf: (r: number) => human.total(r), TICK: 20, nomadAt, looseAt });
            }
            unrestStep(y, alivePs, cs, cap, reach);
            colonize(y, alivePs, cs);
            nwTrim(y);
            separateFragments(y);
            (enforceProvinces as any)(y);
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
                const linAlive = new Set();
                for (const p of alivePs) {
                    const q = PPol[p];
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
                    for (let r = 1; r <= nR; r++)
                        if (coreLin[r] === L && owner[r] === p)
                            held++;
                    if (held < 0.5 * total)
                        continue;
                    let last = -1;
                    for (const X of PPol)
                        if (X.lin === L && X.died !== null && (last < 0 || X.died > PPol[last].died))
                            last = X.id;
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
            (enforceProvinces as any)(y);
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
                const base = new Uint8Array(PPol.length), has = new Uint8Array(PPol.length);
                const folk = new Float64Array(PPol.length);
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    if (p < 0 || PPol[p].rebel)
                        continue;
                    has[p] = 1;
                    folk[p] += human.total(r);
                    if (!base[p] && (bigCity(r, y) >= 0 || (RPol.pasture[r] >= 0.3 && human.total(r) > 0)))
                        base[p] = 1;
                }
                for (let p = 0; p < PPol.length; p++)
                    if (folk[p] >= 5000)
                        base[p] = 1; // 有人烟的土地就撑得起一个政权
                for (let p = 0; p < PPol.length; p++)
                    if (has[p] && (!base[p] || folk[p] < G.HistoryAdministration.minTownPopulation) && PPol[p].died === null) {
                        const regs = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p)
                                regs.push(r);
                        releaseTribes(p, regs, y);
                        for (const X of currentPolities)
                            if (X.died === null && X.liege === p)
                                setLiege(X.id, -1, y, 'free', true);
                    }
            }
            // 失去最后一块疆土的政权就此覆亡（割让、分裂、割据、殖民地独立等途径也可能让一国失尽疆土）
            for (const q of currentPolities)
                if (q.died === null && q.n === 0 && !q.rebel && q.born < y)
                    (kill as any)(q.id, y, -1);
            // 战争或割据可能改变同年归属；日志取本轮结束后的属主，不再建新堡。
            for (let r = 1; r <= nR; r++)
                fortPopulation[r] = human.total(r);
            fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood, allowBuild: false, refreshOnly: true });
            military.endTick();
            if (partitions.length) reunionStep(y);
            if (y < E) allianceStep(y, alivePs, pw, reach);
            flushShocks(y);
            recordPop(y);
            trackPolityPop(y);
            if (y < E && (y % 100 === 0 || peoples.changed(y) || y + TICK > E))
                recordHuman(y);
        }
        if (E % PSTEP)
            recordPop(E); // 最后一轮不足十年：末点就是现在
