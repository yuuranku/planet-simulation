        // ---------- 教义改革（仿 CK3）：新教派、异端都是在母教的基础上改写教义与教条 ----------
        function reformFaith(NF: any, F0: any, mode: any) {
            const doc = Object.assign({}, F0.doctrines), diff: any[] = [], DS = G.HumanRules.DOCTRINES, setD = (id: string, to: string) => { if (doc[id] === to)
                return; diff.push({ kind: 'doctrine', id, from: doc[id], to }); doc[id] = to; };
            if (mode === 'branch') { // 远方大国另立教派：多半是摆脱宗座、自立教会
                if (doc.head === 'spiritual' && rndRel() < 0.6) {
                    setD('head', 'none');
                    if (doc.structure === 'diocesan')
                        setD('structure', 'patriarchal');
                }
                else if (doc.appointment === 'spiritual' && rndRel() < 0.6)
                    setD('appointment', 'temporal');
                else {
                    const d = pickW(DS, (x: any) => (HERESY_W as any)[x.id] || 1), o = d.options.filter((x: any) => x.id !== doc[d.id]);
                    setD(d.id, o[Math.floor(rndRel() * o.length)].id);
                }
            }
            else { // 异端：改写一到两条教义（多半反对教阶、反对神职特权），常伴一条教条的增删
                const n = rndRel() < 0.45 ? 2 : 1, used = new Set();
                for (let k = 0; k < n; k++) {
                    const pool = DS.filter((d: any) => !used.has(d.id)), d = pickW(pool, (x: any) => (HERESY_W as any)[x.id] || 1);
                    used.add(d.id);
                    const o = d.options.filter((x: any) => x.id !== doc[d.id]), to = pickW(o, (x: any) => 1 + 2.5 * Math.max(0, x.heresy || 0) + (x.id === 'fundamentalist' ? 0.8 : 0));
                    setD(d.id, to.id);
                }
            }
            let traits = (F0.traits || []).map((t: any) => ({ ...t }));
            if (rndRel() < (mode === 'branch' ? 0.3 : 0.65)) {
                const all = G.HumanRules.TRAITS.filter((t: any) => t.scope === 'religion'), have = new Set(traits.map((t: any) => t.id));
                const clash = (t: any) => traits.some((x: any) => { const X = all.find((a: any) => a.id === x.id); return (t.conflicts || []).includes(x.id) || (X && (X.conflicts || []).includes(t.id)); });
                if (traits.length && rndRel() < 0.4) {
                    const del = traits[Math.floor(rndRel() * traits.length)];
                    traits = traits.filter((t: any) => t !== del);
                    diff.push({ kind: 'tenetDel', id: del.id });
                }
                else {
                    const add = all.filter((t: any) => !have.has(t.id) && !clash(t));
                    if (add.length) {
                        const t = add[Math.floor(rndRel() * add.length)];
                        traits.push({ id: t.id, strength: 1 });
                        diff.push({ kind: 'tenetAdd', id: t.id });
                    }
                }
            }
            NF.doctrines = doc;
            NF.traits = traits;
            NF.diff = diff;
        }
        // 异端：传播广、历史久的教会，在远离宗座 / 圣地的地方冒出改写教义的异见；能否立住取决于有没有君主皈依、母教镇压多严。
        function heresyStep(y: number) {
            if (nRel >= RCAP)
                return;
            let any = false;
            for (let f = 0; f < nRel; f++)
                if (RELS[f].doctrines) {
                    any = true;
                    break;
                }
            if (!any)
                return;
            const cnt = new Int32Array(nRel);
            for (let r = 1; r <= nR; r++)
                if (rel[r] >= 0)
                    cnt[rel[r]]++;
            const stateRelOf = (p: any) => PPol[p].theoRel !== undefined ? PPol[p].theoRel : rel[PPol[p].cap];
            // 母教镇压、异端消亡、异端盖过母教
            for (let g = 0; g < nRel; g++) {
                const F = RELS[g];
                if (!F.doctrines || !relOn[g])
                    continue;
                if (F.kind !== 'heresy') {
                    if (!cnt[g] && F.extinct === undefined && y - F.founded >= 50) {
                        F.extinct = y;
                        ev(y, 'faithEnd', { f: g, r: F.origin });
                    }
                    else if (cnt[g] && F.extinct !== undefined) {
                        F.extinct = undefined;
                        ev(y, 'heresyRevive', { f: g, r: F.origin });
                    }
                    continue;
                }
                const pf = F.parent, PF = RELS[pf];
                const sup = PF && PF.doctrines ? G.HumanRules.doctrineSum(PF, 'suppress') : 0;
                if (sup > 0 && cnt[g])
                    for (let r = 1; r <= nR; r++) {
                        if (rel[r] !== g)
                            continue;
                        const p = owner[r];
                        if (p < 0 || r === F.origin && y - F.founded < 30)
                            continue;
                        if (stateRelOf(p) === pf && rndRel() < 0.07 * sup) {
                            setRel(r, pf, y, 0.4, g);
                            if (rel[r] !== g) {
                                cnt[g]--;
                                cnt[pf]++;
                            }
                        }
                    }
                if (!cnt[g] && F.extinct === undefined && y - F.founded >= 20) {
                    F.extinct = y;
                    ev(y, 'heresyEnd', { f: g, pf, r: F.origin, sup: sup > 0 ? 1 : 0 });
                }
                else if (cnt[g] && F.extinct !== undefined) {
                    F.extinct = undefined;
                    ev(y, 'heresyRevive', { f: g, pf, r: F.origin });
                }
                if (F.overtook === undefined && cnt[g] > 6 && cnt[g] > cnt[pf]) {
                    F.overtook = y;
                    ev(y, 'heresyMajor', { f: g, pf, r: F.origin });
                }
            }
            for (let f = 0; f < nRel; f++) {
                const F0 = RELS[f];
                if (!F0.doctrines || !relOn[f] || F0.depth >= 3 || y - F0.founded < 250 || y - (F0.lastHeresy || -1e9) < 120 || nRel >= RCAP)
                    continue;
                const R0 = RELS[F0.root] || F0;
                if ((R0.nHeresyAll || 0) >= 5 || (F0.nHeresy || 0) >= 3 || cnt[f] < Math.max(8, nR * 0.01))
                    continue;
                let w = Math.max(0.15, 1 + G.HumanRules.doctrineSum(F0, 'heresy'));
                if (G.HumanRules.strength(F0, 'sectarian_disputes'))
                    w *= 1.6;
                if (G.HumanRules.strength(F0, 'clergy_corruption'))
                    w *= 1.5;
                if (G.HumanRules.strength(F0, 'orthodoxy'))
                    w *= 0.7;
                const pr = 0.0045 * clampPol(cnt[f] / (nR * 0.04), 0.4, 2.5) * w;
                if (rndRel() > pr)
                    continue;
                // 起源地：离圣地 / 宗座越远、人口越多的城邑越可能
                const center = F0.origin || 0;
                let best = -1, bs = 0;
                for (let r = 1; r <= nR; r++) {
                    if (rel[r] !== f || sg[r] < 3 || r === center || holyOf[r] >= 0 || !human.total(r))
                        continue;
                    const d = center ? kmBetween(r, center) : 500;
                    const v = (0.3 + d / 1000) * (0.4 + RPol.weight[r] * 50) * (0.5 + rndRel());
                    if (v > bs) {
                        bs = v;
                        best = r;
                    }
                }
                if (best < 0)
                    continue;
                const pool = (F0.heresies || []).filter((x: any) => !D.usedNames.has(x)), SUF = ['异见派', '复古派', '改革派', '清修派', '先知派', '新约派', '真道派'];
                let name = pool.length ? pool[Math.floor(rndRel() * pool.length)] : '';
                for (let t = 0; t < 12 && (!name || D.usedNames.has(name)); t++)
                    name = F0.name.slice(0, 2) + SUF[Math.floor(rndRel() * SUF.length)];
                if (D.usedNames.has(name))
                    continue;
                D.usedNames.add(name);
                const g = nRel++, col = F0.color ? F0.color.map((v: any, i: any) => Math.max(0, Math.min(255, Math.round(v * 0.72 + [70, 20, 40][(g + i) % 3])))) : null;
                const NF = Object.assign({}, F0, { creation: undefined, name, founded: y, origin: best, parent: f, depth: F0.depth + 1, color: col, usedBr: new Set(), lastSchism: y, lastHeresy: y, cult: cult[best], kind: 'heresy', root: F0.root, nHeresy: 0, nSchism: 2, extinct: undefined, overtook: undefined });
                reformFaith(NF, F0, 'heresy');
                RELS.push(NF);
                relOn[g] = 1;
                F0.lastHeresy = y;
                F0.nHeresy = (F0.nHeresy || 0) + 1;
                R0.nHeresyAll = (R0.nHeresyAll || 0) + 1;
                setRel(best, g, y, 0.55, f);
                for (let k = RPol.off[best]; k < RPol.off[best + 1]; k++) {
                    const b = RPol.nbr[k];
                    if (rel[b] === f && rndRel() < 0.3)
                        setRel(b, g, y, 0.3, f);
                }
                const p = owner[best];
                let adopt = -1;
                if (p >= 0 && !PPol[p].rebel && PPol[p].theo === undefined && (PPol[p].cap === best || PPol[p].n <= 3) && rndRel() < (F0.doctrines.pluralism === 'fundamentalist' ? 0.2 : 0.4)) {
                    adopt = p;
                    PPol[p].stateRel = g;
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p && rel[r] === f && rndRel() < 0.6)
                            setRel(r, g, y, 0.45, f);
                    setRel(PPol[p].cap, g, y, 0.6, f);
                }
                ev(y, 'heresy', { f: g, pf: f, r: best, p: adopt >= 0 ? adopt : undefined, q: p >= 0 ? p : undefined });
            }
        }
        // 分国：以都城与几座相距较远的大城为中心把疆域分成几块，各立一国；有省份的国家沿省界分。返回 { kids, tribal }。
        function splitRealm(p: number, y: number, k: number, sep: number, kind: string, spread?: boolean) {
            const q = PPol[p], own = ownedRegions(p);
            const seeds = [q.cap];
            if (spread) { // 分封诸子：各取离已有中心最远的一座城为都，疆土大致均分
                const towns = own.filter((r: any) => r !== q.cap && RPol.landComp[r] === RPol.landComp[q.cap] && bigCity(r, y) >= 0);
                while (seeds.length < k) {
                    let b = -1, bd = sep;
                    for (const r of towns) {
                        if (seeds.includes(r))
                            continue;
                        let d = Infinity;
                        for (const s0 of seeds)
                            d = Math.min(d, kmBetween(s0, r));
                        if (d > bd) {
                            bd = d;
                            b = r;
                        }
                    }
                    if (b < 0)
                        break;
                    seeds.push(b);
                }
            }
            else {
                const ranked = own.filter((r: any) => r !== q.cap).sort((a, b: any) => (regionPop(b, y) + RPol.weight[b] * 1e-3) - (regionPop(a, y) + RPol.weight[a] * 1e-3) || a - b);
                for (const r of ranked) {
                    if (seeds.length >= k)
                        break;
                    if (seeds.every((s: any) => kmBetween(s, r) > sep))
                        seeds.push(r);
                }
            }
            if (seeds.length < 2)
                return null;
            const part = new Map();
            const queue: any[] = [];
            seeds.forEach((s: any, i: any) => { part.set(s, i); queue.push(s); });
            for (let i = 0; i < queue.length; i++) {
                const a = queue[i];
                neighbors(a, (b: any, ed: any) => { if (owner[b] === p && !part.has(b) && !ed.sea) {
                    part.set(b, part.get(a));
                    queue.push(b);
                } });
            }
            if (q.org) { // 有省份的国家沿省界分裂：整省归属于治所所在的一方
                const pvPart = new Map();
                for (const r of own) {
                    const v = prov[r];
                    if (v < 0)
                        continue;
                    const sr = PV[v].seat;
                    if (!pvPart.has(v))
                        pvPart.set(v, part.has(sr) ? part.get(sr) : part.get(r));
                }
                seeds.forEach((sd: any, i: any) => { if (prov[sd] >= 0)
                    pvPart.set(prov[sd], i); });
                for (const r of own)
                    if (prov[r] >= 0 && pvPart.has(prov[r]))
                        part.set(r, pvPart.get(prov[r]));
            }
            const kids: number[] = [], partitionOwners = [p];
            const pieces = seeds.map(() => [] as number[]);
            for (const r of own) pieces[part.get(r) ?? 0].push(r);
            const loose = !!looseAt(q, y);
            // 部族分裂产生的仍是部族。定居国有余量时也不能反复从同一片牧地分出新部。
            let slots = loose && y >= convStart && inQuota(q) ? looseSlots(seeds.length - 1) : splitSlots(seeds.length - 1);
            // 省界归并后，治所和它的腹地必须仍在同一侧。不能分出空壳，也不能让旧都凭空丢失。
            if (part.get(q.cap) !== 0 || !viableTerritory(pieces[0], y, loose)) return null;
            for (let i = 1; i < seeds.length; i++) {
                if (pieces[i].length < 3 || part.get(seeds[i]) !== i || !viableTerritory(pieces[i], y, loose)) {
                    partitionOwners[i] = p;
                    continue;
                }
                const civ = creole(seeds[i], q, y);
                if (!civilized(civ)) {
                    partitionOwners[i] = -1;
                    continue;
                }
                if (!slots) {
                    partitionOwners[i] = p;
                    continue;
                }
                slots--;
                const c = newPolity(y, seeds[i], [{ id: p, kind }], civ);
                partitionOwners[i] = c;
                {
                    const lo = looseAt(q, y);
                    if (lo) {
                        PPol[c].loose = lo;
                        PPol[c].nomad = lo === 'nomadic';
                        if (lo !== 'nomadic') {
                            delete PPol[c].settled;
                            delete PPol[c].settledCiv;
                            delete PPol[c]._settledRegion;
                        }
                    }
                }
                PPol[c].claimLin = q.lin;
                PPol[c].claimUntil = y + 400;
                PPol[c].coh = 0.75;
                PPol[c].org = q.org;
                if (nomadAt(q, y) && PPol[c].settled === undefined)
                    PPol[c].nomad = RPol.pasture[seeds[i]] >= 0.3;
                kids.push(c);
            } // 游牧汗国分裂：在草原上的部分仍是游牧部族
            if (!kids.length && !partitionOwners.includes(-1))
                return null;
            const lost = own.filter((r: number) => part.has(r) && part.get(r) > 0);
            inheritRegions(lost.filter(r => partitionOwners[part.get(r)] >= 0).map((r: number) => [r, partitionOwners[part.get(r)]]), y);
            releaseTribes(p, lost.filter((r: number) => partitionOwners[part.get(r)] === -1), y);
            for (const c of kids) {
                if (PPol[c].n === 0)
                    PPol[c].died = y;
                else if (owner[PPol[c].cap] !== c)
                    moveCapital(c, y, 'split');
            }
            for (const c of kids)
                if (PPol[c].died === null)
                    steppeKid(c, y, nomadAt(q, y)); // 分出去的一方若多半是草原牧地：退回草原，复归游牧
            if (owner[q.cap] !== p && q.n > 0)
                moveCapital(p, y, 'split');
            if (kids.length && q.peakN >= majorRealm && own.length >= Math.max(6, Math.ceil(majorRealm * .6)) &&
                lost.length >= own.length * .25 && sg[q.cap] >= 5 && !partitions.some(v => v.heirs.has(p))) {
                const heirs = new Set<number>([p, ...kids]);
                const initial = new Map<number, number>();
                for (const r of own) initial.set(owner[r], (initial.get(owner[r]) ?? 0) + 1);
                partitions.push({ realm: p, seat: seeds[0], from: y, heirs, initial, land: new Set(own) });
            }
            return { kids };
        }
        function crisis(p: number, y: number, capP: number, foreignFrac: number) {
            const q = PPol[p], previous = q.lastCrisis;
            q.lastCrisis = { year: y, size: q.n };
            const uncoveredNow = Math.max(0, 1 - capP / Math.max(1, q.n));
            const dc = dynastyCycle(q, y, foreignFrac, uncoveredNow);
            const dynAge = Math.max(0, y - (q.dynStart + peoples.saved(q)));
            const phase = dynAge / Math.max(40, dc.cycle);
            const realmPhase = Math.max(0, y - q.born) / Math.max(40, dc.cycle);
            if (looseAt(q, y)) { // 松散部落联盟、游牧部族的危机：盟约瓦解分裂，或联盟内新强部崛起成为主体部落（契丹/女真/蒙古式）
                if (q.n >= 4) {
                    const res = splitRealm(p, y, Math.min(4, 1 + Math.floor(q.n / 4)), 150, 'split');
                    if (res && res.kids.length) {
                        q.coh = 0.55;
                        ev(y, 'split', { p, kids: res.kids, r: q.cap });
                        if (realmPhase >= 1.10 && q.died === null && q.n > 0 && rndSuccession() < clampPol((realmPhase - 0.95) * 0.60, 0.25, 0.85))
                            dynasty(p, y, 'dynasty', 'tribe');
                        return;
                    }
                }
                if (realmPhase >= 1.0 && y - q.born >= Math.round(120 * dc.spScale) && rndSuccession() < clampPol((realmPhase - 0.85) * 0.65, 0.28, 0.88)) {
                    dynasty(p, y, 'dynasty', 'tribe');
                    return;
                }
                q.coh = 0.5;
                return;
            }
            // 上次危机以来仍在丢失腹地，或中央已管不到大片辖区，再遇危机时地方势力可能取代朝廷。
            // 仅比较近期两次危机（窗口随统治物种寿命缩放）。古老疆界和单次失利不构成政权终结的理由。
            if (previous && previous.size >= 4 && y - previous.year <= Math.round(180 * dc.spScale) && !q.republic && !q.charter.elective) {
                const loss = 1 - q.n / previous.size, uncovered = 1 - capP / q.n;
                const strain = Math.max(loss, uncovered);
                if (strain > .25 && rndSuccession() < Math.min(.85, strain * (1 + foreignFrac))) {
                    dynasty(p, y, 'dynasty', loss >= uncovered ? 'shrink' : 'over');
                    return;
                }
            }
            // 共和制、选举教国与选侯政体盛世期靠议事化解危机；步入超龄暮年（>= 1.30 个物种周期）后，同样面临寡头腐化与政体倾覆重组
            // （整岛一统的威尼斯式孤立共和国概率大降，保留极罕见千年特例）。
            if (q.republic || q.charter.elective || isConfederationPolity(q)) {
                const minPhase = isConfederationPolity(q) ? 1.65 : 1.30;
                if (realmPhase >= minPhase) {
                    const fallProb = clampPol((realmPhase - (minPhase - 0.10)) * 0.48, 0.20, 0.82) * (dc.isolated ? 0.22 : 1);
                    if (rndSuccession() < fallProb) {
                        dynasty(p, y, 'dynasty', 'regime');
                        return;
                    }
                }
            }
            // 封建政权易遭权臣/大诸侯篡位；以及按物种寿命缩放的王朝暮年易代门：
            // 1) 封建/分封政体在中后期（>= 0.78 个周期）遇危机，强藩权臣易于篡夺王位（地名国保留地名国号但换王朝与地图色；国号国换新国号）；
            // 2) house 文化（以地名为国名）：整岛纯一的日本式孤立国家以换幕府/家族维系罕见千年国统；普通大陆国家国体超龄或被篡位则建新王朝实体并换色；
            // 3) state 文化（华夏/波斯/印度等）：本朝步入暮年（>= 1.0 个周期）遇危机大概率改朝换代。
            const succMode = succOf(rulingCultureAtPol(q, y));
            const isFeudalPol = polStyle(q) === 'feudal' || q.charter?.district === 'feudal' || q.charter?.district === 'clan';
            if (!q.republic && !q.charter.elective && !isConfederationPolity(q)) {
                if (isFeudalPol && !dc.isolated && phase >= 0.78 && q.n >= 3) {
                    const usurpProb = clampPol((phase - 0.65) * 0.55, 0.18, 0.72) * (q.n >= 6 ? 1.15 : 1);
                    if (rndSuccession() < usurpProb) {
                        dynasty(p, y, 'dynasty', 'usurp');
                        return;
                    }
                }
                if (succMode === 'house') {
                    if (dc.isolated && phase >= 1.05) {
                        dynasty(p, y, 'dynasty');
                        return;
                    }
                    if (!dc.isolated && realmPhase >= 1.40 && rndSuccession() < clampPol((realmPhase - 1.30) * 0.55, 0.24, 0.85)) {
                        dynasty(p, y, 'dynasty', isFeudalPol ? 'usurp' : 'cycle');
                        return;
                    }
                    if (phase >= 1.05 && rndSuccession() < 0.65) {
                        dynasty(p, y, 'dynasty');
                        return;
                    }
                } else if (phase >= 1.0) {
                    const endProb = clampPol((phase - 0.85) * 0.70, 0.22, 0.88) * (dc.isolated ? 0.25 : 1);
                    if (rndSuccession() < endProb && !(q.n >= 10 && uncoveredNow > 0.25 && rndPol() < 0.40)) {
                        dynasty(p, y, 'dynasty', isFeudalPol && rndPol() < 0.5 ? 'usurp' : 'cycle');
                        return;
                    }
                }
            }
            // 连续失地、行政过载时，帝号不足以压住地方离心。
            if (imperial.has(p) && rndPol() < Math.min(.93, .83 * (1 - uncoveredNow) * (q.trough ? .4 : 1) / q.charter.split)) {
                dynasty(p, y, rndPol() < 0.3 ? 'coup' : 'dynasty');
                return;
            } // 中枢尚能维持时，先处理宫廷继承
            const nwNat = isNW(q.cap) && typeOfCult(q.civ) === 'new-world'; /* 新大陆本土政权：危机只改朝换代，不分裂（国家稀少） */
            const X = eraOfPolRun(stageAtPol(q.cap, y))!, split = X.split*q.charter.split; // 古典时代危机多半只是改朝换代、帝国不坠；中世纪一乱就裂成诸侯
            const mr = (q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5; // 山地之国一乱就各据一谷，平原之国多半只是改朝换代
            if (!nwNat && q.n >= (split > 1 ? 4 : 6) && (q.n > capP * 0.8 / split || foreignFrac > 0.3 || rndPol() < Math.min(0.92, 0.5 * split * (1 + 1.2 * mr)))) { // 分裂
                // 封建之国裂得更碎（诸侯各据一方），官僚帝国多半裂成几大块
                const fe = ['feudal','clan'].includes(q.charter.district);
                const k = Math.max(2, Math.round((fe ? Math.min(6, 1 + Math.floor(q.n / 5)) : Math.min(4, 1 + Math.floor(q.n / 6))) * X.frag * (1 + mr))), sep = Math.max(fe ? 150 : 200, REACH[Math.max(2, stageAtPol(q.cap, y))] * (fe ? 0.3 : 0.5));
                const res = splitRealm(p, y, k, sep, 'split');
                if (!res) {
                    // 叛离诸地没有形成独立中心，朝廷保住了疆域，原有的行政压力仍在。
                    restoreOrder(p, y, 'unity');
                    return;
                }
                const kids = res.kids;
                q.coh = 0.55;
                if (kids.length)
                    ev(y, 'split', { p, kids, r: q.cap });
                if ((fe || feudal(stageAtPol(q.cap, y), y)) && q.liege < 0) {
                    let keptCount = 0;
                    for (const c of kids)
                        if (PPol[c].died === null && PPol[c].n > 0 && rndPol() < (G.Institutions.isConfederation(q.charter) ? .97 : fe ? 0.8 : 0.5) + 0.7 * ((PPol[c].rugNow === undefined ? rug[PPol[c].cap] : PPol[c].rugNow) - 0.5)) {
                            setLiege(c, p, y, 'split'); // 封建时代：分出去的诸侯仍奉旧主为宗主
                            keptCount++;
                        }
                    if (isConfederationPolity(q) && keptCount >= 2 && q.confedSince === undefined) {
                        q.confedSince = y; // 仅本身为邦联政体时记录共主起始年
                        q.impAuthority = 0.45;
                    }
                }
                // 暮年王朝边疆四裂后，若旧朝本就积弊垂死，中枢亦随乱局易代，不致死守孤都苟延千年
                if (!dc.isolated && q.died === null && q.n > 0 && !q.republic && !q.charter.elective && !isConfederationPolity(q)) {
                    const overAged = succMode === 'house' ? realmPhase >= 1.65 : phase >= 1.25;
                    if (overAged && rndSuccession() < clampPol((Math.max(phase, realmPhase - 0.3) - 1.1) * 0.75, 0.25, 0.85))
                        dynasty(p, y, 'dynasty', 'shrink');
                }
            }
            else
                dynasty(p, y, rndPol() < 0.3 ? 'coup' : 'dynasty');
        }
        function restoreOrder(p: number, y: number, why: 'unity' | 'council') {
            const q = PPol[p];
            q.coh = 0.7;
            q.orderReview = { year: y, why };
        }
        function dynasty(p: number, y: number, how: 'revolution' | 'coup' | 'dynasty', rupture?: 'shrink' | 'over' | 'cycle' | 'regime' | 'tribe' | 'usurp') {
            const q = PPol[p];
            if (how !== 'revolution' && rupture !== 'regime' && rupture !== 'tribe' && isConfederationPolity(q)) {
                q.coh = 0.7;
                return electConfederationLeader(p, y);
            }
            if (how !== 'revolution' && rupture !== 'regime' && rupture !== 'tribe' && (q.republic || q.charter.elective)) {
                restoreOrder(p, y, 'council');
                return p;
            }
            let seatCap = q.cap;
            if (rupture === 'tribe' && q.n >= 2) {
                const others = ownedRegions(p).filter((r: number) => r !== q.cap && human.total(r) > 0 && civilized(civOfNew(r)));
                if (others.length && rndPol() < 0.55)
                    seatCap = others[Math.floor(rndPol() * others.length)];
            }
            const civ = civilized(civOfNew(seatCap)) ? civOfNew(seatCap) : rulingCultureAtPol(q, y);
            // 宫变只换执政家族。易代是否另立国号取决于继承传统，革命、暮年鼎革与权臣篡立（rupture）另建新朝实体。
            if (how === 'coup' || (how === 'dynasty' && !rupture && succOf(rulingCultureAtPol(q, y)) === 'house' && succOf(civ) === 'house')) {
                (q.dyn = q.dyn || []).push(y, how === 'coup' ? 1 : 0);
                q.dynStart = y;
                q.coh = Math.max(q.coh, 0.8);
                // 诸子均分：封建时代的大国在王位更替时常被几位继承人瓜分（凡尔登条约三分法兰克），各自成国——欧洲式林立小国的来源之一
                if (how !== 'coup' && q.n >= 12 && feudal(stageAtPol(q.cap, y), y) && polStyle(q) !== 'bureaucratic' && rndPol() < 0.35) {
                    const res = splitRealm(p, y, rndPol() < 0.4 ? 3 : 2, 150, 'split', true);
                    if (res && res.kids.length) {
                        for (const c of res.kids)
                            PPol[c].coh = 0.8;
                        ev(y, 'partition', { p, kids: res.kids, r: q.cap });
                    }
                }
                if (q.peakN >= 2)
                    ev(y, 'house', { p, r: q.cap, how, k: q.dyn.length / 2 });
                return p;
            }
            const nd = newPolity(y, seatCap, [{ id: p, kind: 'dynasty' }], civ, q.lin);
            for (const part of partitions) {
                if (!part.heirs.delete(p)) continue;
                part.heirs.add(nd);
                part.initial.set(nd, part.initial.get(p)!);
                part.initial.delete(p);
                if (part.bid?.p === p) {
                    bids.delete(p);
                    part.bid.p = nd;
                    part.bid.stable = 0;
                    bids.set(nd, part);
                }
            }
            PPol[nd].bornHow = how;
            if (rupture)
                PPol[nd].bornWhy = rupture;
            if (looseAt(q, y)) {
                PPol[nd].loose = q.loose;
                PPol[nd].looseUntil = null;
            }
            if (q.theo !== undefined && rndPol() < (rupture === 'regime' ? 0.55 : 0.7)) {
                PPol[nd].theo = y;
                PPol[nd].theoRel = q.theoRel;
            }
            if (q.settled !== undefined) {
                PPol[nd].settled = y;
                PPol[nd].settledCiv = q.settledCiv;
                if (q.leftSteppe)
                    PPol[nd].leftSteppe = true;
            } // 神权延续；定居不再回到游牧
            if (PPol[nd].settled === undefined)
                PPol[nd].nomad = nomadAt(q, y) && RPol.pasture[q.cap] >= 0.3; // 汗位更替不改游牧与否（不再随新朝重新抽签）
            if (q.horde !== undefined) {
                PPol[nd].horde = q.horde;
                PPol[nd].hordeEnd = q.hordeEnd;
            }
            if (q.lastHorde !== undefined)
                PPol[nd].lastHorde = q.lastHorde;
            if (q.liege >= 0) {
                if (q.protectorate) PPol[nd].protectorate = { ...q.protectorate };
                setLiege(nd, q.liege, y, q.vassalKind, true);
                PPol[nd].vasSince = q.vasSince;
                subjectIdsPol.get(q.liege)?.delete(p);
                if (q.electorOf >= 0 && q.electorOf === q.liege) PPol[nd].electorOf = q.electorOf;
            }
            if (q.confedSince !== undefined) PPol[nd].confedSince = q.confedSince;
            if (q.impAuthority !== undefined) PPol[nd].impAuthority = q.impAuthority;
            for (const X of currentPolities)
                if (X.died === null && X.liege === p) {
                    const wasElector = X.electorOf === p;
                    setLiege(X.id, nd, y, 'dynasty', true); // 宗藩随王朝延续
                    if (wasElector) X.electorOf = nd;
                }
            q.liege = -1;
            q.electorOf = -1;
            q.protectorate = null;
            q.confedSince = undefined;
            PPol[nd].dynStart = y;
            PPol[nd].claimLin = q.claimLin;
            PPol[nd].claimUntil = q.claimUntil;
            PPol[nd].org = q.org;
            // 国统未断时沿用旧都及上一次迁都的时间。海外辖区仍由原殖民据点治理。
            PPol[nd].lastCapMove = q.lastCapMove;
            PPol[nd].creole = q.creole;
            PPol[nd].colonialFrom = q.colonialFrom;
            PPol[nd].colBase = q.colBase;
            PPol[nd].colSince = q.colSince;
            inheritOwned(p, nd, y);
            q.died = y;
            q.coreAtDeath = [];
            redirectRebels(p, nd, y, -1);
            if (how === 'revolution')
                PPol[nd].revolution = PPol[nd].republic = true;
            else if (rupture === 'regime' && q.republic && rndPol() < 0.45)
                PPol[nd].republic = true; // 共和国危机倾覆后，约半数改制为君主国，其余重组新共和
            if (q.king !== undefined && !PPol[nd].republic)
                PPol[nd].king = y;
            assessGovernment(nd, y);
            if (q.crown !== undefined) {
                const s = q.crown;
                uncrown(p, y);
                if (!PPol[nd].republic)
                    crown(nd, y, null, -1, s);
            } // 改朝换代：新朝承继帝统（共和国不称帝）
            const former = q.caps.at(-1).city;
            if (owner[seatCap] !== nd || peoples.closed[seatCap] || !human.total(seatCap))
                moveCapital(nd, y, 'dynasty');
            else if (seatCap === q.cap && former >= 0 && alivePol(CPol.cities[former], y))
                PPol[nd].caps[0].city = former;
            if (q.peakN >= 2)
                ev(y, how, { p: nd, q: p, r: PPol[nd].cap, ...(rupture && {why: rupture}) });
            // 游牧入主定居后的大国在农耕都城改朝换代/权臣篡立（且新朝非游牧文明、未进入近代火器时代）时，
            // 远方大片草原游牧故地不再白送给农耕新朝，而是趁乱复立草原汗国（如明代元后漠北复归北元）。
            if (q.settled !== undefined && !nomadAt(PPol[nd], y) && typeOfCult(rulingCultureAtPol(PPol[nd], y)) !== 'pastoral' && stageAtPol(PPol[nd].cap, y) < 7 && !has('gunpowder', PPol[nd].cap, y)) {
                const farSteppe = ownedRegions(nd).filter((r: number) => r !== PPol[nd].cap && isSteppe(r) && cult[r] >= 0 && civilized(cult[r]) && typeOfCult(cult[r]) === 'pastoral' && kmBetween(r, PPol[nd].cap) > 450);
                if (farSteppe.length >= 4 && farSteppe.length < PPol[nd].n) {
                    const hs = new Set(farSteppe), seen = new Set<number>();
                    let spawned = 0;
                    const sortedFar = farSteppe.slice().sort((a: number, b: number) => kmBetween(b, PPol[nd].cap) - kmBetween(a, PPol[nd].cap) || a - b);
                    for (const seedR of sortedFar) {
                        if (spawned >= 2 || seen.has(seedR) || owner[seedR] !== nd || !splitSlots())
                            break;
                        const grp = [seedR];
                        seen.add(seedR);
                        for (let i = 0; i < grp.length; i++)
                            for (let k = RPol.off[grp[i]]; k < RPol.off[grp[i] + 1]; k++) {
                                const b = RPol.nbr[k];
                                if (!eSea[k] && hs.has(b) && !seen.has(b) && owner[b] === nd) {
                                    seen.add(b);
                                    grp.push(b);
                                }
                            }
                        if (grp.length < 4 || grp.length >= PPol[nd].n)
                            continue;
                        const c = newPolity(y, seedR, [{ id: nd, kind: 'secede' }], cult[seedR]);
                        PPol[c].nomad = true;
                        delete PPol[c].settled;
                        delete PPol[c].settledCiv;
                        delete PPol[c]._settledRegion;
                        delete PPol[c].leftSteppe;
                        PPol[c].coh = 0.78;
                        inheritRegions(grp.map((r: number) => [r, c]), y);
                        ev(y, 'steppeHome', { p: c, q: nd, r: seedR });
                        spawned++;
                    }
                }
            }
            return nd;
        }
