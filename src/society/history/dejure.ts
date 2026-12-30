/* 法理推演：沿着已经推演好的列国兴亡，逐十年推出“法理上的头衔”——王国、帝国，以及帝国之间的法统承继。
 * 层级：区块 → 法理王国 → 法理帝国；帝国之上还有“法统”：在旧帝国法理之内兴起的新帝国，法理上仍是旧帝国的一部分
 * （东西罗马分治后各自是罗马的一半；神圣罗马帝国立在西罗马的法理之上，法理上依旧属于西罗马）。
 * 规则（仿 CK3 的法理图，按这颗星球的推演改写）：
 *  - 法理与持有者无关：头衔无人持有只是“空缺”，法理照旧存在；只有法理之地被洗尽、或下辖王国尽数离去，头衔才消亡。
 *  - 法理连成一片：王国、帝国的法理只能沿陆路或狭窄海峡相连（海峡 ≤ STRAIT km）；洗法理只发生在接壤处，
 *    被割断的残片并入四周的法理，被一国四面包围的小王国（国中之国）并入包围它的王国，被一个帝国包围的王国并入该帝国。
 *  - 立国：称王而无王国者，先重建境内空缺的旧王国；否则以都城为中心、取连成一片的无主之地立新王国。
 *  - 称帝：先承继境内空缺的旧帝国（复辟，或握有其根本王国）；否则若立足之地在某个帝国的法理之内，
 *    新帝国作为它的“承继帝国”从中析出（旧帝国仍在位 → 东西分治；旧帝国已空缺 → 新帝国立在旧法统之上）；
 *    都不在任何帝国之内，才另开新的法统。
 *  - 洗法理：一片土地被同一位君主连续统治，而法理头衔不在他（或其藩属）手中：无法理 30 年、空缺头衔 60 年、他人头衔 120 年
 *    后并入他接壤的王国。王国过半落入某位皇帝之手：无帝国 50 年、同一法统内 60 / 100 年、跨法统 100 / 150 年后并入其帝国；
 *    帝国的根本王国（帝都所在）在帝号犹存时不会被洗走，帝号空缺也要 250 年。
 *  - 法统形态：帝国定型时（立国后 100 年）看它法理之内的地形，决定帝位怎样运转——
 *    大一统（平原大河、四通八达）：皇帝须真正称帝；崩解后谁收复三成半的旧土就重登同一个帝位，各分治的半边并回一统，分久必合；
 *    共主邦联（山地破碎、关隘林立）：最高帝国头衔只有一个，诸邦各自独立，推法理之内最强的王者为共主（选立，不必称帝）；
 *      邦联之内新起的皇帝不另立帝国、也不东西分治，只能承继或争夺这个共主之位；同一共主据有六成法理达 200 年，
 *      完成帝国改革，转为大一统（神圣罗马帝国式）；
 *    松散宗主（门户向草原敞开、异族一再入侵）：据有帝都的王者即为宗主，诸王国来去自由，外族入主帝都也就承继帝号（印度式）；
 *    草原汗统（牧地为主）：号令草原诸部的游牧君主即为大汗，诸部离散帝号空缺，下一位雄主再起。 */
