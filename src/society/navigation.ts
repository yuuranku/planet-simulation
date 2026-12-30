/* Shared road/ferry navigation and travel clock for map routes and historical lives. */
(function (G: any) {
    'use strict';
    // 按所选历史时代（文明纪元年份）决定船只技术、航程上限与风流抗性
    function maritimeEra(endYear: number, era: string | number, geoV = 1) {
        const y = Number.isFinite(endYear) && (geoV >= 2 || endYear > 0) ? endYear : (era === 'industrial' || era === 2 ? 4810 : 4650);
        if (y >= 4780 || (geoV < 2 && (era === 'industrial' || era === 2))) {
            return {
                tier: 4, key: 'steam', label: '近现代远洋汽轮', shipName: '蒸汽远洋轮船',
                speed: 22, daily: 22, maxKm: 9600, maxOceanHubKm: 13800, hubLimit: 28,
                curWeight: 0.22, windWeight: 0.11, calmPen: 0, stormPen: 0,
                openPenBase: 0, openCoastBand: 0, openDeepMul: 0.92,
                flowMin: 0.58, flowMax: 1.75, rejectAvgMul: 1.38,
                gyreSplit: false, hubCrossLand: true, hWeight: 0.52, maxIter: 420000,
                steam: true, desc: '动力远洋船抗风浪且无惧无风带，可跨洋直航全球枢纽港'
            };
        }
        if (y >= 4450) {
            return {
                tier: 3, key: 'sail', label: '大航海远洋帆航', shipName: '远洋盖伦帆船',
                speed: 12, daily: 18, maxKm: 5000, maxOceanHubKm: 6600, hubLimit: 20,
                curWeight: 0.62, windWeight: 0.50, calmPen: 0.42, stormPen: 0.045,
                openPenBase: 0.022, openCoastBand: 5, openDeepMul: 0.95,
                flowMin: 0.30, flowMax: 3.6, rejectAvgMul: 1.32,
                gyreSplit: true, hubCrossLand: true, hWeight: 0.32, maxIter: 320000,
                steam: false, desc: '顺信风、西风与洋流环流远渡大洋'
            };
        }
        if (y >= 3500) {
            return {
                tier: 2, key: 'medieval', label: '中世纪区域帆航', shipName: '中世纪商帆船',
                speed: 9, daily: 16, maxKm: 3100, maxOceanHubKm: 3400, hubLimit: 14,
                curWeight: 0.66, windWeight: 0.55, calmPen: 0.48, stormPen: 0.056,
                openPenBase: 0.042, openCoastBand: 4, openDeepMul: 0.98,
                flowMin: 0.30, flowMax: 3.9, rejectAvgMul: 1.26,
                gyreSplit: true, hubCrossLand: false, hWeight: 0.28, maxIter: 260000,
                steam: false, desc: '跨内海与区域季风航道，深海远洋仍受限'
            };
        }
        if (y >= 2500) {
            return {
                tier: 1, key: 'classical', label: '古典近海航运', shipName: '古典桨帆船',
                speed: 7, daily: 14, maxKm: 1900, maxOceanHubKm: 1850, hubLimit: 8,
                curWeight: 0.68, windWeight: 0.58, calmPen: 0.52, stormPen: 0.062,
                openPenBase: 0.065, openCoastBand: 3, openDeepMul: 1.04,
                flowMin: 0.32, flowMax: 4.1, rejectAvgMul: 1.22,
                gyreSplit: false, hubCrossLand: false, hWeight: 0.26, maxIter: 220000,
                steam: false, desc: '以近海、内海与季节性季风短航为主'
            };
        }
        return {
            tier: 0, key: 'bronze', label: '青铜近岸航运', shipName: '木桨帆艇',
            speed: 5, daily: 12, maxKm: 900, maxOceanHubKm: 0, hubLimit: 0,
            curWeight: 0.72, windWeight: 0.62, calmPen: 0.56, stormPen: 0.070,
            openPenBase: 0.095, openCoastBand: 2, openDeepMul: 1.15,
            flowMin: 0.34, flowMax: 4.4, rejectAvgMul: 1.18,
            gyreSplit: false, hubCrossLand: false, hWeight: 0.24, maxIter: 180000,
            steam: false, desc: '仅限近岸与岛链短程接驳'
        };
    }
    type RoutePoint = { x: number; y: number; city?: number };
    type Network = ReturnType<typeof buildNetwork>;
    type TravelConfig = { day: number; geoV?: number; endYear: number };
    interface TravelInfrastructure {
        railLinks?: readonly { year: number }[];
        works?: readonly { proto: string; segs: readonly unknown[] }[];
    }
    interface SailingDirection {
        r: number;
        id: number | null | undefined;
        factors: number[] | null;
        mask: number;
    }
    interface TransportEdge {
        cls: string;
        a: number;
        b: number;
        km: number;
        climb: number;
        descent: number;
        lengths: number[];
        up: number[];
        down: number[];
        seaFactorFwd: number;
        seaFactorRev: number;
        harbors?: unknown[];
        sailing?: (SailingDirection | null)[];
        record?: { segment?: object; workProto?: string };
    }
    const eraYears = [1, 2500, 3500, 4450, 4780];
    const ships = eraYears.map(year => maritimeEra(year, 'preindustrial'));
    // 当地已习得的技术决定船型。只有无区块历史的地图才使用年份分档。
    function unlocks(D: MaritimeTechnology, r: number): number[] {
        const stage = (n: number) => D.Y[n * D.NN + r] ?? Infinity;
        const idea = (i: number) => i < 0 ? Infinity : D.ideaA[i * D.NN + r] ?? Infinity;
        return [0, stage(5), stage(6), idea(D.NAV), Math.min(stage(8), idea(D.STEAM))];
    }
    function tierAt(D: MaritimeTechnology, r: number, year: number): number {
        if (!r) return 0;
        const dates = unlocks(D, r);
        for (let tier = 4; tier > 0; tier--) if (dates[tier] <= year) return tier;
        return 0;
    }
    const seaIndices = new WeakMap<GeoTransportData, Map<number, Map<number, number[]>>>();
    function seaArcs(t: GeoTransportData, from: number, to: number): readonly number[] {
        let index = seaIndices.get(t);
        if (!index) {
            index = new Map();
            for (let i = 0; i < t.arcCount; i++) {
                if (t.mode[i] < 4) continue;
                const a = t.fromRegion[i], b = t.toRegion[i];
                let destinations = index.get(a);
                if (!destinations) index.set(a, destinations = new Map());
                let matches = destinations.get(b);
                if (!matches) destinations.set(b, matches = []);
                matches.push(i);
            }
            seaIndices.set(t, index);
        }
        return index.get(from)?.get(to) || [];
    }
    type Passage = {
        days: number;
        wait: number;
        iceWait: number;
        windWait: number;
        legs: { fraction: number; elapsed: number; season: number }[];
    };
    // 以世界日为单位跨月积分。途中若会撞上冰封，整船留在出发港等下一次完整窗口。
    function passage(durations: readonly number[], openMask: number, start: number, yearDays: number, steam: boolean): Passage | null {
        const monthDays = yearDays / 12;
        // 只与非封冻季的最短航时比较，不能让夏季封航的海域全年都在候风。
        const shortest = Math.min(...durations.map((days, s) =>
            openMask & [14, 112, 896, 3073][s] ? days : Infinity));
        if (!openMask || !(shortest > 0 && Number.isFinite(shortest)) || !(monthDays > 0)) return null;
        let time = start, iceWait = 0, windWait = 0;
        const legs: Passage['legs'] = [];
        let fraction = 0;
        for (let jumps = 0; jumps < 24 + Math.ceil(shortest * 4 / monthDays); jumps++) {
            const index = Math.floor(time / monthDays + 1e-9);
            const end = (index + 1) * monthDays, month = index % 12;
            const season = Math.floor(((month + 11) % 12) / 3);
            const days = durations[season];
            const frozen = !(openMask & (1 << month));
            const headwind = !steam && !fraction && days > shortest * 1.85;
            if (frozen || headwind || !Number.isFinite(days)) {
                if (frozen) iceWait = end - start - windWait;
                else windWait = end - start - iceWait;
                time = end;
                if (time >= start + yearDays + 1e-8) return null;
                fraction = 0;
                legs.length = 0;
                continue;
            }
            const spent = Math.min(end - time, (1 - fraction) * days);
            time += spent;
            fraction += spent / days;
            legs.push({ fraction, elapsed: time - start, season });
            if (fraction >= 1 - 1e-9) return { days: time - start, wait: iceWait + windWait, iceWait, windWait, legs };
        }
        return null;
    }
    function vesselForArc(t: GeoTransportData, id: number, tier: number): number {
        // 近代港口仍可雇小船，吃水不够时逐级筛选当地已掌握的船型。
        while (tier > 0 && !Number.isFinite(t.daysByEraSeason[20 * id + 4 * tier])) tier--;
        return tier;
    }
    function durationsAt(t: GeoTransportData, id: number, tier: number): number[] {
        const offset = id * 20 + tier * 4;
        return Array.from(t.daysByEraSeason.subarray(offset, offset + 4));
    }
    // 同一船型只在年长、封冻窗口均相同时复用航时，冰期变化无需重建整张路网。
    const voyageCache = new WeakMap<GeoTransportData, { days: Float64Array; masks: Uint16Array; yearDays: number }>();
    function sailingDays(t: GeoTransportData, id: number, tier: number, yearDays = 365, mask = t.openMonthMask[id]): number {
        if (!mask) return Infinity;
        tier = vesselForArc(t, id, tier);
        let cache = voyageCache.get(t);
        if (!cache || cache.yearDays !== yearDays) {
            cache = { days: new Float64Array(t.arcCount * 5), masks: new Uint16Array(t.arcCount * 5), yearDays };
            voyageCache.set(t, cache);
        }
        const k = id * 5 + tier;
        if (cache.masks[k] === mask) return cache.days[k];
        cache.masks[k] = mask;
        const durations = durationsAt(t, id, tier);
        let total = 0, count = 0;
        for (let m = 0; m < 12; m++) {
            const trip = passage(durations, mask, m * yearDays / 12, yearDays, tier === 4);
            if (trip && trip.wait === 0) { total += trip.days; count++; }
        }
        return cache.days[k] = count ? total / count * (12 / count) : Infinity;
    }
    function travelProfile(era: string | number, cfg: TravelConfig, Cv: TravelInfrastructure, yearOverride: number | null = null, tier?: number) {
        const canRide = Cv.railLinks?.some(l => yearOverride == null || l.year <= yearOverride) ||
            Cv.works?.some(w => w.proto === 'work-railway' &&
                w.segs.some(s => G.DataWorks.strength(G.DataWorks.stateAt(s,yearOverride))));
        const dayHours = cfg.day;
        if (!(dayHours > 0))
            throw Error('缺少世界日长，无法计算旅程。');
        const mEra = tier == null ? maritimeEra(yearOverride ?? cfg.endYear, era, cfg.geoV) : ships[tier];
        const ship = [mEra.shipName, mEra.speed, mEra.daily] as const;
        const modes: any = [{ id: 'walk', label: '步行', speed: 5, daily: 8, grade: .45 }, { id: 'horse', label: '骑马', speed: 7, daily: 8, grade: .25 }, { id: 'carriage', label: '马车', speed: 6, daily: 8, grade: .1 }];
        if (canRide)
            modes.push({ id: 'train', label: '步行＋火车', speed: 40, daily: 18, grade: .45, rail: true });
        for (const m of modes) {
            m.daily = Math.min(m.daily, dayHours);
            m.ship = ship[1];
            m.shipDaily = Math.min(ship[2], dayHours);
            m.shipName = ship[0];
            m.shipSteam = mEra.steam;
            m.shipTier = mEra.tier;
        }
        return {
            era, maritime: { tier: mEra.tier, key: mEra.key, label: mEra.label, shipName: mEra.shipName, speed: mEra.speed, maxKm: mEra.maxOceanHubKm || mEra.maxKm, desc: mEra.desc },
            modes, dayHours,
            note: `地面交通每世界日最多行进 ${Math.min(8, dayHours)} 小时；马车避开超过 10% 的坡度。船程按${ship[0]}平均 ${ship[1]} km/h、每世界日最多航行 ${Math.min(ship[2], dayHours)} 小时估算（${mEra.label}，${mEra.desc}），在实际渡运或港口换乘。` + (canRide ? `火车仅沿已通车的铁路，平均 40 km/h、每世界日最多运营 ${Math.min(18, dayHours)} 小时。` : '')
        };
    }
    const exists = (c: { founded: number; ruined: number }, y: number) => !!c && c.founded <= y && !(c.ruined > 0 && y >= c.ruined);
    function profileFor(net: Network, year: number, travelSpeed: number, origin: RoutePoint) {
        if (!Number.isFinite(travelSpeed) || travelSpeed < .25 || travelSpeed > 2)
            throw Error('人物通行速度修正无效。');
        const { history:h, Cv, cfg } = net.world;
        const stage = net.historical ? (h.eraAt?.[Math.floor(year / h.eraStep)] || 0) : null;
        const era = net.historical ? (stage >= 8 ? 'industrial' : 'preindustrial') : Cv.era;
        const r = net.geo && (net.cities[origin.city ?? -1]?.r || net.regionAt(origin.x, origin.y));
        const tier = net.tech && r ? tierAt(net.tech, r, net.historical ? year : cfg.endYear) : undefined;
        const profile = travelProfile(era, cfg, Cv, net.historical ? year : null, tier);
        for (const m of profile.modes) {
            m.speed *= travelSpeed;
            m.ship *= travelSpeed;
            m.travelSpeed = travelSpeed;
        }
        return profile;
    }
    function overlandProfile(mode: any, dayHours: number) { const daily = Math.min(8, dayHours), speed = (mode.rail ? 5 * mode.travelSpeed : mode.speed) * .45, climbRate = (mode.id === 'walk' ? 500 : 800) * mode.travelSpeed; return { maxKmPerDay: speed * daily, segmentCost: ({ km, climb, terrainFactor, grade }: any) => mode.id === 'carriage' && grade > .1 ? Infinity : (km / speed * terrainFactor + climb / climbRate) / daily }; }
    function continuous(pts: any, width: number) { for (let i = 2; i < pts.length; i += 2)
        pts[i] += Math.round((pts[i - 2] - pts[i]) / width) * width; return Float32Array.from(pts); }
    const overlandWorlds = new WeakMap();
    function buildNetwork(world: any, historical: boolean = false) {
        let overland = overlandWorlds.get(world);
        if (!overland) {
            overland = G.NavigationOverland.create(world);
            overlandWorlds.set(world, overland);
        }
        const { P, Cv, cfg } = world, h = world.history, W = P.W, H = P.H, kmPer = 2 * Math.PI * cfg.radius / W;
        const nodes: any = new Map(), nx: any = [], ny: any = [], adj: any = [];
        const wrap = (x: number) => ((x % W) + W) % W;
        const segKm = (x0: number, y0: number, x1: number, y1: number) => { let dx = Math.abs(wrap(x1) - wrap(x0)); dx = Math.min(dx, W - dx); return Math.hypot(dx * Math.cos((90 - (y0 + y1) / 2 / H * 180) * Math.PI / 180), y1 - y0) * kmPer; };
        const elevAt = (x: number, y: number) => P.elev[Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.floor(wrap(x))];
        const dryBetween = (x0: number, y0: number, x1: number, y1: number) => overland.dryLine({ x: x0, y: y0 }, { x: x1, y: y1 });
        // 现势城市节点沿用地图路网的千分格精度，不能与相邻的岔口或另一座城合并。
        const cityKey = (x: number, y: number) => Math.round(Math.fround(y) * 1000) * W * 1000 +
            (Math.round(Math.fround(x) * 1000) % (W * 1000) + W * 1000) % (W * 1000);
        const cityNodes = historical ? null : new Set(Cv.cities.map((c: any) => cityKey(c.x, c.y)));
        const pointKey = (x: number, y: number) => {
            if (cityNodes) {
                const k = cityKey(x, y);
                if (cityNodes.has(k)) return k;
            }
            return (Math.round(wrap(x) * 20) % (W * 20)) + ',' + Math.round(y * 20);
        };
        const node = (x: number, y: number) => { const k = pointKey(x, y); let id = nodes.get(k); if (id === undefined) {
            id = nx.length;
            nodes.set(k, id);
            nx.push(wrap(x));
            ny.push(y);
            adj.push([]);
        } return id; };
        const weather = world.K || world.Cl?.weather || null;
        // 单图重摇只替换专题显示，现势与历史航路都沿用生成世界时的风和洋流。
        const geo: GeoWorldData | null = world.Geo?.geoV >= 2 ? world.Geo : null;
        const tech: MaritimeTechnology | undefined = geo && (world.Hc?.D || (h?.Y && h.ideas && {
            NN: h.nR + 1, Y: h.Y, ideaA: h.ideaA,
            NAV: h.ideas.findIndex((idea: { id: string }) => idea.id === 'navigation'),
            STEAM: h.ideas.findIndex((idea: { id: string }) => idea.id === 'manufactory')
        }));
        const regionAt = (x: number, y: number): number =>
            Math.max(0, (world.Hc?.regionF || h?.regionF)?.[Math.floor(y) * W + Math.floor(wrap(x))] || 0);
        // 与 Worker/03 的 soloFields 键逐项对应，备份中 anomaly 与 coastalAnomaly 均在速度场之前。
        const monsoon = world._soloBackup?.smonsoon?.[0], current = world._soloBackup?.scurrent?.[0];
        const { U: windU, V: windV } = monsoon ? { U: monsoon[1], V: monsoon[2] } : weather || {};
        const { curU, curV } = current ? { curU: current[2], curV: current[3] } : weather || {};
        const seaSpeedFactor = (pts: Float32Array, forward: boolean, season?: number) => {
            if (!weather || !curU || !curV || !windU || !windV || windU.length < 4 || windV.length < 4)
                return 1;
            const cW = weather.cW, cH = weather.cH;
            let sumS1 = 0, sumS3 = 0, sumKm = 0;
            const nPts = pts.length / 2;
            const step = Math.max(1, Math.floor(nPts / 32));
            for (let idx = 0; idx < nPts - 1; idx += step) {
                const j = Math.min(nPts - 1, idx + step);
                const x0 = pts[(forward ? idx : j) * 2], y0 = pts[(forward ? idx : j) * 2 + 1];
                const x1 = pts[(forward ? j : idx) * 2], y1 = pts[(forward ? j : idx) * 2 + 1];
                let dx = wrap(x1) - wrap(x0);
                if (dx > W / 2) dx -= W;
                if (dx < -W / 2) dx += W;
                const dy = y1 - y0;
                const lat = (90 - (y0 + y1) / 2 / H * 180) * Math.PI / 180;
                const dxp = dx * Math.max(0.12, Math.cos(lat)), nrm = Math.hypot(dxp, dy);
                if (nrm < 1e-4)
                    continue;
                const hx = dxp / nrm, hy = dy / nrm;
                const mx = wrap(x0 + dx * 0.5), my = Math.max(0, Math.min(H - 1, (y0 + y1) * 0.5));
                const cx = Math.floor(mx * cW / W) % cW, cy = Math.min(cH - 1, Math.floor(my * cH / H)), ci = cy * cW + cx;
                const cAlong = curU[ci] * hx - curV[ci] * hy;
                const w1Along = windU[season ?? 1][ci] * hx - windV[season ?? 1][ci] * hy;
                const w3Along = windU[season ?? 3][ci] * hx - windV[season ?? 3][ci] * hy;
                const curM = Math.exp(0.36 * Math.max(-1.5, Math.min(1.6, cAlong / 0.5)));
                const m1 = curM * Math.exp(0.28 * Math.max(-1.3, Math.min(1.3, w1Along / 8.5)));
                const m3 = curM * Math.exp(0.28 * Math.max(-1.3, Math.min(1.3, w3Along / 8.5)));
                sumS1 += m1 * nrm;
                sumS3 += m3 * nrm;
                sumKm += nrm;
            }
            if (!(sumKm > 0))
                return 1;
            return Math.max(0.55, Math.min(1.55, Math.max(sumS1, sumS3) / sumKm));
        };
        type Lane = {
            oneWay?: boolean;
            km: number;
            flow?: string;
            sa: number;
            sb: number;
            lines: readonly Float32Array[];
        };
        // 现势港点经过制图投影，与历史折线端点可能略有偏移。按城市编号绑定有向弧。
        const seaByPort = new Map<string, Lane>();
        if (geo && !historical) {
            for (const lane of Cv.hist?.seaLanes || []) {
                const a = Cv.cities[lane.sa], b = Cv.cities[lane.sb];
                if (a && b) seaByPort.set(cityKey(a.x, a.y) + ':' + cityKey(b.x, b.y), lane);
            }
        }
        function seaData(pts: Float32Array, km: number, lane?: Lane) {
            if (!geo) return;
            const a = pts.length - 2;
            const portRegion = (index: number) => historical ? h.cities[index]?.r :
                world.Hc?.R?.regionOf?.[Cv.hist?.settlements?.[index]?.cell];
            const from = (lane && portRegion(lane.sa)) || regionAt(pts[0], pts[1]);
            const to = (lane && portRegion(lane.sb)) || regionAt(pts[a], pts[a+1]);
            const t = geo.transport;
            const arc = (r: number, b: number) => t && seaArcs(t, r, b).find(i => Math.abs(t.distanceKm[i] - (lane?.km ?? km)) < 0.51);
            const lake = lane?.flow === 'lake';
            let mask = 4095;
            if (!lake) {
                const { cW, cH } = geo.identity;
                for (let i = 0; i < pts.length; i += 2) {
                    const x = wrap(pts[i]), y = Math.min(H - 1, Math.max(0, pts[i + 1]));
                    const cell = Math.floor(y) * W + Math.floor(x);
                    if (geo.surface.marineClass[cell]) {
                        const coarse = Math.floor(y * cH / H) * cW + Math.floor(x * cW / W);
                        mask &= ~geo.coarse.iceMonthMask[coarse];
                    }
                }
                for (const r of [from, to]) if (r) mask &= ~(geo.regionSummary?.iceMonthMask[r] || 0);
            }
            const direction = (r: number, b: number, forward: boolean) => {
                const id = arc(r, b);
                if (id == null && arc(b, r) != null) return null;
                const factors = id == null && !lake ? [0, 1, 2, 3].map(s => seaSpeedFactor(pts, forward, s)) : null;
                return { r, id, factors, mask: id == null || !t ? mask : t.openMonthMask[id] };
            };
            return [direction(from, to, true), lane?.oneWay ? null : direction(to, from, false)];
        }
        const breakwaters = (Cv.works || []).filter((w: any) => w.proto === 'work-breakwater');
        function harborAt(x: number, y: number) {
            return breakwaters.find((w: { x: number; y: number; segs?: unknown[] }) => segKm(w.x, w.y, x, y) <= kmPer * 1.25)?.segs?.[0];
        }
        function addLine(pts: any, cls: any, record: any = null) {
            if (pts.length < 4)
                return;
            const lengths: any = [], up: any = [], down: any = [];
            let km = 0, climb = 0, descent = 0;
            for (let i = 2; i < pts.length; i += 2) {
                const d = segKm(pts[i - 2], pts[i - 1], pts[i], pts[i + 1]), dh = cls === 'sea' ? 0 : Math.max(0, elevAt(pts[i], pts[i + 1])) - Math.max(0, elevAt(pts[i - 2], pts[i - 1]));
                lengths.push(d);
                up.push(Math.max(0, dh));
                down.push(Math.max(0, -dh));
                km += d;
                climb += Math.max(0, dh);
                descent += Math.max(0, -dh);
            }
            const a = node(pts[0], pts[1]), b = node(pts.at(-2), pts.at(-1));
            if (a === b)
                return;
            const seaFactorFwd = !geo && cls === 'sea' ? seaSpeedFactor(pts, true) : 1;
            const seaFactorRev = !geo && cls === 'sea' ? seaSpeedFactor(pts, false) : 1;
            const ed: any = { a, b, pts, cls, km, climb, descent, lengths, up, down, record, seaFactorFwd, seaFactorRev };
            if (geo && cls === 'sea') ed.sailing = seaData(pts, km, record?.lane);
            if (cls === 'sea' && breakwaters.length)
                ed.harbors = [harborAt(pts[0], pts[1]), harborAt(pts.at(-2), pts.at(-1))];
            adj[a].push(ed);
            adj[b].push(ed);
        }
        const cities = historical ? h.cities : Cv.cities, lines: any = [];
        if (historical) {
            const cityByIdx = new Map<number, number>();
            cities.forEach((c: {idx:number}, i: number) => { if (Number.isInteger(c.idx) && c.idx >= 0) cityByIdx.set(c.idx, i); });
            for (const rd of h.roads || []) {
                const a = rd.sa < 0 ? null : cityByIdx.get(rd.sa), b = rd.sb < 0 ? null : cityByIdx.get(rd.sb);
                if (a === undefined || b === undefined)
                    continue;
                const record = { id: rd.id, year: rd.year, a, b };
                for (const line of rd.lines || [])
                    lines.push({ line, cls: rd.imp || 'local', record });
            }
            for (const [i, link] of (Cv.railLinks || []).entries()) {
                const a = cityByIdx.get(link.a), b = cityByIdx.get(link.b);
                if (a != null && b != null)
                    lines.push({line:Cv.roads.rail[i], cls:'rail', record:{a,b,year:link.year}});
            }
            for (const lane of h.lanes || []) {
                if (lane.kind === 'sea') {
                    const a = cityByIdx.get(lane.sa), b = cityByIdx.get(lane.sb);
                    if (a === undefined || b === undefined)
                        continue;
                    const record = { year: lane.year, a, b, lane: geo && { ...lane, sa: a, sb: b } };
                    for (const line of lane.lines || [])
                        lines.push({ line, cls: 'sea', record });
                } else if (lane.kind === 'river') {
                    const sas = Array.isArray(lane.sas)
                        ? lane.sas.map((idx: number) => cityByIdx.get(idx)).filter((ci: number | undefined) => ci !== undefined)
                        : [cityByIdx.get(lane.sa), cityByIdx.get(lane.sb)].filter(ci => ci !== undefined);
                    if (!sas.length)
                        continue;
                    const record = { year: lane.year, sas };
                    for (const line of lane.lines || [])
                        lines.push({ line, cls: 'river', record });
                }
            }
        }
        else
            for (const cls of ['trunk', 'regional', 'local', 'sea', 'rail', 'river'])
                for (const line of Cv.roads[cls] || []) {
                    const lane = geo && cls === 'sea' && seaByPort.get(cityKey(line[0], line[1]) + ':' + cityKey(line.at(-2), line.at(-1)));
                    lines.push({ line, cls, record: lane ? { lane } : null });
                }
        // 1.6.6 重大工程通行加速接入：大运河/地峡运河水运捷径、帝国驰道/古栈道、铁路干线
        const WORKS_NAV_CLS: any = {
            'work-grand-canal': 'canal',
            'work-isthmus-canal': 'canal',
            'work-imperial-road': 'imperial',
            'work-plank-road': 'imperial',
            'work-bridge': 'imperial',
            'work-tunnel': 'imperial',
            'work-railway': 'rail', 'work-causeway': 'imperial'
        };
        const feeders: any = new Set(), rivers = world.Hy?.riversView || world.Hy?.rivers;
        for (const wk of Cv.works || []) {
            const wCls = WORKS_NAV_CLS[wk.proto];
            if (!wCls) continue;
            for (const seg of wk.segs || []) {
                const line = wk.geom === 'line' ? seg.pts : seg.travelPts;
                if (!line || line.length < 4) continue;
                if (!historical && !G.DataWorks.strength(seg.now)) continue;
                if (historical && seg.done == null) continue;
                if (wk.proto === 'work-grand-canal' && rivers) {
                    for (const { river, vertex } of seg.terminals || []) {
                        if (feeders.has(river)) continue;
                        const start = rivers.offs[river], end = rivers.offs[river+1];
                        if (!(vertex >= start && vertex < end)) continue;
                        feeders.add(river);
                        // 船闸与河道共享折点，沿真实河道连接上游和下游。
                        const reach: any = [];
                        for (let i = start; i < end; i++) {
                            if (rivers.pts[7*i+2] < 120 && !reach.length) continue;
                            reach.push(rivers.pts[7*i], rivers.pts[7*i+1]);
                        }
                        lines.push({line: Float32Array.from(reach), cls:'river', record:{year:0, a:null, b:null}});
                    }
                }
                lines.push({
                    line,
                    cls: wCls,
                    record: { year: seg.done, segment: seg, workId: wk.id, workName: wk.name, workProto: wk.proto, a: null, b: null }
                });
            }
        }
        // A branch ends at a vertex inserted into the original line. Build edges at
        // those junctions without changing the route entity or its historical date.
        const junctions: any = new Set();
        for (const { line } of lines)
            if (line.length >= 4) {
                junctions.add(pointKey(line[0], line[1]));
                junctions.add(pointKey(line[line.length - 2], line[line.length - 1]));
            }
        for (const { line, cls, record } of lines) {
            // 有向航段只能整段进出港，不能在海上交叉点换船或折返。
            if (geo && cls === 'sea') { addLine(line, cls, record); continue; }
            let start = 0;
            for (let i = 2; i < line.length - 2; i += 2)
                if (junctions.has(pointKey(line[i], line[i + 1]))) {
                    addLine(line.slice(start, i + 2), cls, record);
                    start = i;
                }
            addLine(start ? line.slice(start) : line, cls, record);
        }
        // Preserve the existing navigation's short endpoint joins, only over dry ground.
        const grid: any = new Map();
        nx.forEach((x: any, i: any) => { const k = Math.floor(x) + ',' + Math.floor(ny[i]); if (!grid.has(k))
            grid.set(k, []); grid.get(k).push(i); });
        const joins: any = [];
        for (let i = 0; i < nx.length; i++)
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++)
                    for (const j of grid.get(wrap(Math.floor(nx[i]) + dx) + ',' + (Math.floor(ny[i]) + dy)) || []) {
                        if (j <= i || adj[i].some((ed: any) => ed.a === j || ed.b === j))
                            continue;
                        const km = segKm(nx[i], ny[i], nx[j], ny[j]);
                        if (km > kmPer * 1.1 || !dryBetween(nx[i], ny[i], nx[j], ny[j]))
                            continue;
                        joins.push([i, j]);
                    }
        for (const [a, b] of joins) {
            const pts = Float32Array.from([nx[a], ny[a], nx[b], ny[b]]);
            addLine(pts, 'offroad');
        }
        const nodeCities: any = new Map();
        cities.forEach((c: any, id: any) => { let best = -1, limit = .9 * kmPer; for (let n = 0; n < nx.length; n++) {
            const d = segKm(c.x, c.y, nx[n], ny[n]);
            if (d < limit) {
                limit = d;
                best = n;
            }
        } if (best >= 0) {
            if (!nodeCities.has(best))
                nodeCities.set(best, []);
            nodeCities.get(best).push(id);
        } });
        return { world, historical, geo, tech, regionAt, W, H, nx, ny, adj, cities, segKm, kmPer, dryBetween, overland, nodeCities };
    }
    // 领土偏好：本国（含宗藩、盟国）领土照常计价，无主荒野略贵，他国领土按 K 倍计价——只要国内有路可走，就不借道他国
    function territory(net: any, year: number, points: any, realm: number) {
        const h = net.world.history;
        if (!net.historical || !h || !h.regionF || !h.own || !h.polities)
            return null;
        const Q = G.HistoryQuery, FW = h.FW, FH = h.FH, own = new Int32Array(h.nR + 1).fill(-3), K = 40;
        const ownerOf = (r: number) => { if (!(r > 0))
            return -2; let o = own[r]; if (o === -3) {
            o = Q.logAt(h.own, r, year, 'owner');
            own[r] = o;
        } return o; };
        const regAt = (x: number, y: number) => { const yy = Math.floor(y); if (yy < 0 || yy >= FH)
            return 0; return h.regionF[yy * FW + ((Math.floor(x) % FW) + FW) % FW]; };
        const liegeAt = (p: number) => { const V = h.polities[p]?.vas; let l = -1; if (V)
            for (let i = 0; i < V.length; i += 2) {
                if (V[i] > year)
                    break;
                l = V[i + 1];
            } return l; };
        const top = (p: number) => { let x = p; for (let g = 0; g < 8; g++) {
            const l = liegeAt(x);
            if (l < 0 || l === x)
                break;
            x = l;
        } return x; };
        const tops: any = new Set(), add = (p: any) => { if (p != null && p >= 0)
            tops.add(top(p)); };
        for (const pt of points)
            add(ownerOf(regAt(pt.x, pt.y)));
        add(realm);
        for (const a of h.alliances || []) {
            if (a.from > year || (a.to != null && year >= a.to))
                continue;
            const now = (a.roster || []).filter((x: any) => x[1] <= year && (x[2] == null || year < x[2])).map((x: any) => x[0]);
            if (now.some((m: any) => tops.has(top(m))))
                for (const m of now)
                    tops.add(top(m));
        } // 盟国借道
        if (!tops.size)
            return null;
        const okCache: any = new Map(), ok = (o: any) => { let v = okCache.get(o); if (v === undefined) {
            v = tops.has(top(o));
            okCache.set(o, v);
        } return v; };
        const regionPen = (r: number) => { if (!(r > 0))
            return 1; const o = ownerOf(r); return o < 0 ? 1.25 : ok(o) ? 1 : K; };
        const cellPen = (i: number) => regionPen(h.regionF[i]);
        cellPen.max = K;
        const edgePen: any = new Map();
        return { cellPen, K, edge(ed: any) { let v = edgePen.get(ed); if (v === undefined) {
                let sum = 0, n = 0;
                for (let i = 0; i < ed.pts.length; i += 2) {
                    sum += regionPen(regAt(ed.pts[i], ed.pts[i + 1]));
                    n++;
                }
                v = n ? sum / n : 1;
                edgePen.set(ed, v);
            } return v; } };
    }
    function roadRoute(net: Network, points: RoutePoint[], modeId: string, year: number | null,
        maxDays: number, travelSpeed: number, terr: ReturnType<typeof territory>, departureMonth: number) {
        const { world, historical, nx, ny, adj, cities, segKm } = net;
        if (historical && (year == null || !Number.isFinite(year) || year < 0 || (net.geo ? Math.floor(year) : year) > world.history.E))
            throw Error('导航年份超出已有历史。');
        const prof = profileFor(net, year ?? world.cfg.endYear, travelSpeed, points[0]), mode = prof.modes.find((m: { id: string }) => m.id === modeId);
        if (!mode)
            throw Error('当年没有所选出行方式的可用记录。');
        // 同一条线路可经历启用、失修、决口和复修，按本次出行年份取有效状态。
        const workStrength = (record: any) => G.DataWorks.strength(G.DataWorks.stateAt(record.segment, historical ? year : null));
        const allowed = (ed: any) => {
            if (!historical) return true;
            const rec = ed.record;
            if (!rec || rec.year > (year ?? 0)) return false;
            if (rec.segment) return workStrength(rec) > 0;
            if (rec.sas) return rec.sas.some((ci: number) => exists(cities[ci], year ?? 0));
            return (rec.a == null || exists(cities[rec.a], year ?? 0)) && (rec.b == null || exists(cities[rec.b], year ?? 0));
        };
        const active = historical ? adj.map((rows: any) => rows.some(allowed)) : null;
        const usable = (ed: any) => allowed(ed) || historical && !ed.record && ed.cls === 'offroad' && active[ed.a] && active[ed.b];
        const CLS: any = { trunk: 1, regional: .92, local: .8, path: .65 };
        const gapCosts: any = new Map();
        function travelTime(km: number, speed: number, daily: number, wait: number, climb: number = 0, climbRate: number = Infinity) {
            if (!(speed > 0 && Number.isFinite(speed) && daily > 0 && Number.isFinite(daily) &&
                wait >= 0 && Number.isFinite(wait))) throw Error('行程的速度、每日行进时数或换乘时间无效。');
            return { hours: km / speed + climb / climbRate + wait, daily, speed, climbRate, wait };
        }
        const yearDays = world.cfg.yearDays || 365;
        const monthOffset = year != null && Math.floor(year * 12 + 1e-7) % 12 === departureMonth - 1
            ? Math.max(0, year * 12 - Math.floor(year * 12 + 1e-7)) : 0;
        const startDay = (departureMonth - 1 + monthOffset) * yearDays / 12;
        let winterClosure = false, targetPort = -1;
        function cost(ed: TransportEdge, reverse: boolean, elapsed: number) {
            if (ed.cls === 'offroad') {
                let pair = gapCosts.get(ed);
                if (!pair) {
                    pair = [];
                    gapCosts.set(ed, pair);
                }
                const key = reverse ? 1 : 0;
                if (pair[key] === undefined) {
                    const a = reverse ? ed.b : ed.a, b = reverse ? ed.a : ed.b, connection = net.overland.route({ from: { x: nx[a], y: ny[a] }, to: { x: nx[b], y: ny[b] }, ...overlandProfile(mode, prof.dayHours), maxDays, cellPen: terr ? terr.cellPen : null });
                    pair[key] = connection ? { hours: connection.days, daily: 1, connection, w: connection.days > 0 ? connection.cost / connection.days : 1 } : null;
                }
                return pair[key];
            }
            const strength = ed.record?.segment ? workStrength(ed.record) : 0;
            if (ed.cls === 'river')
                return travelTime(ed.km, mode.ship * .72, mode.shipDaily, 0);
            if (ed.cls === 'canal') {
                // 失修时向内河航速回落，换乘耗时半小时。陆上交通方式不改变船速。
                return travelTime(ed.km, mode.ship * (.72 + .13 * strength), mode.shipDaily, .5);
            }
            if (ed.cls === 'sea') {
                const rawMul = reverse ? (ed.seaFactorRev || 1) : (ed.seaFactorFwd || 1);
                const mul = mode.shipSteam ? (1 + (rawMul - 1) * 0.35) : rawMul;
                const speed = mode.ship * mul;
                let wait = 2;
                for (const seg of ed.harbors || []) {
                    if (seg) wait -= .5 * G.DataWorks.strength(G.DataWorks.stateAt(seg, historical ? year : null));
                }
                if (!net.geo) return travelTime(ed.km, speed, mode.shipDaily, wait);
                const direction = ed.sailing?.[reverse ? 1 : 0];
                if (!direction) return null;
                let tier = net.tech && direction.r ? tierAt(net.tech, direction.r, year ?? world.cfg.endYear) : mode.shipTier;
                const graph = net.geo.transport;
                if (graph && direction.id != null) tier = vesselForArc(graph, direction.id, tier);
                const ship = ships[tier];
                const handling = wait / Math.min(ship.daily, prof.dayHours);
                const start = startDay + elapsed + handling;
                const month = Math.floor(start * 12 / yearDays + 1e-9) % 12;
                if (!(direction.mask & (1 << month)) && (ed.a === targetPort || ed.b === targetPort)) winterClosure = true;
                let durations: number[];
                if (direction.id != null) {
                    if (!graph) return null;
                    durations = durationsAt(graph, direction.id, tier);
                } else {
                    if (ed.km > [900, 2400, 4350, 8450, Infinity][tier]) return null;
                    durations = [0, 1, 2, 3].map(s => {
                        const factor = direction.factors?.[s] ?? 1;
                        return ed.km / (ship.speed * ship.daily * (ship.steam ? 1 + (factor - 1) * .35 : factor));
                    });
                }
                const scale = ship.daily / Math.min(ship.daily, prof.dayHours) / travelSpeed;
                const trip = passage(durations.map(d => d * scale), direction.mask, start, yearDays, ship.steam);
                if (!trip) return null;
                return { hours: handling + trip.days, daily: 1, wait: handling + trip.wait, handling, trip, ship };
            }
            if (ed.cls === 'rail') {
                if (!mode.rail) return null;
                const speed = mode.speed * (1 + .15 * strength);
                return travelTime(ed.km, speed, mode.daily, .5);
            }
            const climb = reverse ? ed.descent : ed.climb;
            if (mode.id === 'carriage' && ed.cls !== 'imperial' && ed.lengths.some((km, i) => Math.max(ed.up[i], ed.down[i]) / Math.max(1, km * 1000) > .1))
                return null;
            const proto = ed.cls === 'imperial' && ed.record?.workProto ? G.DataWorks.BY_ID[ed.record.workProto] : null;
            const boost = proto
                ? 1 / Math.max(1e-3, 1 - (1 - G.DataWorks.baseEffect(proto, ed.record?.segment).speed) * strength) : 1;
            const speed = (mode.rail ? 5 * mode.travelSpeed : mode.speed) * (ed.cls === 'imperial' ? boost : CLS[ed.cls] || .8);
            const climbRate = (mode.id === 'walk' ? 500 : 800) * mode.travelSpeed * boost;
            const daily = mode.rail ? Math.min(8, prof.dayHours) : mode.daily;
            return travelTime(ed.km, speed, daily, 0, climb, climbRate);
        }
        const offroad = overlandProfile(mode, prof.dayHours);
        const snap = (p: RoutePoint, reverse = false) => { if (historical && p.city != null && !exists(cities[p.city], year ?? 0))
            return null; const nearest: any = []; for (let i = 0; i < nx.length; i++) {
            if (active && !active[i])
                continue;
            nearest.push({ node: i, km: segKm(nx[i], ny[i], p.x, p.y) });
        } nearest.sort((a: any, b: any) => a.km - b.km); for (const hit of nearest.slice(0, 5)) {
            const q = { x: nx[hit.node], y: ny[hit.node] }, from = reverse ? q : p, to = reverse ? p : q;
            const connection = hit.km < 1e-8 ? { pts: Float32Array.from([from.x, from.y, to.x, to.y]), pointDays: Float64Array.from([0, 0]), km: 0, days: 0 } : net.overland.route({ from, to, ...offroad, maxDays, cellPen: terr ? terr.cellPen : null });
            if (connection)
                return { ...hit, ...connection, cost: connection.cost ?? connection.days };
        } return null; };
        const allPts: any = [], pointDays: any = [], segments: any = [], legs: any = [], passed: any = [], roadIds: any = new Set(), worksPassed: any = new Set();
        let km = 0, seaKm = 0, railKm = 0, canalKm = 0, days = 0, totalCost = 0;
        let iceWait = 0, windWait = 0, shipName = '';
        const push = (x: number, y: number, d: number) => { allPts.push(x, y); pointDays.push(d); };
        const appendConnection = (connection: any) => { const start = allPts.length / 2, startDay = days; for (let i = 0; i < connection.pts.length; i += 2)
            push(connection.pts[i], connection.pts[i + 1], days + connection.pointDays[i / 2]); days += connection.days; if (connection.days > 0)
            segments.push({ start, end: allPts.length / 2 - 1, startDay, endDay: days, cls: 'offroad', roadId: null }); };
        for (let L = 0; L < points.length - 1; L++) {
            const A = snap(points[L]), B = snap(points[L + 1], true);
            if (!A || !B)
                return { fail: true, leg: L, ...(net.geo && { winterClosure }) };
            const dist = new Float64Array(nx.length).fill(Infinity), prev = new Array(nx.length), hp = new G.Hydro.Heap(1024);
            targetPort = B.node;
            const elapsed = net.geo ? new Float64Array(nx.length) : null;
            dist[A.node] = 0;
            hp.push(A.node, 0);
            while (hp.n) {
                const u = hp.pop();
                if (hp.top > dist[u])
                    continue;
                if (u === B.node)
                    break;
                for (const ed of adj[u]) {
                    if (!usable(ed))
                        continue;
                    const v = ed.a === u ? ed.b : ed.a, c = cost(ed, ed.b === u, days + A.days + (elapsed?.[u] || 0));
                    if (!c)
                        continue;
                    const nd = dist[u] + c.hours / c.daily * (c.w ?? (terr && ed.cls !== 'sea' ? terr.edge(ed) : 1));
                    if (nd + A.cost + B.cost + days <= maxDays * (terr ? terr.K : 1) && nd < dist[v]) {
                        dist[v] = nd;
                        if (elapsed) elapsed[v] = elapsed[u] + c.hours / c.daily;
                        prev[v] = { u, ed, c };
                        hp.push(v, nd);
                    }
                }
            }
            if (!Number.isFinite(dist[B.node]))
                return { fail: true, leg: L, ...(net.geo && { winterClosure }) };
            const seq: any = [];
            let v = B.node;
            while (v !== A.node) {
                const st = prev[v];
                seq.push(st);
                v = st.u;
            }
            seq.reverse();
            const startDays = days;
            let legKm = A.km + B.km;
            appendConnection(A);
            for (const { u, ed, c } of seq) {
                if (c.connection) {
                    appendConnection(c.connection);
                    legKm += c.connection.km;
                    continue;
                }
                const fwd = ed.a === u, p = ed.pts, start = allPts.length / 2 - 1, startDay = days;
                if (ed.record?.id != null)
                    roadIds.add(ed.record.id);
                if (ed.record?.workName)
                    worksPassed.add(ed.record.workName);
                days += c.wait / c.daily;
                push(fwd ? p[0] : p.at(-2), fwd ? p[1] : p.at(-1), days);
                const trip: Passage | undefined = c.trip;
                let distance = 0, phase = 0;
                if (trip) {
                    iceWait += trip.iceWait;
                    windWait += trip.windWait;
                    shipName ||= c.ship.shipName;
                }
                for (let s = 0; s < ed.lengths.length; s++) {
                    const j = fwd ? s : ed.lengths.length - 1 - s, idx = fwd ? (s + 1) * 2 : p.length - 4 - s * 2, climb = fwd ? ed.up[j] : ed.down[j];
                    if (trip) {
                        distance += ed.lengths[j];
                        const fraction = ed.km > 0 ? Math.min(1, distance / ed.km) : 1;
                        while (phase + 1 < trip.legs.length && fraction > trip.legs[phase].fraction) phase++;
                        const a = trip.legs[phase - 1], b = trip.legs[phase];
                        const d = a?.elapsed ?? trip.wait, x = a?.fraction ?? 0;
                        const span = b.fraction - x;
                        const ratio = span > 1e-12 ? (fraction - x) / span : 1;
                        days = startDay + c.handling + d + (b.elapsed - d) * ratio;
                    } else days += (ed.lengths[j] / c.speed + climb / c.climbRate) / c.daily;
                    push(p[idx], p[idx + 1], days);
                }
                segments.push({ start, end: allPts.length / 2 - 1, startDay, endDay: days, cls: ed.cls, roadId: ed.record?.id ?? null,
                    ...(trip && { ship: c.ship.key, wait: trip.wait, iceWait: trip.iceWait, windWait: trip.windWait,
                        seasons: [...new Set(trip.legs.map(leg => leg.season))] }) });
                legKm += ed.km;
                if (ed.cls === 'sea')
                    seaKm += ed.km;
                if (ed.cls === 'canal')
                    canalKm += ed.km;
                if (ed.cls === 'rail')
                    railKm += ed.km;
                for (const city of net.nodeCities.get(fwd ? ed.b : ed.a) || [])
                    if ((!historical || exists(cities[city], year ?? 0)) && passed.at(-1)?.city !== city)
                        passed.push({ city, cls: ed.cls, leg: L });
            }
            totalCost += A.cost + dist[B.node] + B.cost;
            appendConnection(B);
            km += legKm;
            legs.push({ km: Math.round(legKm), days: days - startDays });
        }
        return { pts: continuous(allPts, net.W), pointDays: Float64Array.from(pointDays), segments, km: Math.round(km), seaKm: Math.round(seaKm), canalKm: Math.round(canalKm), railKm: Math.round(railKm), worksPassed: [...worksPassed], days, mode: mode.label, modeId: mode.id, travelSpeed, routeKind: segments.some((s: { cls: string }) => s.cls === 'offroad') ? 'mixed' : 'road', shipName: shipName || mode.shipName, ...(net.geo && { departureMonth, iceWait, windWait, winterClosure }), legs, passed, year: historical ? year : null, roadIds: [...roadIds], cost: totalCost };
    }
    function route(net: Network, points: RoutePoint[], modeId = 'walk', year: number | null = null,
        maxDays = Infinity, travelSpeed = 1, realm = -1, departureMonth = 1) {
        const { world } = net;
        if (net.geo && (!Number.isInteger(departureMonth) || departureMonth < 1 || departureMonth > 12))
            throw new RangeError('出发月份须在 1 至 12 月之间。');
        if (net.historical && points.some(p => p.city != null && !exists(net.cities[p.city], year ?? 0)))
            return { fail: true, leg: 0 };
        const terr = net.historical ? territory(net, year ?? 0, points, realm) : null;
        let road = roadRoute(net, points, modeId, year, maxDays, travelSpeed, terr, departureMonth);
        if (!('fail' in road) && road.days > maxDays)
            road = { fail: true, leg: 0 };
        const prof = profileFor(net, year ?? world.cfg.endYear, travelSpeed, points[0]), mode = prof.modes.find((m: { id: string }) => m.id === modeId);
        const offroad = overlandProfile(mode, prof.dayHours);
        const pts: any = [], pointDays: any = [], segments: any = [], legs: any = [];
        let days = 0, km = 0, cost = 0;
        const roadCost = 'fail' in road ? Infinity : road.cost;
        for (let i = 0; i < points.length - 1; i++) {
            const leg = net.overland.route({ from: points[i], to: points[i + 1], ...offroad, maxDays: maxDays - days, cellPen: terr ? terr.cellPen : null });
            if (!leg || cost + (leg.cost ?? leg.days) >= roadCost)
                return road;
            const start = pts.length / 2;
            for (let k = 0; k < leg.pts.length; k++)
                pts.push(leg.pts[k]);
            for (const d of leg.pointDays)
                pointDays.push(days + d);
            segments.push({ start, end: pts.length / 2 - 1, startDay: days, endDay: days + leg.days, cls: 'offroad', roadId: null });
            legs.push({ km: Math.round(leg.km), days: leg.days });
            days += leg.days;
            km += leg.km;
            cost += leg.cost ?? leg.days;
        }
        if (cost >= roadCost)
            return road;
        return { pts: continuous(pts, net.W), pointDays: Float64Array.from(pointDays), segments, km: Math.round(km), seaKm: 0, railKm: 0, days, mode: mode.label, modeId: mode.id, travelSpeed, routeKind: 'offroad', shipName: mode.shipName, legs, passed: [], year: net.historical ? year : null, roadIds: [], cost };
    }
    const historyNetworks = new WeakMap<object, Network>();
    interface JourneyWorld { history: { cities: readonly RoutePoint[] } }
    function historyNetwork(world: JourneyWorld): Network {
        let net = historyNetworks.get(world.history);
        if (!net) {
            net = buildNetwork(world, true);
            historyNetworks.set(world.history, net);
        }
        return net;
    }
    interface JourneyPoint { x: number; y: number; kind?: string; id?: number }
    function historyRouter(world: JourneyWorld) {
        const net = historyNetwork(world);
        function point(p: JourneyPoint | number) {
            if (typeof p === 'number') {
                const c = world.history.cities[p];
                return c ? { x: c.x, y: c.y, city: p } : null;
            }
            return p ? { x: p.x, y: p.y, ...(p.kind === 'city' ? { city: p.id } : {}) } : null;
        }
        return (from: JourneyPoint | number, to: JourneyPoint | number, year: number, mode = 'walk',
            maxDays = Infinity, travelSpeed = 1, realm = -1, departureMonth = (((Math.floor(year * 12 + 1e-7) % 12) + 12) % 12) + 1) => {
            const a = point(from), b = point(to);
            if (!a || !b) return null;
            return route(net, [a, b], mode, year, maxDays, travelSpeed, realm, departureMonth);
        };
    }
    function dateAfter(departure: any, elapsedDays: number, calendar: any) {
        const daysPerYear = calendar.daysPerYear, hoursPerDay = calendar.hoursPerDay;
        const maxDay = Math.ceil(daysPerYear);
        const total = (departure.day - 1) + (departure.hour || 0) / hoursPerDay + elapsedDays;
        let years = Math.floor(total / daysPerYear);
        let within = total - years * daysPerYear;
        // 浮点舍入在非整数年长处可能产出极小负值（-1e-13）导致 day = 0，规范化借位。
        if (within < 0) {
            years -= 1;
            within += daysPerYear;
            if (within < 0) within = 0;
        }
        let day = Math.floor(within) + 1;
        let hour = (within - (day - 1)) * hoursPerDay;
        if (hour < 0) hour = 0;
        if (hour >= hoursPerDay) {
            const carry = Math.floor(hour / hoursPerDay);
            day += carry;
            hour -= carry * hoursPerDay;
            if (hour < 0 || hour >= hoursPerDay) hour = 0;
        }
        if (day > maxDay) {
            years += 1;
            day = 1;
        }
        return { year: departure.year + years, day, hour };
    }
    function journey(routeResult: any, departure: any, calendar: any, width: number) { return { ...routeResult, pts: Array.from(routeResult.pts), pointDays: Array.from(routeResult.pointDays), departure: { ...departure }, arrival: dateAfter(departure, routeResult.days, calendar), calendar: { daysPerYear: calendar.daysPerYear, hoursPerDay: calendar.hoursPerDay }, width }; }
    function journeyAt(trip: any, elapsedDays: number) { const j = trip.journey; if (!j || !j.pts.length)
        return null; const elapsed = Math.max(0, Math.min(j.days, elapsedDays)), times = j.pointDays; let hi = times.length - 1, lo = 0; while (lo < hi) {
        const m = (lo + hi + 1) >>> 1;
        if (times[m] <= elapsed)
            lo = m;
        else
            hi = m - 1;
    } const next = Math.min(lo + 1, times.length - 1), f = times[next] > times[lo] ? (elapsed - times[lo]) / (times[next] - times[lo]) : 0, x = j.pts[lo * 2] + (j.pts[next * 2] - j.pts[lo * 2]) * f, y = j.pts[lo * 2 + 1] + (j.pts[next * 2 + 1] - j.pts[lo * 2 + 1]) * f; return { x, y, progress: j.days ? elapsed / j.days : 1, elapsedDays: elapsed, remainingDays: j.days - elapsed, date: dateAfter(j.departure, elapsed, j.calendar) }; }
    G.Navigation = { maritimeEra, unlocks, tierAt, seaArcs, sailingDays, territory, travelProfile, buildNetwork, route, historyNetwork, historyRouter, dateAfter, journey, journeyAt };
})(typeof self !== 'undefined' ? self : globalThis);
