// 土壤（1.6.3）：按成土五因素在世界原网格上划分土类——母质（火山、河流冲积、盐湖与海岸）、气候（年均温、年降水、柯本带）、
// 地形（坡度、海拔、洼地）、生物（群系）与水文（河漫滩、三角洲、沼泽、冻土）。结果只由地形、气候与水系推出，换种子、改地形、
// 画河流后都会重新得出。肥力进入农业潜力（世界设定 sv ≥ 1 时）；旧世界仍按原规则推演，土壤图照常可看。
interface SoilHost {
    Climate: { isPolar(k: number): boolean; KOPPEN: readonly (readonly [string, ...unknown[]])[] };
    Soil: object;
}
(function (G: SoilHost) {
    'use strict';
    // [键, 名称, 配色, 基础肥力 0–1, pH, 典型土层厚度 cm, 简介]
    const TYPES: [string, string, string, number, number, number, string][] = [
        ['ice', '冰原与裸岩', '#eef2f5', 0, 0, 0, '冰盖与常年积雪之下没有成形的土壤'],
        ['cryosol', '冻土（冰沼土）', '#b7c2d6', 0.18, 5.6, 40, '多年冻土上的薄层土，夏季表层融化、排水不畅'],
        ['leptosol', '石质薄土', '#a9a196', 0.38, 6.6, 25, '陡坡与高山上的粗骨薄土，岩石近地表'],
        ['fluvisol', '冲积土', '#7fb7b0', 1, 7.1, 160, '河漫滩与三角洲上河水年年淤积的新土，深厚肥沃'],
        ['andosol', '火山灰土', '#9b6f8f', 0.95, 6.0, 110, '火山灰风化而成，疏松多孔，矿质养分丰富'],
        ['histosol', '泥炭沼泽土', '#5f6f5e', 0.38, 4.4, 130, '积水洼地里植物残体堆积成的泥炭，酸而贫瘠，需排水才能耕种'],
        ['solonchak', '盐碱土', '#e3b3cf', 0.14, 9.0, 60, '干旱区盐湖、洼地与海滨，蒸发把盐分留在表层'],
        ['aridisol', '荒漠土', '#ecd49a', 0.34, 8.3, 45, '干旱区的砂砾与钙积层土，有水灌溉才能种植'],
        ['kastanozem', '栗钙土', '#c99a64', 0.74, 7.8, 75, '半干旱草原土，腐殖质层较薄，宜牧，雨水足的年份可耕'],
        ['chernozem', '黑钙土（黑土）', '#4f3f33', 1, 7.1, 130, '温带草原下深厚的黑色腐殖质层，世上最肥的旱作土'],
        ['luvisol', '棕壤（淋溶土）', '#c7a27a', 0.86, 6.2, 110, '温带落叶林与地中海地区的棕色土，黏粒下移，耕性良好'],
        ['podzol', '灰化土', '#cfc3d3', 0.48, 4.5, 60, '寒湿针叶林下强烈淋洗的酸性土，表层灰白'],
        ['acrisol', '红壤', '#e3a061', 0.6, 5.0, 170, '亚热带湿润区的红色酸性土，铁铝富集，需施肥改良'],
        ['ferralsol', '砖红壤', '#c4573c', 0.5, 4.8, 320, '热带雨林下长期风化的铁铝土，深厚而养分少'],
        ['vertisol', '变性土（黑黏土）', '#7d6a83', 0.8, 7.6, 110, '干湿季分明的平原上的胀缩黏土，干裂湿黏，肥力较高'],
        ['rendzina', '石灰土', '#b8b69d', 0.68, 7.9, 36, '喀斯特灰岩上富钙的薄层土，岩隙漏水，深耕受限']
    ];
    const T = Object.fromEntries(TYPES.map((t: [string, ...unknown[]], i: number) => [t[0], i]));
    const NONE = 255;
    interface SoilInput {
        P: GeologyWorld['P'];
        Cl: GeologyWorld['Cl'] & Record<'koppen' | 'biome' | 'snow' | 'frost' | 'dryStress' | 'wetStress' | 'thermalStress', ArrayLike<number>>;
        Hy: GeoHydroWorld['Hy'] & { lake: ArrayLike<number>; q: ArrayLike<number>; deltaSoft?: ArrayLike<number> };
        cfg?: GeoConfig;
        Geo?: GeoWorldData;
        soloSoil?: ReturnType<typeof compute>;
    }
    const cache = new WeakMap<SoilInput['Hy'], { result: ReturnType<typeof compute>; geoEditRev: number; geoRev: number; surface: GeoWorldData['surface'] | undefined }>();
    const substrate = ({ cfg, Geo }: SoilInput) => Geo && Geo.geoV >= 2 && (cfg?.geoV ?? Geo.geoV) >= 2 ? Geo : undefined;
    const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // 旧规则（1.6.2 及以前的世界）：农业潜力里的“土壤”只按柯本带粗估
    const legacyFactor = (k: number) => k === 0 ? 0.6 : G.Climate.isPolar(k) ? 0.2 : 1;
    function compute(world: SoilInput) {
        const { P, Cl, Hy } = world, W = P.W, H = P.H, N = W * H, e = P.elev;
        const radius = world.cfg?.radius || 6400, cellKm = 2 * Math.PI * radius / W;
        const lake = Hy.lake, q = Hy.q, qth = Hy.qth || 1, filled = Hy.filled, wet = Hy.wetland, delta = Hy.deltaSoft;
        const land = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            land[i] = e[i] > 0 && !lake[i] && Cl.koppen[i] !== NONE ? 1 : 0;
        const cosL = new Float32Array(H);
        for (let y = 0; y < H; y++)
            cosL[y] = Math.max(0.05, Math.cos((90 - (y + 0.5) / H * 180) * Math.PI / 180));
        const at = (x: number, y: number) => y < 0 || y >= H ? -1 : y * W + ((x % W) + W) % W;
        // 坡度（米/公里）
        const slope = new Float32Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (!land[i])
                    continue;
                const l = e[at(x - 1, y)], r = e[at(x + 1, y)], u = e[at(x, Math.max(0, y - 1))], d = e[at(x, Math.min(H - 1, y + 1))];
                const gx = (Math.max(0, r) - Math.max(0, l)) / (2 * cellKm * cosL[y]), gy = (Math.max(0, d) - Math.max(0, u)) / (2 * cellKm);
                slope[i] = Math.hypot(gx, gy);
            }
        // 河漫滩：河道两侧低平处（大河更宽），只铺到不高出河面太多、坡度平缓的地方
        const plain = new Int8Array(N).fill(-1), ref = new Float32Array(N);
        let front = [];
        for (let i = 0; i < N; i++) {
            if (!land[i] || q[i] < qth * 1.5)
                continue;
            const r = q[i] >= qth * 30 ? 2 : q[i] >= qth * 6 ? 1 : 0;
            plain[i] = r;
            ref[i] = e[i];
            front.push(i);
        }
        for (let step = 0; step < 2 && front.length; step++) {
            const next = [];
            for (const i of front) {
                const b = plain[i] - 1;
                if (b < 0)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const j = at(x + dx, y + dy);
                        if (j < 0 || !land[j] || plain[j] >= b || slope[j] > 7 || e[j] > ref[i] + 60)
                            continue;
                        plain[j] = b;
                        ref[j] = ref[i];
                        next.push(j);
                    }
            }
            front = next;
        }
        // 火山：俯冲带火山弧约 260 km 内的火山灰（火山多落在岸外的海沟一侧，火山灰随风落到岸上的山地与平原）
        const volc = new Uint8Array(N), vr = Math.max(3, Math.round(260 / cellKm));
        for (const [vx, vy] of P.volcanoes || []) {
            const cy = Math.floor(vy);
            for (let dy = -vr; dy <= vr; dy++) {
                const y = cy + dy;
                if (y < 0 || y >= H)
                    continue;
                const rx = Math.min(W / 2, Math.ceil(vr / cosL[y]));
                for (let dx = -rx; dx <= rx; dx++) {
                    const ky = dy, kx = dx * cosL[y];
                    if (kx * kx + ky * ky <= vr * vr)
                        volc[at(Math.floor(vx) + dx, y)] = 1;
                }
            }
        }
        // 干旱区的湖滨（盐湖）
        const nearLake = new Uint8Array(N);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (!lake[i])
                    continue;
                for (let dy = -2; dy <= 2; dy++)
                    for (let dx = -2; dx <= 2; dx++) {
                        const j = at(x + dx, y + dy);
                        if (j >= 0)
                            nearLake[j] = 1;
                    }
            }
        const type = new Uint8Array(N).fill(NONE), fert = new Uint8Array(N), depth = new Uint16Array(N), ph = new Uint8Array(N);
        const geo = substrate(world);
        // 仅在悬河漫溢可及的闭流低地积盐，河道及冲积漫滩仍按原优先级成土。
        const saltPans = new Set<number>();
        if (geo && Hy.rivers) {
            const { cells, offs } = Hy.rivers;
            for (let r = 0; r < geo.rivers.count; r++) {
                if (geo.rivers.regime[r] !== 3) continue;
                for (let k = offs[r]; k < offs[r + 1]; k++) {
                    const j = cells[k];
                    if (j < 0 || j >= N) continue;
                    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
                        const i = at(j % W + dx, Math.floor(j / W) + dy);
                        if (i < 0 || !land[i] || e[i] > e[j] + 12 || slope[i] > 5) continue;
                        if (Hy.down?.[i] === -1 || (filled?.[i] ?? e[i]) > e[i] + 1 || (geo.surface.regolithAndConfidence[i] & 8))
                            saltPans.add(i);
                    }
                }
            }
        }
        const Ta = Cl.Tann, Pa = Cl.Pann, K = Cl.koppen, B = Cl.biome, snow = Cl.snow, frost = Cl.frost;
        for (let i = 0; i < N; i++) {
            if (!land[i])
                continue;
            const k = K[i], code = G.Climate.KOPPEN[k][0], t = Ta[i], p = Pa[i], s = slope[i], h = e[i], y = (i / W) | 0, x = i - y * W;
            const dry = Cl.dryStress[i] / 255, excess = Cl.wetStress[i] / 255;
            const arid = k === 3 || k === 4 || p < 260, semi = k === 5 || k === 6;
            let c;
            if (snow[i] === 2 || k === 21)
                c = T['ice'];
            else if (k === 20 || (code[0] === 'D' && code[2] === 'd') || frost[i] === 2)
                c = T['cryosol'];
            else if (s > 12 || (h > 3000 && (s > 5 || B[i] === 12)))
                c = T['leptosol'];
            else if (wet && wet[i] && (t < 8 || p > 1800) && dry < 0.55)
                c = T['histosol'];
            else if (plain[i] >= 0 || (wet && wet[i]) || (delta && delta[i] > 0.35))
                c = T['fluvisol'];
            else if ((arid || semi && p < 380) && (nearLake[i] || (filled && filled[i] - h > 3 && s < 3) || (h < 40 && s < 2 && coastal(x, y))))
                c = T['solonchak'];
            else if (geo && saltPans.has(i) && p < 650 && (arid || semi || dry > 0.45))
                c = T['solonchak'];
            else if (geo ? t >= 2 && p >= 350 && dry < 0.8 &&
                (volc[i] || (geo.surface.regolithAndConfidence[i] & 4) || (geo.surface.rockDisplay[i] & 15) === 4) : volc[i] && p >= 350)
                c = T['andosol'];
            else if (geo && (geo.surface.rockDisplay[i] & 15) === 6 && !(geo.surface.regolithAndConfidence[i] & 3) && p >= 260)
                c = T['rendzina'];
            else if (t > -3 && t < 7 && p > 550 && dry < 0.32 && s < 1.2 && h < 400)
                c = T['histosol'];
            else if (arid)
                c = T['aridisol'];
            else if (k === 5)
                c = s < 3 && p >= 450 && dry > 0.42 && excess > 0.28 ? T['vertisol'] : p >= 350 ? T['kastanozem'] : T['aridisol'];
            else if (k === 6)
                c = T['kastanozem'];
            else if (t > 14 && s < 2.5 && p >= 550 && p <= 2000 && dry > 0.48 && excess > 0.42)
                c = T['vertisol'];
            else if (k === 0)
                c = T['ferralsol'];
            else if (k === 1)
                c = p > 2000 ? T['ferralsol'] : T['acrisol'];
            else if (k === 2)
                c = s < 2.5 && p >= 650 && p < 1200 && dry > 0.42 && excess > 0.28 ? T['vertisol'] : p > 1600 ? T['ferralsol'] : T['acrisol'];
            else if ((code[0] === 'D' || code[0] === 'C') && code[2] === 'c')
                c = T['podzol'];
            else if (code[0] === 'D')
                c = B[i] === 2 ? T['podzol'] : B[i] === 3 ? T['chernozem'] : T['luvisol'];
            else if (k === 9 || k === 11)
                c = t >= 15 && p >= 1000 ? T['acrisol'] : B[i] === 3 ? T['chernozem'] : T['luvisol'];
            else
                c = B[i] === 3 ? T['chernozem'] : T['luvisol'];
            const D = TYPES[c], thin = c === T['leptosol'] ? 1 - 0.3 * smooth(12, 40, s) : 1 - 0.35 * smooth(4, 12, s);
            type[i] = c;
            // 湿季盈水在坡地侵蚀表土，在湿热、少旱的老土上加重淋洗。
            const erosion = excess * smooth(1, 12, s) * 0.17;
            const leaching = excess * (1 - dry) * (c === T['acrisol'] || c === T['ferralsol'] || c === T['podzol'] ? 0.13 : 0);
            const salt = c === T['solonchak'] || c === T['aridisol'] ? dry * 0.16 : 0;
            fert[i] = Math.round(255 * D[3] * thin * (1 - erosion - leaching - salt));
            depth[i] = Math.round(D[5] * thin * (1 - erosion));
            // Surface pH responds to climatic leaching and base accumulation even within one soil group.
            // Parent material remains a first-order influence in peat, saline soils and volcanic ash.
            if (c !== T['ice']) {
                const moistureRatio = p / (400 + 19 * Math.max(0, t));
                const regionalPh = 7.8 - 2.45 * smooth(0.30, 1.65, moistureRatio);
                const material = c === T['rendzina'] ? 0.8 : c === T['histosol'] || c === T['solonchak'] || c === T['andosol'] ? 0.56 : 0.36;
                ph[i] = Math.round(10 * (material * D[4] + (1 - material) * regionalPh + salt * 0.55 - leaching));
            }
        }
        function coastal(x: number, y: number) {
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const j = at(x + dx, y + dy);
                    if (j >= 0 && e[j] <= 0 && !lake[j])
                        return true;
                }
            return false;
        }
        // 各土类按真实面积（纬度加权）所占陆地份额
        const used = new Float64Array(geo ? TYPES.length : T['rendzina']);
        let area = 0;
        for (let i = 0; i < N; i++)
            if (type[i] !== NONE) {
                const a = cosL[(i / W) | 0];
                used[type[i]] += a;
                area += a;
            }
        for (let c = 0; c < used.length; c++)
            used[c] = area ? used[c] / area : 0;
        return { W, H, type, fert, depth, ph, used, P, Cl, radius };
    }
    // 同一水系结果只算一次（地图、农业潜力、悬停查询共用）
    function of(world: SoilInput) {
        if (world && world.soloSoil)
            return world.soloSoil;
        const radius = world.cfg?.radius || 6400;
        const geo = substrate(world), geoEditRev = world.cfg?.geoEditRev ?? 0, geoRev = geo?.rev ?? 0;
        let r = cache.get(world.Hy);
        if (!r || r.result.P !== world.P || r.result.Cl !== world.Cl || r.result.radius !== radius ||
            r.geoEditRev !== geoEditRev || r.geoRev !== geoRev || r.surface !== geo?.surface) {
            r = { result: compute(world), geoEditRev, geoRev, surface: geo?.surface };
            cache.set(world.Hy, r);
        }
        return r.result;
    }
    // 人文网格（世界网格的一半）上的土壤肥力：取 2×2 原格中陆地格的平均
    function coarseFertility(world: SoilInput, cw: number, ch: number) {
        const S = of(world), out = new Float32Array(cw * ch), FW = S.W;
        for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
                let sum = 0, n = 0;
                for (let k = 0; k < 4; k++) {
                    const j = (2 * y + (k >> 1)) * FW + 2 * x + (k & 1);
                    if (S.type[j] !== NONE) {
                        sum += S.fert[j];
                        n++;
                    }
                }
                out[y * cw + x] = n ? sum / n / 255 : 0;
            }
        return out;
    }
    function sample(world: SoilInput, fi: number) {
        const S = of(world), c = S.type[fi];
        if (c === NONE)
            return null;
        const { Cl } = world;
        return { type: c, fert: S.fert[fi] / 255, depth: S.depth[fi], ph: S.ph[fi] / 10,
          dryStress: Cl.dryStress[fi] / 255, wetStress: Cl.wetStress[fi] / 255, thermalStress: Cl.thermalStress[fi] / 255 };
    }
    // 人文农业承载与单项种植产量使用同一条肥力响应曲线。
    const cropResponse = (fertility: number) => Math.pow(Math.min(1, 0.15 + 0.95 * fertility), 0.78);
    G.Soil = { TYPES, NONE, of, coarseFertility, cropResponse, sample, legacyFactor };
})((typeof self !== 'undefined' ? self : this) as typeof globalThis & SoilHost);
