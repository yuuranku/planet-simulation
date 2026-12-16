        // ---------- 君主世系与政府组织：人名、王朝（家族）、称谓、庙号或序数、官制，均取自文化库 ----------
        {
            const CE = G.CultureExt, rndR = mulberry32Pol((h.seed | 0) + 5353), regCount = new Map(), firstOf = new Map();
            // 王国与帝国怎样治理（参考 CK3）：
            //  · 行政制有两条路——官僚传统的国家（华夏、朝鲜、古典拉丁族系）设郡县、行省以后一直行行政制，封建时代也不变；
            //    任何文化的帝国，只要称帝已久（80 年以上）、建了省、疆土成过气候，也会把分封收回、改行官僚治理，日后缩小也不改；
            //  · 氏族制：王族与各支宗亲分领土地，靠血缘与家族声望维系——伊朗、阿拉伯、草原、凯尔特、芬乌、极北各族的王国，
            //    以及入主农耕之地两百年内的游牧征服者；
            //  · 其余国家进入封建时代后行封建制，此前仍按文化风格（官僚 → 行政制，其余 → 封建制）。
            const CLAN_FAM = new Set(['persian', 'arabic', 'steppe', 'celtic', 'finnic', 'arctic']);
            const empSince = (q: any, y: any) => { const L = q.emp; if (!L)
                return null; for (let i = 0; i < L.length; i += 2)
                if (y >= L[i] && (L[i + 1] === null || L[i + 1] === undefined || y < L[i + 1]))
                    return L[i]; return null; };
            const adminRoad = (q: any, y: any, cs: any, fm: any) => {
                const emp = fm === 'empire', lib = dynastyLibAt(q, y);
                if (!lib || rulingCultureAtPol(q, y) === -1)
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
            const modernRoad = (q: any, y: any, cs: any, fm: any) => {
                const lib = dynastyLibAt(q, y);
                if (!lib || rulingCultureAtPol(q, y) === -1)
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
            const govKey = (q: any, y: any) => {
                if (q.rtype && y >= q.rebelSince && (q.rebelUntil === undefined || y < q.rebelUntil))
                    return 'rebel';
                if (looseAt(q, y) === 'tribal' || looseAt(q, y) === 'primitive')
                    return 'chief';
                if (q.theo !== undefined && y >= q.theo)
                    return 'theo';
                if (q.republic)
                    return 'republic';
                if (nomadAt(q, y))
                    return stageAtPol(capAtPol(q, y).r, y) >= 3 ? 'nomad' : 'chief';
                const c = capAtPol(q, y), cs = stageAtPol(c.r, y), fm = formOf(q, nAt(q, y), cs, vasAt(q, y), y);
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
            for (const q of PPol) {
                q.rulers = [];
                q.gov = [];
                if (!CE || !q.houses.length)
                    continue;
                buildDynastyRulers(q, { CE, warAt, terms:peoples.terms(q.id), libAt: dynastyLibAt, rnd: rndR, polities: PPol, end: q.died === null ? E : q.died, govKey, governmentStyle: (p: any, y: any, X: any) => p.settled !== undefined && y >= p.settled ? polStyle(p) : X.gov.style, formAt: (p: any, y: any) => formOf(p, nAt(p, y), stageAtPol(capAtPol(p, y).r, y), vasAt(p, y), y), religions: RELS, regCount, firstOf });
            }
        }
