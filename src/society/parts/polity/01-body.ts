    const TICK = 10;
    const THEOCRACY_TYPE: any = { monotheist: 1.5, dualist: 1.3, dharmic: 1.2, polytheist: 1, ancestral: 0.6, shamanic: 0.6, philosophy: 0.3 };
    function theocracyProbability(religion: any, style: any) {
        return Math.min(1, 0.03 * (THEOCRACY_TYPE[religion.type] || 1) * (style === 'temple' ? 2 : 1) * G.HumanRules.multiplier(G.HumanRules.effects(religion).theocracyChance));
    }
    function attemptTheocracy(polity: any, faith: any, religion: any, year: number, style: any, roll: number) {
        if (roll >= theocracyProbability(religion, style))
            return false;
        polity.theo = year;
        polity.theoRel = faith;
        return true;
    }
    const rulingCultureAtPol = (q: any, y: number) => q.settled !== undefined && q.settledCiv !== undefined && q.settledCiv !== -1 && y >= q.settled ? q.settledCiv : q.civ;
    function charterAtPol(q:{institutions?:{year:number;key:string;elective:boolean}[]},year:number){
        const log=q.institutions;
        if(log)for(let i=log.length-1;i>=0;i--)if(log[i].year<=year)return log[i];
        return null;
    }
    function cultureRollbackLimit(history: any, year: number, culture: number) {
        let current = -1, since = -Infinity;
        for (let i = 0; i < history.length && history[i] <= year; i += 2) {
            since = history[i];
            current = history[i + 1];
        }
        return current === culture && Number.isFinite(since) ? Math.max(0, year - since) : null;
    }
    function datedName(names: any, year: number) { let value: any = null; for (const entry of names) {
        if (entry[0] > year)
            break;
        value = entry;
    } return value; }
    function drawRulingName(lib: any, kind: string, used: any, rnd: any) {
        if (lib.unnamed)
            return kind === 'state' ? '未命名政权' : kind === 'city' ? '未命名城邑' : '未命名地区';
        const key = kind === 'state' ? 'states' : kind === 'city' ? 'cities' : 'provinces';
        for (const name of (lib.n && lib.n[key]) || [])
            if (name && !used.has(name)) {
                used.add(name);
                return name;
            }
        const source = kind === 'state' && lib.c && Array.isArray(lib.c.prefixes) ? { ...lib, c: { ...lib.c, prefixes: lib.c.prefixes.filter((x: any) => !x.startsWith('后')) } } : lib;
        return G.NameGen.make(source, kind, used, rnd);
    }
    function advancePlaceName(state: any, year: number, civ: any, owner: any, firstKind: any, libKeyOf: any, draw: any) {
        const key = libKeyOf(civ);
        if (state.names.length && state.key === key)
            return;
        const name = draw(civ);
        state.names.push([year, name, state.names.length ? 'alien' : firstKind, owner]);
        state.key = key;
    }
    function splitStateName(child: any, parent: any, libKeyOf: any, cx: any, cy: any, width: number, used: any) {
        if (!parent || libKeyOf(child.civ) !== libKeyOf(parent.civ) || !parent.short || parent.short.length > 2 || /^[东西南北后新]/.test(parent.short))
            return null;
        const dx0 = cx[child.cap] - cx[parent.cap], dx = Math.abs(dx0) > width ? -dx0 : dx0, dy = cy[child.cap] - cy[parent.cap];
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '东' : '西') : (dy > 0 ? '南' : '北'), name = dir + parent.short;
        if (used.has(name))
            return null;
        used.add(name);
        return { short: name, bare: parent.bare || parent.short };
    }
    // keepDynasty：改朝换代是否沿用旧国号——只有“换家族不换国号”的文化（以及革命改制）沿用；“新朝换国号”的文化（秦 → 汉 → 魏 → 晋）另起国号，法统随土地延续
    function inheritedStateName(q: any, polities: any, year: number, libKeyOf: any, cx: any, cy: any, width: number, used: any, restoration: any, keepDynasty: any) {
        const pa = restoration ? q.parents.find((x: any) => x.kind === 'restore' && q.restoreYear !== undefined && year >= q.restoreYear) : q.parents.find((x: any) => x.kind === 'dynasty' && keepDynasty !== false) || q.parents.find((x: any) => x.kind === 'restore' && q.restoreYear !== undefined && year >= q.restoreYear) || q.parents.find((x: any) => x.kind === 'split' || x.kind === 'secede');
        if (!pa || !polities[pa.id])
            return null;
        const A = polities[pa.id], prev = datedName(A.names, year), prior = rulingCultureAtPol(A, Math.min(year, A.died === null ? year : A.died)), civ = rulingCultureAtPol(q, year);
        if (!prev || libKeyOf(prior) !== libKeyOf(civ))
            return null;
        if (pa.kind === 'dynasty')
            return { short: prev[1], bare: prev[2] };
        if (pa.kind === 'restore' && prev[1].length <= 2 && !used.has('后' + prev[1])) {
            used.add('后' + prev[1]);
            return { short: '后' + prev[1], bare: prev[2] };
        }
        if (pa.kind === 'split' || pa.kind === 'secede')
            return splitStateName({ civ, cap: q.cap }, { civ: prior, cap: A.cap, short: prev[1], bare: prev[2] }, libKeyOf, cx, cy, width, used);
        return null;
    }
    function buildDynastyHouses(q: any, polities: any, libAt: any, rnd: any, CE: any) {
        q.houses = [];
        const cultureAt = (y: number) => rulingCultureAtPol(q, y), culture = cultureAt(q.born), X = CE.ext(libAt(q, q.born));
        const S = X.people.surnames, rp = q.parents.find((x: any) => x.kind === 'restore' && q.restoreYear !== undefined && q.restoreYear <= q.born), dp = q.parents.find((x: {kind: string}) => x.kind === 'dynasty');
        const parent = rp && polities[rp.id], prior = parent && datedName(parent.houses || [], q.born), inherited = !!(prior && culture !== -1 && rulingCultureAtPol(parent, Math.min(q.born, parent.died === null ? q.born : parent.died)) !== -1 && libAt(parent, Math.min(q.born, parent.died === null ? q.born : parent.died)).id === libAt(q, q.born).id);
        const other = (old: any, pool: any) => { if (pool.length <= 1)
            return old && pool.includes(old) ? old : pool[0]; const i = pool.indexOf(old); return i < 0 ? pool[Math.floor(rnd() * pool.length)] : pool[(i + 1 + Math.floor(rnd() * (pool.length - 1))) % pool.length]; };
        let house = inherited ? prior[1] : S[Math.floor(rnd() * S.length)];
        const dynastyParent = dp && polities[dp.id];
        if (!rp && dynastyParent) { // 同一法统里近几朝用过的家族不再重复（不会出现第四个“阿契美尼德王朝”）
            const recent = new Set();
            let a = dynastyParent;
            for (let g = 0; a && g < 8; g++) {
                for (const hh of a.houses || [])
                    recent.add(hh[1]);
                const up = a.parents.find((x: any) => x.kind === 'dynasty');
                a = up ? polities[up.id] : null;
            }
            for (let t = 0; t < 12 && recent.has(house); t++)
                house = other(house, S);
            const prevHouse = dynastyParent.houses?.length ? dynastyParent.houses[dynastyParent.houses.length - 1][1] : null;
            if (prevHouse && house === prevHouse && S.length > 1)
                house = other(prevHouse, S);
        }
        if (culture === -1)
            house = '未详';
        const formatted = (name: string, x: any, c: number, year:number) => charterAtPol(q,year)?.key==='republic' ? '' : c === -1 ? '家族未详' : x.house.replace('{s}', name);
        q.houses.push([q.born, house, inherited ? prior[2] : formatted(house, X, culture,q.born), 0, undefined, inherited ? prior[5] : culture, inherited]);
        const Dy = q.dyn || [];
        for (let i = 0; i < Dy.length; i += 2) {
            const year = Dy[i], civ = cultureAt(year), x = CE.ext(libAt(q, year)), pool = x.people.surnames, recent = new Set(q.houses.slice(-3).map((v: any) => v[1]));
            let next = other(house, pool);
            for (let t = 0; t < 6 && recent.has(next); t++)
                next = other(house, pool);
            house = civ === -1 ? '未详' : next;
            q.houses.push([year, house, formatted(house, x, civ,year), Dy[i + 1], undefined, civ, false]);
        }
        q.house = house;
        q.houseName = q.houses[q.houses.length - 1][2];
    }
    function buildDynastyRulers(q: any, context: any) {
        const { CE, libAt, rnd, end, govKey, formAt, religions, regCount, firstOf, polities } = context;
        q.rulers = [];
        q.gov = [];
        if (end < q.born)
            return;
        const HS = q.houses;
        let hk = 0, house = HS[0][1];
        // 文化决定官署称谓，制度决定实权。改制、定居、改用异族官名均记入年表。
        const years=new Set<number>([q.born]);
        for(const row of q.rulingCulture)years.add(row[0]);
        if(q.settled!==undefined)years.add(q.settled);
        for(const rule of q.institutions??[])years.add(rule.year);
        for(const year of [...years].sort((a,b)=>a-b)){
            if(year<q.born||year>end)continue;
            const key=govKey(q,year), rule=charterAtPol(q,year), X=CE.ext(libAt(q,year));
            const known=rulingCultureAtPol(q,year)!==-1;
            const label=known?(X.gov.org?.[key]||key):'制度未详';
            const style=known?(context.governmentStyle?.(q,year,X)??X.gov.style):null;
            q.gov.push([G.HistoryDate.ceil(year),label,key,style,rule]);
        }
        const RKEY: any = { clan: 'king', rebel: 'rebel', theo: 'theo', republic: 'republic', vassal: 'vassal', nomad: 'nomad', chief: 'chief', city: 'city', central: 'king', feudal: 'king', empire: 'empire', king: 'king' };
        let y = q.born, idx = 0;
        if (!regCount.has(q.lin))
            regCount.set(q.lin, new Map());
        const RC = regCount.get(q.lin);
        while (y < end || idx === 0) {
            const year = Math.min(end, G.HistoryDate.ceil(y));
            while (hk + 1 < HS.length && year >= HS[hk + 1][0])
                house = HS[++hk][1];
            const k = govKey(q, year), rep = k === 'republic', civ = rulingCultureAtPol(q, year), lib = libAt(q, year), X = CE.ext(lib);
            // 已由人口模型排定的任期优先，未排定的选举或起义沿用制度任期。
            const term = context.terms?.get(year);
            let len = term ? term.until - y : rep ? 4 + rnd() * 8 : k === 'rebel' ? 15 + rnd() * 30 : 6 + rnd() * rnd() * 48;
            if (term) term.i = idx;
            if(!term)for(const change of q.institutions??[])
                if(change.year>year && (change.key==='republic')!==rep){
                    len=Math.min(len,change.year-y);
                    break;
                }
            // 若叛军转为正式政权，在转正之年开始正常继承。
            if (k === 'rebel' && q.rebelUntil > y && context.terms?.has(q.rebelUntil))
                len = Math.min(len, q.rebelUntil - y);
            if (hk + 1 < HS.length && y + len > HS[hk + 1][0])
                len = Math.max(1, HS[hk + 1][0] - y);
            if (!(len > 0) || !Number.isFinite(len))
                len = Math.max(1 / 12, end - y > 0 ? end - y : 1);
            let nm: any = CE.personName(lib, rnd, { surname: rep || k === 'rebel' ? undefined : house });
            if (X.regnal !== 'number')
                for (let t = 0; t < 6 && q.rulers.slice(-8).some((r: any) => r[1].endsWith(nm.given)); t++)
                    nm = CE.personName(lib, rnd, { surname: rep || k === 'rebel' ? undefined : house });
            let disp: any;
            if (civ === -1)
                disp = '姓名未详';
            else if (rep || k === 'rebel')
                disp = X.regnal === 'number' ? nm.given : nm.surname + nm.given;
            else if (X.regnal === 'number') {
                const nameKey = lib.id + ':' + nm.given, c = (RC.get(nameKey) || 0) + 1;
                RC.set(nameKey, c);
                disp = nm.given + (c >= 2 ? CE.NUM[Math.min(15, c)] : '');
                if (c === 1)
                    firstOf.set(q.lin + ':' + nameKey, [q.rulers, q.rulers.length]);
                else if (c === 2) {
                    const f0 = firstOf.get(q.lin + ':' + nameKey);
                    if (f0)
                        f0[0][f0[1]][1] += CE.NUM[1];
                }
            }
            else if (X.regnal === 'temple')
                disp = (CE.TEMPLE[idx] || '') + ' ' + nm.surname + nm.given;
            else
                disp = (X.family === 'japanese' && nm.surname !== '未详' ? nm.surname : '') + nm.given;
            const fm = formAt(q, year), title = k === 'theo' ? ((q.theoRel >= 0 && religions[q.theoRel] && religions[q.theoRel].clergy && religions[q.theoRel].clergy.ruler) || (civ === -1 ? '统治者' : X.ruler.king)) : civ === -1 ? '统治者' : (k === 'central' || k === 'feudal' || k === 'clan' || k === 'king' || k === 'empire' || (k === 'nomad' && fm === 'empire') ? (fm === 'empire' ? (k === 'nomad' && X.ruler.nomadEmpire ? X.ruler.nomadEmpire : X.ruler.empire) : X.ruler.king) : X.ruler[RKEY[k]]) || X.ruler.king;
            q.rulers.push([year, disp.trim(), title, hk, civ, civ === -1 ? '姓名未详' : nm.given]);
            y += len;
            idx++;
            if (idx > 2000 || (idx > 400 && !context.terms?.size))
                break;
        }
        if (q.died !== null && q.rulers.length > 1 && q.children.some((c: any) => c.kind === 'conquer')) {
            const L = q.rulers[q.rulers.length - 1], civ = L[4], X = CE.ext(libAt(q, L[0])), kind = govKey(q, L[0]);
            if (civ !== -1 && X.regnal === 'temple' && kind !== 'rebel' && kind !== 'republic') {
                // Only replace an actual temple title; later rulers may have no prefix.
                const temple = CE.TEMPLE.find((t: any) => L[1].startsWith(t + ' '));
                L[1] = '末帝 ' + (temple ? L[1].slice(temple.length + 1) : L[1]);
            }
        }
        rulerLives(q, polities || [], context.rnd, context.govKey, end, context.warAt, context.terms);
    }
    // 君主怎样上位、怎样结束：[6] 上位方式 [7] 即位年龄 [8] 结局 [9] 退位或被废后又活了几年。
    // 由世系推出：开国之君看建国方式；同一王朝里多半父死子继，偶有兄终弟及、叔侄相承、幼主即位；换王朝看是政变还是绝嗣入继；
    // 结局由下一位怎样上位反推（被篡、被废、禅让），末代之君看国家怎样终结；其余寿终或病逝，偶有遇刺、战殁、意外。
    function rulerLives(q: any, _polities: unknown, rnd: any, govKey: any, end: number, warAt: any, terms: any) {
        const R = q.rulers;
        if (!R || !R.length)
            return;
        const pk = (kind: any) => q.parents.find((x: any) => x.kind === kind), HS = q.houses || [];
        const nomad = (y: number) => govKey(q, y) === 'nomad' || govKey(q, y) === 'chief';
        const between = (a: number, b: number) => a + rnd() * (b - a);
        for (let i = 0; i < R.length; i++) {
            const r = R[i], y = r[0], prev = i ? R[i - 1] : null, k = govKey(q, y);
            let acc: any, age: any;
            if (i === 0) {
                if (q.rtype) {
                    acc = 'rebel';
                    age = between(24, 46);
                }
                else if (q.restoreOf !== undefined && q.restoreOf >= 0 && q.restoreYear !== undefined && q.restoreYear <= q.born + 1) {
                    acc = 'restore';
                    age = between(22, 45);
                }
                else if (q.colonialFrom !== undefined) {
                    acc = 'independence';
                    age = between(35, 58);
                }
                else if (pk('holyWar')) {
                    acc = 'holy';
                    age = between(40, 62);
                }
                else if (pk('dynasty')) {
                    const how = q.bornHow || 'dynasty';
                    acc = how === 'revolution' ? 'revolution' : 'usurp';
                    age = between(30, 55);
                }
                else if (pk('split') || pk('secede')) {
                    acc = 'secede';
                    age = between(26, 52);
                }
                else if (k==='republic'||charterAtPol(q,y)?.elective) {
                    acc = 'elect';
                    age = between(40, 62);
                }
                else {
                    acc = nomad(y) ? 'unite' : 'found';
                    age = between(24, 48);
                }
            }
            else if (k === 'republic'||charterAtPol(q,y)?.elective && k!=='nomad') {
                acc = 'elect';
                age = between(42, 66);
            }
            else if (k === 'theo') {
                acc = 'theo';
                age = between(45, 70);
            }
            else if (k === 'rebel') {
                acc = 'rebel2';
                age = between(25, 45);
            }
            else if (r[3] !== prev[3]) {
                const coup = HS[r[3]] && HS[r[3]][3] === 1;
                acc = coup ? 'coup' : rnd() < 0.5 ? 'inherit' : 'adopt';
                age = between(coup ? 28 : 16, coup ? 52 : 45);
            }
            else {
                const pEnd = prev[7] + (y - prev[0]), u = rnd(); // 先按常理定即位年龄（多在十八至四十岁，幼主约一成），再由与前任的年龄差推出亲属关系
                if (nomad(y) && u < 0.4) {
                    acc = rnd() < 0.55 ? 'kurultai' : 'brother';
                    age = acc === 'brother' ? Math.max(18, pEnd - between(2, 12)) : between(25, 46);
                }
                else if (pEnd < 34) { // 前任英年早逝：多半由兄弟或宗亲继位，只有少数由年幼的儿子继位
                    if (u < 0.5) {
                        acc = 'brother';
                        age = Math.max(14, pEnd - between(-6, 8));
                    }
                    else if (u < 0.75) {
                        acc = 'cousin';
                        age = between(16, 40);
                    }
                    else {
                        acc = 'regency';
                        age = Math.max(1, pEnd - between(18, 30));
                        if (age >= 15)
                            acc = 'son';
                    }
                }
                else if (u < 0.72) {
                    age = pEnd - between(18, 32);
                    acc = age < 15 ? 'regency' : rnd() < 0.82 ? 'son' : 'son2';
                    if (age < 1)
                        age = between(1, 5);
                } // 父死子继最常见；前任早逝则幼主即位
                else if (u < 0.86) {
                    acc = 'brother';
                    age = Math.max(16, pEnd - between(-4, 12));
                }
                else if (u < 0.92) {
                    acc = 'nephew';
                    age = pEnd - between(14, 30);
                    if (age < 15) {
                        acc = 'regency';
                        age = Math.max(2, age);
                    }
                }
                else if (u < 0.95) {
                    acc = 'grandson';
                    age = pEnd - between(38, 56);
                    if (age < 15) {
                        acc = 'regency';
                        age = Math.max(2, age);
                    }
                }
                else {
                    acc = 'cousin';
                    age = between(18, 45);
                }
            }
            r[6] = acc;
            const term = terms?.get(y);
            r[7] = term?.i === i ? term.age : Math.round(Math.max(1, Math.min(78, age)));
            if (term?.i === i) {
                r[10] = term.species;
                r[11] = term.rate;
            }
            r[8] = null;
            r[9] = 0;
        }
        // 结局：由下一位反推
        for (let i = 0; i < R.length; i++) {
            const r = R[i], nx = R[i + 1], len = (nx ? nx[0] : end) - r[0], ageEnd = r[7] + len;
            let fate: any, after = 0;
            if (!nx) {
                if (q.died === null)
                    fate = 'reigning';
                else {
                    const ch = q.children.map((x: any) => x.kind);
                    if (ch.includes('overthrow'))
                        fate = rnd() < 0.5 ? 'suicide' : 'killed';
                    else if (ch.includes('dynasty')) {
                        fate = rnd() < 0.55 ? 'abdicate' : 'deposed';
                        after = Math.round(between(1, 18));
                    }
                    else if (ch.includes('conquer')) {
                        fate = rnd() < 0.4 ? 'suicide' : 'captive';
                        after = fate === 'captive' ? Math.round(between(1, 15)) : 0;
                    }
                    else
                        fate = ageEnd > 58 ? 'old' : 'ill';
                }
            }
            else if (nx[6] === 'coup') {
                fate = rnd() < 0.55 ? 'deposed' : 'murdered';
                after = fate === 'deposed' ? Math.round(between(0, 16)) : 0;
            }
            else if (nx[6] === 'elect') {
                fate = 'term';
                after = Math.round(between(2, 24));
            }
            else if (nx[6] === 'theo' && ageEnd < 55) {
                fate = 'ill';
            }
            else {
                const u = rnd(), war = warAt ? warAt(q.id, nx[0]) : 1; // 战殁只发生在本国正在打仗的那一年；吃了败仗的那一年，君主更可能死在阵前
                fate = ageEnd < 16 ? 'young' : u < 0.05 ? 'murdered' : war === 2 && u < 0.35 ? 'battle' : u < 0.09 ? (war ? 'battle' : 'ill') : u < 0.12 ? 'accident' : u < 0.17 && ageEnd > 45 ? 'abdicate' : ageEnd > 62 ? 'old' : 'ill';
                if (fate === 'abdicate') {
                    after = Math.round(between(1, 12));
                    if (nx[6] === 'son' || nx[6] === 'son2')
                        nx[6] = 'abdicated';
                }
            }
            if (after && (nx ? nx[0] : end) + after > end)
                after = Math.max(0, Math.floor(end - (nx ? nx[0] : end)));
            r[8] = fate;
            r[9] = after;
        }
    }
    function alignCultureYear(original: any, refined: any, year: number, proposed: number) {
        let i = 0;
        for (let k = 1; k < original.length && original[k][0] <= year; k++)
            i = k;
        const lo = refined[i][0], hi = i + 1 < refined.length ? refined[i + 1][0] - 1 : Infinity;
        return Math.max(lo, Math.min(hi, proposed));
    }
    function historicalCores(heldRegions: any, coreLin: any, lin: any) { return [...heldRegions].filter((r: any) => coreLin[r] === lin); }
    // 故国必须在新政权建立前已亡，且不能是其后代；复国时必须实际占有其核心。
    function linkRestoration(polities: any, childId: any, targetId: any, year: number, owner: any, minShare: number) {
        const child = polities[childId], target = polities[targetId];
        if (!child || !target || child.id !== childId || target.id !== targetId || childId === targetId ||
            child.died !== null || child.born > year || child.restoreOf !== undefined || target.restored ||
            target.died === null || target.died >= child.born || target.born > target.died || !owner || !target.coreAtDeath || !target.coreAtDeath.length)
            return false;
        let regained = 0;
        for (const r of target.coreAtDeath)
            if (owner[r] === childId)
                regained++;
        if (regained < 1 || regained < minShare * target.coreAtDeath.length)
            return false;
        const pending = [targetId], seen = new Set();
        while (pending.length) {
            const id = pending.pop();
            if (id === childId)
                return false;
            if (seen.has(id))
                continue;
            seen.add(id);
            const state = polities[id];
            if (state)
                for (const parent of state.parents)
                    pending.push(parent.id);
        }
        target.restored = true;
        child.restoreOf = targetId;
        child.restoreYear = year;
        child.restoreRegions = target.coreAtDeath.filter((r: any) => owner[r] === childId);
        child.parents.push({ id: targetId, kind: 'restore' });
        target.children.push({ id: childId, kind: 'restore' });
        return true;
    }
    const SFV = [0, 0.15, 0.35, 0.7, 1, 1.3, 1.45, 1.8, 2.4]; // 各阶段的区块价值（相对人口）
    const REACH = [0, 60, 120, 260, 600, 1300, 1000, 2100, 3400]; // 各阶段首都的投送距离尺度（km）
    const CAP = [0, 0, 1, 2, 9, 34, 24, 46, 70];
    const SEA_KM = [0, 80, 150, 200, 300, 400, 500, 650, 900]; // 各阶段海上力量的航程尺度（km）                      // 各阶段的规模上限（区块数，按世界大小缩放）
    // 时代气质（按都城所处的发展阶段）：古典时代道路、驿传与常备军让大帝国得以维系，容易出现一统一方的大国；
    // 中世纪地方豪强坐大、封建割据，大国难以长久，凝聚力损耗更快、一乱就裂成许多诸侯；近代早期火器、官僚与财政重新集权，小国被兼并。
    // cap 规模上限、reach 投送距离、over 疆域过大之累、coh 每十年的凝聚力漂移、split 分裂与割据的倾向、frag 分裂时裂成几块、att 出兵的积极性
    // wild 向蛮荒（部族之地、无主之地）拓展之力、kin 统一同族邻邦之力、imp 天下帝国（见 imperialStep）的名额是否开放（1 古典帝国、0.5 封建时代偶有再造一统者）
    // 取各政权都城所处的阶段。同年可有城邦、王国、帝国与封建诸侯并存，时代倾向不预定各国的演变次序。
    const ERA = [null, null, null,
        { cap: 0.35, reach: 0.8, over: 1.4, coh: 0, split: 1, frag: 1, att: 0.9, wild: 1.7, kin: 1, imp: 0 }, // 城邦时代：一城一国，向蛮荒拓殖
        { cap: 1, reach: 1, over: 1, coh: 0, split: 1, frag: 1, att: 1.05, wild: 1.35, kin: 1.35, imp: 0 }, // 王国时代：统一诸城，建立王国
        { cap: 1.9, reach: 1.35, over: 0.5, coh: 0.004, split: 0.5, frag: 0.8, att: 1.25, wild: 1, kin: 1.2, imp: 1 }, // 古典时代：大一统帝国
        { cap: 0.55, reach: 0.75, over: 1.7, coh: -0.007, split: 1.7, frag: 1.6, att: 0.85, wild: 1, kin: 1, imp: 0.5 }, // 封建时代：帝国瓦解、诸侯割据
        { cap: 1.3, reach: 1.1, over: 0.75, coh: 0.004, split: 0.6, frag: 0.8, att: 1.1, wild: 1.1, kin: 1.45, imp: 0.8 }, // 前近代：诸侯整合，近代国家成形，几个大国称雄
        { cap: 1.4, reach: 1.15, over: 0.7, coh: 0.004, split: 0.6, frag: 0.8, att: 1.1, wild: 1.1, kin: 1.45, imp: 0.8 }];
    const eraOfPol = (cs: number) => ERA[cs <= 2 ? 4 : Math.min(8, cs)]; // 酋邦、部落联盟沿用王国时代的常数
    // 1.6.5：时代气质拉开差距（参照地球史：秦汉、罗马、孔雀式的古典大一统 ↔ 中世纪的封建割据 ↔ 近代早期的大国兼并），
    // 古典与近代更容易出现横跨一方的大国，封建时代更碎、更容易裂成诸侯；地图上一眼能看出“合”与“分”的年代
    const ERA2 = [null, null, null,
        { cap: 0.3, reach: 0.75, over: 1.6, coh: 0, split: 1, frag: 1, att: 0.85, wild: 1.6, kin: 0.9, imp: 0 },
        { cap: 1, reach: 1, over: 1, coh: 0, split: 1, frag: 1, att: 1.05, wild: 1.35, kin: 1.4, imp: 0 },
        { cap: 2.5, reach: 1.55, over: 0.38, coh: 0.006, split: 0.35, frag: 0.7, att: 1.35, wild: 1.1, kin: 1.35, imp: 1 },
        { cap: 0.55, reach: 0.72, over: 1.8, coh: -0.007, split: 1.8, frag: 1.65, att: 0.85, wild: 0.95, kin: 1.0, imp: 0.45 },
        { cap: 1.7, reach: 1.3, over: 0.6, coh: 0.005, split: 0.45, frag: 0.75, att: 1.2, wild: 1.15, kin: 1.65, imp: 0.85 },
        { cap: 1.9, reach: 1.35, over: 0.55, coh: 0.006, split: 0.4, frag: 0.7, att: 1.2, wild: 1.15, kin: 1.7, imp: 0.85 }];
    const REBEL_HOLD = 20, REBEL_MAX = 40; // 起义军据地二十年可割据成国；四十年仍无结果必散
    // 起义要有可反抗的朝廷：编户、赋役、官府。部落联盟、游牧部族、酋邦没有这些，诸部不满只是离散，不成“起义”；
    // 城邦一城一国、民众就在城下，多是僭主政变而少有民变；王国开始编户征役，古典帝国与封建王朝才是民变频发的年代。
    // REVOLT_K：各阶段（看都城）的起义倾向；REVOLT_GAP：同一国两次起义至少相隔的年数
    const REVOLT_K = [0, 0, 0, 0.05, 0.25, 0.6, 0.6, 0.5, 0.4], REVOLT_GAP = [0, 0, 0, 200, 120, 80, 80, 80, 80];
    const clampPol = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
    // 人数的说法：编年史里的死者、户口
    const fmtHeadPol = (n: number) => n >= 1e8 ? (n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, '') + ' 亿' : n >= 1e6 ? Math.round(n / 1e4) + ' 万' : n >= 1e4 ? (n / 1e4).toFixed(1).replace(/\.0$/, '') + ' 万' : n >= 1000 ? Math.round(n / 1000) + ' 千' : Math.max(1, Math.round(n / 100)) * 100 + ' 人';
    const toll = (n: number, w: string = '死者') => n >= 1000 ? `，${w}约 ${fmtHeadPol(n)}` : '';
    function mulberry32Pol(a: number): () => number { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
