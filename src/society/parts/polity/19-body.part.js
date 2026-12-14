        // ---------- 教义改革（仿 CK3）：新教派、异端都是在母教的基础上改写教义与教条 ----------
        function reformFaith(NF, F0, mode) {
            const doc = Object.assign({}, F0.doctrines), diff = [], DS = G.HumanRules.DOCTRINES, setD = (id, to) => { if (doc[id] === to)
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
                    const d = pickW(DS, x => HERESY_W[x.id] || 1), o = d.options.filter(x => x.id !== doc[d.id]);
                    setD(d.id, o[Math.floor(rndRel() * o.length)].id);
                }
            }
            else { // 异端：改写一到两条教义（多半反对教阶、反对神职特权），常伴一条教条的增删
                const n = rndRel() < 0.45 ? 2 : 1, used = new Set();
                for (let k = 0; k < n; k++) {
                    const pool = DS.filter(d => !used.has(d.id)), d = pickW(pool, x => HERESY_W[x.id] || 1);
                    used.add(d.id);
                    const o = d.options.filter(x => x.id !== doc[d.id]), to = pickW(o, x => 1 + 2.5 * Math.max(0, x.heresy || 0) + (x.id === 'fundamentalist' ? 0.8 : 0));
                    setD(d.id, to.id);
                }
            }
            let traits = (F0.traits || []).map(t => ({ ...t }));
            if (rndRel() < (mode === 'branch' ? 0.3 : 0.65)) {
                const all = G.HumanRules.TRAITS.filter(t => t.scope === 'religion'), have = new Set(traits.map(t => t.id));
                const clash = t => traits.some(x => { const X = all.find(a => a.id === x.id); return (t.conflicts || []).includes(x.id) || (X && (X.conflicts || []).includes(t.id)); });
                if (traits.length && rndRel() < 0.4) {
                    const del = traits[Math.floor(rndRel() * traits.length)];
                    traits = traits.filter(t => t !== del);
                    diff.push({ kind: 'tenetDel', id: del.id });
                }
                else {
                    const add = all.filter(t => !have.has(t.id) && !clash(t));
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
        function heresyStep(y) {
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
            const stateRelOf = p => P[p].theoRel !== undefined ? P[p].theoRel : rel[P[p].cap];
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
                const e0 = G.HumanRules.effects(F0);
                let w = Math.max(0.15, 1 + G.HumanRules.doctrineSum(F0, 'heresy'));
                if (G.HumanRules.strength(F0, 'sectarian_disputes'))
                    w *= 1.6;
                if (G.HumanRules.strength(F0, 'clergy_corruption'))
                    w *= 1.5;
                if (G.HumanRules.strength(F0, 'orthodoxy'))
                    w *= 0.7;
                const pr = 0.0045 * clamp(cnt[f] / (nR * 0.04), 0.4, 2.5) * w;
                if (rndRel() > pr)
                    continue;
                // 起源地：离圣地 / 宗座越远、人口越多的城邑越可能
                const center = F0.origin || 0;
                let best = -1, bs = 0;
                for (let r = 1; r <= nR; r++) {
                    if (rel[r] !== f || sg[r] < 3 || r === center || holyOf[r] >= 0 || !human.total(r))
                        continue;
                    const d = center ? kmBetween(r, center) : 500;
                    const v = (0.3 + d / 1000) * (0.4 + R.weight[r] * 50) * (0.5 + rndRel());
                    if (v > bs) {
                        bs = v;
                        best = r;
                    }
                }
                if (best < 0)
                    continue;
                const pool = (F0.heresies || []).filter(x => !D.usedNames.has(x)), SUF = ['异见派', '复古派', '改革派', '清修派', '先知派', '新约派', '真道派'];
                let name = pool.length ? pool[Math.floor(rndRel() * pool.length)] : '';
                for (let t = 0; t < 12 && (!name || D.usedNames.has(name)); t++)
                    name = F0.name.slice(0, 2) + SUF[Math.floor(rndRel() * SUF.length)];
                if (D.usedNames.has(name))
                    continue;
                D.usedNames.add(name);
                const g = nRel++, col = F0.color ? F0.color.map((v, i) => Math.max(0, Math.min(255, Math.round(v * 0.72 + [70, 20, 40][(g + i) % 3])))) : null;
                const NF = Object.assign({}, F0, { creation: undefined, name, founded: y, origin: best, parent: f, depth: F0.depth + 1, color: col, usedBr: new Set(), lastSchism: y, lastHeresy: y, cult: cult[best], kind: 'heresy', root: F0.root, nHeresy: 0, nSchism: 2, extinct: undefined, overtook: undefined });
                reformFaith(NF, F0, 'heresy');
                RELS.push(NF);
                relOn[g] = 1;
                F0.lastHeresy = y;
                F0.nHeresy = (F0.nHeresy || 0) + 1;
                R0.nHeresyAll = (R0.nHeresyAll || 0) + 1;
                setRel(best, g, y, 0.55, f);
                for (let k = R.off[best]; k < R.off[best + 1]; k++) {
                    const b = R.nbr[k];
                    if (rel[b] === f && rndRel() < 0.3)
                        setRel(b, g, y, 0.3, f);
                }
                const p = owner[best];
                let adopt = -1;
                if (p >= 0 && !P[p].rebel && P[p].theo === undefined && (P[p].cap === best || P[p].n <= 3) && rndRel() < (F0.doctrines.pluralism === 'fundamentalist' ? 0.2 : 0.4)) {
                    adopt = p;
                    P[p].stateRel = g;
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p && rel[r] === f && rndRel() < 0.6)
                            setRel(r, g, y, 0.45, f);
                    setRel(P[p].cap, g, y, 0.6, f);
                }
                ev(y, 'heresy', { f: g, pf: f, r: best, p: adopt >= 0 ? adopt : undefined, q: p >= 0 ? p : undefined });
            }
        }
        // 分国：以都城与几座相距较远的大城为中心把疆域分成几块，各立一国；有省份的国家沿省界分。返回 { kids, tribal }。
        function splitRealm(p, y, k, sep, kind, spread) {
            const q = P[p], own = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === p)
                    own.push(r);
            const seeds = [q.cap];
            if (spread) { // 分封诸子：各取离已有中心最远的一座城为都，疆土大致均分
                const towns = own.filter(r => r !== q.cap && R.landComp[r] === R.landComp[q.cap] && bigCity(r, y) >= 0);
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
                const ranked = own.filter(r => r !== q.cap).sort((a, b) => (regionPop(b, y) + R.weight[b] * 1e-3) - (regionPop(a, y) + R.weight[a] * 1e-3) || a - b);
                for (const r of ranked) {
                    if (seeds.length >= k)
                        break;
                    if (seeds.every(s => kmBetween(s, r) > sep))
                        seeds.push(r);
                }
            }
            if (seeds.length < 2)
                return null;
            const part = new Map();
            const queue = [];
            seeds.forEach((s, i) => { part.set(s, i); queue.push(s); });
            for (let i = 0; i < queue.length; i++) {
                const a = queue[i];
                neighbors(a, (b, ed) => { if (owner[b] === p && !part.has(b) && !ed.sea) {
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
                seeds.forEach((sd, i) => { if (prov[sd] >= 0)
                    pvPart.set(prov[sd], i); });
                for (const r of own)
                    if (prov[r] >= 0 && pvPart.has(prov[r]))
                        part.set(r, pvPart.get(prov[r]));
            }
            const kids = [], partitionOwners = [p];
            let slots = splitSlots();
            const pieceN = new Array(seeds.length).fill(0);
            for (const r of own)
                if (part.has(r))
                    pieceN[part.get(r)]++;
            for (let i = 1; i < seeds.length; i++) {
                if (pieceN[i] < 3) {
                    partitionOwners[i] = p;
                    continue;
                } // 一两块地立不成国，仍归旧朝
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
                        P[c].loose = lo;
                        P[c].nomad = lo === 'nomadic';
                        if (lo !== 'nomadic') {
                            delete P[c].settled;
                            delete P[c].settledCiv;
                            delete P[c]._settledRegion;
                        }
                    }
                }
                P[c].claimLin = q.lin;
                P[c].claimUntil = y + 400;
                P[c].coh = 0.75;
                P[c].org = q.org;
                if (nomadAt(q, y) && P[c].settled === undefined)
                    P[c].nomad = R.pasture[seeds[i]] >= 0.3;
                kids.push(c);
            } // 游牧汗国分裂：在草原上的部分仍是游牧部族
            if (!kids.length && !partitionOwners.includes(-1))
                return null;
            const lost = own.filter(r => part.has(r) && part.get(r) > 0);
            inheritRegions(lost.filter(r => partitionOwners[part.get(r)] >= 0).map(r => [r, partitionOwners[part.get(r)]]), y);
            releaseTribes(p, lost.filter(r => partitionOwners[part.get(r)] === -1), y);
            for (const c of kids) {
                if (P[c].n === 0)
                    P[c].died = y;
                else if (owner[P[c].cap] !== c)
                    moveCapital(c, y, 'split');
            }
            for (const c of kids)
                if (P[c].died === null)
                    steppeKid(c, y, nomadAt(q, y)); // 分出去的一方若多半是草原牧地：退回草原，复归游牧
            if (owner[q.cap] !== p && q.n > 0)
                moveCapital(p, y, 'split');
            if (kids.length && q.peakN >= EMPN && own.length >= Math.max(6, Math.ceil(EMPN * .6)) &&
                lost.length >= own.length * .25 && sg[q.cap] >= 5 && !partitions.some(v => v.realm === p)) {
                partitions.push({ realm: p, seat: seeds[0], from: y, heirs: new Set([p, ...kids]), land: new Set(own) });
            }
            return { kids };
        }
        function crisis(p, y, capP, foreignFrac) {
            if (looseAt(P[p], y)) { // 部落联盟、游牧部族的危机：盟约瓦解，诸部各自为盟（太小的就只是换个首领）
                const q = P[p];
                if (q.n >= 4) {
                    const res = splitRealm(p, y, Math.min(4, 1 + Math.floor(q.n / 4)), 150, 'split');
                    if (res && res.kids.length) {
                        q.coh = 0.55;
                        ev(y, 'split', { p, kids: res.kids, r: q.cap });
                        return;
                    }
                }
                q.coh = 0.5;
                return;
            }
            if (imperial.has(p) && rnd() < 0.85) {
                dynasty(p, y, rnd() < 0.3 ? 'coup' : 'dynasty');
                return;
            } // 帝国盛时的危机多半只是改朝换代，帝国不坠
            const q = P[p], nwNat = isNW(q.cap) && typeOfCult(q.civ) === 'new-world'; /* 新大陆本土政权：危机只改朝换代，不分裂（国家稀少） */
            const X = eraOf(stageAt(q.cap, y)); // 古典时代危机多半只是改朝换代、帝国不坠；中世纪一乱就裂成诸侯
            const mr = (q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5; // 山地之国一乱就各据一谷，平原之国多半只是改朝换代
            if (!nwNat && q.n >= (X.split > 1 ? 4 : 6) && (q.n > capP * 0.8 / X.split || foreignFrac > 0.3 || rnd() < Math.min(0.92, 0.5 * X.split * (1 + 1.2 * mr)))) { // 分裂
                // 封建之国裂得更碎（诸侯各据一方），官僚帝国多半裂成几大块
                const fe = polStyle(q) === 'feudal' || feudal(stageAt(q.cap, y), y);
                const k = Math.max(2, Math.round((fe ? Math.min(6, 1 + Math.floor(q.n / 5)) : Math.min(4, 1 + Math.floor(q.n / 6))) * X.frag * (1 + mr))), sep = Math.max(fe ? 150 : 200, REACH[Math.max(2, stageAt(q.cap, y))] * (fe ? 0.3 : 0.5));
                const res = splitRealm(p, y, k, sep, 'split');
                if (!res) {
                    dynasty(p, y);
                    return;
                }
                const kids = res.kids;
                q.coh = 0.55;
                if (kids.length)
                    ev(y, 'split', { p, kids, r: q.cap });
                if (feudal(stageAt(q.cap, y), y) && q.liege < 0)
                    for (const c of kids)
                        if (P[c].died === null && P[c].n > 0 && rnd() < (polStyle(q) === 'feudal' ? 0.8 : 0.5) + 0.7 * ((P[c].rugNow === undefined ? rug[P[c].cap] : P[c].rugNow) - 0.5))
                            setLiege(c, p, y, 'split'); // 封建时代：分出去的诸侯仍奉旧主为宗主
            }
            else
                dynasty(p, y, rnd() < 0.3 ? 'coup' : 'dynasty');
        }
        function dynasty(p, y, how) {
            const q = P[p], civ = civilized(civOfNew(q.cap)) ? civOfNew(q.cap) : rulingCultureAt(q, y); // 王朝更替延续既有文明统治集团，不借用未来当地文化。
            // 国祚过久：即便是换家族不换国号的文化，旧国号也终会随一场大乱终结，新朝另立国号（法兰克 → 法兰西；基辅罗斯 → 莫斯科大公国）；法统仍在这片土地上延续
            const realmAge = y - q.born - peoples.saved(q);
            const renew = how !== 'revolution' && realmAge > 280 && rnd() < clamp((realmAge - 280) / 400, 0, 0.75);
            if (how !== 'revolution' && !renew && succOf(rulingCultureAt(q, y)) === 'house' && succOf(civ) === 'house') { // 西方式：还是同一个国家，只是换了王朝（家族）
                (q.dyn = q.dyn || []).push(y, how === 'coup' ? 1 : 0);
                q.dynStart = y;
                q.mandate = drawMandate();
                q.coh = Math.max(q.coh, 0.8);
                // 诸子均分：封建时代的大国在王位更替时常被几位继承人瓜分（凡尔登条约三分法兰克），各自成国——欧洲式林立小国的来源之一
                if (how !== 'coup' && q.n >= 12 && feudal(stageAt(q.cap, y), y) && polStyle(q) !== 'bureaucratic' && rnd() < 0.35) {
                    const res = splitRealm(p, y, rnd() < 0.4 ? 3 : 2, 150, 'split', true);
                    if (res && res.kids.length) {
                        for (const c of res.kids)
                            P[c].coh = 0.8;
                        ev(y, 'partition', { p, kids: res.kids, r: q.cap });
                    }
                }
                if (q.peakN >= 2)
                    ev(y, 'house', { p, r: q.cap, how: how || 'dynasty', k: q.dyn.length / 2 });
                return p;
            }
            const nd = newPolity(y, q.cap, [{ id: p, kind: 'dynasty' }], civ, q.lin);
            if (renew)
                P[nd].newRealm = true;
            P[nd].bornHow = how || 'dynasty';
            if (q.theo !== undefined && rnd() < 0.7) {
                P[nd].theo = y;
                P[nd].theoRel = q.theoRel;
            }
            if (q.settled !== undefined) {
                P[nd].settled = y;
                P[nd].settledCiv = q.settledCiv;
                if (q.leftSteppe)
                    P[nd].leftSteppe = true;
            } // 神权四成延续；定居不再回到游牧
            if (P[nd].settled === undefined)
                P[nd].nomad = nomadAt(q, y) && R.pasture[q.cap] >= 0.3; // 汗位更替不改游牧与否（不再随新朝重新抽签）
            if (q.horde !== undefined) {
                P[nd].horde = q.horde;
                P[nd].hordeEnd = q.hordeEnd;
            }
            if (q.lastHorde !== undefined)
                P[nd].lastHorde = q.lastHorde;
            if (q.liege >= 0)
                setLiege(nd, q.liege, y, 'dynasty', true);
            for (const X of P)
                if (X.died === null && X.liege === p)
                    setLiege(X.id, nd, y, 'dynasty', true); // 宗藩随王朝延续
            P[nd].dynStart = y;
            P[nd].claimLin = q.claimLin;
            P[nd].claimUntil = q.claimUntil;
            P[nd].org = q.org;
            // 国统未断时沿用旧都及上一次迁都的时间。海外辖区仍由原殖民据点治理。
            P[nd].lastCapMove = q.lastCapMove;
            P[nd].colBase = q.colBase;
            P[nd].colSince = q.colSince;
            inheritOwned(p, nd, y);
            q.died = y;
            q.coreAtDeath = [];
            redirectRebels(p, nd, y, -1);
            if (q.king !== undefined)
                P[nd].king = y;
            if (q.crown !== undefined) {
                const s = q.crown;
                uncrown(p, y);
                crown(nd, y, null, -1, s);
            } // 改朝换代：新朝承继帝统
            const former = q.caps.at(-1).city;
            if (owner[q.cap] !== nd || peoples.closed[q.cap] || !human.total(q.cap))
                moveCapital(nd, y, 'dynasty');
            else if (former >= 0 && alive(C.cities[former], y))
                P[nd].caps[0].city = former;
            if (how === 'revolution')
                P[nd].republic = true;
            if (q.peakN >= 2)
                ev(y, how === 'coup' || how === 'revolution' ? how : 'dynasty', { p: nd, q: p, r: P[nd].cap });
            return nd;
        }
