        // ---------- 飞地：与本土隔着他国、又远又小的零碎领地守不住，多半割让（或被邻国吞并）给包围它的国家；海外与大块的领地不在此列 ----------
        function resolveExclaves(y: number, final?: boolean) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const byP = new Map<number, number[]>();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && !PPol[p].rebel) {
                    let L = byP.get(p);
                    if (!L)
                        byP.set(p, L = []);
                    L.push(r);
                }
            }
            for (const [p, regs] of byP) {
                if (regs.length < 2)
                    continue;
                const q = PPol[p];
                const seen = new Set(), comps = [];
                for (const s0 of regs) {
                    if (seen.has(s0) || owner[s0] !== p)
                        continue;
                    const g = [s0];
                    seen.add(s0);
                    for (let i = 0; i < g.length; i++)
                        for (let k = RPol.off[g[i]]; k < RPol.off[g[i] + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const b = RPol.nbr[k];
                            if (owner[b] === p && !seen.has(b)) {
                                seen.add(b);
                                g.push(b);
                            }
                        }
                    comps.push(g);
                }
                if (comps.length < 2)
                    continue;
                const largest = comps.reduce((a, b) => b.length > a.length ? b : a);
                let main = comps.find(g => g.includes(q.cap)) || largest;
                if (main !== largest && main.length < 0.5 * largest.length && RPol.landComp[main[0]] === RPol.landComp[largest[0]]) {
                    // 失去陆上联系时也不能让短期攻占的新地取代本土。
                    const body=largest.filter(r=>coreDistrict(q,r,y));
                    const residents=(regs: number[])=>regs.reduce((s, r) =>s+human.total(r),0);
                    const city=body.length>2*main.length && residents(body)>residents(main)*1.5 ? coreRefuge(q,body,y) : -1;
                    if (city>=0 && y-CPol.cities[city].founded>=50) {
                        recordCapital(q,y,'exclave',CPol.cities[city].r,city);
                        main = largest;
                    }
                } // 都城困在一小块孤地上：迁回疆土主体
                const lc = RPol.landComp[main[0]];
                for (const g of comps) {
                    if (g === main || RPol.landComp[g[0]] !== lc)
                        continue; // 隔海的领地不算
                    let far = Infinity;
                    for (const a of g)
                        for (const b of main) {
                            const d = kmBetween(a, b);
                            if (d < far)
                                far = d;
                        }
                    if (g.length > Math.max(4, 0.35 * main.length)) { // 大块的远地或同大陆被彻底切断的大块领土：与本土无陆路相连，终会自立
                        const canSecede = (final ? far > 0 : far > 320 && rndX() <= 0.14) && g.length >= 3 && splitSlots();
                        if (canSecede) {
                            const seat = bigRegion(g, y), civ = creole(seat, q, y);
                            if (civilized(civ) && (seatCity(seat, y) >= 0 || RPol.pasture[seat])) {
                                const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                                PPol[c].org = q.org;
                                PPol[c].claimLin = q.lin;
                                PPol[c].claimUntil = y + 300;
                                PPol[c].coh = 0.8;
                                inheritRegions(g.map(r => [r, c]), y);
                                ev(y, 'secede', { p: c, q: p, r: seat });
                                continue;
                            }
                        }
                        // 终局若无法独立且块体不大（如隔海湾被切断的 2~6 格同大陆飞地），落入下方归并给包围邻国而非保留隔湾飞地
                        if (!final || g.length > 6)
                            continue;
                    }
                    const touch = new Map();
                    for (const a of g)
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const o = owner[RPol.nbr[k]];
                            if (o !== p && live(o))
                                touch.set(o, (touch.get(o) || 0) + Math.max(1, RPol.edges[RPol.eid[k]].len || 1));
                        }
                    let to = -1, best = 0;
                    for (const [o, v] of touch)
                        if (v > best) {
                            best = v;
                            to = o;
                        }
                    if (to < 0 || to === p)
                        continue;
                    // 同大陆上与本土彻底陆断的飞地（包括隔着海湾相望的短距断块）：终局一律归并给陆地包围最长的邻国，推演期按距离加速结清
                    if (!final && rndX() > (far > 250 ? 0.5 : far > 120 ? 0.3 : 0.22))
                        continue;
                    inheritRegions(g.map(r => [r, to]), y);
                    if (q.peakN >= 3 || PPol[to].peakN >= 3)
                        ev(y, 'exclave', { p: to, q: p, r: g[0], n: g.length });
                }
            }
        }
        // ---------- 国中国与游牧腹地孤岛清理：被单一强国/游牧死围的小国，以及被游牧海洋彻底孤立包围的内陆定居斑块 ----------
        function resolveEnclavedStates(y: number, final = false) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const byP = new Map<number, number[]>();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (live(p)) {
                    let list = byP.get(p);
                    if (!list) byP.set(p, list = []);
                    list.push(r);
                }
            }
            interface EnclaveCand {
                v: number;
                host: number;
                loose: boolean;
                n: number;
                mode: 'solidHost' | 'looseHost' | 'steppeRevert';
                backType?: 'nomadic' | 'tribal';
            }
            const candidates: EnclaveCand[] = [];
            // 候选收集结束后才开始兼并。此处任一在世且有领土的附庸都算，包括都护府。
            const lords = new Set<number>();
            for (const x of currentPolities)
                if (x.died === null && x.n > 0 && x.liege >= 0) lords.add(x.liege);
            for (const [v, regs] of byP) {
                const q = PPol[v];
                const isLoose = steppeOrLooseAt(q, y);
                // 有附庸的主国不算弱小内飞国
                if (lords.has(v)) continue;
                // 这类属地可以战败或解约，但地图轮廓清理本身不能撤销主属协定。
                if (protectedFromMergerPol(q, y)) continue;
                // 保留极少数教皇国式的圣城神权小国
                if (!isLoose && q.theo !== undefined) continue;
                let touchesSea = false;
                let wildLen = 0, looseLen = 0, solidLen = 0;
                let areaSum = 0, pastSum = 0, potSum = 0, woodSum = 0;
                const touch = new Map<number, number>();
                const looseTouch = new Map<number, number>();
                for (const a of regs) {
                    const ar = Math.max(1, RPol.area[a] || 1);
                    areaSum += ar;
                    pastSum += (RPol.pasture[a] || 0) * ar;
                    potSum += (RPol.pot[a] || 0) * ar;
                    woodSum += (RPol.woodland[a] || 0) * ar;
                    if (RPol.coast[a]) touchesSea = true;
                    for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                        const b = RPol.nbr[k];
                        const ed = RPol.edges[RPol.eid[k]];
                        if (eSea[k]) {
                            // 只要连接跨海邻格（哪怕是可渡海峡），便有海上通途不算死围
                            if (ed.km > 0) touchesSea = true;
                            continue;
                        }
                        const o = owner[b];
                        if (o === v) continue;
                        const w = Math.max(1, ed.len || 1);
                        if (o < 0) wildLen += w;
                        else if (live(o)) {
                            touch.set(o, (touch.get(o) || 0) + w);
                            if (steppeOrLooseAt(PPol[o], y)) {
                                looseLen += w;
                                looseTouch.set(o, (looseTouch.get(o) || 0) + w);
                            } else {
                                solidLen += w;
                            }
                        }
                    }
                    if (touchesSea) break;
                }
                if (touchesSea || !touch.size) continue;
                const totalExt = looseLen + solidLen + wildLen;
                if (totalExt <= 0) continue;
                let host = -1, bestLen = 0;
                for (const [o, len] of touch) {
                    if (len > bestLen) { bestLen = len; host = o; }
                }
                let bestLooseHost = -1, bestLooseLen = 0;
                for (const [o, len] of looseTouch) {
                    if (len > bestLooseLen) { bestLooseLen = len; bestLooseHost = o; }
                }
                // 1) 传统“国中国”：被单一成形定居强国 90% 以上陆地合围的小国或部落洞
                if (regs.length <= (isLoose ? 5 : 3) && host >= 0 && live(host) && !steppeOrLooseAt(PPol[host], y)) {
                    const Hq = PPol[host];
                    if (bestLen >= totalExt * 0.90 && Hq.n >= Math.max(regs.length * 2.2, 5)) {
                        candidates.push({ v, host, loose: isLoose, n: regs.length, mode: 'solidHost' });
                        continue;
                    }
                }
                // 2) 游牧海洋中的孤立实心文明国（如被汗国死围的弹丸国、或孤悬西伯利亚/大草原部落群中心的实心王国）
                if (!isLoose) {
                    const avgPast = pastSum / Math.max(1, areaSum);
                    const avgPot = potSum / Math.max(1, areaSum);
                    const avgWood = woodSum / Math.max(1, areaSum);
                    const touchesLiege = q.liege >= 0 && (touch.get(q.liege) || 0) > 0;
                    if (touchesLiege) continue;
                    // 2a) 被单一游牧汗国/部落联盟 75%+ 死围（或完全不接触任何定居国且 82%+ 被游牧包围）的小实心国 -> 归并入外侧游牧汗国
                    if (regs.length <= 5 && bestLooseHost >= 0 && live(bestLooseHost) && PPol[bestLooseHost].n >= Math.max(regs.length * 1.6, 4) &&
                        (bestLooseLen >= totalExt * 0.75 || (looseLen >= totalExt * 0.82 && solidLen === 0))) {
                        candidates.push({ v, host: bestLooseHost, loose: false, n: regs.length, mode: 'looseHost' });
                        continue;
                    }
                    // 2b) 四面被多支游牧/部落空间包围 >= 64%、几乎不接触定居文明圈（<= 22%），且处于草原/寒林/中低农耕带或规模不大
                    const surroundedByNomads = looseLen >= totalExt * 0.64 && solidLen <= totalExt * 0.22;
                    const pureSteppeSmall = regs.length <= 4 && avgPast >= 0.58 && avgPot < 0.38 && looseLen >= totalExt * 0.55;
                    const frontierLand = avgPast >= 0.20 || avgPot < 0.48 || avgWood >= 0.28 || regs.length <= 6;
                    if ((surroundedByNomads && regs.length <= 16 && frontierLand) || pureSteppeSmall) {
                        if (regs.length <= 4 && bestLooseHost >= 0 && live(bestLooseHost) && PPol[bestLooseHost].n >= regs.length + 2) {
                            candidates.push({ v, host: bestLooseHost, loose: false, n: regs.length, mode: 'looseHost' });
                        } else {
                            candidates.push({
                                v,
                                host: bestLooseHost,
                                loose: false,
                                n: regs.length,
                                mode: 'steppeRevert',
                                backType: avgPast >= 0.34 ? 'nomadic' : 'tribal'
                            });
                        }
                    }
                }
            }
            for (const c of candidates) {
                if (!live(c.v)) continue;
                const q = PPol[c.v];
                if (c.mode === 'looseHost') {
                    if (!live(c.host)) continue;
                    const prob = y >= E - 140 ? 0.80 : 0.52;
                    if (!final && (rndX() > prob || peacefulRecv.has(c.host) || peacefulRecv.has(c.v))) continue;
                    if (!final) peacefulRecv.add(c.host);
                    inheritOwned(c.v, c.host, y);
                    if (q.liege >= 0) setLiege(c.v, -1, y, 'annexV', true);
                    kill(c.v, y, c.host, 'integrate');
                    ev(y, 'union', { p: c.host, q: c.v, r: q.cap, reason: 'encircled' });
                    continue;
                }
                if (c.mode === 'steppeRevert') {
                    const prob = y >= E - 140 ? 0.75 : 0.35;
                    if (!final && rndX() > prob) continue;
                    if (q.liege >= 0) setLiege(c.v, -1, y, 'free', !q.protectorate);
                    const bt = c.backType || 'tribal';
                    q.loose = bt;
                    delete q.looseUntil;
                    q.republic = false;
                    if (bt === 'nomadic') {
                        q.nomad = true;
                        delete q.settled;
                        delete q.settledCiv;
                        delete q._settledRegion;
                        delete q.leftSteppe;
                    } else {
                        q.nomad = false;
                    }
                    // 回归松散政体时同步撤除省建制，保持与部落/游牧地图样式一致
                    const regsV = ownedRegions(c.v);
                    const touchedPv = new Set<number>();
                    for (const r of regsV) {
                        if (prov[r] >= 0) {
                            touchedPv.add(prov[r]);
                            setProv(r, -1, y);
                        }
                    }
                    for (const pvId of touchedPv) {
                        const X = PV[pvId];
                        if (X && X.abolished === null && X.n === 0) {
                            X.abolished = y;
                            X.abolishWhy = 'loose';
                        }
                    }
                    delete q.org;
                    assessGovernment(c.v, y);
                    continue;
                }
                if (!live(c.host)) continue;
                const Hq = PPol[c.host];
                if (c.loose) {
                    if (!final && (rndX() > 0.62 || peacefulRecv.has(c.host) || peacefulRecv.has(c.v))) continue;
                    if (!final) peacefulRecv.add(c.host);
                    inheritOwned(c.v, c.host, y);
                    if (q.liege >= 0) setLiege(c.v, -1, y, 'annexV', true);
                    kill(c.v, y, c.host, 'integrate');
                    ev(y, 'union', { p: c.host, q: c.v, r: q.cap, reason: 'encircled' });
                    continue;
                }
                // 共主邦联内部本身就允许同宗诸侯嵌合，除非已被邦联外单一强国彻底孤立包围
                if (q.liege >= 0 && topLiege(q.id) === topLiege(c.host) && isConfederationPolity(PPol[topLiege(c.host)]) && countConfedMembersPol(topLiege(c.host)) >= 4)
                    continue;
                const shouldIntegrate = final
                    ? (c.n <= 2 || (c.n === 3 && Hq.n >= 12))
                    : ((q.liege === c.host || sg[Hq.cap] >= 6) && Hq.n >= c.n * 3 && rndX() < 0.36);
                if (shouldIntegrate && (final || (!peacefulRecv.has(c.host) && !peacefulRecv.has(c.v)))) {
                    if (!final) peacefulRecv.add(c.host);
                    inheritOwned(c.v, c.host, y);
                    if (q.liege >= 0) setLiege(c.v, -1, y, 'annexV', true);
                    kill(c.v, y, c.host, 'integrate');
                    ev(y, 'union', { p: c.host, q: c.v, r: q.cap, reason: 'encircled' });
                } else if (q.liege < 0 && Hq.liege < 0 && (final || rndX() < 0.55)) {
                    setLiege(c.v, c.host, y, 'submit');
                }
            }
        }
        // ---------- 蛇形走廊与单格细颈清理：削平贴边拉丝长蛇尾，过长远端走廊顺势并入外侧强邻、改置边疆都护府或独立分立 ----------
        function resolveSnakeCorridors(y: number, final = false) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0;
            const buildMain = (p: number): number[] => {
                const q = PPol[p];
                const regs = ownedRegions(p);
                if (regs.length < 5) return [];
                const seen = new Set<number>();
                let main: number[] = [];
                for (const r0 of regs) {
                    if (seen.has(r0)) continue;
                    const g = [r0];
                    seen.add(r0);
                    for (let i = 0; i < g.length; i++) {
                        const a = g[i];
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (eSea[k]) continue;
                            const b = RPol.nbr[k];
                            if (owner[b] === p && !seen.has(b)) {
                                seen.add(b);
                                g.push(b);
                            }
                        }
                    }
                    if (g.includes(q.cap) || (!main.includes(q.cap) && g.length > main.length))
                        main = g;
                }
                return main;
            };
            const polIds: number[] = [];
            for (const q of currentPolities) {
                if (live(q.id) && !looseAt(q, y) && !nomadAt(q, y) && q.n >= 5)
                    polIds.push(q.id);
            }
            // 第一阶段：识别 1 格细腰割点吊着的狭长远端蛇尾
            for (const p of polIds) {
                if (!live(p)) continue;
                const q = PPol[p];
                if (q.n < 6) continue;
                const maxPasses = final ? 2 : 1;
                for (let pass = 0; pass < maxPasses; pass++) {
                    const main = buildMain(p);
                    if (main.length < 6 || !main.includes(q.cap)) break;
                    const mainSet = new Set<number>(main);
                    let areaSum = 0, degSum = 0, maxSpan = 0;
                    for (let i = 0; i < main.length; i++) {
                        const a = main[i];
                        areaSum += Math.max(1, RPol.area[a] || 1);
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (!eSea[k] && mainSet.has(RPol.nbr[k])) degSum++;
                        }
                        for (let j = i + 1; j < main.length; j++) {
                            const d = kmBetween(a, main[j]);
                            if (d > maxSpan) maxSpan = d;
                        }
                    }
                    const eqDiam = 2 * Math.sqrt(Math.max(1, areaSum) / Math.PI);
                    const elong = maxSpan / Math.max(1, eqDiam);
                    const avgDeg = degSum / main.length;
                    // 计算从首都出发的国内陆路距离
                    const routeKm = new Map<number, number>([[q.cap, 0]]);
                    const rq: number[] = [q.cap];
                    for (let i = 0; i < rq.length; i++) {
                        const a = rq[i], da = routeKm.get(a)!;
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (eSea[k]) continue;
                            const b = RPol.nbr[k];
                            if (!mainSet.has(b)) continue;
                            const nd = da + Math.max(1, RPol.edges[RPol.eid[k]].km || kmBetween(a, b));
                            if (nd + 1 < (routeKm.get(b) ?? Infinity)) {
                                routeKm.set(b, nd);
                                rq.push(b);
                            }
                        }
                    }
                    let maxRk = 0;
                    for (const d of routeKm.values()) if (d > maxRk) maxRk = d;
                    const reachRef = Math.max(700 * geographicScale, q.reachNow || REACH[Math.max(2, sg[q.cap])] * geographicScale);
                    const corridorLimit = Math.min(2000 * geographicScale, Math.max(1000 * geographicScale, reachRef * 0.64));
                    const needsTrim = elong >= 2.20 || avgDeg < 2.20 || maxRk > corridorLimit || main.length >= 9;
                    if (!needsTrim) break;

                    // 查找最严重的细腰割点及其远端蛇尾
                    let bestTail: number[] | null = null;
                    let bestCut = -1;
                    let bestScore = 0;
                    let bestMaxRk = 0;
                    let bestAvgDeg = 9;
                    for (const cut of main) {
                        if (cut === q.cap) continue;
                        const vis = new Set<number>([q.cap, cut]);
                        const bq: number[] = [q.cap];
                        for (let i = 0; i < bq.length; i++) {
                            const a = bq[i];
                            for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                                if (eSea[k]) continue;
                                const b = RPol.nbr[k];
                                if (mainSet.has(b) && !vis.has(b)) {
                                    vis.add(b);
                                    bq.push(b);
                                }
                            }
                        }
                        const tail: number[] = [];
                        for (const r of main) {
                            if (!vis.has(r)) tail.push(r);
                        }
                        if (tail.length < 2 || tail.length > Math.floor(main.length * 0.45)) continue;
                        if (main.length - tail.length < 4) continue;
                        const tailSet = new Set<number>(tail);
                        let tDegSum = 0, tMaxRk = 0, tMaxStraight = 0;
                        for (const r of tail) {
                            const rk = routeKm.get(r) || 0;
                            if (rk > tMaxRk) tMaxRk = rk;
                            const ds = kmBetween(q.cap, r);
                            if (ds > tMaxStraight) tMaxStraight = ds;
                            for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                                if (!eSea[k] && tailSet.has(RPol.nbr[k])) tDegSum++;
                            }
                        }
                        const tAvgDeg = tDegSum / tail.length;
                        const isThinChain = tail.length >= 3 && tAvgDeg <= 2.12;
                        const isHeavyPinch = tail.length >= 4 && main.length >= 10 && tMaxRk > 1800 * geographicScale;
                        const isFarCorridor = tMaxRk > corridorLimit || (tMaxRk > tMaxStraight * 1.42 && tMaxRk > 620 * geographicScale);
                        let remMaxSpan = 0;
                        if (!isThinChain && !isFarCorridor && !isHeavyPinch && elong >= 2.40) {
                            const rem: number[] = [];
                            for (const r of main) if (!tailSet.has(r)) rem.push(r);
                            for (let i = 0; i < rem.length; i++)
                                for (let j = i + 1; j < rem.length; j++) {
                                    const d = kmBetween(rem[i], rem[j]);
                                    if (d > remMaxSpan) remMaxSpan = d;
                                }
                        }
                        const spanDrop = maxSpan > 0 && remMaxSpan > 0 ? (maxSpan - remMaxSpan) / maxSpan : 0;
                        if (!isThinChain && !isFarCorridor && !isHeavyPinch && !(elong >= 2.40 && spanDrop >= 0.18)) continue;
                        const sc = (isFarCorridor ? 1.8 : 1) * (isHeavyPinch ? 1.6 : 1) * (isThinChain ? 1.5 : 1) * (tMaxRk / Math.max(1, corridorLimit)) * (1 + tail.length * 0.15) * (1 + spanDrop);
                        if (sc > bestScore) {
                            bestScore = sc;
                            bestTail = tail;
                            bestCut = cut;
                            bestMaxRk = tMaxRk;
                            bestAvgDeg = tAvgDeg;
                        }
                    }
                    if (!bestTail || bestCut < 0) break;

                    // 统计蛇尾的外部陆地邻国接壤长度与回连细颈长度
                    const tailSet = new Set<number>(bestTail);
                    let neckLen = 0;
                    const extSolid = new Map<number, number>();
                    const extAll = new Map<number, number>();
                    for (const r of bestTail) {
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            if (eSea[k]) continue;
                            const nb = RPol.nbr[k];
                            const w = Math.max(1, RPol.edges[RPol.eid[k]].len || 1);
                            if (nb === bestCut) {
                                neckLen += w;
                                continue;
                            }
                            if (tailSet.has(nb)) continue;
                            const o = owner[nb];
                            if (o !== p && live(o)) {
                                extAll.set(o, (extAll.get(o) || 0) + w);
                                if (!steppeOrLooseAt(PPol[o], y)) extSolid.set(o, (extSolid.get(o) || 0) + w);
                            }
                        }
                    }
                    let bestSolidO = -1, bestSolidLen = 0;
                    for (const [o, w] of extSolid) if (w > bestSolidLen) { bestSolidLen = w; bestSolidO = o; }
                    let bestAnyO = -1, bestAnyLen = 0;
                    for (const [o, w] of extAll) if (w > bestAnyLen) { bestAnyLen = w; bestAnyO = o; }

                    const severeSnake = elong >= 2.65 || bestAvgDeg <= 2.02 || bestMaxRk > Math.min(2300 * geographicScale, Math.max(1300 * geographicScale, reachRef * 0.85)) || (bestTail.length >= 4 && bestMaxRk > 1800 * geographicScale);
                    let resolved = false;

                    // 策略 A：短细蛇尾（<=4 格）且外侧有实心邻国广泛包裹 -> 顺势割让抹平毛刺
                    if (bestTail.length <= 4 && bestSolidO >= 0 && bestSolidLen >= Math.max(1, neckLen) * 1.35) {
                        if (final || rndX() < (severeSnake ? 0.62 : 0.40)) {
                            inheritRegions(bestTail.map((r) => [r, bestSolidO]), y);
                            ev(y, 'exclave', { p: bestSolidO, q: p, r: bestTail[0], n: bestTail.length });
                            resolved = true;
                        }
                    }
                    // 策略 B：大中型国家较长蛇尾（>=4 格，剩余主体 >=6 格，有城邑与自立潜力）-> 推演期优先设远疆都护府或独立分立（终局不额外造新国以守住收束目标）
                    if (!resolved && !final && q.n >= 11 && bestTail.length >= 4 && main.length - bestTail.length >= 6 && rndX() < (severeSnake ? 0.50 : 0.28)) {
                        const seat = bigRegion(bestTail, y);
                        const lordCiv = rulingCultureAtPol(q, y);
                        const localCiv = cult[seat];
                        const pCiv = localCiv >= 0 && civilized(localCiv) ? localCiv : lordCiv;
                        if (civilized(pCiv) && (seatCity(seat, y) >= 0 || RPol.pasture[seat] >= 0.3) && viableTerritory(bestTail, y, false)) {
                            const hasQuotaSlot = curY < convStart || (!overfull() && splitSlots(1) > 0);
                            const canProt = q.liege < 0 && sg[q.cap] >= 4 && hasQuotaSlot && hasProtectorateSlotPol(p);
                            const canSecede = hasQuotaSlot;
                            if (canProt) {
                                establishMarchPol(p, y, seat, bestTail, lordCiv, pCiv, RPol.pasture[seat] >= .32 ? 'steppe' : 'frontier');
                                resolved = true;
                            } else if (canSecede) {
                                const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], pCiv);
                                const Cq = PPol[c];
                                Cq.org = q.org;
                                Cq.claimLin = q.lin;
                                Cq.claimUntil = y + 300;
                                Cq.coh = 0.80;
                                inheritRegions(bestTail.map((r) => [r, c]), y);
                                ev(y, 'secede', { p: c, q: p, r: seat });
                                resolved = true;
                            }
                        }
                    }
                    // 策略 C：兜底——若无新增国名额但蛇尾仍显著，则顺势交还外侧包裹更长的实心邻国（不增加国家总数）
                    if (!resolved && (final || severeSnake) && bestTail.length <= 6 && bestAnyO >= 0 && bestAnyLen >= Math.max(1, neckLen) * 1.45) {
                        if (!steppeOrLooseAt(PPol[bestAnyO], y) || RPol.pasture[bestTail[0]] >= 0.30) {
                            inheritRegions(bestTail.map((r) => [r, bestAnyO]), y);
                            ev(y, 'exclave', { p: bestAnyO, q: p, r: bestTail[0], n: bestTail.length });
                            resolved = true;
                        }
                    }
                    if (!resolved) break;
                }
            }

            // 第二阶段：单格突出毛刺平滑（仅靠 1 格连母国、却三面插进同一个实心邻国腹地的突出叶格）
            for (const p of polIds) {
                if (!live(p) || PPol[p].n < 5) continue;
                const q = PPol[p];
                const regs = ownedRegions(p);
                for (const r of regs) {
                    if (owner[r] !== p || r === q.cap || isle(r) || PPol[p].n < 5) continue;
                    let ownNb = 0, ownLen = 0;
                    const foeCnt = new Map<number, number>();
                    const foeLen = new Map<number, number>();
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        if (eSea[k]) continue;
                        const nb = RPol.nbr[k];
                        const w = Math.max(1, RPol.edges[RPol.eid[k]].len || 1);
                        const o = owner[nb];
                        if (o === p) { ownNb++; ownLen += w; }
                        else if (live(o) && !looseAt(PPol[o], y)) {
                            foeCnt.set(o, (foeCnt.get(o) || 0) + 1);
                            foeLen.set(o, (foeLen.get(o) || 0) + w);
                        }
                    }
                    if (ownNb !== 1) continue;
                    let bestO = -1, bestCnt = 0, bestW = 0;
                    for (const [o, cnt] of foeCnt) {
                        const w = foeLen.get(o) || 0;
                        if (cnt > bestCnt || (cnt === bestCnt && w > bestW)) {
                            bestCnt = cnt; bestW = w; bestO = o;
                        }
                    }
                    if (bestO < 0 || bestCnt < 3 || bestW < Math.max(1, ownLen) * 2.2) continue;
                    if (!final && rndX() > 0.36) continue;
                    inheritRegions([[r, bestO]], y);
                }
            }
        }
