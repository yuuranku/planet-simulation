        // ---------- 迁都：都城须有城邑；长期核心区的治理负担明显降低后才主动迁都；游牧入主农耕之地后定居 ----------
        // 沿用统治满 150 年的国统核心。重占故土也须重新站稳，海外殖民据点单独治理。
        function coreDistrict(q: any, r: any, y: number) {
            return owner[r]===q.id && coreLin[r]===q.lin && y-linOwnSince[r]>=150 &&
                !peoples.closed[r] && human.total(r)>0 &&
                !(RPol.landComp[r]!==RPol.landComp[q.cap] && q.colBase?.has(RPol.landComp[r]));
        }
        // 历史城镇曲线是估算，灾荒、战乱后不能把超过辖区实际供养上限的人口算入候选。
        function capitalPopulation(i: number, y: number) {
            return Math.min(seatPopulation(i, y), G.HistoryAdministration.townCapacity(human.total(CPol.cities[i].r)));
        }
        function reviewSeat(q: any, own: any, y: number, finalSeats?: any) {
            // 新国先站稳脚跟，主动再迁须相隔一百二十年，另留一个十年步长给编年细化。
            if(q.n<5 || owner[q.cap]!==q.id || looseAt(q,y) || nomadAt(q,y) ||
                q.theo!==undefined && holyOf[q.cap]===q.theoRel ||
                y-q.born<60 || q.lastCapMove!==undefined && y-q.lastCapMove<130)return;
            const current=q.caps.at(-1).city;
            if(current<0 || !G.HistoryCities.cityExists(CPol.cities[current],y))return;
            const oldPop=capitalPopulation(current,y), civ=rulingCultureAtPol(q,y), candidates: any[] = [],core=new Set();
            for(const r of own) {
                if(!coreDistrict(q,r,y))continue;
                core.add(r);
                if(r===q.cap)continue;
                const city=finalSeats ? finalSeats[r] : bigCity(r,y);
                if(city<0)continue;
                const c=CPol.cities[city], pop=capitalPopulation(city,y);
                if(c.fort || c.tier==='site' || y-c.founded<50 ||
                    pop<Math.max(1500,Math.min(10000,oldPop*.18)))continue;
                // 迁往较小的城或异地要额外安置百官。优势不明确时沿用旧都。
                const penalty=1+Math.min(.15,.043*Math.log(Math.max(1,oldPop/pop)))+(cult[r]!==civ ? .05 : 0);
                candidates.push({city,r,penalty});
            }
            const next=administration.capital({seat:q.cap,owner,year:y,people:(r: any)=>human.total(r),
                km:kmBetween,range:Math.max(150,ADM_KM_K*(q.reachNow||600)),core,candidates});
            if(next)recordCapital(q,y,'center',next.r,next.city,{fromCity:current,coreCount:next.coreCount,before:next.before,after:next.after});
        }
        // 曾经持有的土地已有索引。筛回现有疆域并按网格序遍历，保持历史选择及随机顺序。
        function ownedRegions(p: number) {
            const regions = [];
            for (const r of PPol[p].heldRegions)
                if (owner[r] === p)
                    regions.push(r);
            return regions.sort((a, b) => a - b);
        }
        function reviewCapitals(y: number, alivePs: number[], ptype: Record<number, string>) {
            for (const p of alivePs) {
                const q = PPol[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                if (owner[q.cap] !== p) {
                    moveCapital(p, y, 'sack');
                    if (owner[q.cap] !== p)
                        continue;
                }
                const own = ownedRegions(p);
                const lastCity = q.caps[q.caps.length - 1].city;
                // 1. 都城没有城邑：换到本国有城的地方（城建起来了就补记）；游牧王庭与尚未筑城立国的松散部落不必强行迁都城邑
                if ((lastCity < 0 || !alivePol(CPol.cities[lastCity], y)) && ptype[p] !== 'pastoral' && !looseAt(q, y)) {
                    const city = coreRefuge(q, own, y);
                    if (city >= 0) {
                        recordCapital(q, y, 'found', CPol.cities[city].r, city);
                        continue;
                    }
                    let best = -1, bp = 0;
                    for (const r of own) {
                        const v = regionPop(r, y);
                        if (v > bp) {
                            bp = v;
                            best = r;
                        }
                    }
                    if (best >= 0) {
                        moveCapital(p, y, 'found', best);
                        continue;
                    }
                } // 游牧政权的王庭逐水草而居，不必定都城邑
                // 农耕腹地、人口和能承担行政的城邑共同推动定居。草原上的一座贸易城也能服务游牧王庭。
                if (ptype[p] === 'pastoral' && q.settled === undefined) {
                    let townRegions = 0, townDistrictPeople = 0;
                    let farmPeople = 0, people = 0, rangeArea = 0, potArea = 0, landArea = 0, best = -1, biggest = 0;
                    let touchesSea = false, looseExt = 0, solidExt = 0, wildExt = 0;
                    for (const r of own) {
                        const a = RPol.area[r], residents = human.total(r);
                        people += residents;
                        landArea += a;
                        rangeArea += a * RPol.pasture[r];
                        potArea += a * (RPol.pot[r] || 0);
                        if (RPol.coast[r]) touchesSea = true;
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            const ed = RPol.edges[RPol.eid[k]];
                            if (eSea[k]) {
                                if (ed.km > 0) touchesSea = true;
                                continue;
                            }
                            const o = owner[RPol.nbr[k]];
                            if (o === p) continue;
                            const w = Math.max(1, ed.len || 1);
                            if (o < 0) wildExt += w;
                            else if (PPol[o] && PPol[o].died === null && !PPol[o].rebel) {
                                if (steppeOrLooseAt(PPol[o], y)) looseExt += w;
                                else solidExt += w;
                            }
                        }
                        if (RPol.pasture[r] >= 0.40 || sg[r] < 3) continue;
                        if (RPol.pot[r] >= 0.30) farmPeople += residents;
                        const urban = regionPop(r, y);
                        if (urban <= 0 || residents <= 0) continue;
                        townRegions++;
                        townDistrictPeople += residents;
                        if (urban > biggest) { biggest = urban; best = r; }
                    }
                    const cultivatedMajority = people > 0 && farmPeople / people > 0.55;
                    const grazingShare = landArea ? rangeArea / landArea : 0;
                    const avgPot = landArea ? potArea / landArea : 0;
                    const totalExt = looseExt + solidExt + wildExt;
                    // 四面被游牧/部落空间包围且不临海、非肥沃大河农耕核心时，不孤立在草原正中央转变为实心定居国
                    const isolatedInNomadSea = !touchesSea && totalExt > 0 && looseExt >= totalExt * 0.65 && solidExt <= totalExt * 0.16 && (grazingShare >= 0.28 || avgPot < 0.46);
                    // 非牧区多数居民已有多座常住城邑，即使依靠港口或手工业也能定居。
                    const townNetwork = grazingShare < 0.32 && townRegions >= 2 && townDistrictPeople > people * 0.5;
                    if (!isolatedInNomadSea && best >= 0 && (townNetwork || (cultivatedMajority && rndPol() < (grazingShare < 0.32 ? 0.45 : 0.16)))) {
                        const at = best;
                        q.settled = y;
                        if (q.loose === 'nomadic') q.looseUntil = y;
                        q.settledCiv = settleCivOf(at, q.civ);
                        if (q.settledCiv !== q.civ && q.settledCiv === cult[at])
                            q._settledRegion = at;
                        q.leftSteppe = true;
                        q.coh = Math.max(q.coh, 0.7);
                        if (at !== q.cap) {
                            moveCapital(p, y, 'settle', at);
                            ev(y, 'settle', { p, city: q.caps[q.caps.length - 1].city, r: at });
                        }
                        else
                            ev(y, 'sedent', { p, r: q.cap });
                        continue;
                    }
                    // 2b. 近代早期（火器、驿传普及）以后，紧邻定居世界或位于低牧农耕区的游牧政权陆续定居；大草原与游牧腹地仍保持游牧
                    if (sg[q.cap] >= 7 && !isolatedInNomadSea && grazingShare < 0.38 && rndPol() < (RPol.pasture[q.cap] >= 0.45 ? 0.012 : 0.09)) {
                        q.settled = y;
                        if (q.loose === 'nomadic') q.looseUntil = y;
                        q.settledCiv = q.civ;
                        ev(y, 'sedent', { p, r: q.cap });
                        continue;
                    }
                }
                // 3. 各国错开复核，每三十年一次，按核心辖区居民和交通评估。
                if((y/TICK)%3===p%3)reviewSeat(q,own,y);
            }
        }
