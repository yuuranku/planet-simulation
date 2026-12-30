        // ---------- 民怨、灾年与起义 ----------
        function indexRebel(target: number, id: number) {
            const ids = rebelsByTarget.get(target);
            if (ids) ids.push(id);
            else rebelsByTarget.set(target, [id]);
        }
        function redirectRebels(oldTarget: number, newTarget: number, y: number, except: number) {
            const ids = rebelsByTarget.get(oldTarget);
            if (!ids) return;
            rebelsByTarget.delete(oldTarget);
            // 目标变更时才清理已消亡的起义军，依然按原政权编号结算。
            for (const id of ids.sort((a, b) => a - b)) {
                const q = PPol[id];
                if (!q.rebel || q.died !== null || q.target !== oldTarget) continue;
                if (id === except) {
                    indexRebel(oldTarget, id);
                    continue;
                }
                if (q.n > 0) trackCountry(q, -1);
                q.target = newTarget;
                indexRebel(newTarget, id);
                if (q.n > 0) trackCountry(q, 1);
                q.rebelTargets.push([y, newTarget]);
            }
        }
        function overthrow(rb: number, q: number, y: number, capR: number) {
            const Q = PPol[q], Rb = PPol[rb], city = bigCity(capR, y);
            if (city >= 0)
                sacks.push(city, y, 0.35);
            const dead = shock(capR, 0.06, 'sack', y);
            // 先承继国统再交割辖区，避免 setOwner 把全境误记为刚征服。
            Rb.lin = Q.lin;
            Rb.creole = Q.creole;
            Rb.colonialFrom = Q.colonialFrom;
            Rb.colBase = Q.colBase;
            Rb.colSince = Q.colSince;
            inheritRegions(Array.from({ length: nR }, (_, i) => i + 1).filter(r => owner[r] === q || r === capR).map(r => [r, rb]), y);
            if (Rb.n > 0)
                trackCountry(Rb, -1);
            Rb.rebel = false;
            if (Rb.n > 0)
                trackCountry(Rb, 1);
            Rb.rebelUntil = y;
            if (Q.king !== undefined)
                Rb.king = y;
            if (Q.crown !== undefined) {
                const s = Q.crown;
                uncrown(q, y);
                crown(rb, y, null, -1, s);
            } // 推翻旧朝者承继帝统
            kill(q, y, -1, 'quiet');
            Q.children.push({ id: rb, kind: 'overthrow' });
            Rb.parents.push({ id: q, kind: 'dynasty' });
            redirectRebels(q, rb, y, rb);
            Rb.org = Q.org;
            Rb.dynStart = y;
            Rb.coh = 0.85;
            Rb.cap = capR;
            Rb.caps.push({ year: y, city, r: capR });
            Rb.lastCapMove = y;
            assessGovernment(rb, y);
            const restoreOf = Rb.rtype === 'loyalist' && Rb.memoryOf >= 0 && linkRestoration(PPol, rb, Rb.memoryOf, y, owner, 0) ? Rb.memoryOf : -1;
            Rb.outcome = 'overthrow';
            ev(y, 'overthrow', { p: rb, q, city, r: capR, restoreOf, dead });
            for (let r = 1; r <= nR; r++)
                if (owner[r] === rb)
                    unrest[r] *= 0.4;
        }
        function settleRebel(rb: any, y: any, why: any, force: any) {
            const Rb = PPol[rb], oldTarget = Rb.target;
            if ((Rb.rebelGoal !== 'independence' && !force) || !canRebelFound(rb, y, why === 'end'))
                return;
            // 朝廷仍存时，割据建国须有国家名额；朝廷已亡则承接其原有名额。
            if (PPol[oldTarget].died === null && !countrySlots())
                return;
            if (Rb.n > 0)
                trackCountry(Rb, -1);
            Rb.rebel = false;
            if (Rb.n > 0)
                trackCountry(Rb, 1);
            Rb.rebelUntil = y;
            if (PPol[oldTarget].died !== null)
                redirectRebels(oldTarget, rb, y, rb);
            Rb.coh = 0.8;
            Rb.dynStart = y;
            Rb.claimLin = PPol[Rb.target].lin;
            Rb.claimUntil = y + 300;
            let restoreOf = -1;
            if (Rb.rtype === 'loyalist' && Rb.memoryOf >= 0 && linkRestoration(PPol, rb, Rb.memoryOf, y, owner, 0)) {
                restoreOf = Rb.memoryOf;
                Rb.lin = PPol[restoreOf].lin;
            }
            if (Rb.rtype === 'religious') {
                Rb.theo = y;
                Rb.theoRel = Rb.relAt;
            } // 教民起义建国：政教合一
            assessGovernment(rb, y);
            Rb.outcome = 'state';
            ev(y, 'rebelState', { p: rb, q: Rb.target, r: Rb.cap, restoreOf, why });
        }
        // 建国需要真实、连片、有人口的支持地，以及现存城市或草原游牧基础。
        function canRebelFound(p: any, y: any, anyAge: any) {
            const q = PPol[p];
            if (q.n < 2 || (!anyAge && y - q.rebelSince < REBEL_HOLD) || !civilized(q.civ))
                return false;
            const seen = new Set();
            for (let start = 1; start <= nR; start++)
                if (owner[start] === p && !seen.has(start)) {
                    const group = [start];
                    seen.add(start);
                    let populated = 0, seat = false;
                    for (let i = 0; i < group.length; i++) {
                        const r = group[i];
                        if (human.total(r) > 0) {
                            populated++;
                            if (bigCity(r, y) >= 0 || (typeOfCult(q.civ) === 'pastoral' && RPol.pasture[r] >= .35))
                                seat = true;
                        }
                        for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++) {
                            const b = RPol.nbr[k];
                            if (!eSea[k] && owner[b] === p && !seen.has(b)) {
                                seen.add(b);
                                group.push(b);
                            }
                        }
                    }
                    if (group.length >= 2 && populated >= 2 && seat)
                        return true;
                }
            return false;
        }
