/* 教会：沿着推演好的列国兴亡与信仰分布，推出每个宗教的信仰领袖（宗座 / 世俗领袖）、宗座所在与迁徙、叙任权之争。
 * 只对写有教义（doctrines）的宗教生效；教区是“某年”的查询，在页面上按当年的政治与法理现算（见 app/religion-card.js）。
 *  - 属灵领袖：宗座驻跸发源地（圣城）；圣城改宗或被异教国家占据，宗座流亡到奉本教为国教的最大国家的都城，圣城收复即还驾。
 *    宗座代代选立，尊号取自宗教库（pontiffs），重名按世代编号；宗座无处安身时为“宗座虚悬”。
 *  - 世俗领袖：据有圣城、奉本教为国教的君主兼任领袖；圣城不在信众之手时，由奉本教的最大国家承继名号，领袖即该国历代君主。
 *  - 叙任权之争：属灵领袖 + 圣职归宗教任命时，奉本教的强国君主会与宗座争夺主教任命权。 */
(function (G: any) {
    'use strict';
    const STEP = 10;
    const D10 = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    const cn = (n: number) => n < 10 ? D10[n] : n < 20 ? '十' + D10[n % 10] : n < 100 ? D10[Math.floor(n / 10)] + '十' + D10[n % 10] : String(n);
    const ordinal = (n: number) => cn(n) + '世';
    const DEFAULT_POOL = ['明德', '崇光', '守道', '弘信', '安贞', '恒约', '嘉惠', '宣化', '怀仁', '致远', '昭德', '永宁'];
    function mulberry32(a: number) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function logAt(L: any, r: number, y: number) { let lo = L.off[r], hi = L.off[r + 1] - 1, v = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L.year[m] <= y) {
            v = L.val[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return v; }
    function ownAt(O: any, r: number, y: number) { let lo = O.off[r], hi = O.off[r + 1] - 1, o = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (O.year[m] <= y) {
            o = O.owner[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return o; }
    const rowAt = (L: any, y: number) => { let c = L && L[0]; for (const x of L || []) {
        if (x[0] > y)
            break;
        c = x;
    } return c; };
    // I: { nR, E, seed, religions, relLog, own, polities, cityName(i), bigCity(r, y) → 城市下标 }
    function build(I: any) {
        const { nR, E, religions: RELS, relLog, own, polities: P } = I, out: any = [], events: any = [];
        const alive = (q: any, y: number) => y >= q.born && (q.died === null || q.died === undefined || y < q.died);
        const capRegion = (p: number, y: number) => { const c = rowAt(P[p].caps, y); return c ? c[2] : 0; };
        const nameAt = (p: number, y: number) => { const e = rowAt(P[p].names, y); return e ? e[1] : '某国'; };
        const stateRel = (p: number, y: number) => P[p].theo !== undefined && P[p].theo !== null && y >= P[p].theo && P[p].theoRel >= 0 ? P[p].theoRel : logAt(relLog, capRegion(p, y), y);
        const place = (r: number, y: number) => { const c = I.bigCity ? I.bigCity(r, y) : -1; return c >= 0 ? I.cityName(c, y) : ''; };
        // 每十年一张“各国疆土大小、国教”的表，所有宗教共用
        const years: any = [];
        let y0 = Infinity;
        RELS.forEach((F: any) => { if (F.doctrines && F.doctrines.head !== 'none' && F.founded < y0)
            y0 = F.founded; });
        if (!isFinite(y0))
            return { faiths: RELS.map(() => null), events };
        for (let y = Math.ceil(y0 / STEP) * STEP; y <= E; y += STEP)
            years.push(y);
        if (!years.length || years[years.length - 1] < E)
            years.push(E);
        const sizeAt = years.map((y: any) => { const n: any = new Map(); for (let r = 1; r <= nR; r++) {
            const o = ownAt(own, r, y);
            if (o >= 0)
                n.set(o, (n.get(o) || 0) + 1);
        } return n; });
        const biggestOf = (k: any, f: any, skip: any) => { let best = -1, bn = 0; for (const [p, n] of sizeAt[k]) {
            if (p === skip || !alive(P[p], years[k]) || P[p].rtype && years[k] >= P[p].rebelSince && (P[p].rebelUntil == null || years[k] < P[p].rebelUntil))
                continue;
            if (n > bn && stateRel(p, years[k]) === f) {
                bn = n;
                best = p;
            }
        } return best; };
        RELS.forEach((F: any, f: any) => {
            const d = F.doctrines;
            if (!d || d.head === 'none' || !F.origin) {
                out.push(null);
                return;
            }
            const rnd = mulberry32(((I.seed | 0) ^ 0x51ab) + f * 7919), headTitle = (d.head === 'temporal' ? F.clergy && (F.clergy.ruler || F.clergy.head) : F.clergy && F.clergy.head) || (d.head === 'temporal' ? '领袖' : '宗座');
            const end = F.extinct != null ? F.extinct : E;
            const see: any = [], heads: any = [], ev = (y: any, kind: any, o: any) => events.push(Object.assign({ year: y, kind, religion: f, major: false }, o));
            if (d.head === 'spiritual') {
                let seat = F.origin, seatP = -1, miss = 0;
                see.push([F.founded, seat, ownAt(own, seat, F.founded), 'origin']);
                for (let k = 0; k < years.length; k++) {
                    const y = years[k];
                    if (y <= F.founded || y > end)
                        continue;
                    const o = ownAt(own, F.origin, y), home = logAt(relLog, F.origin, y) === f && (o < 0 || stateRel(o, y) === f || F.kind === 'heresy' || y - F.founded < 200);
                    if (home) {
                        miss = 0;
                        if (seat !== F.origin) {
                            const from = seat;
                            seat = F.origin;
                            seatP = -1;
                            see.push([y, seat, o, 'return']);
                            ev(y, 'seeReturn', { r: seat, p: o >= 0 ? o : undefined, text: `${headTitle}还驾${place(seat, y) || F.holy || '圣城'}，${F.name}宗座重归圣地` + (from < 0 ? '，结束虚悬' : '') });
                        }
                        continue;
                    }
                    // 现驻地仍在信众国家手里就不动
                    const so = seat > 0 ? ownAt(own, seat, y) : -1;
                    if (seat > 0 && seat !== F.origin && so >= 0 && stateRel(so, y) === f && logAt(relLog, seat, y) === f && capRegion(so, y) === seat)
                        continue;
                    const b = biggestOf(k, f, -2), r = b >= 0 ? capRegion(b, y) : -1;
                    if (b >= 0 && r > 0) {
                        miss = 0;
                        if (r !== seat) {
                            const kind = seat === F.origin ? 'exile' : 'move';
                            seat = r;
                            seatP = b;
                            see.push([y, r, b, kind]);
                            ev(y, 'seeMove', { r, p: b, major: kind === 'exile', text: kind === 'exile' ? `圣城${place(F.origin, y) || F.holy || ''}落入异教之手，${F.name}${headTitle}流亡${nameAt(b, y)}都城${place(r, y)}` : `${F.name}${headTitle}移驻${nameAt(b, y)}都城${place(r, y)}` });
                        }
                    }
                    else if (seat !== -1 && ++miss >= 3) {
                        miss = 0;
                        seat = -1;
                        seatP = -1;
                        see.push([y, -1, -1, 'vacant']);
                        ev(y, 'seeVacant', { r: F.origin, text: `${F.name}失去一切信众国家的庇护，${headTitle}之位虚悬` });
                    }
                }
                // 历代宗座：在位 5～31 年；宗座虚悬期间不选立
                const pool = (F.pontiffs && F.pontiffs.length ? F.pontiffs : DEFAULT_POOL), cnt: any = new Map();
                const seatAt = (y: number) => { let s = see[0]; for (const x of see) {
                    if (x[0] > y)
                        break;
                    s = x;
                } return s; };
                let y = F.founded, guard = 0;
                while (y < end && guard++ < 2000) {
                    const s = seatAt(y);
                    if (s[1] < 0) {
                        const nx = see.find((x: any) => x[0] > y && x[1] > 0);
                        if (!nx)
                            break;
                        y = nx[0];
                        continue;
                    }
                    const len = Math.round((5 + rnd() * 26) * 12) / 12, nm = pool[Math.floor(rnd() * pool.length)], c = (cnt.get(nm) || 0) + 1;
                    cnt.set(nm, c);
                    let to = Math.min(end, y + len);
                    const vac = see.find((x: any) => x[0] > y && x[0] < to && x[1] < 0);
                    if (vac)
                        to = vac[0];
                    heads.push({ from: y, to: to >= E && F.extinct == null ? null : to, name: nm + ordinal(c), seat: s[1] });
                    y = to + (rnd() < 0.3 ? 1 / 12 * Math.ceil(rnd() * 8) : 0);
                }
                // 叙任权之争：奉本教的最大国家（不含宗座驻地之主）与宗座争夺主教任命权
                if (d.appointment === 'spiritual') {
                    let last = F.founded + 150;
                    for (let k = 0; k < years.length; k++) {
                        const y2 = years[k];
                        if (y2 < last + 180 || y2 > end)
                            continue;
                        const s = seatAt(y2);
                        if (s[1] < 0)
                            continue;
                        const so = ownAt(own, s[1], y2), b = biggestOf(k, f, so);
                        if (b < 0 || (sizeAt[k].get(b) || 0) < 12 || rnd() > 0.35)
                            continue;
                        last = y2;
                        const h = heads.find((x: any) => x.from <= y2 && (x.to === null || x.to > y2)), win = rnd() < 0.55;
                        ev(y2, 'investiture', { r: capRegion(b, y2), p: b, major: true, text: `叙任权之争：${nameAt(b, y2)}君主与${F.name}${headTitle}${h ? h.name : ''}争夺主教任命权，` + (win ? `${headTitle}以绝罚相胁，君主屈服` : `君主另立主教，${headTitle}被迫让步`) });
                    }
                }
            }
            else { // 世俗领袖：圣城之主，或奉本教的最大国家
                let holder = -1, since = F.founded, miss = 0;
                const periods: any = [];
                for (let k = 0; k < years.length; k++) {
                    const y = years[k];
                    if (y < F.founded || y > end)
                        continue;
                    const o = ownAt(own, F.origin, y);
                    let nh = -1;
                    if (o >= 0 && stateRel(o, y) === f)
                        nh = o;
                    else if (holder >= 0 && alive(P[holder], y) && stateRel(holder, y) === f)
                        nh = holder;
                    else
                        nh = biggestOf(k, f, -2);
                    if (nh < 0 && holder >= 0 && alive(P[holder], y) && ++miss < 3)
                        nh = holder;
                    else if (nh >= 0)
                        miss = 0;
                    if (nh !== holder) {
                        if (holder >= 0)
                            periods.push([since, y, holder]);
                        if (nh >= 0) {
                            ev(y, 'headTransfer', { r: capRegion(nh, y), p: nh, major: holder >= 0, text: holder >= 0 ? `${headTitle}名号由${nameAt(holder, y)}转入${nameAt(nh, y)}，其君主兼领${F.name}` : `${nameAt(nh, y)}君主始称${headTitle}，兼领${F.name}` });
                            see.push([y, capRegion(nh, y), nh, holder >= 0 ? 'move' : 'origin']);
                        }
                        else {
                            ev(y, 'seeVacant', { r: F.origin, text: `奉${F.name}的国家尽数覆亡或改宗，${headTitle}名号中绝` });
                            see.push([y, -1, -1, 'vacant']);
                        }
                        holder = nh;
                        since = y;
                    }
                }
                if (holder >= 0)
                    periods.push([since, F.extinct != null ? end : null, holder]);
                for (const [a, b, p] of periods) {
                    const L = P[p].rulers || [], stop = b === null ? Math.min(end, P[p].died == null ? end : P[p].died) : Math.min(end, b);
                    if (a >= stop)
                        continue;
                    for (let i = 0; i < L.length; i++) {
                        const s0 = L[i][0], s1 = i + 1 < L.length ? L[i + 1][0] : (P[p].died == null ? end : P[p].died);
                        if (s1 <= a || s0 >= stop)
                            continue;
                        const ongoing = b === null && F.extinct == null && i + 1 >= L.length && P[p].died == null;
                        heads.push({ from: Math.max(a, s0), to: ongoing ? null : Math.min(stop, s1), name: L[i][1], polity: p, seat: capRegion(p, Math.max(a, s0)) });
                    }
                    if (!L.length)
                        heads.push({ from: a, to: b === null && F.extinct == null ? null : stop, name: nameAt(p, a) + '君主', polity: p, seat: capRegion(p, a) });
                }
            }
            out.push({ headTitle, see, heads });
        });
        return { faiths: out, events };
    }
    G.HistoryChurch = { build, ordinal };
})(typeof self !== 'undefined' ? self : this);
