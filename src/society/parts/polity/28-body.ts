        // ---------- 殖民地城市：宗主国文化库起名；港口先建，再随殖民一圈圈向内陆推进 ----------
        const INFPol = 1e9;
        interface ColonialCityPol {
            i: number; k: number; old: string; name: string; from: number; founded: number; metro: number; port: boolean;
        }
        const colonial = { year: new Float64Array(nR + 1).fill(INFPol), metro: new Int32Array(nR + 1).fill(-1), cities: new Array<ColonialCityPol>() };
        {
            const used = new Set();
            const metroOf = (p0: any) => {
                let x = p0;
                if (typeOfCult(PPol[x].civ) === 'new-world' && PPol[x].colonialFrom === undefined)
                    return -1;
                for (let g = 0; g < 30 && x >= 0; g++) {
                    const Q = PPol[x];
                    if (!isNW(Q.caps[0].r))
                        return x;
                    if (Q.colonialFrom !== undefined) {
                        x = Q.colonialFrom;
                        continue;
                    }
                    const pa = Q.parents.find((k: any) => k.kind === 'split' || k.kind === 'secede' || k.kind === 'dynasty' || k.kind === 'revolt');
                    if (!pa)
                        return -1;
                    x = pa.id;
                }
                return -1;
            };
            const mCache = new Map(), mOf = (p0: any) => { if (!mCache.has(p0))
                mCache.set(p0, metroOf(p0)); return mCache.get(p0); };
            for (let i = 0; i < log.length; i += 3) {
                const r = log[i], y = log[i + 1], o = log[i + 2];
                if (o < 0 || !isNW(r) || y >= colonial.year[r] || colonialAge === null || y < colonialAge)
                    continue;
                const m = mOf(o); /* 大航海以前（陆路相连）的占领不算殖民 */
                if (m >= 0) {
                    colonial.year[r] = y;
                    colonial.metro[r] = m;
                }
            }
            // 离殖民海岸的步数（只走已殖民的新大陆区块）
            const hop = new Int16Array(nR + 1).fill(-1), qq: any[] = [];
            for (let r = 1; r <= nR; r++)
                if (colonial.year[r] < INFPol && RPol.coast[r]) {
                    hop[r] = 0;
                    qq.push(r);
                }
            for (let k = 0; k < qq.length; k++) {
                const a = qq[k];
                for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                    const b = RPol.nbr[kk];
                    if (hop[b] >= 0 || colonial.year[b] >= INFPol || RPol.edges[RPol.eid[kk]].sea)
                        continue;
                    hop[b] = hop[a] + 1;
                    qq.push(b);
                }
            }
            // 每座城最晚必须存在的年份：当过首都、被劫掠、编年史提到过
            const mustBy = new Float64Array(CPol.cities.length).fill(INFPol);
            for (const q of PPol)
                for (const c of q.caps)
                    if (c.city >= 0)
                        mustBy[c.city] = Math.min(mustBy[c.city], c.year);
            G.HistoryAdministration.protectSeatCities(mustBy, PV);
            administration.protectTransportCities(mustBy);
            // 参与过冬季结算的聚落在该时点已存在，后续殖民本地化不能把它改成更晚才建成。
            if(firstWinter) mustBy[firstWinter.city]=Math.min(mustBy[firstWinter.city],firstWinter.year);
            for (const e of events)
                if (e.city !== undefined && e.city >= 0)
                    mustBy[e.city] = Math.min(mustBy[e.city], e.year);
            for (let k = 0; k < sacks.length; k += 3)
                mustBy[sacks[k]] = Math.min(mustBy[sacks[k]], sacks[k + 1]);
            const nativeCap = new Set();
            for (const q of PPol)
                if (typeOfCult(q.civ) === 'new-world')
                    for (const c of q.caps)
                        if (c.city >= 0)
                            nativeCap.add(c.city);
            const rndC = mulberry32Pol((h.seed | 0) + 3131);
            // 宗主国的城市名池：先用库里没用过的城名，偶尔“新 + 宗主国大城名”
            const metroBig = (m: any, y: any) => { let b = -1, bp = 0; for (let r = 1; r <= nR; r++) {
                if (isNW(r))
                    continue;
                for (const i of cityIn[r]) {
                    const c = CPol.cities[i];
                    if (!alivePol(c, y) || c.lost)
                        continue;
                    if (ownerAtYear(r, y) !== m)
                        continue;
                    const v = popAtPol(i, y);
                    if (v > bp) {
                        bp = v;
                        b = i;
                    }
                }
            } return b; };
            const ownLog = new Map();
            for (let i = 0; i < log.length; i += 3) {
                const r = log[i];
                if (!ownLog.has(r))
                    ownLog.set(r, []);
                ownLog.get(r).push(log[i + 1], log[i + 2]);
            }
            function ownerAtYear(r: number, y: number) { const L = ownLog.get(r); if (!L)
                return -1; let o = -1, yy = -INFPol; for (let k = 0; k < L.length; k += 2)
                if (L[k] <= y && L[k] >= yy) {
                    yy = L[k];
                    o = L[k + 1];
                } return o; }
            const bigNames = new Map();
            CPol.cities.forEach((c: any, i: any) => {
                const r = c.r;
                if (!r || c.lost || !isNW(r) || !(colonial.year[r] < INFPol))
                    return;
                const cy = colonial.year[r], m = colonial.metro[r];
                if (m < 0 || cy > mustBy[i])
                    return;
                if (c.founded < cy && (nativeCap.has(i) || mustBy[i] < cy || popAtPol(i, cy) >= 15000))
                    return; // 治所或本土大城早已存在时，不能把建城推到殖民后
                const port = c.type === 'port' || c.type === 'island-port', d = Math.max(0, hop[r]), q = rndC();
                const rank = cityIn[r].indexOf(i);
                let f = cy + (port ? 5 + 35 * q : 25 + 45 * d + 50 * q) + (c.fort ? -10 : 0) + 30 * Math.max(0, rank);
                if (f > E - 8)
                    f = cy + (E - 8 - cy) * (port ? 0.1 + 0.2 * q : Math.min(0.95, 0.3 + 0.12 * d + 0.2 * q));
                f = Math.max(cy, Math.min(f, mustBy[i], E - 5));
                const lib = libOf(PPol[m].civ);
                let nm = '';
                if (!c.fort && rndC() < 0.18) {
                    const yb = Math.round(f / 10) * 10;
                    let base = bigNames.get(m + ':' + yb);
                    if (base === undefined) {
                        const bi = metroBig(m, f);
                        base = bi >= 0 ? CPol.cities[bi].name : '';
                        bigNames.set(m + ':' + yb, base);
                    }
                    if (base && base.length <= 5 && !/^新/.test(base) && !used.has('新' + base))
                        nm = '新' + base;
                }
                if (!nm)
                    for (const cn of (lib.n && lib.n.cities) || [])
                        if (!used.has(cn)) {
                            nm = cn;
                            break;
                        }
                if (!nm)
                    nm = G.NameGen.make(lib, 'city', used, rndC);
                used.add(nm);
                colonial.cities.push({ i, k: c.idx, old: c.name, name: nm, from: c.founded, founded: G.HistoryDate.ceil(f), metro: m, port });
                c.name = nm;
                c.founded = G.HistoryDate.ceil(f);
                c.colonial = m;
                if (c.idx >= 0 && h.settlements[c.idx])
                    h.settlements[c.idx].name = nm;
                // 人口：建城后由小到大，现在的人口不变
                const span = Math.max(20, E - c.founded);
                for (const [A, nT, st] of [[CPol.pop, CPol.popN, CPol.popStep], [CPol.popF, CPol.popNF, CPol.popStepF]]) {
                    if (!A)
                        continue;
                    for (let j = 0; j < nT; j++) {
                        const y = Math.min(E, j * st);
                        A[i * nT + j] = y < c.founded ? 0 : Math.round(c.final * Math.max(0.02, Math.pow((y - c.founded) / span, 1.4)));
                    }
                    A[i * nT + nT - 1] = c.final;
                }
            });
            // 内陆城市不早于同一宗主国在这块大陆上的第一座港口（没有港口则不早于第一座殖民城市）
            const firstAt = new Map();
            for (const o of colonial.cities) {
                const key = o.metro + ':' + RPol.landComp[CPol.cities[o.i].r], f0 = firstAt.get(key);
                const v = o.port ? o.founded : o.founded + 1e5;
                if (f0 === undefined || v < f0)
                    firstAt.set(key, v);
            }
            for (const o of colonial.cities) {
                if (o.port)
                    continue;
                const c = CPol.cities[o.i], f0 = firstAt.get(o.metro + ':' + RPol.landComp[c.r]) % 1e5, lo = Math.min(E - 5, f0 + 15 + 10 * Math.max(0, hop[c.r]));
                if (c.founded < lo && lo <= mustBy[o.i]) {
                    c.founded = o.founded = G.HistoryDate.ceil(lo);
                    const span = Math.max(20, E - c.founded);
                    for (const [A, nT, st] of [[CPol.pop, CPol.popN, CPol.popStep], [CPol.popF, CPol.popNF, CPol.popStepF]]) {
                        if (!A)
                            continue;
                        for (let j = 0; j < nT - 1; j++) {
                            const y = Math.min(E, j * st);
                            A[o.i * nT + j] = y < c.founded ? 0 : Math.round(c.final * Math.max(0.02, Math.pow((y - c.founded) / span, 1.4)));
                        }
                    }
                }
            }
            // 水路和编年史使用最终建城日期。已被行政或要塞采用的路留在原开通年。
            const byI = new Map(colonial.cities.map(o => [o.i, o]));
            for (const e of CPol.events)
                if (e.city !== undefined && byI.has(e.city) && e.kind === 'found') {
                    const o = byI.get(e.city)!;
                    e.year = o.founded;
                    e.text = `${G.HistoryCities.reference(o.i)}建城（殖民地）`;
                }
            refreshRoutesPol();
            // 首批殖民港口记入编年史（每个宗主国一条）
            const firstC = new Map();
            for (const o of colonial.cities) {
                const f0 = firstC.get(o.metro);
                if (!f0 || o.founded < f0.founded || (o.founded === f0.founded && o.port))
                    firstC.set(o.metro, o);
            }
            for (const o of firstC.values())
                ev(o.founded, 'colonyCity', { p: o.metro, city: o.i, r: CPol.cities[o.i].r, port: o.port });
            // 新大陆航线开通记入编年史：每座旧大陆港口第一次开出通往新大陆的跨洋航线时记一条
            const nwCity = (i: number) => !!(CPol.cities[i]?.r && isNW(CPol.cities[i].r)), laneSeen = new Set();
            for (const ln of CPol.lanes) {
                if (ln.kind !== 'sea' || nwCity(ln.sa) === nwCity(ln.sb))
                    continue;
                const ow = nwCity(ln.sa) ? ln.sb : ln.sa, nw = ow === ln.sa ? ln.sb : ln.sa;
                if (laneSeen.has(ow))
                    continue;
                laneSeen.add(ow);
                const r = CPol.cities[ow].r;
                ev(ln.year, 'nwLane', { p: ownerAtYear(r, ln.year), city: ow, city2: nw, r, km: Math.round(ln.km || 0) });
            }
        }
