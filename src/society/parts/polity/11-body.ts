        // ---------- 天下帝国：古典阶段有多个动员名额。疆土萎缩、治理失效或时代转型可结束强盛期，国家仍可延续。 ----------
        const IMPK = habN >= 1300 ? 4 : 3; // 同时并立的帝国数
        // 行政容量（见每轮国力计算后）：行政半径取投送距离的一半；容量的硬上限以“本世界一国的平均规模”为单位（以行政负担计，紧凑疆域每块约 1.5）——
        // 古典帝国至多约抵八到十个寻常国家，近代大国二十来个；所选国家越多、世界越分裂，大国的绝对上限随之收紧。另有一道按全世界可居土地计的上限
        const ADM_KM_K = 0.5, ADM_RPC = [0, 0, 2, 3, 5.0, 8.2, 6.0, 10.5, 13.0], ADM_SHARE = [0, 0, 0.02, 0.025, 0.04, 0.052, 0.038, 0.058, 0.075];
        const admShareK = clampPol(Math.pow(80 / targetCountries, 0.35), 0.72, 1.65);
        // 1.6.5 治国之能：每个政权各有一份长期的组织能力（对数正态，少数政权远胜常人），官僚传统与帝国名分再加一层。
        // 同样的时代与地理里，于是有横跨一方的大国，也有许多守着一两省的小国——参照地球上大国与小邦并存的规模分布
        const craftOf = (q: any) => {
            if (q.craft === undefined) {
                const r1 = mulberry32Pol((h.seed | 0) ^ Math.imul(q.id + 1, 0x9e3779b1)), u = Math.max(1e-9, r1()), v = r1();
                q.craft = clampPol(Math.exp(0.62 * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)), 0.45, 2.35);
            }
            return q.craft;
        };
        const IMP_SEP = 1250 * geographicScale; // 帝国的都城彼此相距（太近的两强只能争霸，不能并立）
        const imperial = new Map(), impLog: any[] = []; // p → { since, kind: 'classical' | 'reunify' | 'modern', n, peak }
        // 以实际分裂时的旧疆为准，后续改朝只传承同一支的宣称。
        type Partition = {
            realm: number; seat: number; from: number; heirs: Set<number>; land: Set<number>; initial: Map<number, number>;
            bid?: { p: number; year: number; initial: number; stable: number };
        };
        const partitions: Partition[] = [], bids = new Map<number, Partition>();
        const bidRoll = mulberry32Pol((h.seed | 0) + 90247);
        function reunionStep(y: number) {
            for (let i = partitions.length - 1; i >= 0; i--) {
                const part = partitions[i];
                if (y < part.from + 30) continue;
                const expired = y >= part.from + 520;
                const shares = new Map<number, number>();
                for (const r of part.land) {
                    const ruler = owner[r];
                    if (ruler >= 0) shares.set(ruler, 1 + (shares.get(ruler) || 0));
                }
                // 已自行收复者也要经过一次稳定检验。地方归附、普通战争都可能早于正式举旗。
                if (!part.bid && !expired) {
                    for (const [p, n] of shares) {
                        const q = PPol[p];
                        if (!part.heirs.has(p) || bids.has(p) || q.rebel || q.liege >= 0 ||
                            q.died !== null || q.coh < .48 || n < .75 * part.land.size || owner[part.seat] !== p) continue;
                        const initial = part.initial.get(p) ?? 0;
                        if (n < initial + 2) continue;
                        part.bid = { p, year: y, initial, stable: 0 };
                        bids.set(p, part);
                        break;
                    }
                }
                if (part.bid) {
                    const bid = part.bid, q = PPol[bid.p], n = shares.get(bid.p) || 0;
                    const recovered = q.died === null && !q.rebel && q.liege < 0 && q.coh >= .45 &&
                        owner[part.seat] === bid.p && n >= Math.max(bid.initial + 2, Math.ceil(.70 * part.land.size));
                    if (!recovered) bid.stable = 0;
                    else bid.stable++;
                    const done = bid.stable >= 2;
                    if (!done && q.died === null && q.liege < 0 && n && !expired && y < bid.year + 280) continue;
                    bids.delete(bid.p);
                    ev(y, done ? 'reunionWon' : 'reunionFailed', { p: bid.p, q: part.realm, r: part.seat,
                        regions: [...part.land].filter(r => owner[r] === bid.p), n, target: part.land.size });
                    if (done && !imperial.has(bid.p) && n >= EMPN) {
                        imperial.set(bid.p, { since: y, kind: 'reunify', n: q.n, peak: q.n, shown: true });
                    }
                    // 一支败亡后仍可能由另一支完成统一，不把首次失利当作永久放弃。
                    if (done || expired) partitions.splice(i, 1);
                    else {
                        part.heirs.delete(bid.p);
                        delete part.bid;
                    }
                } else if (expired) {
                    partitions.splice(i, 1);
                } else {
                    let best = -1, power = 0;
                    for (const [p, n] of shares) {
                        const q = PPol[p];
                        if (q.rebel || q.died !== null || q.liege >= 0 || !part.heirs.has(p) || bids.has(p) ||
                            n < 2 || n > .70 * part.land.size || q.coh < .37) continue;
                        const score = n * (.5 + q.coh) * (owner[part.seat] === p ? 1.35 : 1) * (.8 + .2 * craftOf(q)) * (.7 + .6 * bidRoll());
                        if (score > power) { best = p; power = score; }
                    }
                    if (best < 0 || bidRoll() > .18 + .16 * PPol[best].coh) continue;
                    part.bid = { p: best, year: y, initial: shares.get(best)!, stable: 0 };
                    bids.set(best, part);
                    ev(y, 'reunionBid', { p: best, q: part.realm, r: PPol[best].cap, n: shares.get(best), target: part.land.size });
                }
            }
        }
        const rndImp = mulberry32Pol((h.seed | 0) + 60607);
        // 帝号延续不代表动员能力始终如一。失地、失序会削弱驿传和征兵，恢复后可重新动员。
        const impB = (p: number) => {
            const I = imperial.get(p);
            if (!I) return 0;
            const q = PPol[p];
            const control = clampPol((q.coh - .12) / .58, 0, 1);
            const extent = clampPol(q.n / Math.max(1, I.peak * .8), 0, 1);
            return (I.kind === 'reunify' ? .85 : 1) * (.2 + .8 * control * extent);
        };
        function imperialStep(y: number, alivePs: number[], pw: ArrayLike<number>, cs: ArrayLike<number>, _modP: unknown) {
            // 1. 帝国的名分随国统传下（改朝换代、起义入主、外族整国入主）；称臣、疆土大幅收缩、政局动荡且无力控制远疆时失去
            for (const [p, I] of [...imperial]) {
                const q = PPol[p];
                if (q.died !== null) {
                    imperial.delete(p);
                    let succ = -1;
                    for (const X of PPol)
                        if (X.died === null && X.n >= 0.5 * I.n && !X.rebel && X.liege < 0 && (X.lin === q.lin || q.children.some((c: any) => c.id === X.id && c.kind !== 'split' && c.kind !== 'secede' && c.kind !== 'revolt'))) {
                            if (succ < 0 || X.n > PPol[succ].n)
                                succ = X.id;
                        }
                    if (succ >= 0 && !imperial.has(succ))
                        imperial.set(succ, Object.assign({}, I, { n: PPol[succ].n }));
                    continue;
                }
                I.n = q.n;
                I.peak = Math.max(I.peak || 0, q.n);
                if (!I.shown && q.n >= EMPN) {
                    I.shown = true;
                    ev(y, 'imperium', { p, r: q.cap, n: q.n, form: I.kind, sc: sphereCivs(q) });
                } // 疆土成了气候才载入史册
                const stage = cs[p] || sg[q.cap], age = y - I.since;
                let end: 'vassal' | 'shrink' | 'era' | 'strain' | null = null;
                if (q.liege >= 0)
                    end = 'vassal';
                else if (q.n < 0.35 * I.peak && age > 60)
                    end = 'shrink';
                else if (I.kind === 'classical' && stage >= 6)
                    end = 'era'; // 都城一带进入封建时代：古典帝国体制难以为继（eraCrisis 另记）
                else if (I.kind === 'classical' && (y / TICK) % 3 === 0) { // 疆土里封建化的地方（豪强坐大、庄园自守）过了三成五：帝国从内部瓦解，不必等都城
                    let a = 0, b = 0;
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p) {
                            b += RPol.weight[r];
                            if (sg[r] >= 6)
                                a += RPol.weight[r];
                        }
                    if (b > 0 && a > 0.35 * b)
                        end = 'era';
                }
                else if (I.kind === 'reunify' && stage >= 7) {
                    I.kind = 'modern';
                } // 再造一统的帝国步入前近代：转为近代大国（奥斯曼、清式的延续）
                // 帝国对直辖地的动员也会随长期失序而瓦解，易代保留这笔压力。
                I.strain = Math.max(0, (I.strain ?? 0) + (q.coh < .4 || q.n < .55 * I.peak ? TICK : -TICK));
                if (!end && age > 60 && (I.strain >= 60 || (q.coh < 0.4 && q.admFill > 1.25)))
                    end = 'strain';
                if (!end)
                    continue;
                imperial.delete(p);
                if (end === 'strain' || end === 'shrink') {
                    // 失去帝国动员加成，是否易代仍由本国的凝聚力和边疆压力决定。
                    q.impFall = y;
                    if (I.shown)
                        ev(y, 'imperialFall', { p, r: q.cap, why: end, n: q.n, peak: I.peak, form: I.kind });
                }
                else if (end === 'era') {
                    q.impFall = y;
                    if (I.shown) classicalTransition(p, y);
                }
            }
            if ((y / TICK) % 5 === 0)
                impLog.push([y, [...imperial].map(([p, I]: any) => [p, PPol[p].n, I.kind[0]])]);
            // 2. 名额空出：古典阶段（或封建时代雄踞本文化圈的大国）里最强的一国崛起为帝国，都城须与现有的帝国相距足够远；
            //    前近代由具备相应技术的强国竞争，允许后起之国。
            //    近代大国（前近代整合诸侯、厉行集权而称雄一方者，如清、奥斯曼、俄罗斯）另有名额，可以延续到现在
            let reunN = 0, oldN = 0, modN = 0;
            for (const I of imperial.values()) {
                if (I.kind === 'reunify')
                    reunN++;
                if (I.kind === 'modern')
                    modN++;
                else
                    oldN++;
            }
            const oldOpen = oldN < IMPK && worldEra(y) < 7, modOpen = modN < IMPK + 2;
            if (!oldOpen && !modOpen)
                return;
            const cand: any[] = [];
            for (const p of alivePs) {
                const q = PPol[p];
                if (imperial.has(p) || q.died !== null || q.rebel || q.liege >= 0 || !q.n || looseAt(q, y) || nomadAt(q, y) || (q.harshNow || 0) >= 0.42 || (q.jungleNow || 0) >= 0.45 || (isNW(q.cap) && (cs[p] < 7 || typeOfCult(q.civ) === 'new-world')) || (q.impFall !== undefined && y - q.impFall < 250))
                    continue;
                const X = eraOfPolRun(cs[p])!;
                if (!X.imp)
                    continue;
                const modern = cs[p] >= 7;
                if (modern ? !modOpen : !oldOpen)
                    continue;
                let near = false;
                for (const o of imperial.keys())
                    if (kmBetween(PPol[o].cap, q.cap) < IMP_SEP * (modern ? 0.8 : 1)) {
                        near = true;
                        break;
                    }
                if (near)
                    continue;
                const jungleImpFactor = Math.max(0.45, 1 - 0.85 * (q.jungleNow || 0));
                if (modern) {
                    if (q.n < Math.max(3 * KINGN, 2 * regionsPerCountry) || q.coh < 0.5)
                        continue;
                    cand.push([p, pw[p] * (1.8 - 1.4 * (q.rugNow || 0.5)) * jungleImpFactor, 'modern']);
                }
                else if (X.imp >= 1) {
                    if (q.n < 2 * KINGN || q.coh < 0.45)
                        continue;
                    cand.push([p, pw[p] * (1.8 - 1.4 * (q.rugNow || 0.5)) * jungleImpFactor, 'classical']);
                }
                else {
                    if (reunN >= Math.max(1, IMPK - 2) || q.n < 2 * KINGN || q.coh < 0.6 || rndImp() > 0.05)
                        continue;
                    cand.push([p, pw[p] * 0.8 * (1.5 - (q.rugNow || 0.5)) * jungleImpFactor, 'reunify']);
                }
            }
            if (!cand.length)
                return;
            cand.sort((a: any, b: any) => b[1] - a[1] || a[0] - b[0]);
            const [p, , kind] = cand[0], q = PPol[p];
            imperial.set(p, { since: y, kind, n: q.n, peak: q.n, shown: false });
            q.coh = Math.max(q.coh, 0.85);
        }
        // 帝国兵威所及：接壤的弱小邻邦慑服归附（古典时代并入版图，封建时代多为附庸），不经大战
        function imperialAbsorb(y: number, pw: ArrayLike<number>, cs: ArrayLike<number>) {
            const slow = consolidate() ? 1 : 0.15; // 收束期：国家已不多于目标时并得慢些
            const csOf = (id: number) => id < cs.length ? cs[id] : Math.max(2, sg[PPol[id].cap]);
            const pwOf = (id: number) => id < pw.length && pw[id] > 0 ? pw[id] : Math.max(0.05, PPol[id].n * (0.35 + PPol[id].coh));
            for (const [p, I] of imperial) {
                const q = PPol[p];
                if (q.died !== null || !q.n || (q.admFill || 0) >= 0.92 || q.n >= Math.max(24, Math.round(3.2 * regionsPerCountry)) || peacefulRecv.has(p))
                    continue; /* 行政容量将满、规模已巨或本回合已接收过并入：无力再和平收服邻邦 */
                const b = impB(p);
                const seen = new Set<number>();
                let absorbedThisTick = 0;
                for (let a = 1; a <= nR && absorbedThisTick < 1; a++) {
                    if (owner[a] !== p)
                        continue;
                    for (let k = RPol.off[a]; k < RPol.off[a + 1] && absorbedThisTick < 1; k++) {
                        if (eSea[k])
                            continue;
                        const v = owner[RPol.nbr[k]];
                        if (v < 0 || v === p || seen.has(v))
                            continue;
                        seen.add(v);
                        const V = PPol[v];
                        if (V.died !== null || V.rebel || imperial.has(v) || looseAt(V, y) || (V.liege >= 0 && V.liege !== p) || V.n > Math.min(Math.max(6, Math.round(regionsPerCountry)), Math.max(4, Math.floor((I.kind === 'modern' ? 0.22 : 0.15) * q.n))) || pwOf(v) * (I.kind === 'modern' ? 3 : 4) > pwOf(p) || y - V.born < 30)
                            continue;
                        if (hasSubjectsPol(v) || protectedFromMergerPol(V, y))
                            continue;
                        const mV = rug[V.cap] - 0.5;
                        const harshOrJungleV = jungle[V.cap] >= 0.28 || harsh[V.cap] >= 0.30;
                        if (rndImp() > 0.12 * b * slow * (1 - 1.2 * mV) * (harshOrJungleV ? 0.55 : 1) * (I.kind === 'modern' ? (V.civ === q.civ ? 2.2 : 0.8) : 1))
                            continue; // 近代大国：同族诸邦归于一统（德意志、意大利式的统一）
                        if ((feudal(csOf(p), y) || mV > 0.15 || harshOrJungleV) && V.liege < 0) {
                            setLiege(v, p, y, 'submit');
                            absorbedThisTick++;
                            continue;
                        } // 封建时代、或据守山地/湿热密林/荒漠寒原的小邦：只称臣为附庸
                        if (mV > 0.15 || harshOrJungleV)
                            continue;
                        if (V.liege >= 0)
                            setLiege(v, -1, y, 'annexV', true);
                        const first = V.cap;
                        inheritOwned(v, p, y);
                        kill(v, y, p, 'integrate');
                        ev(y, 'subjugate', { p, q: v, r: first });
                        peacefulRecv.add(p);
                        absorbedThisTick++;
                    }
                }
            }
        }
        // 城邦向海外殖民：沿海的城邦把移民送过海，在蛮荒之地的海岸建立新的城邦（腓尼基、希腊式的殖民城邦）
        function apoikiaStep(y: number, cs: ArrayLike<number>) {
            const tried = new Set<number>();
            const csOf = (id: number) => id < cs.length ? cs[id] : Math.max(2, sg[PPol[id].cap]);
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || tried.has(p) || !RPol.coast[a])
                    continue;
                const q = PPol[p], csp = csOf(p);
                if (q.died !== null || q.rebel || looseAt(q, y) || nomadAt(q, y) || csp < 3 || csp > 4 || isNW(q.cap))
                    continue;
                tried.add(p);
                const sea = typeOfCult(q.civ) === 'maritime' ? 2 : polStyle(q) === 'mercantile' ? 1.6 : 1;
                if (rndFound() > 0.06 * sea * (csp === 3 ? 1 : 0.6))
                    continue;
                if (!foundSlots())
                    return;
                const range = SEA_KM[csp] * (0.9 + 0.5 * sea);
                let best = -1, bs = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== p || !RPol.coast[r])
                        continue;
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const b = RPol.nbr[k], ed = RPol.edges[RPol.eid[k]];
                        if (ed.km > range)
                            continue;
                        const o = owner[b];
                        if (o >= 0 && !looseAt(PPol[o], y))
                            continue;
                        if (sg[b] < 3 || !habitable(b) || !human.total(b) || isNW(b) || !cityIn[b].some((i: number) => alivePol(CPol.cities[i], y)))
                            continue;
                        const access = seaAccessPol(r, b, y, ed.km);
                        if (!access) continue;
                        const sc = (RPol.weight[b] + 0.05) / (1 + ed.km / 300) * (1 + rndFound() * 0.5) * access;
                        if (sc > bs) {
                            bs = sc;
                            best = b;
                        }
                    }
                }
                if (best < 0)
                    continue;
                const civ = civilized(q.civ) ? q.civ : civOfNew(best);
                if (!civilized(civ) || typeOfCult(civ) === 'pastoral')
                    continue;
                const prevO = owner[best];
                const c = newPolity(y, best, [{ id: p, kind: 'colony' }], civ);
                PPol[c].cityBorn = true;
                PPol[c].colonyOf = p;
                PPol[c].coh = 0.8;
                PPol[c].nomad = false;
                setOwner(best, c, y);
                if (prevO >= 0 && prevO !== c && PPol[prevO].died === null) {
                    if (PPol[prevO].n === 0)
                        kill(prevO, y, c);
                    else if (PPol[prevO].cap === best)
                        moveCapital(prevO, y, 'sack');
                }
                ev(y, 'apoikia', { p: c, q: p, r: best, city: bigCity(best, y) });
            }
        }