(function (G: any) {
    'use strict';
    const STEP = 10;
    const DRIFT_R = [30, 60, 120];
    const DRIFT_K = { none: 50, famVac: 60, famHeld: 100, vac: 100, held: 150, coreVac: 250 };
    const FOLD_N = 3, KING_MIN = 4, STRAIT = 160, HOLE_MAX = 6, FOUND_WAIT = 50, RESTORE_F = 0.5, RENOVATIO_F = 0.6;
    const DIRS = ['东', '西', '南', '北'], OPP: Record<string, string> = { 东: '西', 西: '东', 南: '北', 北: '南' };
    const FORM_NAME: Record<string, string> = { unitary: '大一统', confed: '共主邦联', suzerain: '松散宗主', steppe: '草原汗统' };
    const FORM_HOLDER: Record<string, string> = { unitary: '皇帝', confed: '共主', suzerain: '宗主', steppe: '大汗' };
    const FORM_DESC: Record<string, string> = { unitary: '平原大河、四通八达：帝国崩解后，收复旧土的强国重登同一帝位，分久必合', confed: '山地破碎、关隘林立：诸邦各自独立，名义上共奉一位选立的共主；共主久据过半法理可推行帝国改革，归于一统',
        suzerain: '门户向草原敞开、异族一再入侵：据有帝都者为宗主，诸王国松散来去，外族入主帝都也就承继帝号', steppe: '草原牧地为主：号令诸部的游牧君主即为大汗，诸部离散则帝号空缺，等下一位雄主再起' };
    const FORM_AT = 100, REFORM_YEARS = 200, REFORM_SHARE = 0.6;
    function hsl(h: number,s: number,l: number): number[] { h = ((h % 360) + 360) % 360 / 360; const f = (n: number) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
    function rowAt(L: any,y: number) { if (!L || !L.length)
        return null; let r = L[0]; for (const x of L) {
        if (x[0] > y)
            break;
        r = x;
    } return r; }
    function build(I: any) {
        const nR = I.nR, P = I.polities, O = I.own, E = I.E;
        const polStride = Math.max(65536, P.length + 1);
        let y0 = Infinity;
        for (let i = 0; i < O.year.length; i++)
            if (O.year[i] < y0)
                y0 = O.year[i];
        if (!isFinite(y0))
            y0 = 0;
        y0 = Math.floor(y0 / STEP) * STEP;
        // ---------- 法理意义上的相邻：陆路接壤，或隔一道狭窄海峡 ----------
        const aOff = new Int32Array(nR + 2), aL = [];
        for (let r = 1; r <= nR; r++) {
            aOff[r] = aL.length;
            for (let j = I.off[r]; j < I.off[r + 1]; j++) {
                const e = I.edges && I.eid ? I.edges[I.eid[j]] : null;
                if (!e || !e.sea || e.km <= STRAIT)
                    aL.push(I.nbr[j]);
            }
        }
        aOff[nR + 1] = aL.length;
        const aNb = Int32Array.from(aL);
        const coast = I.coast || new Uint8Array(nR + 1);
        const TR = I.terrain || null, rugR = new Float32Array(nR + 1).fill(0.5), pasR = new Float32Array(nR + 1), rivR = new Uint8Array(nR + 1);
        if (TR) {
            const raw = new Float64Array(nR + 1), ord = [];
            for (let r = 1; r <= nR; r++) {
                let s0 = 0, n0 = 0;
                for (let j = I.off[r]; j < I.off[r + 1]; j++) {
                    const e = I.edges[I.eid[j]];
                    if (!e.sea) {
                        s0 += e.rough || 0;
                        n0++;
                    }
                }
                raw[r] = (TR.slope[r] || 0) * 20 + (n0 ? s0 / n0 : 0);
                if (TR.weight[r] > 0)
                    ord.push(r);
                pasR[r] = TR.pasture[r] || 0;
                rivR[r] = (TR.river[r] || 0) >= 3 ? 1 : 0;
            }
            ord.sort((a: number, b: number) => raw[a] - raw[b] || a - b);
            ord.forEach((r: number, i: number) => rugR[r] = ord.length > 1 ? i / (ord.length - 1) : 0.5);
        }
        const STEPPE = 0.45;
        const cx = I.cx, cy = I.cy, FW = I.FW || 0;
        // ---------- 政权在某年的身份 ----------
        const alive = (q: any,y: number) => y >= q.born && (q.died === null || q.died === undefined || y < q.died);
        const rebel = (q: any,y: number) => !!q.rtype && y >= q.rebelSince && (q.rebelUntil === null || q.rebelUntil === undefined || y < q.rebelUntil);
        const loose = (q: any,y: number) => !!q.loose && (q.looseUntil === null || q.looseUntil === undefined || y < q.looseUntil);
        const emperor = (q: any,y: number) => { const L = q.emp; if (!L || !alive(q, y))
            return false; for (let i = 0; i < L.length; i += 2)
            if (y >= L[i] && (L[i + 1] === null || L[i + 1] === undefined || y < L[i + 1]))
                return true; return false; };
        const king = (q: any,y: number) => alive(q, y) && !rebel(q, y) && !loose(q, y) && ((q.king !== undefined && q.king !== null && y >= q.king) || emperor(q, y));
        const kingSince = (q: any) => q.king !== undefined && q.king !== null ? q.king : q.emp && q.emp.length ? q.emp[0] : Infinity;
        function liege(q: any,y: number) { const V = q.vas; if (!V || !V.length)
            return -1; let l = -1; for (let i = 0; i < V.length; i += 2) {
            if (V[i] > y)
                break;
            l = V[i + 1];
        } return l; }
        function country(p: any,y: number) { const q = P[p]; if (!rebel(q, y) || !q.rebelTargets || !q.rebelTargets.length)
            return p; let t = q.rebelTargets[0][1]; for (const [at, to] of q.rebelTargets) {
            if (at > y)
                break;
            t = to;
        } return t >= 0 ? t : p; }
        function realm(p: any,y: number) { let x = p; for (let g = 0; g < 8; g++) {
            const l = liege(P[x], y);
            if (l < 0 || l === x)
                break;
            x = l;
        } return x; }
        const titleWords = (q: any,y: number) => { const r = rowAt(q.titlesLog, y); return (r && r[1]) || {}; };
        const shortAt = (q: any,y: number) => { const r = rowAt(q.names, y); return r ? [r[1], r[2] || r[1]] : [q.short || '', q.bare || q.short || '']; };
        const capAt = (q: any,y: number) => { const r = rowAt(q.caps, y); return r ? r[2] : -1; };
        // ---------- 状态 ----------
        const T: any[] = [];
        const dk = new Int32Array(nR + 1).fill(-1);
        const cr = new Float64Array(nR + 1), cT = new Int32Array(nR + 1).fill(-1);
        const own = new Int32Array(nR + 1).fill(-1), ptr = new Int32Array(nR + 1), top = new Int32Array(nR + 1).fill(-1);
        for (let r = 1; r <= nR; r++)
            ptr[r] = O.off[r];
        const events: any[] = [];
        const ev = (y: number,kind: string,o: any) => events.push(Object.assign({ y, kind }, o));
        const held = new Map();
        const hold = (t: number,p: any,y: number) => { const X = T[t]; if (X.holder === p)
            return; if (X.holder >= 0) {
            const s = held.get(X.holder);
            if (s)
                s.delete(t);
        } X.holder = p; X.holders.push([y, p]); if (p >= 0) {
            if (!held.has(p))
                held.set(p, new Set());
            held.get(p).add(t);
            X.vacant = null;
        }
        else
            X.vacant = y; };
        function newTitle(rank: string,p: any,y: number,cap: any,nm?: any) {
            const q = P[p], W = titleWords(q, y), [s0, b0] = shortAt(q, y), nomadNow = q.nomad && !(q.settled !== undefined && q.settled !== null && y >= q.settled);
            const suffix = nm ? nm.suffix : rank === 'e' ? ((nomadNow && W.nomadEmpire) || W.empire || '帝国') : (W.kingdom || '王国');
            const s = nm ? nm.short : s0, b = nm ? nm.bare : b0;
            const t = T.length;
            T.push({ id: t, rank, short: s, bare: b, suffix, name: s + suffix, color: q.color, founder: p, created: y, destroyed: null, cap, holder: -1, holders: [], vacant: y, emp: -1, empLog: [], parent: -1, parentLog: [], core: -1, alias: [], form: null, formLog: [], formAt: null, terrain: null, reignP: -1, reignSince: null, size: 0 });
            hold(t, p, y);
            return t;
        }
        const setEmp = (k: number,e: any,y: number) => { const X = T[k]; if (X.emp === e)
            return; X.emp = e; X.empLog.push([y, e]); };
        const setParent = (e: number,p: any,y: number) => { const X = T[e]; if (X.parent === p)
            return; X.parent = p; X.parentLog.push([y, p]); };
        const rootOf = (e: number) => { let x = e; for (let g = 0; g < 12 && x >= 0 && T[x].parent >= 0; g++)
            x = T[x].parent; return x; };
        const famHas = (f: number,e: number) => { for (let x = e, g = 0; x >= 0 && g < 12; x = T[x].parent, g++)
            if (x === f)
                return true; return false; };
        function destroy(t: number,y: number,why: string) {
            const X = T[t];
            if (X.destroyed !== null)
                return;
            X.destroyed = y;
            hold(t, -1, y);
            ev(y, 'destroy', { t, why });
            if (X.rank === 'k') {
                for (let r = 1; r <= nR; r++)
                    if (dk[r] === t)
                        dk[r] = -1;
                setEmp(t, -1, y);
            }
            else {
                for (const K of T)
                    if (K.rank === 'k' && K.emp === t)
                        setEmp(K.id, X.parent, y);
                for (const C of T)
                    if (C.rank === 'e' && C.parent === t)
                        setParent(C.id, X.parent, y);
            }
        }
        // ---------- 区块集合的工具：连通块、外缘 ----------
        const mark = new Int32Array(nR + 1);
        let stamp = 0;
        function grow(seed: number,inSet: any) { stamp++; const out = [seed]; mark[seed] = stamp; for (let i = 0; i < out.length; i++) {
            const r = out[i];
            for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                const b = aNb[j];
                if (mark[b] !== stamp && inSet(b)) {
                    mark[b] = stamp;
                    out.push(b);
                }
            }
        } return out; }
        function stampSet(S: number[]) { stamp++; for (const r of S)
            mark[r] = stamp; }
        // 被唯一一个王国包围（不临海、不接无法理之地）→ 返回那个王国，否则 -1；调用前须用 grow / stampSet 标好 S
        function enclaveOf(S: number[]) { let K2 = -2; for (const r of S) {
            if (coast[r])
                return -1;
            for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                const b = aNb[j];
                if (mark[b] === stamp)
                    continue;
                const k = dk[b];
                if (k < 0)
                    return -1;
                if (K2 === -2)
                    K2 = k;
                else if (K2 !== k)
                    return -1;
            }
        } return K2 >= 0 ? K2 : -1; }
        function kAdjBuild() { const m = new Map(); for (let r = 1; r <= nR; r++) {
            const a = dk[r];
            if (a < 0)
                continue;
            let s = m.get(a);
            for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                const b = dk[aNb[j]];
                if (b !== a) {
                    if (!s)
                        m.set(a, s = new Set());
                    s.add(b);
                }
            }
        } return m; }
        // 分治出来的帝国按方位得名；这个方位名已被同一法统下的另一半占用时，用立国者自己的国号
        const dirName = (H: any,d0: any) => {
            if (DIRS.includes((H.short || '')[0]) || (H.alias.length && H.alias[H.alias.length - 1][1]))
                return null; // 已是“东×”“西×”的半边再分：不叠方位，用立国者自己的国号
            const nm = d0 + H.short + H.suffix;
            for (const C of T)
                if (C.rank === 'e' && C.destroyed === null && rootOf(C.id) === rootOf(H.id) && (C.name === nm || (C.alias.length && C.alias[C.alias.length - 1][1] === nm)))
                    return null;
            return { short: d0 + H.short, bare: d0 + H.bare, suffix: H.suffix };
        };
        // 法统形态：按帝国直属法理的地形判定
        function judgeForm(e: any,y: number) {
            const X = T[e];
            if (!TR)
                return 'unitary';
            let n = 0, rg = 0, pa = 0, pl = 0, bd = 0, st = 0;
            stamp++;
            for (let r = 1; r <= nR; r++) {
                const k = dk[r];
                if (k >= 0 && T[k].emp === e)
                    mark[r] = stamp;
            }
            for (let r = 1; r <= nR; r++) {
                if (mark[r] !== stamp)
                    continue;
                n++;
                rg += rugR[r];
                pa += pasR[r];
                if (rivR[r] && rugR[r] < 0.45)
                    pl++;
                for (let j = I.off[r]; j < I.off[r + 1]; j++) {
                    const e2 = I.edges[I.eid[j]];
                    if (e2.sea)
                        continue;
                    const b = I.nbr[j];
                    if (mark[b] === stamp)
                        continue;
                    bd++;
                    if (pasR[b] >= STEPPE)
                        st++;
                }
            }
            if (!n)
                return X.form || 'unitary';
            rg /= n;
            pa /= n;
            pl /= n;
            const ex = bd ? st / bd : 0, fq = P[X.founder], nomadF = fq && fq.nomad && !(fq.settled !== undefined && fq.settled !== null && y >= fq.settled);
            X.terrain = { rug: Math.round(rg * 100) / 100, pasture: Math.round(pa * 100) / 100, plain: Math.round(pl * 100) / 100, exposure: Math.round(ex * 100) / 100 };
            if (pa >= 0.42 || (nomadF && pa >= 0.25))
                return 'steppe';
            if (rg >= 0.55)
                return 'confed';
            if (ex >= 0.18 && pa >= 0.12)
                return 'suzerain';
            return 'unitary';
        }
        function setForm(e: any,f: string,y: number,why?: string) { const X = T[e]; if (X.form === f)
            return; const from = X.form; X.form = f; X.formLog.push([y, f]); if (from && why)
            ev(y, 'form', { t: e, form: f, from, why }); }
        // 天下复归一统：大一统帝国光复后，法统之下空缺或同属一人的分治帝国并回本统，方位别称取消
        function reunify(e: any,p: any,y: number) {
            const X = T[e];
            let n = 0;
            for (const C of T) {
                if (C.rank !== 'e' || C.destroyed !== null || C.id === e || !famHas(e, C.id))
                    continue;
                if (C.holder >= 0 && realm(C.holder, y) !== p)
                    continue;
                for (const K of T)
                    if (K.rank === 'k' && K.emp === C.id)
                        setEmp(K.id, e, y);
                n++;
                destroy(C.id, y, 'reunify');
            }
            if (X.alias.length && X.alias[X.alias.length - 1][1])
                X.alias.push([y, null, null]);
            if (n)
                ev(y, 'reunify', { t: e, p, n });
        }
        // 谁有资格持有某个帝国头衔
        function eligE(X: any,p: any,y: number) {
            const q = P[p];
            if (!alive(q, y))
                return false;
            if (emperor(q, y))
                return true;
            if (realm(p, y) !== p || rebel(q, y))
                return false;
            if (X.form === 'confed')
                return king(q, y);
            if (X.form === 'suzerain')
                return king(q, y) && X.cap > 0 && top[X.cap] === p;
            if (X.form === 'steppe')
                return !!q.nomad && (king(q, y) || loose(q, y));
            return false;
        }
        const dirOf = (from: any,to: any) => { if (!cx || from <= 0 || to <= 0)
            return ''; let dx = cx[to] - cx[from]; if (FW) {
            if (dx > FW / 2)
                dx -= FW;
            if (dx < -FW / 2)
                dx += FW;
        } const dy = cy[to] - cy[from]; return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? '东' : '西') : (dy >= 0 ? '南' : '北'); };
        const logR: any[] = Array.from({ length: nR + 1 }, () => []), last = new Int32Array(nR + 1).fill(-2);
        const kc = [], kT = [], pc = new Map();
        const adj: any[] = [];
        let stepN = 0;
        const link = (a: any,b: any) => { if (a < 0 || b < 0 || a === b)
            return; (adj[a] || (adj[a] = new Set())).add(b); (adj[b] || (adj[b] = new Set())).add(a); };
        const years = [];
        for (let y = y0; y < E; y += STEP)
            years.push(y);
        years.push(E);
        let prevY = y0, sz = new Int32Array(0);
        const recount = () => { sz = new Int32Array(T.length); for (let r = 1; r <= nR; r++)
            if (dk[r] >= 0)
                sz[dk[r]]++; for (const X of T)
            X.size = X.rank === 'k' ? sz[X.id] : 0; };
        const kingsHeld = (p: any) => { const s = held.get(p); if (!s)
            return []; const o = []; for (const t of s)
            if (T[t].rank === 'k')
                o.push(t); return o; };
        const empsHeld = (p: any) => { const s = held.get(p); if (!s)
            return []; const o = []; for (const t of s)
            if (T[t].rank === 'e')
                o.push(t); return o; };
        for (const y of years) {
            const dt = Math.max(0, y - prevY);
            prevY = y;
            // 1. 本年各区块的主人与所属君主
            const topCache = new Map();
            const topOf = (o: any) => { let v = topCache.get(o); if (v === undefined) {
                v = realm(country(o, y), y);
                topCache.set(o, v);
            } return v; };
            const nOwn = new Map(), nTop = new Map();
            for (let r = 1; r <= nR; r++) {
                const b = O.off[r + 1];
                let i = ptr[r];
                while (i < b && O.year[i] <= y)
                    i++;
                ptr[r] = i;
                const o = i > O.off[r] ? O.owner[i - 1] : -1;
                own[r] = o;
                if (o >= 0 && alive(P[o], y)) {
                    const c = country(o, y);
                    top[r] = topOf(o);
                    nOwn.set(c, (nOwn.get(c) || 0) + 1);
                    nTop.set(top[r], (nTop.get(top[r]) || 0) + 1);
                }
                else {
                    own[r] = -1;
                    top[r] = -1;
                }
            }
            // 2. 失去资格的持有者：头衔空缺（法理不受影响）
            for (const X of T) {
                if (X.destroyed !== null || X.holder < 0)
                    continue;
                const q = P[X.holder];
                if (!alive(q, y) || (X.rank === 'e' ? !eligE(X, X.holder, y) : !king(q, y))) {
                    const prevHolder = X.holder;
                    hold(X.id, -1, y);
                    ev(y, 'vacate', { t: X.id, p: prevHolder });
                }
            }
            // 3. 每个王国：法理之地落在谁手中
            recount();
            const buildByTitle = () => {
                const share = new Map<number, number>();
                for (let r = 1; r <= nR; r++) {
                    const t = dk[r];
                    if (t >= 0 && top[r] >= 0) {
                        const k = t * polStride + top[r];
                        share.set(k, (share.get(k) || 0) + 1);
                    }
                }
                const out = new Map<number, [number, number][]>();
                for (const [k, n] of share) {
                    const t = Math.floor(k / polStride), p = k % polStride;
                    let a = out.get(t);
                    if (!a)
                        out.set(t, a = []);
                    a.push([p, n]);
                }
                for (const a of out.values())
                    a.sort((u, v) => v[1] - u[1] || u[0] - v[0]);
                return out;
            };
            let byTitle = buildByTitle();
            for (const X of T)
                if (X.rank === 'k' && X.destroyed === null && sz[X.id] === 0 && y > X.created)
                    destroy(X.id, y, 'washed');
            // 4. 认领空缺王国 / 篡夺（过半法理之地在手，原持有者已所剩无几）
            for (const X of T) {
                if (X.rank !== 'k' || X.destroyed !== null)
                    continue;
                const a = byTitle.get(X.id);
                if (!a || !a.length)
                    continue;
                const [p, n] = a[0], f = n / sz[X.id], capOwner = X.cap > 0 ? top[X.cap] : -1;
                if (!king(P[p], y))
                    continue;
                if (X.holder < 0) {
                    if (f >= 0.5 || (f >= 0.35 && capOwner === p)) {
                        hold(X.id, p, y);
                        ev(y, 'claim', { t: X.id, p });
                    }
                    continue;
                }
                const h = X.holder, hTop = realm(h, y);
                if (hTop === p)
                    continue;
                let hn = 0;
                for (const [pp, nn] of a)
                    if (pp === hTop)
                        hn = nn;
                if (f >= 0.5 && hn / sz[X.id] < 0.3 && (capOwner === p || f >= 0.7)) {
                    hold(X.id, p, y);
                    ev(y, 'usurp', { t: X.id, p, q: h });
                }
            }
            // 5. 称王而无王国者：重建旧头衔，或以都城为中心取连成一片的土地立新王国
            let foundedKingdom = false;
            for (const [p, n] of nOwn) {
                const q = P[p];
                if (n < KING_MIN || !king(q, y) || realm(p, y) !== p || kingsHeld(p).length)
                    continue;
                const cnt = new Map();
                for (let r = 1; r <= nR; r++)
                    if (top[r] === p && dk[r] >= 0 && T[dk[r]].holder < 0)
                        cnt.set(dk[r], (cnt.get(dk[r]) || 0) + 1);
                let best = -1, bn = 0;
                for (const [t, c] of cnt)
                    if (c > bn || (c === bn && t < best)) {
                        best = t;
                        bn = c;
                    }
                if (best >= 0 && (bn >= 0.5 * n || bn >= 0.5 * sz[best])) {
                    hold(best, p, y);
                    ev(y, 'claim', { t: best, p, restore: true });
                    continue;
                }
                const mineR = (r: any) => own[r] >= 0 && country(own[r], y) === p;
                let cap = capAt(q, y);
                if (!(cap > 0 && mineR(cap))) {
                    cap = -1;
                    for (let r = 1; r <= nR; r++)
                        if (mineR(r)) {
                            cap = r;
                            break;
                        }
                }
                if (cap < 0)
                    continue;
                const free = (r: any) => mineR(r) && (dk[r] < 0 || (T[dk[r]].holder < 0 && dk[r] !== best));
                let S = grow(cap, free), K2 = enclaveOf(S);
                if (S.length < KING_MIN) { // 无主之地不够：称王够久、本土连成一片够大，才从他人法理中划出
                    if (y - kingSince(q) < FOUND_WAIT)
                        continue;
                    S = grow(cap, mineR);
                    K2 = enclaveOf(S);
                    if (S.length < 2 * KING_MIN)
                        continue;
                }
                if (K2 >= 0) {
                    let inK2 = 0;
                    for (const r of S)
                        if (dk[r] === K2)
                            inK2++;
                    if (S.length < sz[K2] - inK2)
                        continue;
                } // 不立国中之国
                const t = newTitle('k', p, y, cap);
                foundedKingdom = true;
                ev(y, 'kingdom', { t, p });
                for (const r of S) {
                    dk[r] = t;
                    cr[r] = 0;
                    cT[r] = -1;
                }
                kc[t] = 0;
                kT[t] = -1;
            }
            recount();
            if (foundedKingdom) byTitle = buildByTitle();
            // 6. 称帝而无帝国者：复辟旧帝国 / 在旧法统之内析出承继帝国 / 另开新法统
            let kAdj = kAdjBuild();
            const famSize = new Map(), dirSize = new Map(), famShare = new Map(), dirShare = new Map();
            for (let r = 1; r <= nR; r++) {
                const k = dk[r];
                if (k < 0)
                    continue;
                const e = T[k].emp;
                if (e < 0)
                    continue;
                const f = rootOf(e);
                dirSize.set(e, (dirSize.get(e) || 0) + 1);
                famSize.set(f, (famSize.get(f) || 0) + 1);
                if (top[r] >= 0) {
                    const a = e * polStride + top[r], b = f * polStride + top[r];
                    dirShare.set(a, (dirShare.get(a) || 0) + 1);
                    famShare.set(b, (famShare.get(b) || 0) + 1);
                }
            }
            for (const [p] of nTop) {
                const q = P[p];
                if (!emperor(q, y) || realm(p, y) !== p || empsHeld(p).length)
                    continue;
                // 皇帝先收回过半在手的王国
                for (const X of T) {
                    if (X.rank !== 'k' || X.destroyed !== null || X.holder === p)
                        continue;
                    const a = byTitle.get(X.id);
                    if (!a || !a.length || a[0][0] !== p || a[0][1] < 0.5 * Math.max(1, sz[X.id]))
                        continue;
                    if (X.holder >= 0 && realm(X.holder, y) === p)
                        continue;
                    const prevHolder = X.holder;
                    hold(X.id, p, y);
                    ev(y, prevHolder < 0 ? 'claim' : 'usurp', prevHolder < 0 ? { t: X.id, p } : { t: X.id, p, q: prevHolder });
                }
                const mine = kingsHeld(p);
                // 复辟：先看最上层的空缺法统（重归一统），再看直属的空缺帝国
                let restore = -1;
                for (const X of T) {
                    if (X.rank !== 'e' || X.destroyed !== null || X.holder >= 0 || X.parent >= 0)
                        continue;
                    const n = famShare.get(X.id * polStride + p) || 0;
                    if (n >= (X.form === 'unitary' ? 0.35 : RENOVATIO_F) * (famSize.get(X.id) || 1)) {
                        restore = X.id;
                        break;
                    }
                }
                if (restore < 0) {
                    let bf = 0;
                    for (const X of T) {
                        if (X.rank !== 'e' || X.destroyed !== null || X.holder >= 0)
                            continue;
                        const n = dirShare.get(X.id * polStride + p) || 0, size = dirSize.get(X.id) || 0;
                        if (!size)
                            continue;
                        const coreMine = X.core >= 0 && mine.includes(X.core), f = n / size, need = X.form === 'unitary' || X.form === 'steppe' ? 0.35 : RESTORE_F;
                        if ((f >= need || (coreMine && f >= 0.2)) && f > bf) {
                            bf = f;
                            restore = X.id;
                        }
                    }
                }
                if (restore >= 0) {
                    hold(restore, p, y);
                    ev(y, 'claim', { t: restore, p, restore: true, renovatio: T[restore].parent < 0 && T.some((C: any) => C.rank === 'e' && C.destroyed === null && C.parent === restore) });
                    if (T[restore].form === 'unitary')
                        reunify(restore, p, y);
                    continue;
                }
                if (!mine.length)
                    continue; // 下一轮先立王国
                {
                    const k0 = capAt(q, y) > 0 && dk[capAt(q, y)] >= 0 ? dk[capAt(q, y)] : mine[0], h0 = T[k0].emp; // 共主、宗主、汗统的空位：新起的皇帝直接承继，不另立法统
                    if (h0 >= 0 && T[h0].holder < 0 && T[h0].form && T[h0].form !== 'unitary' && (dirShare.get(h0 * polStride + p) || 0) >= 0.15 * (dirSize.get(h0) || 1)) {
                        hold(h0, p, y);
                        ev(y, 'claim', { t: h0, p, restore: true });
                        continue;
                    }
                }
                const capR = capAt(q, y);
                let seed = capR > 0 && dk[capR] >= 0 && mine.includes(dk[capR]) ? dk[capR] : -1;
                if (seed < 0)
                    for (const k of mine)
                        if (seed < 0 || sz[k] > sz[seed])
                            seed = k;
                const host = T[seed].emp;
                // 共主邦联之内只有一个帝国头衔：新起的皇帝不另立帝国，空位就由他承继，在位共主式微则改推他为共主，否则他只是邦联中的一国
                {
                    let cf = -1;
                    for (let x = host, g = 0; x >= 0 && g < 12; x = T[x].parent, g++)
                        if (T[x].destroyed === null && T[x].form === 'confed') {
                            cf = x;
                            break;
                        }
                    if (cf >= 0) {
                        const X = T[cf], size = dirSize.get(cf) || 1, msh = (dirShare.get(cf * polStride + p) || 0) / size;
                        if (X.holder < 0) {
                            hold(cf, p, y);
                            X.elected = true;
                            ev(y, 'elect', { t: cf, p });
                        }
                        else {
                            const hr = realm(X.holder, y);
                            if (hr !== p && msh >= 0.25 && msh > (dirShare.get(cf * polStride + hr) || 0) / size) {
                                const old = X.holder;
                                hold(cf, p, y);
                                X.elected = true;
                                ev(y, 'elect', { t: cf, p, q: old });
                            }
                        }
                        continue;
                    }
                }
                const kn = new Map();
                for (let r = 1; r <= nR; r++)
                    if (dk[r] >= 0 && top[r] === p)
                        kn.set(dk[r], (kn.get(dk[r]) || 0) + 1);
                const isCand = (K: any) => {
                    if (K.rank !== 'k' || K.destroyed !== null)
                        return false;
                    const inRealm = K.holder >= 0 && realm(K.holder, y) === p, most = (kn.get(K.id) || 0) >= 0.5 * Math.max(1, sz[K.id]);
                    if (!inRealm && !most)
                        return false;
                    if (host >= 0)
                        return K.emp === host && !(T[host].core === K.id && T[host].holder >= 0 && K.id !== seed);
                    return K.emp < 0;
                };
                // 从根基王国出发，只取连成一片的候选王国
                const got = [seed], seen = new Set([seed]);
                for (let i = 0; i < got.length; i++)
                    for (const b of kAdj.get(got[i]) || []) {
                        if (b < 0 || seen.has(b))
                            continue;
                        seen.add(b);
                        if (isCand(T[b]))
                            got.push(b);
                    }
                let nm = null, why = 'new';
                if (host >= 0) {
                    const H = T[host];
                    why = H.holder >= 0 ? 'partition' : 'successor';
                    if (H.holder >= 0) { // 东西分治：新帝国按方位得名（若国号本已带方位就沿用），旧帝国的余部得到相对的方位名
                        const [s0] = shortAt(q, y), d0 = DIRS.includes(s0[0]) ? s0[0] : dirOf(H.cap, capR > 0 ? capR : T[seed].cap) || '东';
                        nm = DIRS.includes(s0[0]) ? null : dirName(H, d0);
                        if (nm && (!H.alias.length || H.alias[H.alias.length - 1][1] === null))
                            H.alias.push([y, OPP[d0] + H.short + H.suffix, OPP[d0] + H.bare + H.suffix]);
                    }
                }
                const e = newTitle('e', p, y, capR, nm);
                T[e].core = seed;
                T[e].formAt = y + FORM_AT;
                if (host >= 0)
                    setParent(e, host, y);
                ev(y, 'empire', { t: e, p, host, why });
                for (const k of got) {
                    const K = T[k];
                    if (K.emp !== e) {
                        if (K.emp >= 0 || host < 0)
                            ev(y, 'join', { t: k, e, from: K.emp, p, quiet: 1 });
                        setEmp(k, e, y);
                        kc[k] = 0;
                        kT[k] = -1;
                    }
                }
                setForm(e, judgeForm(e, y), y);
            }
            // 6c. 不必称帝也能持有的帝位：共主选立、宗主据都、大汗号令诸部；共主久据过半法理则改革归一
            for (const X of T) {
                if (X.rank !== 'e' || X.destroyed !== null)
                    continue;
                if (X.formAt !== null && y >= X.formAt) {
                    X.formAt = null;
                    if (!X.reformed)
                        setForm(X.id, judgeForm(X.id, y), y, 'settle');
                } // 定型
                const f = X.form;
                if (!f || f === 'unitary')
                    continue;
                const size = dirSize.get(X.id) || 0;
                if (!size)
                    continue;
                const sh = (p: any) => (dirShare.get(X.id * polStride + p) || 0) / size;
                let best = -1, bs = 0;
                for (const [p] of nTop) {
                    if (!eligE(X, p, y))
                        continue;
                    const v = sh(p);
                    if (v > bs || (v === bs && p < best)) {
                        best = p;
                        bs = v;
                    }
                }
                if (f === 'confed') {
                    if (X.holder < 0) {
                        if (best >= 0 && bs >= 0.15) {
                            hold(X.id, best, y);
                            X.elected = true;
                            ev(y, 'elect', { t: X.id, p: best });
                        }
                    }
                    else if (best >= 0 && best !== X.holder && sh(realm(X.holder, y)) < 0.08 && bs >= 0.25) {
                        const old = X.holder;
                        hold(X.id, best, y);
                        X.elected = true;
                        ev(y, 'elect', { t: X.id, p: best, q: old });
                    }
                    if (X.holder >= 0) {
                        const hr = realm(X.holder, y);
                        if (X.reignP !== hr) {
                            X.reignP = hr;
                            X.reignSince = y;
                        }
                        if (X.elected && X.formAt === null && y - X.reignSince >= REFORM_YEARS && sh(hr) >= REFORM_SHARE) {
                            X.reformed = true;
                            setForm(X.id, 'unitary', y, 'reform');
                            ev(y, 'reform', { t: X.id, p: X.holder });
                        }
                    }
                    else
                        X.reignP = -1;
                }
                else if (f === 'suzerain') {
                    const c = X.cap > 0 ? top[X.cap] : -1;
                    if (c >= 0 && c !== X.holder && eligE(X, c, y) && sh(c) >= 0.1) {
                        const fq = P[X.founder], cq = P[c], pq = X.holder >= 0 ? P[X.holder] : null;
                        hold(X.id, c, y);
                        ev(y, 'seize', { t: X.id, p: c, foreign: !!(cq.nomad || (fq && cq.civ !== fq.civ && (!pq || cq.civ !== pq.civ))) });
                    }
                } // 外族：游牧出身，或与立国者、前任宗主都不同文明
                else if (f === 'steppe') {
                    if (X.holder < 0 && best >= 0 && bs >= 0.3) {
                        hold(X.id, best, y);
                        ev(y, 'khan', { t: X.id, p: best });
                    }
                }
            }
            // 6b. 光复：持有承继帝国的皇帝收复整个法统六成以上的土地，重登最上层的帝位（方位别称随之取消）
            for (const [p] of nTop) {
                const q = P[p], mineE = empsHeld(p);
                if (!mineE.length || !emperor(q, y) || realm(p, y) !== p)
                    continue;
                for (const X of T) {
                    if (X.rank !== 'e' || X.destroyed !== null || X.holder >= 0 || X.parent >= 0)
                        continue;
                    if (!mineE.every((e: any) => famHas(X.id, e)))
                        continue;
                    const n = famShare.get(X.id * polStride + p) || 0;
                    if (n < (X.form === 'unitary' ? 0.45 : RENOVATIO_F) * (famSize.get(X.id) || 1))
                        continue;
                    hold(X.id, p, y);
                    if (X.alias.length && X.alias[X.alias.length - 1][1])
                        X.alias.push([y, null, null]);
                    ev(y, 'claim', { t: X.id, p, restore: true, renovatio: true });
                    if (X.form === 'unitary')
                        reunify(X.id, p, y);
                }
            }
            // 7. 区块洗法理：只并入接壤的、本君主持有的王国
            const drift = new Map(), driftStride = Math.max(65536, T.length + 1);
            for (let r = 1; r <= nR; r++) {
                const p = top[r];
                if (p < 0) {
                    cr[r] = 0;
                    cT[r] = -1;
                    continue;
                }
                const K = dk[r], hk = K >= 0 ? T[K].holder : -1;
                if (K >= 0 && hk >= 0 && realm(hk, y) === p) {
                    cr[r] = 0;
                    cT[r] = -1;
                    continue;
                }
                const mine = kingsHeld(p);
                if (!mine.length) {
                    cr[r] = 0;
                    cT[r] = -1;
                    continue;
                }
                if (cT[r] === p)
                    cr[r] += dt;
                else {
                    cT[r] = p;
                    cr[r] = 0;
                }
                const need = K < 0 ? DRIFT_R[0] : hk < 0 ? DRIFT_R[1] : DRIFT_R[2];
                if (cr[r] < need)
                    continue;
                let tgt = -1, tn = 0;
                const vote = new Map();
                for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                    const k = dk[aNb[j]];
                    if (k >= 0 && k !== K && mine.includes(k))
                        vote.set(k, (vote.get(k) || 0) + 1);
                }
                for (const [k, n] of vote)
                    if (n > tn || (n === tn && k < tgt)) {
                        tgt = k;
                        tn = n;
                    }
                if (tgt < 0)
                    continue; // 不接壤：等前沿推过来
                const key = (K + 1) * driftStride + tgt;
                drift.set(key, (drift.get(key) || 0) + 1);
                dk[r] = tgt;
                cr[r] = 0;
                cT[r] = -1;
            }
            for (const [key, n] of drift) {
                const from = Math.floor(key / driftStride) - 1, to = key % driftStride;
                ev(y, 'drift', { t: to, from, n });
            }
            recount();
            kAdj = kAdjBuild();
            // 8. 王国法理并入帝国：须与该帝国的法理接壤；同一法统之内较快，跨法统较慢，根本王国几乎不动
            const kOwn = new Map();
            for (let r = 1; r <= nR; r++) {
                const k = dk[r];
                if (k < 0 || top[r] < 0)
                    continue;
                let m = kOwn.get(k);
                if (!m)
                    kOwn.set(k, m = new Map());
                m.set(top[r], (m.get(top[r]) || 0) + 1);
            }
            const primaryEmp = (p: any) => { const L = empsHeld(p); if (!L.length)
                return -1; let b = L[0]; for (const e of L)
                if (famHas(e, b))
                    b = e; return b; }; // 同时持有上下两层时以上层为准
            for (const K of T) {
                if (K.rank !== 'k' || K.destroyed !== null)
                    continue;
                const m = kOwn.get(K.id);
                let p = -1, n = 0;
                if (m)
                    for (const [pp, nn] of m)
                        if (nn > n || (nn === n && pp < p)) {
                            p = pp;
                            n = nn;
                        }
                const e = p >= 0 && n >= 0.5 * Math.max(1, sz[K.id]) ? primaryEmp(p) : -1;
                if (e < 0 || K.emp === e || (K.emp >= 0 && famHas(K.emp, e))) {
                    kc[K.id] = 0;
                    kT[K.id] = -1;
                    continue;
                } // 已在其帝国（或其上层法统）之内
                let touch = false;
                for (const b of kAdj.get(K.id) || [])
                    if (b >= 0 && T[b].emp === e) {
                        touch = true;
                        break;
                    }
                if (!touch) {
                    kc[K.id] = 0;
                    kT[K.id] = -1;
                    continue;
                }
                if (kT[K.id] === e)
                    kc[K.id] = (kc[K.id] || 0) + dt;
                else {
                    kT[K.id] = e;
                    kc[K.id] = 0;
                }
                const F = K.emp >= 0 ? T[K.emp] : null, same = F && rootOf(F.id) === rootOf(e), isCore = F && F.core === K.id;
                const need = !F ? DRIFT_K.none : F.form === 'suzerain' && !isCore ? (F.holder >= 0 ? 80 : 60) : isCore ? (F.holder >= 0 ? Infinity : DRIFT_K.coreVac) : same ? (F.holder >= 0 ? DRIFT_K.famHeld : DRIFT_K.famVac) : (F.holder >= 0 ? DRIFT_K.held : DRIFT_K.vac);
                if (kc[K.id] >= need) {
                    ev(y, 'join', { t: K.id, e, from: K.emp, p });
                    setEmp(K.id, e, y);
                    kc[K.id] = 0;
                    kT[K.id] = -1;
                }
            }
            // 8b. 东西分治：帝国在位，而另一位独立君主据有其法理的一大片（≥3 成、至少两个王国）达 60 年，帝国一分为二——
            //     那一半另立为承继帝国（按方位称“东×”“西×”），留在原持有者手中的一半沿用旧头衔、改称相对的方位；两半法理上同出一统
            {
                const dirK = new Map();
                for (const K of T)
                    if (K.rank === 'k' && K.destroyed === null && K.emp >= 0 && sz[K.id]) {
                        let a = dirK.get(K.emp);
                        if (!a)
                            dirK.set(K.emp, a = []);
                        a.push(K.id);
                    }
                const seenKey = new Set();
                for (const [e, ks] of dirK) {
                    const X = T[e];
                    if (X.destroyed !== null || X.holder < 0 || ks.length < 3 || X.form === 'confed')
                        continue; /* 共主邦联不分治：诸邦本就各自独立，共奉同一个帝位 */
                    const hr = realm(X.holder, y);
                    let tot = 0;
                    const by = new Map();
                    let hn = 0;
                    for (const k of ks) {
                        tot += sz[k];
                        const m = kOwn.get(k);
                        if (!m)
                            continue;
                        let p = -1, n = 0;
                        for (const [pp, nn] of m)
                            if (nn > n || (nn === n && pp < p)) {
                                p = pp;
                                n = nn;
                            }
                        hn += m.get(hr) || 0;
                        if (p < 0 || p === hr || k === X.core || n < 0.5 * sz[k])
                            continue;
                        let a = by.get(p);
                        if (!a)
                            by.set(p, a = []);
                        a.push(k);
                    }
                    for (const [p, kl] of by) {
                        const key = e * polStride + p;
                        seenKey.add(key);
                        const q = P[p];
                        let n = 0;
                        for (const k of kl)
                            n += sz[k];
                        if (kl.length < 2 || n < 0.3 * tot || hn < 0.25 * tot || realm(p, y) !== p || !king(q, y)) {
                            pc.delete(key);
                            continue;
                        }
                        pc.set(key, (pc.get(key) || 0) + dt);
                        if (pc.get(key) < 60)
                            continue;
                        pc.delete(key);
                        // 只取彼此相连的那一片
                        const set = new Set(kl);
                        let seed = kl[0];
                        for (const k of kl)
                            if (sz[k] > sz[seed])
                                seed = k;
                        const got = [seed], seen = new Set([seed]);
                        for (let i = 0; i < got.length; i++)
                            for (const b of kAdj.get(got[i]) || [])
                                if (set.has(b) && !seen.has(b)) {
                                    seen.add(b);
                                    got.push(b);
                                }
                        let gn = 0;
                        for (const k of got)
                            gn += sz[k];
                        if (got.length < 2 || gn < 0.25 * tot)
                            continue;
                        const capR = capAt(q, y) > 0 ? capAt(q, y) : T[seed].cap, d0 = dirOf(X.cap, capR) || '东';
                        const own0 = X.alias.length && X.alias[X.alias.length - 1][1] ? X.alias[X.alias.length - 1] : null, nm = dirName(X, d0);
                        const t = newTitle('e', p, y, capR, nm || undefined);
                        T[t].formAt = y + FORM_AT;
                        T[t].core = seed;
                        setParent(t, e, y);
                        if (!own0 && nm)
                            X.alias.push([y, OPP[d0] + X.short + X.suffix, OPP[d0] + X.bare + X.suffix]);
                        ev(y, 'empire', { t, p, host: e, why: 'partition' });
                        for (const k of got) {
                            setEmp(k, t, y);
                            kc[k] = 0;
                            kT[k] = -1;
                        }
                        setForm(t, judgeForm(t, y), y);
                        if (!eligE(T[t], p, y))
                            hold(t, -1, y);
                    }
                }
                for (const key of [...pc.keys()])
                    if (!seenKey.has(key))
                        pc.delete(key);
            }
            // 8c. 式微的小帝国：空缺 300 年、法理不足 12 片、又无承继者的，诸王国并入接壤最多的帝国
            {
                const esz = new Map();
                for (const K of T)
                    if (K.rank === 'k' && K.destroyed === null && K.emp >= 0)
                        esz.set(K.emp, (esz.get(K.emp) || 0) + sz[K.id]);
                for (const X of T) {
                    if (X.rank !== 'e' || X.destroyed !== null || X.holder >= 0 || y - X.vacant < 300 || (esz.get(X.id) || 0) >= 12)
                        continue;
                    if (T.some((C: any) => C.rank === 'e' && C.destroyed === null && C.parent === X.id))
                        continue;
                    const vote = new Map();
                    for (const K of T) {
                        if (K.rank !== 'k' || K.emp !== X.id)
                            continue;
                        for (const b of kAdj.get(K.id) || []) {
                            if (b < 0)
                                continue;
                            const be = T[b].emp;
                            if (be >= 0 && be !== X.id)
                                vote.set(be, (vote.get(be) || 0) + 1 + (T[be].holder >= 0 ? 1 : 0));
                        }
                    }
                    let to = -1, tn = 0;
                    for (const [ee, c] of vote)
                        if (c > tn || (c === tn && ee < to)) {
                            to = ee;
                            tn = c;
                        }
                    if (to < 0)
                        continue;
                    for (const K of T)
                        if (K.rank === 'k' && K.emp === X.id) {
                            setEmp(K.id, to, y);
                            kc[K.id] = 0;
                            kT[K.id] = -1;
                        }
                    ev(y, 'efold', { t: to, from: X.id });
                    destroy(X.id, y, 'fold');
                }
            }
            // 9. 整理法理图：残土、飞地、国中之国
            // 9a. 法理之地不足 3 块的王国：空缺 40 年或被兼领时撤销，并入接壤的法理王国
            for (const X of T) {
                if (X.rank !== 'k' || X.destroyed !== null || y - X.created < 40 || sz[X.id] >= FOLD_N)
                    continue;
                const regs = [];
                for (let r = 1; r <= nR; r++)
                    if (dk[r] === X.id)
                        regs.push(r);
                if (!regs.length) {
                    destroy(X.id, y, 'washed');
                    continue;
                }
                const twin = X.holder >= 0 && kingsHeld(X.holder).some((k: any) => k !== X.id);
                if (!(X.holder < 0 ? y - X.vacant >= 40 : twin))
                    continue;
                const moves = [];
                for (const r of regs) {
                    const vote = new Map();
                    for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                        const k = dk[aNb[j]];
                        if (k >= 0 && k !== X.id)
                            vote.set(k, (vote.get(k) || 0) + 1 + (X.holder >= 0 && T[k].holder === X.holder ? 4 : 0));
                    }
                    let b = -1, bn = 0;
                    for (const [k, c] of vote)
                        if (c > bn || (c === bn && k < b)) {
                            b = k;
                            bn = c;
                        }
                    moves.push([r, b]);
                }
                if (moves.some((m: any) => m[1] < 0))
                    continue;
                for (const [r, b] of moves) {
                    dk[r] = b;
                    cr[r] = 0;
                    cT[r] = -1;
                }
                ev(y, 'fold', { t: moves[0][1], from: X.id, n: regs.length });
                destroy(X.id, y, 'fold');
            }
            // 9b. 王国法理须连成一片：被割断的残片并入四周接触最多的王国；孤悬海外、无处可并的，脱离法理
            {
                const regsOf = new Map();
                for (let r = 1; r <= nR; r++) {
                    const k = dk[r];
                    if (k < 0)
                        continue;
                    let a = regsOf.get(k);
                    if (!a)
                        regsOf.set(k, a = []);
                    a.push(r);
                }
                const done = new Int32Array(nR + 1);
                for (const [k, regs] of regsOf) {
                    if (regs.length < 2)
                        continue;
                    const comps: any[] = [];
                    for (const r of regs) {
                        if (done[r] === k + 1)
                            continue;
                        const C = grow(r, (b: any) => dk[b] === k);
                        for (const x of C)
                            done[x] = k + 1;
                        comps.push(C);
                    }
                    if (comps.length < 2)
                        continue;
                    const cap = T[k].cap;
                    let main = comps.findIndex((C: any) => C.includes(cap));
                    if (main < 0) {
                        main = 0;
                        comps.forEach((C: any,i: any) => { if (C.length > comps[main].length)
                            main = i; });
                    }
                    comps.forEach((C: any,i: any) => {
                        if (i === main)
                            return;
                        const vote = new Map();
                        for (const r of C)
                            for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                                const b = aNb[j], kb = dk[b];
                                if (kb >= 0 && kb !== k)
                                    vote.set(kb, (vote.get(kb) || 0) + 1 + (top[b] >= 0 && top[b] === top[r] ? 2 : 0));
                            }
                        let b = -1, bn = 0;
                        for (const [kk, c] of vote)
                            if (c > bn || (c === bn && kk < b)) {
                                b = kk;
                                bn = c;
                            }
                        for (const r of C) {
                            dk[r] = b;
                            cr[r] = 0;
                            cT[r] = -1;
                        }
                        ev(y, b >= 0 ? 'detach' : 'release', { t: b, from: k, n: C.length });
                    });
                }
            }
            // 9c. 无法理的小块空洞：被一个王国四面包围的，归入该王国
            {
                const done = new Uint8Array(nR + 1);
                for (let r = 1; r <= nR; r++) {
                    if (dk[r] >= 0 || done[r])
                        continue;
                    const C = grow(r, (b: any) => dk[b] < 0);
                    for (const x of C)
                        done[x] = 1;
                    if (C.length > HOLE_MAX)
                        continue;
                    const K2 = enclaveOf(C);
                    if (K2 >= 0)
                        for (const x of C) {
                            dk[x] = K2;
                            cr[x] = 0;
                            cT[x] = -1;
                        }
                }
            }
            recount();
            // 9d. 国中之国：被另一个更大的王国四面包围的王国，并入包围它的王国
            // 一次按王国归集。先处理的飞地并入后，后续王国须看到更新的疆域。
            const territories: number[][] = new Array(T.length);
            for (let r = 1; r <= nR; r++) {
                const k = dk[r];
                if (k >= 0) (territories[k] ??= []).push(r);
            }
            for (const X of T) {
                if (X.rank !== 'k' || X.destroyed !== null || !sz[X.id])
                    continue;
                const S = territories[X.id];
                stampSet(S);
                const K2 = enclaveOf(S);
                if (K2 < 0 || sz[X.id] >= sz[K2])
                    continue;
                const Fe = X.emp >= 0 ? T[X.emp] : null;
                if (Fe && Fe.core === X.id && Fe.holder >= 0 && T[K2].emp !== X.emp)
                    continue; // 在位皇帝的根本之地不动
                for (const r of S) {
                    territories[K2].push(r);
                    dk[r] = K2;
                    cr[r] = 0;
                    cT[r] = -1;
                }
                sz[K2] += S.length;
                sz[X.id] = 0;
                ev(y, 'fold', { t: K2, from: X.id, n: S.length, why: 'enclave' });
                destroy(X.id, y, 'enclave');
            }
            recount();
            kAdj = kAdjBuild();
            // 9e. 帝国法理须连成一片；根本王国失落时另择最大的王国为根本
            const members = new Map();
            for (const K of T)
                if (K.rank === 'k' && K.destroyed === null && K.emp >= 0 && sz[K.id]) {
                    let a = members.get(K.emp);
                    if (!a)
                        members.set(K.emp, a = []);
                    a.push(K.id);
                }
            for (const [e, ks] of members) {
                const X = T[e];
                if (X.core < 0 || T[X.core].destroyed !== null || T[X.core].emp !== e || !sz[X.core]) {
                    let b = ks[0];
                    for (const k of ks)
                        if (sz[k] > sz[b])
                            b = k;
                    X.core = b;
                }
                if (ks.length < 2)
                    continue;
                const set = new Set(ks), seen = new Set([X.core]), q0 = [X.core];
                for (let i = 0; i < q0.length; i++)
                    for (const b of kAdj.get(q0[i]) || [])
                        if (set.has(b) && !seen.has(b)) {
                            seen.add(b);
                            q0.push(b);
                        }
                for (const k of ks) {
                    if (seen.has(k))
                        continue; // 隔开的王国：与上层法统接壤则退回上层，否则独立
                    let to = -1;
                    for (let par = X.parent, guard = 0; par >= 0 && to < 0 && guard < 12; par = T[par].parent, guard++)
                        for (const b of kAdj.get(k) || [])
                            if (b >= 0 && T[b].emp >= 0 && famHas(par, T[b].emp)) {
                                to = par;
                                break;
                            }
                    ev(y, 'secede', { t: k, e, to });
                    setEmp(k, to, y);
                    kc[k] = 0;
                    kT[k] = -1;
                }
            }
            // 9f. 被一个帝国（法统）四面包围的王国并入它
            for (const K of T) {
                if (K.rank !== 'k' || K.destroyed !== null || !sz[K.id])
                    continue;
                let e = -2, ok = true;
                for (const b of kAdj.get(K.id) || []) {
                    if (b < 0) {
                        ok = false;
                        break;
                    }
                    const be = T[b].emp;
                    if (be < 0 || (e !== -2 && be !== e)) {
                        ok = false;
                        break;
                    }
                    e = be;
                }
                if (!ok || e < 0 || K.emp === e)
                    continue;
                let cst = false;
                for (let r = 1; r <= nR && !cst; r++)
                    if (dk[r] === K.id && coast[r])
                        cst = true;
                if (cst)
                    continue;
                const Fe = K.emp >= 0 ? T[K.emp] : null;
                if (Fe && Fe.core === K.id && Fe.holder >= 0)
                    continue;
                if (K.emp >= 0 && famHas(K.emp, e))
                    continue;
                ev(y, 'join', { t: K.id, e, from: K.emp, why: 'enclave' });
                setEmp(K.id, e, y);
                kc[K.id] = 0;
                kT[K.id] = -1;
            }
            // 10. 帝国消亡：只有下辖王国、承继帝国都已不在，法统才断（空缺多久都不断）
            for (let pass = 0; pass < 3; pass++)
                for (const X of T) {
                    if (X.rank !== 'e' || X.destroyed !== null)
                        continue;
                    if (!T.some((K: any) => K.destroyed === null && ((K.rank === 'k' && K.emp === X.id && sz[K.id]) || (K.rank === 'e' && K.parent === X.id))))
                        destroy(X.id, y, 'empty');
                }
            // 11. 记下各区块的直属最高头衔
            for (let r = 1; r <= nR; r++) {
                const k = dk[r], v = k < 0 ? -1 : T[k].emp >= 0 ? T[k].emp : k;
                if (v !== last[r]) {
                    logR[r].push(y, v);
                    last[r] = v;
                }
            }
            if (++stepN % 3 === 0 || y === E)
                for (let r = 1; r <= nR; r++) {
                    const a = last[r];
                    if (a < 0)
                        continue;
                    for (let j = aOff[r]; j < aOff[r + 1]; j++) {
                        const b = last[aNb[j]];
                        if (b >= 0 && b !== a) {
                            link(a, b);
                            const ra = T[a].rank === 'e' ? rootOf(a) : a, rb = T[b].rank === 'e' ? rootOf(b) : b;
                            link(ra, rb);
                        }
                    }
                }
        }
        // 配色：历代相邻过的头衔不同色；承继帝国取上层法统的色相、换明度
        const HUES = [4, 28, 48, 92, 140, 168, 190, 212, 236, 262, 292, 326];
        const used = new Int16Array(T.length).fill(-1), ord = T.map((X: any) => X.id).sort((a: any,b: any) => ((adj[b] && adj[b].size) || 0) - ((adj[a] && adj[a].size) || 0) || a - b);
        for (const t of ord) {
            const taken = new Set();
            for (const o of adj[t] || [])
                if (used[o] >= 0)
                    taken.add(used[o]);
            let c = -1;
            const base = (t * 7) % 36;
            for (let k = 0; k < 36; k++) {
                const v = (base + k * 13) % 36;
                if (!taken.has(v)) {
                    c = v;
                    break;
                }
            }
            if (c < 0)
                c = base;
            used[t] = c;
            const tier = Math.floor(c / 12), emp = T[t].rank === 'e';
            T[t].color = hsl(HUES[c % 12], emp ? [0.58, 0.5, 0.55][tier] : [0.5, 0.44, 0.48][tier], emp ? [0.64, 0.71, 0.58][tier] : [0.7, 0.77, 0.63][tier]);
        }
        const o = new Int32Array(nR + 2);
        for (let r = 1; r <= nR; r++)
            o[r + 1] = o[r] + logR[r].length / 2;
        const yy = new Float64Array(o[nR + 1]), vv = new Int32Array(o[nR + 1]);
        for (let r = 1; r <= nR; r++) {
            const L = logR[r];
            for (let i = 0; i < L.length; i += 2) {
                yy[o[r] + i / 2] = L[i];
                vv[o[r] + i / 2] = L[i + 1];
            }
        }
        const now = new Int32Array(nR + 1).fill(-1);
        for (let r = 1; r <= nR; r++)
            now[r] = last[r] >= 0 ? last[r] : -1;
        const titles = T.map((X: any) => ({ id: X.id, rank: X.rank, name: X.name, short: X.short, bare: X.bare, suffix: X.suffix, color: X.color, founder: X.founder, created: X.created, destroyed: X.destroyed, cap: X.cap, holders: X.holders, empLog: X.empLog, parentLog: X.parentLog, alias: X.alias, core: X.core, form: X.form, formLog: X.formLog, terrain: X.terrain }));
        return { v: 2, step: STEP, start: y0, end: E, titles, log: { off: o, year: yy, val: vv }, now, kNow: Int32Array.from(dk), events: events.filter((e: any) => !e.quiet && ((e.kind !== 'drift' && e.kind !== 'detach') || e.n >= 2)) };
    }
    // ---------- 查表工具（时间线与现在地图共用） ----------
    function topAt(D: any,r: number,y: number) { const L = D.log; let lo = L.off[r], hi = L.off[r + 1] - 1, v = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L.year[m] <= y) {
            v = L.val[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return v; }
    function sinceAt(D: any,r: number,y: number) { const L = D.log; let lo = L.off[r], hi = L.off[r + 1] - 1, s = null; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L.year[m] <= y) {
            s = L.year[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return s; }
    function holderAt(X: any,y: number) { let h = -1; for (const x of X.holders) {
        if (x[0] > y)
            break;
        h = x[1];
    } return h; }
    function empAt(X: any,y: number) { let e = -1; for (const x of X.empLog || []) {
        if (x[0] > y)
            break;
        e = x[1];
    } return e; }
    function parentAt(X: any,y: number) { let p = -1; for (const x of X.parentLog || []) {
        if (x[0] > y)
            break;
        p = x[1];
    } return p; }
    function rootAt(D: any,t: number,y: number) { let x = t; if (x < 0 || D.titles[x].rank !== 'e')
        return x; for (let g = 0; g < 12; g++) {
        const p = parentAt(D.titles[x], y);
        if (p < 0)
            break;
        x = p;
    } return x; }
    function chainAt(D: any,t: number,y: number) { const out = []; let x = t; for (let g = 0; g < 12 && x >= 0; g++) {
        out.push(x);
        if (D.titles[x].rank !== 'e')
            break;
        x = parentAt(D.titles[x], y);
    } return out; } // 自身 → 上层法统
    // 头衔在某年的称呼：分治后旧帝国的余部称“西×帝国”等；root 为真时（按法统看）用本名
    function nameAt(X: any,y: number,root: boolean,bare?: boolean) { if (!root && X.alias && X.alias.length) {
        const a = rowAt(X.alias, y);
        if (a && a[0] <= y && a[1])
            return bare ? a[2] || a[1] : a[1];
    } return bare && X.bare ? X.bare + X.suffix : X.name; }
    function formAt(X: any,y: number) { let f = X.form || null; if (X.formLog && X.formLog.length) {
        f = X.formLog[0][1];
        for (const x of X.formLog) {
            if (x[0] > y)
                break;
            f = x[1];
        }
    } return f; }
    function hasChildAt(D: any,t: number,y: number) { for (const C of D.titles)
        if (C.rank === 'e' && C.created <= y && (C.destroyed === null || C.destroyed > y) && parentAt(C, y) === t)
            return true; return false; }
    // ---------- 现在的地图：终年的法理写到格网上；直属头衔与最上层法统各一张 ----------
    const PAPER = [246, 241, 230];
    function present(world: any,Hc: any) {
        const Cv = world.Cv, Dj = Hc.dejure, R = Hc.R, end = Hc.Pol.end, P = Hc.Pol.polities;
        if (!Dj)
            return;
        const nR = R.nR, idx = new Map(), list: any[] = [], Y = Dj.end, T = Dj.titles;
        const rootNow = new Int32Array(nR + 1).fill(-1);
        for (let r = 1; r <= nR; r++)
            rootNow[r] = Dj.now[r] >= 0 ? rootAt(Dj, Dj.now[r], Y) : -1;
        const countryOf = (p: any) => p >= 0 && end.countryOfP ? end.countryOfP[p] : -1;
        const regionCountry = new Int32Array(nR + 1).fill(-1);
        for (let r = 1; r <= nR; r++)
            regionCountry[r] = countryOf(end.owner ? end.owner[r] : -1);
        const area = (r: number) => (R.area && R.area[r]) || 1;
        // 某组区块里的现存国家：[国家, 面积占比]（附庸单列，注明宗主）
        const membersOf = (regs: any) => {
            const m = new Map();
            let tot = 0, none = 0;
            for (const r of regs) {
                const a = area(r);
                tot += a;
                const k = regionCountry[r];
                if (k < 0)
                    none += a;
                else
                    m.set(k, (m.get(k) || 0) + a);
            }
            return { list: [...m].sort((a: any,b: any) => b[1] - a[1]).map(([k, a]: any) => [k, Math.round(a / tot * 1000) / 1000]), none: Math.round(none / Math.max(1e-9, tot) * 1000) / 1000 };
        };
        const regsOfTitle = new Map(), regsOfRoot = new Map(), regsOfK = new Map();
        for (let r = 1; r <= nR; r++) {
            const t = Dj.now[r], f = rootNow[r], k = Dj.kNow[r];
            if (t >= 0)
                (regsOfTitle.get(t) || regsOfTitle.set(t, []).get(t)).push(r);
            if (f >= 0 && f !== t)
                (regsOfRoot.get(f) || regsOfRoot.set(f, []).get(f)).push(r);
            if (k >= 0)
                (regsOfK.get(k) || regsOfK.set(k, []).get(k)).push(r);
        }
        for (const [f, a] of regsOfRoot) {
            const own0 = regsOfTitle.get(f);
            if (own0)
                for (const r of own0)
                    a.push(r);
        }
        const holderName = (t: number) => { const h = holderAt(T[t], Y), k = countryOf(h); return { k, name: k >= 0 && Cv.countries[k] ? Cv.countries[k].name : null, vacant: h < 0 }; };
        const add = (t: number,level: any) => {
            if (idx.has(t)) {
                if (level === 'root')
                    list[idx.get(t)].isRoot = true;
                else
                    list[idx.get(t)].isTop = true;
                return;
            }
            idx.set(t, list.length);
            const X = T[t], H = holderName(t), c = X.color || [200, 190, 170];
            const rgb = H.vacant ? c.map((v: any,j: any) => Math.round(v + (PAPER[j] - v) * 0.5)) : c.slice(0, 3);
            const regs = regsOfTitle.get(t) || [], regsAll = regsOfRoot.get(t) || null;
            const fn = P[X.founder], fName = fn ? ((rowAt(fn.names, X.created) || [0, X.short])[1] || X.short) : X.short;
            const chain = chainAt(Dj, t, Y).slice(1).map((e: any) => nameAt(T[e], Y, false));
            const M = membersOf(regs), MA = regsAll ? membersOf(regsAll) : null;
            const kingdoms = X.rank === 'e' ? T.filter((K: any) => K.rank === 'k' && regsOfK.has(K.id) && chainAt(Dj, empAt(K, Y), Y).includes(t)).map((K: any) => { const KH = holderName(K.id), KM = membersOf(regsOfK.get(K.id)); return { id: K.id, name: K.name, bare: K.bare, suffix: K.suffix, regions: regsOfK.get(K.id).length, holderName: KH.name, holder: KH.k, vacant: KH.vacant, sub: empAt(K, Y) !== t ? nameAt(T[empAt(K, Y)], Y, false) : null, members: KM.list.slice(0, 8) }; }).sort((a: any,b: any) => b.regions - a.regions) : [];
            const heirs = X.rank === 'e' ? T.filter((C: any) => C.rank === 'e' && C.destroyed === null && parentAt(C, Y) === t).map((C: any) => nameAt(C, Y, false)) : [];
            const capR = X.cap > 0 ? X.cap : regs[0] || (regsAll && regsAll[0]) || 0;
            list.push({ id: t, name: nameAt(X, Y, false), rootName: X.name, x: capR && R.cx ? R.cx[capR] : null, y: capR && R.cy ? R.cy[capR] : null, short: X.short, bare: X.bare, suffix: X.suffix, aliasBare: nameAt(X, Y, false, true), rank: X.rank, created: X.created, holder: H.k, holderName: H.name, vacant: H.vacant, rgb,
                regions: regs.length, regionsAll: regsAll ? regsAll.length : regs.length, membersAll: MA ? MA.list.slice(0, 20) : null, memberAllN: MA ? MA.list.length : 0, unruledAll: MA ? MA.none : null, kingdoms: kingdoms.map((K: any) => K.name), kingdomsInfo: kingdoms, members: M.list.slice(0, 16), memberN: M.list.length, unruled: M.none, founder: fName, chain, heirs,
                form: X.rank === 'e' ? formAt(X, Y) : null, formName: X.rank === 'e' ? FORM_NAME[formAt(X, Y)] || '' : '', formDesc: X.rank === 'e' ? FORM_DESC[formAt(X, Y)] || '' : '', holderTitle: X.rank === 'e' ? FORM_HOLDER[formAt(X, Y)] || '皇帝' : '国王', terrain: X.terrain, reformed: X.rank === 'e' && (X.formLog || []).some((x: any) => x[1] === 'unitary') && (X.formLog || []).length > 1 && (X.formLog[0][1] === 'confed'),
                isTop: level !== 'root', isRoot: level === 'root' || chain.length === 0,
                vacantSince: H.vacant ? (X.holders.length ? X.holders[X.holders.length - 1][0] : X.created) : null });
        };
        for (let r = 1; r <= nR; r++) {
            if (Dj.now[r] >= 0)
                add(Dj.now[r], 'top');
            if (rootNow[r] >= 0 && rootNow[r] !== Dj.now[r])
                add(rootNow[r], 'root');
        }
        const half = new Int16Array(Cv.W * Cv.H).fill(-1), halfR = new Int16Array(Cv.W * Cv.H).fill(-1);
        for (let i = 0; i < half.length; i++) {
            const r = R.regionOf[i];
            if (r > 0) {
                const t = Dj.now[r];
                half[i] = t >= 0 ? idx.get(t) : -1;
                halfR[i] = rootNow[r] >= 0 ? idx.get(rootNow[r]) : -1;
            }
        }
        const F = Hc.regionF, full = new Int16Array(F.length), fullR = new Int16Array(F.length);
        for (let f = 0; f < F.length; f++) {
            const r = F[f];
            if (r > 0) {
                const t = Dj.now[r];
                full[f] = t >= 0 ? idx.get(t) : -1;
                fullR[f] = rootNow[r] >= 0 ? idx.get(rootNow[r]) : -1;
            }
            else
                full[f] = fullR[f] = r < -1 ? r : -1;
        }
        const kOf = new Int16Array(nR + 1).fill(-1), kNames = [];
        const kIdx = new Map();
        for (let r = 1; r <= nR; r++) {
            const k = Dj.kNow[r];
            if (k < 0)
                continue;
            if (!kIdx.has(k)) {
                kIdx.set(k, kNames.length);
                kNames.push(T[k].name);
            }
            kOf[r] = kIdx.get(k);
        }
        Cv.dejureTitles = list;
        Cv.dejure = half;
        Cv.dejureF = full;
        Cv.dejureRoot = halfR;
        Cv.dejureRootF = fullR;
        Cv.dejureKing = { of: kOf, names: kNames };
    }
    G.HistoryDejure = { build, present, topAt, sinceAt, holderAt, empAt, parentAt, rootAt, chainAt, nameAt, hasChildAt, formAt, FORM_NAME, FORM_HOLDER, FORM_DESC, STEP };
})(typeof self !== 'undefined' ? self : this);
