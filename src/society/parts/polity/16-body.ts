        // ---------- 迁都：都城须有城邑；长期核心区的治理负担明显降低后才主动迁都；游牧入主农耕之地后定居 ----------
        // 沿用统治满 150 年的国统核心。重占故土也须重新站稳，海外殖民据点单独治理。
        function coreDistrict(q: any, r: any, y: number) {
            return owner[r]===q.id && coreLin[r]===q.lin && y-linOwnSince[r]>=150 &&
                !peoples.closed[r] && human.total(r)>0 &&
                !(RPol.landComp[r]!==RPol.landComp[q.cap] && q.colBase?.has(RPol.landComp[r]));
        }
        // 历史城镇曲线是估算，灾荒、战乱后不能把超过辖区实际供养上限的人口算入候选。
        function capitalPopulation(i: any, y: number) {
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
                // 1. 都城没有城邑：换到本国有城的地方（城建起来了就补记）
                if ((lastCity < 0 || !alivePol(CPol.cities[lastCity], y)) && ptype[p] !== 'pastoral') {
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
                    let farmPeople = 0, people = 0, rangeArea = 0, landArea = 0, best = -1, biggest = 0;
                    for (const r of own) {
                        const a = RPol.area[r], residents = human.total(r);
                        people += residents;
                        landArea += a;
                        rangeArea += a * RPol.pasture[r];
                        if (RPol.pot[r] < 0.30 || RPol.pasture[r] >= 0.40 || sg[r] < 3) continue;
                        farmPeople += residents;
                        const urban = regionPop(r, y);
                        if (urban > biggest) { biggest = urban; best = r; }
                    }
                    const cultivatedMajority = people > 0 && farmPeople / people > 0.55;
                    const grazingShare = landArea ? rangeArea / landArea : 0;
                    if (best >= 0 && cultivatedMajority && rndPol() < (grazingShare < 0.32 ? 0.45 : 0.16)) {
                        const at = best;
                        q.settled = y;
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
                }
                // 2b. 近代早期（火器、驿传普及）以后，游牧政权陆续定居，改行定居王朝
                if (ptype[p] === 'pastoral' && q.settled === undefined && sg[q.cap] >= 7 && rndPol() < (RPol.pasture[q.cap] >= 0.45 ? 0.012 : 0.12)) {
                    q.settled = y;
                    q.settledCiv = q.civ;
                    ev(y, 'sedent', { p, r: q.cap });
                    continue;
                } // 草原腹地的游牧部族到近代仍多保持游牧
                // 3. 各国错开复核，每三十年一次，按核心辖区居民和交通评估。
                if((y/TICK)%3===p%3)reviewSeat(q,own,y);
            }
        }
