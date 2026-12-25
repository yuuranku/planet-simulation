declare const h: any;
declare const RPol: any;
declare const D: any;
declare const CPol: any;
declare const opt: any;
        const { NN, E, Y } = D, nR = RPol.nR, rndPol = mulberry32Pol((h.seed | 0) + 7777);
        const v2 = h.histV >= 2, ERA_T = v2 ? ERA2 : ERA;
        const eraOfPolRun = (cs: number) => ERA_T[cs <= 2 ? 4 : Math.min(8, cs)];
        const scale = clampPol(nR / 1400, 0.6, 3);
        const targetCountries = opt.targetCountries;
        if (!Number.isInteger(targetCountries) || targetCountries < 1)
            throw new Error('国家数量目标无效');
        // 游牧、部落与落后政体占多少土地不再由问卷指定：草原、边疆（人烟稀少、交通不便、土地贫瘠）与到现在仍停在部落阶段的地方，由地理决定
        let inhabitableRegions = 0, inhabitedArea = 0, looseRegions = 0;
        for (let r = 1; r <= nR; r++)
            if (RPol.weight[r] > 0) {
                inhabitableRegions++;
                if (RPol.pasture[r] >= 0.45 || RPol.frontier[r] >= 0.5 || D.finalStage[r] <= 2 || RPol.civ[r] < 0 || D.civArr[r] > E)
                    looseRegions++;
            }
        const looseShare = inhabitableRegions ? looseRegions / inhabitableRegions : 0;
        // 第 22 题：国家总数（targetCountries，含松散政体）里游牧、部落与落后政体所占的比例；它们的土地份额大致同此
        const nomadShare = clampPol(Number.isFinite(opt.nomadShare) ? opt.nomadShare : 0.25, 0, 0.6);
        const targetTribal = clampPol(Number.isFinite(opt.targetTribal) ? opt.targetTribal : nomadShare, 0.03, 0.6);
        for (let i = 0; i < h.N; i++)
            if (RPol.regionOf[i] > 0 && h.weight[i] > 0)
                inhabitedArea += h.area[Math.floor(i / h.W)];
        const solidCountries = Math.max(1, targetCountries * (1 - nomadShare)); // 其中成形的定居国家
        const regionsPerCountry = inhabitableRegions * (1 - targetTribal) / solidCountries;
        const geographicScale = clampPol(Math.sqrt(inhabitedArea * (1 - targetTribal) / solidCountries / 1200000), 0.8, 2.5);
        // 目标是近似数量；每个世界从较窄范围中确定稳定的规模，历史继续自然演化。
        const countryVariation = Math.min(8, Math.floor(targetCountries / 10));
        const totalLimit = Math.max(1, targetCountries + Math.floor(mulberry32Pol((h.seed | 0) + 48107)() * (countryVariation + 1)));
        // 历史推演本身不按国家数量设限：城邦林立、诸侯割据、部落联盟此起彼伏都顺其自然（FREE_CAP 只是运算上的安全上限，正常推演碰不到）。
        // 只有最后的“收束期”（约末尾一成多的年代）才把国家数量沿一条平滑曲线引向目标（含松散政体），手段都是史书里有的事：
        // 撤藩、联姻承袭、归并、渡海兼并、吞并部落；国家太少时大国分裂——见 convergeStep
        const FREE_CAP = Math.max(Math.round(totalLimit * 2.5), totalLimit + 40);
        let curY = 0, convStart = Infinity, convFrom = -1;
        const convCurve = (from: number, goal: number, y: number) => { const t = clampPol((y - convStart) / Math.max(TICK, E - convStart), 0, 1), u = t * t * (3 - 2 * t); return from + (goal - from) * u; };
        // 国家总数（含松散政体）向所选数量收拢：两本账——成形的国家向“总数减去松散政体”收拢，松散政体向第 22 题的份额收拢。
        // 地理上结不成那么多松散政体时（草原、边疆不够），差额由成形的国家补上，总数仍是所选的数量
        let fadedFrom = -1, fadedLive = 0;
        const fadedGoalAt = (y: number) => y < convStart || fadedFrom < 0 ? Infinity : convCurve(fadedFrom, fadedGoal, y);
        const targetAt = (y: number) => y < convStart || convFrom < 0 ? FREE_CAP : convCurve(convFrom, totalLimit - Math.min(fadedGoal, fadedLive), y);
        const center = RPol.center;
        // 区块中心的三维单位向量：两点间距离用弦长近似（比格距函数快得多）
        const UX = new Float64Array(nR + 1), UY = new Float64Array(nR + 1), UZPol = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            const lon = RPol.cx[r] / (2 * h.W) * 2 * Math.PI, lat = (0.5 - RPol.cy[r] / (2 * h.H)) * Math.PI;
            UX[r] = Math.cos(lat) * Math.cos(lon);
            UY[r] = Math.cos(lat) * Math.sin(lon);
            UZPol[r] = Math.sin(lat);
        }
        const kmBetween = (a: number, b: number) => { const dx = UX[a] - UX[b], dy = UY[a] - UY[b], dz = UZPol[a] - UZPol[b]; return Math.sqrt(dx * dx + dy * dy + dz * dz) * h.R; };
        const stageAtPol = (r: number, y: number) => { let s = 0; for (let k = 1; k <= 8; k++)
            if (Y[k * NN + r] <= y)
                s = k;
            else
                break; return s; };
        const cultAt = (r: number, y: number) => { const a = D.ancientOf[r]; if (a >= 0 && y < D.ancientEnd[r])
            return -2 - a; if (RPol.civ[r] >= 0 && y >= D.civArr[r])
            return RPol.civ[r]; return -1; };
        // 游牧部族主要迁入适合放牧的草原；进入农耕区、荒漠绿洲的多是统治者而非整个部族，那里的人多半保持原有文明
        // 定居后沿用的文明：优先所在地的农耕文明（原住民的称号与官制），都没有才沿用本族
        const settleCivOf = (r: number, own: any) => { const c = cult[r]; return c !== -1 && c !== undefined && typeOfCult(c) !== 'pastoral' ? c : own; };
        const rndN = mulberry32Pol((h.seed | 0) + 9191); // 独立随机流：建国时的游牧倾向
        // 王朝周期：每个王朝（新朝或新家族）自有一个“天命”长度，过半以后弊政丛生、凝聚力日衰。
        // 中位约 165 年，十之八九在 80–300 年之间，极少超过四百年（秦 15 年、隋 37 年，唐 289 年、明 276 年；卡佩 341 年、瓦卢瓦 261 年）。
        const rndMandate = mulberry32Pol((h.seed | 0) + 60607), rndX = mulberry32Pol((h.seed | 0) + 70717); // rndX：飞地与小岛
        const drawMandate = () => { const u = Math.max(1e-9, rndMandate()), v = rndMandate(), g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); return clampPol(165 * Math.exp(0.42 * g), 45, 430); };
        const dynWear = (q: { mandate?: number }, age: number) => { const M = q.mandate || 165, x = (age - 0.5 * M) / (0.5 * M); return x > 0 ? 0.2 * x : 0; }; // 过了天命的一半，每十年的损耗线性增大；到天命之年约每十年 -0.2
        const economyPrior = 0.65 + 1.4 * nomadShare;
        const forestCommunity = (r: number) => RPol.woodland[r] * (1 - 0.3 * Math.min(1, RPol.riverCells[r] * 4));
        // A herding confederation depends on both people and the land they range over.
        function frontierGovernment(regions: any, stages: any) {
            let population = 0, land = 0, populatedPasture = 0, grazingLand = 0, forestLand = 0, stage = 0;
            for (const r of regions) {
                const w = RPol.weight[r], a = RPol.area[r];
                population += w;
                land += a;
                populatedPasture += w * RPol.pasture[r];
                grazingLand += a * RPol.pasture[r];
                forestLand += a * forestCommunity(r);
                stage = Math.max(stage, stages[r]);
            }
            const pasture = 0.55 * grazingLand / land + 0.45 * (population ? populatedPasture / population : grazingLand / land);
            return pasture >= 0.43 ? 'nomadic' : forestLand / land > 0.45 || stage >= 2 ? 'tribal' : 'primitive';
        }
        const pastureFit0 = (r: number) => clampPol((RPol.pasture[r] - 0.3) / 0.5, 0, 1);
        const nomadAt = (q: any, y: any) => !!q.nomad && !(q.settled !== undefined && (y === undefined || y >= q.settled));
        // 松散政体（部落联盟、游牧部族、落后诸部）：looseUntil 起出现城邑、诸部归一，成为有都城的国家（同一政权，国统延续）
        const looseAt = (q: any, y: any) => q.loose && !(q.looseUntil !== undefined && q.looseUntil !== null && (y === undefined || y >= q.looseUntil)) ? q.loose : null;
        const pastureFit = (r: number) => clampPol((RPol.pasture[r] - 0.12) / 0.43, 0.3, 1);
        // 草原：适合放牧的区块。前近代的农耕国家难以实控草原——深入草原补给难、牧民随畜迁徙不服编户，多以羁縻、册封为藩属；火器与常备军普及后才能直辖
        const isSteppe = (r: number) => RPol.pasture[r] >= 0.45;
        const civOfNew = (r: number) => cult[r]; // 本地建国只承认当年实际形成的文明；无文明居民保持无主部族。
        const civilized = (c: number) => Number.isInteger(c) && (c >= 0 ? !!h.civLib[c] : c <= -2 && !!D.ancient[-2 - c]?.libObj);
        const styleCache = new Map<any, any>(); // 文化库的政府组织风格：官僚 / 封建 / 部族 / 商贸 / 神庙
        const succCache = new Map<any, any>(); // 改朝换代的方式：house 国号不变、只换王朝（西方：安茹 → 金雀花 → 都铎；拜占庭历代王朝）；state 新朝换国号（汉 → 唐）
        function succOf(cu: number) { if (succCache.has(cu))
            return succCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const s = lib && G.CultureExt ? (G.CultureExt.ext(lib).succession || 'state') : 'state'; succCache.set(cu, s); return s; }
        function styleOf(cu: number) { if (styleCache.has(cu))
            return styleCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const st = lib && G.CultureExt ? G.CultureExt.ext(lib).gov.style : 'feudal'; styleCache.set(cu, st); return st; }
        const typeOfCult = (cu: number) => cu >= 0 ? D.civType[cu] : cu <= -2 ? D.ancient[-2 - cu].type : 'tribal';
        // 政权的统治方式看它统治的土地，不看出身：游牧部族入主农耕之地定居后，沿用当地的官制，没有可依的就行封建（匈牙利人、北魏、沙陀诸朝）
        const polStyle = (q: any) => { if (q.settled === undefined || typeOfCult(q.civ) !== 'pastoral')
            return styleOf(q.civ); const s = q.settledCiv; return s !== undefined && s !== -1 && typeOfCult(s) !== 'pastoral' ? styleOf(s) : 'feudal'; };
        let wsum = 0;
        for (let r = 1; r <= nR; r++)
            wsum += RPol.weight[r];
        const wmean = wsum / nR || 1;
        // 城市（含古城）按区块
        const cityIn: any[] = Array.from({ length: nR + 1 }, () => []);
        CPol.cities.forEach((c: any, i: number) => { if (c.r && !c.fort)
            cityIn[c.r].push(i); });
        const nT = CPol.popN, popAtPol = (i: number, y: number) => { if (nT <= 1) return CPol.pop[i * nT] || 0; const t = y / CPol.popStep, j = Math.max(0, Math.min(nT - 2, Math.floor(t))), f = Math.max(0, Math.min(1, t - j)); return CPol.pop[i * nT + j] * (1 - f) + CPol.pop[i * nT + j + 1] * f; };
        const alivePol = (c: any, y: number) => y >= c.founded && !(c.ruined && y >= c.ruined);
        const bigCity = (r: number, y: number) => { let b = -1, bp = 0; for (const i of cityIn[r]) {
            const c = CPol.cities[i];
            if (!alivePol(c, y))
                continue;
            const p = popAtPol(i, y);
            if (p > bp) {
                bp = p;
                b = i;
            }
        } return b; };
        // 保留完整档案和 ID 顺序。轮内新建政权立即加入，死亡仍由各处原有条件判断。
        let currentPolities: typeof PPol = [];
        const PPol: any[] = []; // 政权（前置声明供重大工程因果核绑定）
        const worksSim = G.HistoryWorksSim ? G.HistoryWorksSim.create({ h, R: RPol, D, C: CPol, P: PPol, opt }) : null;
        const administration = G.HistoryAdministration.create({ h, R: RPol, D, C: CPol, admin: Object.assign({}, opt.admin, { response: opt.admin.response * geographicScale }), workEdgeSpeed: worksSim && worksSim.enabled ? worksSim.edgeSpeed : null });
        const routesAtSea=G.HumanEconomy.harborRoutes(h,CPol,opt.admin.sea);
        const tradingPorts=G.HistoryAdministration.tradingPorts(h,CPol);
        let terminalCityPopulation: any = null;
        const seatPopulation = (i: number, y: number) => y === E && terminalCityPopulation ? terminalCityPopulation[CPol.cities[i].idx] || 0 : popAtPol(i, y);
        const seatCity = (r: number, y: number) => administration.city(r, y, seatPopulation), seatRegion = (regs: any, y: number, preferred: number = -1) => administration.seat(regs, y, seatPopulation, preferred);
        const regionPop = (r: number, y: number) => { let s = 0; for (const i of cityIn[r])
            if (alivePol(CPol.cities[i], y))
                s += popAtPol(i, y); return s; };
        const eSea = new Uint8Array(RPol.nbr.length), eRough = new Float32Array(RPol.nbr.length);
        for (let k = 0; k < RPol.nbr.length; k++) {
            const ed = RPol.edges[RPol.eid[k]];
            eSea[k] = ed.sea ? 1 : 0;
            eRough[k] = Math.min(4, ed.rough || 0);
        }
        const neighbors = (r: number, fn: any) => { for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++)
            fn(RPol.nbr[k], RPol.edges[RPol.eid[k]]); };
        // 地形起伏度 rug（0 平原 … 1 崇山峻岭）：区块内的坡度与出入的陆路有多崎岖，按全世界可居区块排位。
        // 平原上道路四通、无险可守，一国容易统一一方并向四周辐射；山地关隘林立、各据一谷，容易分裂、分封，小邦与附庸林立（神圣罗马帝国、山地诸邦）
        const rug = new Float64Array(nR + 1);
        {
            const raw = new Float64Array(nR + 1), ord = [];
            for (let r = 1; r <= nR; r++) {
                let s0 = 0, n0 = 0;
                for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++)
                    if (!eSea[k]) {
                        s0 += eRough[k];
                        n0++;
                    }
                raw[r] = (RPol.slope[r] || 0) * 20 + (n0 ? s0 / n0 : 0);
                if (RPol.weight[r] > 0)
                    ord.push(r);
            }
            ord.sort((a: number, b: number) => raw[a] - raw[b] || a - b);
            ord.forEach((r: number, i: number) => rug[r] = ord.length > 1 ? i / (ord.length - 1) : 0.5);
            for (let r = 1; r <= nR; r++)
                if (!(RPol.weight[r] > 0))
                    rug[r] = 0.5;
        }
