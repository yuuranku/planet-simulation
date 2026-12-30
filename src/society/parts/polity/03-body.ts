declare const h: any;
declare const RPol: any;
declare const D: any;
declare const CPol: any;
declare const opt: any;
        const { NN, E, Y } = D, nR = RPol.nR, rndPol = mulberry32Pol((h.seed | 0) + 7777);
        const geoPol: GeoWorldData | null = opt.geo?.geoV >= 2 ? opt.geo : null;
        const geoSummaryPol = geoPol?.regionSummary ?? null;
        const geoClimatePol = geoPol && geoSummaryPol ? HistoryClimate.create(geoPol, geoSummaryPol, RPol, opt.fullTerrain.Hy, h.W, h.H) : null;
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
        // 历史后段才把国家数量沿一条平滑曲线引向目标（含松散政体），手段都是史书里有的事：
        // 撤藩、联姻承袭、归并、渡海兼并、吞并部落；国家太少时大国分裂——见 convergeStep
        const FREE_CAP = Math.max(Math.round(totalLimit * 2.5), totalLimit + 40);
        let curY = 0, convStart = Infinity, convFrom = -1;
        // 预留末段消化已经发生的战争和归并，不在最后一个十年把差额一次结清。
        const convCurve = (from:number,goal:number,y:number)=>{
            const t=clampPol((y-convStart)/Math.max(TICK,(E-convStart)*.94),0,1);
            const progress = t * t * (3 - 2 * t);
            // 数量悬殊时先由众多小邦分散合并，后期越接近目标越缓。
            return from > goal && goal > 0 ? from * Math.pow(goal / from, progress) :
                from + (goal - from) * progress;
        };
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
        const settleCivOf = (r: number, own: number) => { const c = cult[r]; return civilized(c) && typeOfCult(c) !== 'pastoral' ? c : own; };
        const rndN = mulberry32Pol((h.seed | 0) + 9191); // 独立随机流：建国时的游牧倾向
        const rndSuccession = mulberry32Pol((h.seed | 0) + 60617), rndX = mulberry32Pol((h.seed | 0) + 70717);
        // 每十年一次的权力交接风险。随本朝存续年数相对该物种王朝周期的进程上升；短命种族更急促，长寿种族更从容。
        function successionShock(dynAge: number, sinceCrisis: number, cycle: number, elective: boolean, loose: boolean) {
            const ref = Math.max(40, cycle);
            const phase = dynAge / ref;
            const calm = Math.min(1, sinceCrisis / (ref * 0.65));
            const exposure = Math.min(1.4, phase * 0.78 + calm * 0.32);
            const risk = (0.016 + 0.096 * exposure) * (loose ? 0.62 : elective ? 0.42 : 1);
            if (rndSuccession() >= risk)
                return 0;
            return 0.42 + 0.46 * rndSuccession() + Math.min(0.18, Math.max(0, phase - 0.8) * 0.22);
        }
        const economyPrior = 0.65 + 1.4 * nomadShare;
        const loosePopulation = 3000; // 林地部落在没有城邑和草场时仍能维持联盟的最低总人口
        const forestCommunity = (r: number) => RPol.woodland[r] * (1 - 0.3 * Math.min(1, RPol.riverCells[r] * 4));
        // A herding confederation depends on both people and the land they range over.
        function frontierGovernment(regions: readonly number[], stages: ArrayLike<number>) {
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
        const nomadAt = (q: { nomad?: boolean; settled?: number }, y: number) => !!q.nomad && (q.settled === undefined || y < q.settled);
        const livelihoodAtPol = (q: typeof PPol[number], y: number) => {
            if (nomadAt(q, y)) return 'pastoral';
            const origin = typeOfCult(rulingCultureAtPol(q, y));
            return origin === 'pastoral' ? 'agrarian' : origin;
        };
        // 松散政体（部落联盟、游牧部族、落后诸部）：looseUntil 起出现城邑、诸部归一，成为有都城的国家（同一政权，国统延续）
        const looseAt = (q: any, y: any) => q.loose && !(q.looseUntil !== undefined && q.looseUntil !== null && (y === undefined || y >= q.looseUntil)) ? q.loose : null;
        // 与终局地图显示（looseKind）一致的游牧/部落空间判断：涵盖 looseAt、游牧汗国 nomadAt 与未筑城前文明部族
        const steppeOrLooseAt = (q: typeof PPol[number], y: number) => !!looseAt(q, y) || (!q.rebel && !q.republic && q.theo === undefined && (nomadAt(q, y) || (stageAtPol(q.cap, y) <= 2 && bigCity(q.cap, y) < 0)));
        const pastureFit = (r: number) => clampPol((RPol.pasture[r] - 0.12) / 0.43, 0.3, 1);
        // 草原：适合放牧的区块。前近代的农耕国家难以实控草原——深入草原补给难、牧民随畜迁徙不服编户，多以羁縻、册封为藩属；火器与常备军普及后才能直辖
        const isSteppe = (r: number) => RPol.pasture[r] >= 0.45;
        const civOfNew = (r: number) => cult[r]; // 本地建国只承认当年实际形成的文明；无文明居民保持无主部族。
        // 认同一种文化和以该文化开国是两项独立资格。立国、叛离与王朝更替共用同一判断。
        const civilized = (c: number) => {
            const lib = cultureDefPol(c);
            return !!lib && lib.social?.canFound !== false;
        };
        const styleCache = new Map<any, any>(); // 文化库的政府组织风格：官僚 / 封建 / 部族 / 商贸 / 神庙
        const succCache = new Map<number, string>(); // 改朝换代的方式：house 国号不变、只换王朝（西方：安茹 → 金雀花 → 都铎；拜占庭历代王朝）；state 新朝换国号（汉 → 唐）
        function succOf(cu: number) { if (succCache.has(cu))
            return succCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const s = lib && G.CultureExt ? (G.CultureExt.ext(lib).succession || 'state') : 'state'; succCache.set(cu, s); return s; }
        function styleOf(cu: number) { if (styleCache.has(cu))
            return styleCache.get(cu); const lib = cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu].libObj : null; const st = lib && G.CultureExt ? G.CultureExt.ext(lib).gov.style : 'feudal'; styleCache.set(cu, st); return st; }
        const typeOfCult = (cu: number) => cu >= 0 ? D.civType[cu] : cu <= -2 ? D.ancient[-2 - cu].type : 'tribal';
        const polStyle = (q: typeof PPol[number]) => q.charter.style;
        let wsum = 0;
        for (let r = 1; r <= nR; r++)
            wsum += RPol.weight[r];
        const wmean = wsum / nR || 1;
        // 城市（含古城）按区块
        const cityIn: number[][] = Array.from({ length: nR + 1 }, () => []);
        CPol.cities.forEach((c: { r: number; fort?: boolean }, i: number) => { if (c.r && !c.fort)
            cityIn[c.r].push(i); });
        const nT = CPol.popN, popAtPol = (i: number, y: number) => { if (nT <= 1) return CPol.pop[i * nT] || 0; const t = y / CPol.popStep, j = Math.max(0, Math.min(nT - 2, Math.floor(t))), f = Math.max(0, Math.min(1, t - j)); return CPol.pop[i * nT + j] * (1 - f) + CPol.pop[i * nT + j + 1] * f; };
        const alivePol = (c: { founded: number; ruined?: number }, y: number) => y >= c.founded && !(c.ruined && y >= c.ruined);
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
        let routesAtSea = G.HumanEconomy.harborRoutes(h, CPol, opt.admin.sea, geoPol, D, opt.yearDays, geoClimatePol);
        const administration = G.HistoryAdministration.create({
            h, R: RPol, D, C: CPol, routes: routesAtSea,
            admin: { ...opt.admin, response: opt.admin.response * geographicScale },
            workEdgeSpeed: worksSim?.enabled ? worksSim.edgeSpeed : null
        });
        function refreshRoutesPol() {
            CPol.lanes = G.HistoryCities.shipping(h, D, CPol.cities, RPol, colonialAge, geoPol, opt.yearDays);
            routesAtSea = G.HumanEconomy.harborRoutes(h, CPol, opt.admin.sea, geoPol, D, opt.yearDays, geoClimatePol);
            administration.setRoutes(routesAtSea);
        }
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
        const neighbors = (r: number, fn: (b: number, edge: typeof RPol.edges[number]) => void) => { for (let k = RPol.off[r]; k < RPol.off[r + 1]; k++)
            fn(RPol.nbr[k], RPol.edges[RPol.eid[k]]); };
        // 严酷荒漠与极寒冻原度 harsh（0 宜居农牧 … 1 无水大漠/严寒冰原）：大河冲积谷地（尼罗河、两河等）受水源滋养，免受荒漠治理惩罚。
        const harsh = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            const riverRelief = RPol.river[r] >= 3 ? 0.8 : Math.min(0.65, (RPol.riverCells[r] || 0) * 3.5);
            const irrRelief = geoSummaryPol ? Math.min(0.75, (geoSummaryPol.irrigationRel[r] || 0) * 1.4) : 0;
            const farmRelief = clampPol((RPol.pot[r] - 0.22) / 0.35, 0, 0.75);
            const wells = geoSummaryPol ? clampPol(geoSummaryPol.gwWellAccess[r], 0, 1) : 0;
            const oasisShield = Math.max(riverRelief, irrRelief, wells * .75, farmRelief);
            const ws = geoSummaryPol ? clampPol((geoSummaryPol.waterSpacingKm[r] - 45) / 110, 0, 1) : 0;
            const aridBase = clampPol(RPol.arid[r] * 0.85 + RPol.semiArid[r] * 0.25 + ws * 0.45, 0, 1);
            // 寒区看越冬牧草和农作潜力。河水能补旱，无法单独延长生长季。
            const winter = geoSummaryPol ? geoSummaryPol.winterForage[r] : RPol.pasture[r];
            const coldBase = clampPol((1 - RPol.T[r]) / 9, 0, 1);
            const winterShield = Math.max(farmRelief, Math.min(.6, winter * .85));
            harsh[r] = Math.max(aridBase * (1 - oasisShield), coldBase * (1 - winterShield));
        }
        // 湿热热带密林与纵谷山林治理摩擦 jungle（0 温带/开阔平原 … 1 湿热密林与多雨山脊）：
        // 反映雨季泥泞、热带瘴疠与密林山脊对跨流域集权直辖的天然阻隔；开阔大河冲积平原核心享有水运减免。
        const jungle = new Float64Array(nR + 1);
        for (let r = 1; r <= nR; r++) {
            const tropHeat = clampPol((RPol.T[r] - 19.5) / 6.5, 0, 1);
            const tropRain = clampPol((RPol.Pr[r] - 1250) / 1100, 0, 1);
            const wood = RPol.woodland[r] || 0;
            const hillFactor = clampPol((RPol.slope[r] || 0) * 18 + (RPol.eN[r] || 0) * 1.4, 0, 1);
            const riverPlainShield = RPol.river[r] >= 4 && (RPol.slope[r] || 0) < 0.014 && wood < 0.22
                ? 0.55
                : (RPol.river[r] >= 3 && (RPol.slope[r] || 0) < 0.016 && wood < 0.25 ? 0.35 : 0);
            jungle[r] = clampPol(tropHeat * tropRain * (0.38 + 0.72 * wood + 0.45 * hillFactor) * (1 - riverPlainShield), 0, 1);
        }
        // 地形与环境治理难度 rug（0 宜居平原 … 1 崇山峻岭或绝漠极寒）：避免低平荒漠被误判为易统大平原；
        // 湿热密林摩擦通过独立的 jungle[] 直接作用于行政、军事与附庸，不挤占全图 rug 百分位，以免压低寒带/荒漠的相对难度。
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
                raw[r] = (RPol.slope[r] || 0) * 20 + (n0 ? s0 / n0 : 0) + harsh[r] * 3.2;
                if (RPol.weight[r] > 0)
                    ord.push(r);
            }
            ord.sort((a: number, b: number) => raw[a] - raw[b] || a - b);
            ord.forEach((r: number, i: number) => rug[r] = ord.length > 1 ? i / (ord.length - 1) : 0.5);
            for (let r = 1; r <= nR; r++)
                if (!(RPol.weight[r] > 0))
                    rug[r] = 0.5;
        }
