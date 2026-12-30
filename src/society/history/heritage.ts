/* 遗迹：从整部推演史里提取留存至今的遗迹，写进现在的地图（Cv.heritage），并给圣城做标记（Cv.cities[k].holy）。
 * 宗教遗迹：圣地（宗教发源地、教派祖庭）、圣山、圣墓（先知、神权国开国者）。
 * 战争遗迹：围城（都城被攻破、外族入主、起义军入城）、古战场（反复易手之地）、战火焚毁的城、旧关塞（如今已在腹地）、起义起事处。
 * 人文遗迹：古城废墟、古都、帝王陵、文明摇篮。 */
(function (G: any) {
    'use strict';
    const TYPE: Record<string,string> = { monotheist: '一神天启', dualist: '光暗二元', polytheist: '多神信仰', dharmic: '轮回觉悟', ancestral: '祖灵礼教', shamanic: '萨满万灵', philosophy: '哲学教化' };
    interface PolityName {
        names: [number, string][];
        titlesLog: [number, {
            republic: string; theo: string; empire: string; nomadEmpire?: string; duchy?: string;
            nomad: string; chief: string; city: string; vassal: string; kingdom: string;
        }][];
        caps: [number, number, number][];
        gov?: [number, unknown, string][];
        rtype?: string; rebelSince: number; rebelUntil?: number; rebelName: string;
        theo?: number; nomad?: boolean; settled?: number; emp?: number[]; vas: number[]; king?: number;
    }
    interface NameHistory {
        R: { nR: number };
        D: { Y: ArrayLike<number> };
        Pol: { polities: PolityName[]; own: { off: ArrayLike<number>; owner: ArrayLike<number>; year: ArrayLike<number> } };
        _shortFn?: (q: PolityName, y: number) => string;
    }
    function dated<T extends [number, ...unknown[]]>(list: T[], y: number): T {
        let value = list[0];
        for (const row of list) {
            if (row[0] > y)
                break;
            value = row;
        }
        return value;
    }
    // 快照只保存推演数据。重摇奇观时可单独恢复历年国号，不必重建遗迹和圣城。
    function polityNames({ R, D, Pol }: NameHistory) {
        const P = Pol.polities, nR = R.nR, NN = nR + 1;
        const flatAt = (list: number[], y: number, initial: number) => { let value = initial; for (let i = 0; i < list.length; i += 2) {
            if (list[i] > y)
                break;
            value = list[i + 1];
        } return value; };
        // 疆土曲线是稀疏采样，不能据此把首次采样前的国家误称城邦。
        const territory = P.map(() => new Map<number, number>()), sizeLogs = new Map<PolityName, number[]>();
        const delta = (p: number, year: number, n: number) => { if (p >= 0)
            territory[p].set(year, (territory[p].get(year) || 0) + n); };
        for (let r = 1; r <= nR; r++) {
            let prev = -1;
            for (let k = Pol.own.off[r]; k < Pol.own.off[r + 1]; k++) {
                const p = Pol.own.owner[k];
                if (p !== prev) {
                    delta(prev, Pol.own.year[k], -1);
                    delta(p, Pol.own.year[k], 1);
                    prev = p;
                }
            }
        }
        territory.forEach((changes, p) => { let n = 0; const list = []; for (const [year, d] of [...changes].sort((a, b) => a[0] - b[0])) {
            const prior = n;
            n += d;
            if (!list.length || (prior <= 2) !== (n <= 2))
                list.push(year, n);
        } sizeLogs.set(P[p], list); });
        // 遗迹叙述的是当年的国家，不能用今天的国号、帝号或王朝替换历史。
        const short = (q: PolityName, y: number) => {
            const nm = dated(q.names, y)[1], T = dated(q.titlesLog, y)[1], cap = dated(q.caps, y);
            let stage = 0;
            for (let k = 1; k <= 8; k++)
                if (D.Y[k * NN + cap[2]] <= y)
                    stage = k;
                else
                    break;
            if (q.rtype && y >= q.rebelSince && (q.rebelUntil == null || y < q.rebelUntil))
                return q.rebelName;
            if (q.gov?.length && dated(q.gov,y)[2]==='republic')
                return nm + T.republic;
            if (q.theo != null && y >= q.theo)
                return nm + T.theo;
            const nomad = q.nomad && !(q.settled != null && y >= q.settled), imperial = (q.emp || []).some((v, i, list) => i % 2 === 0 && y >= v && (list[i + 1] == null || y < list[i + 1]));
            if (imperial)
                return nm + (nomad && T.nomadEmpire ? T.nomadEmpire : T.empire);
            const n = flatAt(sizeLogs.get(q)!, y, 0), vassal = flatAt(q.vas, y, -1) >= 0;
            const form = nomad ? (stage >= 3 ? 'nomad' : 'chief') : n <= 2 && stage <= 3 ? 'city' : vassal && stage >= 3 ? 'vassal' : stage <= 2 ? 'chief' : 'kingdom';
            return nm + (form === 'kingdom' && T.duchy && !(q.king != null && y >= q.king) ? T.duchy : T[form]);
        };
        return { short, sizeLogs };
    }
    function shortFor(Hc: NameHistory) {
        return Hc._shortFn ??= polityNames(Hc).short;
    }
    function build(Hc: any, Cv: any, h: any) {
        const { R, D, C, Pol } = Hc, end = Pol.end, P = Pol.polities, E = D.E, nR = R.nR, NN = nR + 1;
        const out: any[] = [], km = (a: number, b: number) => h.gdist(R.center[a], R.center[b]) * h.cellKm;
        const add = (o: any) => { o.id = out.length; out.push(o); return o; };
        const RELS = end.religions || Cv.religions || [];
        // 区块里现存最大的城（没有就用区块中心）
        const bigIn = (r: number) => { let b = -1, bp = -1; C.cities.forEach((c: any, i: any) => { if (c.r === r && !c.lost && !c.fort && c.final > bp) {
            bp = c.final;
            b = i;
        } }); return b; };
        const at = (r: number, ci: number) => ci >= 0 ? { x: C.cities[ci].x, y: C.cities[ci].y, city: C.cities[ci].idx } : { x: R.cx[r], y: R.cy[r], city: -1 };
        const cname = (ci: number) => ci >= 0 && C.cities[ci] ? C.cities[ci].name : '';
        const { short, sizeLogs } = polityNames(Hc);
        const capitalPeriods = (q: PolityName, a: number, b: number, r: number) => {
            const changes = [...q.names.map(x => x[0]), ...q.titlesLog.map(x => x[0]), ...(q.emp || []), ...sizeLogs.get(q)!.filter((_, i) => i % 2 === 0), ...q.vas.filter((_, i) => i % 2 === 0), q.king, q.theo, q.settled, q.rebelUntil];
            for (let k = 1; k <= 8; k++)
                changes.push(D.Y[k * NN + r]);
            const years = [a, ...new Set(changes.filter((y): y is number => y != null && y > a && y < b))].sort((x, y) => x - y), periods: [number, number, string][] = [];
            years.forEach((y, i) => { const name = short(q, y), end = years[i + 1] ?? b, prev = periods[periods.length - 1]; if (prev && prev[2] === name)
                prev[1] = end;
            else
                periods.push([y, end, name]); });
            return periods;
        };
        // 附近没有城时：借全图最近的一座城加方位称呼（某城以北），不出现“无名”
        // C.cities[].x 与 R.cx[r] 均为全分辨率坐标 [0, 2 * h.W)，经度折返周期必须用 FW = h.W * 2。
        const FW = h.W ? h.W * 2 : 0;
        const farName = (r: number) => {
            let best = -1, bd = Infinity;
            C.cities.forEach((c: any, i: any) => { if (c.lost || c.fort || !c.name)
                return; let dx = c.x - R.cx[r]; if (FW) {
                if (dx > FW / 2)
                    dx -= FW;
                else if (dx < -FW / 2)
                    dx += FW;
            } const d = dx * dx + (c.y - R.cy[r]) ** 2; if (d < bd) {
                bd = d;
                best = i;
            } });
            if (best < 0)
                return '';
            const c = C.cities[best];
            let dx = R.cx[r] - c.x;
            if (FW) {
                if (dx > FW / 2)
                    dx -= FW;
                else if (dx < -FW / 2)
                    dx += FW;
            }
            const dy = R.cy[r] - c.y;
            return c.name + (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '以东' : '以西') : (dy > 0 ? '以南' : '以北'));
        };
        const nearCity = (r: number) => { let b = bigIn(r); if (b >= 0)
            return b; let best = -1, bd = 1e9; for (let k = R.off[r]; k < R.off[r + 1]; k++) {
            const n = R.nbr[k], c = bigIn(n);
            if (c >= 0) {
                const d = km(r, n);
                if (d < bd) {
                    bd = d;
                    best = c;
                }
            }
        } return best; };
        const markHoly = (ci: number, f: number, info: any) => {
            if (ci < 0) return;
            const k = C.cities[ci].idx;
            if (k < 0 || !Cv.cities[k]) return;
            const c = Cv.cities[k];
            (c.holy = c.holy || []).includes(f) || c.holy.push(f);
            if (info) {
                c.holyInfo = c.holyInfo || [];
                if (!c.holyInfo.some((x: any) => x.name === info.name && x.rel === info.rel)) c.holyInfo.push(info);
            }
        };
        const closestLiveCity = (r: number, excludeCi: number = -1, maxKm: number = 550) => {
            let best = nearCity(r);
            if (best >= 0 && best !== excludeCi) return best;
            best = -1;
            let bd = maxKm;
            C.cities.forEach((c: any, i: any) => {
                if (c.lost || c.fort || i === excludeCi || !c.r || c.idx < 0 || !Cv.cities[c.idx]) return;
                const d = km(r, c.r);
                if (d < bd) { bd = d; best = i; }
            });
            return best;
        };
        // ---------- 宗教遗迹（圣城直接归属于真实圣城，绝不生成重复的伪圣城悬空图标） ----------
        RELS.forEach((F: any, f: any) => {
            const r = F.origin;
            if (!r) return;
            const ci = closestLiveCity(r, -1, 600), p = at(r, ci), par = F.parent >= 0 ? RELS[F.parent] : null;
            const holyName = par ? `${F.name}祖庭` : (F.holy || (cname(ci) || F.name) + '圣地');
            const holyText = par ? `${G.HistoryDate.label(F.founded)}，${F.name}自${par.name}别立一宗，奉此地为祖庭，法脉由此传布四方` : `${F.name}（${TYPE[F.type] || '宗教'}）肇兴之地，${G.HistoryDate.label(F.founded)}开宗立教于此${F.clergy && F.clergy.head ? `；向为${F.clergy.head}驻锡之所` : ''}`;
            const mergedCity = p.city >= 0 && Cv.cities[p.city] ? p.city : -1;
            add(Object.assign(p, { cat: 'religious', kind: 'holy', imp: par ? 2 : 3, year: F.founded, rel: f,
                name: holyName, text: holyText, mergedCity }));
            markHoly(ci, f, { kind: 'holy', rel: f, name: holyName, text: holyText });
            // 圣墓：宗教库里带“墓 / 陵”的圣地名，放在发源地附近的另一座真实城市
            if (!par) {
                const tomb = (F.holyList || []).find((x: any) => /[墓陵]/.test(x) && x !== F.holy);
                const tn = tomb || ((F.relic || '').includes('骸') ? `${F.name.slice(0, 2)}圣墓` : null);
                if (tn) {
                    let best = -1, bd = 1e9;
                    C.cities.forEach((c: any, i: any) => { if (c.lost || c.fort || i === ci || !c.r || c.idx < 0 || !Cv.cities[c.idx])
                        return; const d = km(r, c.r); if (d > 40 && d < bd) {
                        bd = d;
                        best = i;
                    } });
                    if (best >= 0 && bd < 900) {
                        const q2 = at(C.cities[best].r, best);
                        const tText = `${F.name}先知与历代圣徒归葬之所，四方信众朝谒，络绎于途`;
                        const mergedT = q2.city >= 0 && Cv.cities[q2.city] ? q2.city : -1;
                        add(Object.assign(q2, { cat: 'religious', kind: 'tomb', imp: 2, year: F.founded, rel: f, name: tn, text: tText, mergedCity: mergedT }));
                        markHoly(best, f, { kind: 'tomb', rel: f, name: tn, text: tText });
                    }
                }
            }
        });
        // 圣山：每个宗教信众地区里最高的山峰
        {
            const peaks = (Cv.labels || []).filter((l: any) => (l.type === 'peak' || l.type === 'snow') && l.h), taken = new Set();
            RELS.forEach((F: any, f: any) => {
                if (F.parent >= 0)
                    return;
                let best = null;
                for (const l of peaks) {
                    if (taken.has(l))
                        continue;
                    const i = Math.min(h.H - 1, (l.y / 2) | 0) * h.W + Math.min(h.W - 1, (l.x / 2) | 0);
                    if (Cv.religion[i] !== f)
                        continue;
                    if (!best || l.h > best.h)
                        best = l;
                }
                if (!best)
                    return;
                taken.add(best);
                add({ cat: 'religious', kind: 'mountain', elev: best.h, imp: 2, year: F.founded, rel: f, x: best.x, y: best.y, city: -1, name: best.name, text: `${F.name}信众奉为神山，海拔 ${best.h.toLocaleString()} 米，岁时登临礼拜不绝` });
            });
        }
        // 神权国开国者之墓
        P.forEach((q: any) => {
            if (q.theo == null || q.peakN < 3 || !q.rulers || !q.rulers.length)
                return;
            let rr = q.rulers[0];
            for (const x of q.rulers)
                if (x[0] <= q.theo)
                    rr = x;
            const cp = (q.caps.filter((c: any) => c[0] <= q.theo).pop() || q.caps[0]);
            const ci = cp[1];
            add(Object.assign(at(cp[2], ci >= 0 && C.cities[ci] && !C.cities[ci].lost ? ci : -1), { cat: 'religious', kind: 'tomb', imp: 1, year: q.theo, rel: q.theoRel >= 0 ? q.theoRel : -1, name: `${rr[1]}墓`, text: `${short(q, q.theo)}于${G.HistoryDate.label(q.theo)}政教合一，其后首位${rr[2]}${rr[1]}身后葬于此地` }));
        });
        // ---------- 战争遗迹 ----------
        {
            const sieges = new Map();
            for (const e of Pol.events) {
                if (!(e.kind === 'sack' || e.kind === 'nomad' || e.kind === 'overthrow') || e.city === undefined || e.city < 0 || !C.cities[e.city])
                    continue;
                const Q = P[e.q];
                if (Q && Q.rtype && (Q.rebelUntil == null || e.year < Q.rebelUntil))
                    continue; /* 攻破起义军营地不算 */
                const s = sieges.get(e.city) || { n: 0, list: [] };
                s.n++;
                s.list.push(e);
                sieges.set(e.city, s);
            }
            for (const [ci, s] of sieges) {
                const c = C.cities[ci], first = s.list[0], big = s.list.some((e: any) => e.major);
                if (!big && s.n < 2)
                    continue; /* 只留名城大围：重大事件或多次被攻破 */
                add({ cat: 'war', kind: 'siege', historicCity: ci, imp: big ? 2 : 1, year: first.year, x: c.x, y: c.y, city: c.lost ? -1 : c.idx, name: `${c.name}之围`, text: s.list.slice(0, 3).map((e: any) => `${G.HistoryDate.label(e.year)}，${e.text}`).join('；') + (s.n > 3 ? `；此城前后凡 ${s.n} 度城破` : '') });
            }
        }
        // 古战场：不同国统之间反复易手最多的地方
        {
            const O = Pol.own, cnt = new Int32Array(NN), span: any[] = [];
            const pairs = new Map();
            for (let r = 1; r <= nR; r++) {
                let prev = -1, a = 1e9, b = 0;
                for (let k = O.off[r]; k < O.off[r + 1]; k++) {
                    const o = O.owner[k];
                    if (prev >= 0 && o >= 0 && P[prev] && P[o] && P[prev].lin !== P[o].lin && !P[o].rtype && !P[prev].rtype) {
                        cnt[r]++;
                        a = Math.min(a, O.year[k]);
                        b = Math.max(b, O.year[k]);
                        const key = r + ':' + Math.min(P[prev].lin, P[o].lin) + ':' + Math.max(P[prev].lin, P[o].lin);
                        pairs.set(key, (pairs.get(key) || 0) + 1);
                        pairs.set(r + '|' + key.split(':').slice(1).join(':'), [prev, o, O.year[k]]);
                    }
                    prev = o;
                }
                span[r] = [a, b];
            }
            const ord: any[] = [];
            for (let r = 1; r <= nR; r++)
                if (cnt[r] >= 4 && R.weight[r] > 0)
                    ord.push(r);
            ord.sort((a, b) => cnt[b] - cnt[a] || a - b);
            const nB = Math.max(6, Math.min(18, Math.round(nR / 110))), picked: any[] = [];
            for (const r of ord) {
                if (picked.length >= nB)
                    break;
                if (picked.some(o => km(o, r) < 450))
                    continue;
                picked.push(r);
                let bestK = null, bv = 0;
                for (const [k, v] of pairs) {
                    if (typeof v !== 'number' || !k.startsWith(r + ':'))
                        continue;
                    if (v > bv) {
                        bv = v;
                        bestK = k;
                    }
                }
                const duo = bestK ? pairs.get(r + '|' + bestK.split(':').slice(1).join(':')) : null, ci = nearCity(r);
                add(Object.assign(at(r, -1), { cat: 'war', kind: 'battle', imp: picked.length <= 4 ? 2 : 1, year: span[r][0], name: `${cname(ci) || farName(r) || '荒原'}古战场`,
                    text: `第 ${Math.round(span[r][0])}–${Math.round(span[r][1])} 年间，此地前后 ${cnt[r]} 度易手${duo ? `；${short(P[duo[0]], duo[2] - 1)}与${short(P[duo[1]], duo[2])}曾于此往复鏖战，互有得失` : ''}` }));
            }
        }
        // 战火焚毁的城
        C.cities.forEach((c: any, i: any) => {
            if (!c.lost || c.cause !== '毁于战火')
                return;
            const A = c.ancient >= 0 && D.ancient[c.ancient];
            add({ cat: 'war', kind: 'ruin', historicCity: i, imp: 1, year: c.ruined, x: c.x, y: c.y, city: -1, name: `${c.name}遗址`, text: `${A ? A.name + '旧城，' : ''}${G.HistoryDate.label(c.founded)}筑城，${G.HistoryDate.label(c.ruined)}毁于兵燹，自此废弃` });
        });
        // 起义起事处：推翻王朝或割据成国的起义
        P.forEach((q: any) => {
            if (!q.rtype || !(q.outcome === 'overthrow' || (q.outcome === 'state' && q.peakN >= 10)))
                return;
            const r = q.caps[0][2], ci = nearCity(r);
            add(Object.assign(at(r, ci), { cat: 'war', kind: 'revolt', imp: q.outcome === 'overthrow' ? 2 : 1, year: q.born, name: `${q.rebelName}起事处`, text: `${G.HistoryDate.label(q.born)}，${q.rebelName}于此揭竿而起，${q.outcome === 'overthrow' ? '其后终覆旧朝' : '其后割据一方，自立为国'}` }));
        });
        // ---------- 人文遗迹 ----------
        C.cities.forEach((c: any, i: any) => {
            if (!c.lost || c.cause === '毁于战火')
                return;
            const A = c.ancient >= 0 && D.ancient[c.ancient];
            add({ cat: 'culture', kind: 'ruin', historicCity: i, imp: A ? 2 : 1, year: c.ruined, x: c.x, y: c.y, city: -1, name: `${c.name}遗址`, text: `${A ? A.name + '旧城，' : ''}${G.HistoryDate.label(c.founded)}筑城，至${G.HistoryDate.label(c.ruined)}${c.cause || '荒废'}` });
        });
        // 废城沿用实际定都记录。古都图标仅标注为都较久的城市。
        const capitals = new Set();
        {
            const capY = new Map();
            P.forEach((q: any) => { if (q.rtype || q.peakN < Math.max(6, (Pol.EMPN || 20) * 0.4))
                return; const endY = q.died == null ? E : q.died; q.caps.forEach((c: any, i: any) => { if (c[1] < 0)
                return; const b = i + 1 < q.caps.length ? q.caps[i + 1][0] : endY, o = capY.get(c[1]) || { y: 0, list: [] }; o.y += Math.max(0, b - c[0]); o.list.push(...capitalPeriods(q, c[0], b, c[2])); capY.set(c[1], o); }); });
            for (const [ci, o] of capY) if (o.y > 0) capitals.add(ci);
            const capTop = [...capY].sort((a, b) => b[1].y - a[1].y).slice(0, Math.max(12, Math.min(30, Math.round(nR / 50)))); /* 只取为都最久的一批 */
            for (const [ci, o] of capTop) {
                const c = C.cities[ci];
                if (!c || o.y < 250 || (!c.lost && c.idx >= 0 && Cv.cities[c.idx] && Cv.cities[c.idx].capital !== undefined))
                    continue;
                o.list.sort((a: any, b: any) => a[0] - b[0]);
                add({ cat: 'culture', kind: 'capital', historicCity: ci, ceased: o.list.at(-1)[1], imp: o.y >= 400 ? 3 : 2, year: o.list[0][0], x: c.x, y: c.y, city: c.lost ? -1 : c.idx, name: `${c.name}${c.lost ? '故都遗址' : '古都'}`, text: `先后为${o.list.slice(0, 3).map((l: any) => `${l[2]}（${G.HistoryDate.shortLabel(l[0])}–${G.HistoryDate.shortLabel(l[1])}）`).join('、')}${o.list.length > 3 ? '等' + o.list.length + '段时期' : ''}的都城，累计为都 ${Math.round(o.y)} 年` });
            }
        }
        // 帝王陵：最强盛的若干国统的开国之君
        {
            const byLin = new Map();
            P.forEach((q: any) => { if (q.rtype || !q.rulers || !q.rulers.length)
                return; const o = byLin.get(q.lin); if (!o || q.peakN > o.peakN)
                byLin.set(q.lin, q); });
            const top = [...byLin.values()].sort((a, b) => b.peakN - a.peakN).slice(0, Math.max(6, Math.min(14, Math.round(nR / 120))));
            for (const q of top) {
                const rr = q.rulers[0], cp = q.caps[0], ci = cp[1] >= 0 && C.cities[cp[1]] ? cp[1] : -1, temple = G.CultureExt.TEMPLE.find((t: any) => rr[1].startsWith(t + ' ')), house = q.houses?.[rr[3]]?.[1] || '';
                add(Object.assign(at(cp[2], ci), { cat: 'culture', kind: 'mausoleum', imp: 2, year: rr[0], name: temple ? `${dated(q.names, rr[0])[1]}${temple}陵` : `${rr[1]}陵墓`, text: `${short(q, rr[0])}开国之君${rr[2]}${rr[1]}的寝陵（${G.HistoryDate.label(rr[0])}即位${house ? '，' + house : ''}）` }));
            }
        }
        // 文明摇篮
        D.cradles.forEach((cr: any) => { const y = D.Y[NN + cr.region], ci = bigIn(cr.region); add(Object.assign(at(cr.region, ci), { cat: 'culture', kind: 'cradle', imp: 3, year: G.HistoryDate.ceil(y), name: `${cr.name || cr.river || '大河'}摇篮`, text: `${cr.river ? cr.river + '河谷，' : ''}约${G.HistoryDate.label(y)}，世间最早的一批农耕村落在此出现，文明由此发端` })); });
        // 同一处废城的都城、围城和遗址记录共用故址和弃城时间。
        for (const o of out) {
            const c = C.cities[o.historicCity];
            if (!c?.lost) continue;
            o.ruined = c.ruined;
            o.founded = c.founded;
            o.wasCapital = capitals.has(o.historicCity);
        }
        // 同一座城上的多处遗迹轻微错开，避免重叠
        const seen = new Map();
        for (const o of out) {
            const k = Math.round(o.x / 3) + ':' + Math.round(o.y / 3), n = seen.get(k) || 0;
            if (n) {
                o.x += 2.4 * Math.cos(n * 2.1);
                o.y += 2.4 * Math.sin(n * 2.1);
            }
            seen.set(k, n + 1);
        }
        // 挂出当年国号叙述函数供 works-geo 与 wonders 复用
        Hc._shortFn = short;
        return out;
    }
    G.HistoryHeritage = { build, shortFor };
})(typeof self !== 'undefined' ? self : this);
