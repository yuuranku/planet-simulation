        // ---------- 城市人口归入人口账本（在殖民地城市定下建城年份之后）：城市只是所在区块人口里住在城里的那一部分 ----------
        // 城市化的高低（发展阶段、首都、破城后的萧条、古城盛衰）沿用城市推演给出的城乡比；人口多寡则一律读区块的户口——
        // 区块遭兵燹、饥荒、瘟疫而减员，城里的人也随之减少；太平年间区块人口滋长，城市也跟着长大。终点就是现在地图上的城市人口。
        {
            const humanAt = (y: any) => { const j = pIdx(y); return (r: any) => popRec[r * nTp + j]; };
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
        // 大瘟疫的死者：在人口账本上结算后补记进编年史，并记下受害最重的国家（单国编年里看得到）
        for (const e of CPol.events) {
            if (e.kind !== 'plague' || e.plague === undefined)
                continue;
            const pl = plagueList[e.plague];
            if (!pl || !pl.dead)
                continue;
            let world = 0;
            const j = pIdx(Math.max(0, pl.year - PSTEP));
            for (let r = 1; r <= nR; r++)
                world += popRec[r * nTp + j];
            e.text = e.text.replace('城市人口锐减', `死者约 ${fmtHeadPol(pl.dead)}，约占当时世上人口的 ${Math.max(1, Math.round(pl.dead / Math.max(1, world) * 100))}%`);
            e.major = true;
            e.dead = Math.round(pl.dead);
            e.kids = [...pl.kids].filter(([, n]: any) => n >= 0.1 * pl.dead || n >= 2e5).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8).map(([p]: any) => p);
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
            const dpa = q.parents.find((x: any) => x.kind === 'dynasty'), keepDyn = !dpa || !!q.republic || (!q.newRealm && succOf(rulingCultureAtPol(PPol[dpa.id], Math.min(q.born, PPol[dpa.id].died === null ? q.born : PPol[dpa.id].died))) === 'house');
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
                if (settled && tp === 'pastoral' && q.leftSteppe) {
                    const nom = (lib.t || {}).nomadic || [], khan = (v: any) => !v || /汗|兀鲁思/.test(v) || nom.includes(v);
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
                const nm = PPol[X.fromState].short + (RANKW[X.stage] || '郡');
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
        const regimeOf = (q: any, y: any) => { const n = nAt(q, y), cs = stageAtPol(capAtPol(q, y).r, y); {
            const lo = looseAt(q, y);
            if (lo === 'tribal' || lo === 'primitive')
                return lo;
        } if (q.theo !== undefined && y >= q.theo)
            return 'theo'; if (q.republic)
            return 'republic'; if (nomadAt(q, y))
            return 'nomad'; if (vasAt(q, y) && cs >= 3)
            return 'vassal'; const e = empAtPol(q, y); if (!e && n <= 2 && cs <= 3)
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
        const REGW: any = { monarchy: '君主制', feudal: '封建', central: '集权', clan: '氏族', nomad: '游牧', theo: '神权' };
        const formLabelOf = (q: any, y: any) => {
            const g = regimeOf(q, y);
            if (empAtPol(q, y))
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
        const vasAt = (q: any, y: any) => { let l = -1; for (let i = 0; i < q.vas.length; i += 2) {
            if (q.vas[i] > y)
                break;
            l = q.vas[i + 1];
        } return l >= 0; };
        const nAt = (q: any, y: any) => { let n = q.ext.length ? q.ext[1] : 1; for (let i = 0; i < q.ext.length; i += 2) {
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
        const shortAt = (p: any, y: any) => (datedName(PPol[p].names, y) || PPol[p].names[0])[1];
        const nameAt = (p: any, y: any) => { const q = PPol[p], short = shortAt(p, y); if (q.rebelName && (q.rebelUntil === undefined || y < q.rebelUntil))
            return q.rebelName; const c = capAtPol(q, y); const fm = formOf(q, nAt(q, y), stageAtPol(c.r, y), vasAt(q, y), y), T = titlesAt(q, y); if (q.republic)
            return short + T.republic; if (fm === 'kingdom' && T.duchy && !kingAt(q, y))
            return short + T.duchy; if (fm === 'empire' && T.nomadEmpire && nomadAt(q, y))
            return short + T.nomadEmpire; return short + T[fm]; };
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
