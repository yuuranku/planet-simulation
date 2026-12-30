        // ---------- 城市人口归入人口账本（在殖民地城市定下建城年份之后）：城市只是所在区块人口里住在城里的那一部分 ----------
        // 城市化的高低（发展阶段、首都、破城后的萧条、古城盛衰）沿用城市推演给出的城乡比；人口多寡则一律读区块的户口——
        // 区块遭兵燹、饥荒、瘟疫而减员，城里的人也随之减少；太平年间区块人口滋长，城市也跟着长大。终点就是现在地图上的城市人口。
        {
            const humanAt = (y: number) => { const j = pIdx(y); return (r: number) => popRec[r * nTp + j]; };
            for (const [A, nT, st, RA] of [[CPol.pop, CPol.popN, CPol.popStep, CPol.regionPop], [CPol.popF, CPol.popNF, CPol.popStepF, CPol.regionPopF]]) {
                if (!A || !RA)
                    continue;
                for (let j = 0; j < nT; j++) {
                    const yy = Math.min(E, j * st), hp = humanAt(yy), sum = new Float64Array(nR + 1);
                    CPol.cities.forEach((c: any, i: any) => {
                        const r = c.r;
                        if (!r) return;
                        const old = RA[r * nT + j], v = A[i * nT + j];
                        A[i * nT + j] = old > 0 && v > 0 ? v / old * hp(r) : 0;
                        sum[r] += A[i * nT + j];
                    });
                    // 按区块累计取整，互补余数不重复计为居民。
                    const exact = new Float64Array(nR + 1);
                    CPol.cities.forEach((c: any, i: any) => {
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
                CPol.cities.forEach((c: any, i: any) => { if (!c.lost && c.idx >= 0)
                    c.final = A[i * nT + nT - 1] = Math.round(terminalCityPopulation[c.idx] || 0); });
            }
            // 区块人口曲线：改为人口账本的逐十年记录（推演用的粗采样取同年的值）
            const nT = CPol.popN, coarse = new Float32Array((nR + 1) * nT);
            for (let r = 1; r <= nR; r++)
                for (let j = 0; j < nT; j++)
                    coarse[r * nT + j] = recPopAt(r, Math.min(E, j * CPol.popStep));
            CPol.regionPop = coarse;
            CPol.regionPopF = popRec;
        }
        const bareOf = (nm: any) => G.CultureExt && G.CultureExt.bareName ? G.CultureExt.bareName(nm) : nm; // 去掉前缀后的本名（后唐 → 唐；“关闭前缀”时显示）
        // 公国（王国之下一级）：文化库显式填写的优先（自定义库可以写任何语言的称号）；没填就从君主国称号里找“公国 / 侯国”，再没有就不设这一级
        const duchyOf = (lib: any, t: any) => {
            const kt = (t.monarchy && t.monarchy[0]) || '王国', d = (G.CultureExt && G.CultureExt.extraTitle(lib, 'duchy')) || (t.monarchy || []).find((x: any) => /^(公国|侯国)$/.test(x)) || (t.monarchy || []).find((x: any) => /公国|侯国/.test(x)) || null;
            return d && d !== kt && d !== ((t.empire && t.empire[0]) || '帝国') ? d : null;
        };
        const titlesOf = (lib: any, tp: any) => { const t = lib.t || {}; const f = (k: any, d: any) => (t[k] && t[k][0]) || d; const xt = (k: any) => G.CultureExt ? G.CultureExt.extraTitle(lib, k) : null; return { vassal: xt('vassal') || f('monarchy', '王国'), colony: xt('colony') || '殖民地', theo: xt('theocracy') || '教国', city: tp === 'maritime' ? f('cityRepublic', '城邦') : f('city', '城邦'), kingdom: f('monarchy', '王国'), duchy: duchyOf(lib, t), empire: f('empire', '帝国'), nomadEmpire: xt('nomadEmpire') || null, nomad: f('nomadic', '部族邦联'), chief: f('chiefdom', '酋邦'), republic: f('republic', '共和国'), tribal: looseT(lib, 'tribal', '部落联盟'), primitive: looseT(lib, 'primitive', '诸部') }; };
        const looseT = (lib: any, key: any, d: any) => { const L = G.CultureExt && G.CultureExt.looseTitles ? G.CultureExt.looseTitles(lib, key) : null; return L && L[0] || d; };
        const sameRealm = (q: any) => { const pa = q.parents.find((x: any) => x.kind === 'dynasty'); if (!pa)
            return null; const A = PPol[pa.id], a = rulingCultureAtPol(A, q.born), b = rulingCultureAtPol(q, q.born); return libKeyOf(a) === libKeyOf(b) && succOf(a) === 'house' && succOf(b) === 'house' ? A : null; };
        const orderPol = PPol.map((q: any) => q.id).sort((a: any, b: any) => PPol[a].born - PPol[b].born || a - b);
        const namingEvents = [];
        for (const q of PPol) {
            q.names = [];
            q.rulingCulture = [[q.born, rulingCultureAtPol(q, q.born)]];
            namingEvents.push([q.born, q.id, 0]);
            const changes = [...new Set([q.settled].filter((y: any) => y !== undefined && y > q.born && y <= (q.died === null ? E : q.died)))].sort((a: any, b: any) => a - b);
            if (q.restoreYear !== undefined && q.restoreYear > q.born)
                namingEvents.push([q.restoreYear, q.id, 2]);
            for (const year of changes) {
                const before = q.rulingCulture[q.rulingCulture.length - 1][1], after = rulingCultureAtPol(q, year);
                if (before === after)
                    continue;
                q.rulingCulture.push([year, after]);
                if (libKeyOf(before) !== libKeyOf(after))
                    namingEvents.push([year, q.id, 1]);
            }
        }
        namingEvents.sort((a: any, b: any) => a[0] - b[0] || b[2] - a[2] || a[1] - b[1]);
        for (const [year, id, settled] of namingEvents) {
            const q = PPol[id], civ = rulingCultureAtPol(q, year), lib = libOf(civOr(civ, q.caps[0] && q.caps[0].r));
            if (settled === 1 && q.restoreYear === year)
                continue;
            const dpa = q.parents.find((x: {kind: string}) => x.kind === 'dynasty');
            // 沿用旧国号 short 的两种正统情形：
            // 1) 政体革命改制（如王国→共和国，后缀不同，如法兰西王国→法兰西共和国）；
            // 2) 以地名为国名的文化（succOf === 'house'）遭遇篡权或王朝更替（非松散部落易主、非起义推翻、非共和国换共和）：
            //    地名国号保留，通过换新地图色与显式新执政王朝家族名区分前后朝代，绝不混淆为“自己取代自己”。
            const oldP = dpa ? PPol[dpa.id] : null;
            const oldAt = oldP ? Math.min(q.born, oldP.died === null ? q.born : oldP.died) : q.born;
            const oldCiv = oldP ? rulingCultureAtPol(oldP, oldAt) : -1;
            const newCiv = rulingCultureAtPol(q, q.born);
            const isTribeShift = !!(q.bornWhy === 'tribe' || looseAt(q, q.born) || (oldP && looseAt(oldP, oldAt)));
            const isRepublicSame = !!(oldP && constitutionalRegime(q, q.born) === 'republic' && constitutionalRegime(oldP, oldAt) === 'republic');
            const regimeShiftName = !!(oldP && constitutionalRegime(q, q.born) === 'republic' && constitutionalRegime(oldP, oldAt) !== 'republic');
            const housePlaceRealm = !!(oldP && !isTribeShift && !isRepublicSame && q.outcome !== 'overthrow' && succOf(oldCiv) === 'house' && succOf(newCiv) === 'house' && libKeyOf(oldCiv) === libKeyOf(newCiv));
            const keepDyn = !dpa || regimeShiftName || housePlaceRealm;
            let name = settled === 1 ? null : inheritedStateName(q, PPol, year, libKeyOf, RPol.cx, RPol.cy, h.W, used, settled === 2, keepDyn);
            if (!name && settled === 2 && q.names.length && libKeyOf(rulingCultureAtPol(q, year - 1)) === libKeyOf(civ))
                continue;
            if (!name) {
                const short = drawRulingName(lib, 'state', used, rndName);
                name = { short, bare: bareOf(short) };
            }
            q.names.push([year, name.short, name.bare]);
            q.short = name.short;
            q.bare = name.bare;
        }
        for (const q of PPol) {
            q.type = typeOfCult(q.civ);
            const fr = q.theo !== undefined ? (q.theoRel !== undefined && q.theoRel >= 0 ? q.theoRel : rel[q.cap]) : -1, cl = fr >= 0 && RELS[fr] && RELS[fr].clergy;
            if (q.theo !== undefined)
                q.theoRel = fr;
            const titleYears = [...new Set(q.rulingCulture.map((x: any) => x[0]).concat(q.settled !== undefined && q.settled > q.born && q.settled <= (q.died === null ? E : q.died) ? [q.settled] : []))].sort((a: any, b: any) => a - b);
            q.titlesLog = titleYears.map((year: any) => {
                const civ = rulingCultureAtPol(q, year), lib = libOf(civ), tp = typeOfCult(civ), settled = q.settled !== undefined && year >= q.settled;
                const T = titlesOf(lib, settled && tp === 'pastoral' ? 'agrarian' : tp);
                if (cl && cl.theocracy && !(lib.t || {}).theocracy)
                    T.theo = cl.theocracy;
                if (!nomadAt(q, year)) {
                    const khan = (v: string) => /^(?:大?汗国|兀鲁思|汗帐)$/.test(v);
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
        const titlesAt = (q: any, y: any) => (datedName(q.titlesLog, y) || q.titlesLog[0])[1];
        // 省名：延续到现在的省一直用现在的名字；以国为省的用旧国名加等级；其余从统治者文明的文化库取
        const temporaryProvNames = new Set();
        const RANKW: any = { 4: '郡', 5: '郡', 6: '州', 7: '省', 8: '省' };
        const drawProv = (lib: any) => drawRulingName(lib, 'prov', temporaryProvNames, rndName);
        for (const X of PV) {
            if (X.present >= 0 && presentProv[X.present] && !(colonial.metro[X.seat] >= 0)) {
                X.name = presentProv[X.present].name;
                continue;
            }
            if (colonial.metro[X.seat] >= 0) {
                X.name = drawProv(libOf(PPol[colonial.metro[X.seat]].civ));
                continue;
            } // 殖民地的省：宗主国的地名
            if (X.fromState >= 0 && PPol[X.fromState].short) {
                const ownerQ = PPol[X.owner];
                const CE = G.CultureExt, ch = ownerQ?.charter;
                const dMode = G.Institutions?.districtModeOf ? G.Institutions.districtModeOf(ch) : 'admin';
                const pTerms = CE?.provinceTerms ? CE.provinceTerms(libOf(ownerQ ? ownerQ.civ : -1), dMode, ch?.terms) : null;
                const pSuf = (X.stage >= 6 ? pTerms?.major : pTerms?.mid) || RANKW[X.stage] || '郡';
                const nm = PPol[X.fromState].short + pSuf;
                if (!temporaryProvNames.has(nm)) {
                    temporaryProvNames.add(nm);
                    X.name = nm;
                    continue;
                }
            }
            X.name = drawProv(libOf(civOr(PPol[X.owner] ? PPol[X.owner].civ : -1, X.seat)));
        }
        const cultName = (c: any) => c >= 0 ? (opt.cultureNames ? opt.cultureNames[c] : '某文明') : c <= -2 ? D.ancient[-2 - c].name : '某部族';
        // 起义军的名号：东方风格的文化库用象征（赤眉、黄巾……），其余用起事地 + 起义
        const SYM = ['赤眉', '黄巾', '绿林', '白莲', '红巾', '青犊', '铜马', '黑山', '白波', '赤旗', '青巾', '黄旗'];
        const eastern = (lib: any) => /chinese|realistic-00|eastern|japanese|korean/.test(lib.id || '');
        let symI = 0;
        for (const q of PPol) {
            if (!q.rtype)
                continue;
            const lib = libOf(q.civ), place = (() => { const ci = bigCity(q.caps[0].r, q.born); if (ci < 0)
                return (q.names[0][1] || '').slice(0, 2); q._rebelCity = ci; return G.HistoryCities.reference(ci, q.born); })();
            const RX = G.CultureExt ? G.CultureExt.ext(lib).rebel : null;
            if (RX) {
                const seedU = h.seed >>> 0;
                const syms = RX.symbols && RX.symbols.length ? RX.symbols : SYM, sym2 = syms[((symI++ + seedU) >>> 0) % syms.length], fr = q.relAt >= 0 && RELS[q.relAt] ? RELS[q.relAt] : null, her = fr && fr.heresies && fr.heresies.length ? fr.heresies[((q.id + seedU) >>> 0) % fr.heresies.length] : null;
                q.rebelName = q.rtype === 'religious' ? (her ? her + '起义军' : place + '圣战军') : q.rtype === 'loyalist' ? (q.memoryOf >= 0 && PPol[q.memoryOf].short ? PPol[q.memoryOf].short + '遗民军' : place + '义军') : q.rtype === 'ethnic' ? (cultName(q.civ).replace(/文明$/, '') + '人起义军')
                    : (RX.style === 'symbol' ? RX.fmt.replace('{sym}', sym2) : RX.fmt.replace('{place}', place).replace('{sym}', sym2));
                continue;
            }
            const sym = SYM[((symI++ + (h.seed >>> 0)) >>> 0) % SYM.length];
            q.rebelName = q.rtype === 'religious' ? (eastern(lib) ? sym + '教军' : place + '圣战军') : q.rtype === 'loyalist' ? (q.memoryOf >= 0 && PPol[q.memoryOf].short ? PPol[q.memoryOf].short + '遗民军' : place + '义军') : q.rtype === 'ethnic' ? (cultName(q.civ).replace(/文明$/, '') + '人起义军') : eastern(lib) ? sym + '军' : place + '起义军';
        }
        // 帝号是法理名分，不看当下大小：称帝以后就是帝国，哪怕只剩一城；政体（君主制、游牧、封建、集权、神权）照旧，只是等级升到了帝国
        const empAtPol = (q: any, y: any) => { const L = q.emp; if (!L)
            return false; if (y === undefined)
            return q.crown !== undefined; for (let i = 0; i < L.length; i += 2)
            if (y >= L[i] && (L[i + 1] === null || y < L[i + 1]))
                return true; return false; };
        const kingAt = (q: any, y: any) => q.king !== undefined && (y === undefined || y >= q.king);
        const formOf = (q: any, n: any, cs: any, vas: any, y: any) => looseAt(q, y) === 'tribal' ? 'tribal' : looseAt(q, y) === 'primitive' ? 'primitive' : looseAt(q, y) === 'nomadic' && nomadAt(q, y) ? 'nomad' : q.theo !== undefined && (y === undefined || y >= q.theo) ? 'theo' : empAtPol(q, y) ? 'empire' : nomadAt(q, y) ? (cs >= 3 ? 'nomad' : 'chief') : n <= 2 && cs <= 3 ? 'city' : vas && cs >= 3 ? 'vassal' : cs <= 2 ? 'chief' : 'kingdom';
        // 政体（与等级分开）：君主制 / 封建 / 集权 / 游牧 / 神权 / 共和 / 城邦 / 酋邦 / 附庸
        const regimeOf = constitutionalRegime;
        const REGW: any = { monarchy: '君主制', feudal: '封建', central: '集权', clan: '氏族', nomad: '游牧', theo: '神权' };
        const formLabelOf = (q: any, y: any) => {
            const g = regimeOf(q, y);
            const ch = charterAtPol(q, Math.max(q.institutions?.[0]?.year ?? q.born, y));
            const frontier = G.AdminSys.subjectAt(q, y)?.protectorate;
            if (frontier && vasAt(q, y))
                return `边疆属地 · ${frontier.label}`;
            if (ch && G.Institutions?.localizedLabel) {
                const lib = libOf(rulingCultureAtPol(q, y));
                const loc = G.Institutions.localizedLabel(ch, lib);
                const mCnt = isConfederationPolity(q) ? countConfedMembersPol(q.id) : 0;
                const confedTag = mCnt >= 4 ? '共主邦联 · ' : mCnt >= 1 ? '共主联统 · ' : '';
                if (empAtPol(q, y) && !loc.label.includes('帝国')) return `${confedTag}${loc.label}（帝国）`;
                return confedTag + loc.label;
            }
            if (g==='republic') return '共和国';
            if (empAtPol(q, y))
                return (REGW[g] || '君主制') + '帝国';
            if (g === 'theo')
                return '神权政体（政教合一）';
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
        const vasAt = (q: { id: number; vas: number[] }, y: number) => {
            let l = -1;
            for (let i = 0; i < q.vas.length; i += 2) {
                if (q.vas[i] > y)
                    break;
                l = q.vas[i + 1];
            }
            if (l < 0 || l === q.id)
                return false;
            const lord = PPol[l];
            return !!lord && lord.born <= y && (lord.died === null || y < lord.died);
        };
        const nAt = (q: { ext: number[] }, y: number) => { let n = q.ext.length ? q.ext[1] : 1; for (let i = 0; i < q.ext.length; i += 2) {
            if (q.ext[i] > y)
                break;
            n = q.ext[i + 1];
        } return n; };
        const capAtPol = (q: any, y: any) => { let c = q.caps[0]; for (const x of q.caps) {
            if (x.year > y)
                break;
            c = x;
        } return c; };
        // 现在的国名沿用现在地图上的国名——但只在政体相同时；推演的终局政体不同（如游牧部落成了酋邦）就按文化库里该政体的称号重新组名
        const shortAt = (p: number, y: number) => (datedName(PPol[p].names, y) || PPol[p].names[0])[1];
        const nameAt = (p: number, y: number) => {
            const q = PPol[p];
            y = Math.max(y, q.born);
            const short = shortAt(p, y);
            if (q.rebelName && (q.rebelUntil === undefined || y < q.rebelUntil)) return q.rebelName;
            const subject = vasAt(q, y);
            const term = subject && G.AdminSys.subjectAt(q, y);
            if (term?.protectorate) return G.AdminSys.frontierName(short, term);
            const c = capAtPol(q, y);
            const fm = formOf(q, nAt(q, y), stageAtPol(c.r, y), subject, y), T = titlesAt(q, y);
            if (regimeOf(q, y) === 'republic') return short + T.republic;
            if (fm === 'kingdom' && T.duchy && !kingAt(q, y)) return short + T.duchy;
            if (fm === 'empire' && T.nomadEmpire && nomadAt(q, y)) return short + T.nomadEmpire;
            return short + T[fm];
        };
        // 防同名自替代守卫：
        // - 对国号国（state）、部落易主、起义推翻、共和改建及分裂/自立，交接时刻完整国名绝对不得与父政权同名；
        // - 对以地名为国名的文化（house）在同文化篡权/改朝换代时，保留地名国名，并由换色 + 新执政王朝家族名区分。
        for (const id of orderPol) {
            const q = PPol[id];
            if (!q.parents || !q.parents.length || !q.names || !q.names.length)
                continue;
            const pa = q.parents.find((x: { kind: string; id: number }) => (x.kind === 'dynasty' || x.kind === 'split' || x.kind === 'secede') && PPol[x.id]);
            if (!pa)
                continue;
            const A = PPol[pa.id];
            const checkYear = q.rebelUntil !== undefined && q.rebelUntil !== null ? q.rebelUntil : q.born;
            const prevYear = Math.max(A.born, Math.min(A.died === null ? checkYear - 1 : A.died, checkYear - 1));
            const oldFull = nameAt(pa.id, prevYear);
            if (nameAt(id, checkYear) !== oldFull)
                continue;
            const oldCiv = rulingCultureAtPol(A, prevYear), newCiv = rulingCultureAtPol(q, checkYear);
            const keepHousePlace = pa.kind === 'dynasty' && q.bornWhy !== 'tribe' && !looseAt(q, checkYear) && !looseAt(A, prevYear) && q.outcome !== 'overthrow'
                && constitutionalRegime(q, checkYear) !== 'republic' && succOf(oldCiv) === 'house' && succOf(newCiv) === 'house' && libKeyOf(oldCiv) === libKeyOf(newCiv);
            if (keepHousePlace)
                continue;
            const civ = newCiv, lib = libOf(civOr(civ, q.caps[0] && q.caps[0].r));
            let fixed: string | null = null;
            for (let tries = 0; tries < 10; tries++) {
                const cand = drawRulingName(lib, 'state', used, rndName);
                if (!cand || cand === q.names[0][1])
                    continue;
                const prevEntry = q.names[0];
                q.names[0] = [prevEntry[0], cand, bareOf(cand)];
                if (nameAt(id, checkYear) !== oldFull) {
                    fixed = cand;
                    break;
                }
                q.names[0] = prevEntry;
            }
            if (!fixed) {
                const base = q.names[0][2] || q.names[0][1];
                for (const pfx of ['新', '后', '大', '续', '二世']) {
                    const cand = pfx === '二世' ? base + '二世' : pfx + base;
                    if (cand !== q.names[0][1] && !used.has(cand)) {
                        used.add(cand);
                        q.names[0] = [q.names[0][0], cand, base];
                        fixed = cand;
                        break;
                    }
                }
            }
            if (fixed) {
                q.short = q.names[q.names.length - 1][1];
                q.bare = q.names[q.names.length - 1][2];
            }
        }
        const cityNamePol = (i: any) => i >= 0 && CPol.cities[i] ? G.HistoryCities.reference(i) : '';
        const own0 = new Map();
        for (let i = 0; i < log.length; i += 3) {
            const r = log[i];
            if (!own0.has(r))
                own0.set(r, []);
            own0.get(r).push(log[i + 1], log[i + 2]);
        }
        const owner0 = (r: any, y: any) => { const L = own0.get(r); let o = -1; if (L)
            for (let i = 0; i < L.length; i += 2)
                if (L[i] <= y)
                    o = L[i + 1]; return o; };
        const relName = (f: any) => RELS[f] ? RELS[f].name : '本教';
        const big = (p: any) => PPol[p].peakN >= NAMEBIG;
