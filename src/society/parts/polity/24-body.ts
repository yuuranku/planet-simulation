        // ---------- 历史后段逐步整合 ----------
        // 国家多于当年的收束曲线时，按“最容易被并掉”的次序结清：附庸被撤藩、海岛小国被渡海兼并、部落联盟被邻国吞并或并入更大的联盟、
        // 邻邦合盟或小国被强邻兼并；国家太少时，疆土远超常规的大国分裂。每年只结清一部分差额，曲线平滑，不在最后一年突击
        function convergeStep(y: number, pw: ArrayLike<number>, _cs: unknown) {
            if (y < convStart || convFrom < 0)
                return;
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            // 战事、建国及定居已经改变两类政体的数量，使用本期同一时点的实控范围。
            let fadedN = 0;
            for (const q of currentPolities)
                if (live(q.id) && faded(q) && inQuota(q))
                    fadedN++;
            fadedLive = fadedN;
            const settled = solidN();
            const gap = settled - targetAt(y), lastTick = y + TICK > E;
            // 当地养不起足够的定居政权时，保留已有的边地自治，不能只为满足比例继续归并。
            const excess = Math.max(0, settled + fadedN - totalLimit);
            const fgap = Math.min(fadedN - fadedGoalAt(y), excess);
            if (gap > 0.5 || fgap > 0.5) {
                // 按在世政权规模限制单轮归并，防止累计差额在一个十年里集中兑现。
                const scheduled = convCurve(convFrom + fadedFrom, totalLimit, y - TICK) -
                    convCurve(convFrom + fadedFrom, totalLimit, y);
                let remaining = Math.min(excess, Math.ceil(Math.max(1, scheduled + (settled + fadedN) * .012)));
                const quota: Record<string, number> = {
                    solid: gap > .5 ? Math.ceil(gap * .38) : 0,
                    faded: fgap > .5 ? Math.ceil(fgap * .38) : 0
                }, C = [];
                const pressure = clampPol(gap / Math.max(4, totalLimit * .12), 0, 1);
                const touch = new Map(); // v → Map(o → 接壤长度)
                for (let a = 1; a <= nR; a++) {
                    const v = owner[a];
                    if (v < 0)
                        continue;
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        const o = owner[RPol.nbr[k]];
                        if (o < 0 || o === v)
                            continue;
                        const ed = RPol.edges[RPol.eid[k]];
                        if (eSea[k] && ed.km > 400)
                            continue;
                        let m = touch.get(v);
                        if (!m)
                            touch.set(v, m = new Map());
                        m.set(o, (m.get(o) || 0) + (eSea[k] ? 0.3 : 1));
                    }
                }
                const mainland = new Int32Array(PPol.length), held = new Uint8Array(PPol.length);
                const seaTouchP = new Uint8Array(PPol.length), looseBorderP = new Float64Array(PPol.length), totalBorderP = new Float64Array(PPol.length);
                for (let r = 1; r <= nR; r++)
                    if (owner[r] >= 0) {
                        const p0 = owner[r];
                        held[p0] = 1;
                        if (!isle(r))
                            mainland[p0]++;
                        if (RPol.coast[r])
                            seaTouchP[p0] = 1;
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            if (eSea[k]) {
                                if (RPol.edges[RPol.eid[k]].km > 0) seaTouchP[p0] = 1;
                                continue;
                            }
                            const o0 = owner[RPol.nbr[k]];
                            if (o0 === p0) continue;
                            const w = Math.max(1, RPol.edges[RPol.eid[k]].len || 1);
                            totalBorderP[p0] += w;
                            if (o0 >= 0 && live(o0) && faded(PPol[o0])) looseBorderP[p0] += w;
                        }
                    }
                const steppeIslandP = (p0: number) => !seaTouchP[p0] && totalBorderP[p0] > 0 && looseBorderP[p0] >= totalBorderP[p0] * 0.65;
                let islandN = 0;
                for (const q of currentPolities)
                    if (live(q.id) && held[q.id] && !mainland[q.id] && !faded(q) && inQuota(q))
                        islandN++;
                const islandK = islandN > islandGoal ? 5 : 0.8; // 海岛小国超出应有份额时先并（不能把大陆国家的份额占掉）
                const pwOf = (p: number) => Math.max(0.01, p < pw.length && pw[p] > 0 ? pw[p] : Math.max(0.05, PPol[p].n * (0.35 + PPol[p].coh)));
                // 非战事和平整合的体量红线：绝不允许一口吞下比自身还大的领土，也不允许凭空整吞大型王国/巨型大部落
                const tinyTarget = totalLimit <= 4;
                const maxWholeSolid = tinyTarget ? Infinity : Math.max(12, Math.round(1.9 * regionsPerCountry));
                const maxWholeFaded = tinyTarget ? Infinity : Math.max(14, Math.round(2.0 * regionsPerCountry));
                const canWholeAbsorb = (victim: typeof PPol[number], host: typeof PPol[number], isFaded: boolean) => {
                    // 任何时候都严禁“蛇吞象”（绝不一口吃下比自己还大的领土）
                    if (victim.n > host.n) return false;
                    // 小邦（<= 5 格）允许与不小于己的邻邦平等合盟/归并；中大型政权被整吞不得超过接收方的 72% 且受绝对体量红线约束
                    if (!tinyTarget && victim.n > 5 && victim.n > Math.floor(host.n * (isFaded ? 0.65 : 0.72))) return false;
                    if (victim.n > (isFaded ? maxWholeFaded : maxWholeSolid)) return false;
                    const hostSolid = !faded(host);
                    if (!tinyTarget && hostSolid) {
                        // 遏制收束期向大型实心国继续无止境和平喂地（湿热密林与荒漠极寒区上限更紧，避免滚出 150 格巨兽；小目标世界保留较宽余量）
                        const hostTough = (host.jungleNow || 0) >= 0.25 || (host.harshNow || 0) >= 0.25;
                        const softHostCap = hostTough ? Math.max(22, Math.round(2.2 * regionsPerCountry)) : Math.max(28, Math.round(3.0 * regionsPerCountry));
                        if (totalLimit > 24 && host.n >= softHostCap && victim.n >= 3) return false;
                        // 真正的荒漠、极寒或深林游牧/部落空间若与同类游牧/部落相邻，绝不通过和平收束白白送给实心定居国，应由游牧/部落间自行整合
                        const hasLoosePeer = isFaded && [...(touch.get(victim.id)?.keys() || [])].some((oId: number) => live(oId) && faded(PPol[oId]));
                        if (isFaded && victim.n >= 3 && hasLoosePeer && ((victim.harshNow || 0) >= 0.30 || (RPol.T[victim.cap] || 0) < -1 || (victim.jungleNow || 0) >= 0.35 || nomadAt(victim, y)))
                            return false;
                        // 中大型政权被接收时额外校验合并后行政承载，防止把大型国家塞进已临近上限的帝国
                        const fo = host.admFill || 0;
                        if (victim.n >= 6 && fo > 0) {
                            const estFill = fo * (host.n + victim.n) / Math.max(1, host.n);
                            if (estFill > 1.30 + .12 * pressure) return false;
                        }
                    }
                    return true;
                };
                // 对超大松散部落（超出整吞体量红线）记录“边疆渐进蚕食”候选，逐回合只收边境 2~4 格而非一口吞掉整个大草原
                const nibbleFaded: { v: number; to: number; sc: number }[] = [];
                for (const q of currentPolities) {
                    const v = q.id;
                    if (!live(v) || !inQuota(q))
                        continue;
                    // 收束世界规模不改变朝贡、自治、驻防或外交协定。
                    if (protectedFromMergerPol(q, y)) continue;
                    const F = faded(q), cls = F ? 'faded' : 'solid';
                    if (!quota[cls])
                        continue;
                    let to = -1, sc = 0, kind = 'union';
                    if (q.liege >= 0 && live(q.liege) && canWholeAbsorb(q, PPol[q.liege], F)) {
                        to = q.liege;
                        kind = 'vassalAnnex';
                        const alienOrHill = cult[q.cap] !== PPol[to].civ || (q.rugNow ?? 0.5) > 0.54;
                        sc = (G.Institutions.isConfederation(PPol[to].charter) ? .45 : 0.95) * (alienOrHill ? 0.45 : 1) * (1 + Math.log(Math.max(1, pwOf(to) / pwOf(v))));
                        // 共主邦联诸侯的收束优先级较低。
                        if (isConfederationPolity(PPol[to]) && countConfedMembersPol(to) >= 1)
                            sc *= 0.10;
                    }
                    else if (q.liege < 0) {
                        const m = touch.get(v);
                        if (!m)
                            continue;
                        const L = looseAt(q, y), islandV = !mainland[v];
                        let nibbleTo = -1, nibbleSc = 0;
                        for (const [o, len] of m) {
                            if (!live(o) || topLiege(o) === v)
                                continue;
                            const oF = faded(PPol[o]);
                            if (!F && oF)
                                continue; // 成形的国家只并入成形的国家：并入松散政体不会让国家变少，反倒把国土变成渐淡的部族之地
                            const peer = F && oF;
                            const ratio = peer ? Math.max(1, PPol[o].n / Math.max(1, q.n)) * Math.max(0.8, pwOf(o) / pwOf(v)) : pwOf(o) / pwOf(v);
                            if (!canWholeAbsorb(q, PPol[o], F)) {
                                // 巨型松散部落被强盛定居邻国接壤时，记入边疆蚕食队列（每次只推边境 2~4 格）
                                if (F && !oF && len >= 1 && ratio >= 1.5 && (PPol[o].admFill || 0) < 0.95) {
                                    const nsc = ratio * Math.sqrt(Math.min(len, 9));
                                    if (nsc > nibbleSc) { nibbleSc = nsc; nibbleTo = o; }
                                }
                                continue;
                            }
                            // 同文明小邦可保留地方建制、平等合盟。要求接壤充分，且两都互在行政可及范围内。
                            const partner = !F && q.civ === PPol[o].civ && len >= 1 && q.n <= PPol[o].n &&
                                q.n + PPol[o].n <= Math.max(2, 1.5 * regionsPerCountry) &&
                                kmBetween(q.cap, PPol[o].cap) <= Math.min(500, q.reachNow, PPol[o].reachNow);
                            const minRatio = F ? 1.3 : partner ? 1 : 2 - .45 * pressure;
                            if (peer ? PPol[o].n < q.n : ratio < minRatio)
                                continue;
                            const fo = PPol[o].admFill || 0;
                            if (!tinyTarget && !oF && fo > (partner ? 1.25 : 1.05 + .13 * pressure))
                                continue; // 行政容量已满的大国不再接收归并，小邦并入别的邻国
                            // 防止两截成形中大型国家仅凭单条短边点接触拼成长蛇；
                            // 边疆荒漠/极寒/草原/密林部落收束时优先互相整合为大汗国或大部落联盟，而非以 3.5× 权重全喂给实心定居国
                            const pinchMergePenalty = (!islandV && !F && !oF && q.n >= 4 && PPol[o].n >= 6 && len <= 1 && kmBetween(q.cap, PPol[o].cap) > 450 * geographicScale)
                                ? (q.n >= 6 ? 0.18 : 0.35) : 1;
                            const frontierTribe = F && (nomadAt(q, y) || (q.harshNow || 0) >= 0.24 || (q.jungleNow || 0) >= 0.28 || (RPol.T[q.cap] || 0) < 0 || (RPol.pasture[q.cap] || 0) >= 0.36);
                            const fadedWeight = F
                                ? (oF ? (frontierTribe ? 2.4 : 1.4) : (steppeIslandP(o) ? 0.25 : frontierTribe ? 0.45 : 1.65))
                                : 1;
                            const giantDrag = !oF && PPol[o].n >= Math.max(14, 2.6 * regionsPerCountry) ? 0.32 : 1;
                            const v2 = PPol[o].charter.reach * q.charter.split * (1 + Math.log(Math.max(1, ratio))) * Math.sqrt(Math.min(len, 9)) * (islandV && !F ? islandK : 1) * fadedWeight * (imperial.has(o) && fo < 0.78 && giantDrag === 1 ? 1.45 : 1) * (fo > 0.8 ? 0.4 : 1) * giantDrag * pinchMergePenalty;
                            if (v2 > sc) {
                                sc = v2;
                                to = o;
                            }
                        }
                        if (to < 0) {
                            if (nibbleTo >= 0) nibbleFaded.push({ v, to: nibbleTo, sc: nibbleSc });
                            continue;
                        }
                        kind = islandV && !L ? 'islandAnnex' : L ? (looseAt(PPol[to], y) ? 'looseJoin' : 'annex') : F ? 'annex' : pwOf(to) >= 6 * pwOf(v) && rndConv() < 0.5 ? 'annex' : 'union';
                    }
                    else {
                        continue;
                    }
                    // 优先合并微型邦国与小政权，保留大国在地图上通过战事自然演进
                    C.push({ v, to, cls, sc: sc / Math.pow(1 + q.n / Math.max(1, regionsPerCountry), 1.45), kind });
                }
                C.sort((a: { sc: number; v: number }, b: { sc: number; v: number }) => b.sc - a.sc || a.v - b.v);
                const used = new Set(), recv = peacefulRecv; // used：本轮已被并掉的；recv：跨通道共享的本回合已接收国集合（同一国家单回合绝不连吃多国）
                for (const c of C) {
                    if (!remaining || (!quota['solid'] && !quota['faded']))
                        break;
                    if (!quota[c.cls] || used.has(c.v) || recv.has(c.v) || used.has(c.to) || recv.has(c.to) || !live(c.v) || !live(c.to))
                        continue;
                    if (!canWholeAbsorb(PPol[c.v], PPol[c.to], c.cls === 'faded'))
                        continue;
                    used.add(c.v);
                    recv.add(c.to);
                    const V = PPol[c.v], first = V.cap;
                    inheritOwned(c.v, c.to, y);
                    for (const X of currentPolities)
                        if (X.died === null && X.liege === c.v)
                            setLiege(X.id, c.to, y, 'dynasty', true);
                    if (c.kind === 'vassalAnnex') {
                        setLiege(c.v, -1, y, 'annexV');
                        kill(c.v, y, c.to, 'integrate');
                    }
                    else {
                        if (V.liege >= 0)
                            setLiege(c.v, -1, y, 'annexV', true);
                        if (c.kind === 'annex')
                            kill(c.v, y, c.to);
                        else {
                            kill(c.v, y, c.to, 'integrate');
                            ev(y, c.kind, { p: c.to, q: c.v, r: first });
                        }
                    }
                    quota[c.cls]--;
                    remaining--;
                }
                // 对因过大而拒绝整吞的巨型松散部落，只做温和的边境蚕食（每轮至多推进 2~4 格），使其随时代自然退缩而非一帧消失
                if (quota['faded'] > 0 && nibbleFaded.length) {
                    nibbleFaded.sort((a, b) => b.sc - a.sc || a.v - b.v);
                    let nibbled = 0;
                    for (const nb of nibbleFaded) {
                        if (nibbled >= Math.min(3, quota['faded'])) break;
                        if (used.has(nb.v) || used.has(nb.to) || recv.has(nb.to) || !live(nb.v) || !live(nb.to)) continue;
                        const border: number[] = [];
                        for (let r = 1; r <= nR; r++) {
                            if (owner[r] !== nb.v || r === PPol[nb.v].cap) continue;
                            for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                                if (!eSea[k] && owner[RPol.nbr[k]] === nb.to) { border.push(r); break; }
                            }
                        }
                        if (!border.length) continue;
                        border.sort((a, b) => kmBetween(a, PPol[nb.to].cap) - kmBetween(b, PPol[nb.to].cap));
                        const take = border.slice(0, Math.min(3, Math.max(1, Math.floor(PPol[nb.to].n * 0.15)), Math.max(1, PPol[nb.v].n - 2)));
                        if (!take.length) continue;
                        recv.add(nb.to);
                        inheritRegions(take.map((r) => [r, nb.to]), y);
                        nibbled++;
                    }
                }
            }
            // 只在实际有总名额时扶持新国家，避免同一轮先合并一方、再为另一方硬拆领地。
            const spare = totalTargetAt(y) - settled - fadedN;
            if (spare <= 0 || lastTick) return;
            const splitBudget = Math.min(spare, Math.max(1, Math.ceil(totalLimit * .018)));
            if (fgap < -0.5)
                frontierBreakaway(y, Math.min(splitBudget, Math.ceil(-fgap * .25)));
            if (gap < -0.5) {
                let quota = Math.min(splitBudget, Math.ceil(-gap * .25));
                // 国家偏少时优先让疆域辽阔国家的边远行省自然割据自立，而非直接腰斩稳定帝国
                if (quota > 0) {
                    const order = currentPolities.filter(q => live(q.id) && !faded(q) && q.liege < 0 && q.org && q.n >= Math.max(8, 1.5 * regionsPerCountry)).sort((a: any, b: any) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || (b.admFill || 0) - (a.admFill || 0) || b.n - a.n || a.id - b.id);
                    for (const q of order) {
                        if (quota <= 0 || !splitSlots())
                            break;
                        if (!live(q.id))
                            continue;
                        const before = PPol.length;
                        secedeProvince(q.id, y, (q.reachNow || 600) * 0.35);
                        if (PPol.length > before)
                            quota--;
                    }
                }
                const key = h.histV >= 2 ? (q: any) => q.charter.split * Math.sqrt(q.n) * Math.pow(1.3 - q.coh, 2) * (0.6 + (q.rugNow || 0.5)) / (q.craft || 1)
                    : (q: any) => q.n * (1.3 - q.coh) * (0.6 + (q.rugNow || 0.5));
                const big = currentPolities.filter(q => live(q.id) && !faded(q) && q.liege < 0 && q.n >= Math.max(8, 2.2 * regionsPerCountry)).sort((a: any, b: any) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || key(b) - key(a) || a.id - b.id);
                for (const q of big) {
                    if (quota <= 0 || !splitSlots())
                        break;
                    const cst = Math.max(2, sg[q.cap]);
                    const res = splitRealm(q.id, y, 2, Math.max(150, REACH[cst] * 0.3), 'split');
                    if (!res || !res.kids.length)
                        continue;
                    q.coh = Math.max(0.4, q.coh - 0.1);
                    ev(y, 'split', { p: q.id, kids: res.kids, r: q.cap });
                    quota -= res.kids.length;
                }
            }
        }
        // 松散政体少于第 22 题的份额、又已没有无主之地可结盟时：远离都城、无城可守的草原与边疆（密林、荒漠、冻原）脱离控制，
        // 当地诸部恢复自治，结成游牧部族或部落联盟（史书里的“失其边地、诸部自立”）。只取成片的边地，城邑与都城一带不动
        function frontierBreakaway(y: number, quota: number) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const wild = (r: number) => !isNW(r) && habitable(r) && human.total(r) > 0 && (RPol.pasture[r] >= 0.45 || ((RPol.frontier[r] >= 0.5 || forestCommunity(r) > 0.53) && !cityIn[r].some((i: any) => alivePol(CPol.cities[i], y))));
            const minN = Math.max(2, Math.round(looseSize / 2)), cand = [];
            for (const q of currentPolities) {
                if (!live(q.id) || faded(q) || q.n < minN + 2 || imperial.has(q.id))
                    continue;
                const p = q.id, seen = new Set(); // 称雄一方的大国镇得住边疆（缺的松散政体由成形的国家名额补上）
                for (const r0 of ownedRegions(p)) {
                    if (seen.has(r0) || r0 === q.cap || !wild(r0) || kmBetween(r0, q.cap) < 350)
                        continue;
                    const g = [r0];
                    seen.add(r0);
                    for (let i = 0; i < g.length; i++)
                        for (let k = RPol.off[g[i]]; k < RPol.off[g[i] + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const b = RPol.nbr[k];
                            if (seen.has(b) || owner[b] !== p || b === q.cap || !wild(b) || kmBetween(b, q.cap) < 350)
                                continue;
                            seen.add(b);
                            g.push(b);
                        }
                    if (g.length >= minN && g.length <= q.n * 0.6) {
                        // 严禁在大国腹地中央抠洞造国中国：必须接触外缘（海洋、无主荒野或其他政权）
                        let touchesOuter = false;
                        for (const a of g) {
                            for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                                if (eSea[k] || owner[RPol.nbr[k]] !== p) {
                                    touchesOuter = true;
                                    break;
                                }
                            }
                            if (touchesOuter) break;
                        }
                        if (touchesOuter)
                            cand.push({ p, g });
                    }
                }
            }
            cand.sort((a, b) => b.g.length - a.g.length || a.p - b.p);
            const hit = new Set();
            for (const { p, g } of cand) {
                if (quota <= 0)
                    break;
                if (hit.has(p) || !live(p))
                    continue;
                hit.add(p);
                const piece = g.length > looseSize * 1.5 ? g.slice(0, Math.round(looseSize * 1.5)) : g; // BFS 顺序取一片相连的
                const cap = bigRegion(piece, y), civ = civilized(cult[cap]) ? cult[cap] : PPol[p].civ;
                if (!civilized(civ))
                    continue;
                releaseTribes(p, piece, y);
                const type = frontierGovernment(piece, sg);
                const id = newPolity(y, cap, [], civ), Q = PPol[id];
                Q.loose = type;
                Q.coh = 0.6;
                if (type === 'nomadic') {
                    Q.nomad = true;
                    delete Q.settled;
                    delete Q.settledCiv;
                    delete Q._settledRegion;
                    delete Q.leftSteppe;
                }
                else
                    Q.nomad = false;
                for (const r of piece)
                    setOwner(r, id, y);
                Q.ext.push(y, Q.n);
                ev(y, 'looseForm', { p: id, r: cap, n: piece.length, lt: type });
                quota--;
            }
        }
