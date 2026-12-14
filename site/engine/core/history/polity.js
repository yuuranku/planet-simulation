/* 政权推演（第三阶段）：在区块图上逐十年推演国家的兴起、争霸、统一、分裂、改朝换代、复国与外族入主，
 * 最后一段把推演结果对账到现在的国家（最后一年的疆域严格等于现在）。首都与战争反过来影响城市人口。
 *  - 国力 = 领土上各区块的人口 × 发展阶段，乘以凝聚力；投送到目标区块时随离首都的距离衰减（距离尺度随时代变大）；
 *  - 每个时代有规模上限（城邦 1–2 块、王国十来块、帝国几十块）；超出上限、统治异族、王朝老去都会消磨凝聚力；
 *  - 凝聚力耗尽：大国分裂（分出去的国家对母国故土持有法统宣称），小国改朝换代；
 *  - 王朝周期：每个王朝自有“天命”长度（中位约 165 年），过半后凝聚力日衰；国祚过久的“换家族不换国号”之国终会改立国号；
 *  - 统治满 150 年的区块成为该国统（lineage）的核心；夺回已亡之国大部分核心且同文明 → 复国；
 *  - 法统随土地：据有已绝国统的大半核心并定都其中者承继其法统（秦汉魏晋、法兰克诸朝、历代哈里发）；“新朝换国号”的文化改朝即换国号；
 *  - 两军合计不足千人不成战事；起义二三十年内必见分晓；飞地、小岛小国、荒地残国会被邻国收编或自然消亡；
 *  - 游牧政权攻下农耕大国的都城 → 外族入主，整国易主；
 *  - 终局对账：按重叠找每个现存国家的前身（继承者），没有前身的在晚期独立或兴起；各区块按离继承者核心由近到远依次易手。
 * 事件先记下参与者，等全部推演完、沿世系起好名字后再生成文字。 */
(function (G) {
    'use strict';
    const TICK = 10;
    const THEOCRACY_TYPE = { monotheist: 1.5, dualist: 1.3, dharmic: 1.2, polytheist: 1, ancestral: 0.6, shamanic: 0.6, philosophy: 0.3 };
    function theocracyProbability(religion, style) {
        return Math.min(1, 0.03 * (THEOCRACY_TYPE[religion.type] || 1) * (style === 'temple' ? 2 : 1) * G.HumanRules.multiplier(G.HumanRules.effects(religion).theocracyChance));
    }
    function attemptTheocracy(polity, faith, religion, year, style, roll) {
        if (roll >= theocracyProbability(religion, style))
            return false;
        polity.theo = year;
        polity.theoRel = faith;
        return true;
    }
    const rulingCultureAt = (q, y) => q.settled !== undefined && q.settledCiv !== undefined && q.settledCiv !== -1 && y >= q.settled ? q.settledCiv : q.civ;
    function cultureRollbackLimit(history, year, culture) {
        let current = -1, since = -Infinity;
        for (let i = 0; i < history.length && history[i] <= year; i += 2) {
            since = history[i];
            current = history[i + 1];
        }
        return current === culture && Number.isFinite(since) ? Math.max(0, year - since) : null;
    }
    function datedName(names, year) { let value = null; for (const entry of names) {
        if (entry[0] > year)
            break;
        value = entry;
    } return value; }
    function drawRulingName(lib, kind, used, rnd) {
        if (lib.unnamed)
            return kind === 'state' ? '未命名政权' : kind === 'city' ? '未命名城邑' : '未命名地区';
        const key = kind === 'state' ? 'states' : kind === 'city' ? 'cities' : 'provinces';
        for (const name of (lib.n && lib.n[key]) || [])
            if (name && !used.has(name)) {
                used.add(name);
                return name;
            }
        const source = kind === 'state' && lib.c && Array.isArray(lib.c.prefixes) ? { ...lib, c: { ...lib.c, prefixes: lib.c.prefixes.filter(x => !x.startsWith('后')) } } : lib;
        return G.NameGen.make(source, kind, used, rnd);
    }
    function advancePlaceName(state, year, civ, owner, firstKind, libKeyOf, draw) {
        const key = libKeyOf(civ);
        if (state.names.length && state.key === key)
            return;
        const name = draw(civ);
        state.names.push([year, name, state.names.length ? 'alien' : firstKind, owner]);
        state.key = key;
    }
    function splitStateName(child, parent, libKeyOf, cx, cy, width, used) {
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
    function inheritedStateName(q, polities, year, libKeyOf, cx, cy, width, used, restoration, keepDynasty) {
        const pa = restoration ? q.parents.find(x => x.kind === 'restore' && q.restoreYear !== undefined && year >= q.restoreYear) : q.parents.find(x => x.kind === 'dynasty' && keepDynasty !== false) || q.parents.find(x => x.kind === 'restore' && q.restoreYear !== undefined && year >= q.restoreYear) || q.parents.find(x => x.kind === 'split' || x.kind === 'secede');
        if (!pa || !polities[pa.id])
            return null;
        const A = polities[pa.id], prev = datedName(A.names, year), prior = rulingCultureAt(A, Math.min(year, A.died === null ? year : A.died)), civ = rulingCultureAt(q, year);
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
    function buildDynastyHouses(q, polities, libAt, rnd, CE) {
        q.houses = [];
        const cultureAt = y => rulingCultureAt(q, y), culture = cultureAt(q.born), X = CE.ext(libAt(q, q.born));
        const S = X.people.surnames, rp = q.parents.find(x => x.kind === 'restore' && q.restoreYear !== undefined && q.restoreYear <= q.born), dp = q.parents.find(x => x.kind === 'dynasty');
        const parent = rp && polities[rp.id], prior = parent && datedName(parent.houses || [], q.born), inherited = !!(prior && culture !== -1 && rulingCultureAt(parent, Math.min(q.born, parent.died === null ? q.born : parent.died)) !== -1 && libAt(parent, Math.min(q.born, parent.died === null ? q.born : parent.died)).id === libAt(q, q.born).id);
        const other = (old, pool) => { if (pool.length <= 1)
            return old && pool.includes(old) ? old : pool[0]; const i = pool.indexOf(old); return i < 0 ? pool[Math.floor(rnd() * pool.length)] : pool[(i + 1 + Math.floor(rnd() * (pool.length - 1))) % pool.length]; };
        let house = inherited ? prior[1] : S[Math.floor(rnd() * S.length)];
        const dynastyParent = dp && polities[dp.id], dynastyPrior = dynastyParent && datedName(dynastyParent.houses || [], q.born);
        if (!rp && dynastyParent) { // 同一法统里近几朝用过的家族不再重复（不会出现第四个“阿契美尼德王朝”）
            const recent = new Set();
            let a = dynastyParent;
            for (let g = 0; a && g < 8; g++) {
                for (const hh of a.houses || [])
                    recent.add(hh[1]);
                const up = a.parents.find(x => x.kind === 'dynasty');
                a = up ? polities[up.id] : null;
            }
            for (let t = 0; t < 12 && recent.has(house); t++)
                house = other(house, S);
        }
        if (culture === -1)
            house = '未详';
        const formatted = (name, x, c) => q.republic ? '' : c === -1 ? '家族未详' : x.house.replace('{s}', name);
        q.houses.push([q.born, house, inherited ? prior[2] : formatted(house, X, culture), 0, undefined, inherited ? prior[5] : culture, inherited]);
        const Dy = q.dyn || [];
        for (let i = 0; i < Dy.length; i += 2) {
            const year = Dy[i], civ = cultureAt(year), x = CE.ext(libAt(q, year)), pool = x.people.surnames, recent = new Set(q.houses.slice(-3).map(v => v[1]));
            let next = other(house, pool);
            for (let t = 0; t < 6 && recent.has(next); t++)
                next = other(house, pool);
            house = civ === -1 ? '未详' : next;
            q.houses.push([year, house, formatted(house, x, civ), Dy[i + 1], undefined, civ, false]);
        }
        q.house = house;
        q.houseName = q.houses[q.houses.length - 1][2];
    }
    function buildDynastyRulers(q, context) {
        const { CE, libAt, rnd, end, govKey, formAt, religions, regCount, firstOf, polities } = context;
        q.rulers = [];
        q.gov = [];
        if (end < q.born)
            return;
        const HS = q.houses;
        let hk = 0, house = HS[0][1];
        const years = new Set(q.rulingCulture.map(x => x[0]).filter(y => y >= q.born && y <= end));
        if (q.settled !== undefined && q.settled >= q.born && q.settled <= end)
            years.add(q.settled);
        for (let y = q.born; y <= end; y += 20)
            years.add(y);
        let last = '';
        for (const year of [...years].sort((a, b) => a - b)) {
            const k = govKey(q, year), civ = rulingCultureAt(q, year), X = CE.ext(libAt(q, year));
            const label = civ === -1 ? '制度未详' : (X.gov.org && X.gov.org[k]) || k, style = civ === -1 ? null : context.governmentStyle ? context.governmentStyle(q, year, X) : X.gov.style, marker = JSON.stringify([k, label, style]);
            if (marker !== last) {
                q.gov.push([G.HistoryDate.ceil(year), label, k, style]);
                last = marker;
            }
        }
        const RKEY = { clan: 'king', rebel: 'rebel', theo: 'theo', republic: 'republic', vassal: 'vassal', nomad: 'nomad', chief: 'chief', city: 'city', central: 'king', feudal: 'king', empire: 'empire', king: 'king' };
        let y = q.born, idx = 0;
        if (!regCount.has(q.lin))
            regCount.set(q.lin, new Map());
        const RC = regCount.get(q.lin);
        while (y < end || idx === 0) {
            const year = Math.min(end, G.HistoryDate.ceil(y));
            while (hk + 1 < HS.length && year >= HS[hk + 1][0])
                house = HS[++hk][1];
            const k = govKey(q, year), rep = k === 'republic', civ = rulingCultureAt(q, year), lib = libAt(q, year), X = CE.ext(lib);
            const term = !rep && k !== 'rebel' && context.terms?.get(year);
            let len = term ? term.until - y : rep ? 4 + rnd() * 8 : k === 'rebel' ? 15 + rnd() * 30 : 6 + rnd() * rnd() * 48;
            if (term) term.i = idx;
            // 若叛军转为正式政权，在转正之年开始正常继承。
            if (k === 'rebel' && q.rebelUntil > y && context.terms?.has(q.rebelUntil))
                len = Math.min(len, q.rebelUntil - y);
            if (hk + 1 < HS.length && y + len > HS[hk + 1][0])
                len = Math.max(1, HS[hk + 1][0] - y);
            let nm = CE.personName(lib, rnd, { surname: rep || k === 'rebel' ? undefined : house });
            if (X.regnal !== 'number')
                for (let t = 0; t < 6 && q.rulers.slice(-8).some(r => r[1].endsWith(nm.given)); t++)
                    nm = CE.personName(lib, rnd, { surname: rep || k === 'rebel' ? undefined : house });
            let disp;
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
            if (idx > 400 && !context.terms?.size)
                break;
        }
        if (q.died !== null && q.rulers.length > 1 && q.children.some(c => c.kind === 'conquer')) {
            const L = q.rulers[q.rulers.length - 1], civ = L[4], X = CE.ext(libAt(q, L[0])), kind = govKey(q, L[0]);
            if (civ !== -1 && X.regnal === 'temple' && kind !== 'rebel' && kind !== 'republic') {
                // Only replace an actual temple title; later rulers may have no prefix.
                const temple = CE.TEMPLE.find(t => L[1].startsWith(t + ' '));
                L[1] = '末帝 ' + (temple ? L[1].slice(temple.length + 1) : L[1]);
            }
        }
        rulerLives(q, polities || [], context.rnd, context.govKey, end, context.warAt, context.terms);
    }
    // 君主怎样上位、怎样结束：[6] 上位方式 [7] 即位年龄 [8] 结局 [9] 退位或被废后又活了几年。
    // 由世系推出：开国之君看建国方式；同一王朝里多半父死子继，偶有兄终弟及、叔侄相承、幼主即位；换王朝看是政变还是绝嗣入继；
    // 结局由下一位怎样上位反推（被篡、被废、禅让），末代之君看国家怎样终结；其余寿终或病逝，偶有遇刺、战殁、意外。
    function rulerLives(q, polities, rnd, govKey, end, warAt, terms) {
        const R = q.rulers;
        if (!R || !R.length)
            return;
        const pk = kind => q.parents.find(x => x.kind === kind), HS = q.houses || [];
        const nomad = y => govKey(q, y) === 'nomad' || govKey(q, y) === 'chief';
        const between = (a, b) => a + rnd() * (b - a);
        for (let i = 0; i < R.length; i++) {
            const r = R[i], y = r[0], prev = i ? R[i - 1] : null, k = govKey(q, y);
            let acc, age;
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
                    acc = how === 'coup' ? 'coup' : how === 'revolution' ? 'revolution' : 'usurp';
                    age = between(30, 55);
                }
                else if (pk('split') || pk('secede')) {
                    acc = 'secede';
                    age = between(26, 52);
                }
                else if (q.republic) {
                    acc = 'elect';
                    age = between(40, 62);
                }
                else {
                    acc = nomad(y) ? 'unite' : 'found';
                    age = between(24, 48);
                }
            }
            else if (k === 'republic') {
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
            let fate, after = 0;
            if (!nx) {
                if (q.died === null)
                    fate = 'reigning';
                else {
                    const ch = q.children.map(x => x.kind);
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
    function alignCultureYear(original, refined, year, proposed) {
        let i = 0;
        for (let k = 1; k < original.length && original[k][0] <= year; k++)
            i = k;
        const lo = refined[i][0], hi = i + 1 < refined.length ? refined[i + 1][0] - 1 : Infinity;
        return Math.max(lo, Math.min(hi, proposed));
    }
    function historicalCores(heldRegions, coreLin, lin) { return [...heldRegions].filter(r => coreLin[r] === lin); }
    // 故国必须在新政权建立前已亡，且不能是其后代；复国时必须实际占有其核心。
    function linkRestoration(polities, childId, targetId, year, owner, minShare) {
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
        child.restoreRegions = target.coreAtDeath.filter(r => owner[r] === childId);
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
    // 时代不按年份划定：每个政权看自己都城所处的阶段，同一年里城邦、王国、帝国、封建诸侯可以并存；各阶段的气质叠起来，就是“城邦兴起、拓殖蛮荒 →
    // 王国统一诸城 → 三四个古典帝国并立 → 帝国从内部瓦解为封建诸侯 → 诸侯重新整合为近代国家”的循环，其间分久必合、合久必分
    const ERA = [null, null, null,
        { cap: 0.35, reach: 0.8, over: 1.4, coh: 0, split: 1, frag: 1, att: 0.9, wild: 1.7, kin: 1, imp: 0 }, // 城邦时代：一城一国，向蛮荒拓殖
        { cap: 1, reach: 1, over: 1, coh: 0, split: 1, frag: 1, att: 1.05, wild: 1.35, kin: 1.35, imp: 0 }, // 王国时代：统一诸城，建立王国
        { cap: 1.9, reach: 1.35, over: 0.5, coh: 0.004, split: 0.5, frag: 0.8, att: 1.25, wild: 1, kin: 1.2, imp: 1 }, // 古典时代：大一统帝国
        { cap: 0.55, reach: 0.75, over: 1.7, coh: -0.007, split: 1.7, frag: 1.6, att: 0.85, wild: 1, kin: 1, imp: 0.5 }, // 封建时代：帝国瓦解、诸侯割据
        { cap: 1.3, reach: 1.1, over: 0.75, coh: 0.004, split: 0.6, frag: 0.8, att: 1.1, wild: 1.1, kin: 1.45, imp: 0.8 }, // 前近代：诸侯整合，近代国家成形，几个大国称雄
        { cap: 1.4, reach: 1.15, over: 0.7, coh: 0.004, split: 0.6, frag: 0.8, att: 1.1, wild: 1.1, kin: 1.45, imp: 0.8 }];
    const eraOf = cs => ERA[cs <= 2 ? 4 : Math.min(8, cs)]; // 酋邦、部落联盟沿用王国时代的常数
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
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    // 人数的说法：编年史里的死者、户口
    const fmtHead = n => n >= 1e8 ? (n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, '') + ' 亿' : n >= 1e6 ? Math.round(n / 1e4) + ' 万' : n >= 1e4 ? (n / 1e4).toFixed(1).replace(/\.0$/, '') + ' 万' : n >= 1000 ? Math.round(n / 1000) + ' 千' : Math.max(1, Math.round(n / 100)) * 100 + ' 人';
    const toll = (n, w = '死者') => n >= 1000 ? `，${w}约 ${fmtHead(n)}` : '';
    function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function run(h, R, D, C, opt) {
        const { NN, E, Y } = D, nR = R.nR, rnd = mulberry32((h.seed | 0) + 7777);
        const v2 = h.histV >= 2, ERA_T = v2 ? ERA2 : ERA;
        const eraOf = cs => ERA_T[cs <= 2 ? 4 : Math.min(8, cs)];
        const scale = clamp(nR / 1400, 0.6, 3);
        const targetCountries = opt.targetCountries;
        if (!Number.isInteger(targetCountries) || targetCountries < 1)
            throw new Error('国家数量目标无效');
        // 游牧、部落与落后政体占多少土地不再由问卷指定：草原、边疆（人烟稀少、交通不便、土地贫瘠）与到现在仍停在部落阶段的地方，由地理决定
        let inhabitableRegions = 0, inhabitedArea = 0, looseRegions = 0;
        for (let r = 1; r <= nR; r++)
            if (R.weight[r] > 0) {
                inhabitableRegions++;
                if (R.pasture[r] >= 0.45 || R.frontier[r] >= 0.5 || D.finalStage[r] <= 2 || R.civ[r] < 0 || D.civArr[r] > E)
                    looseRegions++;
            }
        const looseShare = inhabitableRegions ? looseRegions / inhabitableRegions : 0;
        // 第 22 题：国家总数（targetCountries，含松散政体）里游牧、部落与落后政体所占的比例；它们的土地份额大致同此
        const nomadShare = clamp(Number.isFinite(opt.nomadShare) ? opt.nomadShare : 0.25, 0, 0.6);
        const targetTribal = clamp(Number.isFinite(opt.targetTribal) ? opt.targetTribal : nomadShare, 0.03, 0.6);
        for (let i = 0; i < h.N; i++)
            if (R.regionOf[i] > 0 && h.weight[i] > 0)
                inhabitedArea += h.area[Math.floor(i / h.W)];
        const solidCountries = Math.max(1, targetCountries * (1 - nomadShare)); // 其中成形的定居国家
        const regionsPerCountry = inhabitableRegions * (1 - targetTribal) / solidCountries;
        const geographicScale = clamp(Math.sqrt(inhabitedArea * (1 - targetTribal) / solidCountries / 1200000), 0.8, 2.5);
        // 目标是近似数量；每个世界从较窄范围中确定稳定的规模，历史继续自然演化。
        const countryVariation = Math.min(8, Math.floor(targetCountries / 10));
        const totalLimit = Math.max(1, targetCountries + Math.floor(mulberry32((h.seed | 0) + 48107)() * (countryVariation + 1)));
        // 历史推演本身不按国家数量设限：城邦林立、诸侯割据、部落联盟此起彼伏都顺其自然（FREE_CAP 只是运算上的安全上限，正常推演碰不到）。
        // 只有最后的“收束期”（约末尾一成多的年代）才把国家数量沿一条平滑曲线引向目标（含松散政体），手段都是史书里有的事：
        // 撤藩、联姻承袭、归并、渡海兼并、吞并部落；国家太少时大国分裂——见 convergeStep
        const FREE_CAP = Math.max(Math.round(totalLimit * 2.5), totalLimit + 40);
        let curY = 0, convStart = Infinity, convFrom = -1;
        const convCurve = (from, goal, y) => { const t = clamp((y - convStart) / Math.max(TICK, E - convStart), 0, 1), u = t * t * (3 - 2 * t); return from + (goal - from) * u; };
        // 国家总数（含松散政体）向所选数量收拢：两本账——成形的国家向“总数减去松散政体”收拢，松散政体向第 22 题的份额收拢。
        // 地理上结不成那么多松散政体时（草原、边疆不够），差额由成形的国家补上，总数仍是所选的数量
        let fadedFrom = -1, fadedLive = 0;
        const fadedGoalAt = y => y < convStart || fadedFrom < 0 ? Infinity : convCurve(fadedFrom, fadedGoal, y);
        const targetAt = y => y < convStart || convFrom < 0 ? FREE_CAP : convCurve(convFrom, totalLimit - Math.min(fadedGoal, fadedLive), y);
        const center = R.center;
        // 区块中心的三维单位向量：两点间距离用弦长近似（比格距函数快得多）
        const UX = new Float64Array(nR + 1), UY = new Float64Array(nR + 1), UZ = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            const lon = R.cx[r] / (2 * h.W) * 2 * Math.PI, lat = (0.5 - R.cy[r] / (2 * h.H)) * Math.PI;
            UX[r] = Math.cos(lat) * Math.cos(lon);
            UY[r] = Math.cos(lat) * Math.sin(lon);
            UZ[r] = Math.sin(lat);
        }
        const kmBetween = (a, b) => { const dx = UX[a] - UX[b], dy = UY[a] - UY[b], dz = UZ[a] - UZ[b]; return Math.sqrt(dx * dx + dy * dy + dz * dz) * h.R; };
        const stageAt = (r, y) => { let s = 0; for (let k = 1; k <= 8; k++)
            if (Y[k * NN + r] <= y)
                s = k;
            else
                break; return s; };
        const cultAt = (r, y) => { const a = D.ancientOf[r]; if (a >= 0 && y < D.ancientEnd[r])
            return -2 - a; if (R.civ[r] >= 0 && y >= D.civArr[r])
            return R.civ[r]; return -1; };
        // 游牧部族主要迁入适合放牧的草原；进入农耕区、荒漠绿洲的多是统治者而非整个部族，那里的人多半保持原有文明
        // 定居后沿用的文明：优先所在地的农耕文明（原住民的称号与官制），都没有才沿用本族
        const settleCivOf = (r, own) => { const c = cult[r]; return c !== -1 && c !== undefined && typeOfCult(c) !== 'pastoral' ? c : own; };
        const rndN = mulberry32((h.seed | 0) + 9191); // 独立随机流：建国时的游牧倾向
        // 王朝周期：每个王朝（新朝或新家族）自有一个“天命”长度，过半以后弊政丛生、凝聚力日衰。
        // 中位约 165 年，十之八九在 80–300 年之间，极少超过四百年（秦 15 年、隋 37 年，唐 289 年、明 276 年；卡佩 341 年、瓦卢瓦 261 年）。
        const rndMandate = mulberry32((h.seed | 0) + 60607), rndX = mulberry32((h.seed | 0) + 70717); // rndX：飞地与小岛
        const drawMandate = () => { const u = Math.max(1e-9, rndMandate()), v = rndMandate(), g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); return clamp(165 * Math.exp(0.42 * g), 45, 430); };
        const dynWear = (q, age) => { const M = q.mandate || 165, x = (age - 0.5 * M) / (0.5 * M); return x > 0 ? 0.2 * x : 0; }; // 过了天命的一半，每十年的损耗线性增大；到天命之年约每十年 -0.2
        const economyPrior = 0.65 + 1.4 * nomadShare;
        const forestCommunity = r => R.woodland[r] * (1 - 0.3 * Math.min(1, R.riverCells[r] * 4));
        // A herding confederation depends on both people and the land they range over.
        function frontierGovernment(regions, stages) {
            let population = 0, land = 0, populatedPasture = 0, grazingLand = 0, forestLand = 0, stage = 0;
            for (const r of regions) {
                const w = R.weight[r], a = R.area[r];
                population += w;
                land += a;
                populatedPasture += w * R.pasture[r];
                grazingLand += a * R.pasture[r];
                forestLand += a * forestCommunity(r);
                stage = Math.max(stage, stages[r]);
            }
            const pasture = 0.55 * grazingLand / land + 0.45 * (population ? populatedPasture / population : grazingLand / land);
            return pasture >= 0.43 ? 'nomadic' : forestLand / land > 0.45 || stage >= 2 ? 'tribal' : 'primitive';
        }
        const pastureFit0 = r => clamp((R.pasture[r] - 0.3) / 0.5, 0, 1);
        const nomadAt = (q, y) => !!q.nomad && !(q.settled !== undefined && (y === undefined || y >= q.settled));
        // 松散政体（部落联盟、游牧部族、落后诸部）：looseUntil 起出现城邑、诸部归一，成为有都城的国家（同一政权，国统延续）
        const looseAt = (q, y) => q.loose && !(q.looseUntil !== undefined && q.looseUntil !== null && (y === undefined || y >= q.looseUntil)) ? q.loose : null;
        const pastureFit = r => clamp((R.pasture[r] - 0.12) / 0.43, 0.3, 1);
        // 草原：适合放牧的区块。前近代的农耕国家难以实控草原——深入草原补给难、牧民随畜迁徙不服编户，多以羁縻、册封为藩属；火器与常备军普及后才能直辖
        const isSteppe = r => R.pasture[r] >= 0.45;
        const civOfNew = r => cult[r]; // 本地建国只承认当年实际形成的文明；无文明居民保持无主部族。
        const civilized = c => Number.isInteger(c) && (c >= 0 ? !!h.civLib[c] : c <= -2 && !!D.ancient[-2 - c]?.libObj);
        const styleCache = new Map(); // 文化库的政府组织风格：官僚 / 封建 / 部族 / 商贸 / 神庙
        const succCache = new Map(); // 改朝换代的方式：house 国号不变、只换王朝（西方：安茹 → 金雀花 → 都铎；拜占庭历代王朝）；state 新朝换国号（汉 → 唐）
        function succOf(cu) { if (succCache.has(cu))
            return succCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const s = lib && G.CultureExt ? (G.CultureExt.ext(lib).succession || 'state') : 'state'; succCache.set(cu, s); return s; }
        function styleOf(cu) { if (styleCache.has(cu))
            return styleCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const st = lib && G.CultureExt ? G.CultureExt.ext(lib).gov.style : 'feudal'; styleCache.set(cu, st); return st; }
        const typeOfCult = cu => cu >= 0 ? D.civType[cu] : cu <= -2 ? D.ancient[-2 - cu].type : 'tribal';
        // 政权的统治方式看它统治的土地，不看出身：游牧部族入主农耕之地定居后，沿用当地的官制，没有可依的就行封建（匈牙利人、北魏、沙陀诸朝）
        const polStyle = q => { if (q.settled === undefined || typeOfCult(q.civ) !== 'pastoral')
            return styleOf(q.civ); const s = q.settledCiv; return s !== undefined && s !== -1 && typeOfCult(s) !== 'pastoral' ? styleOf(s) : 'feudal'; };
        let wsum = 0;
        for (let r = 1; r <= nR; r++)
            wsum += R.weight[r];
        const wmean = wsum / nR || 1;
        // 城市（含古城）按区块
        const cityIn = Array.from({ length: nR + 1 }, () => []);
        C.cities.forEach((c, i) => { if (c.r && !c.fort)
            cityIn[c.r].push(i); });
        const nT = C.popN, popAt = (i, y) => { const t = y / C.popStep, j = Math.min(nT - 2, Math.max(0, Math.floor(t))), f = Math.min(1, t - j); return C.pop[i * nT + j] * (1 - f) + C.pop[i * nT + j + 1] * f; };
        const alive = (c, y) => y >= c.founded && !(c.ruined && y >= c.ruined);
        const bigCity = (r, y) => { let b = -1, bp = 0; for (const i of cityIn[r]) {
            const c = C.cities[i];
            if (!alive(c, y))
                continue;
            const p = popAt(i, y);
            if (p > bp) {
                bp = p;
                b = i;
            }
        } return b; };
        const P = []; // 政权（前置声明供重大工程因果核绑定）
        const worksSim = G.HistoryWorksSim ? G.HistoryWorksSim.create({ h, R, D, C, P, opt }) : null;
        const administration = G.HistoryAdministration.create({ h, R, D, C, admin: Object.assign({}, opt.admin, { response: opt.admin.response * geographicScale }), workEdgeSpeed: worksSim && worksSim.enabled ? worksSim.edgeSpeed : null });
        const routesAtSea=G.HumanEconomy.harborRoutes(h,C,opt.admin.sea);
        const tradingPorts=G.HistoryAdministration.tradingPorts(h,C);
        let terminalCityPopulation = null;
        const seatPopulation = (i, y) => y === E && terminalCityPopulation ? terminalCityPopulation[C.cities[i].idx] || 0 : popAt(i, y);
        const seatCity = (r, y) => administration.city(r, y, seatPopulation), seatRegion = (regs, y, preferred = -1) => administration.seat(regs, y, seatPopulation, preferred);
        const regionPop = (r, y) => { let s = 0; for (const i of cityIn[r])
            if (alive(C.cities[i], y))
                s += popAt(i, y); return s; };
        const eSea = new Uint8Array(R.nbr.length), eRough = new Float32Array(R.nbr.length);
        for (let k = 0; k < R.nbr.length; k++) {
            const ed = R.edges[R.eid[k]];
            eSea[k] = ed.sea ? 1 : 0;
            eRough[k] = Math.min(4, ed.rough || 0);
        }
        const neighbors = (r, fn) => { for (let k = R.off[r]; k < R.off[r + 1]; k++)
            fn(R.nbr[k], R.edges[R.eid[k]]); };
        // 地形起伏度 rug（0 平原 … 1 崇山峻岭）：区块内的坡度与出入的陆路有多崎岖，按全世界可居区块排位。
        // 平原上道路四通、无险可守，一国容易统一一方并向四周辐射；山地关隘林立、各据一谷，容易分裂、分封，小邦与附庸林立（神圣罗马帝国、山地诸邦）
        const rug = new Float64Array(nR + 1);
        {
            const raw = new Float64Array(nR + 1), ord = [];
            for (let r = 1; r <= nR; r++) {
                let s0 = 0, n0 = 0;
                for (let k = R.off[r]; k < R.off[r + 1]; k++)
                    if (!eSea[k]) {
                        s0 += eRough[k];
                        n0++;
                    }
                raw[r] = (R.slope[r] || 0) * 20 + (n0 ? s0 / n0 : 0);
                if (R.weight[r] > 0)
                    ord.push(r);
            }
            ord.sort((a, b) => raw[a] - raw[b] || a - b);
            ord.forEach((r, i) => rug[r] = ord.length > 1 ? i / (ord.length - 1) : 0.5);
            for (let r = 1; r <= nR; r++)
                if (!(R.weight[r] > 0))
                    rug[r] = 0.5;
        }
        // ---------- 状态 ----------
        // 起义军是军事控制方，独立之前仍计入其反叛的国家。
        const activeCountryActors = new Map();
        function trackCountry(q, delta) {
            const id = q.rebel ? q.target : q.id, count = (activeCountryActors.get(id) || 0) + delta;
            if (count < 0)
                throw new Error('国家与起义军计数不一致');
            if (count)
                activeCountryActors.set(id, count);
            else
                activeCountryActors.delete(id);
        }
        // 松散政体：游牧、部落、落后政体与都城仍在酋邦阶段的政权（地图上由都城向外渐淡、不画硬国界的那些），按第 22 题的份额（fadedGoal）单独记账。判定与 apply.js 的渐变规则一致（都城阶段 ≤ 2 或松散政体；城邦、王国都算成形的国家）
        const faded = q => !q.rebel && (!!looseAt(q, curY) || (nomadAt(q, curY) && !q.republic && q.theo === undefined) || (sg[q.cap] || 0) <= 2);
        const solidN = () => { let n = 0; for (const id of activeCountryActors.keys())
            if (!faded(P[id]) && !isNW(P[id].cap))
                n++; return n; }; // 新大陆的政权不占名额
        const ALL_CAP = FREE_CAP + totalLimit; // 全部政权（含松散政体）的运算安全上限
        // 名额：收束期以前几乎不设限；收束期里新立国家（城邦、教国、起义建国、分裂）只在低于当年的收束曲线时才有余额
        const countrySlots = () => Math.max(0, Math.min(Math.floor(targetAt(curY)) - solidN(), ALL_CAP - activeCountryActors.size));
        // 无主之地上新立城邦、结成部落联盟：收束期以前不受任何上限约束（土地成熟了就有政权，不会空着等到最后才“补”上）
        const foundSlots = () => curY < convStart ? Infinity : countrySlots();
        const splitSlots = () => Math.max(0, Math.min(Math.floor(targetAt(curY) * (curY < convStart ? 1 : 1.03)) - solidN(), ALL_CAP - activeCountryActors.size));
        const overfull = () => solidN() > targetAt(curY);
        const consolidate = () => curY < convStart || overfull(); // 收束期里国家已不多于目标：整合放缓，免得国家越并越少
        const owner = new Int32Array(nR + 1).fill(-1);
        const linOwnSince = new Float64Array(nR + 1), coreLin = new Int32Array(nR + 1).fill(-1);
        const log = []; // [region, year, owner]
        const events = []; // 先记参与者，后生成文字
        const sacks = []; // [city, year, severity]
        let linSeq = 0;
        const ev = (year, kind, o) => events.push(Object.assign({ year: G.HistoryDate.ceil(year), kind }, o));
        // ---------- 省份：以“现在的省”为积木（区块不跨现在的省界），历史上的省由若干积木拼成 ----------
        const presentProv = opt.provinces || [], nPP = presentProv.length;
        const unitOf = new Int32Array(nR + 1).fill(-1);
        let nU = nPP;
        for (let r = 1; r <= nR; r++)
            if (R.prov[r] >= 0)
                unitOf[r] = R.prov[r];
        for (let r = 1; r <= nR; r++) {
            if (unitOf[r] >= 0 || R.weight[r] <= 0)
                continue;
            const u = nU++, q = [r];
            unitOf[r] = u; // 边疆：同一分区里 4 块一组
            for (let i = 0; i < q.length && q.length < 4; i++)
                for (let k = R.off[q[i]]; k < R.off[q[i] + 1] && q.length < 4; k++) {
                    const b = R.nbr[k];
                    if (unitOf[b] < 0 && R.weight[b] > 0 && R.zoneOfRegion[b] === R.zoneOfRegion[r]) {
                        unitOf[b] = u;
                        q.push(b);
                    }
                }
        }
        const prov = new Int32Array(nR + 1).fill(-1), prevProv = new Int32Array(nR + 1).fill(-1), prevOwner = new Int32Array(nR + 1).fill(-1), occSince = new Float64Array(nR + 1);
        const PV = [], pvLog = [], fromStateMade = new Set();
        const unrest = new Float32Array(nR + 1), cause = new Uint8Array(nR + 1), famine = new Float32Array(nR + 1), tradition = new Uint8Array(nR + 1), memLin = new Int32Array(nR + 1).fill(-1);
        const rndU = mulberry32((h.seed | 0) + 4242), unrestSamples = [], lastFam = new Float64Array(nR + 1).fill(-1e9), calmUntil = new Float64Array(nR + 1);
        // 大航海与殖民：新大陆（与旧大陆隔海、很晚才被卷入的大陆）
        const landCompN = new Map();
        for (let r = 1; r <= nR; r++)
            landCompN.set(R.landComp[r], (landCompN.get(R.landComp[r]) || 0) + 1);
        // 海岛：所在陆块不超过 ISL_N 个区块（大陆、大岛之外的群岛与孤岛）
        const ISL_N = Math.max(4, Math.round(nR * 0.01)), isle = r => (landCompN.get(R.landComp[r]) || 0) <= ISL_N;
        const SEA_LINK = 250; // 群岛诸部隔海结盟的最远航程（km）
        const looseSize = Math.max(3, Math.round(regionsPerCountry * 2.2)); // 部落联盟、游牧部族地广人稀，一部的地盘比定居国家大
        // 收束时各类国家的大致份额：松散政体随边疆、草原的多少而定（与原先的预留同一尺度），海岛国家不超过海岛人烟应得的份额
        let islandHab = 0, habN = 0;
        for (let r = 1; r <= nR; r++)
            if (R.weight[r] > 0) {
                habN++;
                if ((landCompN.get(R.landComp[r]) || 0) <= Math.max(4, Math.round(nR * 0.01)))
                    islandHab++;
            }
        // 松散政体（含都城仍在酋邦阶段的政权）在国家总数里的份额（第 22 题）：多出来的并入更大的部落联盟或被邻国收服，不足时余下的部族之地继续结盟
        const fadedGoal = Math.round(totalLimit * nomadShare), islandGoal = Math.max(1, Math.round(totalLimit * (habN ? islandHab / habN : 0)));
        const rndLoose = mulberry32((h.seed | 0) + 91031), rndSea = mulberry32((h.seed | 0) + 91043), rndConv = mulberry32((h.seed | 0) + 91057);
        const unownedPocket = (r0, cap) => { const g = [r0], seen = new Set(g); for (let i = 0; i < g.length && g.length < cap; i++)
            for (let k = R.off[g[i]]; k < R.off[g[i] + 1]; k++) {
                if (eSea[k])
                    continue;
                const b = R.nbr[k];
                if (owner[b] < 0 && !seen.has(b) && R.weight[b] > 0) {
                    seen.add(b);
                    g.push(b);
                }
            } return g.length; };
        const isNW = r => R.newW[r] > 0.5, nwCoast = [];
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && R.coast[r] && R.weight[r] > 0)
                nwCoast.push(r);
        // 新大陆航线：现世海运网里连接旧大陆与新大陆的跨洋航线（ow 旧大陆端港区块、nw 新大陆端港区块、km 实际航程）
        let nwLanes = null;
        const nwLaneHeads = () => {
            if (nwLanes)
                return nwLanes;
            nwLanes = [];
            for (const ln of h.seaLanes || []) {
                const a = C.cities[ln.sa], b = C.cities[ln.sb];
                if (!a?.r || !b?.r || isNW(a.r) === isNW(b.r))
                    continue;
                const na = isNW(a.r);
                nwLanes.push({ ow: na ? b.r : a.r, nw: na ? a.r : b.r, km: ln.km > 0 ? ln.km : kmBetween(a.r, b.r) });
            }
            return nwLanes;
        };
        // 新大陆：大片土地到现在仍是无主的部族之地（现在的地图上只注部族名），本土政权少而晚——到近代也不过十个上下，越近现在越多；
        // 它们不占开局所选的国家名额（名额留给旧大陆），扩张也有限度；殖民者只能从殖民据点一步步向内陆推进
        let nwHab = 0;
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && R.weight[r] > 0)
                nwHab++;
        const NW_MAX = nwHab ? clamp(Math.round(40 * nwHab / Math.max(1, habN)), 2, 10) : 0;
        let nwT0 = Infinity;
        for (let r = 1; r <= nR; r++)
            if (isNW(r) && R.weight[r] > 0 && Y[2 * NN + r] < nwT0)
                nwT0 = Y[2 * NN + r];
        const nwProg = y => isFinite(nwT0) ? clamp((y - nwT0) / Math.max(300, E - nwT0), 0, 1) : 0;
        const nwCapAt = y => !NW_MAX || y < nwT0 ? 0 : Math.max(1, Math.round(NW_MAX * Math.pow(nwProg(y), 1.6))); // 当年新大陆本土政权（含部落联盟）的上限
        const nwSizeAt = y => Math.max(3, Math.round(nwHab * 0.3 / Math.max(1, NW_MAX) * (0.3 + 0.7 * nwProg(y)))); // 一个本土政权最多领有的区块
        const nwNatQ = q => isNW(q.cap) && !q.creole; // 新大陆本土政权（殖民地独立的移民国家另算）
        const nwNativeN = () => { let n = 0; for (const id of activeCountryActors.keys())
            if (nwNatQ(P[id]))
                n++; return n; };
        const inQuota = q => !isNW(q.cap); // 计入国家名额的：都城在旧大陆的国家
        const nwBlock = (p, b, y) => {
            if (!isNW(b) || owner[b] >= 0)
                return false;
            const q = P[p];
            if (nwNatQ(q))
                return q.n >= nwSizeAt(y);
            if (!isNW(q.cap)) {
                const lc = R.landComp[b], cb = q.colBase && q.colBase.get(lc);
                if (cb === undefined)
                    return true;
                return kmBetween(cb, b) > 140 + (sg[q.cap] >= 8 || (D.STEAM >= 0 && D.ideaA[D.STEAM * NN + q.cap] <= y) ? 2.6 : 1.1) * (y - q.colSince.get(lc));
            }
            return kmBetween(q.cap, b) > 220 + 1.2 * (y - q.born);
        };
        const rndK = mulberry32((h.seed | 0) + 6161);
        let colonialAge = null;
        const vuln = new Float32Array(nR + 1);
        for (let r = 1; r <= nR; r++)
            vuln[r] = R.weight[r] > 0 ? 0.1 + 0.45 * R.arid[r] + 0.25 * R.semiArid[r] + (R.river[r] >= 3 ? 0.2 : 0) : 0;
        const TS = [0, 0, 0, 0, 4, 4, 4, 3, 1], MAXN = [0, 0, 0, 0, 8, 8, 7, 6, 5]; // 各阶段一省的目标与上限（区块数）
        function setProv(r, v, y) {
            if (prov[r] === v)
                return;
            const old = prov[r];
            if (old >= 0) {
                const X = PV[old];
                X.n--;
                X._rev = (X._rev || 0) + 1;
                if (!X.n)
                    X.zeroSince = y;
            }
            prov[r] = v;
            if (v >= 0) {
                PV[v].n++;
                PV[v]._rev = (PV[v]._rev || 0) + 1;
            }
            pvLog.push(r, y, v);
            if (old >= 0 && PV[old].seat === r && PV[old].n) {
                const regs = [];
                for (let k = 1; k <= nR; k++)
                    if (prov[k] === old)
                        regs.push(k);
                const seat = seatRegion(regs, y);
                if (seat < 0) {
                    PV[old].seat = -1;
                    for (const k of regs)
                        setProv(k, -1, y);
                }
                else {
                    PV[old].seat = seat;
                    PV[old].seats.push([y, seat]);
                    PV[old].seatCities.push([y, seatCity(seat, y)]);
                }
            }
        }
        function provOwner(v, p, y, kind) { const X = PV[v]; if (X.owner === p)
            return; const o0 = X.owner; X.owner = p; X._rev = (X._rev || 0) + 1; X.hist.push(y, p, kind); if ((kind === 'conquer' || kind === 'inherit') && o0 >= 0 && P[o0]) {
            X.gotAt = y;
            X.gotCiv = P[o0].civ;
            X.rdDone = false;
        } } // 记下易主：新主人日后可能重划
        function newProv(y, p, seat, kind, parents, extra) {
            const city = seatCity(seat, y);
            if (city < 0)
                throw Error('建省缺少当年有效治所');
            const id = PV.length;
            PV.push(Object.assign({ id, created: y, abolished: null, owner: p, seat, seats: [[y, seat]], seatCities: [[y, city]], kind, parents: parents || [], children: [], n: 0, hist: [y, p, kind], stage: stageAt(seat, y), present: -1, fromState: -1, zeroSince: y }, extra || {}));
            for (const pa of PV[id].parents)
                if (PV[pa])
                    PV[pa].children.push(id);
            return id;
        }
        const bigRegion = (list, y) => { let b = list[0], bv = -1; for (const r of list) {
            const v = regionPop(r, y) + R.weight[r] * 1e-3;
            if (v > bv) {
                bv = v;
                b = r;
            }
        } return b; };
        // 同一现今省份也可能包含不相邻区块；按陆路连通分量构造积木。
        function connectedUnits(regs) {
            const remaining = new Set(regs), byU = new Map(), unit = new Map();
            let id = 0;
            for (const start of regs) {
                if (!remaining.delete(start))
                    continue;
                const group = [start], original = unitOf[start];
                for (let i = 0; i < group.length; i++)
                    for (let k = R.off[group[i]]; k < R.off[group[i] + 1]; k++) {
                        const b = R.nbr[k];
                        if (!eSea[k] && remaining.has(b) && original >= 0 && unitOf[b] === original) {
                            remaining.delete(b);
                            group.push(b);
                        }
                    }
                byU.set(id, group);
                for (const r of group)
                    unit.set(r, id);
                id++;
            }
            return { byU, uOf: r => unit.get(r) };
        }
        function organize(p, y, quiet) {
            const own = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === p)
                    own.push(r);
            const { byU, uOf } = connectedUnits(own);
            const units = [...byU.keys()].sort((a, b) => (regionPop(bigRegion(byU.get(b), y), y)) - (regionPop(bigRegion(byU.get(a), y), y)) || a - b);
            const done = new Set(), ts = TS[Math.max(4, Math.min(8, stageAt(P[p].cap, y)))];
            let made = 0;
            for (const u0 of units) {
                if (done.has(u0))
                    continue;
                const grp = [u0];
                done.add(u0);
                let size = byU.get(u0).length;
                for (let i = 0; i < grp.length && size < ts; i++)
                    for (const r of byU.get(grp[i])) {
                        for (let k = R.off[r]; k < R.off[r + 1] && size < ts; k++) {
                            const b = R.nbr[k];
                            if (owner[b] !== p || eSea[k])
                                continue;
                            const ub = uOf(b);
                            if (done.has(ub))
                                continue;
                            done.add(ub);
                            grp.push(ub);
                            size += byU.get(ub).length;
                        }
                    }
                const regs = grp.flatMap(u => byU.get(u)), seat = seatRegion(regs, y);
                if (seat < 0)
                    continue;
                const v = newProv(y, p, seat, 'establish');
                for (const r of regs)
                    setProv(r, v, y);
                made++;
            }
            P[p].org = y;
            if (made >= 2 && !quiet)
                ev(y, 'organize', { p, n: made, r: P[p].cap });
        }
        function splitProv(v, y, minRegs, why) {
            const X = PV[v], regs = [];
            for (let r = 1; r <= nR; r++)
                if (prov[r] === v)
                    regs.push(r);
            if (regs.length < (minRegs || 4))
                return;
            X.lastSplit = y;
            let s2 = -1, bv = -1;
            for (const r of regs) {
                if (r === X.seat || seatCity(r, y) < 0)
                    continue;
                const d = kmBetween(r, X.seat), val = (regionPop(r, y) + 1) * d;
                if (val > bv) {
                    bv = val;
                    s2 = r;
                }
            }
            if (s2 < 0)
                return;
            const part = new Map([[X.seat, 0], [s2, 1]]), q = [X.seat, s2];
            for (let i = 0; i < q.length; i++) {
                const a = q[i];
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    const b = R.nbr[k];
                    if (!eSea[k] && prov[b] === v && !part.has(b)) {
                        part.set(b, part.get(a));
                        q.push(b);
                    }
                }
            }
            const nv = newProv(y, X.owner, s2, 'split', [v], why ? { why } : undefined);
            let moved = 0;
            for (const r of regs)
                if (part.get(r) === 1) {
                    setProv(r, nv, y);
                    moved++;
                }
            if (moved)
                ev(y, 'provSplit', { pv: v, nv, p: X.owner, r: s2, pop: why === 'pop' });
        }
        // ---------- 重新划省：人口繁盛的省析置新省；接收来的省，新主人（尤其异族）过些年按自己的意思重划，旧省撤销 ----------
        const rndD = mulberry32((h.seed | 0) + 5353); // 独立随机流
        let PCAP = 0;
        {
            let s = 0;
            for (const c of C.cities)
                if (!c.lost && !c.fort)
                    s += c.final || 0;
            PCAP = 1.6 * s / Math.max(1, nPP);
        } // 一省城市人口的上限：今天一个省平均水平的 1.6 倍
        function regroup(list, p, y) {
            const old = new Set(list.map(X => X.id)), regs = [];
            for (let r = 1; r <= nR; r++)
                if (old.has(prov[r]) && owner[r] === p)
                    regs.push(r);
            if (regs.length < 2)
                return false;
            const { byU, uOf } = connectedUnits(regs), inSet = new Set(regs);
            const st = Math.max(4, Math.min(8, stageAt(P[p].cap, y))), ts = Math.max(2, Math.round(TS[st] * (0.8 + 0.7 * rndD())));
            const units = [...byU.keys()].sort((a, b) => regionPop(bigRegion(byU.get(b), y), y) - regionPop(bigRegion(byU.get(a), y), y) || a - b);
            const done = new Set(), groups = [];
            for (const u0 of units) {
                if (done.has(u0))
                    continue;
                const grp = [u0];
                done.add(u0);
                let size = byU.get(u0).length;
                for (let i = 0; i < grp.length && size < ts; i++)
                    for (const r of byU.get(grp[i]))
                        for (let k = R.off[r]; k < R.off[r + 1] && size < ts; k++) {
                            const b = R.nbr[k];
                            if (!inSet.has(b) || eSea[k])
                                continue;
                            const ub = uOf(b);
                            if (done.has(ub))
                                continue;
                            done.add(ub);
                            grp.push(ub);
                            size += byU.get(ub).length;
                        }
                groups.push(grp.flatMap(u => byU.get(u)));
            }
            if (groups.length === list.length && groups.every(g => { const v = prov[g[0]]; return g.every(r => prov[r] === v) && PV[v].n === g.length; }))
                return false; // 与原来的划分一样
            const news = [];
            for (const g of groups) {
                const pa = [...new Set(g.map(r => prov[r]))].filter(v => v >= 0), seat = seatRegion(g, y);
                if (seat < 0) {
                    for (const r of g)
                        setProv(r, -1, y);
                    continue;
                }
                const v = newProv(y, p, seat, 'redraw', pa);
                for (const r of g)
                    setProv(r, v, y);
                news.push(v);
            }
            const olds = [];
            for (const X of list)
                if (X.n === 0 && X.abolished === null) {
                    X.abolished = y;
                    X.abolishWhy = 'redraw';
                    olds.push(X.id);
                }
            ev(y, 'provRedraw', { p, olds, news, r: P[p].cap });
            return true;
        }
        let maxPP = 0;
        function redivide(y) {
            const pp = new Float64Array(PV.length), pn = new Int32Array(PV.length);
            for (let r = 1; r <= nR; r++) {
                const v = prov[r];
                if (v < 0)
                    continue;
                pn[v]++;
                pp[v] += regionPop(r, y);
            }
            for (let v = 0; v < PV.length; v++)
                if (pn[v] >= 2 && pp[v] > maxPP)
                    maxPP = pp[v];
            const nPV = PV.length;
            for (let v = 0; v < nPV; v++) {
                const X = PV[v];
                if (X.abolished !== null || pn[v] < 2 || pp[v] < PCAP || y - Math.max(X.created, X.lastSplit === undefined ? -1e9 : X.lastSplit) < 60)
                    continue;
                const o = X.owner;
                if (o < 0 || !P[o].org || P[o].rebel || P[o].died !== null)
                    continue;
                splitProv(v, y, 2, 'pop');
            }
            const cand = new Map();
            for (const X of PV) {
                if (X.abolished !== null || X.n === 0 || X.gotAt === undefined || X.rdDone || y - X.gotAt < 30)
                    continue;
                X.rdDone = true;
                const o = X.owner;
                if (o < 0 || !P[o].org || P[o].rebel || P[o].died !== null)
                    continue;
                if (!cand.has(o))
                    cand.set(o, []);
                cand.get(o).push(X);
            }
            for (const [o, list] of cand) {
                if (list.length < 2)
                    continue;
                const alien = list.some(X => X.gotCiv !== P[o].civ);
                if (rndD() < (alien ? 0.5 : 0.12))
                    regroup(list, o, y);
            }
        }
        function admin(y) {
            const order = Array.from({ length: nR }, (_, i) => i + 1).sort((a, b) => Number(prevProv[b] >= 0 && PV[prevProv[b]].seat === b) - Number(prevProv[a] >= 0 && PV[prevProv[a]].seat === a));
            for (const r of order) {
                const p = owner[r];
                if (p < 0 || !P[p].org || prov[r] >= 0 || y - occSince[r] < 20)
                    continue;
                const X = prevProv[r];
                const joinsOld = X >= 0 && (PV[X].n === 0 ? PV[X].seat === r && seatCity(r, y) >= 0 : Array.from({ length: R.off[r + 1] - R.off[r] }, (_, i) => R.off[r] + i).some(k => !eSea[k] && prov[R.nbr[k]] === X));
                if (X >= 0 && PV[X].abolished === null && joinsOld && (PV[X].n === 0 || PV[X].owner === p)) {
                    const q0 = PV[X].owner;
                    if (q0 !== p) {
                        provOwner(X, p, y, 'conquer');
                        if (PV[X].n === 0)
                            ev(y, 'transfer', { pv: X, p, q: q0, r });
                    }
                    if (PV[X].n === 0) {
                        PV[X].seats.push([y, r]);
                        PV[X].seatCities.push([y, seatCity(r, y)]);
                    }
                    setProv(r, X, y);
                    continue;
                }
                const q = prevOwner[r];
                if (q >= 0 && P[q].died !== null && !P[q].org && P[q].peakN >= 2 && !fromStateMade.has(q)) { // 以国为省
                    const regs = [r], seen = new Set(regs);
                    for (let i = 0; i < regs.length; i++)
                        for (let k = R.off[regs[i]]; k < R.off[regs[i] + 1]; k++) {
                            const b = R.nbr[k];
                            if (!eSea[k] && !seen.has(b) && owner[b] === p && prov[b] < 0 && prevOwner[b] === q && y - occSince[b] >= 20) {
                                seen.add(b);
                                regs.push(b);
                            }
                        }
                    const seat = seatRegion(regs, y, P[q].cap);
                    if (seat >= 0) {
                        const v = newProv(y, p, seat, 'from-state', [], { fromState: q });
                        for (const k of regs)
                            setProv(k, v, y);
                        fromStateMade.add(q);
                        ev(y, 'fromState', { p, q, pv: v, r: seat });
                        continue;
                    }
                }
                let best = -1, bn = 1e9;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    const b = R.nbr[k];
                    if (!eSea[k] && owner[b] === p && prov[b] >= 0 && PV[prov[b]].owner === p && PV[prov[b]].n < bn) {
                        bn = PV[prov[b]].n;
                        best = prov[b];
                    }
                }
                if (best >= 0) {
                    setProv(r, best, y);
                    if (PV[best].n > MAXN[Math.max(4, Math.min(8, stageAt(P[p].cap, y)))])
                        splitProv(best, y);
                    continue;
                }
                const regs = [r], seen = new Set([r]);
                for (let i = 0; i < regs.length; i++)
                    for (let k = R.off[regs[i]]; k < R.off[regs[i] + 1]; k++) {
                        const b = R.nbr[k];
                        if (!eSea[k] && !seen.has(b) && owner[b] === p && prov[b] < 0 && y - occSince[b] >= 20) {
                            seen.add(b);
                            regs.push(b);
                        }
                    }
                const seat = seatRegion(regs, y);
                if (seat >= 0) {
                    const v = newProv(y, p, seat, 'establish');
                    for (const k of regs)
                        setProv(k, v, y);
                }
            }
            for (const X of PV)
                if (X.abolished === null && X.n === 0 && y - X.zeroSince >= 80) {
                    X.abolished = y;
                    X.abolishWhy = 'empty';
                } // 空了八十年无人收复：撤省
            if (y < E && (y / TICK) % 5 === 0)
                redivide(y);
        }
        // 战争可能切断一个省。治所所在连片保留原省，其余连片各自建省。
        function separateFragments(y) {
            const seen = new Uint8Array(nR + 1), fragments = new Map();
            for (let start = 1; start <= nR; start++) {
                const v = prov[start];
                if (v < 0 || seen[start])
                    continue;
                const regs = [start];
                seen[start] = 1;
                for (let i = 0; i < regs.length; i++)
                    for (let k = R.off[regs[i]]; k < R.off[regs[i] + 1]; k++) {
                        const b = R.nbr[k];
                        if (!eSea[k] && !seen[b] && prov[b] === v) {
                            seen[b] = 1;
                            regs.push(b);
                        }
                    }
                if (!fragments.has(v))
                    fragments.set(v, []);
                fragments.get(v).push(regs);
            }
            for (const [v, groups] of fragments) {
                if (groups.length < 2)
                    continue;
                const X = PV[v];
                for (const regs of groups) {
                    if (regs.includes(X.seat))
                        continue;
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    const nv = newProv(y, X.owner, seat, 'split', [v]);
                    for (const r of regs)
                        setProv(r, nv, y);
                }
            }
        }
        function enforceProvinces(y, daysOut, changedSea) {
            const groups = new Map();
            for (let r = 1; r <= nR; r++) {
                const v = prov[r];
                if (v < 0)
                    continue;
                if (!groups.has(v))
                    groups.set(v, []);
                groups.get(v).push(r);
            }
            for (const [v, regs] of groups) {
                const X = PV[v], seat = seatRegion(regs, y, X.seat);
                if (seat < 0) {
                    for (const r of regs)
                        setProv(r, -1, y);
                    continue;
                }
                if (seat !== X.seat) {
                    X.seat = seat;
                    X.seats.push([y, seat]);
                    X.seatCities.push([y, seatCity(seat, y)]);
                    X._rev = (X._rev || 0) + 1;
                }
                else {
                    const city = seatCity(seat, y);
                    if (X.seatCities[X.seatCities.length - 1]?.[1] !== city)
                        X.seatCities.push([y, city]);
                }
                if (!daysOut && X._checked === X._rev && !(changedSea && regs.some(r => changedSea.has(r))))
                    continue;
                const distances = administration.reachable({ seat, id: v, owner, prov, year: y });
                for (const r of regs) {
                    const d = distances.get(r);
                    if (d === undefined)
                        setProv(r, -1, y);
                    else if (daysOut)
                        daysOut[r] = d;
                }
                X._checked = X._rev;
            }
        }
        function secedeProvince(p, y, reachP) {
            const q = P[p];
            let best = -1, bs = 0;
            for (const X of PV) {
                if (X.abolished !== null || X.owner !== p || X.n === 0 || prov[q.cap] === X.id)
                    continue;
                const sc = kmBetween(X.seat, q.cap) / reachP + (cult[X.seat] !== q.civ ? 0.6 : 0);
                if (sc > bs) {
                    bs = sc;
                    best = X.id;
                }
            }
            if (best < 0 || bs < 1)
                return;
            const X = PV[best], civ = creole(X.seat, q, y);
            if (!civilized(civ)) {
                releaseTribes(p, Array.from({ length: nR }, (_, i) => i + 1).filter(r => prov[r] === best && owner[r] === p), y);
                q.coh = Math.max(0, q.coh - 0.04);
                return;
            }
            if (!splitSlots())
                return;
            const c = newPolity(y, X.seat, [{ id: p, kind: 'secede' }], civ);
            P[c].org = y;
            P[c].claimLin = q.lin;
            P[c].claimUntil = y + 300;
            P[c].coh = 0.8;
            inheritRegions(Array.from({ length: nR }, (_, i) => i + 1).filter(r => prov[r] === best && owner[r] === p).map(r => [r, c]), y);
            q.coh = Math.max(0, q.coh - 0.04);
            ev(y, 'provSecede', { p: c, q: p, pv: best, r: X.seat });
        }
        // ---------- 文化与宗教的动态：自然传播、被统治者同化、游牧部族随军迁徙；宗教传教扩散、国教推行改宗 ----------
        const rndC = mulberry32((h.seed | 0) + 8888);
        const rndP = mulberry32((h.seed | 0) + 70709); // 人口账本里灾情轻重的随机流   // 独立的随机流：不扰动政权推演
        const cult = new Int32Array(nR + 1).fill(-1), rel = new Int32Array(nR + 1).fill(-1), cLog = [], rLog = [];
        const species = h.speciesLibraries;
        const ancientSpecies = D.ancient.map(c => G.HumanRules.cultureSpecies(species, c));
        const speciesOf = c => c >= 0 ? h.civSpecies[c] : c <= -2 ? ancientSpecies[-2 - c] : -1;
        const human = G.HumanPopulation.create(nR, speciesOf);
        if (!Array.isArray(species) || !species.length)
            throw new Error('人文人口缺少选中的种族库');
        const {habitat,founder,population:initial} = opt.origin;
        // 先民已有种族和家园，文化与宗教在此后的传播和认同变化中形成。
        const CAPK = [0.03, 0.08, 0.14, 0.22, 0.31, 0.42, 0.6, 0.76, 1];
        const capK = new Float64Array(nR + 1).fill(CAPK[0]), govK = new Float64Array(nR + 1).fill(1);
        const carryOf = r => Math.max(1, R.weight[r] * h.popTotal * capK[r] * govK[r] * R.nature.carry[r] * (worksSim ? worksSim.carryK[r] : 1));
        for (let r = 1; r <= nR; r++)
            if (initial[r]) human.add(r, founder[r], -1, -1, initial[r]);
        const sync = (r, y) => {
            const c = human.dominant(r, 'culture'), f = human.dominant(r, 'religion');
            if (cult[r] !== c) {
                cult[r] = c;
                cLog.push(r, y, c);
            }
            if (rel[r] !== f) {
                rel[r] = f;
                rLog.push(r, y, f);
            }
        };
        const setCult = (r, c, y, fraction = 0.15) => { human.convert(r, 'culture', c, fraction); sync(r, y); };
        const setRel = (r, f, y, fraction = 0.15, source) => { human.convert(r, 'religion', f, fraction, source); sync(r, y); };
        const moveCult = (from, to, culture, y, edge) => {
            if (edge.sea)
                return 0;
            let n = 0;
            for (const g of human.groups(from))
                if (g.culture === culture && peoples.allows(to,g.species,g.culture) && G.HumanAnchors.migration(species[g.species], R, from, to, edge, effectiveCulture(from, culture)).viable)
                    n += human.move(from, to, g.species, g.culture, g.religion, Math.floor(g.population * 0.04));
            if (n) {
                migrated += n;
                sync(from, y);
                sync(to, y);
            }
            return n;
        };
        const humanSnapshots = [], humanExchange = [], humanMigration = [], exchanged = new Set();
        const localTraits = new Map(), localEffective = new Map(), migrationRoutes = new Map();
        const cultureDef = c => c >= 0 ? h.civLib[c] : c <= -2 && D.ancient[-2 - c] ? D.ancient[-2 - c].libObj : null;
        const rndFortName = mulberry32((h.seed | 0) + 81371);
        const fortManager = G.HumanFortifications.create({ R, h, roads: C.roads, cities: C.cities, constructionAt: r => regionEffects(r).constructionCost, nameOf(r) {
                const lib = cultureDef(cult[r]) || cultureDef(P[owner[r]]?.civ);
                return G.NameGen.fort(lib, D.usedNames, rndFortName);
            } });
        const localRegion = new Uint8Array(nR + 1); // 有地方吸收词条的区块；其余区块的有效文化就是文化库本身（免去逐次拼键查表）
        function effectiveCulture(r, c) {
            if (!localRegion[r])
                return cultureDef(c);
            const key = c*(nR+1)+r, base = cultureDef(c), extra = localTraits.get(key);
            if (!base || !extra)
                return base;
            if (localEffective.has(key))
                return localEffective.get(key);
            const traits = (base.traits || []).slice();
            for (const [id, strength] of extra) {
                const i = traits.findIndex(t => t.id === id);
                if (i < 0)
                    traits.push({ id, strength });
                else if (traits[i].strength < strength)
                    traits[i] = { id, strength };
            }
            const result = Object.assign({}, base, { traits });
            localEffective.set(key, result);
            return result;
        }
        let initialPopulation = 0, births = 0, deaths = 0, migrated = 0, foodSummary = null, lastFood = null, snapshotBytes = 0, peakGroups = 0, lastHumanTick = 0;
        // ---------- 人口账本的非常之死：战乱、破城、饥荒、瘟疫、民变——每一笔都记在当年当地，编年史与人口图读同一本账 ----------
        const SHOCK = ['war', 'sack', 'famine', 'plague', 'revolt', 'persecution', 'genocide', 'magic'], NS = SHOCK.length;
        const shockAcc = new Map(), shockLog = [], cumShock = new Float64Array((nR + 1) * NS);
        const noteShock = (r, n, c) => { if (!(n > 0))
            return; const k = r * NS + c; shockAcc.set(k, (shockAcc.get(k) || 0) + n); cumShock[k] += n; };
        const flushShocks = y => { for (const [k, n] of shockAcc)
            shockLog.push(y, (k / NS) | 0, k % NS, n); shockAcc.clear(); };
        function shock(r, frac, cause, y) {
            if (!(frac > 0) || !(r > 0) || !human.total(r))
                return 0;
            const f = Math.min(0.9, frac);
            let n = 0;
            for (const g of human.groups(r)) {
                const k = Math.floor(g.population * f);
                if (k > 0)
                    n -= human.adjust(r, g.species, g.culture, g.religion, -k);
            }
            if (n) {
                deaths += n;
                noteShock(r, n, SHOCK.indexOf(cause));
            }
            return n;
        }
        // 大瘟疫：年份、震中与烈度由城市推演定下，在人口账本上按距震中远近减员（乡村比城市稍轻）
        const plagueList = (C.plagueRaw || []).map(p => ({ ...p, dead: 0, kids: new Map(), done: false }));
        function applyPlagues(y) {
            for (const pl of plagueList) {
                if (pl.done || y < pl.year)
                    continue;
                pl.done = true;
                for (let r = 1; r <= nR; r++) {
                    const d = kmBetween(r, pl.r);
                    if (d > pl.radius)
                        continue;
                    const n = shock(r, pl.sev * (1 - 0.6 * d / pl.radius) * 0.8, 'plague', y);
                    pl.dead += n;
                    const o = owner[r];
                    if (n && o >= 0)
                        pl.kids.set(o, (pl.kids.get(o) || 0) + n);
                }
            }
        }
        const humanMs = { food: 0, population: 0, cultureReligion: 0 };
        for (let r = 1; r <= nR; r++)
            initialPopulation += human.total(r);
        if (!initialPopulation)
            throw new Error('所选种族无法在任何人文区块建立人口，请调整种族适温或世界气候');
        const recordHuman = (y, through = y) => {
            let population = 0;
            for (let r = 1; r <= nR; r++)
                population += human.total(r);
            if (population !== initialPopulation + births - deaths)
                throw new Error(`人文人口守恒失败：${y} 年`);
            const s = human.snapshot(y);
            s.calculatedThroughYear = through;
            s.ledger = { initial: initialPopulation, births, deaths, migrated, population };
            s.food = foodSummary;
            humanSnapshots.push(s);
            if (lastFood)
                s.localFood = { demand: Float64Array.from(lastFood.foodDemand), available: Float64Array.from(lastFood.foodAvailable), sampleYear: through };
            snapshotBytes += s.offsets.byteLength + s.species.byteLength + s.culture.byteLength + s.religion.byteLength + s.population.byteLength;
            peakGroups = Math.max(peakGroups, s.population.length);
            if (s.localFood)
                snapshotBytes += s.localFood.demand.byteLength + s.localFood.available.byteLength;
        };
        // 宗教：来自宗教库（类型、传播方式、派别与异端）；推演中可能发生教派分裂，新教派追加在列表末尾
        const RELS = (opt.religions || []).map((r, f) => Object.assign({}, r, { founded: D.relFounded[f], origin: D.relOrigin[f], parent: -1, depth: 0, kind: 'root', root: f }));
        const rndRel = mulberry32((h.seed | 0) + 60617); // 独立随机流：只在写有教义的宗教上取用
        const HERESY_W = { head: 3, structure: 2, theocracy: 2, tenure: 2, appointment: 2, pluralism: 2, celibacy: 1.5, marriage: 1, function: 1 };
        const pickW = (items, w) => { let t = 0; for (const x of items)
            t += w(x); let d = rndRel() * t; for (const x of items) {
            d -= w(x);
            if (d <= 0)
                return x;
        } return items[items.length - 1]; };
        let nRel = RELS.length;
        const RCAP = nRel + 40, relOn = new Uint8Array(RCAP), relCnt = new Float64Array(RCAP), holyOf = new Int32Array(nR + 1).fill(-1);
        RELS.forEach((o, f) => { if (o.origin)
            holyOf[o.origin] = f; o.cult = o.origin ? R.civ[o.origin] : -1; o.usedBr = new Set(); o.lastSchism = -1e9; });
        // 相同种族、有效文化和宗教的组共享已编译效果；地方吸收产生新文化对象，自然形成新缓存键。
        const bundles = species.map(() => new Map());
        function groupEffects(r, g) {
            const culture = effectiveCulture(r, g.culture), religion = g.religion >= 0 ? RELS[g.religion] : null;
            let byReligion = bundles[g.species].get(culture);
            if (!byReligion)
                bundles[g.species].set(culture, byReligion = new Map());
            let result = byReligion.get(religion);
            if (!result) {
                result = G.HumanRules.combine(species[g.species], culture, religion);
                byReligion.set(religion, result);
            }
            return result;
        }
        function regionEffects(r) {
            const total = human.total(r), out = { combat: 0, attack: 0, defense: 0, assimilation: 0, culturalResistance: 0, religiousSpread: 0, religiousResistance: 0, tolerance: 0, governance: 0, autonomy: 0, constructionCost: 0 };
            if (!total)
                return out;
            if (human.groupCount(r) === 1)
                return groupEffects(r, human.view(r).next().value);
            for (const g of human.view(r)) {
                const e = groupEffects(r, g), w = g.population / total;
                out.combat += e.combat * w;
                out.attack += e.attack * w;
                out.defense += e.defense * w;
                out.assimilation += e.assimilation * w;
                out.culturalResistance += e.culturalResistance * w;
                out.religiousSpread += e.religiousSpread * w;
                out.religiousResistance += e.religiousResistance * w;
                out.tolerance += e.tolerance * w;
                out.governance += e.governance * w;
                out.autonomy += e.autonomy * w;
                out.constructionCost += e.constructionCost * w;
            }
            return out;
        }
        const holyWars = G.HolyWar.create(), rndHoly = mulberry32((h.seed | 0) + 99451);
        const military = G.Military.create({ R, terrain: h, fullTerrain: opt.fullTerrain, human, species, effectsAt: groupEffects, cultureAt: effectiveCulture,
            rules: opt.militaryRules, yearDays: opt.yearDays, random: mulberry32((h.seed | 0) + 99469), onDeaths(n, g) { deaths += n; if (n) {
                sync(g.source, lastHumanTick);
                noteShock(g.source, n, 0);
            } } }); // 阵亡、病亡、饿死的兵士也记在战乱名下
        const SPREAD_N = { missionary: 1.35, ethnic: 1, syncretic: 0.85 }, SPREAD_S = { missionary: 1.15, ethnic: 1, syncretic: 0.8 };
        const relTypeOf = f => f >= 0 && RELS[f] ? RELS[f].type : null, relSpreadOf = f => f >= 0 && RELS[f] ? RELS[f].spread : null;
        const ethnicMul = (f, r) => relSpreadOf(f) === 'ethnic' && RELS[f].cult >= 0 && cult[r] !== RELS[f].cult ? 0.25 : 1; // 民族宗教：难以传给外族
        function stepCR(y, gf) {
            const started = Date.now();
            const influence = new Array(nR+1), influenceAt = r => influence[r] ||= regionEffects(r);
            const changeCulture = (r, c, fraction) => { setCult(r, c, y, fraction); influence[r]=null; };
            for (let f = 0; f < nRel; f++)
                if (!relOn[f] && y >= RELS[f].founded && RELS[f].origin) {
                    relOn[f] = 1;
                    setRel(RELS[f].origin, f, y, 0.6, -1);
                }
            for (let r = 1; r <= nR; r++) {
                // 文化
                const c = cult[r], fin = R.civ[r];
                if (c === -1) {
                    const b = cultAt(r, y);
                    if (b !== -1)
                        changeCulture(r, b, 0.3);
                    else if (sg[r] >= 1) { // 文明的前沿：邻区已成形的文化随交往、通婚、贸易向外推进，农耕越成熟越容易接受
                        let nb = 0, bc = -1, bn = 0;
                        for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                            if (eSea[k])
                                continue;
                            nb++;
                            const x = cult[R.nbr[k]];
                            if (x === -1 || x === bc || (x <= -2 && ancientFallen.has(-2 - x)))
                                continue;
                            let n = 0;
                            for (let j = R.off[r]; j < R.off[r + 1]; j++)
                                if (!eSea[j] && cult[R.nbr[j]] === x)
                                    n++;
                            if (n > bn) {
                                bn = n;
                                bc = x;
                            }
                        }
                        if (bc !== -1 && rndC() < 0.1 * (0.6 + sg[r] / 4) * bn / nb)
                            changeCulture(r, bc, 0.3);
                    }
                }
                else if (c <= -2 && y >= D.ancientEnd[r])
                    changeCulture(r, cultAt(r, y), 0.3);
                // 文明国统治下的无文明居民也逐步同化；占领本身不改写居民文化。
                {
                    const p = owner[r];
                    if (p >= 0) {
                        const rc = rulingCultureAt(P[p], y);
                        if (rc !== cult[r] && civilized(rc) && !(rc <= -2 && ancientFallen.has(-2 - rc))) { // 同一种族内部可以随长期统治改变文明认同
                            let pr = isNW(r) && (!isNW(P[p].cap) || P[p].colonialFrom !== undefined) ? 0.07 : 0.009 * clamp((y - linOwnSince[r] - 100) / 300, 0, 1) * (sg[r] >= 5 ? 1.4 : 1);
                            if (v2 && pr > 0 && !isNW(r)) {
                                // 1.6.5 文化入侵更显著：长期统治（六十年起）开始同化；统治者更开化、或身为帝国、首都文化强势时同化更快（希腊化、汉化、阿拉伯化、拉丁化式的文化圈扩张）
                                const lead = Math.max(0, sg[P[p].cap] - sg[r]), em = imperial.has(p) ? 1.5 : 1;
                                pr = 0.016 * clamp((y - linOwnSince[r] - 60) / 240, 0, 1) * (sg[r] >= 5 ? 1.3 : 1) * (1 + 0.45 * lead) * em;
                            }
                            pr *= G.HumanRules.multiplier(influenceAt(P[p].cap).assimilation) / G.HumanRules.multiplier(influenceAt(r).culturalResistance);
                            if (rc === fin)
                                pr *= 1 + 3 * gf;
                            if (c === fin)
                                pr *= 1 - 0.85 * gf;
                            if (cult[r] === -1)
                                pr = Math.max(pr, 0.22); /* 尚无成形文化的编户之民：入籍、读书、服役，几代人就随了统治者的文化 */
                            if (pr > 0 && rndC() < pr)
                                changeCulture(r, rc, cult[r] === -1 ? 0.3 : 0.15);
                        }
                    }
                    // 本地已有主流文化：尚未归化的少数早期居民逐代融入
                    if (cult[r] !== -1 && human.share(r, 'culture', -1) > 0) {
                        human.convert(r, 'culture', cult[r], 0.2, -1);
                        sync(r, y);
                        influence[r]=null;
                    }
                    if (gf > 0 && cult[r] !== fin && fin >= 0) {
                        let nb = 0, nf = 0;
                        for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                            nb++;
                            if (cult[R.nbr[k]] === fin)
                                nf++;
                        }
                        if (nf && rndC() < 0.006 * gf * nf / nb)
                            setCult(r, fin, y);
                    }
                }
                // 宗教：有文化的地方才有信仰；邻近的宗教传教扩散，国教在本国推行改宗
                if (cult[r] === -1 || sg[r] < 1)
                    continue;
                if (rel[r] >= 0 && human.share(r, 'religion', -1) > 0) {
                    human.convert(r, 'religion', rel[r], 0.15, -1);
                    sync(r, y);
                } // 主流宗教已立：仍守原始宗教的人群逐代皈依
                const cur = rel[r], rf = R.rel[r];
                if (cur >= 0 && holyOf[r] === cur)
                    continue;
                relCnt.fill(0);
                let nb = 0; /* 宗教发源地（圣地）不改宗 */
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const b = R.nbr[k], total = human.total(b);
                    nb++;
                    if (!total)
                        continue;
                    // 同一源区、方向、宗教及有效文化的接触值不依赖种族；仅此边缓存，保留全部群体。
                    const contacts = new Map();
                    for (const group of human.view(b)) {
                        const g = group.religion;
                        if (g < 0)
                            continue;
                        const pilgrimage = holyOf[b] === g || holyOf[r] === g;
                        let byFaith = contacts.get(group.culture);
                        if (!byFaith)
                            contacts.set(group.culture, byFaith = new Map());
                        let contact = byFaith.get(g);
                        if (contact === undefined) {
                            contact = G.HumanAnchors.contact(R, b, r, R.edges[R.eid[k]], effectiveCulture(b, group.culture), RELS[g], pilgrimage);
                            byFaith.set(g, contact);
                        }
                        relCnt[g] += group.population / total * contact * G.HumanRules.multiplier(groupEffects(b, group).religiousSpread);
                    }
                }
                let best = -1, bp = 0;
                const resistance = G.HumanRules.multiplier(influenceAt(r).religiousResistance);
                for (let g = 0; g < nRel; g++) {
                    if (!relCnt[g])
                        continue;
                    let pr = (1 - Math.pow(1 - (cur === -1 ? 0.32 : 0.05) * (SPREAD_N[relSpreadOf(g)] || 1) * ethnicMul(g, r), relCnt[g])) / resistance;
                    if (g === rf)
                        pr *= 1 + 3 * gf;
                    if (cur === rf)
                        pr *= 1 - 0.85 * gf;
                    if (pr > bp) {
                        bp = pr;
                        best = g;
                    }
                }
                const p = owner[r];
                if (p >= 0) {
                    const sr = P[p].theoRel !== undefined ? P[p].theoRel : rel[P[p].cap];
                    if (sr >= 0) {
                        let pr = (P[p].theo !== undefined ? 1.8 : 1) * (SPREAD_S[relSpreadOf(sr)] || 1) * ethnicMul(sr, r) * (isNW(r) && (!isNW(P[p].cap) || P[p].colonialFrom !== undefined) ? 0.15 : (v2 ? (imperial.has(p) ? 0.085 : 0.065) * clamp((y - linOwnSince[r]) / 150, 0.3, 1) : 0.04 * clamp((y - linOwnSince[r]) / 200, 0.25, 1)) * (cur === -1 ? 2.5 : 1)); // 1.6.5 国教随征服推行得更快：宗教版图跟着帝国的疆界走
                        pr *= G.HumanRules.multiplier(influenceAt(P[p].cap).religiousSpread) / resistance;
                        if (sr === rf)
                            pr *= 1 + 3 * gf;
                        if (cur === rf)
                            pr *= 1 - 0.85 * gf;
                        if (pr > bp) {
                            bp = pr;
                            best = sr;
                        }
                    }
                }
                if (best >= 0 && rndC() < bp) {
                    setRel(r, best, y, cur === -1 ? 0.3 : 0.15);
                    influence[r]=null;
                }
            }
            humanMs.cultureReligion += Date.now() - started;
        }
        // 对相邻区块比较迁移阻力与生存条件；同一轮先规划再执行，避免一轮走过多条边。
        const sg = new Int8Array(nR + 1);
        const peoples=G.HistoryPeoples.create({h,R,D,P,owner,human,species,origin:opt.origin,stage:sg,
            magic:opt.magic,speciesOf,cfg:opt.fullTerrain.cfg,carryOf,effectiveCulture,regionEffects,unrest,famine,sync,cultureNames:opt.cultureNames,
            onMove:n=>{migrated+=n;},onDeath:(r,n,cause)=>{deaths+=n;noteShock(r,n,SHOCK.indexOf(cause));}});
        let firstWinter;
        function stepHuman(y) {
            lastHumanTick = y;
            applyPlagues(y);
            const tide = opt.magic && opt.magic.start(y,capK,human,bigCity,owner);
            peoples.advance(y,tide);
            const started = Date.now(), moves = [], dirty = new Set(), food = G.HumanEconomy.allocate({ R, human, species, popTotal: h.popTotal, stage: sg, potentialAt: carryOf, effectsAt: groupEffects, routesAtSea, year:y });
            const afterFood = Date.now();
            humanMs.food += afterFood - started;
            foodSummary = food.summary;
            lastFood = food;
            const winter=opt.magic && opt.magic.winter(y,C,human,food);
            if(winter && !firstWinter) firstWinter={city:winter.city,year:y};
            const shortages = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++)
                shortages[r] = food.foodDemand[r] > 0 ? Math.max(0, 1 - food.foodAvailable[r] / food.foodDemand[r]) : 0;
            for (let r = 1; r <= nR; r++) {
                if (!human.total(r))
                    continue;
                const shortage = shortages[r], exposed=winter && winter.r===r;
                // 占用率：当地人口 / 这个时代、这种治理下能养活的人口。空余越多，孩子越容易养大（战乱、瘟疫之后的恢复）；超过上限则死亡率上升
                const occupancy = human.total(r) / carryOf(r), room = Math.max(0, 1 - occupancy);
                const u = Math.min(1, Math.max(0, unrest[r] || 0)), fam = Math.min(1, famine[r] || 0); // 民怨与灾年：少生、多死
                // 单组区块只计算一次迁移意向，避免为每个区块每轮分配两级表。
                const choices = human.groupCount(r)>1 ? new Map() : null;
                for (const g of human.view(r)) {
                    const oldPopulation = g.population;
                    const s = species[g.species];
                    let best = -1, bestScore = 0, bestRoute = null;
                    const here = habitat[g.species][r];
                    const effects = groupEffects(r, g);
                    const born = Math.floor(oldPopulation * (0.010 + 0.035 * room) * (1 - 0.5 * shortage) * (1 - 0.4 * u) * (1 - 0.4 * fam) * G.HumanRules.multiplier(effects.birthRate));
                    const dead = Math.min(oldPopulation + born, Math.floor(oldPopulation * (0.010 + shortage * 0.02 + Math.min(0.03, Math.max(0, occupancy - 1) * 0.03) + 0.008 * u + (1 - here) * 0.002) * G.HumanRules.multiplier(effects.deathRate)));
                    human.adjust(r, g.species, g.culture, g.religion, born - dead);
                    births += born;
                    deaths += dead;
                    if (oldPopulation < 50)
                        continue; // 本轮最多迁出 2%，不足一人自然无法迁移
                    const def = effectiveCulture(r, g.culture);
                    let byCulture = migrationRoutes.get(def);
                    if (!byCulture)
                        migrationRoutes.set(def, byCulture = new Map());
                    let choiceBySpecies = choices?.get(def);
                    if (choices && !choiceBySpecies)
                        choices.set(def, choiceBySpecies = new Map());
                    let choice = choiceBySpecies?.get(g.species);
                    if (!choice) {
                        let shelter;
                        const pressure = Math.min(1, Math.max(0, occupancy - 0.7)) * 0.3;
                        for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                            const b = R.nbr[k], edge = R.edges[R.eid[k]];
                            if (edge.sea)
                                continue;
                            const border = owner[b] >= 0 && owner[r] !== owner[b];
                            const routeKey = (k * species.length + g.species) * 2 + (border ? 1 : 0);
                            let route = byCulture.get(routeKey);
                            if (!route) {
                                route = G.HumanAnchors.migration(s, R, r, b, edge, def, border ? { risk: 0.03, tollDays: 1 } : null);
                                byCulture.set(routeKey, route);
                            }
                            if (!route.viable || peoples.plural && (!R.weight[b] || !peoples.allows(b,g.species,g.culture)))
                                continue;
                            // 越冬迁徙与常规迁徙共用实际可走的陆路。邻区须有空间、食物和适宜的栖居条件。
                            if(exposed && shortages[b]<=shortage && R.weight[b]>0 && habitat[g.species][b]>.2) {
                                const free=Math.floor(carryOf(b)-human.total(b));
                                const merit=(habitat[g.species][b]+1-shortages[b])/(1+route.cost/30);
                                if(free>0 && (!shelter || merit>shelter.merit)) shelter={b,route,free,merit};
                            }
                            const gain = habitat[g.species][b] - here + pressure + (shortage - shortages[b]) * 0.4;
                            const score = gain / (1 + route.cost / 30);
                            if (score > bestScore) {
                                bestScore = score;
                                best = b;
                                bestRoute = route;
                            }
                        }
                        choice = { best, bestScore, bestRoute, shelter };
                        choiceBySpecies?.set(g.species, choice);
                    }
                    else {
                        best = choice.best;
                        bestScore = choice.bestScore;
                        bestRoute = choice.bestRoute;
                    }
                    const normal=best>0 ? Math.floor(oldPopulation * Math.min(0.02, bestScore * 0.01)) : 0;
                    if(!normal && !choice.shelter) continue;
                    const group={species:g.species,culture:g.culture,religion:g.religion};
                    if(normal) moves.push([r,best,group,normal,bestRoute]);
                    if(exposed && choice.shelter) {
                        const {b,route,free}=choice.shelter;
                        const reserved=winter.destinations.get(b)||0;
                        const n=Math.min(Math.floor(oldPopulation*winter.rate),Math.floor(.02*oldPopulation)-normal,
                            free-reserved-(best===b ? normal : 0));
                        if(n>0) {
                            winter.destinations.set(b,reserved+n);
                            moves.push([r,b,group,n,route,true]);
                        }
                    }
                }
                if (human.groupCount(r) > 1)
                    sync(r, y);
            }
            const evidence = [];
            if(winter) winter.destinations.clear();
            for (const [a, b, g, n, route, overwinter] of moves)
                if (n) {
                    const moved = human.move(a, b, g.species, g.culture, g.religion, n);
                    migrated += moved;
                    if(overwinter && moved) {
                        winter.moved+=moved;
                        winter.destinations.set(b,(winter.destinations.get(b)||0)+moved);
                    }
                    if (tide) {
                        if (a === tide.r) tide.left += moved;
                        if (b === tide.r) tide.arrived += moved;
                    }
                    if (moved) {
                        dirty.add(a);
                        dirty.add(b);
                    }
                    if (moved) {
                        evidence.push({ year: y, from: a, to: b, species: g.species, culture: g.culture, religion: g.religion, population: moved, costDays: route.cost, travelDays: route.days, risk: route.risk, reason: overwinter ? "冰缘越冬" : route.reason });
                        evidence.sort((a, b) => b.population - a.population || a.from - b.from || a.to - b.to);
                        if (evidence.length > 4)
                            evidence.pop();
                    }
                }
            for (const r of dirty)
                sync(r, y);
            if (tide) opt.magic.record(tide,human,food);
            if (winter) opt.magic.recordWinter(winter);
            humanMigration.push(...evidence); // 记录规模最大的迁移用于解释；人口账本包含所有迁移
            // 邻地往来可带来文化特征：记录接收地、双方文化、来源及年代；不创建新文化。
            const exchangeInfluence = new Map(), exchangeInfluenceAt = r => { if (!exchangeInfluence.has(r))
                exchangeInfluence.set(r, regionEffects(r)); return exchangeInfluence.get(r); };
            if (y % 100 === 0)
                for (let r = 1; r <= nR; r++) {
                    const target = cult[r];
                    if (target === -1 || !human.total(r))
                        continue;
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const b = R.nbr[k], source = cult[b];
                        if (source === -1 || source === target || speciesOf(source) !== speciesOf(target))
                            continue;
                        const edge = R.edges[R.eid[k]], src = effectiveCulture(b, source), dst = effectiveCulture(r, target);
                        if (!src || !dst)
                            continue;
                        let contact = 0;
                        const sourceTotal = human.total(b);
                        for (const group of human.view(b)) {
                            const faith = group.religion >= 0 ? RELS[group.religion] : null;
                            contact += group.population / sourceTotal * G.HumanAnchors.contact(R, b, r, edge, effectiveCulture(b, group.culture), faith, false);
                        }
                        if (contact <= 0)
                            continue;
                        const shift = Math.min(0.05, contact * 0.02 * G.HumanRules.multiplier(exchangeInfluenceAt(b).assimilation) / G.HumanRules.multiplier(exchangeInfluenceAt(r).culturalResistance));
                        const changed = human.convert(r, 'culture', source, shift, target);
                        if (!changed)
                            continue;
                        sync(r, y);
                        exchangeInfluence.delete(r);
                        for (const trait of G.HumanRules.TRAITS) {
                            if (trait.scope !== 'culture')
                                continue;
                            const id = trait.id;
                            if (trait.conflicts.some(other => G.HumanRules.strength(effectiveCulture(r, target), other) > 0))
                                continue;
                            const strength = G.HumanRules.strength(src, id);
                            if (strength <= G.HumanRules.strength(dst, id))
                                continue;
                            const key = target*(nR+1)+r, marker = `${key},${id}`;
                            if (exchanged.has(marker))
                                continue;
                            if (!localTraits.has(key))
                                localTraits.set(key, new Map());
                            localTraits.get(key).set(id, strength);
                            localEffective.delete(key);
                            localRegion[r] = 1;
                            exchanged.add(marker);
                            humanExchange.push({ year: y, region: r, sourceRegion: b, sourceCulture: source, targetCulture: target, trait: id, strength });
                        }
                    }
                }
            humanMs.population += Date.now() - afterFood;
        }
        function creole(seat, q, y) { const civ = rulingCultureAt(q, y); return isNW(seat) && typeOfCult(civ) !== 'new-world' ? civ : civOfNew(seat); } // 殖民地分立出来的是移民国家：随母国的文明
        function newPolity(y, cap, parents, civ, lin) {
            if (!civilized(civ))
                throw new Error('无文明居民不能建立国家');
            const id = P.length;
            P.push({ id, born: y, died: null, cap, caps: [{ year: y, city: bigCity(cap, y), r: cap }], parents: parents || [], children: [], civ, initialCiv: civ, _initialRegion: civ !== -1 && cult[cap] === civ ? cap : -1, lin: lin === undefined ? linSeq++ : lin,
                dynStart: y, mandate: drawMandate(), heldRegions: new Set(), coh: 0.8, n: 0, peakN: 0, peakYear: y, claimLin: -1, claimUntil: 0, restored: false, heirOf: -1, ext: [], liege: -1, vas: [] });
            // 文明类型只是倾向，不是定局：草原文明在草原上建立的国家多半是游牧汗国，但也会有定居的王国、城邦，日后也能走向封建、共和；
            // 其他文明在草原腹地也偶有游牧政权。称号一律取该文明文化库里对应政体的叫法（lib.t：monarchy / empire / republic / cityRepublic / nomadic……）。
            // 游牧与否主要看土地：草原腹地几乎都是游牧部族（绿洲城邦是少数），半农半牧之地两者参半，农耕之地即便是草原文明也是定居王朝
            if (civ !== undefined) {
                const Q = P[id], past = typeOfCult(civ) === 'pastoral', pa = R.pasture[cap], u = rndN();
                if (past && pa < 0.3) {
                    Q.settled = y;
                    Q.settledCiv = settleCivOf(cap, civ);
                    if (Q.settledCiv !== civ && Q.settledCiv === cult[cap])
                        Q._settledRegion = cap;
                    Q.leftSteppe = true;
                } // 草原之外建立的国家：生来就是定居王朝（用当地文明的称号）
                else
                    Q.nomad = u < Math.min(0.94, clamp((pa - 0.20) / 0.53, 0, 1) * (past ? 0.94 : 0.80) * economyPrior);
                if (!Q.nomad && forestCommunity(cap) > 0.40 && stageAt(cap, y) <= 4 && bigCity(cap, y) < 0) {
                    const chance = (forestCommunity(cap) - 0.34) * economyPrior;
                    if (u > 1 - chance) Q.loose = 'tribal';
                }
            }
            for (const pa of P[id].parents)
                if (P[pa.id])
                    P[pa.id].children.push({ id, kind: pa.kind });
            peoples.register(P[id]);
            P[id].creole = P[id].parents.some(pa => P[pa.id] && (P[pa.id].creole || P[pa.id].colonialFrom !== undefined));
            return id;
        }
        // ---------- 宗藩：附庸保有自己的疆土与朝廷，向宗主称臣纳贡；同一宗藩体系内互不攻伐 ----------
        function setLiege(v, l, y, kind, quiet) {
            const V = P[v];
            if (V.liege === l)
                return;
            const old = V.liege;
            V.liege = l;
            V.vas.push(y, l);
            V.vasSince = y;
            if (l >= 0 && V.crown !== undefined)
                uncrown(v, y, 'vassal', l); // 向他国称臣：去帝号
            if (!quiet) {
                if (l >= 0)
                    ev(y, 'vassal', { p: l, q: v, r: V.cap, how: kind || 'submit' });
                else if (old >= 0)
                    ev(y, kind === 'annexV' ? 'vassalAnnex' : 'vassalFree', { p: old, q: v, r: V.cap });
            }
        }
        // 世界所处的大时代（时间轴顶部的分期，按人口领先的那部分世界所处的阶段划分，随各地发展快慢而定，不是固定年份）
        const worldEra = y => D.eraAt[Math.min(D.eraAt.length - 1, Math.max(0, Math.floor(y / D.eraStep)))] || 0;
        // 封建宗藩：封建阶段的政权；世界进入封建时代后，尚在王国、帝国阶段的政权也行分封；世界进入前近代后不再新封附庸
        const feudal = (st, y) => { const we = worldEra(y); return we < 7 && (st === 6 || (st >= 4 && st <= 5 && we === 6)); };
        const topLiege = p => { let x = p; for (let g = 0; g < 8 && P[x].liege >= 0; g++)
            x = P[x].liege; return x; };
        function setOwner(r, p, y, keep) {
            const old = owner[r];
            if (old === p)
                return;
            const pv = prov[r];
            if (!keep) {
                if (pv >= 0) {
                    prevProv[r] = pv;
                    setProv(r, -1, y);
                }
                prevOwner[r] = old;
                occSince[r] = y;
            }
            owner[r] = p;
            log.push(r, y, p);
            if (old >= 0) {
                if (P[old].n === 1)
                    trackCountry(P[old], -1);
                P[old].n--;
            }
            if (p >= 0) {
                P[p].heldRegions.add(r);
                if (P[p].n === 0)
                    trackCountry(P[p], 1);
                P[p].n++;
                if (P[p].rebel)
                    P[p].lastRebelGain = y;
                if (P[p].n > P[p].peakN) {
                    P[p].peakN = P[p].n;
                    P[p].peakYear = y;
                }
            }
            const nl = p >= 0 ? P[p].lin : -1, ol = old >= 0 ? P[old].lin : -1;
            if (nl !== ol)
                linOwnSince[r] = y;
        }
        // 整批处理疆域继承：同一省被不同国家分走时，按实际去向拆分，
        // 治所所在部分延续原省，其余部分成为新省。整省易主则保留原省身份。
        function inheritRegions(moves, y) {
            const dest = new Map(moves.filter(([r, p]) => owner[r] !== p));
            if (!dest.size)
                return;
            const affected = new Set();
            for (const r of dest.keys())
                if (prov[r] >= 0)
                    affected.add(prov[r]);
            for (const v of affected) {
                const X = PV[v], groups = new Map();
                for (let r = 1; r <= nR; r++)
                    if (prov[r] === v) {
                        const p = dest.has(r) ? dest.get(r) : owner[r];
                        if (!groups.has(p))
                            groups.set(p, []);
                        groups.get(p).push(r);
                    }
                let keepOwner = dest.has(X.seat) ? dest.get(X.seat) : owner[X.seat];
                if (!groups.has(keepOwner) || keepOwner < 0)
                    keepOwner = [...groups.keys()].find(p => p >= 0);
                for (const [p, regs] of groups) {
                    if (p < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    if (p === keepOwner) {
                        provOwner(v, p, y, 'inherit');
                        continue;
                    }
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                        continue;
                    }
                    const nv = newProv(y, p, seat, 'split', [v]);
                    for (const r of regs)
                        setProv(r, nv, y);
                }
                if (X.n && prov[X.seat] !== v) {
                    const regs = [];
                    for (let r = 1; r <= nR; r++)
                        if (prov[r] === v)
                            regs.push(r);
                    const seat = seatRegion(regs, y);
                    if (seat < 0) {
                        for (const r of regs)
                            setProv(r, -1, y);
                    }
                    else {
                        X.seat = seat;
                        X.seats.push([y, seat]);
                        X.seatCities.push([y, seatCity(seat, y)]);
                    }
                }
            }
            for (const [r, p] of dest)
                setOwner(r, p, y, true);
        }
        function releaseTribes(p, regs, y) {
            if (!regs.length)
                return;
            inheritRegions(regs.map(r => [r, -1]), y);
            ev(y, 'tribalFree', { p, r: regs[0], n: regs.length, regions: regs });
        }
        function inheritOwned(from, to, y) {
            const moves = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] === from)
                    moves.push([r, to]);
            inheritRegions(moves, y);
        }
        // 城陷、分裂或旧城消失时不能等待下一次复核。先在尚存的本土核心内找能供养朝廷的城镇。
        function coreRefuge(q, regions, y, finalSeats) {
            let choice = -1, residents = G.HistoryAdministration.minTownPopulation - 1;
            for (const r of regions) {
                if (!coreDistrict(q, r, y)) continue;
                const i = finalSeats ? finalSeats[r] : bigCity(r, y);
                if (i < 0 || C.cities[i].tier === 'site') continue;
                const n = capitalPopulation(i, y);
                if (n > residents) { choice = i; residents = n; }
            }
            return choice;
        }
        function moveCapital(p, y, why, to) {
            const q = P[p];
            if (to === undefined) {
                const city = coreRefuge(q, ownedRegions(p), y);
                if (city >= 0)
                    return recordCapital(q, y, why, C.cities[city].r, city);
            }
            let best = to === undefined ? -1 : to, bv = -1;
            if (best < 0)
                for (let r = 1; r <= nR; r++)
                    if (owner[r] === p) {
                        const v = regionPop(r, y) + R.weight[r] * 1e-3;
                        if (v > bv) {
                            bv = v;
                            best = r;
                        }
                    }
            if (best < 0 || (best === q.cap && why !== 'found'))
                return;
            recordCapital(q, y, why, best, bigCity(best, y));
        }
        function recordCapital(q, y, why, r, city, move) {
            if (q.cap === r && q.caps.at(-1).city === city)
                return;
            q.lastCapMove = y;
            q.cap = r;
            q.caps.push({ year: y, city, r });
            if (q.peakN >= 3 && city >= 0)
                ev(y, 'capital', { p: q.id, city, r, why, move });
        }
        function kill(q, y, by, kind) {
            const Q = P[q];
            if (Q.died !== null)
                return;
            Q.died = y;
            if (by >= 0 && P[by] && !P[by].rebel)
                redirectRebels(q, by, y, -1);
            Q.coreAtDeath = historicalCores(Q.heldRegions, coreLin, Q.lin);
            Q.heldRegions.clear();
            if (by >= 0) {
                Q.children.push({ id: by, kind: kind === 'integrate' || kind === 'nomadic' ? 'conquer' : kind || 'conquer' });
                if (Q.peakN >= 3 && kind !== 'integrate')
                    ev(y, 'annex', { p: by, q, r: Q.cap, n: Q.peakN });
            }
            else if (kind !== 'quiet' && Q.peakN >= 3)
                ev(y, 'perish', { p: q, r: Q.cap }); // 失去最后的疆土而亡
            if (Q.crown !== undefined) {
                const s = Q.crown;
                uncrown(q, y);
                const B = by >= 0 ? P[by] : null; // 帝统：灭其国者若是同一文化圈的大国（或整国入主的外族），承袭帝统
                if (B && B.died === null && B.crown === undefined && !B.rebel && B.liege < 0 && !B.republic && (sphereOf(B) === s || kind === 'nomadic') && B.n >= 0.5 * EMPN && !crownOf.has(s))
                    crown(by, y, kind === 'nomadic' ? 'nomad' : 'conquer', q, s);
            }
        }
        // ---------- 帝统：帝国不是一种政体，而是文化圈里最高的法理名分（天无二日）——同一文化圈同一时间只有一个帝号，全世界的帝国也有定数；
        //            称帝要先成为本文化圈首屈一指的大国；帝号一旦确立便是法理，国势衰微也不失去，只随亡国、称臣而废，或由改朝换代、承袭、复国传下去 ----------
        const crownOf = new Map(); // 文化圈 → 当前的帝统所在
        const EMPMAX = clamp(Math.round(((opt.cultureNames && opt.cultureNames.length) || 12) / 3), 2, 7);
        // 法理圈 = 文化库（文化组）× 大陆：用同一个文化库的各文明共享一套名号与法统，同一块大陆上只容一个帝号（自定义世界常让几个文明共用一个库）；
        // 隔海的另一块大陆、海岛自成一圈（如日本之于中国）。入主定居的政权争的是所入主之地的帝统
        // 不同种族可以使用同一套姓名，不能因此合并文明圈或继承王朝。
        const libKeyOf = c => {
            const lib = cultureDef(c);
            return lib ? 'lib:' + speciesOf(c) + ':' + lib.id : 'civ:' + c;
        };
        const civOfSphere = q => q.settled !== undefined && q.settledCiv !== undefined && q.settledCiv !== -1 ? q.settledCiv : q.civ;
        const sphereOf = q => { const c = civOfSphere(q); return c === -1 ? -1 : libKeyOf(c) + '@' + R.landComp[q.cap]; };
        const sphereCivs = q => { const c = civOfSphere(q), key = libKeyOf(c), lc = R.landComp[q.cap], out = []; if (c < 0)
            return [c]; (opt.cultureNames || []).forEach((_, k) => { const hr = D.hearthR ? D.hearthR[k] : 0; if (libKeyOf(k) === key && (!hr || R.landComp[hr] === lc))
            out.push(k); }); if (!out.includes(c))
            out.unshift(c);
        else {
            out.splice(out.indexOf(c), 1);
            out.unshift(c);
        } return out; };
        function crown(p, y, how, from, s) { const q = P[p]; if (s === undefined)
            s = sphereOf(q); q.crown = s; q.crownS = s; crownOf.set(s, p); (q.emp = q.emp || []).push(y, null); if (how)
            ev(y, 'crown', { p, q: from, r: q.cap, how, sc: sphereCivs(q) }); }
        const lostAt = new Map(); // 文化圈 → [年份, 失去帝号者]：同一步里继起称帝的，与之对齐到同一月
        function uncrown(p, y, why, by) { const q = P[p]; if (q.crown === undefined)
            return; if (crownOf.get(q.crown) === p)
            crownOf.delete(q.crown); lostAt.set(q.crown, [y, p]); delete q.crown; q.emp[q.emp.length - 1] = y; if (why)
            ev(y, 'uncrown', { p, q: by, r: q.cap, why }); }
        const KINGN = Math.max(4, Math.round(3 * scale)); // 由公国晋为王国的规模
        function crownStep(y, alivePs, cs) {
            for (const [s, p] of [...crownOf])
                if (P[p].died !== null)
                    uncrown(p, P[p].died);
            const top = new Map();
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.rebel || !q.n)
                    continue;
                const s = sphereOf(q);
                if (!top.has(s) || q.n > top.get(s))
                    top.set(s, q.n);
            }
            const cand = [];
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.rebel || !q.n)
                    continue;
                if (q.king === undefined && q.n >= KINGN) {
                    q.king = y;
                    if (y > q.born && !q.rtype)
                        ev(y, 'regal', { p, r: q.cap });
                } // 起义军割据成国：直接称王，不记“晋为王国” // 公国 → 王国
                if (q.crown !== undefined || q.liege >= 0 || q.republic)
                    continue;
                const s = sphereOf(q);
                if (s === -1 || crownOf.has(s) || q.n < top.get(s))
                    continue; // 须是本文化圈首屈一指的大国
                const nom = nomadAt(q, y);
                if (nom ? !(cs[p] >= 3 && q.horde !== undefined && q.n >= 0.33 * EMPN) : !(cs[p] >= 5 && q.n >= EMPN))
                    continue; // 游牧帝国：大汗号令诸部即可称尊
                cand.push(p);
            }
            cand.sort((a, b) => P[b].n - P[a].n || a - b);
            for (const p of cand) {
                if (crownOf.size >= EMPMAX + (nomadAt(P[p], y) ? 1 : 0))
                    continue;
                const s = sphereOf(P[p]);
                if (crownOf.has(s))
                    continue;
                const la = lostAt.get(s);
                crown(p, y, 'proclaim', la && la[0] === y ? la[1] : undefined);
            } // 草原帝国来去匆匆，可以多占一席
        }
        // Only bounded, reachable unclaimed pockets can be incorporated. Borders of
        // existing states change through recorded political or military actions.
        const rndFrontier = mulberry32((h.seed | 0) + 79147);
        const rndFoundOrder = mulberry32((h.seed | 0) + 81473), rndFound = mulberry32((h.seed | 0) + 81479);
        function incorporatePockets(y, cap) {
            const countryArea = new Float64Array(P.length);
            let totalArea = 0;
            for (let r = 1; r <= nR; r++) {
                totalArea += R.area[r];
                if (owner[r] >= 0)
                    countryArea[owner[r]] += R.area[r];
            }
            const provinceReach = new Map(), capitalReach = new Map();
            const edgeDays = (edge, id) => administration.roadYear[id] <= y ? Math.min(G.HumanAnchors.travelDays(edge, null, null), edge.km / opt.admin.road * (1 + .05 * Math.max(0, edge.rough || 0))) : G.HumanAnchors.travelDays(edge, null, null);
            const entryDays = (p, r) => {
                const v = prov[r], X = v >= 0 ? PV[v] : null;
                if (X && X.abolished === null && owner[X.seat] === p && seatCity(X.seat, y) >= 0) {
                    if (!provinceReach.has(v))
                        provinceReach.set(v, administration.reachable({ seat: X.seat, id: v, owner, prov, year: y }));
                    return provinceReach.get(v).get(r) ?? Infinity;
                }
                if (!capitalReach.has(p)) {
                    const dist = new Map([[P[p].cap, 0]]), queue = new R.Heap(32);
                    queue.push(P[p].cap, 0);
                    while (queue.n) {
                        const a = queue.pop(), cost = queue.top;
                        if (dist.get(a) !== cost)
                            continue;
                        for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                            const b = R.nbr[k], edge = R.edges[R.eid[k]];
                            if (edge.sea || owner[b] !== p)
                                continue;
                            const days = cost + edgeDays(edge, R.eid[k]);
                            if (days > administration.budget || days >= (dist.get(b) ?? Infinity))
                                continue;
                            dist.set(b, days);
                            queue.push(b, days);
                        }
                    }
                    capitalReach.set(p, dist);
                }
                return capitalReach.get(p).get(r) ?? Infinity;
            };
            const candidates = G.HistoryTerritory.pockets({ R, owner,
                eligible: r => R.area[r] > 0,
                live: p => P[p].died === null && !P[p].rebel && P[p].n > 0,
                maxRegions: p => Math.min(8, Math.max(1, Math.floor(P[p].n * .15))),
                maxArea: p => Math.max(totalArea / Math.max(1, nR), countryArea[p] * .15),
                budget: p => administration.budget,
                entryDays,
                edgeDays: edge => G.HumanAnchors.travelDays(edge, null, null)
            });
            const grouped = new Map();
            for (const pocket of candidates) {
                if (pocket.regions.some(r => nwBlock(pocket.owner, r, y)))
                    continue;
                let regions = grouped.get(pocket.owner);
                if (!regions)
                    grouped.set(pocket.owner, regions = []);
                for (const r of pocket.regions) {
                    setOwner(r, pocket.owner, y);
                    regions.push(r);
                }
            }
            for (const [p, regions] of grouped)
                ev(y, 'territoryIntegrate', { p, r: regions[0], n: regions.length, regions });
            // 陆上相邻的居民区可逐步归附文明政权；部族原有文化不会因此立即改变。
            // 须从稳定边境出发，且在行政可达范围内；先收集候选，避免同一轮连锁扩张。
            const offers = new Map();
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || y - linOwnSince[r] < TICK || !habitable(r) || !human.total(r))
                    continue;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    const a = R.nbr[k], p = owner[a], edge = R.edges[R.eid[k]];
                    if (edge.sea || p < 0 || nwBlock(p, r, y) || P[p].died !== null || P[p].rebel || P[p].coh < .6 || !Number.isFinite(cap[p]) || P[p].n >= cap[p] * 1.5 || sg[P[p].cap] < 3 || y - linOwnSince[a] < 30)
                        continue;
                    const days = entryDays(p, a) + edgeDays(edge, R.eid[k]);
                    if (days > administration.budget)
                        continue;
                    const chance = cult[r] === rulingCultureAt(P[p], y) ? .80 : cult[r] === -1 ? .32 : .06;
                    const score = chance / (1 + days / administration.budget);
                    let list = offers.get(p);
                    if (!list)
                        offers.set(p, list = []);
                    const prev = list.find(o => o.r === r);
                    if (!prev)
                        list.push({ r, chance, score });
                    else if (score > prev.score)
                        prev.score = score;
                }
            }
            for (const [p, list] of offers) {
                list.sort((a, b) => b.score - a.score || a.r - b.r);
                for (const offer of list.slice(0, 2))
                    if (owner[offer.r] < 0 && P[p].n < cap[p] * 1.5 && rndFrontier() < offer.chance) {
                        setOwner(offer.r, p, y);
                        ev(y, 'frontierAffiliation', { p, r: offer.r });
                    }
            }
        }
        // ---------- 天下帝国：古典时代世上同时并立三四个大帝国（如罗马、安息、贵霜、汉）；帝国盛极而衰、或随封建时代到来从内部瓦解，
        //            名额空出后另有新兴强国补上；封建时代偶有雄主重整诸侯、再造一统（加洛林、隋唐），终又分崩——分久必合、合久必分 ----------
        const IMPK = habN >= 1300 ? 4 : 3; // 同时并立的帝国数
        // 行政容量（见每轮国力计算后）：行政半径取投送距离的一半；容量的硬上限以“本世界一国的平均规模”为单位（以行政负担计，紧凑疆域每块约 1.5）——
        // 古典帝国至多约抵八到十个寻常国家，近代大国二十来个；所选国家越多、世界越分裂，大国的绝对上限随之收紧。另有一道按全世界可居土地计的上限
        const ADM_KM_K = 0.5, ADM_RPC = [0, 0, 2, 3, 5, 10, 7, 20, 26], ADM_SHARE = [0, 0, 0.02, 0.025, 0.04, 0.065, 0.045, 0.1, 0.14];
        const admShareK = clamp(Math.pow(80 / targetCountries, 0.35), 0.75, 1.6);
        // 1.6.5 治国之能：每个政权各有一份长期的组织能力（对数正态，少数政权远胜常人），官僚传统与帝国名分再加一层。
        // 同样的时代与地理里，于是有横跨一方的大国，也有许多守着一两省的小国——参照地球上大国与小邦并存的规模分布
        const craftOf = q => {
            if (q.craft === undefined) {
                const r1 = mulberry32((h.seed | 0) ^ Math.imul(q.id + 1, 0x9e3779b1)), u = Math.max(1e-9, r1()), v = r1();
                q.craft = clamp(Math.exp(0.7 * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)), 0.4, 3.5);
            }
            return q.craft;
        };
        const IMP_SEP = 1250 * geographicScale; // 帝国的都城彼此相距（太近的两强只能争霸，不能并立）
        const imperial = new Map(), impLog = []; // p → { since, life, kind: 'classical' | 'reunify', n, peak }
        const partitions = [], bids = new Map();
        const bidRoll = mulberry32((h.seed | 0) + 90247);
        function reunionStep(y) {
            for (let i = partitions.length - 1; i >= 0; i--) {
                const part = partitions[i];
                if (y < part.from + 30) continue;
                const expired = y >= part.from + 520;
                if (!part.bid && !expired && worldEra(y) < 6 && sg[part.seat] < 6) continue;
                const shares = new Map();
                for (const r of part.land) {
                    const ruler = owner[r];
                    if (ruler >= 0) shares.set(ruler, 1 + (shares.get(ruler) || 0));
                }
                if (part.bid) {
                    const bid = part.bid, q = P[bid.p], n = shares.get(bid.p) || 0;
                    const done = q.died === null && q.liege < 0 &&
                        n >= Math.max(bid.initial + 2, Math.ceil(.68 * part.land.size));
                    if (!done && q.died === null && q.liege < 0 && n && !expired && y < bid.year + 280) continue;
                    bids.delete(bid.p);
                    ev(y, done ? 'reunionWon' : 'reunionFailed', { p: bid.p, q: part.realm, r: part.seat,
                        regions: [...part.land].filter(r => owner[r] === bid.p), n, target: part.land.size });
                    if (done && !imperial.has(bid.p) && n >= EMPN) {
                        imperial.set(bid.p, { since: y, life: 210 + 180 * bidRoll(), kind: 'reunify', n: q.n, peak: q.n, shown: true });
                    }
                    partitions.splice(i, 1);
                } else if (expired) {
                    partitions.splice(i, 1);
                } else {
                    let best = -1, power = 0;
                    for (const [p, n] of shares) {
                        const q = P[p];
                        if (q.rebel || q.died !== null || q.liege >= 0 || !part.heirs.has(p) || bids.has(p) ||
                            n < 2 || n > .64 * part.land.size || q.coh < .37) continue;
                        const score = n * (.5 + q.coh) * (.8 + .2 * craftOf(q)) * (.7 + .6 * bidRoll());
                        if (score > power) { best = p; power = score; }
                    }
                    if (best < 0 || bidRoll() > .18 + .16 * P[best].coh) continue;
                    part.bid = { p: best, year: y, initial: shares.get(best) };
                    bids.set(best, part);
                    ev(y, 'reunionBid', { p: best, q: part.realm, r: P[best].cap, n: shares.get(best), target: part.land.size });
                }
            }
        }
        const rndImp = mulberry32((h.seed | 0) + 60607);
        const impB = p => { const I = imperial.get(p); return !I ? 0 : I.kind === 'reunify' ? 0.85 : 1; }; // 帝国之势
        function imperialStep(y, alivePs, pw, cs, modP) {
            // 1. 帝国的名分随国统传下（改朝换代、起义入主、外族整国入主）；称臣、疆土丧失过半、气数已尽则失去
            for (const [p, I] of [...imperial]) {
                const q = P[p];
                if (q.died !== null) {
                    imperial.delete(p);
                    let succ = -1;
                    for (const X of P)
                        if (X.died === null && X.n >= 0.5 * I.n && !X.rebel && X.liege < 0 && (X.lin === q.lin || q.children.some(c => c.id === X.id && c.kind !== 'split' && c.kind !== 'secede' && c.kind !== 'revolt'))) {
                            if (succ < 0 || X.n > P[succ].n)
                                succ = X.id;
                        }
                    if (succ >= 0 && !imperial.has(succ))
                        imperial.set(succ, Object.assign({}, I, { n: P[succ].n }));
                    continue;
                }
                I.n = q.n;
                I.peak = Math.max(I.peak || 0, q.n);
                if (!I.shown && q.n >= EMPN) {
                    I.shown = true;
                    ev(y, 'imperium', { p, r: q.cap, n: q.n, form: I.kind, sc: sphereCivs(q) });
                } // 疆土成了气候才载入史册
                const stage = cs[p] || sg[q.cap], age = y - I.since;
                let end = null;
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
                            b += R.weight[r];
                            if (sg[r] >= 6)
                                a += R.weight[r];
                        }
                    if (b > 0 && a > 0.35 * b)
                        end = 'era';
                }
                else if (I.kind === 'reunify' && stage >= 7) {
                    I.kind = 'modern';
                    I.life = Infinity;
                } // 再造一统的帝国步入前近代：转为近代大国（奥斯曼、清式的延续）
                else if (age > I.life)
                    end = 'age'; // 盛极而衰（近代大国没有定数）
                if (!end)
                    continue;
                imperial.delete(p);
                if (end === 'age' || end === 'shrink') {
                    q.coh = Math.min(q.coh, 0.14 + 0.08 * rndImp());
                    q.impFall = y;
                    if (I.shown)
                        ev(y, 'imperialFall', { p, r: q.cap, why: end, n: q.n, peak: I.peak, form: I.kind });
                }
                else if (end === 'era') {
                    q.impFall = y;
                    if (I.kind === 'classical' && !q.antique && I.shown) {
                        q.antique = y;
                        q.coh = Math.min(q.coh, 0.12 + 0.12 * rndImp());
                        ev(y, 'eraCrisis', { p, r: q.cap, why: crisisWhy(p, rndImp() < 0.35), n: q.n });
                    }
                }
            }
            if ((y / TICK) % 5 === 0)
                impLog.push([y, [...imperial].map(([p, I]) => [p, P[p].n, I.kind[0]])]);
            // 2. 名额空出：古典阶段（或封建时代雄踞本文化圈的大国）里最强的一国崛起为帝国，都城须与现有的帝国相距足够远；
            //    世界进入前近代、或到了向现在收束的年代，不再有新的帝国兴起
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
            const oldOpen = oldN < IMPK && worldEra(y) < 7 && y < convStart, modOpen = modN < IMPK + 2 && y < E - 100;
            if (!oldOpen && !modOpen)
                return;
            const cand = [];
            for (const p of alivePs) {
                const q = P[p];
                if (imperial.has(p) || q.died !== null || q.rebel || q.liege >= 0 || !q.n || looseAt(q, y) || nomadAt(q, y) || (isNW(q.cap) && (cs[p] < 7 || typeOfCult(q.civ) === 'new-world')) || (q.impFall !== undefined && y - q.impFall < 250))
                    continue;
                const X = eraOf(cs[p]);
                if (!X.imp)
                    continue;
                const modern = cs[p] >= 7;
                if (modern ? !modOpen : !oldOpen)
                    continue;
                let near = false;
                for (const o of imperial.keys())
                    if (kmBetween(P[o].cap, q.cap) < IMP_SEP * (modern ? 0.8 : 1)) {
                        near = true;
                        break;
                    }
                if (near)
                    continue;
                if (modern) {
                    if (q.n < Math.max(3 * KINGN, 2 * regionsPerCountry) || q.coh < 0.5)
                        continue;
                    cand.push([p, pw[p] * (1.8 - 1.4 * (q.rugNow || 0.5)), 'modern']);
                }
                else if (X.imp >= 1) {
                    if (q.n < 2 * KINGN || q.coh < 0.45)
                        continue;
                    cand.push([p, pw[p] * (1.8 - 1.4 * (q.rugNow || 0.5)), 'classical']);
                }
                else {
                    if (reunN >= Math.max(1, IMPK - 2) || q.n < 2 * KINGN || q.coh < 0.6 || rndImp() > 0.05)
                        continue;
                    cand.push([p, pw[p] * 0.8 * (1.5 - (q.rugNow || 0.5)), 'reunify']);
                }
            }
            if (!cand.length)
                return;
            cand.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
            const [p, , kind] = cand[0], q = P[p];
            imperial.set(p, { since: y, life: kind === 'classical' ? 380 + 320 * rndImp() : kind === 'modern' ? Infinity : 180 + 160 * rndImp(), kind, n: q.n, peak: q.n, shown: false });
            q.coh = Math.max(q.coh, 0.85);
        }
        // 帝国兵威所及：接壤的弱小邻邦慑服归附（古典时代并入版图，封建时代多为附庸），不经大战
        function imperialAbsorb(y, pw, cs) {
            const slow = consolidate() ? 1 : 0.15; // 收束期：国家已不多于目标时并得慢些
            for (const [p, I] of imperial) {
                const q = P[p];
                if (q.died !== null || !q.n || (q.admFill || 0) >= 0.95)
                    continue; /* 行政容量将满：无力再收邻邦 */
                const b = impB(p);
                const seen = new Set();
                for (let a = 1; a <= nR; a++) {
                    if (owner[a] !== p)
                        continue;
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const v = owner[R.nbr[k]];
                        if (v < 0 || v === p || seen.has(v))
                            continue;
                        seen.add(v);
                        const V = P[v];
                        if (V.died !== null || V.rebel || imperial.has(v) || looseAt(V, y) || (V.liege >= 0 && V.liege !== p) || V.n > Math.max(4, (I.kind === 'modern' ? 0.25 : 0.15) * q.n) || pw[v] * (I.kind === 'modern' ? 3 : 4) > pw[p] || y - V.born < 30)
                            continue;
                        if (P.some(X => X.died === null && X.liege === v))
                            continue;
                        const mV = rug[V.cap] - 0.5;
                        if (rndImp() > 0.12 * b * slow * (1 - 1.2 * mV) * (I.kind === 'modern' ? (V.civ === q.civ ? 2.2 : 0.8) : 1))
                            continue; // 近代大国：同族诸邦归于一统（德意志、意大利式的统一）
                        if ((feudal(cs[p], y) || mV > 0.15) && V.liege < 0) {
                            setLiege(v, p, y, 'submit');
                            continue;
                        } // 封建时代、或据守山地的小邦：只称臣为附庸
                        if (mV > 0.15)
                            continue;
                        if (V.liege >= 0)
                            setLiege(v, -1, y, 'annexV', true);
                        const first = V.cap;
                        inheritOwned(v, p, y);
                        kill(v, y, p, 'integrate');
                        ev(y, 'subjugate', { p, q: v, r: first });
                    }
                }
            }
        }
        // 城邦向海外殖民：沿海的城邦把移民送过海，在蛮荒之地的海岸建立新的城邦（腓尼基、希腊式的殖民城邦）
        function apoikiaStep(y, cs) {
            const tried = new Set();
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || tried.has(p) || !R.coast[a])
                    continue;
                const q = P[p];
                if (q.died !== null || q.rebel || looseAt(q, y) || nomadAt(q, y) || cs[p] < 3 || cs[p] > 4 || isNW(q.cap))
                    continue;
                tried.add(p);
                const sea = typeOfCult(q.civ) === 'maritime' ? 2 : polStyle(q) === 'mercantile' ? 1.6 : 1;
                if (rndFound() > 0.06 * sea * (cs[p] === 3 ? 1 : 0.6))
                    continue;
                if (!foundSlots())
                    return;
                const range = SEA_KM[cs[p]] * (0.9 + 0.5 * sea);
                let best = -1, bs = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== p || !R.coast[r])
                        continue;
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const b = R.nbr[k], ed = R.edges[R.eid[k]];
                        if (ed.km > range)
                            continue;
                        const o = owner[b];
                        if (o >= 0 && !looseAt(P[o], y))
                            continue;
                        if (sg[b] < 3 || !habitable(b) || !human.total(b) || isNW(b) || !cityIn[b].some(i => alive(C.cities[i], y)))
                            continue;
                        const sc = (R.weight[b] + 0.05) / (1 + ed.km / 300) * (1 + rndFound() * 0.5);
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
                const c = newPolity(y, best, [{ id: p, kind: 'colony' }], civ);
                P[c].cityBorn = true;
                P[c].colonyOf = p;
                P[c].coh = 0.8;
                P[c].nomad = false;
                setOwner(best, c, y);
                ev(y, 'apoikia', { p: c, q: p, r: best, city: bigCity(best, y) });
            }
        }
        // ---------- 时间轴 ----------
        let ys = Infinity;
        for (const cr of D.cradles)
            ys = Math.min(ys, Y[3 * NN + cr.region]);
        for (let r = 1; r <= nR; r++)
            ys = Math.min(ys, Y[3 * NN + r]);
        ys = Math.min(E, Math.max(0, Math.floor((isFinite(ys) && ys < 1e8 ? ys : E * 0.3) / TICK) * TICK));
        // 收束期：末尾约一成半的年代（至少三百年），国家数量从这时起才向目标收拢
        convStart = Math.max(ys + TICK, Math.floor((E - Math.max(300, Math.round((E - ys) * 0.15))) / TICK) * TICK);
        // 历史一路自由推演到现在：不再向事先生成的地图收拢；现在的政治地图由历史的终局写回（见 apply.js）
        const T0 = E + TICK, TG = Infinity;
        const v = new Float64Array(nR + 1);
        const habitable = r => R.weight[r] > 0 && !peoples.closed[r];
        const ancientFallen = new Set();
        const NAMEBIG = 8 * scale;
        const EMPN = Math.round(20 * scale); // 称帝所需的规模
        const stepStage = y => {
            for (let r = 1; r <= nR; r++) {
                let s0 = sg[r];
                while (s0 < 8 && Y[(s0 + 1) * NN + r] <= y)
                    s0++;
                sg[r] = s0;
                // 承载之限随发展阶段逐步抬高：两个阶段之间按进度等比过渡；停在本阶段的地方，农具与水利的改良只能再多养活一成二
                const a = s0 ? Y[s0 * NN + r] : 0, b = s0 < 8 ? Y[(s0 + 1) * NN + r] : 1e9;
                let k = CAPK[s0];
                if (s0 < 8)
                    k *= b < 1e8 ? Math.pow(CAPK[s0 + 1] / CAPK[s0], clamp((y - a) / Math.max(1, b - a), 0, 1)) : 1 + 0.12 * clamp((y - a) / 1000, 0, 1);
                capK[r] = k;
            }
        };
        // 区块人口逐十年记账（与展示用的细采样同一套年份：0、10、20 …… 现在）：人口图、城市人口、国家户口都读这一本
        const PSTEP = 10, nTp = Math.ceil(E / PSTEP) + 1, popRec = new Float32Array((nR + 1) * nTp);
        const pIdx = y => y >= E ? nTp - 1 : Math.max(0, Math.min(nTp - 1, Math.round(y / PSTEP))); // 末点是“现在”（现在不一定是十的整数倍）
        const recordPop = y => {
            const j = pIdx(y);
            for (let r = 1; r <= nR; r++) {
                if (peoples.closed[r] && human.total(r)) throw Error('魔灾封闭区出现居民');
                popRec[r * nTp + j] = human.total(r);
            }
            if (y < E) peoples.census(y);
        };
        const recPopAt = (r, y) => popRec[r * nTp + pIdx(y)];
        // Sparse tribal leagues can emerge before the first city-state.
        for (let y = 0; y < ys; y += TICK) {
            stepStage(y);
            stepHuman(y);
            stepCR(y, 0);
            if (y > 0 && y % 30 === 0) formLoose(y, false);
            flushShocks(y);
            recordPop(y);
            if (y % 100 === 0 || peoples.changed(y))
                recordHuman(y);
        }
        // ---------- 国家的户口：每十年按当年疆域合计；同一片疆土上的户口大增大减写进编年史，并写明是谁、为什么 ----------
        let prevCum = null, prevCum2 = null, prevCumYear = -1;
        function trackPolityPop(y) {
            const pop = new Float64Array(P.length), regs = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                pop[p] += human.total(r);
                let L = regs.get(p);
                if (!L)
                    regs.set(p, L = []);
                L.push(r);
            }
            for (const [p, L] of regs) {
                const q = P[p];
                (q.pops || (q.pops = [])).push(y, Math.round(pop[p]));
            }
            if (y % 50 || y - ys < 100)
                return;
            let world = 0;
            for (let r = 1; r <= nR; r++)
                world += human.total(r);
            const minPop = Math.max(2e5, world * 0.004);
            for (const [p, L] of regs) {
                const q = P[p];
                if (q.rebel || q.died !== null || q.org == null || L.length < 3)
                    continue;
                const now = pop[p];
                // 五十年前同一片疆土上的户口：扣除疆域变化，只看人口本身的消长
                let then = 0, then2 = 0, capT = 0;
                for (const r of L) {
                    then += recPopAt(r, y - 50);
                    then2 += recPopAt(r, y - 100);
                    capT += carryOf(r);
                }
                const cause = new Float64Array(NS);
                if (prevCum && prevCumYear === y - 50)
                    for (const r of L)
                        for (let c = 0; c < NS; c++)
                            cause[c] += cumShock[r * NS + c] - prevCum[r * NS + c];
                const shocked = cause.reduce((a, b) => a + b, 0);
                if (then >= minPop && now < 0.8 * then && y - (q.lastDepop || -1e9) >= 100) {
                    q.lastDepop = y;
                    ev(y, 'depop', { p, r: q.cap, a: Math.round(then), b: Math.round(now), c: Array.from(cause, Math.round), span: 50 });
                }
                else if (then2 >= minPop && now >= 1.15 * then2 && q.born <= y - 100 && shocked < 0.05 * then2 && y - (q.lastProsper || -1e9) >= 200 && y - (q.lastDepop || -1e9) >= 100) {
                    q.lastProsper = y;
                    ev(y, 'prosper', { p, r: q.cap, a: Math.round(then2), b: Math.round(now), full: now >= 0.9 * capT, span: 100 });
                }
            }
            prevCum2 = prevCum;
            prevCum = Float64Array.from(cumShock);
            prevCumYear = y;
        }
        // 古典秩序崩解的缘由要与人口账本对得上：近几十年境内瘟疫死者过半成户口才说“大疫流行”，草原强邻或边地用兵才说“诸族内侵”，否则是豪强割据
        function crisisWhy(p, barbarian) {
            const base = prevCum2 || null;
            let pop = 0, plague = 0;
            for (let r = 1; r <= nR; r++) {
                if (owner[r] !== p)
                    continue;
                pop += human.total(r);
                const b = r * NS + 3;
                plague += cumShock[b] - (base ? base[b] : 0);
            }
            if (plague >= 0.05 * pop)
                return 'plague';
            return barbarian ? 'barbarian' : 'warlord';
        }
        // ---------- 思潮与国力：军事思潮决定战场上的优势，治理思潮决定官僚体系的水平；只是加成，人口与疆土仍是根本 ----------
        const IDX = {};
        D.IDEAS.forEach((I, k) => IDX[I.id] = k);
        const MILW = { iron: 1, feudal: 0.5, gunpowder: 1.5, manufactory: 0.5 }, ADMW = { bureau: 1, law: 0.5, coin: 0.5, academy: 0.5, print: 0.5 };
        if (opt.magic) ADMW.mageGuild = .35;
        const has = (id, r, y) => IDX[id] !== undefined && D.ideaA[IDX[id] * NN + r] <= y;
        const milAt = (r, y) => { let m = 0; for (const id in MILW)
            if (has(id, r, y))
                m += MILW[id]; return m; };
        const admAt = (r, y) => { let m = 0; for (const id in ADMW)
            if (has(id, r, y))
                m += ADMW[id]; return m; };
        const ideaShare = new Float64Array(D.IDEAS.length);
        let shareYear = -1e9, totW = 0;
        for (let r = 1; r <= nR; r++)
            totW += R.weight[r];
        const lagAt = (r, y) => { let n = 0; for (let k = 0; k < D.IDEAS.length; k++)
            if (ideaShare[k] > 0.5 && !D.IDEAS[k].opt && D.ideaA[k * NN + r] > y)
                n++; return n; }; // 世上过半人口已接纳、此地尚未接纳的思潮
        const ruinYears = [...new Set(C.cities.map(c => c.ruined).filter(y => Number.isFinite(y) && y >= ys && y <= E))].sort((a, b) => a - b);
        let ruinCursor = 0;
        const enforceRuinsThrough = y => { while (ruinCursor < ruinYears.length && ruinYears[ruinCursor] <= y) {
            const t = ruinYears[ruinCursor++];
            enforceProvinces(t, null, administration.seaChanges.get(t));
        } };
        // 同盟在本轮战事与政局尘埃落定之后缔结，下轮起适用。名单按入盟、退盟月份查询。
        const rndA = mulberry32((h.seed | 0) + 31337), alliances = [], allyOf = new Map(), recentWar = new Map(), pactEnd = new Map();
        const warKey = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;
        const allianceOf = p => alliances[allyOf.get(p)];
        const allied = (a, b) => allyOf.has(a) && allyOf.get(a) === allyOf.get(b);
        function closeMember(A, p, y) {
            for (const m of A.members)
                if (m !== p)
                    pactEnd.set(warKey(m, p), y);
            A.members.delete(p);
            allyOf.delete(p);
            A.roster.findLast(x => x[0] === p)[2] = y;
        }
        function endAlliance(A, y, why) {
            const [p, q] = A.members;
            for (const m of A.members)
                closeMember(A, m, y);
            A.to = y;
            ev(y, 'allianceEnd', { p, q, a: A.id, why, r: P[p].cap });
        }
        function signAlliance(a, b, against, y) {
            const A = { id: alliances.length, from: y, to: null, against, members: new Set([a, b]), roster: [[a, y, null], [b, y, null]], founders: [a, b] };
            alliances.push(A);
            allyOf.set(a, A.id);
            allyOf.set(b, A.id);
            ev(y, 'alliance', { p: a, q: b, a: A.id, against, r: P[a].cap });
        }
        function allianceStep(y, alivePs, pw, reach) {
            const free = p => P[p].died === null && P[p].n > 0 && P[p].liege < 0;
            const left = new Set();
            for (const id of new Set(allyOf.values())) {
                const A = alliances[id], T = A.against;
                for (const m of A.members) {
                    if (free(m))
                        continue;
                    const why = P[m].died !== null || !P[m].n ? 'perish' : 'vassal';
                    if (A.members.size === 2) {
                        for (const p of A.members) left.add(p);
                        endAlliance(A, y, why);
                        break;
                    }
                    closeMember(A, m, y);
                    ev(y, 'allianceLeave', { p: m, a: A.id, why, r: P[m].cap });
                }
                if (A.to !== null)
                    continue;
                const age = y - A.from;
                let why;
                if (T >= 0 && !free(T))
                    why = 'threat';
                else if (y < E) {
                    let sum = 0;
                    for (const m of A.members)
                        sum += pw[m] || 0;
                    if (T >= 0 && pw[T] < .55 * sum && rndA() < .25)
                        why = 'threat';
                    else if (age > 100 && (T < 0 || pw[T] < 1.3 * sum) && rndA() < .06 * age / 100)
                        why = 'age';
                }
                if (why) {
                    for (const p of A.members) left.add(p);
                    endAlliance(A, y, why);
                }
            }
            if (y === E || (y - ys) % 20)
                return;
            const nb = new Map();
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0)
                    continue;
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const q = owner[R.nbr[k]];
                    if (q < 0 || q === p)
                        continue;
                    let st = nb.get(p);
                    if (!st)
                        nb.set(p, st = new Set());
                    st.add(q);
                }
            }
            const ok = p => free(p) && !P[p].rebel && P[p].horde === undefined && P[p].born < y && !left.has(p);
            const friendly = (a, b) => {
                const key = warKey(a, b);
                return y - (recentWar.get(key) ?? -Infinity) >= 40 && y - (pactEnd.get(key) ?? -Infinity) >= 80;
            };
            const affinity = (a, b) => {
                const faith = rel[P[a].cap];
                return (faith >= 0 && faith === rel[P[b].cap] ? 1.5 : 1) * (P[a].civ === P[b].civ ? 1.25 : 1);
            };
            // 强邻压境时，选有共同边境、文化纽带或互援距离合适的伙伴。扩盟时核对全体成员和共同对手。
            const threats = alivePs.filter(t => ok(t) && P[t].n >= 4).sort((a, b) => pw[b] - pw[a] || a - b).slice(0, 12);
            for (const T of threats) {
                const near = [...(nb.get(T) || [])].filter(p => ok(p) && pw[p] < .7 * pw[T] && (!allyOf.has(p) || allianceOf(p).against === T));
                let best = null;
                for (let i = 0; i < near.length; i++)
                    for (let j = i + 1; j < near.length; j++) {
                        const a = near[i], b = near[j], A = allianceOf(a) || allianceOf(b);
                        if (A) {
                            const newcomer = A.members.has(a) ? b : a;
                            if (allyOf.has(newcomer) || A.members.size >= 5 || [...A.members].some(m => !friendly(m, newcomer)))
                                continue;
                        }
                        else if (!friendly(a, b))
                            continue;
                        const adj = nb.get(a)?.has(b);
                        if (!adj && kmBetween(P[a].cap, P[b].cap) > 2.2 * Math.max(reach[a], reach[b]))
                            continue;
                        const sc = Math.min(2.5, pw[T] / Math.max(1e-6, pw[a] + pw[b])) * (adj ? 1 : .6) * affinity(a, b);
                        if (!best || sc > best.sc)
                            best = { a, b, sc };
                    }
                if (!best || rndA() > .16 * best.sc)
                    continue;
                const { a, b } = best, A = allianceOf(a) || allianceOf(b);
                if (A) {
                    const [p, q] = A.members.has(a) ? [b, a] : [a, b];
                    A.members.add(p);
                    A.roster.push([p, y, null]);
                    allyOf.set(p, A.id);
                    ev(y, 'allianceJoin', { p, q, a: A.id, against: T, r: P[p].cap });
                }
                else
                    signAlliance(a, b, T, y);
            }
            // 即使没有世界强权，势均力敌的邻国也会互保。边境多事时更有动力，同宗同源者优先。
            for (const a of alivePs) {
                if (!ok(a) || allyOf.has(a) || !nb.has(a))
                    continue;
                const near = [...nb.get(a)];
                const embattled = near.some(b => y - (recentWar.get(warKey(a, b)) ?? -Infinity) < 40);
                if (rndA() > (embattled ? .06 : .025))
                    continue;
                let partner = -1, best = 0;
                for (const b of near) {
                    if (!ok(b) || allyOf.has(b) || !friendly(a, b))
                        continue;
                    const ratio = Math.min(pw[a], pw[b]) / Math.max(pw[a], pw[b]);
                    if (ratio < .25)
                        continue;
                    const score = Math.sqrt(ratio) * affinity(a, b);
                    if (score > best) {
                        best = score;
                        partner = b;
                    }
                }
                if (partner >= 0)
                    signAlliance(a, partner, -1, y);
            }
        }
        // 互保只响应防守，攻守同盟也仅联手进攻约定的共同对手。援军从仍有兵可调的接壤地区出发。
        function allyForces(me, foe, b, attacking, stageOf, startOwner) {
            const out = [], A = allianceOf(me);
            if (!A || foe < 0 || (attacking && foe !== A.against))
                return out;
            for (const a of A.members) {
                if (a === me || P[a].died !== null || !P[a].n || P[a].liege >= 0 || a === topLiege(foe))
                    continue;
                let src = -1, edge = -1, strongest = 0;
                for (let k = R.off[b]; k < R.off[b + 1]; k++) {
                    const r = R.nbr[k];
                    if (eSea[k] || owner[r] !== a || startOwner[r] !== a)
                        continue;
                    const strength = military.frontierStrength(r);
                    if (strength > strongest) {
                        strongest = strength;
                        src = r;
                        edge = R.eid[k];
                    }
                }
                if (src >= 0)
                    out.push({ p: a, source: src, edge, stage: stageOf(a), cohesion: P[a].coh });
                if (out.length >= 3)
                    break;
            }
            return out;
        }
        let setbacks = new Map();
        const reportEvery = TICK * Math.max(1, Math.ceil((E - ys) / (60 * TICK)));
        for (let y = ys; y <= E; y += TICK) {
            if (opt.progress && (y - ys) % reportEvery === 0) {
                opt.progress(`历史 · 列国演变（第 ${y} / ${E} 年）`, 0.968 + 0.003 * (y - ys) / Math.max(1, E - ys));
            }
            curY = y;
            // 新占领地在本轮结算时才移交，不能倒过来当作数月前的集结地。
            const startOwner = owner.slice();
            {
                let n = 0;
                for (const q of P)
                    if (q.died === null && q.n > 0 && faded(q) && inQuota(q))
                        n++;
                fadedLive = n;
                if (y >= convStart && convFrom < 0) {
                    convFrom = solidN();
                    fadedFrom = n;
                }
            } // 收束的起点：这一年实际有多少国家、多少松散政体
            enforceRuinsThrough(y);
            stepStage(y);
            // 治理对承载之限的影响：成形的朝廷兴修水利、平抑粮价（治理思潮越多越能养人）；起义军控制区与无主的城邦之地养不了那么多人
            {
                const gk = new Map();
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    let k = 1;
                    if (p >= 0) {
                        const q = P[p];
                        if (q.rebel)
                            k = 0.9;
                        else if (q.org != null) {
                            k = gk.get(p);
                            if (k === undefined) {
                                k = 1 + 0.03 * admAt(q.cap, y);
                                gk.set(p, k);
                            }
                            k *= 0.92 + 0.08 * clamp((y - linOwnSince[r]) / 150, 0, 1);
                        }
                    } // 新附之地田亩未复，久治之地垦殖尽辟
                    else if (sg[r] >= 3)
                        k = 0.85;
                    govK[r] = k * (1 + peoples.strength(p));
                }
            }
            stepHuman(y);
            stepCR(y, 0);
            const fortPopulation = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++)
                fortPopulation[r] = human.total(r);
            fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood });
            military.beginTick({ year: y, food: lastFood, owner, forts: fortManager.forts });
            for (let r = 1; r <= nR; r++) {
                const s0 = sg[r];
                v[r] = (human.total(r) / Math.max(1, h.popTotal) / wmean) * SFV[s0];
            }
            // 古文明衰亡：其政权凝聚力崩溃，随后由继承文明的王朝取代
            D.ancient.forEach((a, ai) => { if (y >= a.fall && !ancientFallen.has(ai)) {
                ancientFallen.add(ai);
                for (const q of P)
                    if (q.died === null && q.civ === -2 - ai)
                        q.coh = 0.05;
            } });
            // 1. 城邦兴起：各大陆当年合格候选轮流尝试，避免区块编号决定先后。
            const landCandidates = new Map();
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || sg[r] < 3 || !habitable(r) || !human.total(r) || !civilized(civOfNew(r)) || (colonialAge !== null && isNW(r)))
                    continue;
                const tp = typeOfCult(civOfNew(r));
                if (!(tp === 'pastoral' && R.pasture[r] >= .35) && !cityIn[r].some(i => alive(C.cities[i], y)))
                    continue;
                const lc = R.landComp[r];
                let list = landCandidates.get(lc);
                if (!list)
                    landCandidates.set(lc, list = []);
                list.push(r);
            }
            const groups = [...landCandidates.values()];
            for (const list of groups)
                for (let i = list.length - 1; i > 0; i--) {
                    const j = Math.floor(rndFoundOrder() * (i + 1));
                    [list[i], list[j]] = [list[j], list[i]];
                }
            for (let i = groups.length - 1; i > 0; i--) {
                const j = Math.floor(rndFoundOrder() * (i + 1));
                [groups[i], groups[j]] = [groups[j], groups[i]];
            }
            let nwN = nwNativeN();
            const nwCap = nwCapAt(y);
            for (let k = 0, more = true; more && foundSlots(); k++) {
                more = false;
                for (const group of groups) {
                    if (k >= group.length)
                        continue;
                    more = true;
                    if (!foundSlots())
                        break;
                    const r = group[k];
                    if (owner[r] >= 0)
                        continue;
                    if (isNW(r) && nwN >= nwCap)
                        continue; // 新大陆：本土政权寥寥，名额有限
                    const roll = rndFound() / (isNW(r) ? .3 : 1), cityAge = sg[r] === 3;
                    if (roll >= (cityAge ? .14 : .08))
                        continue; // 城邦时代：城邦林立
                    let near = false;
                    for (let j = R.off[r]; j < R.off[r + 1]; j++) {
                        const b = R.nbr[j];
                        if (!R.edges[R.eid[j]].sea && owner[b] >= 0 && P[owner[b]].n > 3) {
                            near = true;
                            break;
                        }
                    }
                    // 大国身旁一两块无主的零碎之地、对岸大国近在咫尺的小岛：不另立小国，留给邻国收编（不会出现满地一城之国）
                    if ((near || sg[r] >= 5) && sg[r] >= 4 && (landCompN.get(R.landComp[r]) || 0) > 2 && unownedPocket(r, 3) < 3)
                        continue;
                    if ((landCompN.get(R.landComp[r]) || 0) <= 2) {
                        let cross = false;
                        for (let j = R.off[r]; j < R.off[r + 1]; j++) {
                            const b = R.nbr[j];
                            if (R.edges[R.eid[j]].sea && R.edges[R.eid[j]].km <= 260 && owner[b] >= 0 && P[owner[b]].n >= 3) {
                                cross = true;
                                break;
                            }
                        }
                        if (cross && sg[r] >= 4)
                            continue;
                    }
                    // 群岛：同一文明的岛国就在附近（一程航路以内）时，多半由它渡海拓殖，不在每座小岛上另立一国
                    if (isle(r)) {
                        let kin = false;
                        for (let j = R.off[r]; j < R.off[r + 1]; j++) {
                            if (!eSea[j] || R.edges[R.eid[j]].km > SEA_LINK)
                                continue;
                            const o = owner[R.nbr[j]];
                            if (o >= 0 && P[o].died === null && !P[o].rebel && P[o].civ === civOfNew(r)) {
                                kin = true;
                                break;
                            }
                        }
                        if (kin && rndFound() < .8)
                            continue;
                    }
                    if (roll < (cityAge ? (near ? .05 : .14) : (near ? .03 : .08))) {
                        const p = newPolity(y, r, [], civOfNew(r));
                        P[p].cityBorn = sg[r] <= 3;
                        setOwner(r, p, y);
                        if (nwNatQ(P[p]))
                            nwN++;
                    }
                }
            }
            // 1b. 无主之地上的诸部结成松散政体；已有的部落联盟出现城邑则归于一统
            if ((y - ys) % 30 === 0)
                formLoose(y, false);
            looseRise(y);
            // 2. 国力
            const alivePs = [];
            for (const q of P)
                if (q.died === null && q.n > 0)
                    alivePs.push(q.id);
            const pw = new Float64Array(P.length), cs = new Int8Array(P.length), reach = new Float64Array(P.length), cap = new Float64Array(P.length), ptype = [];
            for (let r = 1; r <= nR; r++)
                if (owner[r] >= 0)
                    pw[owner[r]] += v[r];
            for (const p of alivePs) {
                const q = P[p];
                cs[p] = Math.max(2, sg[q.cap]);
                {
                    const tc = typeOfCult(q.civ);
                    ptype[p] = nomadAt(q) ? 'pastoral' : tc === 'pastoral' ? 'agrarian' : tc;
                } /* 只有仍在游牧的政权才算游牧；定居（含生来定居）的草原文明国家按农耕国家推演 */
                pw[p] = Math.max(0.05, pw[p]) * (0.35 + q.coh);
                const nomadEdge = ptype[p] === 'pastoral' ? Math.max(0, Math.min(1, (7 - cs[p]) / 2)) : 0; // 骑射之利随时代消退，近代早期不再
                if (ptype[p] === 'pastoral')
                    pw[p] *= 1 + 0.8 * nomadEdge; // 全民皆兵：牧民人口虽少，控弦之士多
                reach[p] = REACH[cs[p]] * geographicScale * (1 + 0.6 * nomadEdge) * (0.8 + 0.3 * q.coh);
                cap[p] = Math.max(1, regionsPerCountry * .85, CAP[cs[p]] * scale * geographicScale * geographicScale * (1 + 0.4 * nomadEdge));
                {
                    const X = eraOf(cs[p]);
                    reach[p] *= X.reach;
                    cap[p] *= X.cap;
                    if (v2) { // 1.6.5：治国之能也决定规模上限与投送距离——善治之国能守住更大的疆土
                        const k = craftOf(q);
                        cap[p] *= k;
                        reach[p] *= Math.sqrt(k);
                    }
                }
                if (q.horde !== undefined) {
                    pw[p] *= 1.8;
                    reach[p] *= 1.5;
                    cap[p] = Math.max(cap[p] * 2.5, CAP[5] * scale);
                }
            } // 大汗在位：诸部合一，兵锋所向
            if (y - shareYear >= 50) {
                shareYear = y;
                ideaShare.fill(0);
                for (let r = 1; r <= nR; r++) {
                    const w = R.weight[r];
                    if (!w)
                        continue;
                    for (let k = 0; k < ideaShare.length; k++)
                        if (D.ideaA[k * NN + r] <= y)
                            ideaShare[k] += w;
                }
                for (let k = 0; k < ideaShare.length; k++)
                    ideaShare[k] /= Math.max(1e-9, totW);
            }
            const mil = new Float64Array(P.length), adm = new Float64Array(P.length), lag = new Float64Array(P.length);
            for (const p of alivePs) {
                const c = P[p].cap;
                mil[p] = milAt(c, y);
                adm[p] = admAt(c, y);
                lag[p] = lagAt(c, y);
                P[p].milNow = mil[p];
                P[p].admNow = adm[p];
                pw[p] *= 1 + 0.04 * adm[p] + peoples.strength(p); // 治理思潮：赋税与动员
                reach[p] *= 1 + 0.08 * adm[p] + peoples.strength(p);
                cap[p] *= 1 + 0.08 * adm[p];
            } // 官僚与驿传：管得更远、更大
            for (const p of alivePs) {
                const L = P[p].liege;
                if (L >= 0 && P[L].died === null)
                    pw[L] += 0.25 * pw[p];
            } // 附庸纳贡
            const realm = new Int32Array(P.length).fill(-1);
            for (const p of alivePs)
                realm[p] = topLiege(p);
            const sph = [];
            for (const p of alivePs)
                sph[p] = sphereOf(P[p]);
            const modP = new Uint8Array(P.length);
            for (const p of alivePs)
                modP[p] = cs[p] >= 7 || has('gunpowder', P[p].cap, y) ? 1 : 0; // 近代：火器与常备军，可以实控草原
            // 地形：平原之国管得更远、更大，山地之国规模受限
            {
                const sum = new Float64Array(P.length), cnt = new Float64Array(P.length);
                for (let r = 1; r <= nR; r++) {
                    const o = owner[r];
                    if (o >= 0) {
                        sum[o] += rug[r];
                        cnt[o]++;
                    }
                }
                for (const p of alivePs) {
                    const q = P[p];
                    q.rugNow = (sum[p] + 2 * rug[q.cap]) / (cnt[p] + 2);
                    if (looseAt(q, y))
                        continue;
                    const m = q.rugNow - 0.5;
                    cap[p] *= 1 - 1.2 * m;
                    reach[p] *= 1 - 0.8 * m;
                }
            }
            imperialStep(y, alivePs, pw, cs, modP);
            for (const p of imperial.keys()) {
                if (P[p].died !== null)
                    continue;
                const b = impB(p), m = (P[p].rugNow || 0.5) - 0.5;
                pw[p] *= 1 + 0.3 * b;
                reach[p] *= 1 + 0.6 * b * (1 - m);
                cap[p] *= 1 + 2 * b * (1 - 1.2 * m);
            } // 帝国：驿道、常备军与行省，管得更远、更大
            for (const p of alivePs)
                P[p].reachNow = reach[p];
            // 行政容量：一国能有效治理的土地是有限的。每块领土按离都城（海外领土按殖民据点）的距离折算行政负担——都城附近记 1，
            // 到“行政半径”处记 2，再远按距离平方加重；容量由时代、治理思潮、官僚制决定，并有按全世界可居土地计的硬上限
            // （古典帝国最多约占可居土地的半成上下，近代大国稍大，游牧帝国羁縻诸部、可以更大）。超过容量：赋税兵源收不上来（国力打折）、
            // 无力再扩张、凝聚力持续流失、远省离心割据——帝国在这里自然停下，而不是一路吞到大陆的另一头
            {
                const admLoad = new Float64Array(P.length), admKm = new Float64Array(P.length);
                for (const p of alivePs)
                    admKm[p] = Math.max(150, ADM_KM_K * reach[p]);
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    if (p < 0 || !(admKm[p] > 0))
                        continue;
                    const q = P[p];
                    let d = kmBetween(q.cap, r);
                    const cb = q.colBase && q.colBase.get(R.landComp[r]);
                    if (cb !== undefined && R.landComp[q.cap] !== R.landComp[r])
                        d = Math.min(d, kmBetween(cb, r));
                    const x = d / admKm[p];
                    admLoad[p] += 1 + x * x;
                }
                for (const p of alivePs) {
                    const q = P[p];
                    q.admFill = 0;
                    if (q.rebel || looseAt(q, y) || !(admLoad[p] > 0))
                        continue;
                    const share = ADM_SHARE[clamp(cs[p], 2, 8)] * admShareK * (q.horde !== undefined || ptype[p] === 'pastoral' ? 1.6 : 1) * (polStyle(q) === 'bureaucratic' ? 1.15 : 1) * (1 + 0.05 * Math.min(4, adm[p]))
                        * (v2 ? craftOf(q) * (imperial.has(p) ? 1.35 : 1) * (polStyle(q) === 'bureaucratic' ? 1.15 : 1) : 1);
                    const k = clamp(cs[p], 2, 8), admCap = Math.max(regionsPerCountry * 0.85, Math.min(cap[p], habN * share, ADM_RPC[k] * regionsPerCountry * share * (bids.has(p) ? 1.22 : 1) / (ADM_SHARE[k] * admShareK))), fill = admLoad[p] / admCap;
                    q.admFill = fill;
                    cap[p] = Math.min(cap[p], Math.max(1, admCap * q.n / admLoad[p])); // 折回区块数：同样的容量，疆域越狭长、越分散，能管的区块越少
                    if (fill > 1)
                        pw[p] /= Math.sqrt(Math.min(4, fill));
                }
            }
            // 军制：都城接纳的军事思潮 + 政体；据此募集常备兵、部署驻地
            {
                const list = [];
                for (const p of alivePs) {
                    const q = P[p], c = q.cap;
                    const key = q.rebel ? 'levy' : G.Military.systemFor({ ideas: id => has(id, c, y), stage: cs[p], pastoral: ptype[p] === 'pastoral', style: polStyle(q) });
                    const L = q.msys || (q.msys = []);
                    if (!L.length || L[L.length - 1][1] !== key)
                        L.push([y, key]);
                    list.push({ p, sys: key, stage: cs[p], cap: c, horse: has('horse', c, y), siege: has('siegecraft', c, y) });
                }
                military.deploy(list);
            }
            const gf = 0;
            const presentOf = p => R.country[P[p].cap];
            // 圣战只选择战争目标，动员、粮食和胜负全部由统一军事账本结算。
            const emitWarEnds = () => { for (const w of holyWars.drain())
                if (w.status === 'failed')
                    ev(y, 'holyWarFail', { p: w.attacker, q: w.defender, r: w.target, f: w.religion, war: w.id, reason: w.reason }); };
            holyWars.advance({ year: y, owner, alive: p => !!P[p] && P[p].died === null && P[p].n > 0 });
            emitWarEnds();
            const candidates = new Map();
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || P[p].rebel || startOwner[a] !== p)
                    continue;
                const f = P[p].theoRel !== undefined ? P[p].theoRel : rel[P[p].cap];
                if (f < 0 || !RELS[f] || !(G.HumanRules.effects(RELS[f]).holyWar > 0))
                    continue;
                const believers = human.share(a, 'religion', f);
                if (!(believers > 0))
                    continue;
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    if (eSea[k])
                        continue;
                    const b = R.nbr[k], q = owner[b];
                    if (q < 0 || q === p || realm[p] === realm[q] || P[q].rebel || startOwner[b] !== q || allied(p, q))
                        continue;
                    const pop = human.total(b);
                    if (!pop)
                        continue;
                    const foreignShare = Math.max(0, 1 - human.share(b, 'religion', f) - human.share(b, 'religion', -1));
                    if (foreignShare < 0.5)
                        continue;
                    const edge = R.edges[R.eid[k]], days = Math.max(0, edge.km || 0) / 24 * (1 + 0.22 * Math.max(0, edge.rough || 0));
                    if (military.remaining(a) < 1)
                        continue;
                    const score = foreignShare / (1 + days / 30), prior = candidates.get(p);
                    if (!prior || score > prior.score)
                        candidates.set(p, { p, q, a, b, f, believers, foreignShare, days, score, edge: R.eid[k] });
                }
            }
            for (const x of candidates.values())
                if (rndHoly() < 0.12) {
                    const w = holyWars.start({ year: y, attacker: x.p, defender: x.q, source: x.a, target: x.b, religion: x.f, trait: 1, foreignShare: x.foreignShare, believerShare: x.believers, adjacent: true, sea: false, owner });
                    if (w) {
                        w.travelDays = x.days;
                        w.edge = x.edge;
                        w.foreignShare = x.foreignShare;
                        w.believerShare = x.believers;
                        ev(y, 'holyWarStart', { p: x.p, q: x.q, r: x.b, f: x.f, war: w.id });
                    }
                }
            // 3. 进攻：每个政权在边界上找最有把握的目标
            // 同一目标只保留一条最合适的进军路线。国力决定远征能力，边境兵源和道路决定哪一线能打。
            const strength = new Float64Array(nR + 1).fill(-1), lastSetbacks = setbacks;
            setbacks = new Map();
            const estimate = r => strength[r] >= 0 ? strength[r] : (strength[r] = military.frontierStrength(r));
            const localOdds = (a, b, guards, days) => (estimate(a) + 1) / (estimate(b) + guards + 1) / (1 + days / 30);
            const KB = 8, nP = P.length, pw7 = new Float64Array(nP), bestB = new Int32Array(nP * KB), bestPriority = new Float64Array(nP * KB), bestA = new Int32Array(nP * KB), bestN = new Uint8Array(nP);
            const attackFactor = new Float64Array(nR + 1), defenseFactor = new Float64Array(nR + 1);
            for (let r = 1; r <= nR; r++) {
                const factors = G.HolyWar.combatFactors(regionEffects(r));
                attackFactor[r] = factors.attack;
                defenseFactor[r] = factors.defense;
            }
            for (const p of alivePs)
                pw7[p] = Math.pow(pw[p], 0.7);
            const capOf = new Int32Array(nP);
            for (const p of alivePs)
                capOf[p] = P[p].cap;
            // 海上力量：海洋文明、商贸文化，以及疆土多在海岛与沿海的国家有舰队，航程随时代增长。渡海进攻先要渡过海峡（对方有舰队就先打一场海战），再登陆作战
            const coastN = new Float64Array(nP), islN = new Float64Array(nP), coastPop = new Float64Array(nP);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                if (R.coast[r]) {
                    coastN[p]++;
                    coastPop[p] += human.total(r);
                }
                if (isle(r))
                    islN[p]++;
            }
            const marOf = new Float64Array(nP), seaReach = new Float64Array(nP);
            for (const p of alivePs) {
                const q = P[p], n = Math.max(1, q.n);
                let m = typeOfCult(q.civ) === 'maritime' ? 1 : polStyle(q) === 'mercantile' ? 0.8 : 0;
                m = Math.max(m, 0.7 * coastN[p] / n, islN[p] / n);
                if (looseAt(q, y) === 'primitive')
                    m *= 0.6;
                if (nomadAt(q, y))
                    m *= 0.2;
                marOf[p] = m;
                seaReach[p] = q.rebel || !coastN[p] ? 0 : SEA_KM[clamp(cs[p], 1, 8)] * (0.5 + 0.7 * m) * (islN[p] >= n * 0.5 ? 1.25 : 1);
            }
            const fleetOf = p => p < 0 || !coastN[p] ? 0 : Math.min(600, Math.round(coastPop[p] * (0.12 + marOf[p]) * 0.0005 * (0.6 + 0.08 * cs[p]))); // 可出海作战的船只
            for (let a = 1; a <= nR; a++) {
                const p = owner[a];
                if (p < 0 || startOwner[a] !== p)
                    continue;
                for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                    const b = R.nbr[kk], sea = eSea[kk];
                    const q = owner[b];
                    if (q === p || startOwner[b] !== q || R.weight[b] <= 0 || sg[b] < 1)
                        continue;
                    if (sea && (q < 0 || P[q].rebel || P[p].rebel || marOf[p] < 0.25 || R.edges[R.eid[kk]].km > seaReach[p]))
                        continue; // 渡海作战：须有舰队、在航程以内，只打有主之地（无主的海岛另由拓殖收入版图）
                    if (q < 0 && nwBlock(p, b, y))
                        continue; // 新大陆的无主之地：本土政权扩张有限，殖民者只能从据点逐步推进
                    if (P[p].rebel ? q !== P[p].target : (q >= 0 && P[q].rebel && P[q].target !== p))
                        continue; // 起义军只与朝廷交战
                    if (P[p].rebel && P[p].rebelGoal === 'independence' && q >= 0 && b === P[q].cap)
                        continue; // 独立派争取地方自治，不攻击母国都城。
                    if (q >= 0 && realm[p] === realm[q] && realm[p] >= 0)
                        continue; // 宗主与附庸、同一宗主的附庸之间互不攻伐
                    if (q >= 0 && allied(p, q))
                        continue; // 盟国互不攻伐
                    const cb = P[p].colBase, lcB = R.landComp[b], dk = cb && cb.has(lcB) && R.landComp[capOf[p]] !== lcB ? Math.min(kmBetween(capOf[p], b), kmBetween(cb.get(lcB), b)) : kmBetween(capOf[p], b); // 海外殖民地：从殖民据点向内陆投送
                    let att = pw7[p] * Math.exp(-dk / reach[p]) * (sea ? 0.4 + 0.5 * Math.min(1, marOf[p]) : 1); // 渡海登陆：海上力量越强越善于跨海投送
                    if (cs[p] >= 7 && isNW(b) && !isNW(capOf[p]))
                        att *= 1 + 0.5 * Math.max(0, cs[p] - (q >= 0 ? cs[q] : sg[b])); // 殖民者的技术优势
                    if (P[p].rebel) {
                        att *= 0.95 + Math.max(0, 0.5 - P[q].coh) * 2;
                        if (P[p].rtype === 'peasant')
                            att *= 1 + 0.8 * Math.exp(-kmBetween(b, capOf[q]) / 700);
                    } // 朝廷越虚弱越难挡；农民军向都城推进
                    else if (q >= 0 && P[q].rebel)
                        att *= 0.6 + P[p].coh;
                    const jointAttack = q >= 0 && allianceOf(p)?.against === q;
                    if (jointAttack) {
                        const AL = allianceOf(p);
                        for (const al of AL.members) {
                            if (al === p || !(pw7[al] > 0))
                                continue;
                            let touch = false;
                            for (let k2 = R.off[b]; k2 < R.off[b + 1]; k2++)
                                if (!eSea[k2] && owner[R.nbr[k2]] === al) {
                                    touch = true;
                                    break;
                                }
                            if (touch)
                                att += 0.35 * pw7[al] * Math.exp(-kmBetween(capOf[al], b) / Math.max(1, reach[al]));
                        }
                    } // 盟军夹击
                    {
                        const f = P[p].admFill || 0;
                        if (f > 0.75)
                            att *= f < 1 ? 1 - 1.6 * (f - 0.75) : 0.6 * Math.exp(-3 * (f - 1));
                        else if (P[p].n >= cap[p])
                            att *= 0.35;
                    } // 行政容量将满：再打下来的地也管不住
                    att *= 1 - 0.9 * (rug[b] - 0.5); // 兵锋先向平原：平原一马平川，山地易守难攻、得之难治
                    if (!P[p].rebel && !looseAt(P[p], y)) {
                        const X = eraOf(cs[p]);
                        if (q < 0 || looseAt(P[q], y))
                            att *= X.wild; // 向蛮荒拓展：城邦与王国把部族之地、无主之地收入版图
                        else if (!P[q].rebel && P[q].civ === P[p].civ && !imperial.has(q))
                            att *= X.kin; // 同族诸邦的统一：王国统一诸城，前近代统一同族诸侯
                        if (imperial.has(p) && !imperial.has(q))
                            att *= 1 + 0.5 * impB(p);
                    } // 帝国兵威
                    if (ptype[p] !== 'pastoral' && !modP[p] && isSteppe(b))
                        att *= 0.5; // 前近代的农耕国家深入草原：补给难继，牧民远遁
                    if (!modP[p] && !looseAt(P[p], y) && R.frontier[b] >= 0.5 && (q < 0 || looseAt(P[q], y)))
                        att *= 0.55; // 密林、荒漠、冻原上的部族之地：前近代的国家难以征服
                    if (P[p].horde !== undefined && q >= 0 && ptype[q] !== 'pastoral')
                        att *= 1.3; // 大汗南下
                    {
                        const mg = mil[p] - (q >= 0 ? mil[q] : milAt(b, y));
                        att *= clamp(Math.pow(1.18, mg), 0.65, 1.6);
                    } // 军事思潮的差距：有优势，但不决定胜负
                    if (q >= 0 && P[q].theo !== undefined && rel[capOf[p]] >= 0 && rel[capOf[p]] === rel[P[q].cap] && !P[p].rebel)
                        att *= 0.4; // 同信仰的国家不愿攻打本教的教国
                    const bid = bids.get(p);
                    if (bid) att *= bid.land.has(b) ? 1.85 + .4 * P[p].coh : .68;
                    if (P[p].claimLin >= 0 && coreLin[b] === P[p].claimLin && y < P[p].claimUntil)
                        att *= 1.5; // 法统宣称
                    if (coreLin[b] === P[p].lin)
                        att *= 1.4; // 收复故土
                    if (q >= 0 && cs[p] === 5 && !P[p].rebel && sph[p] !== undefined && sph[p] === sph[q] && P[p].n >= P[q].n && (P[p].admFill || 0) < 0.8)
                        att *= 1.3; // 古典时代：同一文明圈的强国志在一统
                    if (gf > 0) {
                        const kp = presentOf(p);
                        if (kp >= 0)
                            att *= R.country[b] === kp ? 1 + gf : 1 - 0.6 * gf;
                    }
                    let def;
                    if (q >= 0) {
                        const dq = kmBetween(capOf[q], b);
                        def = pw7[q] * Math.exp(-dq / reach[q]) * (1 + 0.25 * eRough[kk]) * (coreLin[b] === P[q].lin ? 1.3 : 1) * (sea ? 1 + 0.5 * Math.min(1, marOf[q]) : 1);
                        if (P[q].liege >= 0 && realm[q] >= 0 && P[realm[q]].died === null) {
                            const L = realm[q];
                            def += 0.5 * pw7[L] * Math.exp(-kmBetween(capOf[L] || P[L].cap, b) / Math.max(1, reach[L]));
                        } // 宗主出兵相护
                        if (allyOf.has(q))
                            for (const al of allianceOf(q).members)
                                if (al !== q && pw7[al] > 0)
                                    def += 0.4 * pw7[al] * Math.exp(-kmBetween(capOf[al] || P[al].cap, b) / Math.max(1, reach[al])); // 盟国来援
                        if (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' && cs[p] >= 4 && cs[p] <= 6 && !has('gunpowder', capOf[q], y))
                            att *= 1.3;
                    } // 对方有了火器，骑射之利不再
                    else
                        def = (v[b] * 0.5 + 0.06) * (sg[b] >= 3 ? 1.4 : 1) * (sg[b] <= 1 ? 0.5 : 1);
                    att *= attackFactor[a];
                    def *= defenseFactor[b];
                    const guards = fortManager.effect(b, R.eid[kk]);
                    if (guards)
                        def *= 1 + 20 * guards / Math.max(1, human.total(b));
                    const routeDays = G.HumanAnchors.travelDays(R.edges[R.eid[kk]], null, null);
                    const support = localOdds(a, b, guards, routeDays);
                    const holy = holyWars.goal(p, a, b, q);
                    const committed = holy || P[p].rebel || coreLin[b] === P[p].lin || bid?.land.has(b);
                    // 惨败后若局势未改，先休整一轮。收复故土、起义和已有明确目标的战争仍可冒险。
                    const setback = lastSetbacks.get(p * (nR + 1) + b);
                    if (!committed && !jointAttack && q >= 0 && (support < .15 || (setback?.foe === q && support < Math.max(1, setback.support * 1.5))))
                        continue;
                    const ratio = att / Math.max(1e-6, def), base = p * KB;
                    let n = bestN[p];
                    const priority = ratio * (holy ? 1.5 : 1) * Math.sqrt(clamp(support, .1, 4)) / (1 + routeDays / 30);
                    if (n === KB && priority <= bestPriority[base + KB - 1])
                        continue;
                    let i = 0;
                    while (i < n && bestB[base + i] !== b)
                        i++;
                    if (i < n && priority <= bestPriority[base + i])
                        continue;
                    if (i === n)
                        i = n < KB ? n++ : KB - 1;
                    while (i > 0 && (bestPriority[base + i - 1] < priority || (bestPriority[base + i - 1] === priority && bestB[base + i - 1] > b))) {
                        bestPriority[base + i] = bestPriority[base + i - 1];
                        bestB[base + i] = bestB[base + i - 1];
                        bestA[base + i] = bestA[base + i - 1];
                        i--;
                    }
                    bestPriority[base + i] = priority;
                    bestB[base + i] = b;
                    bestA[base + i] = a;
                    bestN[p] = n;
                }
            }
            const flipped = new Uint8Array(nR + 1), lost = new Float64Array(P.length), won = new Float64Array(P.length), migr = new Map(), lostBy = new Map();
            alivePs.sort((x, z) => pw[z] - pw[x] || x - z);
            for (const p of alivePs) {
                const q0 = P[p];
                if (q0.died !== null || !bestN[p])
                    continue;
                if (!q0.rebel && q0.horde === undefined && !imperial.has(p) && rnd() > (0.25 + 0.25 * q0.coh) * eraOf(cs[p]).att)
                    continue;
                {
                    const f = q0.rebel ? 0 : (q0.admFill || 0);
                    if (f > 0.85 && rnd() > Math.exp(-4 * (f - 0.85)))
                        continue;
                } // 行政容量将满：朝廷无意、也无力再开边
                const tries = 1 + Math.floor(Math.sqrt(q0.n) / 2) + (q0.horde !== undefined ? 2 : 0) + (imperial.has(p) ? ((q0.admFill || 0) < 0.85 ? 4 : 1) : 0); // 大汗：连年南下
                for (let t = 0, done = 0; t < bestN[p] && done < tries; t++) {
                    const b = bestB[p * KB + t];
                    if (flipped[b] || owner[b] === p)
                        continue;
                    const q = owner[b];
                    const source = bestA[p * KB + t];
                    if (owner[source] !== p || q0.born >= y || startOwner[b] !== q || (q >= 0 && (P[q].born >= y || P[q].died !== null || topLiege(p) === topLiege(q))))
                        continue;
                    let edge = -1;
                    for (let k = R.off[source]; k < R.off[source + 1]; k++)
                        if (R.nbr[k] === b) {
                            edge = R.eid[k];
                            break;
                        }
                    const candidate = bigCity(b, y), ci = candidate >= 0 && alive(C.cities[candidate], y - TICK) ? candidate : -1;
                    const holy = holyWars.objective(p, source, b, q), objective = holy ? 'holy-war' : coreLin[b] === q0.lin ? 'homeland' : ci >= 0 ? 'city' : 'border';
                    const cpop = ci >= 0 ? popAt(ci, y) : 0, isCap = q >= 0 && P[q].cap === b;
                    const city = ci >= 0 ? { i: ci, pop: cpop, capital: isCap, walls: sg[b] >= 3 && (cpop >= 3000 || isCap) } : null;
                    const stageOf = a => Math.max(2, sg[P[a].cap]), allies = { attacker: q0.rebel ? [] : allyForces(p, q, b, true, stageOf, startOwner), defender: q >= 0 && !P[q].rebel ? allyForces(q, p, b, false, stageOf, startOwner) : [] };
                    // 本轮此前的攻守可能已征走同一地区的人。按尚可调动的实数复核，不能把同一批兵算给几支队伍。
                    const available = military.frontierStrength(source) + allies.attacker.reduce((n, a) => n + military.frontierStrength(a.source), 0);
                    if (available < 1 || (!holy && !q0.rebel && q >= 0 && available < .2 * military.frontierStrength(b)))
                        continue;
                    done++;
                    const seaEdge = edge >= 0 && R.edges[edge].sea, naval = seaEdge ? { attacker: { mar: marOf[p], ships: fleetOf(p) }, defender: { mar: q >= 0 ? marOf[q] : 0, ships: fleetOf(q) } } : undefined;
                    const campaign = military.resolve({ year: y, attacker: p, defender: q, source, target: b, edge, naval, contest: opt.magic?.contest, cede: q >= 0 && !isCap && !holy && !q0.rebel && !P[q].rebel && pw[p] >= 3 * pw[q], stage: cs[p], defenderStage: q >= 0 ? cs[q] : sg[b], cohesion: q0.coh, defenderCohesion: q >= 0 ? P[q].coh : .6, objective, religion: holy ? holy.religion : undefined, city, allies });
                    // 未能出征不结怨；盟军也必须有实际参战记录。
                    if (q >= 0 && (campaign.battle || campaign.status === 'won')) {
                        recentWar.set(warKey(p, q), y);
                        for (const al of campaign.allies?.attacker || [])
                            recentWar.set(warKey(al.p, q), y);
                        for (const al of campaign.allies?.defender || []) {
                            recentWar.set(warKey(al.p, p), y);
                            for (const other of campaign.allies.attacker)
                                recentWar.set(warKey(al.p, other.p), y);
                        }
                        if (campaign.status === 'failed') {
                            const army = campaign.forces.attacker;
                            if (army.deaths.combat >= .1 * army.mobilized || army.mobilized < campaign.forces.defender.mobilized * .5) {
                                const support = localOdds(source, b, fortManager.effect(b, edge), G.HumanAnchors.travelDays(R.edges[edge], null, null));
                                setbacks.set(p * (nR + 1) + b, { foe: q, support });
                            }
                        }
                    }
                    holyWars.battle(campaign);
                    if (campaign.status !== 'won')
                        continue;
                    if (q >= 0 && !P[q].rebel && !q0.rebel && ptype[p] !== 'pastoral' && !modP[p] && ptype[q] === 'pastoral' && P[q].horde === undefined && q0.liege < 0 && P[q].liege < 0 && rnd() < 0.75) { // 前近代：击败游牧政权多半只令其称臣纳贡，册封为藩，不能直辖
                        if (!holy && !P.some(X => X.died === null && X.liege === q)) {
                            flipped[b] = 1;
                            setLiege(q, p, y, 'tributary');
                            military.setControl(campaign, q, 'tributary');
                            continue;
                        }
                    }
                    if (q >= 0 && !P[q].rebel && !q0.rebel && feudal(cs[p], y) && q0.liege < 0 && P[q].liege < 0 && !P[q].vasOf && P[q].n <= Math.max(4, 0.5 * q0.n) && rnd() < 0.6 * ({ feudal: 1.3, bureaucratic: 0.6 }[polStyle(q0)] || 1) * (1 + 2 * (rug[b] - 0.5))) { // 山地诸侯据险，多半收为附庸 // 封建时代：不吞并，收为附庸
                        if (!holy && !P.some(X => X.died === null && X.liege === q)) {
                            flipped[b] = 1;
                            setLiege(q, p, y, 'submit');
                            military.setControl(campaign, q, 'vassal');
                            continue;
                        }
                    }
                    flipped[b] = 1;
                    setOwner(b, p, y);
                    won[p]++;
                    const resist = worksSim ? worksSim.borderResist(edge, b, ptype[p] === 'pastoral' && ptype[q] !== 'pastoral', !!seaEdge) : 0;
                    if (campaign.battle)
                        shock(b, (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' ? 0.05 : 0.025) * (1 - resist), 'war', y);
                    if (isNW(b) && !isNW(P[p].cap) && cs[p] >= 7) {
                        if (rndK() < 0.4)
                            setCult(b, P[p].civ, y);
                        if (rndK() < 0.4 && rel[P[p].cap] >= 0)
                            setRel(b, rel[P[p].cap], y);
                    } // 殖民统治的文化与传教影响
                    if (ptype[p] === 'pastoral' && P[p].civ !== cult[b] && rndC() < (v[b] < 0.6 ? 0.55 : 0.3) * pastureFit(b)) {
                        for (let k = R.off[b]; k < R.off[b + 1]; k++) {
                            const a = R.nbr[k];
                            if (owner[a] === p && moveCult(a, b, P[p].civ, y, R.edges[R.eid[k]])) {
                                migr.set(p, (migr.get(p) || 0) + 1);
                                break;
                            }
                        }
                    }
                    if (q >= 0) {
                        lost[q]++;
                        {
                            let m = lostBy.get(q);
                            if (!m)
                                lostBy.set(q, m = new Map());
                            m.set(p, (m.get(p) || 0) + 1);
                        }
                        const Q = P[q];
                        if (b === Q.cap && P[p].rebel && P[p].target === q && P[p].rebelGoal === 'overthrow') {
                            overthrow(p, q, y, b);
                            continue;
                        } // 起义军攻入都城：推翻王朝
                        if (b === Q.cap) { // 攻破都城
                            const city = ci;
                            if (city >= 0 && campaign.battle) {
                                sacks.push(city, y, 0.45);
                                const dead = shock(b, 0.07, 'sack', y);
                                if (Q.peakN >= 3)
                                    ev(y, 'sack', { p, q, city, r: b, dead, gun: has('gunpowder', capOf[p], y) && !has('gunpowder', capOf[q], y) });
                                if (worksSim && worksSim.enabled)
                                    worksSim.onSack(y, b, ev);
                            }
                            if (ptype[p] === 'pastoral' && ptype[q] !== 'pastoral' && Q.n >= 4 && cs[q] >= 4) { // 外族入主
                                const inherited = [];
                                for (let r = 1; r <= nR; r++)
                                    if (owner[r] === q)
                                        inherited.push(r);
                                inheritRegions(inherited.map(r => [r, p]), y);
                                for (const r of inherited) {
                                    flipped[r] = 1;
                                    if (P[p].civ !== cult[r] && rndC() < 0.25 * pastureFit(r))
                                        setCult(r, P[p].civ, y);
                                }
                                ev(y, 'nomad', { p, q, r: b, city });
                                kill(q, y, p, 'nomadic');
                                if (P[q].org && !P[p].org)
                                    P[p].org = y;
                                if (rnd() < 0.6) {
                                    P[p].cap = b;
                                    P[p].caps.push({ year: y, city, r: b });
                                    P[p].lastCapMove = y;
                                    if (P[p].settled === undefined && Q.peakN >= 6) {
                                        P[p].settled = y;
                                        P[p].settledCiv = cult[b];
                                        if (cult[b] !== -1 && cult[b] !== P[p].civ)
                                            P[p]._settledRegion = b;
                                        if (R.pasture[b] < 0.3)
                                            P[p].leftSteppe = true;
                                    }
                                } /* 入主并定都旧都：改行定居王朝 */
                            }
                            else if (imperial.has(p) && consolidate() && (P[p].admFill || 0) < 0.9 && !Q.rebel && Q.liege < 0 && Q.n > 0 && Q.n <= Math.max(6, 0.3 * P[p].n) && !P.some(X => X.died === null && X.liege === q)) { // 帝国攻破一国都城：举国并入版图，设为行省
                                const taken = [];
                                for (let r = 1; r <= nR; r++)
                                    if (owner[r] === q)
                                        taken.push(r);
                                inheritRegions(taken.map(r => [r, p]), y);
                                for (const r of taken)
                                    flipped[r] = 1;
                                kill(q, y, p);
                            }
                            else if (Q.n > 0)
                                moveCapital(q, y, 'sack');
                        }
                        else {
                            const city = ci;
                            if (city >= 0 && campaign.battle && rnd() < 0.3) {
                                sacks.push(city, y, 0.25);
                                shock(b, 0.035, 'sack', y);
                            }
                        }
                        if (Q.n === 0 && !Q.rebel)
                            kill(q, y, p);
                    }
                }
            }
            for (const [p, n] of migr)
                if (n >= 2)
                    ev(y, 'migrate', { p, c: P[p].civ, n, r: P[p].cap });
            // 大国兵败失地：一步之内被同一敌国夺去三块以上、且过一成的疆土（亡国的另有吐并之事）
            for (const [q, m] of lostBy) {
                const Q = P[q];
                if (Q.died !== null || Q.rebel || Q.peakN < NAMEBIG || y - (Q.lastDefeat || -1e9) < 50)
                    continue;
                let bp = -1, bn = 0;
                for (const [p, c] of m)
                    if (c > bn) {
                        bn = c;
                        bp = p;
                    }
                if (bp < 0 || P[bp].rebel || bn < 3 || bn < 0.12 * (Q.n + bn))
                    continue;
                Q.lastDefeat = y;
                ev(y, 'defeat', { p: bp, q, n: bn, r: Q.cap });
            }
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.peakN < NAMEBIG * 0.6)
                    continue;
                const sr = q.theoRel !== undefined ? q.theoRel : rel[q.cap];
                if (q.stateRel === undefined)
                    q.stateRel = sr;
                else if (sr !== q.stateRel) {
                    q.stateRel = sr;
                    if (sr >= 0)
                        ev(y, 'convert', { p, f: sr, r: q.cap });
                }
            }
            // 4. 凝聚力、核心领土与危机
            const foreignN = new Float64Array(P.length), steppeN = new Float64Array(P.length);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                const cu = cult[r];
                if (cu !== P[p].civ && cu !== -1)
                    foreignN[p]++;
                if (isSteppe(r) && cu >= 0 && typeOfCult(cu) === 'pastoral')
                    steppeN[p]++;
            }
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.n === 0) {
                    if (q.died === null && !q.rebel)
                        kill(p, y, -1);
                    continue;
                }
                if (q.rebel) {
                    q.coh = 0.75;
                    continue;
                }
                const foreign = foreignN[p];
                const saved = peoples.govern(q,y,lost[p]);
                const over = q.n / cap[p] - 1, age = Math.max(0,y - q.dynStart - saved);
                q.coh += 0.0015 * adm[p] + 0.0035 * adm[p] * Math.max(0, over) - 0.003 * Math.min(4, lag[p]); // 治理思潮使国家稳固、减轻疆域过大之累；落后于时代的思潮则人心浮动
                {
                    const ov = Math.max(0, (q.admFill || 0) - 1);
                    q.coh -= 0.03 * ov + 0.05 * ov * ov;
                } // 超出行政容量：远方的赋税、军令、司法都要层层转手，地方坐大
                const gst = polStyle(q);
                q.coh += (gst === 'bureaucratic' ? 0.0105 * Math.max(0, over) : 0) - (gst === 'tribal' ? 0.003 : 0); // 官僚制较能维系大国；部族制易离散
                const ib = impB(p), mr = (q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5;
                q.coh += 0.016 + 0.01 * ib - 0.004 * mr + eraOf(cs[p]).coh - 0.035 * eraOf(cs[p]).over * (1 - 0.6 * ib) * (1 + 1.2 * mr) * Math.max(0, over) - (cs[p] >= 7 ? 0.022 : 0.012) * (foreign / q.n) - 0.02 * Math.min(3, lost[p]) + 0.006 * Math.min(3, won[p]) - dynWear(q, age) - 0.01 * rnd();
                if (q.theo !== undefined)
                    q.coh += 0.006; // 神权：以教统民，较为稳固
                if (ptype[p] !== 'pastoral' && !modP[p])
                    q.coh -= 0.03 * steppeN[p] / q.n; // 直辖草原诸部：叛服无常，耗费甚巨
                q.coh = clamp(q.coh, 0, 1.2);
                if (q.horde !== undefined)
                    q.coh = Math.max(q.coh, 0.75); // 大汗在世：诸部慑服
                if (q.peakN >= NAMEBIG) { // 中衰：凝聚力跌落时记下衰落的缘由（王朝老去、疆域过广、兵败、异族离心、落后于时代）
                    if (q.coh < 0.3 && !q.decayed && y - q.born >= 60 && y - (q.lastDecay || -1e9) >= 100) {
                        q.decayed = true;
                        q.lastDecay = y;
                        const why = age > 0.7 * (q.mandate || 165) ? 'age' : over > 0.3 ? 'over' : lost[p] >= 2 ? 'war' : foreign / q.n > 0.4 ? 'foreign' : lag[p] >= 2 ? 'lag' : 'court';
                        ev(y, 'decay', { p, why, r: q.cap });
                    }
                    else if (q.coh > 0.65)
                        q.decayed = false;
                }
                // 古典秩序的崩解：都城一带由古典时代步入中世纪时，大帝国内外交困（豪强坐大、蛮族入侵、瘟疫），凝聚力骤降，多半随之瓦解
                if (q.eraCs !== undefined && q.eraCs <= 5 && cs[p] >= 6 && (q.n >= 0.8 * EMPN || q.crown !== undefined) && !q.antique) {
                    q.antique = y;
                    q.coh = Math.min(q.coh, 0.12 + 0.12 * rnd());
                    ev(y, 'eraCrisis', { p, r: q.cap, why: crisisWhy(p, steppeN[p] > 0 || rnd() < 0.35), n: q.n });
                }
                q.eraCs = cs[p];
                if (q.coh < 0.18)
                    crisis(p, y, cap[p], foreign / q.n);
            }
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && y - linOwnSince[r] >= 150)
                    coreLin[r] = P[p].lin;
            }
            // 由盛转衰：疆土跌到鼎盛时的六成、三成以下时各记一笔；重新兴盛后再衰可以再记
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.rebel || !q.n || q.peakN < NAMEBIG)
                    continue;
                const lv = q.waneLv || 0;
                if (q.n >= 0.9 * q.peakN) {
                    q.waneLv = 0;
                    continue;
                }
                if (lv < 2 && q.n <= 0.33 * q.peakN) {
                    q.waneLv = 2;
                    ev(y, 'wane', { p, lv: 2, n: q.n, peak: q.peakN, r: q.cap });
                }
                else if (lv < 1 && q.n <= 0.6 * q.peakN) {
                    q.waneLv = 1;
                    ev(y, 'wane', { p, lv: 1, n: q.n, peak: q.peakN, r: q.cap });
                }
            }
            steppeStep(y, alivePs, ptype, modP);
            reviewCapitals(y, alivePs, ptype);
            reviewTheocracy(y, alivePs, ptype);
            schismStep(y, alivePs);
            heresyStep(y);
            // 4d. 宗藩的维系、脱离与撤藩
            for (const v of alivePs) {
                const V = P[v];
                if (V.died !== null || V.liege < 0)
                    continue;
                let L = V.liege;
                if (P[L].died !== null) {
                    const succ = P[L].children.find(c => c.kind === 'dynasty' && P[c.id].died === null);
                    if (succ) {
                        setLiege(v, succ.id, y, 'dynasty', true);
                        L = succ.id;
                    }
                    else {
                        setLiege(v, -1, y, 'free');
                        continue;
                    }
                }
                if (V.n === 0)
                    continue;
                const Lq = P[L], csL = Math.max(2, sg[Lq.cap]), late = csL >= 7 || worldEra(y) >= 7 ? 1 : 0, held = y - (V.vasSince || y);
                const mV = (V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5, pFree = (1 + mV) * 0.006 + 0.1 * Math.max(0, 0.4 - Lq.coh) + (V.n > 0.5 * Lq.n ? 0.04 : 0) + (V.n > Lq.n ? 0.3 : 0) + 0.025 * late; /* 附庸比宗主还大：很快脱离 */
                const steppeV = nomadAt(V, y) && !nomadAt(Lq, y) && !modP[L]; // 草原藩属：前近代的农耕宗主无力改土归流
                const lstyle = polStyle(Lq), lateK = lstyle === 'feudal' ? 0.012 : lstyle === 'bureaucratic' ? 0.05 : 0.03; /* 封建宗主（神圣罗马帝国式）很少撤藩，官僚帝国才大举改土归流 */
                const pAnnex = steppeV ? 0 : (1 - 0.8 * mV) * ((overfull() && held >= 60 && V.n <= Lq.n ? 0.03 : 0) + (held >= 120 && Lq.coh > 0.55 && V.n <= 0.35 * Lq.n ? 0.015 + lateK * late : late && held >= 60 && V.n <= Lq.n ? lateK : 0)); /* 集权时代：撤藩直辖；山地附庸据险自保，更难撤藩 */
                const roll = rnd();
                if (roll < pAnnex) {
                    inheritOwned(v, L, y);
                    for (const X of P)
                        if (X.died === null && X.liege === v)
                            setLiege(X.id, L, y, 'dynasty', true);
                    setLiege(v, -1, y, 'annexV');
                    kill(v, y, L, 'integrate');
                }
                else if (roll < pAnnex + pFree)
                    setLiege(v, -1, y, 'free');
            }
            // 4e. 封建时代：弱小邻国向强邻称臣（国力相差四倍以上）
            for (const v of alivePs) {
                const V = P[v];
                if (V.died !== null || V.rebel || V.liege >= 0 || V.n === 0 || V.n > 6 || cs[v] < 3 || rnd() > 0.05 * (1 + 1.5 * ((V.rugNow === undefined ? 0.5 : V.rugNow) - 0.5)))
                    continue;
                if (P.some(X => X.died === null && X.liege === v))
                    continue;
                let best = -1, bp = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== v)
                        continue;
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        const o = owner[R.nbr[k]];
                        if (o < 0 || o === v || P[o].rebel || P[o].died !== null || P[o].liege >= 0 || !feudal(cs[o], y))
                            continue;
                        if (pw[o] > bp) {
                            bp = pw[o];
                            best = o;
                        }
                    }
                }
                if (best >= 0 && bp > 4 * pw[v])
                    setLiege(v, best, y, 'submit');
            }
            // 4f. 联姻继承与归并：一两块地的小国紧邻十倍于己的强国，久之或因联姻承袭、或被和平归并（不经战事）
            const full = overfull(); // 国家多于目标（中世纪割据之后）：近代的兼并与联姻承袭更频繁，小国更难自存
            for (const v of alivePs) {
                const V = P[v], nat = cs[v] >= 7 && consolidate();
                if (V.died !== null || V.rebel || V.n === 0 || V.n > (full || nat ? 4 : 2) || V.liege >= 0 || cs[v] < 4 || y - V.born < 40 || rnd() > (full ? 0.1 : nat ? 0.07 : 0.04))
                    continue; /* 前近代：同族小邦渐次并入近代国家 */
                if (P.some(X => X.died === null && X.liege === v))
                    continue;
                let best = -1, bp = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== v)
                        continue;
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const o = owner[R.nbr[k]];
                        if (o < 0 || o === v || P[o].rebel || P[o].died !== null || P[o].liege >= 0)
                            continue;
                        if (pw[o] > bp) {
                            bp = pw[o];
                            best = o;
                        }
                    }
                }
                if (best < 0 || bp < (nat && P[best].civ === V.civ ? 3.5 : full ? 5 : 10) * pw[v] || (V.n > (full ? 4 : 2) && !(nat && P[best].civ === V.civ)))
                    continue;
                inheritOwned(v, best, y);
                kill(v, y, best, 'integrate');
                ev(y, 'union', { p: best, q: v, r: P[best].cap });
            }
            if ((y / TICK) % 2 === 0) {
                imperialAbsorb(y, pw, cs);
                apoikiaStep(y, cs);
            }
            // 4b. 行政建制：古典时代起初置行省；新占领土地军管后设制；王朝衰弱时远省割据
            enforceProvinces(y);
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                if (!q.org && cs[p] >= 5 && q.n >= 3 && !nomadAt(q, y) && !looseAt(q, y))
                    organize(p, y); // 游牧政权不设行省：各部各领其地
                else if (q.org && q.n >= 6 && (q.admFill || 0) > 1.1 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rnd() < Math.min(0.45, 0.3 * (q.admFill - 1)) * (1 - 0.4 * impB(p)))
                    secedeProvince(p, y, reach[p] * 0.45); // 鞭长莫及：最远的省份自立
                else if (q.org && q.coh < 0.35 && q.n >= 6 && !(isNW(q.cap) && typeOfCult(q.civ) === "new-world") && rnd() < 0.12 * eraOf(cs[p]).split * (1 - 0.8 * impB(p)) * (1 + 1.2 * ((q.rugNow === undefined ? 0.5 : q.rugNow) - 0.5)))
                    secedeProvince(p, y, reach[p]);
            }
            incorporatePockets(y, cap);
            resolveExclaves(y);
            if ((y / TICK) % 2 === 0)
                seaStep(y, pw, cs);
            convergeStep(y, pw, cs);
            admin(y);
            if (worksSim && worksSim.enabled && y % 25 === 0) {
                worksSim.step(y, { owner, alivePs, cs, sg, ptype, has, ev, bigCity, popOf: r => human.total(r), TICK: 25, nomadAt, looseAt });
            }
            unrestStep(y, alivePs, cs, cap, reach);
            colonize(y, alivePs, cs);
            nwTrim(y);
            separateFragments(y);
            enforceProvinces(y);
            if ((y / TICK) % 2 === 0) {
                const a = new Uint8Array(nR + 1);
                for (let r = 1; r <= nR; r++)
                    a[r] = Math.min(255, Math.round(unrest[r] * 255));
                unrestSamples.push(y, a);
            }
            // 5. 复国：同文明的政权夺回已亡之国四分之三以上的核心
            // 可复之国（亡于 60–600 年前、曾为大国、留有核心故地）按文明分组，组内保持原顺序；这些条件在本轮内不变，逐国比对时不必再扫全部政权
            if ((y / TICK) % 5 === 0) {
                const lost = new Map();
                for (const X of P) {
                    if (X.died === null || X.restored || X.peakN < NAMEBIG || y - X.died < 60 || y - X.died > 600 || !X.coreAtDeath || X.coreAtDeath.length < 4)
                        continue;
                    let l = lost.get(X.civ);
                    if (!l)
                        lost.set(X.civ, l = []);
                    l.push(X);
                }
                if (lost.size)
                    for (const p of alivePs) {
                        const q = P[p];
                        if (q.died !== null || q.restoreOf !== undefined || q.rebel)
                            continue;
                        const cand = lost.get(q.civ);
                        if (!cand)
                            continue;
                        for (const X of cand) {
                            if (X.died >= q.born || X.restored || X.lin === q.lin || q.n < X.coreAtDeath.length)
                                continue;
                            let own = 0;
                            for (const r of X.coreAtDeath)
                                if (owner[r] === p)
                                    own++;
                            if (own >= 0.75 * X.coreAtDeath.length && linkRestoration(P, p, X.id, y, owner, 0.75)) {
                                q.coh = Math.min(1.2, q.coh + 0.3);
                                ev(y, 'restore', { p, q: X.id, r: q.cap });
                                if (X.crownS !== undefined && q.crown === undefined && q.liege < 0 && !crownOf.has(X.crownS) && crownOf.size < EMPMAX)
                                    crown(p, y, 'restore', X.id, X.crownS); // 复国：重奉故国的帝统
                                break;
                            }
                        }
                    }
            }
            // 5b. 法统随土地：据有一个已绝国统的大半核心故地、并定都其中的政权，承继这一法统——国统不认国号与血统，认的是这片土地与都城
            //     （秦、汉、魏、晋、隋、唐一脉相承；墨洛温、加洛林、卡佩相继统治法兰克之地；正统、倭马亚、阿拔斯相继为哈里发）
            if ((y / TICK) % 5 === 0) {
                const linAlive = new Set();
                for (const p of alivePs) {
                    const q = P[p];
                    if (q.died === null && q.n > 0 && !q.rebel)
                        linAlive.add(q.lin);
                }
                const coreN = new Map();
                for (let r = 1; r <= nR; r++) {
                    const L = coreLin[r];
                    if (L >= 0)
                        coreN.set(L, (coreN.get(L) || 0) + 1);
                }
                for (const p of alivePs) {
                    const q = P[p];
                    if (q.died !== null || q.rebel || q.n < 3 || q.liege >= 0)
                        continue;
                    const L = coreLin[q.cap];
                    if (L < 0 || L === q.lin || linAlive.has(L))
                        continue;
                    const total = coreN.get(L) || 0;
                    if (total < 4)
                        continue;
                    let held = 0;
                    for (let r = 1; r <= nR; r++)
                        if (coreLin[r] === L && owner[r] === p)
                            held++;
                    if (held < 0.5 * total)
                        continue;
                    let last = -1;
                    for (const X of P)
                        if (X.lin === L && X.died !== null && (last < 0 || X.died > P[last].died))
                            last = X.id;
                    // 只有承继者本身（及其后继）转入这一法统；它此前的世系仍是自己的国统，不与旧法统的历代交错在一起
                    const old = q.lin;
                    for (const X of P) {
                        if (X.died === null && X.lin === old)
                            X.lin = L;
                        if (X.claimLin === old)
                            X.claimLin = L;
                    }
                    for (let r = 1; r <= nR; r++) {
                        if (coreLin[r] === old)
                            coreLin[r] = L;
                        if (memLin[r] === old)
                            memLin[r] = L;
                    }
                    q.mandateOf = last;
                    q.mandateYear = y;
                    linAlive.add(L);
                    q.coh = Math.min(1.2, q.coh + 0.1);
                    if (last >= 0)
                        ev(y, 'mandate', { p, q: last, r: q.cap });
                }
            }
            // 6. 统一：城邦时代的政权吞并多座城邦，建立王国
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.unified || !q.cityBorn)
                    continue;
                if (q.n >= 4 && cs[p] >= 4) {
                    q.unified = true;
                    ev(y, 'unify', { p, r: q.cap, n: q.n });
                }
            }
            // 6b. 帝统：本文化圈首屈一指的大国称帝（同一文化圈一个、全世界至多 EMPMAX 个）；公国晋为王国
            crownStep(y, alivePs, cs);
            // 6c. 古典时代的大一统：一国据有本文明圈（同一文化库、同一大陆）六成以上的国土
            if ((y / TICK) % 5 === 0) {
                const tot = new Map(), top = new Map();
                for (const p of alivePs) {
                    const q = P[p];
                    if (q.died !== null || q.rebel || !q.n)
                        continue;
                    const s0 = sph[p];
                    if (s0 === -1 || s0 === undefined)
                        continue;
                    tot.set(s0, (tot.get(s0) || 0) + q.n);
                    const t0 = top.get(s0);
                    if (t0 === undefined || q.n > P[t0].n)
                        top.set(s0, p);
                }
                for (const [s0, p] of top) {
                    const q = P[p];
                    if (cs[p] !== 5 || q.hegemon !== undefined || q.n < 2 * KINGN || q.n < 0.6 * tot.get(s0))
                        continue;
                    q.hegemon = y;
                    q.coh = Math.min(1.2, q.coh + 0.15);
                    ev(y, 'hegemony', { p, r: q.cap, n: q.n, sc: sphereCivs(q) });
                }
            }
            // 7. 规模采样（单国视角用）
            if ((y / TICK) % 5 === 0)
                for (const q of P)
                    if (q.died === null && q.n > 0)
                        q.ext.push(y, q.n);
            enforceProvinces(y);
            // 目标必须确由本轮战斗占领且此时仍在手；建立独立教国不改变人口。
            for (const w of holyWars.settle({ year: y, owner })) {
                if (!countrySlots()) {
                    ev(y, 'holyWarConquest', { p: w.attacker, q: w.defender, r: w.target, f: w.religion, war: w.id });
                    continue;
                }
                const p = newPolity(y, w.target, [{ id: w.attacker, kind: 'holyWar' }], rulingCultureAt(P[w.attacker], y));
                P[p].theo = y;
                P[p].theoRel = w.religion;
                P[p].stateRel = w.religion;
                setOwner(w.target, p, y);
                w.createdPolity = p;
                const campaign = military.campaignById(w.campaignId);
                if (campaign)
                    military.setControl(campaign, p, 'holy-state');
                ev(y, 'holyWarWon', { p, q: w.defender, r: w.target, f: w.religion, war: w.id });
            }
            emitWarEnds();
            // 只剩无城无人的荒地（城邑都已失去或湮废）的政权无以为继：残余荒地复归部族，政权就此消亡（荒地无人可攻，否则会永远留着“一块荒地之国”）
            if ((y / TICK) % 2 === 0) {
                const base = new Uint8Array(P.length), has = new Uint8Array(P.length);
                const folk = new Float64Array(P.length);
                for (let r = 1; r <= nR; r++) {
                    const p = owner[r];
                    if (p < 0 || P[p].rebel)
                        continue;
                    has[p] = 1;
                    folk[p] += human.total(r);
                    if (!base[p] && (bigCity(r, y) >= 0 || (R.pasture[r] >= 0.3 && human.total(r) > 0)))
                        base[p] = 1;
                }
                for (let p = 0; p < P.length; p++)
                    if (folk[p] >= 5000)
                        base[p] = 1; // 有人烟的土地就撑得起一个政权
                for (let p = 0; p < P.length; p++)
                    if (has[p] && (!base[p] || folk[p] < G.HistoryAdministration.minTownPopulation) && P[p].died === null) {
                        const regs = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p)
                                regs.push(r);
                        releaseTribes(p, regs, y);
                        for (const X of P)
                            if (X.died === null && X.liege === p)
                                setLiege(X.id, -1, y, 'free', true);
                    }
            }
            // 失去最后一块疆土的政权就此覆亡（割让、分裂、割据、殖民地独立等途径也可能让一国失尽疆土）
            for (const q of P)
                if (q.died === null && q.n === 0 && !q.rebel && q.born < y)
                    kill(q.id, y, -1);
            // 战争或割据可能改变同年归属；日志取本轮结束后的属主，不再建新堡。
            for (let r = 1; r <= nR; r++)
                fortPopulation[r] = human.total(r);
            fortManager.step({ year: y, owner, population: fortPopulation, food: lastFood, allowBuild: false, refreshOnly: true });
            military.endTick();
            if (partitions.length) reunionStep(y);
            if (y < E) allianceStep(y, alivePs, pw, reach);
            flushShocks(y);
            recordPop(y);
            trackPolityPop(y);
            if (y < E && (y % 100 === 0 || peoples.changed(y) || y + TICK > E))
                recordHuman(y);
        }
        if (E % PSTEP)
            recordPop(E); // 最后一轮不足十年：末点就是现在
        // ---------- 草原：诸部难以统一；偶有雄主统一草原、挥师入侵农耕之地——入主成功则定居封建化，否则雄主死后诸部离散、退回草原；
        //            前近代农耕国家直辖的草原诸部容易叛离，多半只能册封为藩 ----------
        function steppeKid(c, y, parentNomad) {
            const Q = P[c];
            if (typeOfCult(Q.civ) !== 'pastoral' && !parentNomad && R.pasture[Q.cap] < 0.45)
                return;
            let sw = 0, aw = 0, best = -1, bp = -1;
            for (let r = 1; r <= nR; r++)
                if (owner[r] === c) {
                    const w = R.weight[r] + 1e-6;
                    aw += w;
                    if (isSteppe(r)) {
                        sw += w;
                        if (R.pasture[r] > bp) {
                            bp = R.pasture[r];
                            best = r;
                        }
                    }
                }
            if (aw <= 0)
                return;
            const sh = sw / aw;
            if (sh >= 0.6 && Q.n >= 2 && rnd() < (typeOfCult(Q.civ) === 'pastoral' ? 0.9 : 0.5)) {
                Q.nomad = true;
                delete Q.settled;
                delete Q.settledCiv;
                delete Q._settledRegion;
                delete Q.leftSteppe;
                if (R.pasture[Q.cap] < 0.3 && best >= 0) {
                    Q.cap = best;
                    Q.caps[Q.caps.length - 1] = { year: Q.caps[Q.caps.length - 1].year, city: bigCity(best, y), r: best };
                }
            }
            else if (sh < 0.4 && Q.nomad && Q.settled === undefined) {
                Q.settled = y;
                Q.settledCiv = settleCivOf(Q.cap, Q.civ);
                if (Q.settledCiv !== Q.civ && Q.settledCiv === cult[Q.cap])
                    Q._settledRegion = Q.cap;
                Q.leftSteppe = true;
            }
        }
        function nomadSplit(p, y, regs, kind) {
            const q = P[p], k = Math.min(4, 1 + Math.floor(regs.length / 5), 1 + splitSlots()), seeds = [q.cap];
            const ranked = regs.filter(r => r !== q.cap).sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b);
            for (const r of ranked) {
                if (seeds.length >= k)
                    break;
                if (seeds.every(s => kmBetween(s, r) > 300))
                    seeds.push(r);
            }
            if (seeds.length < 2)
                return [];
            const set = new Set(regs), part = new Map(), queue = [];
            seeds.forEach((s, i) => { part.set(s, i); queue.push(s); });
            for (let i = 0; i < queue.length; i++) {
                const a = queue[i];
                for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                    const b = R.nbr[kk];
                    if (set.has(b) && !part.has(b) && owner[b] === p) {
                        part.set(b, part.get(a));
                        queue.push(b);
                    }
                }
            }
            const kids = [];
            for (let i = 1; i < seeds.length; i++) {
                const c = newPolity(y, seeds[i], [{ id: p, kind }], rulingCultureAt(q, y));
                P[c].nomad = true;
                delete P[c].settled;
                delete P[c].settledCiv;
                delete P[c]._settledRegion;
                delete P[c].leftSteppe;
                P[c].coh = 0.6;
                kids.push(c);
            }
            inheritRegions(regs.filter(r => part.get(r) > 0 && owner[r] === p).map(r => [r, kids[part.get(r) - 1]]), y);
            return kids.filter(c => P[c].n > 0 || (P[c].died = y, false));
        }
        function steppeStep(y, alivePs, ptype, modP) {
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                // 1. 大汗崛起：草原诸部偶有雄主出，号令诸部
                if (q.horde === undefined && nomadAt(q, y) && !modP[p] && q.n >= 2 && q.coh >= 0.5 && y - (q.lastHorde || -1e9) >= 200 && rnd() < 0.004 * Math.min(2.5, q.n / 3)) {
                    q.horde = y;
                    q.hordeEnd = y + 40 + Math.floor(rnd() * 6) * 10;
                    q.coh = Math.max(q.coh, 1);
                    q.hordeLost = 0;
                    if (q.liege >= 0)
                        setLiege(p, -1, y, 'free', true);
                    ev(y, 'horde', { p, r: q.cap });
                }
                if (q.horde !== undefined) {
                    // 2. 大汗在位：相邻的游牧部族纷纷归附
                    if (y < q.hordeEnd) {
                        const nb = new Set();
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p)
                                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                                    const o = owner[R.nbr[k]];
                                    if (o >= 0 && o !== p)
                                        nb.add(o);
                                }
                        for (const v of nb) {
                            const V = P[v];
                            if (V.died !== null || V.rebel || V.horde !== undefined || !nomadAt(V, y) || V.n > q.n || rnd() > 0.35)
                                continue;
                            inheritOwned(v, p, y);
                            for (const X of P)
                                if (X.died === null && X.liege === v)
                                    setLiege(X.id, p, y, 'dynasty', true);
                            if (V.liege >= 0)
                                setLiege(v, -1, y, 'free', true);
                            if (V.peakN >= 2)
                                ev(y, 'hordeJoin', { p, q: v, r: V.cap });
                            kill(v, y, p, 'integrate');
                        }
                        continue;
                    }
                    // 3. 大汗死：入主成功的已定居封建化（草原故地可能另立汗国）；没有成功的诸部离散、退回草原
                    delete q.horde;
                    q.lastHorde = y;
                    if (!nomadAt(q, y)) {
                        const home = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p && isSteppe(r) && cult[r] >= 0 && typeOfCult(cult[r]) === 'pastoral' && kmBetween(r, q.cap) > 400)
                                home.push(r);
                        if (home.length >= 3 && rnd() < 0.6) {
                            const far = home.sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], grp = [far], seen = new Set(grp), hs = new Set(home);
                            for (let i = 0; i < grp.length; i++)
                                for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                                    const b = R.nbr[k];
                                    if (hs.has(b) && !seen.has(b)) {
                                        seen.add(b);
                                        grp.push(b);
                                    }
                                }
                            if (grp.length >= 3 && splitSlots()) {
                                const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                                P[c].nomad = true;
                                delete P[c].settled;
                                delete P[c].settledCiv;
                                delete P[c]._settledRegion;
                                delete P[c].leftSteppe;
                                P[c].coh = 0.8;
                                for (const r of grp)
                                    setOwner(r, c, y);
                                ev(y, 'steppeHome', { p: c, q: p, r: far });
                            }
                        }
                        continue;
                    }
                    let gave = 0;
                    const left = [];
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p && R.pasture[r] < 0.35)
                            left.push(r);
                    const rest = [];
                    for (const r of left) {
                        const o = prevOwner[r];
                        if (o >= 0 && o !== p && P[o].died === null && !P[o].rebel && P[o].n > 0) {
                            setOwner(r, o, y);
                            gave++;
                        }
                        else
                            rest.push(r);
                    }
                    const rs = new Set(rest), seen = new Set();
                    for (const r0 of rest) {
                        if (seen.has(r0) || owner[r0] !== p || r0 === q.cap)
                            continue;
                        const grp = [r0];
                        seen.add(r0);
                        for (let i = 0; i < grp.length; i++)
                            for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                                const b = R.nbr[k];
                                if (rs.has(b) && !seen.has(b) && owner[b] === p && b !== q.cap) {
                                    seen.add(b);
                                    grp.push(b);
                                }
                            }
                        const seat = bigRegion(grp, y), civ = civOfNew(seat);
                        if (!civilized(civ)) {
                            releaseTribes(p, grp, y);
                            gave += grp.length;
                            continue;
                        }
                        if (!countrySlots())
                            continue;
                        const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                        P[c].coh = 0.8;
                        for (const r of grp)
                            setOwner(r, c, y);
                        gave += grp.length;
                        ev(y, 'secede', { p: c, q: p, r: seat });
                    }
                    const st = [];
                    for (let r = 1; r <= nR; r++)
                        if (owner[r] === p)
                            st.push(r);
                    const kids = q.n >= 4 ? nomadSplit(p, y, st, 'split') : [];
                    q.coh = Math.min(q.coh, 0.45);
                    const lostCrown = q.crown !== undefined;
                    if (lostCrown)
                        uncrown(p, y); // 草原上的帝号系于大汗一身：诸部离散，帝号随之断绝
                    ev(y, 'hordeFall', { p, kids, r: q.cap, gave, lostCrown });
                    continue;
                }
                // 4. 前近代农耕国家直辖的草原：诸部叛离，另立汗国（国势尚强时多半册封为藩）
                if (ptype[p] !== 'pastoral' && !modP[p] && countrySlots()) {
                    const sp = ownedRegions(p).filter(r => r !== q.cap && isSteppe(r) && cult[r] >= 0 && typeOfCult(cult[r]) === 'pastoral');
                    if (!sp.length || rnd() > (0.02 + 0.006 * Math.min(10, sp.length)) * (1.4 - Math.min(1, q.coh)))
                        continue; // 草原越大，越难羁縻
                    const far = sp.sort((a, b) => kmBetween(b, q.cap) - kmBetween(a, q.cap) || a - b)[0], ss = new Set(sp), grp = [far], seen = new Set(grp);
                    for (let i = 0; i < grp.length && grp.length < 14; i++)
                        for (let k = R.off[grp[i]]; k < R.off[grp[i] + 1]; k++) {
                            const b = R.nbr[k];
                            if (ss.has(b) && !seen.has(b) && grp.length < 14) {
                                seen.add(b);
                                grp.push(b);
                            }
                        }
                    const c = newPolity(y, far, [{ id: p, kind: 'secede' }], cult[far]);
                    P[c].nomad = true;
                    delete P[c].settled;
                    delete P[c].settledCiv;
                    delete P[c]._settledRegion;
                    delete P[c].leftSteppe;
                    P[c].coh = 0.75;
                    for (const r of grp)
                        setOwner(r, c, y);
                    const trib = q.coh > 0.6 && q.liege < 0 && rnd() < 0.6;
                    if (trib)
                        setLiege(c, p, y, 'tributary', true);
                    ev(y, 'steppeRevolt', { p: c, q: p, r: far, n: grp.length, trib });
                }
            }
        }
        // ---------- 迁都：都城须有城邑；长期核心区的治理负担明显降低后才主动迁都；游牧入主农耕之地后定居 ----------
        // 沿用统治满 150 年的国统核心。重占故土也须重新站稳，海外殖民据点单独治理。
        function coreDistrict(q,r,y) {
            return owner[r]===q.id && coreLin[r]===q.lin && y-linOwnSince[r]>=150 &&
                !peoples.closed[r] && human.total(r)>0 &&
                !(R.landComp[r]!==R.landComp[q.cap] && q.colBase?.has(R.landComp[r]));
        }
        // 历史城镇曲线是估算，灾荒、战乱后不能把超过辖区实际供养上限的人口算入候选。
        function capitalPopulation(i, y) {
            return Math.min(seatPopulation(i, y), G.HistoryAdministration.townCapacity(human.total(C.cities[i].r)));
        }
        function reviewSeat(q, own, y, finalSeats) {
            // 新国先站稳脚跟，主动再迁须相隔一百二十年，另留一个十年步长给编年细化。
            if(q.n<5 || owner[q.cap]!==q.id || looseAt(q,y) || nomadAt(q,y) ||
                q.theo!==undefined && holyOf[q.cap]===q.theoRel ||
                y-q.born<60 || q.lastCapMove!==undefined && y-q.lastCapMove<130)return;
            const current=q.caps.at(-1).city;
            if(current<0 || !G.HistoryCities.cityExists(C.cities[current],y))return;
            const oldPop=capitalPopulation(current,y), civ=rulingCultureAt(q,y), candidates=[],core=new Set();
            for(const r of own) {
                if(!coreDistrict(q,r,y))continue;
                core.add(r);
                if(r===q.cap)continue;
                const city=finalSeats ? finalSeats[r] : bigCity(r,y);
                if(city<0)continue;
                const c=C.cities[city], pop=capitalPopulation(city,y);
                if(c.fort || c.tier==='site' || y-c.founded<50 ||
                    pop<Math.max(1500,Math.min(10000,oldPop*.18)))continue;
                // 迁往较小的城或异地要额外安置百官。优势不明确时沿用旧都。
                const penalty=1+Math.min(.15,.043*Math.log(Math.max(1,oldPop/pop)))+(cult[r]!==civ ? .05 : 0);
                candidates.push({city,r,penalty});
            }
            const next=administration.capital({seat:q.cap,owner,year:y,people:r=>human.total(r),
                km:kmBetween,range:Math.max(150,ADM_KM_K*(q.reachNow||600)),core,candidates});
            if(next)recordCapital(q,y,'center',next.r,next.city,{fromCity:current,coreCount:next.coreCount,before:next.before,after:next.after});
        }
        // 曾经持有的土地已有索引。筛回现有疆域并按网格序遍历，保持历史选择及随机顺序。
        function ownedRegions(p) {
            const regions = [];
            for (const r of P[p].heldRegions)
                if (owner[r] === p)
                    regions.push(r);
            return regions.sort((a, b) => a - b);
        }
        function reviewCapitals(y, alivePs, ptype) {
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.n === 0 || q.rebel)
                    continue;
                const own = ownedRegions(p);
                const lastCity = q.caps[q.caps.length - 1].city;
                // 1. 都城没有城邑：换到本国有城的地方（城建起来了就补记）
                if ((lastCity < 0 || !alive(C.cities[lastCity], y)) && ptype[p] !== 'pastoral') {
                    const city = coreRefuge(q, own, y);
                    if (city >= 0) {
                        recordCapital(q, y, 'found', C.cities[city].r, city);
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
                        const a = R.area[r], residents = human.total(r);
                        people += residents;
                        landArea += a;
                        rangeArea += a * R.pasture[r];
                        if (R.pot[r] < 0.30 || R.pasture[r] >= 0.40 || sg[r] < 3) continue;
                        farmPeople += residents;
                        const urban = regionPop(r, y);
                        if (urban > biggest) { biggest = urban; best = r; }
                    }
                    const cultivatedMajority = people > 0 && farmPeople / people > 0.55;
                    const grazingShare = landArea ? rangeArea / landArea : 0;
                    if (best >= 0 && cultivatedMajority && rnd() < (grazingShare < 0.32 ? 0.45 : 0.16)) {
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
                if (ptype[p] === 'pastoral' && q.settled === undefined && sg[q.cap] >= 7 && rnd() < (R.pasture[q.cap] >= 0.45 ? 0.012 : 0.12)) {
                    q.settled = y;
                    q.settledCiv = q.civ;
                    ev(y, 'sedent', { p, r: q.cap });
                    continue;
                } // 草原腹地的游牧部族到近代仍多保持游牧
                // 3. 各国错开复核，每三十年一次，按核心辖区居民和交通评估。
                if((y/TICK)%3===p%3)reviewSeat(q,own,y);
            }
        }
        // ---------- 神权：圣城为都、奉本教为国教的国家，可能由祭司掌权，政教合一 ----------
        function reviewTheocracy(y, alivePs, ptype) {
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.rebel || q.theo !== undefined || q.n === 0 || q.n > 14 || ptype[p] === 'pastoral' || q.republic)
                    continue;
                const f = holyOf[q.cap];
                if (f < 0 || rel[q.cap] !== f || sg[q.cap] < 4 || y - RELS[f].founded < 60)
                    continue;
                if (attemptTheocracy(q, f, RELS[f], y, polStyle(q), rnd()))
                    ev(y, 'theocracy', { p, f, r: q.cap });
            }
        }
        // ---------- 教派分裂：传播广、历史久的宗教，远离圣地的大国另立教派（派别名取自宗教库） ----------
        function schismStep(y, alivePs) {
            if (nRel >= RCAP)
                return;
            const cnt = new Int32Array(nRel);
            for (let r = 1; r <= nR; r++)
                if (rel[r] >= 0)
                    cnt[rel[r]]++;
            for (let f = 0; f < nRel; f++) {
                const F0 = RELS[f];
                if (!relOn[f] || F0.depth >= 1 || y - F0.founded < 500 || y - F0.lastSchism < 450 || (F0.nSchism || 0) >= 2 || cnt[f] < Math.max(30, nR * 0.03))
                    continue; /* 每个宗教至多分出两派，派中不再分派 */
                const br = (F0.branches || []).filter(b => !F0.usedBr.has(b) && !D.usedNames.has(b) && !D.usedNames.has(F0.name.slice(0, 2) + b));
                if (!br.length)
                    continue;
                const pr = (F0.spread === 'missionary' ? 1 : 0.35) * ({ monotheist: 1.4, dualist: 1.2, dharmic: 1.2 }[F0.type] || 0.5) * 0.012 * (F0.doctrines ? Math.max(0.2, 1 + G.HumanRules.doctrineSum(F0, 'schism')) : 1);
                if (rnd() > pr)
                    continue;
                let best = -1, bs = 0;
                for (const p of alivePs) {
                    const q = P[p];
                    if (q.died !== null || q.rebel || q.n < 4 || rel[q.cap] !== f || (F0.origin && owner[F0.origin] === p))
                        continue;
                    const d = F0.origin ? kmBetween(q.cap, F0.origin) : 0;
                    if (d < 900)
                        continue;
                    const v = q.n * d;
                    if (v > bs) {
                        bs = v;
                        best = p;
                    }
                }
                if (best < 0)
                    continue;
                const b0 = br[Math.floor(rnd() * br.length)];
                F0.usedBr.add(b0);
                F0.lastSchism = y;
                F0.nSchism = (F0.nSchism || 0) + 1;
                const name = D.usedNames.has(b0) ? F0.name.slice(0, 2) + b0 : b0;
                D.usedNames.add(name);
                const g = nRel++, q = P[best], col = F0.color ? F0.color.map((v, i) => Math.max(0, Math.min(255, v + [40, -30, 20][(g + i) % 3]))) : null;
                const NF = Object.assign({}, F0, { creation: undefined, name, founded: y, origin: q.cap, parent: f, depth: F0.depth + 1, color: col, usedBr: new Set([b0]), lastSchism: y, cult: q.civ, kind: 'branch', root: F0.root, nHeresy: 0 });
                if (F0.doctrines)
                    reformFaith(NF, F0, 'branch');
                RELS.push(NF);
                relOn[g] = 1;
                if (holyOf[q.cap] < 0)
                    holyOf[q.cap] = g;
                for (let r = 1; r <= nR; r++)
                    if (rel[r] === f && (owner[r] === best ? rndC() < 0.85 : (owner[r] >= 0 && topLiege(owner[r]) === topLiege(best) && rndC() < 0.5)))
                        setRel(r, g, y, 0.6, f);
                setRel(q.cap, g, y, 0.8, f);
                q.stateRel = g;
                ev(y, 'schism', { p: best, f, g, r: q.cap });
            }
        }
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
        // ---------- 大航海与殖民 ----------
        function colonize(y, alivePs, cs) {
            if (!nwCoast.length)
                return;
            const coastRegs = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && R.coast[r] && !isNW(r)) {
                    let arr = coastRegs.get(p);
                    if (!arr)
                        coastRegs.set(p, arr = []);
                    arr.push(r);
                }
            }
            // 科技决定跨洋能力与殖民先后：只有掌握“远洋航海”思潮的旧大陆沿海国家才能远渡重洋，
            // 越早掌握远洋航海、具备海洋传统或率先进入蒸汽时代的国家，跨洋航程越远、越先抵达并殖民新大陆。
            const navYearOf = p => {
                if (D.NAV < 0)
                    return INF;
                let best = D.ideaA[D.NAV * NN + P[p].cap];
                const regs = coastRegs.get(p);
                if (regs)
                    for (const r of regs) {
                        const t = D.ideaA[D.NAV * NN + r];
                        if (t < best)
                            best = t;
                    }
                return best;
            };
            const hasSteamOf = p => {
                if (cs[p] >= 8)
                    return true;
                if (D.STEAM < 0)
                    return false;
                if (D.ideaA[D.STEAM * NN + P[p].cap] <= y)
                    return true;
                const regs = coastRegs.get(p);
                if (regs)
                    for (const r of regs)
                        if (D.ideaA[D.STEAM * NN + r] <= y)
                            return true;
                return false;
            };
            const info = new Map();
            const can = [];
            for (const p of alivePs) {
                const q = P[p];
                if (q.died !== null || q.rebel || isNW(q.cap) || q.n < 3)
                    continue;
                const regs = coastRegs.get(p);
                if (!regs || !regs.length)
                    continue;
                const navY = navYearOf(p);
                if (!(navY <= y))
                    continue;
                const steam = hasSteamOf(p);
                const maritime = typeOfCult(q.civ) === 'maritime';
                // 随掌握远洋航海后的经验积累与蒸汽动力提升跨洋航程
                const sailRange = (3200 + Math.min(3600, Math.max(0, y - navY) * 24)) * (maritime ? 1.25 : 1);
                const reach = steam ? Math.max(sailRange, 11500) : sailRange;
                let minKm = Infinity;
                for (const a of regs)
                    for (const b of nwCoast) {
                        const d = kmBetween(a, b);
                        if (d < minKm)
                            minKm = d;
                    }
                // 新大陆航线：本国揧有跨洋航线的旧大陆端港，船队顺着这条航道去（航程按实际航路计），并在航线的新大陆一端登陆
                let laneKm = Infinity;
                const laneNW = [];
                for (const ln of nwLaneHeads())
                    if (owner[ln.ow] === p) {
                        laneNW.push(ln.nw);
                        if (ln.km < laneKm)
                            laneKm = ln.km;
                    }
                const hasLane = laneNW.length > 0;
                // 没有航线时只能估直线距离；真实航路要绕开半岛、顺风顺流，按 1.3 倍计
                const seaKm = hasLane ? Math.min(laneKm, minKm * 1.3) : minKm * 1.3;
                // 跨洋能力须足以到达新大陆海岸（若海洋极宽，掌握远洋航海 180 年后或蒸汽时代后也可远征）
                if (seaKm > reach && !steam && y - navY < 180)
                    continue;
                // 科技领先度（越小越优先）：越早习得远洋航海、越早进入蒸汽/高阶段、越具海洋传统、揧有新大陆航线端港，越先开启殖民
                const techLead = navY - (steam ? 140 : 0) - (maritime ? 40 : 0) - (hasLane ? 60 : 0) - Math.max(0, cs[p] - 7) * 45;
                info.set(p, { regs, navY, steam, maritime, reach, minKm: seaKm, techLead, laneNW });
                can.push(p);
            }
            if (!can.length)
                return;
            can.sort((a, b) => {
                const ia = info.get(a), ib = info.get(b);
                if (Math.abs(ia.techLead - ib.techLead) > 20)
                    return ia.techLead - ib.techLead;
                if (Math.abs(ia.minKm - ib.minKm) > 350)
                    return ia.minKm - ib.minKm;
                return (P[b].colBase ? 1 : 0) - (P[a].colBase ? 1 : 0) || P[b].n - P[a].n || a - b;
            });
            can.length = Math.min(can.length, 4 + Math.round(NW_MAX / 2)); // 远渡重洋的只是少数几个航海科技领先的强国
            if (colonialAge === null) {
                colonialAge = y;
                ev(y, 'discovery', { p: can[0], r: P[can[0]].cap });
            }
            for (const p of can) {
                const q = P[p], meta = info.get(p);
                const prob = (meta.steam ? 0.24 : 0.16) * (meta.maritime ? 1.2 : 1) * q.coh;
                if (rndK() > prob)
                    continue;
                // 选登陆点：优先选择己方跨洋航程可及、距离更近的新大陆沿岸，无主或本地政权弱小处；靠近已有据点更可能
                let tot = 0;
                const w = nwCoast.map(r => {
                    const o = owner[r];
                    if (o === p)
                        return 0;
                    let v = 0.2 + R.hab[r];
                    if (o >= 0) {
                        if (!isNW(P[o].cap) || cs[o] >= 6)
                            return 0;
                        v *= 0.35;
                    }
                    let d = Infinity;
                    for (const a of meta.regs) {
                        const dd = kmBetween(a, r);
                        if (dd < d)
                            d = dd;
                    }
                    if (d > meta.reach)
                        v *= meta.steam ? 0.45 : 0.08;
                    v /= 0.65 + d / Math.max(1200, meta.reach);
                    // 航线的新大陆端港附近最容易登陆
                    if (meta.laneNW.length) {
                        let dl = Infinity;
                        for (const n of meta.laneNW) {
                            const dd = kmBetween(n, r);
                            if (dd < dl)
                                dl = dd;
                        }
                        if (dl < 900)
                            v *= 3 - 2 * dl / 900;
                    }
                    if (q.colBase && q.colBase.has(R.landComp[r]))
                        v *= 2.5;
                    tot += v;
                    return v;
                });
                if (!tot)
                    continue;
                let pick = rndK() * tot, b = 0;
                for (let i = 0; i < w.length && pick > 0; i++) {
                    pick -= w[i];
                    b = nwCoast[i];
                }
                const o0 = owner[b];
                setOwner(b, p, y);
                if (o0 >= 0 && P[o0].n === 0)
                    kill(o0, y, p);
                if (rndK() < 0.6)
                    setCult(b, q.civ, y);
                if (rndK() < 0.6 && rel[q.cap] >= 0)
                    setRel(b, rel[q.cap], y); // 殖民统治与传教影响
                if (!q.colBase)
                    q.colBase = new Map(), q.colSince = new Map();
                const lc = R.landComp[b];
                if (!q.colBase.has(lc)) {
                    q.colBase.set(lc, b);
                    q.colSince.set(lc, y);
                    ev(y, 'colony', { p, r: b, city: bigCity(b, y), first: !q.colonized });
                    q.colonized = true;
                }
            }
            // 殖民带来的发展：旧大陆国家统治下的新大陆土地逐步跟上宗主国（最多低一个阶段）
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0 || !isNW(r) || isNW(P[p].cap) || cs[p] < 7)
                    continue;
                const t = cs[p] - 1;
                if (sg[r] < t && rndK() < 0.12) {
                    const s1 = sg[r] + 1;
                    if (D.Y[s1 * NN + r] > y)
                        D.Y[s1 * NN + r] = y;
                    for (let s2 = s1 + 1; s2 <= 8; s2++)
                        if (D.Y[s2 * NN + r] < y)
                            D.Y[s2 * NN + r] = y;
                    sg[r] = s1;
                }
            }
            // 殖民地独立：殖民满一百二十年，宗主国越虚弱越可能
            if ((y / TICK) % 3 === 0)
                for (const p of alivePs) {
                    const q = P[p];
                    if (!q.colBase || q.died !== null)
                        continue;
                    for (const [lc, base] of [...q.colBase]) {
                        if (y - q.colSince.get(lc) < 120)
                            continue;
                        const regs = [];
                        for (let r = 1; r <= nR; r++)
                            if (owner[r] === p && R.landComp[r] === lc)
                                regs.push(r);
                        if (!regs.length) {
                            q.colBase.delete(lc);
                            continue;
                        }
                        if (regs.length < 2 || rndK() > 0.06 + 0.02 * Math.min(10, regs.length) + (q.coh < 0.5 ? 0.12 : 0))
                            continue;
                        if (!splitSlots())
                            continue;
                        // 大片殖民地按各自的中心分成几块各自独立（西属美洲分出十几国，而不是一整块）
                        const k = Math.min(6, 1 + Math.floor(regs.length / 16)), inReg = new Set(regs), ranked = regs.slice().sort((a, b) => regionPop(b, y) - regionPop(a, y) || a - b), seeds = [ranked[0]];
                        for (const r of ranked) {
                            if (seeds.length >= k)
                                break;
                            if (seeds.every(s0 => kmBetween(s0, r) > 450))
                                seeds.push(r);
                        }
                        const part = new Map(seeds.map((s0, i) => [s0, i])), qq = seeds.slice();
                        for (let i = 0; i < qq.length; i++) {
                            const a = qq[i];
                            for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                                if (eSea[kk])
                                    continue;
                                const b = R.nbr[kk];
                                if (inReg.has(b) && !part.has(b)) {
                                    part.set(b, part.get(a));
                                    qq.push(b);
                                }
                            }
                        }
                        let left = 0;
                        for (let i = 0; i < seeds.length; i++) {
                            const piece = regs.filter(r => part.get(r) === i);
                            if (piece.length < 2 || !splitSlots()) {
                                left += piece.length;
                                continue;
                            }
                            const seat = bigRegion(piece, y), civ = rulingCultureAt(q, y);
                            setCult(seat, civ, y);
                            if (rel[q.cap] >= 0)
                                setRel(seat, rel[q.cap], y); // 独立时殖民者精英掌权：首都随宗主国的文化与宗教
                            const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                            P[c].org = q.org || y;
                            P[c].coh = 0.85;
                            P[c].colonialFrom = p;
                            P[c].creole = true;
                            inheritRegions(piece.map(r => [r, c]), y);
                            ev(y, 'independence', { p: c, q: p, r: seat });
                        }
                        left += regs.filter(r => !part.has(r)).length;
                        if (left)
                            q.colSince.set(lc, y - 90);
                        else
                            q.colBase.delete(lc);
                    }
                }
        }
        // ---------- 民怨、灾年与起义 ----------
        function redirectRebels(oldTarget, newTarget, y, except) {
            for (const q of P)
                if (q.id !== except && q.rebel && q.died === null && q.target === oldTarget) {
                    if (q.n > 0)
                        trackCountry(q, -1);
                    q.target = newTarget;
                    if (q.n > 0)
                        trackCountry(q, 1);
                    q.rebelTargets.push([y, newTarget]);
                }
        }
        function overthrow(rb, q, y, capR) {
            const Q = P[q], Rb = P[rb], city = bigCity(capR, y);
            if (city >= 0)
                sacks.push(city, y, 0.35);
            const dead = shock(capR, 0.06, 'sack', y);
            // 先承继国统再交割辖区，避免 setOwner 把全境误记为刚征服。
            Rb.lin = Q.lin;
            Rb.colBase = Q.colBase;
            Rb.colSince = Q.colSince;
            inheritRegions(Array.from({ length: nR }, (_, i) => i + 1).filter(r => owner[r] === q || r === capR).map(r => [r, rb]), y);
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
            if (Rb.n > 0)
                trackCountry(Rb, -1);
            Rb.rebel = false;
            if (Rb.n > 0)
                trackCountry(Rb, 1);
            Rb.rebelUntil = y;
            redirectRebels(q, rb, y, rb);
            Rb.org = Q.org;
            Rb.dynStart = y;
            Rb.mandate = drawMandate();
            Rb.coh = 0.85;
            Rb.cap = capR;
            Rb.caps.push({ year: y, city, r: capR });
            Rb.lastCapMove = y;
            const restoreOf = Rb.rtype === 'loyalist' && Rb.memoryOf >= 0 && linkRestoration(P, rb, Rb.memoryOf, y, owner, 0) ? Rb.memoryOf : -1;
            Rb.outcome = 'overthrow';
            ev(y, 'overthrow', { p: rb, q, city, r: capR, restoreOf, dead });
            for (let r = 1; r <= nR; r++)
                if (owner[r] === rb)
                    unrest[r] *= 0.4;
        }
        function settleRebel(rb, y, why, force) {
            const Rb = P[rb], oldTarget = Rb.target;
            if ((Rb.rebelGoal !== 'independence' && !force) || !canRebelFound(rb, y, why === 'end'))
                return;
            // 朝廷仍存时，割据建国须有国家名额；朝廷已亡则承接其原有名额。
            if (P[oldTarget].died === null && !countrySlots())
                return;
            if (Rb.n > 0)
                trackCountry(Rb, -1);
            Rb.rebel = false;
            if (Rb.n > 0)
                trackCountry(Rb, 1);
            Rb.rebelUntil = y;
            if (P[oldTarget].died !== null)
                redirectRebels(oldTarget, rb, y, rb);
            Rb.coh = 0.8;
            Rb.dynStart = y;
            Rb.mandate = drawMandate();
            Rb.claimLin = P[Rb.target].lin;
            Rb.claimUntil = y + 300;
            let restoreOf = -1;
            if (Rb.rtype === 'loyalist' && Rb.memoryOf >= 0 && linkRestoration(P, rb, Rb.memoryOf, y, owner, 0)) {
                restoreOf = Rb.memoryOf;
                Rb.lin = P[restoreOf].lin;
            }
            if (Rb.rtype === 'religious') {
                Rb.theo = y;
                Rb.theoRel = Rb.relAt;
            } // 教民起义建国：政教合一
            Rb.outcome = 'state';
            ev(y, 'rebelState', { p: rb, q: Rb.target, r: Rb.cap, restoreOf, why });
        }
        // 建国需要真实、连片、有人口的支持地，以及现存城市或草原游牧基础。
        function canRebelFound(p, y, anyAge) {
            const q = P[p];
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
                            if (bigCity(r, y) >= 0 || (typeOfCult(q.civ) === 'pastoral' && R.pasture[r] >= .35))
                                seat = true;
                        }
                        for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                            const b = R.nbr[k];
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
        // ---------- 飞地：与本土隔着他国、又远又小的零碎领地守不住，多半割让（或被邻国吞并）给包围它的国家；海外与大块的领地不在此列 ----------
        function resolveExclaves(y, final) {
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            const byP = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0 && !P[p].rebel) {
                    let L = byP.get(p);
                    if (!L)
                        byP.set(p, L = []);
                    L.push(r);
                }
            }
            for (const [p, regs] of byP) {
                if (regs.length < 2)
                    continue;
                const q = P[p];
                const seen = new Set(), comps = [];
                for (const s0 of regs) {
                    if (seen.has(s0) || owner[s0] !== p)
                        continue;
                    const g = [s0];
                    seen.add(s0);
                    for (let i = 0; i < g.length; i++)
                        for (let k = R.off[g[i]]; k < R.off[g[i] + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const b = R.nbr[k];
                            if (owner[b] === p && !seen.has(b)) {
                                seen.add(b);
                                g.push(b);
                            }
                        }
                    comps.push(g);
                }
                if (comps.length < 2)
                    continue;
                let main = comps.find(g => g.includes(q.cap)) || comps.reduce((a, b) => b.length > a.length ? b : a);
                const largest = comps.reduce((a, b) => b.length > a.length ? b : a);
                if (main !== largest && main.length < 0.5 * largest.length && R.landComp[main[0]] === R.landComp[largest[0]]) {
                    // 失去陆上联系时也不能让短期攻占的新地取代本土。
                    const body=largest.filter(r=>coreDistrict(q,r,y));
                    const residents=regs=>regs.reduce((s,r)=>s+human.total(r),0);
                    const city=body.length>2*main.length && residents(body)>residents(main)*1.5 ? coreRefuge(q,body,y) : -1;
                    if (city>=0 && y-C.cities[city].founded>=50) {
                        recordCapital(q,y,'exclave',C.cities[city].r,city);
                        main = largest;
                    }
                } // 都城困在一小块孤地上：迁回疆土主体
                const lc = R.landComp[main[0]];
                for (const g of comps) {
                    if (g === main || R.landComp[g[0]] !== lc)
                        continue; // 隔海的领地不算
                    let far = Infinity;
                    for (const a of g)
                        for (const b of main) {
                            const d = kmBetween(a, b);
                            if (d < far)
                                far = d;
                        }
                    if (g.length > Math.max(3, 0.3 * main.length)) { // 大块的远地：与本土相隔太远，终会自立
                        if (far <= 350 || g.length < 3 || !splitSlots() || (!final && rndX() > 0.12))
                            continue;
                        const seat = bigRegion(g, y), civ = creole(seat, q, y);
                        if (!civilized(civ) || seatCity(seat, y) < 0 && !R.pasture[seat])
                            continue;
                        const c = newPolity(y, seat, [{ id: p, kind: 'secede' }], civ);
                        P[c].org = q.org;
                        P[c].claimLin = q.lin;
                        P[c].claimUntil = y + 300;
                        P[c].coh = 0.8;
                        inheritRegions(g.map(r => [r, c]), y);
                        ev(y, 'secede', { p: c, q: p, r: seat });
                        continue;
                    }
                    const touch = new Map();
                    for (const a of g)
                        for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const o = owner[R.nbr[k]];
                            if (o !== p && live(o))
                                touch.set(o, (touch.get(o) || 0) + Math.max(1, R.edges[R.eid[k]].len || 1));
                        }
                    let to = -1, best = 0;
                    for (const [o, v] of touch)
                        if (v > best) {
                            best = v;
                            to = o;
                        }
                    if (to < 0 || topLiege(to) === topLiege(p))
                        continue;
                    if (final ? far <= 120 : rndX() > (far > 250 ? 0.45 : far > 120 ? 0.2 : 0.06))
                        continue; // 越远越难守；终局时远处的飞地一并结清
                    inheritRegions(g.map(r => [r, to]), y);
                    if (q.peakN >= 3 || P[to].peakN >= 3)
                        ev(y, 'exclave', { p: to, q: p, r: g[0], n: g.length });
                }
            }
        }
        // ---------- 海上力量：希腊、南岛式的群岛文明 ----------
        // 陆战只走陆路；海上另算：海洋文明、商贸文化，以及疆土多在海岛与沿海的国家有海上力量，航程随时代增长。
        //  - 拓殖：附近无主的海岛渐次收入版图（南岛式的岛链扩张）；
        //  - 渡海兼并：疆土全在海岛上的小国，被航程以内更强的海上国家兼并或收为附庸——群岛由此归于一两个海上强国（雅典、塞琉、满者伯夷式），
        //    而不是一岛一国，把国家数量的份额都占在海上
        function seaStep(y, pw, cs) {
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            const coastN = new Float64Array(P.length), islN = new Float64Array(P.length);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                if (R.coast[r])
                    coastN[p]++;
                if (isle(r))
                    islN[p]++;
            }
            const marC = new Float64Array(P.length).fill(-1);
            const mar = p => { if (marC[p] >= 0)
                return marC[p]; const q = P[p], n = Math.max(1, q.n); let m = typeOfCult(q.civ) === 'maritime' ? 1 : polStyle(q) === 'mercantile' ? 0.8 : 0; m = Math.max(m, 0.7 * coastN[p] / n, islN[p] / n); return (marC[p] = m); };
            const range = p => SEA_KM[clamp(cs[p] || Math.max(2, sg[P[p].cap]), 1, 8)] * (0.5 + 0.7 * mar(p));
            const boost = overfull() ? 2 : 1; // 收束期国家太多：海上兼并更频繁
            // 拓殖无主的海岛
            for (let r = 1; r <= nR; r++) {
                if (owner[r] >= 0 || !isle(r) || !habitable(r) || sg[r] < 1)
                    continue;
                let to = -1, bv = 0;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    if (!eSea[k])
                        continue;
                    const o = owner[R.nbr[k]];
                    if (!live(o) || looseAt(P[o], y) === 'primitive' || nwBlock(o, r, y))
                        continue;
                    const km = R.edges[R.eid[k]].km;
                    if (km > range(o))
                        continue;
                    const v = pw[o] * mar(o);
                    if (v > bv) {
                        bv = v;
                        to = o;
                    }
                }
                if (to >= 0 && rndSea() < 0.04 + 0.12 * mar(to)) {
                    setOwner(r, to, y);
                    ev(y, 'islandSettle', { p: to, r, n: 1, regions: [r] });
                }
            }
            // 渡海兼并：疆土全在海岛上的小国
            const byP = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p >= 0) {
                    let L = byP.get(p);
                    if (!L)
                        byP.set(p, L = []);
                    L.push(r);
                }
            }
            const done = new Set();
            for (const [v, regs] of byP) {
                const V = P[v];
                if (!live(v) || done.has(v) || V.n > ISL_N || !regs.every(isle))
                    continue;
                let to = -1, bv = 0;
                for (const a of regs)
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const o = owner[R.nbr[k]];
                        if (o === v || !live(o) || done.has(o) || topLiege(o) === topLiege(v) || allied(o, v))
                            continue;
                        if (R.edges[R.eid[k]].km > range(o))
                            continue;
                        const v2 = pw[o] * (0.4 + mar(o));
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0)
                    continue;
                const m = mar(to), need = m >= 0.5 ? 1.6 : 3;
                if ((pw[to] || 0) < need * (pw[v] || 0.01) || (cs[to] || 0) < 3)
                    continue;
                if (rndSea() > (0.03 + 0.07 * m) * boost)
                    continue;
                done.add(v);
                done.add(to);
                if (V.liege < 0 && !looseAt(V, y) && feudal(cs[to], y) && !overfull() && rndSea() < 0.4) {
                    setLiege(v, to, y, 'submit');
                    continue;
                }
                inheritOwned(v, to, y);
                for (const X of P)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, to, y, 'dynasty', true);
                if (V.liege >= 0)
                    setLiege(v, -1, y, 'annexV', true);
                kill(v, y, to, 'integrate');
                ev(y, 'islandAnnex', { p: to, q: v, r: regs[0] });
            }
            // 海岛诸部会盟：群岛上的部落联盟、诸部隔着不远的海峡归附更大的一部或近旁的海上国家（南岛式的跨岛酋邦），群岛不会一岛一部
            for (const [v, regs] of byP) {
                const V = P[v];
                if (!live(v) || done.has(v) || !looseAt(V, y) || V.liege >= 0 || !regs.every(isle))
                    continue;
                let to = -1, bv = 0;
                for (const a of regs)
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        if (!eSea[k])
                            continue;
                        const o = owner[R.nbr[k]];
                        if (o === v || !live(o) || done.has(o) || P[o].liege >= 0)
                            continue;
                        const km = R.edges[R.eid[k]].km, O = P[o];
                        if (km > Math.max(SEA_LINK * (looseAt(P[o], y) ? 2 : 1.6), range(o)))
                            continue;
                        if (O.n < V.n && (pw[o] || 0) < 1.3 * (pw[v] || 0.01))
                            continue;
                        const v2 = (O.n + 1) * (1 + mar(o)) / (1 + km / 200);
                        if (v2 > bv) {
                            bv = v2;
                            to = o;
                        }
                    }
                if (to < 0 || rndSea() > (0.06 + 0.06 * mar(to)) * boost)
                    continue;
                done.add(v);
                done.add(to);
                inheritOwned(v, to, y);
                for (const X of P)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, to, y, 'dynasty', true);
                kill(v, y, to, 'integrate');
                ev(y, looseAt(P[to], y) ? 'looseJoin' : 'islandAnnex', { p: to, q: v, r: regs[0] });
            }
        }
        // ---------- 收束：最后一段历史把国家数量引向目标 ----------
        // 国家多于当年的收束曲线时，按“最容易被并掉”的次序结清：附庸被撤藩、海岛小国被渡海兼并、部落联盟被邻国吞并或并入更大的联盟、
        // 小国被十倍于己的强邻归并（联姻承袭）；国家太少时，疆土远超常规的大国分裂。每年只结清一部分差额，曲线平滑，不在最后一年突击
        function convergeStep(y, pw, cs) {
            if (y < convStart || convFrom < 0)
                return;
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            // 两本账分开结清：成形的国家向开局所选的数量收拢；松散政体向自己的小份额收拢（它们之间合并、或被邻国收服，都不动成形国家的数目）
            const gap = solidN() - targetAt(y);
            let fadedN = 0;
            for (const q of P)
                if (live(q.id) && faded(q) && inQuota(q))
                    fadedN++;
            fadedLive = fadedN;
            const fgap = fadedN - fadedGoalAt(y), lastTick = y + TICK > E;
            if (gap > 0.5 || fgap > 0.5) {
                const quota = { solid: gap > 0.5 ? Math.ceil(gap * (lastTick ? 1 : 0.35)) : 0, faded: fgap > 0.5 ? Math.ceil(fgap * (lastTick ? 1 : 0.35)) : 0 }, C = [];
                const touch = new Map(); // v → Map(o → 接壤长度)
                for (let a = 1; a <= nR; a++) {
                    const v = owner[a];
                    if (v < 0)
                        continue;
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        const o = owner[R.nbr[k]];
                        if (o < 0 || o === v)
                            continue;
                        const ed = R.edges[R.eid[k]];
                        if (eSea[k] && ed.km > 400)
                            continue;
                        let m = touch.get(v);
                        if (!m)
                            touch.set(v, m = new Map());
                        m.set(o, (m.get(o) || 0) + (eSea[k] ? 0.3 : 1));
                    }
                }
                const mainland = new Int32Array(P.length), held = new Uint8Array(P.length);
                for (let r = 1; r <= nR; r++)
                    if (owner[r] >= 0) {
                        held[owner[r]] = 1;
                        if (!isle(r))
                            mainland[owner[r]]++;
                    }
                let islandN = 0;
                for (const q of P)
                    if (live(q.id) && held[q.id] && !mainland[q.id] && !faded(q) && inQuota(q))
                        islandN++;
                const islandK = islandN > islandGoal ? 5 : 0.8; // 海岛小国超出应有份额时先并（不能把大陆国家的份额占掉）
                const pwOf = p => Math.max(0.01, pw[p] || 0.05);
                for (const q of P) {
                    const v = q.id;
                    if (!live(v) || !inQuota(q))
                        continue;
                    const F = faded(q), cls = F ? 'faded' : 'solid';
                    if (!quota[cls])
                        continue;
                    let to = -1, sc = 0, kind = 'union';
                    if (q.liege >= 0 && live(q.liege)) {
                        to = q.liege;
                        kind = 'vassalAnnex';
                        sc = 2.5 * (1 + Math.log(Math.max(1, pwOf(to) / pwOf(v))));
                    }
                    else {
                        const m = touch.get(v);
                        if (!m)
                            continue;
                        const L = looseAt(q, y), islandV = !mainland[v];
                        for (const [o, len] of m) {
                            if (!live(o) || topLiege(o) === v)
                                continue;
                            const oF = faded(P[o]);
                            if (!F && oF)
                                continue; // 成形的国家只并入成形的国家：并入松散政体不会让国家变少，反倒把国土变成渐淡的部族之地
                            const peer = F && oF; // 有成形的邻国时多半由邻国收服（现在的世界以成形的国家为主）；松散政体之间：地盘大的一方合并小的（国力多半都很弱，不看倍数）
                            const ratio = peer ? Math.max(1, P[o].n / Math.max(1, q.n)) * Math.max(0.8, pwOf(o) / pwOf(v)) : pwOf(o) / pwOf(v);
                            if (peer ? P[o].n < q.n : ratio < (F ? 1.2 : 2))
                                continue;
                            const fo = P[o].admFill || 0;
                            if (!oF && fo > 1.15)
                                continue; // 行政容量已满的大国不再接收归并，小邦并入别的邻国
                            const v2 = (1 + Math.log(Math.max(1, ratio))) * Math.sqrt(Math.min(len, 9)) * (islandV && !F ? islandK : 1) * (F && !oF ? 4 : 1) * (imperial.has(o) && fo < 0.9 ? 2.5 : 1) * (fo > 0.9 ? 0.4 : 1); /* 小邦多半并入称雄一方、尚有余力的大国 */
                            if (v2 > sc) {
                                sc = v2;
                                to = o;
                            }
                        }
                        if (to < 0)
                            continue;
                        kind = islandV && !L ? 'islandAnnex' : L ? (looseAt(P[to], y) ? 'looseJoin' : 'annex') : F ? 'annex' : pwOf(to) >= 6 * pwOf(v) && rndConv() < 0.5 ? 'annex' : 'union';
                    }
                    C.push({ v, to, cls, sc: sc / (1 + q.n / Math.max(1, regionsPerCountry)), kind });
                }
                C.sort((a, b) => b.sc - a.sc || a.v - b.v);
                const used = new Set(), recv = new Set(); // used：本轮已被并掉的；recv：本轮刚接收了别国的（不在同一轮里再被并掉，免得一串连锁）
                for (const c of C) {
                    if (!quota.solid && !quota.faded)
                        break;
                    if (!quota[c.cls] || used.has(c.v) || recv.has(c.v) || used.has(c.to) || !live(c.v) || !live(c.to))
                        continue;
                    used.add(c.v);
                    recv.add(c.to);
                    const V = P[c.v], first = V.cap;
                    inheritOwned(c.v, c.to, y);
                    for (const X of P)
                        if (X.died === null && X.liege === c.v)
                            setLiege(X.id, c.to, y, 'dynasty', true);
                    if (c.kind === 'vassalAnnex') {
                        setLiege(c.v, -1, y, 'annexV');
                        kill(c.v, y, c.to, 'integrate');
                    }
                    else {
                        if (V.liege >= 0)
                            setLiege(c.v, -1, y, 'annexV', true);
                        if (c.kind === 'annex')
                            kill(c.v, y, c.to);
                        else {
                            kill(c.v, y, c.to, 'integrate');
                            ev(y, c.kind, { p: c.to, q: c.v, r: first });
                        }
                    }
                    quota[c.cls]--;
                }
            }
            if (fgap < -0.5)
                frontierBreakaway(y, Math.ceil(-fgap * (lastTick ? 1 : 0.35)));
            if (gap < -0.5) {
                let quota = Math.ceil(-gap * (lastTick ? 1 : 0.35));
                const key = h.histV >= 2 ? q => Math.sqrt(q.n) * Math.pow(1.3 - q.coh, 2) * (0.6 + (q.rugNow || 0.5)) / (q.craft || 1) // 1.6.5：先裂人心离散、治理薄弱的国家，治理得好的大国不因“国家数不够”被拆
                    : q => q.n * (1.3 - q.coh) * (0.6 + (q.rugNow || 0.5)); // 先裂山地与人心离散的大国；称雄一方的大国排在最后
                const big = P.filter(q => live(q.id) && !faded(q) && q.liege < 0 && q.n >= Math.max(6, 1.8 * regionsPerCountry)).sort((a, b) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || key(b) - key(a) || a.id - b.id);
                for (const q of big) {
                    if (quota <= 0 || !splitSlots())
                        break;
                    const cst = Math.max(2, sg[q.cap]);
                    const res = splitRealm(q.id, y, 2 + (q.n >= 6 * regionsPerCountry ? 1 : 0), Math.max(150, REACH[cst] * 0.3), 'split');
                    if (!res || !res.kids.length)
                        continue;
                    q.coh = Math.max(0.4, q.coh - 0.1);
                    ev(y, 'split', { p: q.id, kids: res.kids, r: q.cap });
                    quota -= res.kids.length;
                }
                // 可分的国家不够时：远省割据自立（大国只失去边远的一省，仍是大国）
                if (quota > 0 && !lastTick) {
                    quota = Math.ceil(quota * 0.6);
                    const order = P.filter(q => live(q.id) && !faded(q) && q.liege < 0 && q.org && q.n >= 6).sort((a, b) => (imperial.has(a.id) ? 1 : 0) - (imperial.has(b.id) ? 1 : 0) || b.n - a.n || a.id - b.id);
                    for (let pass = 0; pass < 2 && quota > 0; pass++)
                        for (const q of order) {
                            if (quota <= 0 || !splitSlots())
                                break;
                            if (!live(q.id))
                                continue;
                            const before = P.length;
                            secedeProvince(q.id, y, (q.reachNow || 600) * 0.35);
                            if (P.length > before)
                                quota--;
                        }
                }
            }
        }
        // 松散政体少于第 22 题的份额、又已没有无主之地可结盟时：远离都城、无城可守的草原与边疆（密林、荒漠、冻原）脱离控制，
        // 当地诸部恢复自治，结成游牧部族或部落联盟（史书里的“失其边地、诸部自立”）。只取成片的边地，城邑与都城一带不动
        function frontierBreakaway(y, quota) {
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            const wild = r => !isNW(r) && habitable(r) && human.total(r) > 0 && (R.pasture[r] >= 0.45 || ((R.frontier[r] >= 0.5 || forestCommunity(r) > 0.53) && !cityIn[r].some(i => alive(C.cities[i], y))));
            const minN = Math.max(2, Math.round(looseSize / 2)), cand = [];
            for (const q of P) {
                if (!live(q.id) || faded(q) || q.n < minN + 2 || imperial.has(q.id))
                    continue;
                const p = q.id, seen = new Set(); // 称雄一方的大国镇得住边疆（缺的松散政体由成形的国家名额补上）
                for (let r0 = 1; r0 <= nR; r0++) {
                    if (owner[r0] !== p || seen.has(r0) || r0 === q.cap || !wild(r0) || kmBetween(r0, q.cap) < 350)
                        continue;
                    const g = [r0];
                    seen.add(r0);
                    for (let i = 0; i < g.length; i++)
                        for (let k = R.off[g[i]]; k < R.off[g[i] + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const b = R.nbr[k];
                            if (seen.has(b) || owner[b] !== p || b === q.cap || !wild(b) || kmBetween(b, q.cap) < 350)
                                continue;
                            seen.add(b);
                            g.push(b);
                        }
                    if (g.length >= minN && g.length <= q.n * 0.6)
                        cand.push({ p, g });
                }
            }
            cand.sort((a, b) => b.g.length - a.g.length || a.p - b.p);
            const hit = new Set();
            for (const { p, g } of cand) {
                if (quota <= 0)
                    break;
                if (hit.has(p) || !live(p))
                    continue;
                hit.add(p);
                const piece = g.length > looseSize * 1.5 ? g.slice(0, Math.round(looseSize * 1.5)) : g; // BFS 顺序取一片相连的
                const cap = bigRegion(piece, y), civ = civilized(cult[cap]) ? cult[cap] : P[p].civ;
                if (!civilized(civ))
                    continue;
                releaseTribes(p, piece, y);
                const type = frontierGovernment(piece, sg);
                const id = newPolity(y, cap, [], civ), Q = P[id];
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
                quota--;
            }
        }
        // 被国家（或湖海）围住的零星无主小块：并入接壤最长的国家；没有陆上邻国的小岛、湖中洲就近归附（不超过 150 km）
        function absorbEnclosedPockets(y) {
            const seen = new Uint8Array(nR + 1), meanArea = R.area.reduce((a, b) => a + b, 0) / Math.max(1, nR);
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0;
            for (let first = 1; first <= nR; first++) {
                if (seen[first] || owner[first] >= 0)
                    continue;
                const comp = [first];
                seen[first] = 1;
                const touch = new Map();
                let area = 0, sea = null, seaKm = Infinity;
                for (let i = 0; i < comp.length; i++) {
                    const a = comp[i];
                    area += R.area[a];
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        const b = R.nbr[k], ed = R.edges[R.eid[k]];
                        if (ed.sea) {
                            if (live(owner[b]) && ed.km < seaKm) {
                                seaKm = ed.km;
                                sea = owner[b];
                            }
                            continue;
                        }
                        if (owner[b] >= 0) {
                            if (live(owner[b]))
                                touch.set(owner[b], (touch.get(owner[b]) || 0) + Math.max(1, ed.len || 1));
                        }
                        else if (!seen[b]) {
                            seen[b] = 1;
                            comp.push(b);
                        }
                    }
                }
                if (comp.length > 3 || area > 2.5 * meanArea)
                    continue;
                let to = -1, best = 0;
                for (const [o, v] of touch)
                    if (v > best) {
                        best = v;
                        to = o;
                    }
                if (to < 0 && sea !== null && seaKm <= 150)
                    to = sea;
                if (to < 0) {
                    let bk = 150;
                    for (let r = 1; r <= nR; r++) {
                        if (!live(owner[r]))
                            continue;
                        const km = kmBetween(r, comp[0]);
                        if (km < bk) {
                            bk = km;
                            to = owner[r];
                        }
                    }
                }
                if (to < 0)
                    continue;
                for (const r of comp)
                    setOwner(r, to, y);
                ev(y, 'territoryIntegrate', { p: to, r: comp[0], n: comp.length, regions: comp });
            }
        }
        // ---------- 松散政体：到现在仍无国家统治的可居之地，由当地诸部结成游牧部族、部落联盟或落后政体——它们也是有明确疆界的国家，
        //            只是内部松散，不设省份。种类看地理：草原牧地为游牧政体；已有酋邦、村社的为部落政体；仍以采集渔猎为生的为落后政体 ----------
        function looseKind(q) { const lo = looseAt(q, E); if (lo)
            return lo; if (q.republic || q.theo !== undefined || q.rebel)
            return null; if (nomadAt(q, E))
            return 'nomadic'; return stageAt(q.cap, E) <= 2 && bigCity(q.cap, E) < 0 ? 'tribal' : null; } // 有城邑的小国（城邦）不算
        // 松散政体在历史里自然生成：无主之地上的诸部，到了酋邦阶段（或在草原上放牧、在山林水泽渔猎）便会结成部落联盟、游牧部族或落后诸部，
        // 与城邦、王国一同参与历史——会扩张、被征服、分裂，出现城邑后归于一统、成为有都城的国家。快要自行发展出城邦的地方留给城邦。
        // 群岛上的诸部可以隔着不远的海峡结盟（南岛式的跨岛酋邦）。final：终局只把零星的无主小块并入邻国，不再凭空新立政体
        function formLoose(y, final) {
            const live = p => p >= 0 && P[p].died === null && !P[p].rebel && P[p].n > 0, rndL = final ? mulberry32((h.seed | 0) + 91019) : rndLoose;
            const cityNow = r => cityIn[r].some(i => alive(C.cities[i], y));
            const ok = r => owner[r] < 0 && habitable(r) && human.total(r) > 0 && (final || y >= D.settlementYear[r] + 40 || sg[r] >= 3) && (final || (sg[r] < 3 ? Y[3 * NN + r] > y + 150 : !cityNow(r)));
            const seen = new Uint8Array(nR + 1), comps = [];
            for (let r0 = 1; r0 <= nR; r0++) {
                if (seen[r0] || !ok(r0))
                    continue;
                const g = [r0];
                seen[r0] = 1;
                for (let i = 0; i < g.length; i++)
                    for (let k = R.off[g[i]]; k < R.off[g[i] + 1]; k++) {
                        const b = R.nbr[k];
                        if (seen[b] || !ok(b))
                            continue;
                        if (eSea[k] && !(isle(g[i]) && isle(b) && R.edges[R.eid[k]].km <= SEA_LINK * 1.4))
                            continue;
                        seen[b] = 1;
                        g.push(b);
                    }
                comps.push(g);
            }
            // 一两块的零星无主地紧邻国家：并入接壤最长的邻国
            const cand = [];
            for (const g of comps) {
                const folk = g.reduce((a, r) => a + human.total(r), 0);
                if (g.length < 3) {
                    const touch = new Map();
                    for (const a of g)
                        for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                            if (eSea[k])
                                continue;
                            const o = owner[R.nbr[k]];
                            if (live(o))
                                touch.set(o, (touch.get(o) || 0) + 1);
                        }
                    let to = -1, bv = 0;
                    for (const [o, v] of touch)
                        if (v > bv) {
                            bv = v;
                            to = o;
                        }
                    if (to >= 0 && (final || (rndL() < 0.15 && !g.some(r => nwBlock(to, r, y))))) {
                        for (const r of g)
                            setOwner(r, to, y);
                        ev(y, 'territoryIntegrate', { p: to, r: g[0], n: g.length, regions: g });
                        continue;
                    }
                    if (folk < 3000)
                        continue;
                }
                if (final)
                    continue;
                let st = 0;
                for (const r of g)
                    st = Math.max(st, sg[r]);
                const localEconomy = g.reduce((v, r) => v + Math.max(R.pasture[r], forestCommunity(r)), 0) / g.length;
                if (rndL() > (st >= 2 ? 0.3 : st === 1 ? 0.1 : 0.05) + 0.28 * localEconomy * economyPrior)
                    continue; // 酋邦阶段的诸部很快结盟；仍以采集渔猎为生的散居部族要久得多
                const nwG = g.filter(isNW).length * 2 > g.length, islG = g.every(isle); // 群岛上的诸部结成的联盟更大（跨岛酋邦），一岛一部的情形少
                cand.push({ g, nw: nwG ? 1 : 0, score: st * 1e7 + folk, want: Math.max(1, Math.round(g.length / (looseSize * (islG ? 2.2 : 1)))) });
            }
            if (final)
                return;
            cand.sort((a, b) => a.nw - b.nw || (a.nw ? b.score - a.score : 0)); // 新大陆：名额有限，先给人烟最盛、发展最早的地方
            const anyCiv = (() => { for (let c = 0; c < (h.civLib || []).length; c++)
                if (civilized(c))
                    return c; return -1; })();
            const civNear = r0 => { const q0 = [r0], s0 = new Set(q0); for (let i = 0; i < q0.length && i < 400; i++) {
                const r = q0[i];
                for (const c of [cult[r], R.civ[r]])
                    if (civilized(c))
                        return c;
                for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                    const b = R.nbr[k];
                    if (!s0.has(b)) {
                        s0.add(b);
                        q0.push(b);
                    }
                }
            } return anyCiv; };
            // 收束期：只有松散政体少于自己的份额时，余下的部族之地才继续结盟（不占成形国家的名额）
            let looseShort = Infinity;
            if (y >= convStart) {
                let n = 0;
                for (const q of P)
                    if (live(q.id) && faded(q) && inQuota(q))
                        n++;
                looseShort = Math.max(0, Math.floor(fadedGoalAt(y)) - n);
            }
            let nwN = nwNativeN();
            const nwCap = nwCapAt(y);
            for (const c of cand) {
                const g = c.g, inG = new Set(g);
                let k, capSize = y < ys ? 2 + Math.floor(3 * y / Math.max(1, ys)) : Infinity;
                if (c.nw) {
                    k = Math.min(c.want, nwCap - nwN);
                    if (k <= 0)
                        continue;
                    nwN += k;
                    capSize = Math.min(looseSize, nwSizeAt(y));
                } // 新大陆：只在一小片土地上结成部落联盟，其余仍是无主的部族之地
                else {
                    const slots = Math.min(y >= convStart ? Math.max(countrySlots(), looseShort) : Infinity, looseShort);
                    if (slots <= 0)
                        continue;
                    looseShort -= Math.min(c.want, slots);
                    k = Math.min(c.want, slots, y < ys ? 1 : Infinity);
                }
                // 分成 k 部：各以人烟最盛、彼此相距最远的地方为中心
                const seeds = [bigRegion(g, y)];
                while (seeds.length < k) {
                    let b = -1, bd = -1;
                    for (const r of g) {
                        if (seeds.includes(r))
                            continue;
                        let d = Infinity;
                        for (const s0 of seeds)
                            d = Math.min(d, kmBetween(s0, r));
                        const v = d * (1 + Math.sqrt(human.total(r) / 1e4));
                        if (v > bd) {
                            bd = v;
                            b = r;
                        }
                    }
                    if (b < 0)
                        break;
                    seeds.push(b);
                }
                const part = new Map(seeds.map((s0, i) => [s0, i])), qq = seeds.slice(), size = seeds.map(() => 1);
                for (let i = 0; i < qq.length; i++) {
                    const a = qq[i];
                    for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                        const b = R.nbr[kk];
                        if (!inG.has(b) || part.has(b))
                            continue;
                        if (eSea[kk] && !(R.edges[R.eid[kk]].km <= SEA_LINK * 1.4))
                            continue;
                        const pi = part.get(a);
                        if (size[pi] >= capSize)
                            continue;
                        part.set(b, pi);
                        size[pi]++;
                        qq.push(b);
                    }
                }
                for (let i = 0; i < seeds.length; i++) {
                    const piece = g.filter(r => part.get(r) === i);
                    if (piece.reduce((sum, r) => sum + human.total(r), 0) < 3000)
                        continue;
                    const cap = bigRegion(piece, y);
                    const civ = civilized(cult[cap]) ? cult[cap] : civNear(cap);
                    if (civ === -1 || !civilized(civ))
                        continue;
                    const type = frontierGovernment(piece, sg);
                    const id = newPolity(y, cap, [], civ), Q = P[id];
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
        function nwTrim(y, slack = 1) {
            if (!NW_MAX)
                return;
            const lim = nwCapAt(y) + slack;
            for (let guard = 0, n = nwNativeN(); n > lim && guard < 20; guard++, n = nwNativeN()) {
                let v = -1;
                for (const id of activeCountryActors.keys()) {
                    const q = P[id];
                    if (!nwNatQ(q) || q.rebel || q.died !== null || P.some(X => X.rebel && X.died === null && X.target === id))
                        continue;
                    if (v < 0 || q.n < P[v].n)
                        v = id;
                }
                if (v < 0)
                    break;
                const V = P[v], touch = new Map(), regs = [];
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== v)
                        continue;
                    regs.push(r);
                    for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                        if (eSea[k])
                            continue;
                        const o = owner[R.nbr[k]];
                        if (o >= 0 && o !== v && nwNatQ(P[o]) && P[o].died === null && !P[o].rebel)
                            touch.set(o, (touch.get(o) || 0) + 1);
                    }
                }
                let to = -1, bv = 0;
                for (const [o, c] of touch)
                    if (c > bv) {
                        bv = c;
                        to = o;
                    }
                for (const X of P)
                    if (X.died === null && X.liege === v)
                        setLiege(X.id, -1, y, 'free', true);
                if (to >= 0) {
                    inheritOwned(v, to, y);
                    kill(v, y, to, 'integrate');
                    ev(y, looseAt(P[to], y) ? 'looseJoin' : 'union', { p: to, q: v, r: V.cap });
                }
                else {
                    inheritRegions(regs.map(r => [r, -1]), y);
                    kill(v, y, -1, 'quiet');
                    ev(y, 'nwDisperse', { p: v, r: V.cap, n: regs.length });
                }
            }
        }
        // 部落联盟出现城邑：诸部归于一统，首领定居城中，成为有都城的国家（酋邦 / 城邦 / 王国，同一政权）；游牧部族筑城定居时同理
        function looseRise(y) {
            for (const q of P) {
                if (q.died !== null || !q.n || !looseAt(q, y))
                    continue;
                if (q.loose === 'nomadic') {
                    if (q.settled !== undefined && q.settled <= y)
                        q.looseUntil = Math.max(q.born, q.settled);
                    continue;
                }
                let best = -1, bp = 0;
                for (let r = 1; r <= nR; r++) {
                    if (owner[r] !== q.id || sg[r] < 3)
                        continue;
                    const c = bigCity(r, y);
                    if (c < 0)
                        continue;
                    const population = popAt(c, y);
                    // A small forest trading post can coexist with dispersed village government.
                    if (forestCommunity(r) > 0.43 && R.pot[r] < 0.45 && sg[r] < 7 &&
                        population < Math.max(1400, human.total(r) * 0.10)) continue;
                    const v = population * (r === q.cap ? 1.5 : 1);
                    if (v > bp) {
                        bp = v;
                        best = r;
                    }
                }
                if (best < 0)
                    continue;
                q.looseUntil = y;
                q.cityBorn = true;
                q.coh = Math.max(q.coh, 0.75);
                if (best !== q.cap) {
                    q.cap = best;
                    q.caps.push({ year: y, city: bigCity(best, y), r: best });
                    q.lastCapMove = y;
                }
                ev(y, 'looseRise', { p: q.id, r: best, lt: q.loose, city: bigCity(best, y) });
            }
        }
        function disperseRebel(p, y, target) {
            const q = P[p];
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
        function unrestStep(y, alivePs, cs, cap, reach) {
            // 灾年：干旱区多大旱，大河两岸多大水，其余是蝗灾与饥荒；一次覆盖一片相连的地方
            for (let r = 1; r <= nR; r++)
                famine[r] *= 0.5;
            if (rndU() < 0.3) {
                const wv = r => owner[r] >= 0 ? vuln[r] * clamp((y - lastFam[r]) / 150, 0.05, 1) : 0;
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
                        for (let k = R.off[cl[i]]; k < R.off[cl[i] + 1] && cl.length < size; k++) {
                            const b = R.nbr[k];
                            if (!seen.has(b) && !eSea[k] && R.weight[b] > 0) {
                                seen.add(b);
                                cl.push(b);
                            }
                        }
                    for (const r of cl) {
                        famine[r] = 1;
                        lastFam[r] = y;
                        for (const i of cityIn[r])
                            if (alive(C.cities[i], y) && rndU() < 0.5)
                                sacks.push(i, y, 0.15);
                    }
                    const kind = R.arid[r0] + R.semiArid[r0] * 0.6 > 0.35 ? 'drought' : R.river[r0] >= 3 ? 'flood' : rndU() < 0.5 ? 'locust' : 'famine';
                    // 饿殍：灾情轻重看灾种；朝廷有官僚与仓储（官僚制思潮）能赈济，死者少三成；已近承载之限的地方存粮最少，死得最多
                    const base = { drought: 0.08, flood: 0.05, locust: 0.06, famine: 0.08 }[kind];
                    let dead = 0;
                    for (const r of cl) {
                        const o = owner[r], relief = o >= 0 && P[o].org != null && has('bureau', P[o].cap, y) ? 0.7 : 1, full = Math.min(1.2, human.total(r) / carryOf(r));
                        const terrainLoss = R.nature[kind]?.[r] ?? 1;
                        const wMit = terrainLoss * (worksSim ? worksSim.disasterFactor(r, kind) : 1) *
                            (opt.magic && has('arcaneRelief',r,y) ? .85 : 1);
                        dead += shock(r, base * relief * wMit * (0.5 + 0.6 * full) * (0.7 + 0.6 * rndP()), 'famine', y);
                    }
                    ev(y, 'disaster', { p: owner[r0], r: r0, dk: kind, n: cl.length, dead, regions: cl.slice() });
                    if (worksSim && worksSim.enabled)
                        worksSim.onDisaster(y, kind, cl, ev, shock, unrest);
                }
            }
            // 民怨：赋役、灾荒、异族统治、信仰不合、王朝末年、新近征服、遗民记忆；近都城、太平久则回落
            const aliveLin = new Set();
            for (const p of alivePs)
                if (P[p].died === null)
                    aliveLin.add(P[p].lin);
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0 || P[p].rebel) {
                    unrest[r] *= 0.8;
                    cause[r] = 0;
                    continue;
                }
                const q = P[p], tribal = !!looseAt(q, y) || nomadAt(q, y) || (sg[q.cap] || 0) <= 2; // 部族、游牧、酋邦：不征赋役，也谈不上朝廷衰败
                // 本轮新立的政权（起义、分裂、建国）还没有本轮的容量与投送距离：按都城的阶段估一个，免得民怨算成 NaN 后永远卡在这片土地上
                const capP = cap[p] > 0 ? cap[p] : Math.max(1, regionsPerCountry * .85, CAP[clamp(sg[q.cap] || 2, 2, 8)] * scale * geographicScale * geographicScale * eraOf(sg[q.cap] || 2).cap);
                const reachP = reach[p] > 0 ? reach[p] : REACH[clamp(sg[q.cap] || 2, 1, 8)] * geographicScale * eraOf(sg[q.cap] || 2).reach;
                const over = tribal ? 0 : Math.max(0, q.n / capP - 0.8), sr = q.theoRel !== undefined ? q.theoRel : rel[q.cap];
                const effects = regionEffects(r), culturalShare = human.share(r, 'culture', q.civ), tolerance = clamp(effects.tolerance, 0, 0.8);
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
                if (p < 0 || P[p].rebel || y < calmUntil[r])
                    continue;
                const u = unrest[r] + 0.03 * Math.min(3, tradition[r]);
                const o = hot.get(p);
                if (o === undefined || u > o[1])
                    hot.set(p, [r, u]);
            }
            for (const [p, [r, u]] of [...hot].sort((a, b) => a[0] - b[0])) {
                const q1 = P[p], st = Math.min(8, sg[q1.cap] || 0);
                if (st < 3 || looseAt(q1, y) || nomadAt(q1, y))
                    continue; // 史前：部落联盟、游牧部族、酋邦不起义
                if (q1.n < 3 || y - (q1.lastRevolt || -1e9) < REVOLT_GAP[st] || (isNW(q1.cap) && typeOfCult(q1.civ) === 'new-world'))
                    continue;
                if ((sg[r] || 0) < 2)
                    continue; // 尚无农耕定居的边地：没有可以揭竿的编户
                const thr = st >= 5 ? 0.58 : 0.66;
                if (u < thr || rndU() > REVOLT_K[st] * Math.min(0.6, u - thr + 0.04))
                    continue; // 民怨再高，十年里揭竿的机会也有上限
                const q = P[p], cl = [r], seen = new Set(cl), maxN = Math.max(1, Math.min(8, Math.floor(q.n * 0.35)));
                for (let i = 0; i < cl.length && cl.length < maxN; i++)
                    for (let k = R.off[cl[i]]; k < R.off[cl[i] + 1] && cl.length < maxN; k++) {
                        const b = R.nbr[k];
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
                    continue;
                }
                if (revolution) {
                    dynasty(p, y, 'revolution');
                    continue;
                } // 近代：都城起事成为革命
                const rb = newPolity(y, seat, [{ id: p, kind: 'revolt' }], civ);
                const Rb = P[rb];
                Rb.rebel = true;
                Rb.rtype = rtype;
                Rb.rebelGoal = rtype === 'ethnic' || rtype === 'loyalist' ? 'independence' : 'overthrow';
                Rb.target = p;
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
                    for (const X of P)
                        if (X.lin === ml && X.died !== null && X.died < y && !X.restored && X.coreAtDeath && X.coreAtDeath.includes(r) && (last < 0 || X.died > P[last].died))
                            last = X.id;
                    Rb.memoryOf = last;
                }
                let dead = 0;
                for (const k of cl) {
                    setOwner(k, rb, y);
                    unrest[k] *= 0.6;
                    dead += shock(k, 0.03 + 0.03 * Math.min(1, famine[k] || 0), 'revolt', y);
                } // 揭竿之地：官军与义军反复拉锯
                ev(y, 'revolt', { p: rb, q: p, r: seat, rtype, cause: c0, famine: famine[r] > 0.3, dead });
            }
            // 起义的结局：被镇压 / 坚持六十年割据成国 / 朝廷先亡则自立
            for (const p of alivePs) {
                const Rb = P[p];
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
                if (P[Rb.target].died !== null) {
                    const other = alivePs.some(id => id !== p && P[id].rebel && P[id].died === null && P[id].target === Rb.target && P[id].rebelGoal === 'independence' && canRebelFound(id, y));
                    if (Rb.rebelGoal === 'independence' && canRebelFound(p, y))
                        settleRebel(p, y, 'fall');
                    else if (!other)
                        disperseRebel(p, y, -1);
                    continue;
                }
                // 起义的时限：揭竿而起之后十几二十年内必见分晓——割据成国、攻入都城，或被镇压、自行瓦解；没有绵延百年的“起义军”
                const age = y - Rb.rebelSince;
                if (Rb.rebelGoal === 'independence' && age >= REBEL_HOLD && canRebelFound(p, y))
                    settleRebel(p, y, 'hold');
                else if (Rb.rebelGoal !== 'independence' && age >= REBEL_HOLD + 10 && canRebelFound(p, y) && rndU() < 0.5)
                    settleRebel(p, y, 'stalemate', true); // 久攻都城不下，就地称王
                if (Rb.rebel && age >= REBEL_MAX) {
                    if (canRebelFound(p, y))
                        settleRebel(p, y, 'stalemate', true);
                    if (Rb.rebel)
                        disperseRebel(p, y, Rb.target);
                    continue;
                }
                if (Rb.rebel && y - Rb.lastRebelGain >= 20 && rndU() < .3 + .45 * P[Rb.target].n / Math.max(1, P[Rb.target].n + Rb.n))
                    disperseRebel(p, y, Rb.target);
            }
        }
        enforceRuinsThrough(E);
        // 树中城在终局留足常住人口。若本区曾因战乱等凋敝，先从近邻迁入真实住户，保留来源族群。
        const treeTown = h.settlements.find(s=>s.treeCity);
        if (treeTown) {
            const home = R.regionOf[treeTown.cell];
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
                sources.sort((a,b)=>kmBetween(home,a)-kmBetween(home,b));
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
        terminalCityPopulation = G.HistoryAdministration.cityPopulations(h, R, Float64Array.from({ length: nR + 1 }, (_, r) => human.total(r)),tradingPorts,E);
        // 终局：仍在进行的起义一并了结——据地成片、有城可守者割据成国，其余散去、土地归还朝廷（现在的地图上不留起义军控制区）
        for (const q of P)
            if (q.rebel && q.died === null) {
                if (q.n > 0)
                    settleRebel(q.id, E, 'end', true);
                if (q.rebel) {
                    if (q.n > 0)
                        disperseRebel(q.id, E, P[q.target].died === null ? q.target : -1);
                    else {
                        q.died = E;
                        q.rebelUntil = E;
                        q.outcome = 'suppress';
                    }
                }
            }
        nwTrim(E, 0); // 新大陆本土政权到现在也不过十个上下
        // 终局：被别国或湖海围住的零星无主小块，就近并入接壤最多的国家（部族与荒野的大片土地照旧）
        absorbEnclosedPockets(E);
        resolveExclaves(E, true);
        // 终点只校验现有国土与行政结构，不按国家数量吞并或结清战争。
        for (const q of P)
            if (q.died === null && q.n === 0)
                q.died = E;
        looseRise(E);
        formLoose(E, true);
        const looseNow = q => !!looseKind(q); // 游牧、部落与仍在酋邦阶段的政权都是松散政体
        for (const q of P)
            if (q.died === null && q.n > 0 && !q.rebel && !q.org && !looseNow(q))
                organize(q.id, E, true);
        for (let r = 1; r <= nR; r++)
            occSince[r] = -1e9;
        admin(E);
        separateFragments(E);
        allianceStep(E);
        // 松散政体（游牧部族、部落联盟、落后政体）不设省份：境内各部各领其地，现在的地图上只标“某某部、某某旗、某某盟”
        {
            const hit = new Set();
            for (let r = 1; r <= nR; r++) {
                const o = owner[r];
                if (o >= 0 && prov[r] >= 0 && looseNow(P[o])) {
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
        const adminDays = new Float64Array(nR + 1).fill(Infinity);
        enforceProvinces(E, adminDays);
        if (worksSim.enabled) worksSim.finish(E, owner, ev);
        R.improvements = G.HistoryWorksSim.shapeLand(h, R, worksSim.exportRaw());
        const { minTownPopulation, seatLand, townCapacity, residentsNeeded } = G.HistoryAdministration;
        const land = seatLand(h, R, C, E, opt.fullTerrain.P, opt.fullTerrain.Hy);
        const urban = new Float64Array(nR + 1);
        const localSeat = new Int32Array(nR + 1).fill(-1);
        h.settlements.forEach((s, i) => { urban[R.regionOf[s.cell]] += terminalCityPopulation[i]; });
        const canSeat = c => c && !peoples.closed[c.r] && c.idx >= 0 && !c.lost && G.HistoryCities.cityExists(c, E) && G.Society.settlementClimateAt(h, c.x, c.y);
        C.cities.forEach((c, i) => {
            if (!canSeat(c))
                return;
            const last = localSeat[c.r];
            if (last < 0 || terminalCityPopulation[c.idx] > terminalCityPopulation[C.cities[last].idx])
                localSeat[c.r] = i;
        });
        const otherTowns = r => urban[r] - (localSeat[r] < 0 ? 0 : terminalCityPopulation[C.cities[localSeat[r]].idx]);
        const capacity = r => townCapacity(human.total(r)) - otherTowns(r);
        // 小国迁民设治时，迁出地和接收地都要给乡村留足人口。
        function concentrate(regions, seat) {
            const nearest = regions.filter(r => r !== seat).sort((a, b) => kmBetween(a, seat) - kmBetween(b, seat));
            const need = () => Math.max(0, residentsNeeded(minTownPopulation + otherTowns(seat)) - human.total(seat));
            function transfer(r) {
                const n = Math.min(need(), human.total(r) - residentsNeeded(urban[r]));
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
            const seatIdx = localSeat[seat] < 0 ? -1 : C.cities[localSeat[seat]].idx;
            for (const r of [seat, ...nearest]) {
                let release = r === seat ? minTownPopulation - capacity(seat)
                    : urban[r] - townCapacity(Math.max(0, human.total(r) - need()));
                for (const i of R.cities[r]) {
                    if (release <= 0) break;
                    if (i === seatIdx || terminalCityPopulation[i] <= 0 || h.settlements[i].treeCity) continue;
                    const n = Math.min(release, terminalCityPopulation[i]);
                    terminalCityPopulation[i] -= n;
                    urban[r] -= n;
                    release -= n;
                }
                if (r !== seat) transfer(r);
                if (!need()) return;
            }
        }
        for (const q of P) {
            if (q.died !== null || q.n <= 0 || q.rebel)
                continue;
            const current = q.caps.at(-1).city, old = C.cities[current];
            if (owner[q.cap] === q.id && canSeat(old) && old.tier !== 'site' && terminalCityPopulation[old.idx] >= minTownPopulation) {
                // 最后一轮合并、失地和人口结算也可能改变治理中心。沿用历代相同的迁都门槛。
                if(q.n>=5)reviewSeat(q,ownedRegions(q.id),E,localSeat);
                continue;
            }
            const regions = ownedRegions(q.id);
            const refuge = coreRefuge(q, regions, E, localSeat);
            if (refuge >= 0) {
                recordCapital(q, E, 'final', C.cities[refuge].r, refuge);
                continue;
            }
            let bestTown = -1, siteRegion = 0;
            for (const r of regions) {
                const i = localSeat[r];
                if (i >= 0 && C.cities[i].tier !== 'site' && terminalCityPopulation[C.cities[i].idx] >= minTownPopulation &&
                    (bestTown < 0 || terminalCityPopulation[C.cities[i].idx] > terminalCityPopulation[C.cities[bestTown].idx]))
                    bestTown = i;
                if (!peoples.closed[r] && (land[r] || i >= 0) && (!siteRegion || capacity(r) > capacity(siteRegion)))
                    siteRegion = r;
            }
            if (bestTown >= 0) {
                recordCapital(q, E, 'final', C.cities[bestTown].r, bestTown);
                continue;
            }
            if (!siteRegion || townCapacity(regions.reduce((sum, r) => sum + human.total(r), 0)) < minTownPopulation) {
                releaseTribes(q.id, regions, E);
                for (const v of P)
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
        recordPop(E);
        peoples.census(E,true);
        recordHuman(E, lastHumanTick);
        for (const q of P)
            if (q.crown !== undefined && q.died !== null)
                uncrown(q.id, q.died); // 帝统随亡国而绝
        // ---------- 首都与战争对城市人口的影响（终点人口不变） ----------
        // 推演用的粗采样（C.pop）与展示用的细采样（C.popF）各自乘上同一套系数
        for (const [A, nT, st] of [[C.pop, C.popN, C.popStep], [C.popF, C.popNF, C.popStepF]]) {
            if (!A)
                continue;
            const mult = new Float64Array(C.cities.length * nT).fill(1);
            for (const q of P) {
                for (let i = 0; i < q.caps.length; i++) {
                    const c = q.caps[i];
                    if (c.city < 0)
                        continue;
                    const a = c.year, b = i + 1 < q.caps.length ? q.caps[i + 1].year : (q.died === null ? E + 1 : q.died);
                    for (let j = 0; j < nT; j++) {
                        const y = Math.min(E, j * st);
                        if (y < a - 50 || y > b + 150)
                            continue;
                        const ramp = y < a ? (y - a + 50) / 50 : y > b ? 1 - (y - b) / 150 : 1, boost = 1 + 0.6 * Math.min(1, Math.max(1, q.peakN) / 12);
                        mult[c.city * nT + j] *= 1 + (boost - 1) * clamp(ramp, 0, 1);
                    }
                }
            }
            for (let k = 0; k < sacks.length; k += 3) {
                const ci = sacks[k], y0 = sacks[k + 1], sev = sacks[k + 2];
                for (let j = 0; j < nT; j++) {
                    const y = Math.min(E, j * st);
                    if (y < y0 || y > y0 + 120)
                        continue;
                    mult[ci * nT + j] *= 1 - sev * (1 - (y - y0) / 120);
                }
            }
            C.cities.forEach((c, i) => { const mE = c.lost ? 1 : mult[i * nT + nT - 1] || 1; for (let j = 0; j < nT; j++)
                A[i * nT + j] = Math.round(A[i * nT + j] * mult[i * nT + j] / mE); if (!c.lost)
                A[i * nT + nT - 1] = c.final; });
        }
        // ---------- 命名：现存国家的名字沿世系往回传；分裂出去的叫方位 + 母名；复国叫“后某” ----------
        const used = new Set(), rndName = mulberry32((h.seed | 0) + 81373);
        const unknownLib = { id: 'unknown-ruling-culture', unnamed: true, n: {}, t: {}, c: { roots: ['无名'], prefixes: [''], suffixes: [''] } };
        const libOf = cu => (cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu]?.libObj : null) || unknownLib;
        // 无文化库可用（部族地带、文明尚未成形）时，借这一带日后或邻近的文化起名，地图上不留“未命名”
        const hasLib = cu => libOf(cu) !== unknownLib;
        const nearCiv = (() => {
            const out = new Int32Array(nR + 1).fill(-1), qq = [];
            for (let i = 0; i < cLog.length; i += 3) {
                const r = cLog[i], c = cLog[i + 2];
                if (out[r] === -1 && hasLib(c))
                    out[r] = c;
            }
            for (let i = 0; i < log.length; i += 3) {
                const r = log[i], o = log[i + 2];
                if (out[r] === -1 && o >= 0 && P[o] && hasLib(P[o].civ))
                    out[r] = P[o].civ;
            }
            for (let r = 1; r <= nR; r++)
                if (out[r] !== -1)
                    qq.push(r);
            for (let k = 0; k < qq.length; k++) {
                const a = qq[k];
                for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                    const b = R.nbr[kk];
                    if (b < 1 || b > nR || out[b] !== -1)
                        continue;
                    out[b] = out[a];
                    qq.push(b);
                }
            }
            let any = -1;
            for (let c = 0; c < (h.civLib || []).length; c++)
                if (hasLib(c)) {
                    any = c;
                    break;
                }
            if (any !== -1)
                for (let r = 1; r <= nR; r++)
                    if (out[r] === -1)
                        out[r] = any;
            return out;
        })();
        const civOr = (cu, r) => hasLib(cu) || !(r > 0) ? cu : nearCiv[r];
        // ---------- 殖民地城市：宗主国文化库起名；港口先建，再随殖民一圈圈向内陆推进 ----------
        const INF = 1e9;
        const colonial = { year: new Float64Array(nR + 1).fill(INF), metro: new Int32Array(nR + 1).fill(-1), cities: [] };
        {
            const used = new Set();
            const metroOf = p0 => {
                let x = p0;
                if (typeOfCult(P[x].civ) === 'new-world' && P[x].colonialFrom === undefined)
                    return -1;
                for (let g = 0; g < 30 && x >= 0; g++) {
                    const Q = P[x];
                    if (!isNW(Q.caps[0].r))
                        return x;
                    if (Q.colonialFrom !== undefined) {
                        x = Q.colonialFrom;
                        continue;
                    }
                    const pa = Q.parents.find(k => k.kind === 'split' || k.kind === 'secede' || k.kind === 'dynasty' || k.kind === 'revolt');
                    if (!pa)
                        return -1;
                    x = pa.id;
                }
                return -1;
            };
            const mCache = new Map(), mOf = p0 => { if (!mCache.has(p0))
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
            const hop = new Int16Array(nR + 1).fill(-1), qq = [];
            for (let r = 1; r <= nR; r++)
                if (colonial.year[r] < INF && R.coast[r]) {
                    hop[r] = 0;
                    qq.push(r);
                }
            for (let k = 0; k < qq.length; k++) {
                const a = qq[k];
                for (let kk = R.off[a]; kk < R.off[a + 1]; kk++) {
                    const b = R.nbr[kk];
                    if (hop[b] >= 0 || colonial.year[b] >= INF || R.edges[R.eid[kk]].sea)
                        continue;
                    hop[b] = hop[a] + 1;
                    qq.push(b);
                }
            }
            // 每座城最晚必须存在的年份：当过首都、被劫掠、编年史提到过
            const mustBy = new Float64Array(C.cities.length).fill(INF);
            for (const q of P)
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
            for (const q of P)
                if (typeOfCult(q.civ) === 'new-world')
                    for (const c of q.caps)
                        if (c.city >= 0)
                            nativeCap.add(c.city);
            const rndC = mulberry32((h.seed | 0) + 3131);
            // 宗主国的城市名池：先用库里没用过的城名，偶尔“新 + 宗主国大城名”
            const metroBig = (m, y) => { let b = -1, bp = 0; for (let r = 1; r <= nR; r++) {
                if (isNW(r))
                    continue;
                for (const i of cityIn[r]) {
                    const c = C.cities[i];
                    if (!alive(c, y) || c.lost)
                        continue;
                    if (ownerAtYear(r, y) !== m)
                        continue;
                    const v = popAt(i, y);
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
            function ownerAtYear(r, y) { const L = ownLog.get(r); if (!L)
                return -1; let o = -1, yy = -INF; for (let k = 0; k < L.length; k += 2)
                if (L[k] <= y && L[k] >= yy) {
                    yy = L[k];
                    o = L[k + 1];
                } return o; }
            const bigNames = new Map();
            C.cities.forEach((c, i) => {
                const r = c.r;
                if (!r || c.lost || !isNW(r) || !(colonial.year[r] < INF))
                    return;
                const cy = colonial.year[r], m = colonial.metro[r];
                if (m < 0 || cy > mustBy[i])
                    return;
                if (c.founded < cy && (nativeCap.has(i) || mustBy[i] < cy || popAt(i, cy) >= 15000))
                    return; // 治所或本土大城早已存在时，不能把建城推到殖民后
                const port = c.type === 'port' || c.type === 'island-port', d = Math.max(0, hop[r]), q = rndC();
                const rank = cityIn[r].indexOf(i);
                let f = cy + (port ? 5 + 35 * q : 25 + 45 * d + 50 * q) + (c.fort ? -10 : 0) + 30 * Math.max(0, rank);
                if (f > E - 8)
                    f = cy + (E - 8 - cy) * (port ? 0.1 + 0.2 * q : Math.min(0.95, 0.3 + 0.12 * d + 0.2 * q));
                f = Math.max(cy, Math.min(f, mustBy[i], E - 5));
                const lib = libOf(P[m].civ);
                let nm = '';
                if (!c.fort && rndC() < 0.18) {
                    const yb = Math.round(f / 10) * 10;
                    let base = bigNames.get(m + ':' + yb);
                    if (base === undefined) {
                        const bi = metroBig(m, f);
                        base = bi >= 0 ? C.cities[bi].name : '';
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
                for (const [A, nT, st] of [[C.pop, C.popN, C.popStep], [C.popF, C.popNF, C.popStepF]]) {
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
                const key = o.metro + ':' + R.landComp[C.cities[o.i].r], f0 = firstAt.get(key);
                const v = o.port ? o.founded : o.founded + 1e5;
                if (f0 === undefined || v < f0)
                    firstAt.set(key, v);
            }
            for (const o of colonial.cities) {
                if (o.port)
                    continue;
                const c = C.cities[o.i], f0 = firstAt.get(o.metro + ':' + R.landComp[c.r]) % 1e5, lo = Math.min(E - 5, f0 + 15 + 10 * Math.max(0, hop[c.r]));
                if (c.founded < lo && lo <= mustBy[o.i]) {
                    c.founded = o.founded = G.HistoryDate.ceil(lo);
                    const span = Math.max(20, E - c.founded);
                    for (const [A, nT, st] of [[C.pop, C.popN, C.popStep], [C.popF, C.popNF, C.popStepF]]) {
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
            for (const e of C.events)
                if (e.city !== undefined && byI.has(e.city) && e.kind === 'found') {
                    const o = byI.get(e.city);
                    e.year = o.founded;
                    e.text = `${G.HistoryCities.reference(o.i)}建城（殖民地）`;
                }
            C.lanes = G.HistoryCities.shipping(h, D, C.cities, R, colonialAge);
            // 首批殖民港口记入编年史（每个宗主国一条）
            const firstC = new Map();
            for (const o of colonial.cities) {
                const f0 = firstC.get(o.metro);
                if (!f0 || o.founded < f0.founded || (o.founded === f0.founded && o.port))
                    firstC.set(o.metro, o);
            }
            for (const o of firstC.values())
                ev(o.founded, 'colonyCity', { p: o.metro, city: o.i, r: C.cities[o.i].r, port: o.port });
            // 新大陆航线开通记入编年史：每座旧大陆港口第一次开出通往新大陆的跨洋航线时记一条
            const nwCity = i => !!(C.cities[i]?.r && isNW(C.cities[i].r)), laneSeen = new Set();
            for (const ln of C.lanes) {
                if (ln.kind !== 'sea' || nwCity(ln.sa) === nwCity(ln.sb))
                    continue;
                const ow = nwCity(ln.sa) ? ln.sb : ln.sa, nw = ow === ln.sa ? ln.sb : ln.sa;
                if (laneSeen.has(ow))
                    continue;
                laneSeen.add(ow);
                const r = C.cities[ow].r;
                ev(ln.year, 'nwLane', { p: ownerAtYear(r, ln.year), city: ow, city2: nw, r, km: Math.round(ln.km || 0) });
            }
        }
        // ---------- 城市人口归入人口账本（在殖民地城市定下建城年份之后）：城市只是所在区块人口里住在城里的那一部分 ----------
        // 城市化的高低（发展阶段、首都、破城后的萧条、古城盛衰）沿用城市推演给出的城乡比；人口多寡则一律读区块的户口——
        // 区块遭兵燹、饥荒、瘟疫而减员，城里的人也随之减少；太平年间区块人口滋长，城市也跟着长大。终点就是现在地图上的城市人口。
        {
            const humanAt = y => { const j = pIdx(y); return r => popRec[r * nTp + j]; };
            for (const [A, nT, st, RA] of [[C.pop, C.popN, C.popStep, C.regionPop], [C.popF, C.popNF, C.popStepF, C.regionPopF]]) {
                if (!A || !RA)
                    continue;
                for (let j = 0; j < nT; j++) {
                    const yy = Math.min(E, j * st), hp = humanAt(yy), sum = new Float64Array(nR + 1);
                    C.cities.forEach((c, i) => {
                        const r = c.r;
                        if (!r) return;
                        const old = RA[r * nT + j], v = A[i * nT + j];
                        A[i * nT + j] = old > 0 && v > 0 ? v / old * hp(r) : 0;
                        sum[r] += A[i * nT + j];
                    });
                    // 按区块累计取整，互补余数不重复计为居民。
                    const exact = new Float64Array(nR + 1);
                    C.cities.forEach((c, i) => {
                        const r = c.r;
                        if (!r || !sum[r]) return;
                        const before = Math.round(exact[r]), limit = townCapacity(hp(r));
                        exact[r] += A[i * nT + j] * Math.min(1, limit / sum[r]);
                        A[i * nT + j] = Math.round(exact[r]) - before;
                    });
                    for(const port of tradingPorts) {
                        const r=port.city.r;
                        const n=G.HistoryAdministration.settleHarbor(port,yy,townCapacity(hp(r))-Math.round(exact[r]));
                        A[port.index*nT+j]+=n;
                        exact[r]+=n;
                    }
                }
                C.cities.forEach((c, i) => { if (!c.lost && c.idx >= 0)
                    c.final = A[i * nT + nT - 1] = Math.round(terminalCityPopulation[c.idx] || 0); });
            }
            // 区块人口曲线：改为人口账本的逐十年记录（推演用的粗采样取同年的值）
            const nT = C.popN, coarse = new Float32Array((nR + 1) * nT);
            for (let r = 1; r <= nR; r++)
                for (let j = 0; j < nT; j++)
                    coarse[r * nT + j] = recPopAt(r, Math.min(E, j * C.popStep));
            C.regionPop = coarse;
            C.regionPopF = popRec;
        }
        // 大瘟疫的死者：在人口账本上结算后补记进编年史，并记下受害最重的国家（单国编年里看得到）
        for (const e of C.events) {
            if (e.kind !== 'plague' || e.plague === undefined)
                continue;
            const pl = plagueList[e.plague];
            if (!pl || !pl.dead)
                continue;
            let world = 0;
            const j = pIdx(Math.max(0, pl.year - PSTEP));
            for (let r = 1; r <= nR; r++)
                world += popRec[r * nTp + j];
            e.text = e.text.replace('城市人口锐减', `死者约 ${fmtHead(pl.dead)}，约占当时世上人口的 ${Math.max(1, Math.round(pl.dead / Math.max(1, world) * 100))}%`);
            e.major = true;
            e.dead = Math.round(pl.dead);
            e.kids = [...pl.kids].filter(([, n]) => n >= 0.1 * pl.dead || n >= 2e5).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p]) => p);
        }
        const bareOf = nm => G.CultureExt && G.CultureExt.bareName ? G.CultureExt.bareName(nm) : nm; // 去掉前缀后的本名（后唐 → 唐；“关闭前缀”时显示）
        // 公国（王国之下一级）：文化库显式填写的优先（自定义库可以写任何语言的称号）；没填就从君主国称号里找“公国 / 侯国”，再没有就不设这一级
        const duchyOf = (lib, t) => {
            const kt = (t.monarchy && t.monarchy[0]) || '王国', d = (G.CultureExt && G.CultureExt.extraTitle(lib, 'duchy')) || (t.monarchy || []).find(x => /^(公国|侯国)$/.test(x)) || (t.monarchy || []).find(x => /公国|侯国/.test(x)) || null;
            return d && d !== kt && d !== ((t.empire && t.empire[0]) || '帝国') ? d : null;
        };
        const titlesOf = (lib, tp) => { const t = lib.t || {}; const f = (k, d) => (t[k] && t[k][0]) || d; const xt = k => G.CultureExt ? G.CultureExt.extraTitle(lib, k) : null; return { vassal: xt('vassal') || f('monarchy', '王国'), colony: xt('colony') || '殖民地', theo: xt('theocracy') || '教国', city: tp === 'maritime' ? f('cityRepublic', '城邦') : f('city', '城邦'), kingdom: f('monarchy', '王国'), duchy: duchyOf(lib, t), empire: f('empire', '帝国'), nomadEmpire: xt('nomadEmpire') || null, nomad: f('nomadic', '部族邦联'), chief: f('chiefdom', '酋邦'), republic: f('republic', '共和国'), tribal: looseT(lib, 'tribal', '部落联盟'), primitive: looseT(lib, 'primitive', '诸部') }; };
        const looseT = (lib, key, d) => { const L = G.CultureExt && G.CultureExt.looseTitles ? G.CultureExt.looseTitles(lib, key) : null; return L && L[0] || d; };
        const sameRealm = q => { const pa = q.parents.find(x => x.kind === 'dynasty'); if (!pa)
            return null; const A = P[pa.id], a = rulingCultureAt(A, q.born), b = rulingCultureAt(q, q.born); return libKeyOf(a) === libKeyOf(b) && succOf(a) === 'house' && succOf(b) === 'house' ? A : null; };
        const order = P.map(q => q.id).sort((a, b) => P[a].born - P[b].born || a - b);
        const namingEvents = [];
        for (const q of P) {
            q.names = [];
            q.rulingCulture = [[q.born, rulingCultureAt(q, q.born)]];
            namingEvents.push([q.born, q.id, 0]);
            const changes = [...new Set([q.settled].filter(y => y !== undefined && y > q.born && y <= (q.died === null ? E : q.died)))].sort((a, b) => a - b);
            if (q.restoreYear !== undefined && q.restoreYear > q.born)
                namingEvents.push([q.restoreYear, q.id, 2]);
            for (const year of changes) {
                const before = q.rulingCulture[q.rulingCulture.length - 1][1], after = rulingCultureAt(q, year);
                if (before === after)
                    continue;
                q.rulingCulture.push([year, after]);
                if (libKeyOf(before) !== libKeyOf(after))
                    namingEvents.push([year, q.id, 1]);
            }
        }
        namingEvents.sort((a, b) => a[0] - b[0] || b[2] - a[2] || a[1] - b[1]);
        for (const [year, id, settled] of namingEvents) {
            const q = P[id], civ = rulingCultureAt(q, year), lib = libOf(civOr(civ, q.caps[0] && q.caps[0].r));
            if (settled === 1 && q.restoreYear === year)
                continue;
            const dpa = q.parents.find(x => x.kind === 'dynasty'), keepDyn = !dpa || !!q.republic || (!q.newRealm && succOf(rulingCultureAt(P[dpa.id], Math.min(q.born, P[dpa.id].died === null ? q.born : P[dpa.id].died))) === 'house');
            let name = settled === 1 ? null : inheritedStateName(q, P, year, libKeyOf, R.cx, R.cy, h.W, used, settled === 2, keepDyn);
            if (!name && settled === 2 && q.names.length && libKeyOf(rulingCultureAt(q, year - 1)) === libKeyOf(civ))
                continue;
            if (!name) {
                const short = drawRulingName(lib, 'state', used, rndName);
                name = { short, bare: bareOf(short) };
            }
            q.names.push([year, name.short, name.bare]);
            q.short = name.short;
            q.bare = name.bare;
        }
        for (const q of P) {
            q.type = typeOfCult(q.civ);
            const fr = q.theo !== undefined ? (q.theoRel !== undefined && q.theoRel >= 0 ? q.theoRel : rel[q.cap]) : -1, cl = fr >= 0 && RELS[fr] && RELS[fr].clergy;
            if (q.theo !== undefined)
                q.theoRel = fr;
            const titleYears = [...new Set(q.rulingCulture.map(x => x[0]).concat(q.settled !== undefined && q.settled > q.born && q.settled <= (q.died === null ? E : q.died) ? [q.settled] : []))].sort((a, b) => a - b);
            q.titlesLog = titleYears.map(year => {
                const civ = rulingCultureAt(q, year), lib = libOf(civ), tp = typeOfCult(civ), settled = q.settled !== undefined && year >= q.settled;
                const T = titlesOf(lib, settled && tp === 'pastoral' ? 'agrarian' : tp);
                if (cl && cl.theocracy && !(lib.t || {}).theocracy)
                    T.theo = cl.theocracy;
                if (settled && tp === 'pastoral' && q.leftSteppe) {
                    const nom = (lib.t || {}).nomadic || [], khan = v => !v || /汗|兀鲁思/.test(v) || nom.includes(v);
                    if (khan(T.kingdom))
                        T.kingdom = '王国';
                    if (khan(T.empire))
                        T.empire = '帝国';
                    if (T.duchy && khan(T.duchy))
                        T.duchy = null;
                    if (khan(T.vassal))
                        T.vassal = '公国';
                }
                return [year, T];
            });
            q.titles = q.titlesLog[q.titlesLog.length - 1][1];
        }
        const titlesAt = (q, y) => (datedName(q.titlesLog, y) || q.titlesLog[0])[1];
        // 省名：延续到现在的省一直用现在的名字；以国为省的用旧国名加等级；其余从统治者文明的文化库取
        const temporaryProvNames = new Set();
        const RANKW = { 4: '郡', 5: '郡', 6: '州', 7: '省', 8: '省' };
        const drawProv = lib => drawRulingName(lib, 'prov', temporaryProvNames, rndName);
        for (const X of PV) {
            if (X.present >= 0 && presentProv[X.present] && !(colonial.metro[X.seat] >= 0)) {
                X.name = presentProv[X.present].name;
                continue;
            }
            if (colonial.metro[X.seat] >= 0) {
                X.name = drawProv(libOf(P[colonial.metro[X.seat]].civ));
                continue;
            } // 殖民地的省：宗主国的地名
            if (X.fromState >= 0 && P[X.fromState].short) {
                const nm = P[X.fromState].short + (RANKW[X.stage] || '郡');
                if (!temporaryProvNames.has(nm)) {
                    temporaryProvNames.add(nm);
                    X.name = nm;
                    continue;
                }
            }
            X.name = drawProv(libOf(civOr(P[X.owner] ? P[X.owner].civ : -1, X.seat)));
        }
        const cultName = c => c >= 0 ? (opt.cultureNames ? opt.cultureNames[c] : '某文明') : c <= -2 ? D.ancient[-2 - c].name : '某部族';
        // 起义军的名号：东方风格的文化库用象征（赤眉、黄巾……），其余用起事地 + 起义
        const SYM = ['赤眉', '黄巾', '绿林', '白莲', '红巾', '青犊', '铜马', '黑山', '白波', '赤旗', '青巾', '黄旗'];
        const eastern = lib => /chinese|realistic-00|eastern|japanese|korean/.test(lib.id || '');
        let symI = 0;
        for (const q of P) {
            if (!q.rtype)
                continue;
            const lib = libOf(q.civ), place = (() => { const ci = bigCity(q.caps[0].r, q.born); if (ci < 0)
                return (q.names[0][1] || '').slice(0, 2); q._rebelCity = ci; return G.HistoryCities.reference(ci, q.born); })();
            const RX = G.CultureExt ? G.CultureExt.ext(lib).rebel : null;
            if (RX) {
                const syms = RX.symbols && RX.symbols.length ? RX.symbols : SYM, sym2 = syms[(symI++ + (h.seed | 0)) % syms.length], fr = q.relAt >= 0 && RELS[q.relAt] ? RELS[q.relAt] : null, her = fr && fr.heresies && fr.heresies.length ? fr.heresies[(q.id + (h.seed | 0)) % fr.heresies.length] : null;
                q.rebelName = q.rtype === 'religious' ? (her ? her + '起义军' : place + '圣战军') : q.rtype === 'loyalist' ? (q.memoryOf >= 0 && P[q.memoryOf].short ? P[q.memoryOf].short + '遗民军' : place + '义军') : q.rtype === 'ethnic' ? (cultName(q.civ).replace(/文明$/, '') + '人起义军')
                    : (RX.style === 'symbol' ? RX.fmt.replace('{sym}', sym2) : RX.fmt.replace('{place}', place).replace('{sym}', sym2));
                continue;
            }
            const sym = SYM[(symI++ + (h.seed | 0)) % SYM.length];
            q.rebelName = q.rtype === 'religious' ? (eastern(lib) ? sym + '教军' : place + '圣战军') : q.rtype === 'loyalist' ? (q.memoryOf >= 0 && P[q.memoryOf].short ? P[q.memoryOf].short + '遗民军' : place + '义军') : q.rtype === 'ethnic' ? (cultName(q.civ).replace(/文明$/, '') + '人起义军') : eastern(lib) ? sym + '军' : place + '起义军';
        }
        // 帝号是法理名分，不看当下大小：称帝以后就是帝国，哪怕只剩一城；政体（君主制、游牧、封建、集权、神权）照旧，只是等级升到了帝国
        const empAt = (q, y) => { const L = q.emp; if (!L)
            return false; if (y === undefined)
            return q.crown !== undefined; for (let i = 0; i < L.length; i += 2)
            if (y >= L[i] && (L[i + 1] === null || y < L[i + 1]))
                return true; return false; };
        const kingAt = (q, y) => q.king !== undefined && (y === undefined || y >= q.king);
        const formOf = (q, n, cs, vas, y) => looseAt(q, y) === 'tribal' ? 'tribal' : looseAt(q, y) === 'primitive' ? 'primitive' : looseAt(q, y) === 'nomadic' && nomadAt(q, y) ? 'nomad' : q.theo !== undefined && (y === undefined || y >= q.theo) ? 'theo' : empAt(q, y) ? 'empire' : nomadAt(q, y) ? (cs >= 3 ? 'nomad' : 'chief') : n <= 2 && cs <= 3 ? 'city' : vas && cs >= 3 ? 'vassal' : cs <= 2 ? 'chief' : 'kingdom';
        // 政体（与等级分开）：君主制 / 封建 / 集权 / 游牧 / 神权 / 共和 / 城邦 / 酋邦 / 附庸
        const regimeOf = (q, y) => { const n = nAt(q, y), cs = stageAt(capAt(q, y).r, y); {
            const lo = looseAt(q, y);
            if (lo === 'tribal' || lo === 'primitive')
                return lo;
        } if (q.theo !== undefined && y >= q.theo)
            return 'theo'; if (q.republic)
            return 'republic'; if (nomadAt(q, y))
            return 'nomad'; if (vasAt(q, y) && cs >= 3)
            return 'vassal'; const e = empAt(q, y); if (!e && n <= 2 && cs <= 3)
            return 'city'; if (cs <= 2)
            return e ? 'monarchy' : 'chief'; if (q.gov && q.gov.length) {
            let g = null;
            for (const x of q.gov) {
                if (x[0] > y)
                    break;
                g = x;
            }
            if (g && (g[2] === 'central' || g[2] === 'clan' || g[2] === 'feudal'))
                return g[2];
            if (g && g[3] === 'bureaucratic' && (g[2] === 'king' || g[2] === 'empire'))
                return 'central';
            if (v2 && g && (g[2] === 'king' || g[2] === 'empire'))
                return 'monarchy'; // 1.6.5：君主亲政、贵族辅政，既非郡县官僚也非分封
        } return cs >= 7 && !v2 ? 'central' : cs >= 7 ? 'monarchy' : cs === 6 ? 'feudal' : 'monarchy'; };
        const REGW = { monarchy: '君主制', feudal: '封建', central: '集权', clan: '氏族', nomad: '游牧', theo: '神权' };
        const formLabelOf = (q, y) => {
            const g = regimeOf(q, y);
            if (empAt(q, y))
                return (REGW[g] || '君主制') + '帝国';
            if (g === 'theo')
                return '神权政体（政教合一）';
            if (g === 'republic')
                return '共和国';
            if (g === 'nomad')
                return '游牧政体（松散）';
            if (g === 'tribal')
                return '部落政体（松散）';
            if (g === 'primitive')
                return '落后政体（松散）';
            if (g === 'vassal')
                return '附庸国（自有疆土与朝廷，向宗主称臣）';
            if (g === 'city')
                return '城邦';
            if (g === 'chief')
                return '酋邦';
            const T = titlesAt(q, y);
            return REGW[g] + (!kingAt(q, y) && T.duchy ? '公国' : '王国');
        }; // 附庸：用文化库的附庸称号（公国、藩国、萨特拉普辖地……），不称帝
        const vasAt = (q, y) => { let l = -1; for (let i = 0; i < q.vas.length; i += 2) {
            if (q.vas[i] > y)
                break;
            l = q.vas[i + 1];
        } return l >= 0; };
        const nAt = (q, y) => { let n = q.ext.length ? q.ext[1] : 1; for (let i = 0; i < q.ext.length; i += 2) {
            if (q.ext[i] > y)
                break;
            n = q.ext[i + 1];
        } return n; };
        const capAt = (q, y) => { let c = q.caps[0]; for (const x of q.caps) {
            if (x.year > y)
                break;
            c = x;
        } return c; };
        // 现在的国名沿用现在地图上的国名——但只在政体相同时；推演的终局政体不同（如游牧部落成了酋邦）就按文化库里该政体的称号重新组名
        const shortAt = (p, y) => (datedName(P[p].names, y) || P[p].names[0])[1];
        const nameAt = (p, y) => { const q = P[p], short = shortAt(p, y); if (q.rebelName && (q.rebelUntil === undefined || y < q.rebelUntil))
            return q.rebelName; const c = capAt(q, y); const fm = formOf(q, nAt(q, y), stageAt(c.r, y), vasAt(q, y), y), T = titlesAt(q, y); if (q.republic)
            return short + T.republic; if (fm === 'kingdom' && T.duchy && !kingAt(q, y))
            return short + T.duchy; if (fm === 'empire' && T.nomadEmpire && nomadAt(q, y))
            return short + T.nomadEmpire; return short + T[fm]; };
        const cityName = i => i >= 0 && C.cities[i] ? G.HistoryCities.reference(i) : '';
        const own0 = new Map();
        for (let i = 0; i < log.length; i += 3) {
            const r = log[i];
            if (!own0.has(r))
                own0.set(r, []);
            own0.get(r).push(log[i + 1], log[i + 2]);
        }
        const owner0 = (r, y) => { const L = own0.get(r); let o = -1; if (L)
            for (let i = 0; i < L.length; i += 2)
                if (L[i] <= y)
                    o = L[i + 1]; return o; };
        const relName = f => RELS[f] ? RELS[f].name : '本教';
        const big = p => P[p].peakN >= NAMEBIG;
        // ---------- 王朝（家族）：先定好每个政权的历代王朝，编年史与君主世系共用 ----------
        const dynastyLibAt = (q, y) => libOf(rulingCultureAt(q, y));
        {
            const CE = G.CultureExt, rndH = mulberry32((h.seed | 0) + 5354);
            for (const id of order) {
                const q = P[id];
                q.houses = [];
                if (!CE)
                    continue;
                buildDynastyHouses(q, P, dynastyLibAt, rndH, CE);
                const X = CE.ext(dynastyLibAt(q, q.died === null ? E : q.died));
                q.govStyle = q.settled !== undefined ? polStyle(q) : X.gov.style;
            }
        }
        const houseAt = (p, y) => { const L = P[p].houses || []; let x = L[0]; for (const hh of L) {
            if (hh[0] > y)
                break;
            x = hh;
        } return x ? x[2] : ''; };
        const DOC_LABEL = id => { const d = G.HumanRules.DOCTRINES.find(x => x.id === id); return d ? d.label : id; }, OPT_LABEL = (id, v) => { const d = G.HumanRules.DOCTRINES.find(x => x.id === id), o = d && d.options.find(x => x.id === v); return o ? o.label : v; }, TENET = id => { const t = G.HumanRules.TRAITS.find(x => x.id === id); return t ? t.label : id; };
        const heresyDiffText = F => (F.diff || []).map(x => x.kind === 'doctrine' ? `${DOC_LABEL(x.id)}改为${OPT_LABEL(x.id, x.to)}` : x.kind === 'tenetAdd' ? `新立教条「${TENET(x.id)}」` : `废弃教条「${TENET(x.id)}」`).join('，') || '另立教义';
        const texts = [];
        for (const e of events) {
            const y = e.year;
            let t = null, major = false;
            switch (e.kind) {
                case 'unify':
                    t = nomadAt(P[e.p], y) ? `${nameAt(e.p, y)}兼并周边诸部` : `${nameAt(e.p, y)}统一周边诸城邦，建立王国`;
                    major = true;
                    break;
                case 'horde':
                    t = `${nameAt(e.p, y)}统一草原诸部，诸部共奉其主，控弦之士云集`;
                    major = true;
                    break;
                case 'hordeJoin':
                    t = `${nameAt(e.q, Math.max(0, y - 1))}归附${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hordeFall':
                    t = `${nameAt(e.p, y)}雄主死后诸子争立，诸部离散${e.gave ? '，弃所占农耕之地，退回草原' : ''}${e.kids && e.kids.length ? '，' + e.kids.map(c => nameAt(c, y)).join('、') + '各自为部' : ''}${e.lostCrown ? '，大汗之号遂绝' : ''}`;
                    major = true;
                    break;
                case 'steppeHome':
                    t = `${nameAt(e.q, y)}的草原故地不服定居的朝廷，另立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'steppeRevolt':
                    t = e.trib ? `${nameAt(e.q, y)}治下的草原诸部叛离，朝廷无力深入草原，册封其首领为藩，是为${nameAt(e.p, y)}` : `${nameAt(e.q, y)}治下的草原诸部叛离，建立${nameAt(e.p, y)}`;
                    major = e.n >= 3;
                    break;
                case 'vassal':
                    t = e.how === 'tributary' ? `${nameAt(e.q, y)}兵败，向${nameAt(e.p, y)}称臣纳贡，受封为藩` : e.how === 'split' ? `${nameAt(e.q, y)}自立，仍奉${nameAt(e.p, y)}为宗主` : `${nameAt(e.q, y)}臣服于${nameAt(e.p, y)}，成为附庸`;
                    major = big(e.p) && P[e.q].peakN >= 3;
                    break;
                case 'alliance':
                    t = `${nameAt(e.p, y)}与${nameAt(e.q, y)}${e.against >= 0 ? '为抗衡' + nameAt(e.against, y) + '结为同盟' : '订立互保盟约，一方遇袭，另一方出兵相援'}`;
                    major = big(e.p) || big(e.q) || (e.against >= 0 && big(e.against));
                    break;
                case 'allianceJoin':
                    t = `${nameAt(e.p, y)}加入${nameAt(e.q, y)}的盟约${e.against >= 0 ? '，共抗' + nameAt(e.against, y) : ''}`;
                    major = false;
                    break;
                case 'allianceLeave':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}${e.why === 'vassal' ? '称臣于他国，' : e.why === 'perish' ? '覆亡，' : ''}退出盟约`;
                    major = false;
                    break;
                case 'allianceEnd':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}与${nameAt(e.q, Math.max(P[e.q].born, y - 1))}的盟约${({ threat: '因强敌势衰而解除', age: '到期未续', vassal: '因一方称臣而解除', perish: '因一方覆亡而终止' })[e.why]}`;
                    major = big(e.p) && big(e.q);
                    break;
                case 'vassalFree':
                    t = `${nameAt(e.q, y)}摆脱${nameAt(e.p, y)}，不再称臣`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'vassalAnnex':
                    t = `${nameAt(e.p, y)}撤藩，${nameAt(e.q, Math.max(0, y - 1))}并入直辖`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'annex':
                    if (P[e.q].peakN < 3)
                        break;
                    t = `${nameAt(e.p, y)}吞并${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}`;
                    major = big(e.q);
                    break;
                case 'sack':
                    t = `${nameAt(e.p, y)}${e.gun ? '凭火器之利，' : ''}攻破${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}都城${cityName(e.city)}${toll(e.dead, '城中及近畿死伤')}`;
                    major = big(e.q);
                    break;
                case 'nomad':
                    t = `${nameAt(e.p, y)}攻入${cityName(e.city)}，${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}亡，${shortAt(e.p, y)}入主其地`;
                    major = true;
                    break;
                case 'split':
                    t = `${nameAt(e.p, y)}陷入内乱，${e.kids.map(c => nameAt(c, y)).join('、')}自立`;
                    major = big(e.p);
                    break;
                case 'partition':
                    t = `${nameAt(e.p, y)}王位更替，诸子分国：${e.kids.map(c => nameAt(c, y)).join('、')}各领一方`;
                    major = big(e.p);
                    break;
                case 'dynasty':
                    t = `${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}亡，${nameAt(e.p, y)}代之`;
                    major = big(e.q);
                    break;
                case 'restore':
                    t = `${nameAt(e.p, y)}收复${shortAt(e.q, y)}故土，宣告复国`;
                    major = true;
                    break;
                case 'exclave':
                    t = `${nameAt(e.q, y)}的飞地孤悬境外、难以据守，${e.n > 1 ? e.n + ' 地' : ''}归于${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'union':
                    t = `${nameAt(e.q, Math.max(P[e.q].born, y - 1))}${succOf(rulingCultureAt(P[e.q], Math.max(P[e.q].born, y - 1))) === 'house' ? '王室绝嗣，由' + nameAt(e.p, y) + '联姻承袭' : '归并于' + nameAt(e.p, y)}`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'islandAnnex':
                    t = `${nameAt(e.p, y)}渡海兼并${nameAt(e.q, Math.max(P[e.q].born, y - 1))}`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'islandSettle':
                    t = looseAt(P[e.p], y) ? `${nameAt(e.p, y)}的部众驾舟渡海，在附近的海岛上落脚` : `${nameAt(e.p, y)}的船队渡海拓殖，附近的海岛归入版图`;
                    major = false;
                    break;
                case 'looseJoin':
                    t = `${nameAt(e.q, Math.max(P[e.q].born, y - 1))}诸部归附${nameAt(e.p, y)}`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'looseRise': {
                    const was = nameAt(e.p, Math.max(P[e.p].born, y - 1)), now = nameAt(e.p, y), cn = e.city >= 0 ? cityName(e.city) : '';
                    t = e.lt === 'primitive' ? `${was}渐有城邑${cn ? '，以' + cn + '为中心' : ''}，诸部归于一统，称${now}` : `${was}诸部归于一统，首领定居${cn || '城中'}，建立${now}`;
                    major = true;
                    break;
                }
                case 'mandate':
                    t = `${nameAt(e.p, y)}据有${shortAt(e.q, Math.min(y - 1, P[e.q].peakYear))}故地、定都于此，承其法统`;
                    major = big(e.p) || big(e.q);
                    break;
                case 'crown': {
                    const cn = (e.sc || []).map(c => cultName(c).replace(/文明$/, '')), sw = cn.length <= 3 ? cn.join('、') : cn.slice(0, 2).join('、') + '等文明', nm = nameAt(e.p, y);
                    t = e.how === 'conquer' ? `${nameAt(e.p, y - 1)}灭${nameAt(e.q, y - 1)}，承袭其帝统，改称${nm}` : e.how === 'nomad' ? `${shortAt(e.p, y)}入主${nameAt(e.q, y - 1)}故地，并承其帝统，称${nm}` : e.how === 'restore' ? `${nm}重奉${shortAt(e.q, y)}的帝统，帝号中兴`
                        : nomadAt(P[e.p], y) ? `${nameAt(e.p, y - 1)}的大汗号令草原诸部，建立游牧帝国，称${nm}` : `${nameAt(e.p, y - 1)}的君主称帝，改称${nm}，成为${sw}诸国法理上的最高君权`;
                    major = true;
                    break;
                }
                case 'uncrown':
                    t = `${nameAt(e.p, y - 1)}向${nameAt(e.q, y)}称臣，去帝号，降称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'regal': {
                    const q0 = P[e.p], T0 = titlesAt(q0, y), a = nameAt(e.p, Math.max(q0.born, y - 1)), b = nameAt(e.p, y);
                    if (a === b || !T0.duchy || !a.endsWith(T0.duchy) || !b.endsWith(T0.kingdom))
                        break;
                    t = `${a}晋为王国，称${b}`;
                    major = false;
                    break;
                } // 只记公国级 → 王国级（同年成为附庸、改称藩 / 土邦的不算）
                case 'wane': {
                    const k = clamp(Math.round((1 - e.n / e.peak) * 10), 1, 9), CN = '〇一二三四五六七八九', nm = nameAt(e.p, y), emp = empAt(P[e.p], y);
                    t = e.lv === 1 ? `${nm}由盛转衰，疆土较鼎盛时十去其${CN[k]}` : emp ? `${nm}名存实亡，疆土较鼎盛时十去其${CN[k]}，帝号徒存` : `${nm}日渐衰微，疆土较鼎盛时十去其${CN[k]}`;
                    major = big(e.p);
                    break;
                }
                case 'looseForm': {
                    const nm = nameAt(e.p, y);
                    t = e.lt === 'nomadic' ? `草原诸部会盟，共推一位首领，结为${nm}` : e.lt === 'tribal' ? `${nm}结成：诸部落互相盟誓，共御外敌，各部仍自治其地` : `${nm}渐成气候：散居的诸部族以血缘相系，各据山林水泽`;
                    major = e.n >= NAMEBIG;
                    break;
                }
                case 'eraCrisis':
                    t = `古典秩序崩解：${nameAt(e.p, Math.max(P[e.p].born, y - 1))}${{ barbarian: '边地诸族大举内侵', plague: '大疫流行、户口锐减', warlord: '地方豪强拥兵自重、赋税不入中央' }[e.why] || '内外交困'}，大一统的帝国体制难以为继`;
                    major = true;
                    break;
                case 'reunionBid':
                    t = nameAt(e.p, y) + '以故国继承者自居，谋求重统一度分裂的' + nameAt(e.q, Math.min(y, P[e.q].died ?? y)) + '故地';
                    major = true;
                    break;
                case 'reunionWon':
                    t = nameAt(e.p, y) + '重建了故国的统治，已直接控制原有 ' + e.target + ' 个区块中的 ' + e.n + ' 个';
                    major = true;
                    break;
                case 'reunionFailed':
                    t = nameAt(e.p, Math.min(y, P[e.p].died ?? y)) + '的统一尝试告终，此时仍直接控制 ' + e.n + ' 个故国区块';
                    break;
                case 'imperium': {
                    const cn = (e.sc || []).map(c => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = e.form === 'reunify' ? `${nameAt(e.p, y)}重整${sw}诸侯，形成区域性强国` : e.form === 'modern' ? `${nameAt(e.p, y)}整合诸侯、厉行集权，成为称雄一方的近代大国` : `${nameAt(e.p, y)}四出征伐、广置行省，崛起为雄踞一方的古典帝国`;
                    major = true;
                    break;
                }
                case 'imperialFall':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}${e.why === 'shrink' ? '屡遭败绩，疆土丧失大半' : '盛极而衰：边患不息、财用匮乏、地方坐大'}，帝国气数已尽`;
                    major = true;
                    break;
                case 'subjugate':
                    t = `${nameAt(e.q, Math.max(P[e.q].born, y - 1))}慑于${nameAt(e.p, y)}兵威，举国归附，并入其版图`;
                    major = P[e.q].peakN >= 3;
                    break;
                case 'apoikia':
                    t = `${nameAt(e.q, y)}的移民渡海，在蛮荒之地的海岸${e.city >= 0 ? '筑起' + cityName(e.city) + '，' : ''}建立殖民城邦${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hegemony': {
                    const cn = (e.sc || []).map(c => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = `${nameAt(e.p, y)}一统${sw}诸邦，疆土达 ${e.n} 地，成为古典时代的大一统帝国`;
                    major = true;
                    break;
                }
                case 'decay':
                    t = nameAt(e.p, Math.max(P[e.p].born, y - 1)) + ({ age: '立国日久，弊政丛生，律令废弛，国势中衰', over: '疆域过广，鞭长莫及，地方日益离心', war: '连年兵败，国力虚耗，人心浮动', foreign: '异族达半，各怀异志，统治动摇', lag: '墨守旧制，落后于邻国，朝野失望', court: '朝政紊乱，权臣当道，内争不休' }[e.why] || '国势中衰');
                    major = big(e.p);
                    break;
                case 'defeat':
                    t = `${nameAt(e.q, Math.max(P[e.q].born, y - 1))}为${nameAt(e.p, y)}所败，丧失 ${e.n} 地`;
                    major = big(e.q) && e.n >= 5;
                    break;
                case 'perish':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}失去最后的疆土，就此覆亡`;
                    major = big(e.p);
                    break;
                case 'capital':
                    if (e.city < 0)
                        break;
                    {
                        const nm = nameAt(e.p, y), cn = cityName(e.city);
                        t = e.why === 'final' || e.why === 'found' ? `${nm}定都${cn}` : e.why === 'center' ? `${nm}自${cityName(e.move.fromCity)}迁都${cn}，前往核心辖区的平均行程由${e.move.before}日缩短至${e.move.after}日` : e.why === 'exclave' ? `${nm}旧都与本土隔绝，迁都${cn}` : e.why === 'sack' ? `都城失陷，${nm}迁都${cn}` : e.why === 'split' ? `${nm}分裂后迁都${cn}` : e.why === 'dynasty' ? `新朝${nm}迁都${cn}` : `${nm}迁都${cn}`;
                    }
                    major = e.why === 'center' && big(e.p);
                    break;
                case 'settle':
                    t = `${nameAt(e.p, y - 1)}入主农耕之地，迁都${cityName(e.city)}，改行定居王朝，称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'sedent':
                    t = `${nameAt(e.p, y - 1)}弃游牧而筑城定居，改行定居王朝，称${nameAt(e.p, y)}`;
                    major = big(e.p);
                    break;
                case 'idea':
                    t = `${D.IDEAS[e.k].name}思潮在${cityName(e.city) || (owner0(e.r, y) >= 0 ? nameAt(owner0(e.r, y), y) : '某地')}兴起：${D.IDEAS[e.k].desc}`;
                    major = true;
                    break;
                case 'adopt':
                    t = `${nameAt(e.p, y)}接纳${D.IDEAS[e.k].name}思潮${D.IDEAS[e.k].id === 'navigation' ? '，从此可以远渡重洋' : ''}`;
                    major = D.IDEAS[e.k].id === 'navigation';
                    break;
                case 'schism':
                    t = `${nameAt(e.p, y)}改奉${RELS[e.g].name}，自${RELS[e.f].name}分裂而出`;
                    major = true;
                    break;
                case 'heresy': {
                    const here = cityName(bigCity(e.r, y)) || (e.q !== undefined ? nameAt(e.q, y) + '境内' : '某地');
                    t = `${RELS[e.pf].name}在${here}出现异端${RELS[e.f].name}：${heresyDiffText(RELS[e.f])}` + (e.p !== undefined ? `；${nameAt(e.p, y)}君主皈依，奉为国教` : '');
                    major = e.p !== undefined;
                    break;
                }
                case 'heresyEnd':
                    t = `异端${RELS[e.f].name}${e.sup ? '遭' + RELS[e.pf].name + '镇压，' : ''}信众星散，就此湮灭`;
                    major = false;
                    break;
                case 'heresyRevive':
                    t = `销声匿迹的${RELS[e.f].name}在民间复燃`;
                    major = false;
                    break;
                case 'faithEnd':
                    t = `${RELS[e.f].name}最后的信众改宗他教，就此断绝`;
                    major = true;
                    break;
                case 'heresyMajor':
                    t = `${RELS[e.f].name}的信众已超过母教${RELS[e.pf].name}，由异端蔚为大宗`;
                    major = true;
                    break;
                case 'theocracy':
                    t = `${nameAt(e.p, y - 1)}祭司掌权，以${relName(e.f)}立国，政教合一，改称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwDisperse':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}诸部离散，各部重归自治`;
                    major = false;
                    break;
                case 'tribalFree':
                    t = `${nameAt(e.p, y)}失去 ${e.n} 处边地的控制，当地部族恢复松散自治`;
                    major = e.n >= 3;
                    break;
                case 'secede':
                    t = `${nameAt(e.p, y)}脱离${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}独立`;
                    major = true;
                    break;
                case 'rise':
                    t = `${nameAt(e.p, y)}建立`;
                    major = true;
                    break;
                case 'organize':
                    t = `${nameAt(e.p, y)}初置行省，分天下为 ${e.n} 省`;
                    major = big(e.p);
                    break;
                case 'fromState':
                    t = `${nameAt(e.p, y)}灭${nameAt(e.q, Math.min(y - 1, P[e.q].peakYear))}，以其地置${PV[e.pv].name}`;
                    major = big(e.q) || P[e.q].peakN >= 3;
                    break;
                case 'transfer':
                    t = `${PV[e.pv].name}改隶${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'provSecede':
                    t = `${PV[e.pv].name}割据自立，建立${nameAt(e.p, y)}`;
                    major = PV[e.pv].n >= 3 || big(e.q);
                    break;
                case 'provSplit':
                    t = e.pop ? `${PV[e.pv].name}人丁繁盛，${nameAt(e.p, y)}析其地置${PV[e.nv].name}` : `${nameAt(e.p, y)}析${PV[e.pv].name}，置${PV[e.nv].name}`;
                    major = false;
                    break;
                case 'provRedraw': {
                    const L = a => a.slice(0, 3).map(v => PV[v].name).join('、') + (a.length > 3 ? `等 ${a.length} 省` : '');
                    t = `${nameAt(e.p, y)}重划疆界：撤${L(e.olds)}，改置${L(e.news)}`;
                    major = false;
                    break;
                }
                case 'reform':
                    t = `${nameAt(e.p, y)}改行今制，全国分为 ${e.n} 省`;
                    major = false;
                    break;
                case 'disaster':
                    t = `${{ drought: '大旱', flood: '大水', locust: '蝗灾', famine: '饥荒' }[e.kind2 || e.dk] || '饥荒'}${e.p >= 0 ? '席卷' + nameAt(e.p, y) : ''}，${e.n} 地颗粒无收${toll(e.dead, '饿殍')}`;
                    major = e.dead >= 5e5;
                    break;
                case 'workStart':
                case 'workSeg':
                case 'workDone':
                case 'workDecay':
                case 'workAbandon':
                case 'workRepair':
                case 'workBreach': {
                    const pn = (G.DataWorks && G.DataWorks.BY_ID[e.proto] && G.DataWorks.BY_ID[e.proto].name) || '重大工程';
                    const sn = e.p >= 0 ? nameAt(e.p, y) : '当地';
                    const verb = { workStart: `兴工修筑${pn}`, workSeg: `延伸扩建${pn}新段`, workDone: `历年大工「${pn}」告成启用`, workDecay: `境内${pn}失修颓败`, workAbandon: `境内${pn}渐趋废弃`, workRepair: `拨帑重修${pn}，复归畅用`, workBreach: `失修之${pn}逢大水决口，波及周边` }[e.kind];
                    t = `${sn}${verb}`;
                    major = e.kind === 'workDone' || e.kind === 'workBreach';
                    break;
                }
                case 'depop': {
                    const c = e.c || [], war = (c[0] || 0) + (c[1] || 0), parts = [[war, '战乱'], [c[2] || 0, '饥荒'], [c[3] || 0, '瘟疫'], [c[4] || 0, '民变'], [c[5] || 0, '迫害'], [c[6] || 0, '种族灭绝'], [c[7] || 0, '魔灾']].sort((a, b) => b[0] - a[0]).filter((x, i, L) => x[0] >= 1000 && x[0] >= 0.2 * L[0][0]); // 只写占得上分量的死因
                    const why = parts.length ? parts.slice(0, 2).map(x => ({ 战乱: '兵连祸结', 饥荒: '饥馑荐臻', 瘟疫: '疫疠流行', 民变: '民变四起', 迫害: '政府迫害居民', 种族灭绝: '发生种族灭绝', 魔灾: '遭受魔灾' }[x[1]])).join('，') : '境内人口减少';
                    t = `${nameAt(e.p, y)}${why}，${e.span} 年间户口由 ${fmtHead(e.a)} 减至 ${fmtHead(e.b)}${parts.length ? `（${parts.map(x => `死于${x[1]}约 ${fmtHead(x[0])}`).join('、')}）` : ''}`;
                    major = big(e.p) && e.a - e.b >= 1e6;
                    break;
                }
                case 'prosper':
                    t = `${nameAt(e.p, y)}承平日久，休养生息，${e.span} 年间户口由 ${fmtHead(e.a)} 增至 ${fmtHead(e.b)}${e.full ? '；田土尽辟，人口已逼近这个时代所能养活的上限' : ''}`;
                    major = false;
                    break;
                case 'revolt':
                    t = `${e.famine ? '饥民四起，' : ''}${nameAt(e.q, y)}境内爆发${P[e.p].rebelName}（${{ peasant: '农民起义', ethnic: '民族起义', religious: '教民起义', loyalist: '遗民起义' }[e.rtype]}，${P[e.p].rebelGoal === 'independence' ? '争取独立' : '意在推翻朝廷'}）${toll(e.dead)}`;
                    major = P[e.p].outcome === 'state' || P[e.p].outcome === 'overthrow';
                    break;
                case 'rebelDisperse':
                    t = e.why === 'fall' ? `${nameAt(e.q, y - 1)}覆亡，${P[e.p].rebelName}失去对抗对象，成员四散` : `${P[e.p].rebelName}久攻不进，逐渐瓦解`;
                    major = false;
                    break;
                case 'suppress':
                    t = `${nameAt(e.q, y)}镇压了${P[e.p].rebelName}`;
                    major = false;
                    break;
                case 'rebelState':
                    t = e.restoreOf >= 0 ? `${P[e.p].rebelName}光复故土，${nameAt(e.p, y)}复国` : `${P[e.p].rebelName}割据一方，建立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'overthrow':
                    t = shortAt(e.p, y) === shortAt(e.q, y - 1) && e.restoreOf < 0 ? `${P[e.p].rebelName}攻入都城${cityName(e.city)}，${houseAt(e.q, y - 1)}覆亡，${houseAt(e.p, y)}入主${nameAt(e.p, y)}` : e.restoreOf >= 0 ? `${P[e.p].rebelName}攻入${cityName(e.city)}，${nameAt(e.q, y - 1)}亡，遗民光复故国，${nameAt(e.p, y)}复国` : `${P[e.p].rebelName}攻入都城${cityName(e.city)}，${nameAt(e.q, y - 1)}亡，${nameAt(e.p, y)}代之`;
                    t += toll(e.dead, '城中死伤');
                    major = true;
                    break;
                case 'house': {
                    const L = P[e.p].houses || [], a = L[e.k - 1], b = L[e.k];
                    if (!a || !b)
                        break;
                    const nm = nameAt(e.p, y);
                    t = e.how === 'coup' ? `${nm}宫廷政变，${a[2]}被推翻，${b[2]}夺得大位，国号不改` : `${nm}的${a[2]}绝嗣，${b[2]}入继大统`;
                    major = big(e.p);
                    break;
                }
                case 'coup':
                    t = `${nameAt(e.q, y - 1)}宫廷政变，${nameAt(e.p, y)}代之`;
                    major = big(e.q);
                    break;
                case 'revolution':
                    t = `${nameAt(e.q, y - 1)}爆发革命，改建${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwLane':
                    t = `${e.p >= 0 ? nameAt(e.p, y) + '的' : ''}${cityName(e.city)}开出通往新大陆${cityName(e.city2)}的跨洋航线${e.km ? `（约 ${e.km.toLocaleString()} 公里）` : ''}`;
                    break;
                case 'colonyCity':
                    t = `${nameAt(e.p, y)}在新大陆建起第一座殖民${e.port ? '港口' : '城市'}${cityName(e.city)}`;
                    major = true;
                    break;
                case 'discovery':
                    t = `${nameAt(e.p, y)}的船队远渡重洋，抵达新大陆，大航海时代开始`;
                    major = true;
                    break;
                case 'colony':
                    t = `${nameAt(e.p, y)}在新大陆建立殖民地${e.city >= 0 ? cityName(e.city) : ''}`;
                    major = !!e.first;
                    break;
                case 'independence':
                    t = `${nameAt(e.q, y)}的新大陆殖民地宣布独立，建立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'migrate':
                    t = `${cultName(e.c)}的部族随${nameAt(e.p, y)}的征服迁入新地`;
                    major = big(e.p);
                    break;
                case 'territoryIntegrate':
                    t = `${nameAt(e.p, y)}将境内及沿海 ${e.n} 处无主地区纳入行政管辖`;
                    break;
                case 'frontierAffiliation':
                    t = `边疆聚落归附${nameAt(e.p, y)}`;
                    break;
                case 'holyWarStart':
                    t = `${nameAt(e.p, y)}以${RELS[e.f].name}之名发起圣战`;
                    major = true;
                    break;
                case 'holyWarWon':
                    t = `${nameAt(e.p, y)}在圣战取得的土地上建立宗教政权`;
                    major = true;
                    break;
                case 'holyWarConquest':
                    t = `${nameAt(e.p, y)}在圣战中取得领土`;
                    major = true;
                    break;
                case 'holyWarFail':
                    t = `${nameAt(e.p, y)}发动的圣战因${({ timeout: '久攻未克', supply: '粮食不足', mobilization: '可征召人口不足', unreachable: '路程超出战役期限', 'changed-control': '边境易主', 'lost-objective': '未能守住目标' })[e.reason] || '战局变化'}而结束`;
                    major = true;
                    break;
                case 'convert':
                    t = `${nameAt(e.p, Math.max(P[e.p].born, y - 1))}奉${RELS[e.f] ? RELS[e.f].name : '新宗教'}为国教`;
                    major = big(e.p);
                    break;
            }
            if (t) {
                const details = e.workSegmentId
                    ? { workSegmentId: e.workSegmentId, workSeq: e.workId }
                    : e.kind==='capital' ? {reason:e.why,...e.move}
                    : e.kind.startsWith('alliance')
                    ? { allianceId: e.a, against: alliances[e.a].against, reason: e.why }
                    : { popA: e.a, popB: e.b, reason: e.reason };
                texts.push({ year: y, kind: e.kind, text: t, r: e.r || 0, city: e.city, p: e.p, q: e.q,
                    restoreOf: e.kind === 'restore' ? e.q : e.restoreOf, war: e.war, religion: e.f, religion2: e.kind === 'schism' ? e.g : e.pf,
                    regions: e.regions, kids: e.kids, pv: e.pv, nv: e.nv, pvs: e.olds ? e.olds.concat(e.news) : undefined,
                    dead: e.dead || undefined, major, ...details });
            }
        }
        // 每国的战事年表：君主的结局要与战史对得上（战殁的那一年本国必在交兵；兵败失地、都城被破的那一年记为败）
        function warTable() {
            const wars = new Map();
            for (const c of military.output().campaigns) {
                if (!Number.isFinite(c.resultTime) || !c.timeline || !c.timeline.length || c.timeline[0].phase === 'aborted')
                    continue;
                const won = c.status === 'won';
                for (const [side, lost] of [[c.attacker, !won], [c.defender, won]]) {
                    if (!(side >= 0))
                        continue;
                    let L = wars.get(side);
                    if (!L)
                        wars.set(side, L = []);
                    L.push(c.startTime, c.resultTime, lost ? 1 : 0);
                }
            }
            return (p, y) => { const L = wars.get(p); if (!L)
                return 0; let w = 0; for (let i = 0; i < L.length; i += 3)
                if (L[i] <= y + 0.5 && L[i + 1] >= y - 1) {
                    w = 1;
                    if (L[i + 2])
                        return 2;
                } return w; };
        }
        // ---------- 君主世系与政府组织：人名、王朝（家族）、称谓、庙号或序数、官制，均取自文化库 ----------
        {
            const CE = G.CultureExt, rndR = mulberry32((h.seed | 0) + 5353), regCount = new Map(), firstOf = new Map();
            // 王国与帝国怎样治理（参考 CK3）：
            //  · 行政制有两条路——官僚传统的国家（华夏、朝鲜、古典拉丁族系）设郡县、行省以后一直行行政制，封建时代也不变；
            //    任何文化的帝国，只要称帝已久（80 年以上）、建了省、疆土成过气候，也会把分封收回、改行官僚治理，日后缩小也不改；
            //  · 氏族制：王族与各支宗亲分领土地，靠血缘与家族声望维系——伊朗、阿拉伯、草原、凯尔特、芬乌、极北各族的王国，
            //    以及入主农耕之地两百年内的游牧征服者；
            //  · 其余国家进入封建时代后行封建制，此前仍按文化风格（官僚 → 行政制，其余 → 封建制）。
            const CLAN_FAM = new Set(['persian', 'arabic', 'steppe', 'celtic', 'finnic', 'arctic']);
            const empSince = (q, y) => { const L = q.emp; if (!L)
                return null; for (let i = 0; i < L.length; i += 2)
                if (y >= L[i] && (L[i + 1] === null || L[i + 1] === undefined || y < L[i + 1]))
                    return L[i]; return null; };
            const adminRoad = (q, y, cs, fm) => {
                const emp = fm === 'empire', lib = dynastyLibAt(q, y);
                if (!lib || rulingCultureAt(q, y) === -1)
                    return cs === 6 ? 'feudal' : emp ? 'empire' : 'king';
                const X = CE.ext(lib), fam = X.family, sty = q.settled !== undefined && y >= q.settled ? polStyle(q) : X.gov.style, org = q.org !== null && q.org !== undefined && y >= q.org;
                const conq = q.settled !== undefined && y >= q.settled && y < q.settled + 200, clan = conq || CLAN_FAM.has(fam) || sty === 'tribal';
                const es = emp ? empSince(q, y) : null;
                if (emp && org && !conq && sty !== 'tribal' && es !== null && y - es >= 80)
                    for (let t = Math.max(es + 80, q.org); t <= y; t += 20)
                        if (nAt(q, t) >= 0.4 * EMPN)
                            return 'central'; // 帝国之路：一旦成了气候，日后疆土缩小也仍是官僚帝国
                if (sty === 'bureaucratic' && !clan)
                    return cs === 6 ? (org ? 'central' : 'feudal') : emp ? 'empire' : 'king'; // 官僚传统之路：郡县官僚
                if (clan)
                    return 'clan';
                return cs === 6 ? 'feudal' : emp ? 'empire' : 'king';
            };
            // 1.6.5：近代早期的政府不再一律“集权”：疆域大、建了省、有官僚传统或称帝已久的国家集权；
            // 疆域大而人心离散、封建或氏族传统的国家仍是分封诸侯（神圣罗马式、波兰立陶宛式）；小国多是公国、侯国。
            // 参照地球 1700 年前后：清、奥斯曼、莫卧儿、俄罗斯、法兰西集权；神圣罗马帝国、日本幕藩、诸多德意志与印度邦国分权。
            const modernRoad = (q, y, cs, fm) => {
                const lib = dynastyLibAt(q, y);
                if (!lib || rulingCultureAt(q, y) === -1)
                    return 'central';
                const X = CE.ext(lib), fam = X.family, sty = q.settled !== undefined && y >= q.settled ? polStyle(q) : X.gov.style;
                const n = nAt(q, y), org = q.org !== null && q.org !== undefined && y >= q.org, emp = fm === 'empire';
                const coh = q.coh === undefined ? 0.6 : q.coh, big = n >= 0.5 * EMPN, small = n <= 3;
                const clan = CLAN_FAM.has(fam) || sty === 'tribal';
                const old = emp && empSince(q, y) !== null && y - empSince(q, y) >= 120;
                const roll = ((Math.imul(q.id + 1, 2654435761) >>> 0) % 1000) / 1000; // 每国固定的一点偶然
                if (cs >= 8 && (big || org) && coh >= 0.45)
                    return 'central';
                if (big || emp)
                    return (sty === 'bureaucratic' || old) && org && coh >= 0.4 ? 'central' : clan ? 'clan' : coh < 0.55 || roll < 0.35 ? 'feudal' : 'central';
                if (small)
                    return clan ? 'clan' : sty === 'bureaucratic' && org && roll < 0.5 ? 'central' : 'feudal';
                if (clan)
                    return 'clan';
                if (sty === 'bureaucratic')
                    return org || roll < 0.6 ? 'central' : 'king';
                return coh < 0.5 ? 'feudal' : roll < 0.45 ? 'central' : 'king';
            };
            const govKey = (q, y) => {
                if (q.rtype && y >= q.rebelSince && (q.rebelUntil === undefined || y < q.rebelUntil))
                    return 'rebel';
                if (looseAt(q, y) === 'tribal' || looseAt(q, y) === 'primitive')
                    return 'chief';
                if (q.theo !== undefined && y >= q.theo)
                    return 'theo';
                if (q.republic)
                    return 'republic';
                if (nomadAt(q, y))
                    return stageAt(capAt(q, y).r, y) >= 3 ? 'nomad' : 'chief';
                const c = capAt(q, y), cs = stageAt(c.r, y), fm = formOf(q, nAt(q, y), cs, vasAt(q, y), y);
                if (fm === 'vassal')
                    return 'vassal';
                if (fm === 'nomad')
                    return 'nomad';
                if (fm === 'chief')
                    return 'chief';
                if (fm === 'city')
                    return 'city';
                if (cs >= 7)
                    return v2 ? modernRoad(q, y, cs, fm) : 'central';
                return adminRoad(q, y, cs, fm);
            };
            // 每国的战事：君主的结局要与战史对得上（战殁的那一年本国必在交兵；兵败失地、都城被破的那一年记为败）
            const warAt = warTable();
            for (const q of P) {
                q.rulers = [];
                q.gov = [];
                if (!CE || !q.houses.length)
                    continue;
                buildDynastyRulers(q, { CE, warAt, terms:peoples.terms(q.id), libAt: dynastyLibAt, rnd: rndR, polities: P, end: q.died === null ? E : q.died, govKey, governmentStyle: (p, y, X) => p.settled !== undefined && y >= p.settled ? polStyle(p) : X.gov.style, formAt: (p, y) => formOf(p, nAt(p, y), stageAt(capAt(p, y).r, y), vasAt(p, y), y), religions: RELS, regCount, firstOf });
            }
        }
        // ---------- 思潮：兴起与大国接纳（写进编年史） ----------
        {
            D.IDEAS.forEach((I, k) => {
                // 魔法思潮按人口与灾害实际结算，不提前到这些事实之前的月份。
                if (I.arcane) return;
                const yb = D.ideaBorn[k];
                if (!(yb < INF) || yb > E)
                    return;
                for (const r of D.ideaOrigins[k]) {
                    const date = D.ideaA[k * NN + r];
                    if (date <= E) ev(date, 'idea', { k, r, city: bigCity(r, date) });
                }
                // 大国接纳：都城所在之地接纳的那一年
                for (const q of P) {
                    if (q.rtype)
                        continue;
                    const endY = q.died === null ? E : q.died;
                    let t = INF;
                    for (let i = 0; i < q.caps.length && t >= INF; i++) {
                        const c = q.caps[i], a = c.year, b = i + 1 < q.caps.length ? q.caps[i + 1].year : endY, ya = D.ideaA[k * NN + c.r];
                        const yy = Math.max(a, ya);
                        if (ya < INF && yy < b)
                            t = yy;
                    }
                    if (t < INF)
                        (q.ideaAdopt = q.ideaAdopt || []).push([k, G.HistoryDate.ceil(t)]);
                    if (q.peakN >= NAMEBIG && t < INF && t > q.born + 5 && t > yb + 5)
                        ev(G.HistoryDate.ceil(t), 'adopt', { p: q.id, k, r: q.cap });
                }
            });
        }
        // ---------- 月份细化：沿用十年宏观轮次，关联事务在同一月份生效 ----------
        // 每个政权在每一步里有自己的“月份”：它的易手、迁都、称臣、建国与灭亡都落在同一个细化月份；同一件事的当事者（灭国者与被灭者、分裂出的诸国与母国）对齐到同一月
        {
            const isTick = y => y !== null && y !== undefined && y >= ys && y < E && (y - ys) % TICK === 0;
            const hj = a => { a = (a ^ 61) ^ (a >>> 16); a = (a + (a << 3)) | 0; a ^= a >>> 4; a = Math.imul(a, 0x27d4eb2d); a ^= a >>> 15; return (a >>> 0) / 4294967296; };
            const par = new Map(), K = (y, p) => y * 100000 + p;
            const find = k => { let x = k; while (par.has(x))
                x = par.get(x); let c = k; while (par.has(c)) {
                const n = par.get(c);
                par.set(c, x);
                c = n;
            } return x; };
            const union = (y, a, b) => { if (a === undefined || b === undefined || a < 0 || b < 0 || a === b)
                return; const ra = find(K(y, a)), rb = find(K(y, b)); if (ra !== rb)
                par.set(rb, ra); };
            // 盟约双方同月签订、同月散盟。派出援军的国家与该次交战同步结算，避免亡国后才来援。
            for (const A of alliances) {
                union(A.from, ...A.founders);
                if (A.to === null)
                    continue;
                const last = A.roster.filter(x => x[2] === A.to);
                for (const [m] of last)
                    union(A.to, last[0][0], m);
                if (A.against >= 0 && P[A.against].died === A.to)
                    union(A.to, last[0][0], A.against);
            }
            const milOut = military.output();
            for (const c of milOut.campaigns)
                if (c.battle && c.allies) {
                    union(c.year, c.attacker, c.defender);
                    for (const al of [...c.allies.attacker, ...c.allies.defender])
                        union(c.year, c.attacker, al.p);
                }
            const LINK = new Set(['vassal', 'vassalFree', 'vassalAnnex', 'crown', 'uncrown']);
            for (const e of events) {
                const y = e.year;
                if (!isTick(y) || e.p === undefined || e.p < 0)
                    continue;
                for (const x of [e.q, ...(e.kids || [])])
                    if (x !== undefined && x >= 0 && P[x] && (P[x].born === y || P[x].died === y || LINK.has(e.kind)))
                        union(y, e.p, x);
            }
            {
                const cur = new Int32Array(nR + 1).fill(-1);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2], pv = cur[r];
                    cur[r] = o;
                    if (isTick(y) && pv >= 0 && o >= 0)
                        union(y, o, pv);
                }
            } // 同一步领土易手的双方对齐，省界和治所不会先于或晚于易手
            for (const q of P)
                if (q.rebelTargets)
                    for (let i = 1; i < q.rebelTargets.length; i++) {
                        const [y, next] = q.rebelTargets[i];
                        union(y, q.id, next);
                        union(y, q.id, q.rebelTargets[i - 1][1]);
                    }
            // 回拨整件关联政权事务时，省治所必须在回拨后的年份已存在。
            const provinceOwnerAt = (X, y) => { let p = X.hist[1]; for (let i = 3; i < X.hist.length && X.hist[i] <= y; i += 3)
                p = X.hist[i + 1]; return p; }, maxRollback = new Map();
            for (const X of PV) {
                let previous = -Infinity;
                for (const [y, i] of X.seatCities) {
                    const p = provinceOwnerAt(X, y), r = C.cities[i]?.r;
                    if (isTick(y) && p >= 0 && r) {
                        const key = find(K(y, p)), allowed = administration.rollbackLimit(r, y, popAt, TICK - 1, previous);
                        maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                    }
                    previous = y;
                }
            }
            for (const q of P)
                for (const cap of q.caps) {
                    if (cap.city < 0 || !isTick(cap.year))
                        continue;
                    const key = find(K(cap.year, q.id)), allowed = Math.max(0, cap.year - C.cities[cap.city].founded);
                    maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                }
            const cultureHistory = new Map();
            for (let i = 0; i < cLog.length; i += 3) {
                const r = cLog[i];
                if (!cultureHistory.has(r))
                    cultureHistory.set(r, []);
                cultureHistory.get(r).push(cLog[i + 1], cLog[i + 2]);
            }
            for (const q of P)
                for (const [year, r, civ] of [[q.born, q._initialRegion, q.initialCiv], [q.settled, q._settledRegion, q.settledCiv]]) {
                    if (!isTick(year) || !(r > 0) || civ === -1 || civ === undefined)
                        continue;
                    const allowed = cultureRollbackLimit(cultureHistory.get(r) || [], year, civ);
                    if (allowed === null)
                        continue;
                    const key = find(K(year, q.id));
                    maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), allowed));
                }
            for (const c of milOut.campaigns) {
                if (!isTick(c.year))
                    continue;
                const earliest = Math.max(P[c.attacker].born, c.defender >= 0 ? P[c.defender].born : 0);
                const allowed = Math.max(0, c.year - earliest - (c.preResultDays || 0) / milOut.yearDays), key = find(K(c.year, c.attacker));
                maxRollback.set(key, Math.min(maxRollback.get(key) ?? (TICK - 1), Math.floor(allowed * 12 + 1e-7) / 12));
            }
            const dOf = (p, y) => { if (!isTick(y) || p === undefined || p < 0)
                return 0; const key = find(K(y, p)); return Math.min(Math.floor(hj(key + (h.seed | 0) * 7919) * TICK * 12) / 12, Math.floor((maxRollback.get(key) ?? (TICK - 1)) * 12 + 1e-7) / 12, y); };
            const J = (p, y) => G.HistoryDate.ceil(y - dOf(p, y)), Jr = (r, y) => isTick(y) ? G.HistoryDate.ceil(Math.max(0, y - Math.floor(hj(r * 131 + y + (h.seed | 0)) * TICK * 12) / 12)) : G.HistoryDate.ceil(y);
            // 新教派的创立、首次传入与改奉事件在同一月发生。
            for (const e of events)
                if (e.kind === 'schism' || e.kind === 'heresy') {
                    const g = e.kind === 'schism' ? e.g : e.f, at = e.p !== undefined && e.p >= 0 ? J(e.p, e.year) : Jr(e.r || 0, e.year);
                    RELS[g].founded = at;
                    for (let i = 0; i < rLog.length; i += 3)
                        if (rLog[i + 1] === e.year && rLog[i + 2] === g)
                            rLog[i + 1] = at;
                }
            for (const F of RELS) {
                if (typeof F.extinct === 'number')
                    F.extinct = Jr(F.origin || 0, F.extinct);
                if (typeof F.overtook === 'number')
                    F.overtook = Jr(F.origin || 0, F.overtook);
            }
            // 边防状态与导致它变更的边界日志使用同一细化年份；普通建设和长期内陆转换保留实际演算年份。
            {
                const changes = new Map(), cur = new Int32Array(nR + 1).fill(-1);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2], key = `${r},${y}`, t = J(o >= 0 ? o : cur[r], y);
                    cur[r] = o;
                    changes.set(key, Math.max(changes.get(key) ?? -Infinity, t));
                }
                for (const f of fortManager.forts) {
                    const others = f.site.edges.map(id => { const e = R.edges[id]; return e.a === f.region ? e.b : e.a; }), mapped = new Map();
                    let prev = f.year;
                    for (const entry of f.statusLog) {
                        const old = entry[0];
                        if (entry[4] === 'frontier_lost' || entry[4] === 'frontier_restored') {
                            const t = Math.max(changes.get(`${f.region},${old}`) ?? -Infinity, ...others.map(r => changes.get(`${r},${old}`) ?? -Infinity));
                            if (Number.isFinite(t))
                                entry[0] = Math.max(prev, t);
                        }
                        mapped.set(old, entry[0]);
                        prev = entry[0];
                    }
                    let last = f.year;
                    for (const entry of f.log) {
                        if (mapped.has(entry[0]))
                            entry[0] = Math.max(last, mapped.get(entry[0]));
                        last = entry[0];
                    }
                }
            }
            // 区块易手：按新主人（弃地按旧主人）；同一区块同一步里的先后不变
            const firstHandover = new Map();
            {
                const cur = new Int32Array(nR + 1).fill(-1), last = new Float64Array(nR + 1).fill(-Infinity);
                for (let i = 0; i < log.length; i += 3) {
                    const r = log[i], y = log[i + 1], o = log[i + 2];
                    let ny = J(o >= 0 ? o : cur[r], y);
                    if (ny < last[r])
                        ny = last[r];
                    log[i + 1] = ny;
                    const key = y * (nR + 1) + r;
                    if (!firstHandover.has(key))
                        firstHandover.set(key, ny);
                    last[r] = ny;
                    cur[r] = o;
                }
            }
            // 省界变动：跟着当时的主人
            {
                const last = new Float64Array(nR + 1).fill(-Infinity);
                for (let i = 0; i < pvLog.length; i += 3) {
                    const r = pvLog[i], y = pvLog[i + 1];
                    const current = owner0(r, y), p = current >= 0 ? current : owner0(r, y - 1);
                    let ny = J(p, y);
                    if (ny < last[r])
                        ny = last[r];
                    pvLog[i + 1] = ny;
                    last[r] = ny;
                }
            }
            for (const X of PV) {
                const ownerAtTick = y => { let p = X.hist[1]; for (let i = 3; i < X.hist.length && X.hist[i] <= y; i += 3)
                    p = X.hist[i + 1]; return p; };
                for (let i = 1; i < X.seats.length; i++)
                    X.seats[i][0] = J(ownerAtTick(X.seats[i][0]), X.seats[i][0]);
                if (X.abolished !== null)
                    X.abolished = J(ownerAtTick(X.abolished), X.abolished);
                for (let i = 0; i < X.hist.length; i += 3)
                    X.hist[i] = J(X.hist[i + 1], X.hist[i]);
                X.created = X.hist[0];
                if (X.seats.length)
                    X.seats[0][0] = X.created;
            }
            // 政权：建国、灭亡、迁都、宗藩、鼎盛、建制、政教合一、定居、起义
            const rebelRefs = new Map();
            for (const q of P) {
                const id = q.id, b0 = q.born, oldSettled = q.settled, oldCulture = q.rulingCulture.map(x => x.slice());
                q.born = J(id, b0);
                const db = q.born - b0;
                if (q.died !== null)
                    q.died = J(id, q.died);
                if (q._rebelCity !== undefined) {
                    const old = G.HistoryCities.reference(q._rebelCity, b0), now = G.HistoryCities.reference(q._rebelCity, q.born);
                    q.rebelName = q.rebelName.split(old).join(now);
                    rebelRefs.set(id, [old, now]);
                }
                for (const x of q.names)
                    x[0] = J(id, x[0]);
                for (const x of q.rulingCulture)
                    x[0] = J(id, x[0]);
                for (const x of q.titlesLog)
                    x[0] = J(id, x[0]);
                for (const c of q.caps)
                    c.year = J(id, c.year);
                // 静默改奉不一定有解约事件。月份细化后再裁剪超出宗主存续期的记录，
                // 不合并双方全部事件的随机月份，以免连带改写建国、战役和迁都。
                for (let i = 0; i < q.vas.length; i += 2)
                    q.vas[i] = J(id, q.vas[i]);
                for (let i = 0; i < q.ext.length; i += 2)
                    q.ext[i] = J(id, q.ext[i]);
                q.peakYear = J(id, q.peakYear);
                for (const f of ['org', 'theo', 'settled', 'rebelSince', 'rebelUntil', 'restoreYear', 'king', 'mandateYear'])
                    if (typeof q[f] === 'number')
                        q[f] = J(id, q[f]);
                if (q.rebelTargets)
                    for (const x of q.rebelTargets)
                        x[0] = J(id, x[0]);
                if (q.emp)
                    for (let i = 0; i < q.emp.length; i++)
                        if (q.emp[i] !== null)
                            q.emp[i] = J(id, q.emp[i]);
                if (q.ideaAdopt)
                    for (const a of q.ideaAdopt)
                        a[1] = Math.max(q.born, J(id, a[1]));
                if (q.msys) {
                    let lm = q.born;
                    for (const a of q.msys) {
                        a[0] = Math.max(lm, J(id, a[0]));
                        lm = a[0];
                    }
                    q.msys[0][0] = q.born;
                }
                const end = q.died === null ? E : q.died;
                let ly = -Infinity;
                const HY = q.houses ? q.houses.map((x, k) => k ? Math.min(end, J(id, x[0])) : q.born) : [];
                if (q.houses)
                    q.houses.forEach((x, k) => { x[4] = HY[k]; });
                if (q.rulers) {
                    let lk = 0;
                    for (const rr of q.rulers) {
                        const old = rr[0], k = rr[3], nk = k !== undefined && k !== lk && HY[k] !== undefined, nx = k !== undefined && HY[k + 1] !== undefined ? HY[k + 1] - 1 : end;
                        const proposed = nk ? HY[k] : Math.min(nx, old + db), aligned = alignCultureYear(oldCulture, q.rulingCulture, old, proposed);
                        rr[0] = G.HistoryDate.ceil(Math.max(ly, Math.min(end, nx, aligned)));
                        ly = rr[0];
                        if (k !== undefined)
                            lk = k;
                    }
                } /* 新王朝的第一位君主与编年史同年即位 */
                const govPeriods = oldCulture.map(x => x.slice());
                if (typeof oldSettled === 'number' && oldSettled > b0 && !govPeriods.some(x => x[0] === oldSettled)) {
                    govPeriods.push([oldSettled, null]);
                    govPeriods.sort((a, b) => a[0] - b[0]);
                }
                const refinedGovPeriods = govPeriods.map(x => [J(id, x[0]), x[1]]);
                if (q.gov)
                    for (const g of q.gov) {
                        const old = g[0], atChange = govPeriods.some(x => x[0] === old);
                        g[0] = G.HistoryDate.ceil(Math.max(q.born, alignCultureYear(govPeriods, refinedGovPeriods, old, atChange ? J(id, old) : old + db)));
                    }
            }
            // 所有政权都已定月。只发布双方都存在的宗藩区间，同月多次改奉取最终状态。
            for (const q of P) {
                if (!q.vas.length) continue;
                const log = q.vas, out = [], end = q.died ?? Infinity;
                const set = (t, lord) => {
                    if (t >= end) return;
                    if (out.length && out[out.length - 2] === t) out.length -= 2;
                    if ((out.at(-1) ?? -1) !== lord) out.push(t, lord);
                };
                for (let i = 0; i < log.length; i += 2) {
                    const id = log[i+1], lord = P[id];
                    const from = Math.max(q.born, log[i]), to = Math.min(end, log[i+2] ?? Infinity);
                    if (!(from < to)) continue;
                    if (!lord || id === q.id) { set(from, -1); continue; }
                    const start = Math.max(from, lord.born), stop = Math.min(to, lord.died ?? Infinity);
                    if (start > from || start >= stop) set(from, -1);
                    if (start >= stop) continue;
                    set(start, id);
                    if (stop < to) set(stop, -1);
                }
                q.vas = out;
            }
            for (const A of alliances) {
                A.from = J(A.founders[0], A.from);
                for (const entry of A.roster) {
                    entry[1] = J(entry[0], entry[1]);
                    if (entry[2] !== null)
                        entry[2] = J(entry[0], entry[2]);
                }
                if (A.to !== null)
                    A.to = Math.max(...A.roster.map(x => x[2]));
            }
            // 攻占和臣服跟随交接月。遭击退的战役必须在原守方仍控制目标时结束，
            // 允许各条战线在十年间分别发生，避免把同一国家的战报全部挤在一月。
            const earliest = c => Math.max(P[c.attacker].born, c.defender >= 0 ? P[c.defender].born : 0);
            const battleDate = (p, y, c) => {
                const at = J(p, y);
                if (!c || c.status === 'won')
                    return at;
                const leave = Math.min(firstHandover.get(y * (nR + 1) + c.target) ?? Infinity, firstHandover.get(y * (nR + 1) + c.source) ?? Infinity,
                    P[c.attacker].died ?? Infinity, P[c.defender]?.died ?? Infinity);
                const first = Math.ceil((Math.max(earliest(c), y - TICK) + c.preResultDays / milOut.yearDays) * 12 - 1e-7);
                const last = Math.min(G.HistoryDate.index(at), G.HistoryDate.index(leave) - 1);
                const fraction = hj(h.seed + y * 7919 + c.target * 131 + c.source);
                return (first + Math.floor(fraction * Math.max(1, last - first + 1))) / 12;
            };
            military.refineYears(battleDate, { earliest });
            // 年份细化之后再对一次战史：战殁的君主，驾崩那一年本国必在交兵，否则改记病逝或寿终
            {
                const wa = warTable();
                for (const q of P) {
                    const R = q.rulers;
                    if (!R)
                        continue;
                    const end = q.died === null ? E : q.died;
                    for (let i = 0; i < R.length; i++) {
                        const rr = R[i];
                        if (rr[8] !== 'battle')
                            continue;
                        const endY = i + 1 < R.length ? R[i + 1][0] : end;
                        if (!wa(q.id, endY))
                            rr[8] = (rr[7] || 30) + endY - rr[0] > 62 ? 'old' : 'ill';
                    }
                }
            }
            const campaignById = new Map(milOut.campaigns.map(c => [c.id, c]));
            const warStart = new Map();
            for (const w of holyWars.records) {
                w.started = J(w.attacker, w.started);
                if (w.ended !== null)
                    w.ended = J(w.attacker, w.ended);
                if (w.capturedYear !== undefined)
                    w.capturedYear = J(w.attacker, w.capturedYear);
                for (const entry of w.supply) {
                    const c = campaignById.get(entry.campaignId);
                    entry.year = c.resultTime;
                    w.started = Math.min(w.started, G.HistoryDate.time(c.startTime));
                }
                warStart.set(w.id, w.started);
            }
            // 编年史：跟着当事的政权（没有政权的按地点）
            for (const t of texts) {
                t.year = t.kind === 'holyWarStart' ? warStart.get(t.war) : t.kind === 'convert' ? G.HistoryDate.ceil(t.year) : t.p !== undefined && t.p >= 0 ? J(t.p, t.year) : Jr(t.r || 0, t.year);
                for (const p of [t.p, t.q]) {
                    const pair = rebelRefs.get(p);
                    if (pair)
                        t.text = t.text.split(pair[0]).join(pair[1]);
                }
            }
        }
        // 人口结算按实记年份，不随政权年表的月度细化提前。
        texts.push(...peoples.written(nameAt),...peoples.chronicles(nameAt,E));
        if (opt.magic) D.IDEAS.forEach((I,k)=>{
            const born=D.ideaBorn[k];
            if(!I.arcane || born>E)return;
            for(const r of D.ideaOrigins[k]){
                const year=D.ideaA[k*NN+r], city=bigCity(r,year), p=owner0(r,year);
                const where=cityName(city) || (p>=0 ? nameAt(p,year) : '当地聚落');
                texts.push({kind:'idea',arcane:'idea',year,r,k,city,p:p>=0?p:undefined,major:true,
                    text:where+'兴起「'+I.name+'」思潮。'+I.cause+I.desc});
            }
            // 迁都也可能令一个国家接纳当地施行的制度，按细化后的真实都城任期记账。
            for(const q of P){
                if(q.rebel)continue;
                for(let i=0;i<q.caps.length;i++){
                    const c=q.caps[i], r=c.r, next=q.caps[i+1]?.year ?? q.died ?? E+1;
                    const localYear=D.ideaA[k*NN+r];
                    const year=Math.max(c.year,q.born,q.rebelUntil??q.born,localYear);
                    if(year>=next || year>E)continue;
                    (q.ideaAdopt ||= []).push([k,year]);
                    if(year>q.born && year>born) {
                        const sourceRegion=year===localYear?I.via[r]:0;
                        const source=sourceRegion && cityName(bigCity(sourceRegion,year));
                        const spread=sourceRegion ? '从'+(source||'邻区')+'引入' : year===c.year?'迁都后接纳':'接纳';
                        texts.push({kind:'adopt',arcane:'idea',year,r,k,p:q.id,major:q.peakN>=NAMEBIG,
                            ...(sourceRegion && {sourceRegion,regions:[sourceRegion,r]}),
                            text:nameAt(q.id,year)+spread+'「'+I.name+'」思潮。'+I.desc});
                    }
                    break;
                }
            }
        });
        // ---------- 地名按当时的统治文化正向命名，同库易主保留原名 ----------
        {
            const rndM = mulberry32((h.seed | 0) + 7373), cityUsed = new Set(), provUsed = new Set();
            const ownSeq = Array.from({ length: nR + 1 }, () => []);
            for (let i = 0; i < log.length; i += 3)
                ownSeq[log[i]].push(log[i + 1], log[i + 2]);
            const cSeq = Array.from({ length: nR + 1 }, () => []);
            for (let i = 0; i < cLog.length; i += 3)
                cSeq[cLog[i]].push(cLog[i + 1], cLog[i + 2]);
            const seqAt = (L, y, d) => { let v = d; for (let k = 0; k < L.length; k += 2) {
                if (L[k] > y)
                    break;
                v = L[k + 1];
            } return v; };
            const work = [], placeEvents = [];
            function prepare(object, kind, start, end, ownerSeq, seats, firstKind) {
                const state = { object, kind, names: [], key: null, ownerSeq, seats, firstKind, index: work.length };
                work.push(state);
                const years = new Set([start]);
                for (let i = 0; i < ownerSeq.length; i += 2) {
                    const y = ownerSeq[i], p = ownerSeq[i + 1];
                    if (y > start && y < end)
                        years.add(y);
                    if (p >= 0 && P[p])
                        for (const [when] of P[p].rulingCulture)
                            if (when > start && when < end)
                                years.add(when);
                }
                for (const [y, r] of seats) {
                    if (y > start && y < end)
                        years.add(y);
                    if (r > 0)
                        for (let i = 0; i < cSeq[r].length; i += 2) {
                            const t = cSeq[r][i];
                            if (t > start && t < end)
                                years.add(t);
                        }
                }
                for (const year of years)
                    placeEvents.push({ year, state });
            }
            for (const X of PV) {
                const os = [];
                for (let i = 0; i < X.hist.length; i += 3)
                    os.push(X.hist[i], X.hist[i + 1]);
                X._nameBeforeRuling = X.name;
                prepare(X, 'prov', X.created, X.abolished === null ? E + 1 : X.abolished, os, X.seats, X.why === 'pop' ? 'splitPop' : X.kind);
            }
            for (const c of C.cities) {
                const r = c.r || 0;
                prepare(c, 'city', c.founded, c.ruined || E + 1, ownSeq[r], [[c.founded, r]], 'found');
            }
            placeEvents.sort((a, b) => a.year - b.year || a.state.index - b.state.index);
            for (const { year, state } of placeEvents) {
                const o = seqAt(state.ownerSeq, year, -1);
                let r = state.seats[0][1];
                for (const [y, rr] of state.seats) {
                    if (y > year)
                        break;
                    r = rr;
                }
                const known = o >= 0 && P[o] ? datedName(P[o].rulingCulture, year) : null;
                const civ = civOr(known ? known[1] : r > 0 ? seqAt(cSeq[r], year, -1) : -1, r), pool = state.kind === 'city' ? cityUsed : provUsed;
                advancePlaceName(state, year, civ, o, state.firstKind, libKeyOf, c => drawRulingName(libOf(c), state.kind, pool, rndM));
            }
            for (const state of work) {
                const x = state.object;
                x.names = state.names;
                if (x.names.length)
                    x.name = x.names[x.names.length - 1][1];
            }
            for (const q of P)
                if (q.rebelName) {
                    const event = { text: q.rebelName, year: q.rebelSince };
                    G.HistoryCities.resolveEvent(event, C.cities);
                    q.rebelName = event.text;
                }
            // 编年史里的省名按当年的叫法（改隶、割据按易主之前的旧名）
            const pvName = (v, y) => { const L = PV[v].names; let n = L[0][1]; for (const x of L) {
                if (x[0] > y)
                    break;
                n = x[1];
            } return n; };
            for (const t of texts) {
                const ids = [t.pv, t.nv].concat(t.pvs || []).filter(v => v !== undefined && v >= 0 && PV[v]);
                if (!ids.length)
                    continue;
                const yy = t.kind === 'transfer' || t.kind === 'provSecede' ? t.year - 1 : t.year;
                for (const v of new Set(ids)) {
                    const a = PV[v]._nameBeforeRuling, b = pvName(v, yy);
                    if (a !== b)
                        t.text = t.text.split(a).join(b);
                }
            }
        }
        // ---------- 输出：每个区块的易手记录（按年份），政权表 ----------
        const per = Array.from({ length: nR + 1 }, () => []);
        for (let i = 0; i < log.length; i += 3)
            per[log[i]].push(log[i + 1], log[i + 2]);
        const off = new Int32Array(nR + 2);
        for (let r = 1; r <= nR + 1; r++)
            off[r] = off[r - 1] + (r - 1 >= 1 ? per[r - 1].length / 2 : 0);
        const chgY = new Float64Array(off[nR + 1]), chgO = new Int32Array(off[nR + 1]);
        for (let r = 1; r <= nR; r++) {
            const l = per[r];
            for (let i = 0; i < l.length; i += 2) {
                chgY[off[r] + i / 2] = l[i];
                chgO[off[r] + i / 2] = l[i + 1];
            }
        }
        const polities = P.map(q => {
            const previous = sameRealm(q);
            const colorParent = q.restoreOf ?? (previous && previous.short === q.short ? previous.id : -1);
            const archive = { community:peoples.history(q.id), mageReigns:peoples.mageReigns(q.id), colorParent, short: q.short, bare: q.bare && q.bare !== q.short ? q.bare : undefined, names: q.names, rulingCulture: q.rulingCulture, titles: q.titles, titlesLog: q.titlesLog, type: q.type, nomad: !!q.nomad, civ: q.civ, theoRel: q.theoRel, born: q.born, died: q.died, parents: q.parents, children: q.children,
                caps: q.caps.map(c => [c.year, c.city, c.r]), vas: q.vas.slice(), peakN: q.peakN, peakYear: q.peakYear, heirOf: q.heirOf, ext: q.ext, restoreOf: q.restoreOf === undefined ? -1 : q.restoreOf, restoreYear: q.restoreYear, restoreRegions: q.restoreRegions || [], restoreOrigin: q.rtype === 'loyalist' && q.restoreOf !== undefined ? q.memoryRegion : -1, coreAtDeath: q.coreAtDeath || [], loose: q.loose || null, looseUntil: q.looseUntil === undefined ? null : q.looseUntil, pops: q.pops || [] };
            return archive;
        });
        const csr = L => {
            const per = Array.from({ length: nR + 1 }, () => []);
            for (let i = 0; i < L.length; i += 3)
                per[L[i]].push(L[i + 1], L[i + 2]);
            const o = new Int32Array(nR + 2);
            for (let r = 1; r <= nR + 1; r++)
                o[r] = o[r - 1] + (r - 1 >= 1 ? per[r - 1].length / 2 : 0);
            const yy = new Float64Array(o[nR + 1]), vv = new Int32Array(o[nR + 1]);
            for (let r = 1; r <= nR; r++) {
                const l = per[r];
                for (let i = 0; i < l.length; i += 2) {
                    yy[o[r] + i / 2] = l[i];
                    vv[o[r] + i / 2] = l[i + 1];
                }
            }
            return { off: o, year: yy, val: vv };
        };
        // 省份配色：同时代相邻的省不同色（省的色相跨朝代不变）
        const padj = Array.from({ length: PV.length }, () => new Set());
        {
            const pr = new Int32Array(nR + 1).fill(-1);
            const ord = [];
            for (let i = 0; i < pvLog.length; i += 3)
                ord.push(i);
            let li = 0;
            for (let y = ys; y <= E; y += TICK * 5) {
                while (li < ord.length && pvLog[ord[li] + 1] <= y) {
                    const i = ord[li++];
                    pr[pvLog[i]] = pvLog[i + 2];
                }
                for (const ed of R.edges) {
                    const a = pr[ed.a], b = pr[ed.b];
                    if (a >= 0 && b >= 0 && a !== b) {
                        padj[a].add(b);
                        padj[b].add(a);
                    }
                }
            }
        }
        const HUES = [8, 32, 52, 88, 128, 160, 188, 212, 238, 268, 292, 320];
        const hsl = (hh, s, l) => { hh = ((hh % 360) + 360) % 360 / 360; const f = n => { const k = (n + hh * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
        const pslot = new Int16Array(PV.length).fill(-1);
        for (const X of PV) {
            const usedS = new Set();
            for (const o of padj[X.id])
                if (pslot[o] >= 0)
                    usedS.add(pslot[o]);
            let sl = -1;
            if (X.parents.length && pslot[X.parents[0]] >= 0 && !usedS.has(pslot[X.parents[0]]))
                sl = pslot[X.parents[0]];
            if (sl < 0)
                for (let t = 0; t < 36; t++) {
                    const c = ((X.id * 7 + t * 5) % 12) + 12 * ((X.id + Math.floor(t / 12)) % 3);
                    if (!usedS.has(c)) {
                        sl = c;
                        break;
                    }
                }
            if (sl < 0)
                sl = X.id % 36;
            pslot[X.id] = sl;
            X.color = hsl(HUES[sl % 12] + ((X.id * 11) % 9) - 4, [0.42, 0.38, 0.4][Math.floor(sl / 12)], [0.76, 0.83, 0.68][Math.floor(sl / 12)]);
        }
        const provinces = PV.map(X => ({ name: X.name, created: X.created, abolished: X.abolished, seats: X.seats, kind: X.kind, parents: X.parents, children: X.children, hist: X.hist, present: X.present, fromState: X.fromState, color: X.color, stage: X.stage, names: X.names, why: X.abolishWhy || null }));
        polities.forEach((q, i) => { const Q = P[i]; q.ideaAdopt = (Q.ideaAdopt || []).sort((a, b) => a[1] - b[1]); q.msys = Q.msys || []; q.rulers = Q.rulers; q.gov = Q.gov; q.houseName = Q.houseName; q.govStyle = Q.govStyle; q.houses = (Q.houses || []).map(x => [x[4] !== undefined ? x[4] : x[0], x[2], x[3], x[5], x[1], x[6]]); if (Q.theoRel !== undefined)
            q.theoRel = Q.theoRel; if (Q.theo !== undefined)
            q.theo = Q.theo; if (Q.settled !== undefined)
            q.settled = Q.settled; q.org = Q.org === undefined ? null : Q.org; q.lin = Q.lin; if (Q.outcome)
            q.outcome = Q.outcome; if (Q.colonialFrom !== undefined)
            q.colonialFrom = Q.colonialFrom; if (Q.rtype) {
            q.rebelName = Q.rebelName;
            q.rtype = Q.rtype;
            q.rebelGoal = Q.rebelGoal;
            q.rebelTargets = Q.rebelTargets;
            q.rebelSince = Q.rebelSince;
            q.rebelUntil = Q.rebelUntil === undefined ? Q.died : Q.rebelUntil;
        } if (Q.republic)
            q.republic = true; q.emp = Q.emp ? Q.emp.slice() : null; if (Q.king !== undefined)
            q.king = Q.king; });
        const uS = unrestSamples.length / 2, uYears = new Float32Array(uS), uData = new Uint8Array(uS * (nR + 1));
        for (let i = 0; i < uS; i++) {
            uYears[i] = unrestSamples[2 * i];
            uData.set(unrestSamples[2 * i + 1], i * (nR + 1));
        }
        // ---------- 终局：现在的国家与省份（写回现在的地图） ----------
        const FORMS = { city: 'cityRepublic', kingdom: 'monarchy', empire: 'empire', nomad: 'nomadic', chief: 'chiefdom', theo: 'theocracy', vassal: 'vassal', tribal: 'tribal', primitive: 'primitive' };
        const aliveNow = P.filter(q => q.died === null && q.n > 0 && !q.rebel).sort((a, b) => b.n - a.n || a.id - b.id);
        const countryOfP = new Int32Array(P.length).fill(-1);
        aliveNow.forEach((q, i) => countryOfP[q.id] = i);
        // 起义军独立前仍属于其反叛的国家；军事与历史记录保留实际控制方。
        for (const q of P)
            if (q.died === null && q.n > 0 && q.rebel) {
                const country = countryOfP[q.target];
                if (country < 0)
                    throw new Error('起义军缺少存续的所属国家');
                countryOfP[q.id] = country;
            }
        const settleIdx = ci => ci >= 0 && C.cities[ci] ? C.cities[ci].idx : -1;
        const nowCountries = aliveNow.map(q => {
            const f = q.republic ? 'republic' : FORMS[formOf(q, nAt(q, E), stageAt(capAt(q, E).r, E), vasAt(q, E), E)] || 'monarchy'; // 与国名（nameAt）用同一套输入，国名与政体一致
            const lk = looseKind(q);
            return { p: q.id, loose: lk, name: nameAt(q.id, E), short: q.short, bare: q.bare && q.bare !== q.short ? q.bare : undefined, form: f, formLabel: f === 'republic' ? '共和国' : formLabelOf(q, E), regime: regimeOf(q, E), imperial: empAt(q, E), capRegion: q.cap, capital: settleIdx(q.caps.at(-1).city), civ: rulingCultureAt(q, E), religion: q.theoRel !== undefined ? q.theoRel : rel[q.cap], n: q.n, liegeP: q.liege >= 0 && P[q.liege].died === null ? topLiege(q.id) : -1, liegeD: q.liege >= 0 && P[q.liege].died === null ? q.liege : -1, gov: q.gov.length ? q.gov[q.gov.length - 1][1] : '', govKey: q.gov.length ? q.gov[q.gov.length - 1][2] : '', govStyle: q.govStyle, ruler: q.rulers.length ? q.rulers[q.rulers.length - 1] : null, house: q.houseName, rulers: q.rulers.length, ideas: D.IDEAS.map((I, k) => D.ideaA[k * NN + q.cap] <= E ? I.name : null).filter(Boolean), mil: milAt(q.cap, E), adm: admAt(q.cap, E) };
        });
        const provIdx = new Int32Array(PV.length).fill(-1), nowProvinces = [];
        for (const X of PV) {
            if (X.n <= 0 || X.abolished !== null)
                continue;
            const regs = [];
            for (let r = 1; r <= nR; r++)
                if (prov[r] === X.id)
                    regs.push(r);
            if (!regs.length)
                continue;
            const own = owner[regs[0]], seatR = X.seat;
            if (!regs.includes(seatR) || seatCity(seatR, E) < 0)
                throw Error('终局省份缺少有效治所');
            provIdx[X.id] = nowProvinces.length;
            nowProvinces.push({ pv: X.id, name: X.name, country: own >= 0 ? countryOfP[own] : -1, seatRegion: seatR, seat: settleIdx(seatCity(seatR, E)) });
        }
        const religionsOut = RELS.map((F0, f) => ({ ...(F0.creation != null && { creation: F0.creation }), name: F0.name, lib: F0.lib, libLabel: F0.libLabel, type: F0.type, spread: F0.spread, color: F0.color, symbol: F0.symbol, relic: F0.relic, holy: F0.holy, holyList: F0.holyList, clergy: F0.clergy, branches: F0.branches, heresies: F0.heresies, traits: F0.traits, doctrines: F0.doctrines, pontiffs: F0.pontiffs, kind: F0.kind || (F0.parent >= 0 ? 'branch' : 'root'), root: F0.root, diff: F0.diff, extinct: F0.extinct, overtook: F0.overtook, founded: G.HistoryDate.ceil(F0.founded), origin: F0.origin, parent: F0.parent }));
        const end = { cityPopulation: terminalCityPopulation, religions: religionsOut, owner: Int32Array.from(owner), prov: Int32Array.from(prov), adminDays, adminBudget: administration.budget, cult: Int32Array.from(cult), rel: Int32Array.from(rel), countryOfP, provIdx, countries: nowCountries, provinces: nowProvinces };
        const finalFood = G.HumanEconomy.allocate({ R, human, species, popTotal: h.popTotal, stage: sg, potentialAt: carryOf, effectsAt: groupEffects, routesAtSea, year:E }), guards = new Float64Array(nR + 1);
        const finalPopulation = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++)
            finalPopulation[r] = human.total(r);
        fortManager.step({ year: E, owner, population: finalPopulation, food: finalFood, allowBuild: false });
        military.beginTick({ year: E, food: finalFood, owner, forts: fortManager.forts, account: false });
        military.endTick();
        for (const fort of fortManager.forts) {
            const last = fort.log[fort.log.length - 1];
            guards[fort.region] = last[1];
        }
        const foodAfterFort = Float64Array.from(finalFood.foodAvailable);
        const economy = { foodDemand: finalFood.foodDemand, foodProduction: finalFood.foodProduction, foodImport: finalFood.foodImport, foodExport: finalFood.foodExport, foodExportLoss: finalFood.foodExportLoss, foodAvailable: finalFood.foodAvailable, foodAfterFort, militaryExtra: finalFood.militaryExtra, militaryLaborLoss: finalFood.militaryLaborLoss, unitCost: finalFood.unitCost, guards, summary: finalFood.summary, guardModel: '道路边界要塞按区域图绕行和本区当期粮食余量维持驻守，不模拟精确山口。' };
        // 编年史只记战争的结局：同一对交战方前后相隔不过五年的连续战役合为一场战争，一条记下谁与谁、几年、几战、得失何地；
        // 集结、行军、接敌、战术与伤亡这些过程留在战事簿（军事面板）里，不进大事记
        const campaignEvents = [], ownership = { off, year: chgY, owner: chgO };
        {
            const EP = new Map(), episodes = [], GAP = 5;
            const camps = military.output().campaigns.filter(c => c.battle).sort((a, b) => a.resultTime - b.resultTime);
            for (const c of camps) {
                // 同月还可能分封、改朝或转交第三国。战场胜负不变，战事簿按月末实控方记载。
                if (c.status === 'won') {
                    const settled = G.HistoryQuery.logAt(ownership, c.target, c.resultTime, 'owner');
                    if (settled !== c.control.to)
                        military.setControl(c, settled, 'transfer');
                }
                const a = c.attacker, d = c.defender, key = d < 0 ? 'L' + a : (a < d ? a + ':' + d : d + ':' + a);
                let ep = EP.get(key);
                if (!ep || c.startTime - ep.end > GAP) {
                    ep = { a, d, start: c.startTime, end: c.resultTime, n: 0, conquests: new Map(), winsA: 0, first: c.id, r: c.target, allies: new Set(), sub: false };
                    EP.set(key, ep);
                    episodes.push(ep);
                }
                ep.n++;
                if (c.startTime < ep.start) {
                    ep.start = c.startTime;
                    ep.first = c.id;
                }
                ep.end = Math.max(ep.end, c.resultTime);
                if (c.battle.winner === ep.a)
                    ep.winsA++;
                if (c.naval) {
                    ep.sea = true;
                    if (c.naval.fought)
                        ep.navalN = (ep.navalN || 0) + 1;
                }
                if (c.status === 'won') {
                    if (c.control.kind === 'tributary' || c.control.kind === 'vassal')
                        ep.sub = true;
                    else if (c.control.to === a && !ep.conquests.has(c.target))
                        ep.conquests.set(c.target, d);
                }
                if (c.allies)
                    for (const side of ['attacker', 'defender'])
                        for (const x of c.allies[side] || [])
                            ep.allies.add(x.p);
            }
            const placeIn = (r, y) => { const ci = bigCity(r, y); return ci >= 0 ? cityName(ci) : ''; };
            const CN = n => n <= 10 ? '〇一二三四五六七八九十'[n] : String(n);
            const places = (regs, y) => {
                const named = [...new Set(regs.map(r => placeIn(r, y)).filter(Boolean))];
                const k = regs.length;
                return named.length ? named.slice(0, 2).join('、') + (k > Math.min(2, named.length) ? `等${CN(k)}地` : '') : `${CN(k)}处边地`;
            };
            const fights = n => n === 1 ? '一战' : `前后${CN(n)}战`;
            const nm = (p, t) => nameAt(p, Math.max(P[p].born, Math.min(P[p].died === null ? E : P[p].died, t)));
            const yr = t => Math.floor(t);
            for (const ep of episodes) {
                // 按战争结束时实际保有的土地记功。同一地反复易手、收复原地或转交第三国都不重复计入。
                const t = ep.end, gA = [], gD = [];
                for (const [r, from] of ep.conquests) {
                    const to = G.HistoryQuery.logAt(ownership, r, t, 'owner');
                    if (to === ep.a && from === ep.d)
                        gA.push(r);
                    else if (ep.d >= 0 && to === ep.d && from === ep.a)
                        gD.push(r);
                }
                const gain = gA.length + gD.length;
                ep.r = (gD.length > gA.length ? gD : gA)[0] ?? ep.r;
                const range = yr(ep.start) < yr(ep.end) ? `（${yr(ep.start)}—${yr(ep.end)} 年）` : '';
                let text, brief, major = false;
                if (ep.d < 0) { // 向无主的部族之地用兵：零星拓地不记，成片收服才记一笔
                    if (gA.length < 3)
                        continue;
                    const A = nm(ep.a, t);
                    text = `${A}向边地用兵${range}，收服${CN(gA.length)}处部族之地`;
                    brief = `${A}拓地${CN(gA.length)}处`;
                }
                else {
                    const namedGain = gain === 1 && placeIn(ep.r, t);
                    if (!ep.sub && !(gain >= 2 || (gain === 1 && (namedGain || big(ep.a) || big(ep.d))) || (!gain && ep.n >= 4)))
                        continue; // 零星的边境摩擦、一两场无果的冲突不入大事记
                    const [W, Lz, gw, gl] = gD.length > gA.length ? [ep.d, ep.a, gD, gA] : [ep.a, ep.d, gA, gD], Wn = nm(W, t), Ln = nm(Lz, t);
                    const al = [...ep.allies].filter(x => x !== ep.a && x !== ep.d && P[x]).slice(0, 2).map(x => nm(x, t)), alT = al.length ? `，${al.join('、')}亦出兵相助` : '';
                    if (ep.sub && !gain)
                        continue; // 战败称臣已由宗藩事件记下
                    const seaT = ep.navalN ? `（其中海战${CN(ep.navalN)}场）` : '', crossT = ep.sea ? '隔海' : '';
                    if (gain) {
                        text = `${Wn}与${Ln}${crossT}交兵${range}，${fights(ep.n)}${seaT}，${Wn}取${places(gw, t)}${gl.length ? `，${Ln}亦得${places(gl, t)}` : ''}${alT}`;
                        brief = gl.length ? `${Wn}取${CN(gw.length)}地，${Ln}得${CN(gl.length)}地` : `${Wn}自${Ln}手中取得${CN(gw.length)}地`;
                        major = gw.length >= 4 || (gw.length >= 2 && (big(W) || big(Lz)));
                    }
                    else {
                        const A = nm(ep.a, t), B = nm(ep.d, t);
                        const outcome = ep.winsA === 0 ? B + '连战皆捷' : ep.winsA === ep.n ? A + '连战皆捷' : '双方互有胜负';
                        text = `${A}与${B}${crossT}交兵${range}，${fights(ep.n)}${seaT}，${outcome}，双方均未拓地${alT}`;
                        brief = `${A}与${B}交兵，双方均未拓地`;
                    }
                }
                const win = gD.length === gA.length ? -1 : gD.length > gA.length ? ep.d : ep.a;
                campaignEvents.push({ year: G.HistoryDate.time(t), kind: 'campaign', campaign: ep.first, p: ep.a, q: ep.d, r: ep.r, n: ep.n, gain, w: win, wn: win < 0 ? 0 : Math.max(gA.length, gD.length), text, brief, major });
            }
        }
        return { end, worksRaw: worksSim ? worksSim.exportRaw() : [], military: military.output(), forts: fortManager.forts, holyWars: holyWars.records, human: { peoples:peoples.archive, species, snapshots: humanSnapshots, exchange: humanExchange, migration: humanMigration, economy, ledger: { initial: initialPopulation, births, deaths, migrated }, stats: { snapshotBytes, peakSampledGroups: peakGroups, ms: humanMs }, model: '区块人口以采集时代承载之限的八成为初值；按十年一轮计算出生、死亡、迁徙与跨区调粮，承载之限随发展阶段与治理抬高；战乱、破城、饥荒、瘟疫、民变、迫害和魔灾直接从账上减员。区块总人口逐十年记账，族群构成每百年采样，魔灾撤离、重开时加记。粮食是当轮估算，不计库存；海运调粮仅限已开通、至少一端为远古港镇且两端仍存在的航线。', shocks: (() => { const n = shockLog.length / 4, year = new Int32Array(n), region = new Int32Array(n), cause = new Uint8Array(n), dead = new Float64Array(n); for (let i = 0; i < n; i++) {
                    year[i] = shockLog[4 * i];
                    region[i] = shockLog[4 * i + 1];
                    cause[i] = shockLog[4 * i + 2];
                    dead[i] = shockLog[4 * i + 3];
                } return { causes: SHOCK, year, region, cause, dead }; })() }, unrest: { years: uYears, data: uData }, provinces, provLog: csr(pvLog), cultLog: csr(cLog), relLog: csr(rLog), polities, alliances: alliances.map(A => ({ id: A.id, from: A.from, to: A.to, against: A.against, founders: A.founders, members: [...new Set(A.roster.map(x => x[0]))], roster: A.roster })), own: { off, year: chgY, owner: chgO }, colonialAge, events: texts, campaignEvents, EMPN, T0, stats: { imperial: impLog, pcap: Math.round(PCAP), popSplits: PV.filter(X => X.why === 'pop').length, maxPP: Math.round(maxPP), polities: P.length, alive: aliveNow.length, changes: chgY.length } };
    }
    G.HistoryPolity = { run, historicalCores, theocracyProbability, attemptTheocracy, linkRestoration, splitStateName, rulingCultureAt, cultureRollbackLimit, datedName, drawRulingName, advancePlaceName, inheritedStateName, buildDynastyHouses, buildDynastyRulers, alignCultureYear };
})(typeof self !== 'undefined' ? self : this);
