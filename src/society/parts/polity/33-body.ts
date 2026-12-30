        // ---------- 月份细化：沿用十年宏观轮次，关联事务在同一月份生效 ----------
        // 每个政权在每一步里有自己的“月份”：它的易手、迁都、称臣、建国与灭亡都落在同一个细化月份；同一件事的当事者（灭国者与被灭者、分裂出的诸国与母国）对齐到同一月
        {
            const isTick = (y: number | null | undefined) => y !== null && y !== undefined && y >= ys && y < E && (y - ys) % TICK === 0;
            const hj = (a: number) => { a = (a ^ 61) ^ (a >>> 16); a = (a + (a << 3)) | 0; a ^= a >>> 4; a = Math.imul(a, 0x27d4eb2d); a ^= a >>> 15; return (a >>> 0) / 4294967296; };
            const par = new Map<number, number>(), K = (y: number, p: number) => y * 100000 + p;
            const find = (k: number) => { let x = k; while (par.has(x))
                x = par.get(x)!; let c = k; while (par.has(c)) {
                const n = par.get(c)!;
                par.set(c, x);
                c = n;
            } return x; };
            const union = (y: number, a: number, b: number) => { if (a === undefined || b === undefined || a < 0 || b < 0 || a === b)
                return; const ra = find(K(y, a)), rb = find(K(y, b)); if (ra !== rb)
                par.set(rb, ra); };
            // 改朝、改选和主国降格会静默转封。仅按公开事件联结会让同一轮的成员分散到不同月份。
            const changedLiege = new Set<number>(), elections = new Map<number, number>();
            function linkElection(year: number, p: number) {
                const prior = elections.get(year);
                if (prior === undefined) elections.set(year, p);
                else union(year, prior, p);
            }
            for (const q of PPol) {
                let held = false;
                for (const [year, , , , rule] of q.gov) {
                    const next = G.Institutions.isConfederation(rule);
                    if (next !== held) linkElection(year, q.id);
                    held = next;
                }
                if (held && q.died !== null) linkElection(q.died, q.id);
                for (let i = 0; i < q.vas.length; i += 2) {
                    const y = q.vas[i];
                    changedLiege.add(K(y, q.id));
                    if (!isTick(y)) continue;
                    if (i) union(y, q.id, q.vas[i - 1]);
                    union(y, q.id, q.vas[i + 1]);
                }
            }
            // 盟约双方同月签订、同月散盟。派出援军的国家与该次交战同步结算，避免亡国后才来援。
            for (const A of alliances) {
                union(A.from, A.founders[0], A.founders[1]);
                if (A.to === null)
                    continue;
                const last = A.roster.filter((x: any) => x[2] === A.to);
                for (const [m] of last)
                    union(A.to, last[0][0], m);
                if (A.against >= 0 && PPol[A.against].died === A.to)
                    union(A.to, last[0][0], A.against);
            }
            const milOut = military.output();
            for (const c of milOut.campaigns)
                if (c.battle && c.allies) {
                    union(c.year, c.attacker, c.defender);
                    for (const al of [...c.allies.attacker, ...c.allies.defender])
                        union(c.year, c.attacker, al.p);
                }
            const LINK = new Set(['vassal', 'vassalFree', 'vassalAnnex', 'crown', 'uncrown']);
            for (const e of events) {
                const y = e.year;
                if (!isTick(y) || e.p === undefined || e.p < 0)
                    continue;
                for (const x of [e.q, ...(e.kids || [])])
                    if (x !== undefined && x >= 0 && PPol[x] && (PPol[x].born === y || PPol[x].died === y || LINK.has(e.kind)))
                        union(y, e.p, x);
            }
            {
                const cur = new Int32Array(nR + 1).fill(-1);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2], pv = cur[r];
                    cur[r] = o;
                    if (isTick(y) && pv >= 0 && o >= 0)
                        union(y, o, pv);
                }
            } // 同一步领土易手的双方对齐，省界和治所不会先于或晚于易手
            for (const q of PPol)
                if (q.rebelTargets)
                    for (let i = 1; i < q.rebelTargets.length; i++) {
                        const [y, next] = q.rebelTargets[i];
                        union(y, q.id, next);
                        union(y, q.id, q.rebelTargets[i - 1][1]);
                    }
            // 回拨整件关联政权事务时，省治所必须在回拨后的年份已存在。
            const provinceOwnerAt = (X: any, y: any) => { let p = X.hist[1]; for (let i = 3; i < X.hist.length && X.hist[i] <= y; i += 3)
                p = X.hist[i + 1]; return p; }, maxRollback = new Map();
            for (const X of PV) {
                let previous = -Infinity;
                for (const [y, i] of X.seatCities) {
                    const p = provinceOwnerAt(X, y), r = CPol.cities[i]?.r;
                    if (isTick(y) && p >= 0 && r) {
                        const key = find(K(y, p)), allowed = administration.rollbackLimit(r, y, popAtPol, TICK - 1, previous);
                        maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                    }
                    previous = y;
                }
            }
            for (const q of PPol)
                for (const cap of q.caps) {
                    if (cap.city < 0 || !isTick(cap.year))
                        continue;
                    const key = find(K(cap.year, q.id)), allowed = Math.max(0, cap.year - CPol.cities[cap.city].founded);
                    maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                }
            const cultureHistory = new Map();
            for (let i = 0; i < cLog.length; i += 3) {
                const r = cLog[i];
                if (!cultureHistory.has(r))
                    cultureHistory.set(r, []);
                cultureHistory.get(r).push(cLog[i + 1], cLog[i + 2]);
            }
            for (const q of PPol)
                for (const [year, r, civ] of [[q.born, q._initialRegion, q.initialCiv], [q.settled, q._settledRegion, q.settledCiv]]) {
                    if (!isTick(year) || !(r > 0) || civ === -1 || civ === undefined)
                        continue;
                    const allowed = cultureRollbackLimit(cultureHistory.get(r) || [], year, civ);
                    if (allowed === null)
                        continue;
                    const key = find(K(year, q.id));
                    maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                }
            // 白灾在当年任意冬月发生，次年起才可因这场灾害出征。
            // 同一时间下界同时约束领土交接、战役回拨和军队实际出发日。
            const earliest = (c: { attacker: number; defender: number; sourceYear?: number; objective: string }) =>
                Math.max(PPol[c.attacker].born, c.defender >= 0 ? PPol[c.defender].born : 0,
                    c.objective === 'raid' && c.sourceYear !== undefined ? c.sourceYear + 1 : 0);
            const sailingReserve = (c: { naval?: object; source: number; target: number }) =>
                geoPol && c.naval && military.openMonths(c.source, c.target) !== 4095 ? 1 : 0;
            const handoverOwners = new Map<number, number[]>();
            {
                const cur = new Int32Array(nR + 1).fill(-1);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2], p = o >= 0 ? o : cur[r];
                    if (isTick(y) && p >= 0) {
                        const hk = y * (nR + 1) + r;
                        let arr = handoverOwners.get(hk);
                        if (!arr) handoverOwners.set(hk, arr = []);
                        if (!arr.includes(p)) arr.push(p);
                    }
                    cur[r] = o;
                }
            }
            for (const c of milOut.campaigns) {
                if (!isTick(c.year))
                    continue;
                const first = earliest(c);
                const reserve = sailingReserve(c);
                // 预留一整年择期开航，不能跨过上期易手日，提前使用尚未取得的港口。
                const start = reserve ? Math.max(first, c.year - TICK) : first;
                const allowed = Math.max(0, c.year - start - reserve - (c.preResultDays || 0) / milOut.yearDays);
                const limit = Math.floor(allowed * 12 + 1e-7) / 12;
                const capGroup = (p: number, beforeTransfer = false) => {
                    if (!(p >= 0)) return;
                    const key = find(K(c.year, p));
                    const months = beforeTransfer ? Math.max(0, limit - 1 / 12) : limit;
                    maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), months));
                };
                capGroup(c.attacker);
                if (c.status !== 'won') {
                    for (const p of [c.attacker, c.defender]) {
                        if (p >= 0 && changedLiege.has(K(c.year, p))) capGroup(p, true);
                    }
                    // 败仗必须在攻守双方的亡国和源/目标格易手之前结束：防止相关方单独回拨过头把退场月拉到战役最早可结算月之前。
                    if (c.defender >= 0 && PPol[c.defender]?.died === c.year) capGroup(c.defender);
                    for (const p of handoverOwners.get(c.year * (nR + 1) + c.target) || []) capGroup(p);
                    for (const p of handoverOwners.get(c.year * (nR + 1) + c.source) || []) capGroup(p);
                }
            }
            const dOf = (p: any, y: any) => { if (!isTick(y) || p === undefined || p < 0)
                return 0; const key = find(K(y, p)); return Math.min(Math.floor(hj(key + (h.seed | 0) * 7919) * TICK * 12) / 12, Math.floor((maxRollback.get(key) ?? (TICK - 1)) * 12 + 1e-7) / 12, y); };
            const J = (p: any, y: any) => G.HistoryDate.ceil(y - dOf(p, y)), Jr = (r: any, y: any) => isTick(y) ? G.HistoryDate.ceil(Math.max(0, y - Math.floor(hj(r * 131 + y + (h.seed | 0)) * TICK * 12) / 12)) : G.HistoryDate.ceil(y);
            // 新教派的创立、首次传入与改奉事件在同一月发生。
            for (const e of events)
                if (e.kind === 'schism' || e.kind === 'heresy') {
                    const g = e.kind === 'schism' ? e.g : e.f, at = e.p !== undefined && e.p >= 0 ? J(e.p, e.year) : Jr(e.r || 0, e.year);
                    RELS[g].founded = at;
                    for (let i = 0; i < rLog.length; i += 3)
                        if (rLog[i + 1] === e.year && rLog[i + 2] === g)
                            rLog[i + 1] = at;
                }
            for (const F of RELS) {
                if (typeof F.extinct === 'number')
                    F.extinct = Jr(F.origin || 0, F.extinct);
                if (typeof F.overtook === 'number')
                    F.overtook = Jr(F.origin || 0, F.overtook);
            }
            // 边防状态与导致它变更的边界日志使用同一细化年份；普通建设和长期内陆转换保留实际演算年份。
            {
                const changes = new Map(), cur = new Int32Array(nR + 1).fill(-1);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2], key = `${r},${y}`, t = J(o >= 0 ? o : cur[r], y);
                    cur[r] = o;
                    changes.set(key, Math.max(changes.get(key) ?? -Infinity, t));
                }
                for (const f of fortManager.forts) {
                    const others = f.site.edges.map((id: any) => { const e = RPol.edges[id]; return e.a === f.region ? e.b : e.a; }), mapped = new Map();
                    let prev = f.year;
                    for (const entry of f.statusLog) {
                        const old = entry[0];
                        if (entry[4] === 'frontier_lost' || entry[4] === 'frontier_restored') {
                            const t = Math.max(changes.get(`${f.region},${old}`) ?? -Infinity, ...others.map((r: any) => changes.get(`${r},${old}`) ?? -Infinity));
                            if (Number.isFinite(t))
                                entry[0] = Math.max(prev, t);
                        }
                        mapped.set(old, entry[0]);
                        prev = entry[0];
                    }
                    let last = f.year;
                    for (const entry of f.log) {
                        if (mapped.has(entry[0]))
                            entry[0] = Math.max(last, mapped.get(entry[0]));
                        last = entry[0];
                    }
                }
            }
            // 区块易手：按新主人（弃地按旧主人）；同一区块同一步里的先后不变
            const firstHandover = new Map();
            {
                const cur = new Int32Array(nR + 1).fill(-1), last = new Float64Array(nR + 1).fill(-Infinity);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2];
                    let ny = J(o >= 0 ? o : cur[r], y);
                    if (ny < last[r])
                        ny = last[r];
                    log[i + 1] = ny;
                    const key = y * (nR + 1) + r;
                    if (!firstHandover.has(key))
                        firstHandover.set(key, ny);
                    last[r] = ny;
                    cur[r] = o;
                }
            }
            // 省界变动：跟着当时的主人
            {
                const last = new Float64Array(nR + 1).fill(-Infinity);
                for (let i = 0; i < pvLog.length; i += 3) {
                    const r = pvLog[i], y = pvLog[i + 1];
                    const current = owner0(r, y), p = current >= 0 ? current : owner0(r, y - 1);
                    let ny = J(p, y);
                    if (ny < last[r])
                        ny = last[r];
                    pvLog[i + 1] = ny;
                    last[r] = ny;
                }
            }
            for (const X of PV) {
                const ownerAtTick = (y: any) => { let p = X.hist[1]; for (let i = 3; i < X.hist.length && X.hist[i] <= y; i += 3)
                    p = X.hist[i + 1]; return p; };
                for (let i = 1; i < X.seats.length; i++)
                    X.seats[i][0] = J(ownerAtTick(X.seats[i][0]), X.seats[i][0]);
                if (X.abolished !== null)
                    X.abolished = J(ownerAtTick(X.abolished), X.abolished);
                for (let i = 0; i < X.hist.length; i += 3)
                    X.hist[i] = J(X.hist[i + 1], X.hist[i]);
                X.created = X.hist[0];
                if (X.seats.length)
                    X.seats[0][0] = X.created;
            }
            // 政权：建国、灭亡、迁都、宗藩、鼎盛、建制、政教合一、定居、起义
            const rebelRefs = new Map();
            for (const q of PPol) {
                const id = q.id, b0 = q.born, oldSettled = q.settled, oldLooseUntil = q.looseUntil, oldCulture = q.rulingCulture.map((x: any) => x.slice());
                q.born = J(id, b0);
                const db = q.born - b0;
                if (q.died !== null)
                    q.died = J(id, q.died);
                if (q._rebelCity !== undefined) {
                    const old = G.HistoryCities.reference(q._rebelCity, b0), now = G.HistoryCities.reference(q._rebelCity, q.born);
                    q.rebelName = q.rebelName.split(old).join(now);
                    rebelRefs.set(id, [old, now]);
                }
                for (const x of q.names)
                    x[0] = J(id, x[0]);
                for (const x of q.rulingCulture)
                    x[0] = J(id, x[0]);
                for (const x of q.titlesLog)
                    x[0] = J(id, x[0]);
                for (const c of q.caps)
                    c.year = J(id, c.year);
                // 建置日期与创设事件同月。后世换宗主或属地自身改朝，仍保留创设记录。
                for (let i = 0; i < q.vas.length; i += 2) {
                    q.vas[i] = J(id, q.vas[i]);
                    const march = q.subjectTerms[i / 2]?.protectorate;
                    if (march) march.created = J(march.founder, march.created);
                }
                if (q.electorLog) for (let i = 0; i < q.electorLog.length; i += 2) {
                    const at = q.electorLog[i], seat = q.electorLog[i + 1];
                    const head = seat < 0 ? q.electorLog[i - 1] : seat;
                    q.electorLog[i] = Math.max(q.born, J(changedLiege.has(K(at, id)) ? id : head, at));
                }
                if (q.authorityLog) for (let i = 0; i < q.authorityLog.length; i += 2)
                    q.authorityLog[i] = Math.max(q.born, J(id, q.authorityLog[i]));
                for (let i = 0; i < q.ext.length; i += 2)
                    q.ext[i] = J(id, q.ext[i]);
                q.peakYear = J(id, q.peakYear);
                for (const f of ['org', 'theo', 'settled', 'looseUntil', 'rebelSince', 'rebelUntil', 'restoreYear', 'king', 'mandateYear'])
                    if (typeof q[f] === 'number')
                        q[f] = J(id, q[f]);
                if (typeof q.looseUntil === 'number')
                    q.looseUntil = Math.max(q.born, Math.min(q.died === null ? E : q.died, q.looseUntil));
                if (q.rebelTargets)
                    for (const x of q.rebelTargets)
                        x[0] = J(id, x[0]);
                if (q.emp)
                    for (let i = 0; i < q.emp.length; i++)
                        if (q.emp[i] !== null)
                            q.emp[i] = J(id, q.emp[i]);
                if (q.ideaAdopt)
                    for (const a of q.ideaAdopt)
                        a[1] = Math.max(q.born, J(id, a[1]));
                if (q.msys) {
                    let lm = q.born;
                    for (const a of q.msys) {
                        a[0] = Math.max(lm, J(id, a[0]));
                        lm = a[0];
                    }
                    q.msys[0][0] = q.born;
                }
                const end = q.died === null ? E : q.died;
                let ly = -Infinity;
                const HY = q.houses ? q.houses.map((x: any, k: any) => k ? Math.min(end, J(id, x[0])) : q.born) : [];
                if (q.houses)
                    q.houses.forEach((x: any, k: any) => { x[4] = HY[k]; });
                if (q.rulers) {
                    let lk = 0;
                    for (const rr of q.rulers) {
                        const old = rr[0], k = rr[3], nk = k !== undefined && k !== lk && HY[k] !== undefined, nx = k !== undefined && HY[k + 1] !== undefined ? HY[k + 1] - 1 : end;
                        const proposed = nk ? HY[k] : Math.min(nx, old + db), aligned = alignCultureYear(oldCulture, q.rulingCulture, old, proposed);
                        rr[0] = G.HistoryDate.ceil(Math.max(ly, Math.min(end, nx, aligned)));
                        ly = rr[0];
                        if (k !== undefined)
                            lk = k;
                    }
                } /* 新王朝的第一位君主与编年史同年即位 */
                const govPeriods = oldCulture.map((x: any) => x.slice());
                for (const boundary of [oldSettled, oldLooseUntil]) {
                    if (typeof boundary === 'number' && boundary > b0 && !govPeriods.some((x: any) => x[0] === boundary)) {
                        govPeriods.push([boundary, null]);
                    }
                }
                govPeriods.sort((a: any, b: any) => a[0] - b[0]);
                const refinedGovPeriods = govPeriods.map((x: any) => [J(id, x[0]), x[1]]);
                for(const row of q.ethos)
                    row[0]=Math.min(q.died??E,Math.max(q.born,row[0]===b0?q.born:row[0]+db));
                let held = false;
                for (const g of q.gov) {
                    const old = g[0], next = G.Institutions.isConfederation(g[4]);
                    const atChange = govPeriods.some((x: [number, unknown]) => x[0] === old);
                    const date = next !== held ? J(id, old) :
                        alignCultureYear(govPeriods, refinedGovPeriods, old, atChange ? J(id, old) : old + db);
                    g[0] = Math.min(q.died ?? E, G.HistoryDate.ceil(Math.max(q.born, date)));
                    if (g[4].year === old) g[4].year = g[0];
                    held = next;
                }
            }
            // 所有政权都已定月。只发布双方都存在的宗藩区间，同月多次改奉取最终状态。
            for (const q of PPol) {
                if (!q.vas.length) {
                    if (q.died !== null) q.liege = -1;
                    continue;
                }
                const log = q.vas, out: number[] = [], end = q.died ?? Infinity;
                type Term = { kind: string; protectorate?: { label: string; suffix: string } };
                const terms: (Term | null)[] = [];
                const set = (t: number, lord: number, term: Term | null = null) => {
                    if (t >= end) return;
                    if (out.length && out[out.length - 2] === t) {
                        out.length -= 2;
                        terms.pop();
                    }
                    if ((out.at(-1) ?? -1) !== lord || terms.at(-1)?.kind !== term?.kind) {
                        out.push(t, lord);
                        terms.push(term);
                    }
                };
                for (let i = 0; i < log.length; i += 2) {
                    const id = log[i+1], lord = PPol[id];
                    const from = Math.max(q.born, log[i]), to = Math.min(end, log[i+2] ?? Infinity);
                    if (!(from < to)) continue;
                    if (!lord || id === q.id) { set(from, -1); continue; }
                    const start = Math.max(from, lord.born), stop = Math.min(to, lord.died ?? Infinity);
                    if (start > from || start >= stop) set(from, -1);
                    if (start >= stop) continue;
                    set(start, id, q.subjectTerms[i / 2]);
                    if (stop < to) set(stop, -1);
                }
                q.vas = out;
                q.subjectTerms = terms;
                let curLiege = -1, currentTerm: Term | null = null;
                for (let i = 0; i < out.length && out[i] <= E; i += 2) {
                    curLiege = out[i + 1];
                    currentTerm = terms[i / 2];
                }
                q.liege = q.died === null && curLiege >= 0 && PPol[curLiege]?.died === null ? curLiege : -1;
                q.vassalKind = q.liege < 0 ? null : currentTerm?.kind ?? null;
                q.protectorate = q.liege < 0 ? null : currentTerm?.protectorate ?? null;
            }
            for (const A of alliances) {
                A.from = J(A.founders[0], A.from);
                for (const entry of A.roster) {
                    entry[1] = J(entry[0], entry[1]);
                    if (entry[2] !== null)
                        entry[2] = J(entry[0], entry[2]);
                }
                if (A.to !== null) {
                    const ends = (A.roster as [number, number, number | null][]).map(x => x[2]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
                    A.to = ends.length ? Math.max(...ends) : null;
                }
            }
            // 攻占和臣服跟随交接月。遭击退的战役必须在原守方仍控制目标时结束，
            // 允许各条战线在十年间分别发生，避免把同一国家的战报全部挤在一月。
            const battleDate = (p: any, y: any, c: any) => {
                const at = J(p, y);
                if (!c)
                    return at;
                const reserve = sailingReserve(c);
                if (c.status === 'won') {
                    const minWin = G.HistoryDate.ceil(earliest(c) + reserve + (c.preResultDays || 0) / milOut.yearDays);
                    return Math.min(E, Math.max(at, minWin));
                }
                const leave = Math.min(firstHandover.get(y * (nR + 1) + c.target) ?? Infinity, firstHandover.get(y * (nR + 1) + c.source) ?? Infinity,
                    PPol[c.attacker].died ?? Infinity, PPol[c.defender]?.died ?? Infinity,
                    changedLiege.has(K(y, c.attacker)) ? at : Infinity,
                    c.defender >= 0 && changedLiege.has(K(y, c.defender)) ? J(c.defender, y) : Infinity);
                const first = Math.ceil((Math.max(earliest(c), y - TICK) + reserve + c.preResultDays / milOut.yearDays) * 12 - 1e-7);
                const last = Math.min(G.HistoryDate.index(at), G.HistoryDate.index(leave) - 1, G.HistoryDate.index(E));
                if (last < first)
                    return Math.max(G.HistoryDate.ceil(earliest(c)), last / 12);
                const fraction = hj(h.seed + y * 7919 + c.target * 131 + c.source);
                return (first + Math.floor(fraction * (last - first + 1))) / 12;
            };
            military.refineYears(battleDate, { earliest });
            if (geoPol) for (const c of milOut.campaigns) {
                if (!c.naval) continue;
                const sailed = c.events.find((e: { type: string }) => e.type === 'march');
                if (sailed && !(military.openMonths(c.source, c.target) & (1 << (sailed.month - 1))))
                    throw Error('战役出港日期落在封冻期：' + c.id);
            }
            // 年份细化之后再对一次战史：战殁的君主，驾崩那一年本国必在交兵，否则改记病逝或寿终
            {
                const wa = warTable();
                for (const q of PPol) {
                    const R = q.rulers;
                    if (!R)
                        continue;
                    const end = q.died === null ? E : q.died;
                    for (let i = 0; i < R.length; i++) {
                        const rr = R[i];
                        if (rr[8] !== 'battle')
                            continue;
                        const endY = i + 1 < R.length ? R[i + 1][0] : end;
                        if (!wa(q.id, endY))
                            rr[8] = (rr[7] || 30) + endY - rr[0] > 62 ? 'old' : 'ill';
                    }
                }
            }
            const campaignById: any = new Map(milOut.campaigns.map((c: any) => [c.id, c]));
            const warStart = new Map();
            for (const w of holyWars.records) {
                w.started = J(w.attacker, w.started);
                if (w.ended !== null)
                    w.ended = J(w.attacker, w.ended);
                if (w.capturedYear !== undefined)
                    w.capturedYear = J(w.attacker, w.capturedYear);
                for (const entry of w.supply) {
                    const c = campaignById.get(entry.campaignId);
                    entry.year = c.resultTime;
                    w.started = Math.min(w.started, G.HistoryDate.time(c.startTime));
                }
                warStart.set(w.id, w.started);
            }
            // 编年史：跟着当事的政权（没有政权的按地点）
            for (const t of texts) {
                if (t.kind === 'pastureRaid')
                    t.occurredAt = G.HistoryDate.ceil(campaignById.get(t.campaignId).startTime);
                // 地动、火山冬和同一次决堤都按事实日，不能随国家兴亡再次回拨。
                t.year = geoPol && Number.isFinite(t.occurredAt) ? t.occurredAt :
                    t.kind === 'holyWarStart' ? warStart.get(t.war) : t.kind === 'convert' ? G.HistoryDate.ceil(t.year) : t.p !== undefined && t.p >= 0 ? J(t.p, t.year) : Jr(t.r || 0, t.year);
                for (const p of [t.p, t.q]) {
                    const pair = rebelRefs.get(p);
                    if (pair)
                        t.text = t.text.split(pair[0]).join(pair[1]);
                }
            }
        }
        // 人口结算按实记年份，不随政权年表的月度细化提前。
        texts.push(...peoples.written(nameAt),...peoples.chronicles(nameAt,E));
        if (opt.magic) D.IDEAS.forEach((I: any,k: any)=>{
            const born=D.ideaBorn[k];
            if(!I.arcane || born>E)return;
            for(const r of D.ideaOrigins[k]){
                const year=D.ideaA[k*NN+r], city=bigCity(r,year), p=owner0(r,year);
                const where=cityNamePol(city) || (p>=0 ? nameAt(p,year) : '当地聚落');
                texts.push({kind:'idea',arcane:'idea',year,r,k,city,p:p>=0?p:undefined,major:true,
                    text:where+'兴起「'+I.name+'」思潮。'+I.cause+I.desc});
            }
            // 迁都也可能令一个国家接纳当地施行的制度，按细化后的真实都城任期记账。
            for(const q of PPol){
                if(q.rebel)continue;
                for(let i=0;i<q.caps.length;i++){
                    const c=q.caps[i], r=c.r, next=q.caps[i+1]?.year ?? q.died ?? E+1;
                    const localYear=D.ideaA[k*NN+r];
                    const year=Math.max(c.year,q.born,q.rebelUntil??q.born,localYear);
                    if(year>=next || year>E)continue;
                    (q.ideaAdopt ||= []).push([k,year]);
                    if(year>q.born && year>born) {
                        const sourceRegion=year===localYear?I.via[r]:0;
                        const source=sourceRegion && cityNamePol(bigCity(sourceRegion,year));
                        const spread=sourceRegion ? '从'+(source||'邻区')+'引入' : year===c.year?'迁都后接纳':'接纳';
                        texts.push({kind:'adopt',arcane:'idea',year,r,k,p:q.id,major:q.peakN>=NAMEBIG,
                            ...(sourceRegion && {sourceRegion,regions:[sourceRegion,r]}),
                            text:nameAt(q.id,year)+spread+'「'+I.name+'」思潮。'+I.desc});
                    }
                    break;
                }
            }
        });
