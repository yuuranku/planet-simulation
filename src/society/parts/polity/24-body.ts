        // ---------- 收束：最后一段历史把国家数量引向目标 ----------
        // 国家多于当年的收束曲线时，按“最容易被并掉”的次序结清：附庸被撤藩、海岛小国被渡海兼并、部落联盟被邻国吞并或并入更大的联盟、
        // 小国被十倍于己的强邻归并（联姻承袭）；国家太少时，疆土远超常规的大国分裂。每年只结清一部分差额，曲线平滑，不在最后一年突击
        function convergeStep(y: any, pw: any, _cs: unknown) {
            if (y < convStart || convFrom < 0)
                return;
            const live = (p: any) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            // 两本账分开结清：成形的国家向开局所选的数量收拢；松散政体向自己的小份额收拢（它们之间合并、或被邻国收服，都不动成形国家的数目）
            const gap = solidN() - targetAt(y);
            let fadedN = 0;
            for (const q of PPol)
                if (live(q.id) && faded(q) && inQuota(q))
                    fadedN++;
            fadedLive = fadedN;
            const fgap = fadedN - fadedGoalAt(y), lastTick = y + TICK > E;
            if (gap > 0.5 || fgap > 0.5) {
                const quota: any = { solid: gap > 0.5 ? Math.ceil(gap * (lastTick ? 1 : 0.35)) : 0, faded: fgap > 0.5 ? Math.ceil(fgap * (lastTick ? 1 : 0.35)) : 0 }, C = [];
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
                for (let r = 1; r <= nR; r++)
                    if (owner[r] >= 0) {
                        held[owner[r]] = 1;
                        if (!isle(r))
                            mainland[owner[r]]++;
                    }
                let islandN = 0;
                for (const q of PPol)
                    if (live(q.id) && held[q.id] && !mainland[q.id] && !faded(q) && inQuota(q))
                        islandN++;
                const islandK = islandN > islandGoal ? 5 : 0.8; // 海岛小国超出应有份额时先并（不能把大陆国家的份额占掉）
                const pwOf = (p: any) => Math.max(0.01, pw[p] || 0.05);
                for (const q of PPol) {
                    const v = q.id;
                    if (!live(v) || !inQuota(q))
                        continue;
                    const F = faded(q), cls = F ? 'faded' : 'solid';
                    if (!quota[cls])
                        continue;
                    let to = -1, sc = 0, kind = 'union';
                    if (q.liege >= 0 && live(q.liege)) {
                        to = q.liege;
                        kind = 'vassalAnnex';
                        sc = 2.5 * (1 + Math.log(Math.max(1, pwOf(to) / pwOf(v))));
                    }
                    else {
                        const m = touch.get(v);
                        if (!m)
                            continue;
                        const L = looseAt(q, y), islandV = !mainland[v];
                        for (const [o, len] of m) {
                            if (!live(o) || topLiege(o) === v)
                                continue;
                            const oF = faded(PPol[o]);
                            if (!F && oF)
                                continue; // 成形的国家只并入成形的国家：并入松散政体不会让国家变少，反倒把国土变成渐淡的部族之地
                            const peer = F && oF; // 有成形的邻国时多半由邻国收服（现在的世界以成形的国家为主）；松散政体之间：地盘大的一方合并小的（国力多半都很弱，不看倍数）
                            const ratio = peer ? Math.max(1, PPol[o].n / Math.max(1, q.n)) * Math.max(0.8, pwOf(o) / pwOf(v)) : pwOf(o) / pwOf(v);
                            if (peer ? PPol[o].n < q.n : ratio < (F ? 1.2 : 2))
                                continue;
                            const fo = PPol[o].admFill || 0;
                            if (!oF && fo > 1.15)
                                continue; // 行政容量已满的大国不再接收归并，小邦并入别的邻国
                            const v2 = (1 + Math.log(Math.max(1, ratio))) * Math.sqrt(Math.min(len, 9)) * (islandV && !F ? islandK : 1) * (F && !oF ? 4 : 1) * (imperial.has(o) && fo < 0.9 ? 2.5 : 1) * (fo > 0.9 ? 0.4 : 1); /* 小邦多半并入称雄一方、尚有余力的大国 */
                            if (v2 > sc) {
                                sc = v2;
                                to = o;
                            }
                        }
                        if (to < 0)
                            continue;
                        kind = islandV && !L ? 'islandAnnex' : L ? (looseAt(PPol[to], y) ? 'looseJoin' : 'annex') : F ? 'annex' : pwOf(to) >= 6 * pwOf(v) && rndConv() < 0.5 ? 'annex' : 'union';
                    }
                    C.push({ v, to, cls, sc: sc / (1 + q.n / Math.max(1, regionsPerCountry)), kind });
                }
                C.sort((a: any, b: any) => b.sc - a.sc || a.v - b.v);
                const used = new Set(), recv = new Set(); // used：本轮已被并掉的；recv：本轮刚接收了别国的（不在同一轮里再被并掉，免得一串连锁）
                for (const c of C) {
                    if (!quota.solid && !quota.faded)
                        break;
                    if (!quota[c.cls] || used.has(c.v) || recv.has(c.v) || used.has(c.to) || !live(c.v) || !live(c.to))
                        continue;
                    used.add(c.v);
                    recv.add(c.to);
                    const V = PPol[c.v], first = V.cap;
                    inheritOwned(c.v, c.to, y);
                    for (const X of PPol)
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
                }
            }
            if (fgap < -0.5)
                frontierBreakaway(y, Math.ceil(-fgap * (lastTick ? 1 : 0.35)));
            if (gap < -0.5) {
                let quota = Math.ceil(-gap * (lastTick ? 1 : 0.35));
                const key = h.histV >= 2 ? (q: any) => Math.sqrt(q.n) * Math.pow(1.3 - q.coh, 2) * (0.6 + (q.rugNow || 0.5)) / (q.craft || 1) // 1.6.5：先裂人心离散、治理薄弱的国家，治理得好的大国不因“国家数不够”被拆
                    : (q: any) => q.n * (1.3 - q.coh) * (0.6 + (q.rugNow || 0.5)); // 先裂山地与人心离散的大国；称雄一方的大国排在最后
                const big = PPol.filter((q: any) => live(q.id) && !faded(q) && q.liege < 0 && q.n >= Math.max(6, 1.8 * regionsPerCountry)).sort((a: any, b: any) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || key(b) - key(a) || a.id - b.id);
                for (const q of big) {
                    if (quota <= 0 || !splitSlots())
                        break;
                    const cst = Math.max(2, sg[q.cap]);
                    const res = splitRealm(q.id, y, 2 + (q.n >= 6 * regionsPerCountry ? 1 : 0), Math.max(150, REACH[cst] * 0.3), 'split');
                    if (!res || !res.kids.length)
                        continue;
                    q.coh = Math.max(0.4, q.coh - 0.1);
                    ev(y, 'split', { p: q.id, kids: res.kids, r: q.cap });
                    quota -= res.kids.length;
                }
                // 可分的国家不够时：远省割据自立（大国只失去边远的一省，仍是大国）
                if (quota > 0 && !lastTick) {
                    quota = Math.ceil(quota * 0.6);
                    const order = PPol.filter((q: any) => live(q.id) && !faded(q) && q.liege < 0 && q.org && q.n >= 6).sort((a: any, b: any) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || b.n - a.n || a.id - b.id);
                    for (let pass = 0; pass < 2 && quota > 0; pass++)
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
            }
        }
        // 松散政体少于第 22 题的份额、又已没有无主之地可结盟时：远离都城、无城可守的草原与边疆（密林、荒漠、冻原）脱离控制，
        // 当地诸部恢复自治，结成游牧部族或部落联盟（史书里的“失其边地、诸部自立”）。只取成片的边地，城邑与都城一带不动
        function frontierBreakaway(y: any, quota: any) {
            const live = (p: any) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const wild = (r: any) => !isNW(r) && habitable(r) && human.total(r) > 0 && (RPol.pasture[r] >= 0.45 || ((RPol.frontier[r] >= 0.5 || forestCommunity(r) > 0.53) && !cityIn[r].some((i: any) => alivePol(CPol.cities[i], y))));
            const minN = Math.max(2, Math.round(looseSize / 2)), cand = [];
            for (const q of PPol) {
                if (!live(q.id) || faded(q) || q.n < minN + 2 || imperial.has(q.id))
                    continue;
                const p = q.id, seen = new Set(); // 称雄一方的大国镇得住边疆（缺的松散政体由成形的国家名额补上）
                for (let r0 = 1; r0 <= nR; r0++) {
                    if (owner[r0] !== p || seen.has(r0) || r0 === q.cap || !wild(r0) || kmBetween(r0, q.cap) < 350)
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
                    if (g.length >= minN && g.length <= q.n * 0.6)
                        cand.push({ p, g });
                }
            }
            cand.sort((a: any, b: any) => b.g.length - a.g.length || a.p - b.p);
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
        // 被国家（或湖海）围住的零星无主小块：并入接壤最长的国家；没有陆上邻国的小岛、湖中洲就近归附（不超过 150 km）
        function absorbEnclosedPockets(y: any) {
            const seen = new Uint8Array(nR + 1), meanArea = RPol.area.reduce((a: any, b: any) => a + b, 0) / Math.max(1, nR);
            const live = (p: any) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            for (let first = 1; first <= nR; first++) {
                if (seen[first] || owner[first] >= 0)
                    continue;
                const comp = [first];
                seen[first] = 1;
                const touch = new Map();
                let area = 0, sea: any = null, seaKm = Infinity;
                for (let i = 0; i < comp.length; i++) {
                    const a = comp[i];
                    area += RPol.area[a];
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        const b = RPol.nbr[k], ed = RPol.edges[RPol.eid[k]];
                        if (ed.sea) {
                            if (live(owner[b]) && ed.km < seaKm) {
                                seaKm = ed.km;
                                sea = owner[b];
                            }
                            continue;
                        }
                        if (owner[b] >= 0) {
                            if (live(owner[b]))
                                touch.set(owner[b], (touch.get(owner[b]) || 0) + Math.max(1, ed.len || 1));
                        }
                        else if (!seen[b]) {
                            seen[b] = 1;
                            comp.push(b);
                        }
                    }
                }
                if (comp.length > 3 || area > 2.5 * meanArea)
                    continue;
                let to = -1, best = 0;
                for (const [o, v] of touch)
                    if (v > best) {
                        best = v;
                        to = o;
                    }
                if (to < 0 && sea !== null && seaKm <= 150)
                    to = sea;
                if (to < 0) {
                    let bk = 150;
                    for (let r = 1; r <= nR; r++) {
                        if (!live(owner[r]))
                            continue;
                        const km = kmBetween(r, comp[0]);
                        if (km < bk) {
                            bk = km;
                            to = owner[r];
                        }
                    }
                }
                if (to < 0)
                    continue;
                for (const r of comp)
                    setOwner(r, to, y);
                ev(y, 'territoryIntegrate', { p: to, r: comp[0], n: comp.length, regions: comp });
            }
        }
