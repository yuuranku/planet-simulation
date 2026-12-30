/* 海洋生态与港址。风矢量采用东、北为正，网格行号向南。 */
(function (G: { Ocean: OceanModule }) {
    'use strict';
    const unit = (v: number) => Math.min(1, Math.max(0, v));
    const byte = (v: number) => Math.round(unit(v) * 255);
    function count(mask: number): number {
        let n = 0;
        for (let bits = mask; bits; bits &= bits - 1) n++;
        return n;
    }
    const angle = Math.PI / 6;
    // 春分季均值在 4 月。海水相对气温再滞后约半个月，年谐波保留正负相位。
    const phase = Float64Array.from({ length: 12 }, (_, i) => (i - 3.5) * angle);
    const cos = phase.map((t) => Math.cos(t)),
        sin = phase.map((t) => Math.sin(t)),
        semi = phase.map((t) => Math.cos(2 * t));
    const annual = 1.5 / (1 + Math.sqrt(3));
    // 常年海冰和历史升降温共用同一条月海温曲线。
    const freezing = -1.8;
    function annualCurve(t0: number, t1: number, t2: number, t3: number, anomaly: number, out: Float64Array) {
        const mean = (t0 + t1 + t2 + t3) / 4 + 0.12 * anomaly;
        const a = (t0 - t2) * annual * 0.84,
            b = (t1 - t3) * annual * 0.84,
            c = (t0 + t2 - t1 - t3) * 0.27;
        for (let m = 0; m < 12; m++) out[m] = mean + a * cos[m] + b * sin[m] + c * semi[m];
    }
    // 只重建航道经过的气候格。与 build 一样按真实海水格求均值，不让内陆气温替代海温。
    function iceMargins({ P, K, Cl, Geo }: RegionalWorld) {
        const { W, H, cW, cH } = P;
        const cache = new Map<number, Float32Array>();
        const curve = new Float64Array(12);
        return (j: number) => {
            const known = cache.get(j);
            if (known) return known;
            const out = new Float32Array(12).fill(-Infinity);
            cache.set(j, out);
            if (Geo.coarse.iceMonthMask[j] === 4095) return out;
            const x = j % cW,
                y = Math.floor(j / cW);
            const t = new Float32Array(4);
            let count = 0;
            for (let v = Math.ceil((y * H) / cH); v < ((y + 1) * H) / cH; v++) {
                for (let u = Math.ceil((x * W) / cW); u < ((x + 1) * W) / cW; u++) {
                    const i = v * W + u;
                    if (!Geo.surface.marineClass[i]) continue;
                    count++;
                    for (let s = 0; s < 4; s++) t[s] += Cl.Ts?.[s]?.[i] ?? K.T0?.[s]?.[j] ?? Cl.Tann[i];
                }
            }
            if (!count) return out;
            for (let s = 0; s < 4; s++) t[s] /= count;
            annualCurve(t[0], t[1], t[2], t[3], K.anomaly?.[j] ?? 0, curve);
            for (let m = 0; m < 12; m++) out[m] = curve[m] - freezing;
            return out;
        };
    }
    type Site = {
        cell: number;
        waterCell: number;
        shelter: number;
        depthM: number;
        channelDepthM: number;
        sediment: number;
        transfer: number;
        hinterland: number;
        iceMonthMask: number;
        risk: number;
        score: number;
    };
    function table(sites: Site[]): NaturalPortTable {
        return {
            count: sites.length,
            cell: Int32Array.from(sites, (s) => s.cell),
            waterCell: Int32Array.from(sites, (s) => s.waterCell),
            score: Uint8Array.from(sites, (s) => s.score),
            shelter: Uint8Array.from(sites, (s) => s.shelter),
            depthM: Uint16Array.from(sites, (s) => s.depthM),
            channelDepthM: Uint16Array.from(sites, (s) => s.channelDepthM),
            sediment: Uint8Array.from(sites, (s) => s.sediment),
            transfer: Uint8Array.from(sites, (s) => s.transfer),
            hinterland: Uint8Array.from(sites, (s) => s.hinterland),
            iceMonthMask: Uint16Array.from(sites, (s) => s.iceMonthMask),
            risk: Uint8Array.from(sites, (s) => s.risk)
        };
    }

    // 港池至外海至少连续四格。动态规划同时保存沿程最浅水深和各段冻期的并集；
    // 搜索从港池向外逐圈推进，跨越浅滩时吃水上限随之降低。
    function ports(
        world: GeologyWorld,
        marine: Uint8Array,
        coast: Uint8Array,
        ice: Uint16Array,
        radius: number,
        tectonics?: GeoTectonics
    ): NaturalPortTable {
        const { P, Cl, Hy } = world;
        const { W, H, cW, cH, elev } = P;
        const coarse = (i: number) => Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
        const reach = Math.max(1, Math.min(4, Math.floor(Math.min(W, H) / 3)));
        const span = reach * 2 + 1,
            center = reach * (span + 1);
        const depths = new Float32Array(span * span),
            frozen = new Uint16Array(span * span);
        const sites = new Map<number, Site>();
        const rowMetres = (1000 * Math.PI * radius) / H;
        // 用陆侧邻域坡度和可到达的河流淡水修正腹地。海上孤礁、陡岸不因港池深而成为良港。
        function access(cell: number) {
            const x = cell % W,
                y = Math.floor(cell / W);
            const cos = Math.sin(((y + 0.5) * Math.PI) / H);
            let suitable = 0,
                q = Hy.q?.[cell] ?? 0;
            for (let v = -1; v <= 1; v++) {
                if (y + v < 0 || y + v >= H) continue;
                for (let u = -1; u <= 1; u++) {
                    if (!u && !v) continue;
                    const i = (y + v) * W + ((x + u + W) % W);
                    if (elev[i] <= 0 || marine[i] || Hy.lake?.[i] || Cl.snow?.[i] === 2) continue;
                    const rise = Math.abs(elev[i] - elev[cell]);
                    const slope = rise / (rowMetres * Math.hypot(cos * u, v));
                    const walk = 1 / (1 + (slope / 0.045) ** 2);
                    suitable += walk;
                    q = Math.max(q, walk * (Hy.q?.[i] ?? 0));
                }
            }
            const fresh = unit(Cl.Pann[cell] / 950 + q / Math.max(1, Hy.qth ?? 1));
            return unit(suitable / 5) * (1 - unit(elev[cell] / 600)) * (0.35 + 0.65 * fresh);
        }
        function approach(i: number) {
            depths.fill(0);
            const x = i % W,
                y = Math.floor(i / W);
            depths[center] = -elev[i];
            frozen[center] = ice[coarse(i)];
            let bestDepth = 0,
                mask = 4095,
                land = 0,
                valid = 0;
            for (let ring = 1; ring <= reach; ring++) {
                for (let dx = -ring; dx <= ring; dx++) {
                    const dy = ring - Math.abs(dx);
                    for (let v = -dy; v <= dy; v += Math.max(1, 2 * dy)) {
                        if (y + v < 0 || y + v >= H) continue;
                        const j = (y + v) * W + ((x + dx + W) % W);
                        valid++;
                        if (!marine[j]) {
                            land++;
                            continue;
                        }
                        const k = center + dx + v * span;
                        const adjX = dx ? k - Math.sign(dx) : -1;
                        const adjY = v ? k - Math.sign(v) * span : -1;
                        if (Cl.snow?.[j] === 4) continue;
                        const local = ice[coarse(j)];
                        const a = adjX >= 0 && (frozen[adjX] | local) !== 4095 ? depths[adjX] : 0;
                        const b = adjY >= 0 && (frozen[adjY] | local) !== 4095 ? depths[adjY] : 0;
                        if (!a && !b) continue;
                        const from = a > b ? adjX : adjY;
                        const blocked = frozen[from] | local;
                        depths[k] = Math.max(0, Math.min(-elev[j], depths[from]));
                        frozen[k] = blocked;
                        if (ring === reach && -elev[j] >= 6 && depths[k] > bestDepth) {
                            bestDepth = depths[k];
                            mask = blocked;
                        }
                    }
                }
            }
            return { bestDepth, mask, shelter: unit((land / Math.max(1, valid) - 0.18) * 1.7) };
        }
        function consider(cell: number, waterCell: number) {
            if (
                !marine[waterCell] ||
                elev[waterCell] > -1 ||
                Cl.snow?.[waterCell] === 4 ||
                ice[coarse(waterCell)] === 4095
            )
                return;
            const { bestDepth, mask, shelter } = approach(waterCell);
            if (bestDepth < 1) return;
            const depth = -elev[waterCell];
            const sediment = unit(Hy.plume?.[waterCell] ?? 0);
            const transfer = unit(Math.log1p((Hy.q?.[cell] ?? 0) / Math.max(1, Hy.qth ?? 1)) / 3);
            const hinterland = access(cell);
            const hazard = (marine[waterCell] & 15) === 7;
            const lat = Math.abs(90 - (180 * (Math.floor(cell / W) + 0.5)) / H);
            const storm = unit((Cl.Tann[waterCell] - 18) / 9) * unit(1 - Math.abs(lat - 20) / 20);
            const low = unit(1 - elev[cell] / 25);
            const surge = low * (0.42 + 0.58 * unit(depth / 120));
            const i = coarse(waterCell);
            const tsunami =
                tectonics?.boundary[i] === 1 && tectonics.polarity[i] < 3 ? (tectonics.strength[i] / 255) * low : 0;
            const risk = unit(
                (0.54 * storm + 0.46 * surge) * (1 - 0.55 * shelter) + 0.52 * tsunami + Number(hazard) * 0.7
            );
            const score = byte(
                (0.12 +
                    0.26 * shelter +
                    0.21 * unit(depth / 14) +
                    0.17 * unit(bestDepth / 12) +
                    0.1 * transfer +
                    0.14 * hinterland) *
                    (0.45 + 0.55 * unit(bestDepth / 7)) *
                    (1 - 0.5 * sediment) *
                    (1 - (0.64 * count(mask)) / 12) *
                    (1 - 0.44 * risk)
            );
            if (!score) return;
            coast[cell] = Math.max(coast[cell], Math.max(1, Math.round((15 * score) / 255)) << 4);
            const c = coarse(cell);
            if ((sites.get(c)?.score ?? 0) >= score) return;
            sites.set(c, {
                cell,
                waterCell,
                score,
                shelter: byte(shelter),
                depthM: Math.round(depth),
                channelDepthM: Math.floor(bestDepth),
                sediment: byte(sediment),
                transfer: byte(transfer),
                hinterland: byte(hinterland),
                iceMonthMask: mask,
                risk: byte(risk)
            });
        }
        const lakes = P.editedLakes || P.terrainImport?.lakes;
        for (let i = 0; i < W * H; i++) {
            if (elev[i] <= 0 || elev[i] > 600 || Hy.lake?.[i] || lakes?.[i] || Cl.snow?.[i] === 2) continue;
            const x = i % W;
            consider(i, x ? i - 1 : i + W - 1);
            consider(i, x === W - 1 ? i - W + 1 : i + 1);
            if (i >= W) consider(i, i - W);
            if (i < W * (H - 1)) consider(i, i + W);
        }
        return table([...sites.values()]);
    }

    function build(world: GeologyWorld, cfg: GeologyConfig, tectonics?: GeoTectonics): OceanFields {
        const { P, Hy, K, Cl } = world;
        const { W, H, cW, cH, elev } = P;
        const marineClass = new Uint8Array(W * H),
            coastAndAquifer = new Uint8Array(W * H);
        const cN = cW * cH,
            upwSeason = new Uint8Array(4 * cN),
            iceMonthMask = new Uint16Array(cN);
        const known = P.editedLakes || P.terrainImport?.lakes;
        const water = new Uint16Array(cN),
            permanent = new Uint16Array(cN);
        const seasons = Array.from({ length: 4 }, () => new Float32Array(cN));
        const coarse = (i: number) => Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
        for (let i = 0; i < marineClass.length; i++) {
            if (elev[i] > 0 || Hy.lake?.[i] || known?.[i]) continue;
            const c = coarse(i);
            marineClass[i] = 1;
            water[c]++;
            if (Cl.snow?.[i] === 4) permanent[c]++;
            for (let s = 0; s < 4; s++) seasons[s][c] += Cl.Ts?.[s]?.[i] ?? K.T0?.[s]?.[c] ?? Cl.Tann[i];
        }
        const curve = new Float64Array(12);
        const coldest = new Float32Array(cN),
            nutrient = new Float32Array(cN);
        const km = (Math.PI * cfg.radius) / cH;
        const signed = (i: number) => (K.distOcean?.[i] ?? 0) - (K.distLand?.[i] ?? 0);
        const anomaly = (i: number) => K.anomaly?.[i] ?? 0;
        const upwelling = cfg.geoMods?.['geo.upwelling'] ?? 1;
        const productivity = cfg.geoMods?.['geo.productivity'] ?? 1;
        const retro = cfg.retro ? -1 : 1;
        for (let y = 0; y < cH; y++) {
            const lat = Math.PI * (0.5 - (y + 0.5) / cH),
                dx = Math.max(0.03, Math.cos(lat));
            const sign = Math.sign(Math.sin(lat)) * retro,
                equator = Math.exp(-((lat * 13) ** 2));
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                if (!water[i]) continue;
                const east = x === cW - 1 ? i - cW + 1 : i + 1,
                    west = x ? i - 1 : i + cW - 1;
                const north = y ? i - cW : i,
                    south = y + 1 < cH ? i + cW : i;
                // 海岸梯度原指向内陆。负梯度转为东、北坐标系下的离岸方向。
                const gx = (signed(west) - signed(east)) / (2 * km * dx);
                const gy = (signed(south) - signed(north)) / (2 * km);
                const norm = Math.hypot(gx, gy);
                const local =
                    (unit(norm) * (1 - equator) * Math.exp(-(K.distLand?.[i] ?? 0) / 210)) / Math.max(norm, 0.001);
                let up = 0;
                for (let s = 0; s < 4; s++) {
                    const u = K.U?.[s]?.[i] ?? 0,
                        v = K.V?.[s]?.[i] ?? 0;
                    const wind = Math.hypot(u, v);
                    const offshore = local * Math.max(0, sign * (v * gx - u * gy));
                    const divergence = equator * Math.max(0, -u * retro);
                    const intensity = byte((upwelling * wind * (offshore + divergence)) / 80);
                    upwSeason[cN * s + i] = intensity;
                    up += intensity / 1020;
                    seasons[s][i] /= water[i];
                }
                const t0 = seasons[0][i],
                    t1 = seasons[1][i],
                    t2 = seasons[2][i],
                    t3 = seasons[3][i];
                annualCurve(t0, t1, t2, t3, anomaly(i), curve);
                let mask = 0,
                    min = Infinity;
                for (let m = 0; m < 12; m++) {
                    const t = curve[m];
                    if (t < freezing) mask |= 1 << m;
                    min = Math.min(min, t);
                }
                iceMonthMask[i] = permanent[i] === water[i] ? 4095 : mask;
                coldest[i] = min;
                const front = unit(
                    Math.hypot((anomaly(east) - anomaly(west)) / dx, anomaly(north) - anomaly(south)) / 5
                );
                const light = 0.55 + 0.45 * dx;
                nutrient[i] =
                    (0.1 + 0.69 * up + 0.18 * front + 0.15 * unit(-anomaly(i) / 4)) *
                    light *
                    (1 - count(iceMonthMask[i]) / 12);
            }
        }
        const M = cfg.magic?.enabled ? world.M : null;
        const magic = new Uint8Array(cN);
        for (const site of M?.sites ?? []) {
            const my = Math.max(0, Math.min(cH - 1, Math.floor((site.y * cH) / H)));
            const mx = ((Math.floor((site.x * cW) / W) % cW) + cW) % cW;
            const c = my * cW + mx;
            if (site.proto === 'magic-storm' || site.proto === 'magic-maelstrom') magic[c] = 7;
            else if (site.proto === 'magic-spring' || site.proto === 'magic-hub') magic[c] = 6;
        }
        for (let i = 0; i < marineClass.length; i++) {
            if (!marineClass[i]) continue;
            const c = coarse(i),
                depth = -elev[i],
                plume = unit(Hy.plume?.[i] ?? 0);
            const shelf = depth <= 200,
                ice = iceMonthMask[c],
                t = Cl.Tann[i];
            const frozen = Cl.snow?.[i] === 4 || ice === 4095;
            const coral = depth <= 60 && coldest[c] > 20 && t > 20 && plume < 0.18;
            const kelp = depth <= 80 && t > 3 && t < 19;
            const divergent = tectonics
                ? tectonics.boundary[c] === 2 && tectonics.strength[c] >= 89
                : (((P.tectonic?.[c] ?? 0) >> 4) & 3) === 2;
            const ridge = M && divergent && (M.mana?.[c] ?? 0) > 58;
            const eco = frozen
                ? 5
                : M?.surface?.zone[i] === 1
                  ? 7
                  : magic[c] || (ridge && depth > 350 ? 6 : ice ? 5 : coral ? 3 : kelp ? 4 : shelf ? 2 : 1);
            const nutrients = nutrient[c] + 0.28 * 4 * plume * (1 - plume);
            const temp = unit(1.18 - Math.abs(t - 13) / 40);
            const prod = frozen
                ? 0
                : unit((nutrients * (shelf ? 1.12 : 0.77) + (shelf ? 0.21 : 0.01)) * (1 - plume * 0.39) * temp);
            marineClass[i] = eco | (Math.round(15 * unit(prod * productivity)) << 4);
        }
        return {
            marineClass,
            coastAndAquifer,
            iceMonthMask,
            upwSeason,
            ports: ports(world, marineClass, coastAndAquifer, iceMonthMask, cfg.radius, tectonics)
        };
    }
    /** 按可达海域分配渔获。每个海格先归一化所有港口的捕捞权重，再扣除各航道的冬封份额。
     * 人口选址用可供养人数，历史库存用等效面积 km²，海格按球面纬带计算。 */
    function harvest(
        geo: GeoWorldData,
        era: number,
        size: number,
        portIndex: (cell: number) => number,
        people: boolean
    ) {
        const supply = new Float64Array(size);
        if (geo.geoV < 2 || !geo.ports.count) return supply;
        const { W, H, cW, cH, radius } = geo.identity;
        const {
            ports,
            surface: { marineClass },
            coarse: { iceMonthMask }
        } = geo;
        const age = era >= 2 ? 2 : era >= 1 ? 1 : 0;
        const range = [55, 95, 155][age],
            draft = [1, 2, 3][age],
            yieldPerKm2 = people ? [0.31, 0.38, 0.46][age] : 1;
        const km = (Math.PI * radius) / H;
        const area = Float64Array.from(
            { length: H },
            (_, y) =>
                radius *
                radius *
                ((2 * Math.PI) / W) *
                (Math.cos((y * Math.PI) / H) - Math.cos(((y + 1) * Math.PI) / H))
        );
        // 以定点数累计捕捞能力，两遍分母与各港份额精确对应；每粗格一港，满图仍在 32 位以内。
        const demand = new Uint32Array(W * H);
        const mask = (i: number) =>
            iceMonthMask[Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W)];
        // 只沿连通海水四邻域推进，不越过地峡；采用最小堆 Dijkstra 并复用单次扫描缓存，避免高纬东西短步长下的重复入队暴涨。
        const path = new Map<number, { distance: number; blocked: number }>();
        const heapCell: number[] = [];
        const heapDist: number[] = [];
        function heapPush(cell: number, dist: number) {
            let idx = heapCell.length;
            heapCell.push(cell);
            heapDist.push(dist);
            while (idx > 0) {
                const parent = (idx - 1) >> 1;
                if (heapDist[parent] <= dist) break;
                heapCell[idx] = heapCell[parent];
                heapDist[idx] = heapDist[parent];
                idx = parent;
            }
            heapCell[idx] = cell;
            heapDist[idx] = dist;
        }
        function visit(start: number, frozen: number, reach: number) {
            path.clear();
            heapCell.length = 0;
            heapDist.length = 0;
            path.set(start, { distance: 0, blocked: frozen | mask(start) });
            heapPush(start, 0);
            while (heapCell.length > 0) {
                const i = heapCell[0];
                const poppedDist = heapDist[0];
                const lastC = heapCell.pop()!;
                const lastD = heapDist.pop()!;
                if (heapCell.length > 0) {
                    let idx = 0;
                    const len = heapCell.length;
                    while (true) {
                        const l = idx * 2 + 1;
                        if (l >= len) break;
                        const r = l + 1;
                        const s = r < len && heapDist[r] < heapDist[l] ? r : l;
                        if (heapDist[s] >= lastD) break;
                        heapCell[idx] = heapCell[s];
                        heapDist[idx] = heapDist[s];
                        idx = s;
                    }
                    heapCell[idx] = lastC;
                    heapDist[idx] = lastD;
                }
                const route = path.get(i)!;
                if (poppedDist > route.distance) continue;
                const x = i % W,
                    y = Math.floor(i / W);
                const ewStep = area[y] / km;
                for (let dir = 0; dir < 4; dir++) {
                    let j: number;
                    let step: number;
                    if (dir === 0) {
                        if (y === 0) continue;
                        j = i - W;
                        step = km;
                    } else if (dir === 1) {
                        if (y === H - 1) continue;
                        j = i + W;
                        step = km;
                    } else if (dir === 2) {
                        j = x ? i - 1 : i + W - 1;
                        step = ewStep;
                    } else {
                        j = x === W - 1 ? i - W + 1 : i + 1;
                        step = ewStep;
                    }
                    if (!marineClass[j]) continue;
                    const distance = route.distance + step;
                    if (distance > reach || distance >= (path.get(j)?.distance ?? Infinity)) continue;
                    const blocked = route.blocked | mask(j);
                    if (blocked === 4095) continue;
                    path.set(j, { distance, blocked });
                    heapPush(j, distance);
                }
            }
        }
        const cached: {
            port: number;
            reach: number;
            score: number;
            cells: Int32Array;
            dists: Float32Array;
            blocked: Uint16Array;
        }[] = [];
        for (let p = 0; p < ports.count; p++) {
            const port = portIndex(ports.cell[p]);
            const start = ports.waterCell[p];
            if (
                port < 0 ||
                !marineClass[start] ||
                !ports.channelDepthM[p] ||
                (ports.iceMonthMask[p] | mask(start)) === 4095
            )
                continue;
            const reach = ports.channelDepthM[p] < draft ? 55 : range;
            const score = ports.score[p];
            visit(start, ports.iceMonthMask[p], reach);
            const countN = path.size;
            const cells = new Int32Array(countN);
            const dists = new Float32Array(countN);
            const blockedArr = new Uint16Array(countN);
            let k = 0;
            for (const [j, { distance, blocked }] of path) {
                cells[k] = j;
                dists[k] = distance;
                blockedArr[k] = blocked;
                k++;
                const effort = Math.round((4096 * (0.25 + score / 255)) / (1 + (3 * distance) / reach));
                demand[j] += effort;
            }
            cached.push({ port, reach, score, cells, dists, blocked: blockedArr });
        }
        for (const item of cached) {
            const { port, reach, score, cells, dists, blocked } = item;
            for (let k = 0; k < cells.length; k++) {
                const j = cells[k];
                const effort = Math.round((4096 * (0.25 + score / 255)) / (1 + (3 * dists[k]) / reach));
                const capacity = area[Math.floor(j / W)] * yieldPerKm2 * ((marineClass[j] >> 4) / 15);
                supply[port] += capacity * (1 - count(blocked[k]) / 12) * (effort / demand[j]);
            }
        }
        return supply;
    }

    function fishery(geo: GeoWorldData, domain: Uint8Array, era: number) {
        const { W } = geo.identity;
        return harvest(
            geo,
            era,
            domain.length,
            (i) => {
                const cell = (Math.floor(i / W) >> 1) * (W / 2) + ((i % W) >> 1);
                return domain[cell] ? cell : -1;
            },
            true
        );
    }
    function fishingArea(geo: GeoWorldData, era: number, count: number, region: (cell: number) => number) {
        return harvest(geo, era, count, (i) => region(i) || -1, false);
    }
    G.Ocean = { build, fishery, fishingArea, iceMargins };
})(globalThis);
