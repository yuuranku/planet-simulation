        // ---------- 松散政体：到现在仍无国家统治的可居之地，由当地诸部结成游牧部族、部落联盟或落后政体——它们也是有明确疆界的国家，
        //            只是内部松散，不设省份。种类看地理：草原牧地为游牧政体；已有酋邦、村社的为部落政体；仍以采集渔猎为生的为落后政体 ----------
        function looseKind(q: any) { const lo = looseAt(q, E); if (lo)
            return lo; if (q.republic || q.theo !== undefined || q.rebel)
            return null; if (nomadAt(q, E))
            return 'nomadic'; return stageAtPol(q.cap, E) <= 2 && bigCity(q.cap, E) < 0 ? 'tribal' : null; } // 有城邑的小国（城邦）不算
        // 松散政体在历史里自然生成：无主之地上的诸部，到了酋邦阶段（或在草原上放牧、在山林水泽渔猎）便会结成部落联盟、游牧部族或落后诸部，
        // 与城邦、王国一同参与历史——会扩张、被征服、分裂，出现城邑后归于一统、成为有都城的国家。快要自行发展出城邦的地方留给城邦。
        // 群岛上的诸部可以隔着不远的海峡结盟（南岛式的跨岛酋邦）
        function viableTerritory(regions: readonly number[], y: number, loose: boolean) {
            let residents = 0, seat = false;
            for (const r of regions) {
                if (!habitable(r)) continue;
                const here = human.total(r);
                residents += here * (1 - harsh[r] * (loose ? .65 : 1.25));
                if (residents >= (loose ? loosePopulation : 5000)) return true;
                if (!seat && ((here > 0 && RPol.pasture[r] >= 0.3) || bigCity(r, y) >= 0)) seat = true;
                if (seat && residents >= G.HistoryAdministration.minTownPopulation) return true;
            }
            return false;
        }
        function formLoose(y: number) {
            const live = (p: number) => p >= 0 && PPol[p].died === null && !PPol[p].rebel && PPol[p].n > 0, rndL = rndLoose;
            const cityNow = (r: number) => cityIn[r].some((i: number) => alivePol(CPol.cities[i], y));
            const ok = (r: number) => owner[r] < 0 && habitable(r) && human.total(r) > 0 && (y >= D.settlementYear[r] + 40 || sg[r] >= 3) && (sg[r] < 3 ? Y[3 * NN + r] > y + 150 : !cityNow(r));
            const seen = new Uint8Array(nR + 1), comps = [];
            for (let r0 = 1; r0 <= nR; r0++) {
                if (seen[r0] || !ok(r0))
                    continue;
                const g = [r0];
                seen[r0] = 1;
                for (let i = 0; i < g.length; i++)
                    for (let k = RPol.off[g[i]]; k < RPol.off[g[i] + 1]; k++) {
                        const b = RPol.nbr[k];
                        if (seen[b] || !ok(b))
                            continue;
                        if (eSea[k] && !(isle(g[i]) && isle(b) && RPol.edges[RPol.eid[k]].km <= SEA_LINK * 1.4))
                            continue;
                        seen[b] = 1;
                        g.push(b);
                    }
                comps.push(g);
            }
            // 一两块的零星无主地紧邻国家：并入接壤最长的邻国
            const cand = [];
            for (const g of comps) {
                const folk = g.reduce((a: number, r: number) => a + human.total(r), 0);
                // 被单一成形国家完全陆地合围的腹地无主空洞（不临海、<=6格）：直接归入包围国，不再捏造国中国部落
                if (g.length <= 6) {
                    let touchesSea = false;
                    const touchAll = new Map<number, number>();
                    for (const a of g) {
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (eSea[k]) {
                                if (RPol.edges[RPol.eid[k]].km > 0) touchesSea = true;
                                continue;
                            }
                            const o = owner[RPol.nbr[k]];
                            if (o >= 0 && live(o))
                                touchAll.set(o, (touchAll.get(o) || 0) + 1);
                        }
                    }
                    if (!touchesSea && touchAll.size === 1) {
                        const [onlyHost] = touchAll.keys();
                        if (!looseAt(PPol[onlyHost], y) && PPol[onlyHost].n >= Math.max(g.length * 2, 5) && !g.some((r: number) => nwBlock(onlyHost, r, y))) {
                            for (const r of g) setOwner(r, onlyHost, y);
                            ev(y, 'territoryIntegrate', { p: onlyHost, r: g[0], n: g.length, regions: g });
                            continue;
                        }
                    }
                }
                if (g.length < 3) {
                    const touch = new Map();
                    for (const a of g)
                        for (let k = RPol.off[a]; k < RPol.off[a + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const o = owner[RPol.nbr[k]];
                            if (live(o))
                                touch.set(o, (touch.get(o) || 0) + 1);
                        }
                    let to = -1, bv = 0;
                    for (const [o, v] of touch)
                        if (v > bv) {
                            bv = v;
                            to = o;
                        }
                    if (to >= 0 && rndL() < 0.15 && !g.some((r: number) => nwBlock(to, r, y))) {
                        for (const r of g)
                            setOwner(r, to, y);
                        ev(y, 'territoryIntegrate', { p: to, r: g[0], n: g.length, regions: g });
                        continue;
                    }
                    if (folk < loosePopulation)
                        continue;
                }
                if (!viableTerritory(g, y, true)) continue;
                let st = 0;
                for (const r of g)
                    st = Math.max(st, sg[r]);
                const localEconomy = g.reduce((v: any, r: any) => v + Math.max(RPol.pasture[r], forestCommunity(r)), 0) / g.length;
                if (rndL() > (st >= 2 ? 0.3 : st === 1 ? 0.1 : 0.05) + 0.28 * localEconomy * economyPrior)
                    continue; // 酋邦阶段的诸部很快结盟；仍以采集渔猎为生的散居部族要久得多
                const nwG = g.filter(isNW).length * 2 > g.length, islG = g.every(isle); // 群岛上的诸部结成的联盟更大（跨岛酋邦），一岛一部的情形少
                cand.push({ g, nw: nwG ? 1 : 0, score: st * 1e7 + folk, want: Math.max(1, Math.round(g.length / (looseSize * (islG ? 2.2 : 1)))) });
            }
            cand.sort((a: any, b: any) => a.nw - b.nw || (a.nw ? b.score - a.score : 0)); // 新大陆：名额有限，先给人烟最盛、发展最早的地方
            const anyCiv = (() => { for (let c = 0; c < (h.civLib || []).length; c++)
                if (civilized(c))
                    return c; return -1; })();
            const civNear = (r0: number) => { const q0 = [r0], s0 = new Set(q0); for (let i = 0; i < q0.length && i < 400; i++) {
                const r = q0[i];
                for (const c of [cult[r], RPol.civ[r]])
                    if (civilized(c))
                        return c;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                    const b = RPol.nbr[k];
                    if (!s0.has(b)) {
                        s0.add(b);
                        q0.push(b);
                    }
                }
            } return anyCiv; };
            // 原有松散政体保留自己的份额，新结盟还须有总名额。
            let looseShort = y < convStart ? Infinity : looseSlots();
            let nwN = nwNativeN();
            const nwCap = nwCapAt(y);
            for (const c of cand) {
                const g = c.g, inG = new Set(g);
                let k, capSize = y < ys ? 2 + Math.floor(3 * y / Math.max(1, ys)) : Math.ceil(1.7*looseSize);
                if (c.nw) {
                    k = Math.min(c.want, nwCap - nwN);
                    if (k <= 0)
                        continue;
                    nwN += k;
                    capSize = Math.min(looseSize, nwSizeAt(y));
                } // 新大陆：只在一小片土地上结成部落联盟，其余仍是无主的部族之地
                else {
                    if (looseShort <= 0)
                        continue;
                    k = Math.min(c.want, looseShort, y < ys ? 1 : Infinity);
                    looseShort -= k;
                }
                // 分成 k 部：各以人烟最盛、彼此相距最远的地方为中心
                const seeds = [bigRegion(g, y, true)];
                while (seeds.length < k) {
                    let b = -1, bd = -1;
                    for (const r of g) {
                        if (seeds.includes(r))
                            continue;
                        let d = Infinity;
                        for (const s0 of seeds)
                            d = Math.min(d, kmBetween(s0, r));
                        const v = d * (1 + Math.sqrt(human.total(r) / 1e4)) * foundingWeightPol(r, y);
                        if (v > bd) {
                            bd = v;
                            b = r;
                        }
                    }
                    if (b < 0)
                        break;
                    seeds.push(b);
                }
                const part = new Map(seeds.map((s0: any, i: any) => [s0, i])), qq = seeds.slice(), size = seeds.map(() => 1);
                for (let i = 0; i < qq.length; i++) {
                    const a = qq[i];
                    for (let kk = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                        const b = RPol.nbr[kk];
                        if (!inG.has(b) || part.has(b))
                            continue;
                        if (eSea[kk] && !(RPol.edges[RPol.eid[kk]].km <= SEA_LINK * 1.4))
                            continue;
                        const pi = part.get(a);
                        // 牧道与水源可以串联草原，跨过高山或干旱断带的联盟较难维持。
                        const grazing=RPol.pasture[a]>.38 && RPol.pasture[b]>.38;
                        const waterGap=geoSummaryPol?.waterSpacingKm[b]??0;
                        const span=(grazing&&waterGap<80?1.3:1)*(1-.44*rug[b])*(waterGap>100?.7:1);
                        if (size[pi] >= Math.max(2,capSize*Math.min(c.nw?1:1.3,span)))
                            continue;
                        part.set(b, pi);
                        size[pi]++;
                        qq.push(b);
                    }
                }
                for (let i = 0; i < seeds.length; i++) {
                    const piece = g.filter((r: any) => part.get(r) === i);
                    if (piece.reduce((sum: number, r: number) => sum + human.total(r), 0) < loosePopulation)
                        continue;
                    const cap = bigRegion(piece, y, true);
                    if (cultureDefPol(cult[cap])?.social?.canFound === false) continue;
                    const civ = civilized(cult[cap]) ? cult[cap] : civNear(cap);
                    if (civ === -1 || !civilized(civ))
                        continue;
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
                }
            }
        }
        // 新大陆本土政权多于当年的上限（分裂、起义多出来的）：最小的一个并入相邻的本土政权；没有相邻的就诸部离散，土地重归无主
        function nwTrim(y: number, slack = 1) {
            if (!NW_MAX)
                return;
            const lim = nwCapAt(y) + slack;
            for (let guard = 0, n = nwNativeN(); n > lim && guard < 20; guard++, n = nwNativeN()) {
                let v = -1;
                for (const id of activeCountryActors.keys()) {
                    const q = PPol[id];
                    if (!nwNatQ(q) || q.rebel || q.died !== null || currentPolities.some(X => X.rebel && X.died === null && X.target === id))
                        continue;
                    if (v < 0 || q.n < PPol[v].n)
                        v = id;
                }
                if (v < 0)
                    break;
                const V = PPol[v], touch = new Map(), regs = ownedRegions(v);
                for (const r of regs) {
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const o = owner[RPol.nbr[k]];
                        if (o >= 0 && o !== v && nwNatQ(PPol[o]) && PPol[o].died === null && !PPol[o].rebel)
                            touch.set(o, (touch.get(o) || 0) + 1);
                    }
                }
                let to = -1, bv = 0;
                for (const [o, c] of touch)
                    if (c > bv) {
                        bv = c;
                        to = o;
                    }
                for (const X of currentPolities)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, -1, y, 'free', true);
                if (to >= 0) {
                    inheritOwned(v, to, y);
                    kill(v, y, to, 'integrate');
                    ev(y, looseAt(PPol[to], y) ? 'looseJoin' : 'union', { p: to, q: v, r: V.cap });
                }
                else {
                    inheritRegions(regs.map((r: any) => [r, -1]), y);
                    kill(v, y, -1, 'quiet');
                    ev(y, 'nwDisperse', { p: v, r: V.cap, n: regs.length });
                }
            }
        }
        // 部落联盟出现城邑：诸部归于一统，首领定居城中，成为有都城的国家（酋邦 / 城邦 / 王国，同一政权）；游牧部族筑城定居时同理
        function looseRise(y: number) {
            for (const q of currentPolities) {
                if (q.died !== null || !q.n || !looseAt(q, y))
                    continue;
                // 改朝或分裂后可能沿用游牧旗号，但已经离开草原。按今天的生计与城邑判断能否定居。
                if (q.loose === 'nomadic' && (q.nomad || q.settled !== undefined)) {
                    if (q.settled !== undefined && q.settled <= y)
                        q.looseUntil = Math.max(q.born, q.settled);
                    continue;
                }
                const ownRegs = ownedRegions(q.id);
                let best = -1, bp = 0, townCount = 0;
                let areaSum = 0, pastSum = 0, potSum = 0, woodSum = 0;
                let touchesSea = false, looseExt = 0, solidExt = 0, wildExt = 0;
                for (const r of ownRegs) {
                    const ar = Math.max(1, RPol.area[r] || 1);
                    areaSum += ar;
                    pastSum += (RPol.pasture[r] || 0) * ar;
                    potSum += (RPol.pot[r] || 0) * ar;
                    woodSum += (RPol.woodland[r] || 0) * ar;
                    if (RPol.coast[r]) touchesSea = true;
                    for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                        const ed = RPol.edges[RPol.eid[k]];
                        if (eSea[k]) {
                            if (ed.km > 0) touchesSea = true;
                            continue;
                        }
                        const o = owner[RPol.nbr[k]];
                        if (o === q.id) continue;
                        const w = Math.max(1, ed.len || 1);
                        if (o < 0) wildExt += w;
                        else if (PPol[o] && PPol[o].died === null && !PPol[o].rebel) {
                            if (steppeOrLooseAt(PPol[o], y)) looseExt += w;
                            else solidExt += w;
                        }
                    }
                    if (sg[r] < 3)
                        continue;
                    const c = bigCity(r, y);
                    if (c < 0)
                        continue;
                    const population = popAtPol(c, y);
                    // A small forest trading post can coexist with dispersed village government.
                    if (forestCommunity(r) > 0.43 && RPol.pot[r] < 0.45 && sg[r] < 7 &&
                        population < Math.max(1400, human.total(r) * 0.10)) continue;
                    townCount++;
                    const v = population * (r === q.cap ? 1.5 : 1);
                    if (v > bp) {
                        bp = v;
                        best = r;
                    }
                }
                if (best < 0)
                    continue;
                const avgPast = pastSum / Math.max(1, areaSum);
                const avgPot = potSum / Math.max(1, areaSum);
                const avgWood = woodSum / Math.max(1, areaSum);
                const totalExt = looseExt + solidExt + wildExt;
                // 高牧地草原部落不得仅凭单座贸易小城转正为实心定居国，应保持或转为游牧汗庭
                if (avgPast >= 0.38 && avgPot < 0.48) {
                    if (avgPast >= 0.44) {
                        q.loose = 'nomadic';
                        q.nomad = true;
                    }
                    continue;
                }
                // 孤悬在游牧/部落海洋正中央的内陆部落（不临海、被游牧与部落包围 >= 65%、几乎不接壤定居国）不因少量营地城邑暴变为实心王国
                if (!touchesSea && totalExt > 0 && looseExt >= totalExt * 0.65 && solidExt <= totalExt * 0.16 &&
                    (avgPast >= 0.22 || avgPot < 0.48 || avgWood >= 0.30 || townCount < 2))
                    continue;
                q.looseUntil = y;
                q.cityBorn = true;
                q.coh = Math.max(q.coh, 0.75);
                const bc = bigCity(best, y);
                if (best !== q.cap) {
                    q.cap = best;
                    q.caps.push({ year: y, city: bc, r: best });
                    q.lastCapMove = y;
                } else if (bc >= 0 && q.caps.length && q.caps[q.caps.length - 1].city !== bc) {
                    q.caps.push({ year: y, city: bc, r: best });
                }
                ev(y, 'looseRise', { p: q.id, r: best, lt: q.loose, city: bc });
            }
        }
        function disperseRebel(p: number, y: number, target: number) {
            const q = PPol[p];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === p) {
                    setOwner(r, target, y);
                    unrest[r] *= .4;
                }
            q.died = y;
            q.rebelUntil = y;
            q.outcome = 'dissolve';
            ev(y, 'rebelDisperse', { p, q: q.target, r: q.cap, why: target < 0 ? 'fall' : 'stalled' });
        }
        // 蝗灾和饥荒仍是农业社会自身的风险，优先落在缺粮、久未受灾的农区。
        function harvestDisasterPol(y: number, rnd: () => number): DisasterFact | null {
            if (rnd() >= .095) return null;
            let total = 0, source = 0;
            for (let r = 1; r <= nR; r++) {
                if (owner[r] < 0 || !human.total(r) || sg[r] < 2) continue;
                const pressure = Math.min(1, human.total(r) / carryOf(r));
                const weight = vuln[r] * (.25 + pressure) * clampPol((y - lastFam[r]) / 150, .05, 1);
                total += weight;
                if (rnd() * total < weight) source = r;
            }
            if (!source) return null;
            const dk = rnd() < .5 ? 'locust' : 'famine';
            const severity = .55 + .45 * rnd(), affectedRegions = [source];
            for (let k = RPol.off[source]; k < RPol.off[source+1] && affectedRegions.length < 5; k++) {
                const r = RPol.nbr[k];
                if (!eSea[k] && sg[r] >= 2 && human.total(r) && (dk === 'locust' || human.total(r) > carryOf(r)*.7))
                    affectedRegions.push(r);
            }
            return {eventId: 'd_' + y + '_' + dk, dk, sourceRegion: source, affectedRegions, occurredAt: y,
                severity, regionalSeverity: affectedRegions.map((_, i) => i ? .75 * severity : severity)};
        }

        function settleDisastersPol(y: number) {
            if (!sampleDisastersPol || !geoPol || !geoSummaryPol) return;
            disasterPressurePol.fill(0);
            const rnd = mulberry32Pol(h.seed ^ Math.imul(y, 179373) ^ 0x23f57b);
            const facts = sampleDisastersPol(y, Math.min(TICK, E - y + 1), geoClimatePol?.silt, geoClimatePol?.water.moisture, geoClimatePol?.floodBuffer);
            const crop = harvestDisasterPol(y, rnd);
            if (crop) facts.unshift(crop);
            const loss: Record<DisasterKind, number> = {
                quake: .105, tsunami: .20, volcano: .115, cyclone: .09, flood: .08, drought: .10,
                blizzard: .085, arcane: .10, locust: .06, famine: .08
            };
            for (const fact of facts) {
                const { dk, severity, sourceRegion: source, affectedRegions: regions, occurredAt } = fact;
                if (worksSim?.enabled) worksSim.finish(occurredAt, owner, ev);
                if (fact.volcanicWinter) {
                    const pulses = geoPol.pulse.volcanicShock;
                    pulses[y / TICK] = Math.max(pulses[y / TICK], severity);
                }
                let dead = 0;
                let worst = 0, toll = 0, baseline = 0;
                const protection: DisasterProtection[] = [];
                for (let i = 0; i < regions.length; i++) {
                    const r = regions[i], strength = fact.regionalSeverity[i];
                    const exposure = dk === 'locust' || dk === 'famine' ? 1 : geoSummaryPol.hazardExposure[dk][r];
                    const gov = owner[r], relief = gov >= 0 && PPol[gov].org != null && has('bureau', PPol[gov].cap, y) ? .7 : 1;
                    const shield: DisasterProtection | undefined = worksSim?.protection(r, dk);
                    const mitigation = (1 - (shield?.reduction ?? 0)) *
                        (RPol.nature[dk]?.[r] ?? 1) * (opt.magic && has('arcaneRelief', r, y) ? .85 : 1);
                    const impact = strength * exposure * mitigation;
                    if (dk === 'drought')
                        disasterPressurePol[r] = Math.max(disasterPressurePol[r], Math.min(1, strength * mitigation));
                    if (!human.total(r) || !(impact > 0)) continue;
                    // 先保留灾时实际生效的工程，随后决口不会抹掉先前的防护记录。
                    if (shield) protection.push(shield);
                    if (dk === 'blizzard' && gov >= 0 && nomadAt(PPol[gov], y))
                        geoClimatePol?.recordBlizzard(r, gov, fact, impact * relief);
                    const full = Math.min(1.2, human.total(r) / carryOf(r));
                    const before = human.total(r);
                    const deathsHere = shock(r, loss[dk] * impact * relief * (.5 + .6 * full), disasterCausePol[dk], y, fact);
                    dead += deathsHere;
                    if (deathsHere > toll) {
                        worst = r;
                        baseline = before;
                        toll = deathsHere;
                    }
                    famine[r] = Math.max(famine[r], Math.min(1, impact));
                    lastFam[r] = y;
                    for (const c of cityIn[r])
                        if (alivePol(CPol.cities[c], y) && rnd() < impact * .55) sacks.push(c, y, .15 * impact);
                }
                if (worst && toll >= 0.05 * baseline && baseline >= G.HistoryAdministration.minTownPopulation)
                    recovering.set(worst, { fact, population: baseline });
                if (worksSim?.enabled)
                    dead += worksSim.onDisaster(fact, ev, shock, unrest);
                ev(occurredAt, 'disaster', { ...fact, p: owner[source], r: source, n: regions.length, dead, regions,
                    ...(protection.length ? { protection } : {}) });
            }
        }

        function unrestStep(y: number, alivePs: readonly number[], cs: Int8Array, cap: Float64Array, reach: Float64Array) {
            for (let r = 1; r <= nR; r++)
                famine[r] *= 0.5;
            if (geoPol) settleDisastersPol(y);
            else if (rndU() < 0.3) {
                const wv = (r: number) => owner[r] >= 0 ? vuln[r] * clampPol((y - lastFam[r]) / 150, 0.05, 1) : 0;
                let tot = 0;
                for (let r = 1; r <= nR; r++)
                    tot += wv(r);
                let pick = rndU() * tot, r0 = 0;
                for (let r = 1; r <= nR && pick > 0; r++) {
                    const w = wv(r);
                    if (w > 0) {
                        pick -= w;
                        r0 = r;
                    }
                }
                if (r0) {
                    const size = 2 + Math.floor(rndU() * 6), cl = [r0], seen = new Set(cl);
                    for (let i = 0; i < cl.length && cl.length < size; i++)
                        for (let k = RPol.off[cl[i]]; k < RPol.off[cl[i] + 1] && cl.length < size; k++) {
                            const b = RPol.nbr[k];
                            if (!seen.has(b) && !eSea[k] && RPol.weight[b] > 0) {
                                seen.add(b);
                                cl.push(b);
                            }
                        }
                    for (const r of cl) {
                        famine[r] = 1;
                        lastFam[r] = y;
                        for (const i of cityIn[r])
                            if (alivePol(CPol.cities[i], y) && rndU() < 0.5)
                                sacks.push(i, y, 0.15);
                    }
                    const kind = RPol.arid[r0] + RPol.semiArid[r0] * 0.6 > 0.35 ? 'drought' : RPol.river[r0] >= 3 ? 'flood' : rndU() < 0.5 ? 'locust' : 'famine';
                    // 饿殍：灾情轻重看灾种；朝廷有官僚与仓储（官僚制思潮）能赈济，死者少三成；已近承载之限的地方存粮最少，死得最多
                    const base = { drought: 0.08, flood: 0.05, locust: 0.06, famine: 0.08 }[kind];
                    let dead = 0;
                    for (const r of cl) {
                        const o = owner[r], relief = o >= 0 && PPol[o].org != null && has('bureau', PPol[o].cap, y) ? 0.7 : 1, full = Math.min(1.2, human.total(r) / carryOf(r));
                        const terrainLoss = RPol.nature[kind]?.[r] ?? 1;
                        const wMit = terrainLoss * (worksSim ? worksSim.disasterFactor(r, kind) : 1) *
                            (opt.magic && has('arcaneRelief',r,y) ? .85 : 1);
                        dead += shock(r, base * relief * wMit * (0.5 + 0.6 * full) * (0.7 + 0.6 * rndP()), 'famine', y);
                    }
                    ev(y, 'disaster', { p: owner[r0], r: r0, dk: kind, n: cl.length, dead, regions: cl.slice() });
                    if (worksSim && worksSim.enabled)
                        worksSim.onDisaster({ occurredAt: y, dk: kind, affectedRegions: cl }, ev, shock, unrest);
                }
            }
            // 民怨：赋役、灾荒、异族统治、信仰不合、王朝末年、新近征服、遗民记忆；近都城、太平久则回落
            const aliveLin = new Set();
            for (const p of alivePs)
                if (PPol[p].died === null)
                    aliveLin.add(PPol[p].lin);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0 || PPol[p].rebel) {
                    unrest[r] *= 0.8;
                    cause[r] = 0;
                    continue;
                }
                const q = PPol[p], tribal = !!looseAt(q, y) || nomadAt(q, y) || (sg[q.cap] || 0) <= 2; // 部族、游牧、酋邦：不征赋役，也谈不上朝廷衰败
                // 本轮新立的政权（起义、分裂、建国）还没有本轮的容量与投送距离：按都城的阶段估一个，免得民怨算成 NaN 后永远卡在这片土地上
                const capP = cap[p] > 0 ? cap[p] : Math.max(1, regionsPerCountry * .85, CAP[clampPol(sg[q.cap] || 2, 2, 8)] * scale * geographicScale * geographicScale * (eraOfPolRun(sg[q.cap] || 2) as any).cap);
                const reachP = reach[p] > 0 ? reach[p] : REACH[clampPol(sg[q.cap] || 2, 1, 8)] * geographicScale * (eraOfPolRun(sg[q.cap] || 2) as any).reach;
                const over = tribal ? 0 : Math.max(0, q.n / capP - 0.8), sr = q.theoRel !== undefined ? q.theoRel : rel[q.cap];
                const effects = regionEffects(r), culturalShare = human.share(r, 'culture', q.civ), tolerance = clampPol(effects.tolerance, 0, 0.8);
                const governance = G.HumanAnchors.governance({ travelDays: kmBetween(q.cap, r) / 30, capacityDays: reachP / 30 * G.HumanRules.multiplier(effects.governance), autonomy: effects.autonomy, culturalShare });
                const foreign = cult[r] === -1 ? 0 : Math.max(0, 1 - culturalShare) * governance.friction, heresy = sr >= 0 && human.total(r) ? Math.max(0, 1 - human.share(r, 'religion', sr) - human.share(r, 'religion', -1)) : 0;
                const fresh = y - linOwnSince[r] < 60 ? 1 : 0, mem = coreLin[r] >= 0 && coreLin[r] !== q.lin && !aliveLin.has(coreLin[r]) ? 1 : 0, near = kmBetween(r, q.cap) < reach[p] * 0.3 ? 1 : 0;
                const hw = heresy * (relSpreadOf(sr) === 'syncretic' || relSpreadOf(rel[r]) === 'syncretic' ? 0.09 : relSpreadOf(sr) === 'missionary' && (relTypeOf(sr) === 'monotheist' || relTypeOf(sr) === 'dualist') ? 0.27 : 0.2);
                const laborU = worksSim && worksSim.enabled ? (worksSim.laborUnrest[r] || 0) : 0;
                const parts = [0.4 * over + laborU, 0.55 * famine[r], 0.28 * foreign * (1 - tolerance), hw * (1 - tolerance), tribal ? 0 : 0.4 * Math.max(0, 0.55 - q.coh), 0.15 * fresh, 0.25 * mem];
                const target = Math.max(0, parts.reduce((a, b) => a + b, 0) - 0.15 * near);
                unrest[r] = 0.8 * (Number.isFinite(unrest[r]) ? unrest[r] : 0) + 0.2 * (Number.isFinite(target) ? target : 0);
                let bi = 0;
                for (let i = 1; i < parts.length; i++)
                    if (parts[i] > parts[bi])
                        bi = i;
                cause[r] = [1, 2, 3, 4, 1, 3, 5][bi]; // 1 赋役 2 灾荒 3 异族 4 信仰 5 遗民
                if (mem)
                    memLin[r] = coreLin[r];
            }
            // 起义爆发：民怨高的连片地方
            const hot = new Map(); // 每国只看民怨最高的一处（已平定的地方一百二十年内保持平静）
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0 || PPol[p].rebel || y < calmUntil[r])
                    continue;
                const u = unrest[r] + 0.03 * Math.min(3, tradition[r]);
                const o = hot.get(p);
                if (o === undefined || u > o[1])
                    hot.set(p, [r, u]);
            }
            for (const [p, [r, u]] of [...hot].sort((a: any, b: any) => a[0] - b[0])) {
                const q1 = PPol[p], st = Math.min(8, sg[q1.cap] || 0);
                if (st < 3 || looseAt(q1, y) || nomadAt(q1, y))
                    continue; // 史前：部落联盟、游牧部族、酋邦不起义
                if (q1.n < 3 || y - (q1.lastRevolt || -1e9) < REVOLT_GAP[st] || (isNW(q1.cap) && typeOfCult(q1.civ) === 'new-world'))
                    continue;
                if ((sg[r] || 0) < 2)
                    continue; // 尚无农耕定居的边地：没有可以揭竿的编户
                const thr = st >= 5 ? 0.58 : 0.66;
                if (u < thr || rndU() > REVOLT_K[st] * Math.min(0.6, u - thr + 0.04))
                    continue; // 民怨再高，十年里揭竿的机会也有上限
                const q = PPol[p], cl = [r], seen = new Set(cl), maxN = Math.max(1, Math.min(8, Math.floor(q.n * 0.35)));
                for (let i = 0; i < cl.length && cl.length < maxN; i++)
                    for (let k = RPol.off[cl[i]]; k < RPol.off[cl[i] + 1] && cl.length < maxN; k++) {
                        const b = RPol.nbr[k];
                        if (!eSea[k] && !seen.has(b) && owner[b] === p && unrest[b] > thr - 0.12) {
                            seen.add(b);
                            cl.push(b);
                        }
                    }
                if (cl.length >= q.n)
                    continue;
                const c0 = cause[r], rtype = c0 === 3 ? 'ethnic' : c0 === 4 ? 'religious' : c0 === 5 ? 'loyalist' : 'peasant';
                const seat = bigRegion(cl, y), civ = civOfNew(seat);
                const revolution = cs[p] >= 7 && cl.includes(q.cap);
                q.lastRevolt = y;
                for (const k of cl) {
                    tradition[k] = Math.min(9, tradition[k] + 1);
                    calmUntil[k] = y + 120;
                }
                if (!civilized(civ)) {
                    releaseTribes(p, cl, y);
                    if (q.died === null && q.n > 0 && owner[q.cap] !== p)
                        moveCapital(p, y, 'sack');
                    continue;
                }
                if (revolution) {
                    dynasty(p, y, 'revolution');
                    continue;
                } // 近代：都城起事成为革命
                const rb = newPolity(y, seat, [{ id: p, kind: 'revolt' }], civ);
                const Rb = PPol[rb];
                Rb.rebel = true;
                Rb.rtype = rtype;
                Rb.rebelGoal = rtype === 'ethnic' || rtype === 'loyalist' ? 'independence' : 'overthrow';
                Rb.target = p;
                indexRebel(p, rb);
                Rb.rebelTargets = [[y, p]];
                Rb.rebelSince = y;
                Rb.coh = 0.75;
                Rb.cause = c0;
                Rb.memoryOf = -1;
                Rb.memoryRegion = r;
                Rb.relAt = rel[seat];
                if (rtype === 'loyalist') {
                    const ml = memLin[r];
                    let last = -1;
                    for (const X of PPol)
                        if (X.lin === ml && X.died !== null && X.died < y && !X.restored && X.coreAtDeath && X.coreAtDeath.includes(r) && (last < 0 || X.died > PPol[last].died))
                            last = X.id;
                    Rb.memoryOf = last;
                }
                let dead = 0;
                for (const k of cl) {
                    setOwner(k, rb, y);
                    unrest[k] *= 0.6;
                    dead += shock(k, 0.03 + 0.03 * Math.min(1, famine[k] || 0), 'revolt', y);
                } // 揭竿之地：官军与义军反复拉锯
                if (q.died === null && q.n === 0)
                    kill(p, y, rb);
                else if (q.died === null && q.n > 0 && owner[q.cap] !== p)
                    moveCapital(p, y, 'sack');
                ev(y, 'revolt', { p: rb, q: p, r: seat, rtype, cause: c0, famine: famine[r] > 0.3, dead });
            }
            // 起义的结局：被镇压 / 坚持六十年割据成国 / 朝廷先亡则自立
            for (const p of alivePs) {
                const Rb = PPol[p];
                if (!Rb.rebel || Rb.died !== null)
                    continue;
                if (Rb.n === 0) {
                    Rb.died = y;
                    Rb.rebelUntil = y;
                    Rb.outcome = 'suppress';
                    ev(y, 'suppress', { p, q: Rb.target, r: Rb.cap });
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === Rb.target)
                            unrest[r] *= 0.85;
                    continue;
                }
                if (PPol[Rb.target].died !== null) {
                    const other = alivePs.some((id: any) => id !== p && PPol[id].rebel && PPol[id].died === null && PPol[id].target === Rb.target && PPol[id].rebelGoal === 'independence' && (canRebelFound as any)(id, y));
                    if (Rb.rebelGoal === 'independence' && (canRebelFound as any)(p, y))
                        (settleRebel as any)(p, y, 'fall');
                    else if (!other)
                        disperseRebel(p, y, -1);
                    continue;
                }
                // 起义的时限：揭竿而起之后十几二十年内必见分晓——割据成国、攻入都城，或被镇压、自行瓦解；没有绵延百年的“起义军”
                const age = y - Rb.rebelSince;
                if (Rb.rebelGoal === 'independence' && age >= REBEL_HOLD && (canRebelFound as any)(p, y))
                    (settleRebel as any)(p, y, 'hold');
                else if (Rb.rebelGoal !== 'independence' && age >= REBEL_HOLD + 10 && (canRebelFound as any)(p, y) && rndU() < 0.5)
                    settleRebel(p, y, 'stalemate', true); // 久攻都城不下，就地称王
                if (Rb.rebel && age >= REBEL_MAX) {
                    if ((canRebelFound as any)(p, y))
                        settleRebel(p, y, 'stalemate', true);
                    if (Rb.rebel)
                        disperseRebel(p, y, Rb.target);
                    continue;
                }
                if (Rb.rebel && y - Rb.lastRebelGain >= 20 && rndU() < .3 + .45 * PPol[Rb.target].n / Math.max(1, PPol[Rb.target].n + Rb.n))
                    disperseRebel(p, y, Rb.target);
            }
        }
        enforceRuinsThrough(E);
        // 树中城在终局留足常住人口。若本区曾因战乱等凋敝，先从近邻迁入真实住户，保留来源族群。
        const treeTown = h.settlements.find((s: any) =>s.treeCity);
        if (treeTown) {
            const home = RPol.regionOf[treeTown.cell];
            const needed = G.HistoryAdministration.residentsNeeded;
            let missing = needed(treeTown.pop) - human.total(home);
            if (missing>0) {
                const sources = [];
                let available = 0;
                for (let r=1; r<=nR; r++) {
                    if (r===home || human.total(r)<=1) continue;
                    sources.push(r);
                    available += human.total(r)-1;
                }
                // 人口稀少时，未达到普通建镇门槛的乡村也可迁入；每处来源都保留原居民。
                const share = Math.min(1,Math.max(.1,missing/Math.max(1,available)));
                sources.sort((a: any,b: any)=>kmBetween(home,a)-kmBetween(home,b));
                for (const r of sources) {
                    let spare = Math.min(missing,Math.ceil((human.total(r)-1)*share));
                    for (const g of human.groups(r)) {
                        const n = human.move(r, home, g.species, g.culture, g.religion, Math.min(spare,g.population));
                        migrated += n;
                        missing -= n;
                        spare -= n;
                        if (spare<=0) break;
                    }
                    sync(r,E);
                    if (missing<=0) break;
                }
                sync(home,E);
            }
        }
        terminalCityPopulation = G.HistoryAdministration.cityPopulations(h, RPol, Float64Array.from({ length: nR + 1 }, (_, r) => human.total(r)), tradingPorts, E, geoPol ? CPol.cities : undefined);
        // 终局：仍在进行的起义一并了结——据地成片、有城可守者割据成国，其余散去、土地归还朝廷（现在的地图上不留起义军控制区）
        for (const q of PPol)
            if (q.rebel && q.died === null) {
                if (q.n > 0)
                    settleRebel(q.id, E, 'end', true);
                if (q.rebel) {
                    if (q.n > 0)
                        disperseRebel(q.id, E, PPol[q.target].died === null ? q.target : -1);
                    else {
                        q.died = E;
                        q.rebelUntil = E;
                        q.outcome = 'suppress';
                    }
                }
            }
        nwTrim(E, 0); // 新大陆本土政权到现在也不过十个上下
        // 零星无主地只在推演中按人口和交通逐步归附，终年不再把无居民的冰原和荒漠划入邻国。
        // 终点只校验现有国土与行政结构，不按国家数量吞并或结清战争。
        for (const q of PPol)
            if (q.died === null && q.n === 0)
                q.died = E;
        looseRise(E);
        // 终局远疆建置兜底：对仍拖着超长走廊或隔海大块远疆的大型帝国，补设都护府/独立总督区/边疆伯爵领
        for (const q of PPol) {
            if (q.died !== null || q.rebel || q.liege >= 0 || q.n < 11 || looseAt(q, E) || nomadAt(q, E))
                continue;
            const stCap = Math.max(2, sg[q.cap]);
            if (stCap < 4 || (isNW(q.cap) && typeOfCult(q.civ) === 'new-world'))
                continue;
            const reachQ = REACH[stCap] * (0.9 + 0.1 * (q.coh || 0.6)) * (q.charter?.reach || 1);
            const isPast = typeOfCult(q.civ) === 'pastoral';
            const isMod = stCap >= 7 || has('gunpowder', q.cap, E);
            establishFrontierProtectorate(q.id, E, reachQ, isPast, 0, isMod, true);
        }
        resolveSnakeCorridors(E, true);
        resolveExclaves(E, true);
        resolveEnclavedStates(E, true);
        pruneDetachedConfedMembers(E, true);
        for (const q of PPol)
            if (q.died === null && q.n === 0)
                q.died = E;
        reviewInstitutions(E);
        const looseNow = (q: any) => !!looseKind(q); // 游牧、部落与仍在酋邦阶段的政权都是松散政体
        for (const q of PPol)
            if (q.died === null && q.n > 0 && !q.rebel && !q.org && !looseNow(q))
                organize(q.id, E, true);
        for (let r = 1; r <= nR; r++)
            occSince[r] = -1e9;
        admin(E);
        separateFragments(E);
        (allianceStep as any)(E);
        // 松散政体（游牧部族、部落联盟、落后政体）不设省份：境内各部各领其地，现在的地图上只标“某某部、某某旗、某某盟”
        {
            const hit = new Set<any>();
            for (let r = 1; r <= nR; r++) {
                const o = owner[r];
                if (o >= 0 && prov[r] >= 0 && looseNow(PPol[o])) {
                    hit.add(prov[r]);
                    setProv(r, -1, E);
                }
            }
            for (const v of hit) {
                const X = PV[v];
                if (X.abolished === null && X.n === 0) {
                    X.abolished = E;
                    X.abolishWhy = 'loose';
                }
            }
        }
        opt.roadPlan?.connectTerminal(administration.addRoad);
        const adminDays = new Float64Array(nR + 1).fill(Infinity);
        (enforceProvinces as any)(E, adminDays);
        if (worksSim && worksSim.enabled) worksSim.finish(E, owner, ev);
        if (worksSim && G.HistoryWorksSim)
            RPol.improvements = G.HistoryWorksSim.shapeLand(h, RPol, worksSim.exportRaw());
        const { minTownPopulation, seatLand, townCapacity, residentsNeeded } = G.HistoryAdministration;
        const landPol = seatLand(h, RPol, CPol, E, opt.fullTerrain.P, opt.fullTerrain.Hy);
        const urbanPol = new Float64Array(nR + 1);
        const localSeat = new Int32Array(nR + 1).fill(-1);
        h.settlements.forEach((s: any, i: any) => { urbanPol[RPol.regionOf[s.cell]] += terminalCityPopulation[i]; });
        const canSeat = (c: any) => c && !peoples.closed[c.r] && c.idx >= 0 && !c.lost && G.HistoryCities.cityExists(c, E) && G.Society.settlementClimateAt(h, c.x, c.y);
        CPol.cities.forEach((c: any, i: any) => {
            if (!canSeat(c))
                return;
            const last = localSeat[c.r];
            if (last < 0 || terminalCityPopulation[c.idx] > terminalCityPopulation[CPol.cities[last].idx])
                localSeat[c.r] = i;
        });
        const otherTowns = (r: any) => urbanPol[r] - (localSeat[r] < 0 ? 0 : terminalCityPopulation[CPol.cities[localSeat[r]].idx]);
        const capacity = (r: any) => townCapacity(human.total(r)) - otherTowns(r);
        let concentrated = false;
        // 保护存续省份的唯一治所聚落不被 concentrate 扣空。
        const protectedSeatCity = new Set<number>();
        for (const X of PV) {
            if (X.abolished != null || X.seat == null || X.seat < 0) continue;
            const c = seatCity(X.seat, E);
            if (c >= 0 && CPol.cities[c] && CPol.cities[c].idx >= 0)
                protectedSeatCity.add(CPol.cities[c].idx);
        }
        // 小国迁民设治时，迁出地和接收地都要给乡村留足人口。
        function concentrate(regions: any, seat: any) {
            concentrated = true;
            const nearest = regions.filter((r: any) => r !== seat).sort((a: any, b: any) => kmBetween(a, seat) - kmBetween(b, seat));
            const need = () => Math.max(0, residentsNeeded(minTownPopulation + otherTowns(seat)) - human.total(seat));
            function transfer(r: any) {
                const n = Math.min(need(), human.total(r) - residentsNeeded(urbanPol[r]));
                if (n <= 0) return;
                let left = n;
                for (const group of human.groups(r)) {
                    left -= human.move(r, seat, group.species, group.culture, group.religion, Math.min(left, group.population));
                    if (!left) break;
                }
                sync(r, E);
                sync(seat, E);
                migrated += n - left;
            }
            for (const r of nearest) {
                transfer(r);
                if (!need()) return;
            }
            // 乡村可迁人口不足时，再释放小聚落的必要份额，不重复计入。
            const seatIdx = localSeat[seat] < 0 ? -1 : CPol.cities[localSeat[seat]].idx;
            for (const r of [seat, ...nearest]) {
                let release = r === seat ? minTownPopulation - capacity(seat)
                    : urbanPol[r] - townCapacity(Math.max(0, human.total(r) - need()));
                for (const i of RPol.cities[r]) {
                    if (release <= 0) break;
                    if (i === seatIdx || protectedSeatCity.has(i) || terminalCityPopulation[i] <= 0 || h.settlements[i].treeCity) continue;
                    const n = Math.min(release, terminalCityPopulation[i]);
                    terminalCityPopulation[i] -= n;
                    urbanPol[r] -= n;
                    release -= n;
                }
                if (r !== seat) transfer(r);
                if (!need()) return;
            }
        }
        for (const q of PPol) {
            if (q.died !== null || q.n <= 0 || q.rebel)
                continue;
            const current = q.caps.at(-1).city, old = CPol.cities[current];
            if (owner[q.cap] === q.id && canSeat(old) && old.tier !== 'site' && terminalCityPopulation[old.idx] >= minTownPopulation) {
                // 最后一轮合并、失地和人口结算也可能改变治理中心。沿用历代相同的迁都门槛。
                if(q.n>=5)reviewSeat(q,ownedRegions(q.id),E,localSeat);
                continue;
            }
            const regions = ownedRegions(q.id);
            const refuge = coreRefuge(q, regions, E, localSeat);
            if (refuge >= 0) {
                recordCapital(q, E, 'final', CPol.cities[refuge].r, refuge);
                continue;
            }
            let bestTown = -1, siteRegion = 0;
            for (const r of regions) {
                const i = localSeat[r];
                if (i >= 0 && CPol.cities[i].tier !== 'site' && terminalCityPopulation[CPol.cities[i].idx] >= minTownPopulation &&
                    (bestTown < 0 || terminalCityPopulation[CPol.cities[i].idx] > terminalCityPopulation[CPol.cities[bestTown].idx]))
                    bestTown = i;
                if (!peoples.closed[r] && (landPol[r] || i >= 0) && (!siteRegion || capacity(r) > capacity(siteRegion)))
                    siteRegion = r;
            }
            if (bestTown >= 0) {
                recordCapital(q, E, 'final', CPol.cities[bestTown].r, bestTown);
                continue;
            }
            if (!siteRegion || townCapacity(regions.reduce((sum: any, r: any) => sum + human.total(r), 0)) < minTownPopulation) {
                releaseTribes(q.id, regions, E);
                for (const v of PPol)
                    if (v.died === null && v.liege === q.id)
                        setLiege(v.id, -1, E, 'free', true);
                if (q.liege >= 0)
                    setLiege(q.id, -1, E, 'free', true);
                kill(q.id, E, -1, 'quiet');
                continue;
            }
            if (capacity(siteRegion) < minTownPopulation)
                concentrate(regions, siteRegion);
            recordCapital(q, E, 'final', siteRegion, -1);
        }
        if (concentrated)
            (enforceProvinces as any)(E, adminDays);
        recordPop(E);
        peoples.census(E,true);
        reviewInstitutions(E);
        for(const q of PPol)if(q.died===null&&q.n>0)applyJurisdictions(q.id,E);
        for (const q of PPol)
            if (q.crown !== undefined && q.died !== null)
                uncrown(q.id, q.died); // 帝统随亡国而绝
