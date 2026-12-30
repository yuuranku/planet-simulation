/* 地质底图。除构造摘要外，所有输入只读，独立噪声流不推进世界生成器的随机状态。 */
(function (G: { Geology: GeologyModule; NoiseCore: NoiseCoreApi }) {
    'use strict';

    const resources = [
        'salt',
        'copper',
        'tin',
        'iron',
        'coal',
        'oil',
        'sulfur',
        'nitrate',
        'precious',
        'stone',
        'clay',
        'mana'
    ] as const;
    const oreNames = ['盐泽', '铜岭', '锡脉', '铁山', '煤田', '油盆', '硫山', '硝原', '金脉', '石岭', '陶土原', '晶脉'];
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    const byte = (v: number) => Math.round(unit(v) * 255);
    const turn = 2 * Math.PI;
    const wrap = (x: number, w: number) => ((x % w) + w) % w;
    // 跨极点从相反经线折回。支持小网格及离极点多格的曲率探测。
    function at(x: number, y: number, w: number, h: number): number {
        const row = wrap(Math.floor(y), h * 2);
        return row < h ? row * w + wrap(Math.floor(x), w) : (2 * h - row - 1) * w + wrap(Math.floor(x + w / 2), w);
    }

    type Mode = GeologyFields['tectonicMode'];
    type Grid = GeologyWorld['P'];
    function source(P: Grid, low: number, high: number): Mode {
        if (high < low || high - low < 35) return 'minimal';
        if (P.terrainImport?.geology === 'surveyed' || P.terrainImport?.surveyed) return 'surveyed';
        if (P.tectonic && P.cores?.length) return 'procedural';
        if (P.tectonic || P.bSegs?.some((lines) => lines.length >= 4)) return 'hypothetical';
        return 'geomorphic';
    }

    // 地球的线段坐标是全图像素。先沿最短经差细分，再按球面距离栅格化。
    // 横跨板界两侧采集海陆与水深，陆架浅湾和深海沟采用不同权重。
    function survey(P: Grid, radius: number, t: GeoTectonics): void {
        const { W, H, cW, cH, elev } = P;
        const step = Math.PI / cH,
            km = step * radius;
        const cos = Float64Array.from({ length: cH }, (_, y) => Math.sin((y + 0.5) * step));
        const reach = Math.min(cH, Math.ceil(1200 / km) + 1);
        // 同一类板界的强度随球面距离单调下降，后续更远的采样点不会覆盖已记录的值。
        const nearest = new Float64Array(cW * cH);
        const lonOrigin = new Float64Array(cW).fill(NaN);
        const lonSinByColumn = new Float64Array(cW);
        const oceanSide = (x: number, y: number, ox: number, oy: number) => {
            let water = 0;
            for (const d of [60, 135, 240, 360]) {
                const z = elev[at(x + (ox * d) / km, y + (oy * d) / km, W, H)];
                if (z <= 0) water += 0.55 + 0.45 * unit(-z / 1000);
            }
            return water >= 2.1;
        };
        P.bSegs?.forEach((lines, kind) => {
            nearest.fill(Infinity);
            for (let k = 0; k + 3 < lines.length; k += 4) {
                const x = lines[k],
                    y = lines[k + 1];
                const dx = wrap(lines[k + 2] - x + W / 2, W) - W / 2,
                    dy = lines[k + 3] - y;
                const width = Math.max(0.01, Math.sin(((y + 0.5 * dy) * Math.PI) / H));
                const length = Math.hypot(dx * width, dy);
                if (!length) continue;
                const nx = ((-dy / length / width) * W) / cW,
                    ny = (((dx * width) / length) * H) / cH;
                const pieces = Math.ceil((2 * length * cW) / W);
                for (let part = 0; part < pieces; part++) {
                    const f = (part + 0.5) / pieces;
                    const px = x + dx * f,
                        py = y + dy * f;
                    const ox = (px * cW) / W,
                        oy = (py * cH) / H;
                    const a = oceanSide(px, py, nx, ny),
                        b = oceanSide(px, py, -nx, -ny);
                    const polarity = 3 - Number(a) - Number(b);
                    const originCos = Math.sin(oy * step);
                    for (let v = -reach; v <= reach; v++) {
                        const row = at(ox, oy + v, cW, cH),
                            cy = Math.floor(row / cW);
                        const base = cy * cW,
                            center = row - base,
                            latitudeWeight = originCos * cos[cy];
                        const span = Math.min(cW / 2, Math.ceil(reach / Math.sqrt(Math.max(0.0001, latitudeWeight))));
                        const latSin = Math.sin(((cy + 0.5 - oy) * step) / 2);
                        for (let u = -span; u <= span; u++) {
                            // span 最大半圈，折返一次即在图内。跨极点时 center 已由 at 移至对面经线。
                            const x = center + u;
                            const cx = x < 0 ? x + cW : x >= cW ? x - cW : x;
                            const i = base + cx;
                            if (lonOrigin[cx] !== ox) {
                                lonOrigin[cx] = ox;
                                lonSinByColumn[cx] = Math.sin(((cx + 0.5 - ox) * Math.PI) / cW);
                            }
                            const lonSin = lonSinByColumn[cx];
                            const hav = latSin * latSin + latitudeWeight * lonSin * lonSin;
                            if (hav >= nearest[i]) continue;
                            nearest[i] = hav;
                            const d = 2 * radius * Math.asin(Math.sqrt(unit(hav)));
                            if (d > 1200) continue;
                            const strength = byte(Math.exp(-d / (kind === 0 ? 425 : 280)));
                            if (strength <= t.strength[i]) continue;
                            t.boundary[i] = kind + 1;
                            t.polarity[i] = polarity;
                            t.strength[i] = strength;
                            t.volcanic[i] = kind === 0 && polarity < 3 ? byte(Math.exp(-(((d - 145) / 220) ** 2))) : 0;
                        }
                    }
                }
            }
        });
    }

    // 采用水文同一 down 图。每个汇流口等齐所有上游后仅结算一次，逆序还原闭流盆地。
    function drainage(down: ArrayLike<number>, order: Int32Array, degree: Uint8Array): number {
        const n = down.length;
        for (let i = 0; i < n; i++) {
            const j = down[i];
            if (j >= 0 && j < n) degree[j]++;
        }
        let size = 0;
        for (let i = 0; i < n; i++) if (!degree[i]) order[size++] = i;
        for (let k = 0; k < size; k++) {
            const j = down[order[k]];
            if (j >= 0 && j < n && --degree[j] === 0) order[size++] = j;
        }
        return size;
    }

    function transport(
        down: ArrayLike<number>,
        elev: ArrayLike<number>,
        order: Int32Array,
        size: number,
        flux: Float32Array | Float64Array,
        retention: Uint8Array,
        width: number,
        release: (i: number) => number,
        settle: (i: number, mass: number) => void
    ) {
        let eroded = 0,
            deposited = 0,
            exported = 0;
        flux.fill(0);
        retention.fill(0);
        for (let k = 0; k < size; k++) {
            const i = order[k],
                j = down[i],
                valid = j >= 0 && j < down.length;
            const drop = valid ? Math.max(0, elev[i] - elev[j]) : 0;
            const source = Math.max(0, release(i)),
                available = flux[i] + source;
            if (!available) continue;
            // 缓坡、陡转缓和弯道内侧泥沙滞留。增益只改变沉积分数，绝不改变物质量。
            const fraction = 0.035 + 0.69 / (1 + drop / 18) + 0.24 * (retention[i] / 255);
            const mass = elev[i] > 0 ? available * fraction : 0;
            eroded += source;
            deposited += mass;
            if (mass) settle(i, mass);
            if (!valid) {
                exported += available - mass;
                continue;
            }
            flux[j] += available - mass;
            const p = down[j];
            if (p < 0 || p >= down.length) continue;
            const relief = unit((drop - Math.max(0, elev[j] - elev[p])) / (drop + 35));
            let bend = 0;
            if (width) {
                const y = Math.floor(j / width),
                    cos = Math.sin(((y + 0.5) * Math.PI * width) / down.length);
                const ax = (wrap(j - i + width / 2, width) - width / 2) * cos,
                    ay = y - Math.floor(i / width);
                const bx = (wrap(p - j + width / 2, width) - width / 2) * cos,
                    by = Math.floor(p / width) - y;
                bend = unit(1 - (ax * bx + ay * by) / Math.max(1e-8, Math.hypot(ax, ay) * Math.hypot(bx, by)));
            }
            retention[j] = Math.max(retention[j], byte(0.65 * relief + 0.35 * bend));
        }
        return { eroded, deposited, exported };
    }
    const tracePlacer: GeologyModule['tracePlacer'] = (down, elev, erosion, deposit, width = 0) => {
        const n = down.length,
            order = new Int32Array(n);
        if (elev.length !== n || erosion.length !== n || deposit.length !== n) throw new RangeError('砂矿网格尺寸不符');
        const scratch = new Uint8Array(n);
        const size = drainage(down, order, scratch);
        if (size !== n) throw new RangeError('砂矿汇流存在环路');
        deposit.fill(0);
        return transport(
            down,
            elev,
            order,
            size,
            new Float64Array(n),
            scratch,
            width,
            (i) => erosion[i],
            (i, mass) => {
                deposit[i] = mass;
            }
        );
    };

    type Deposit = {
        resource: number;
        cell: number;
        grade: number;
        reserve: number;
        depth: number;
        origin: number;
        center: number;
    };
    const energy = [80, 183, 144, 235, 18, 42, 49, 65, 167, 38, 110, 212];
    const water = [5, 140, 181, 100, 65, 42, 30, 71, 228, 27, 100, 150];

    // ID 由矿种和空间锚点编码，截取显示名单或调整排序均不影响改名。
    function tables(rows: Deposit[], seed: number, rockDisplay: Uint8Array): Pick<GeologyFields, 'deposits' | 'belts'> {
        const count = rows.length;
        const materialKind = Uint8Array.from(rows, (r) => {
            const resource = resources[r.resource],
                rock = rockDisplay[r.cell];
            if (resource === 'stone') return (rock & 15) === 6 ? 2 : 1;
            if (resource === 'clay') return 3;
            if (resource === 'mana') return 3 + Math.max(1, rock >> 4);
            return 0;
        });
        const deposits: MineralDepositTable = {
            count,
            resource: Uint8Array.from(rows, (r) => r.resource),
            headCell: Int32Array.from(rows, (r) => r.cell),
            regionId: new Uint32Array(count),
            grade: Uint8Array.from(rows, (r) => r.grade),
            reserveClass: Uint8Array.from(rows, (r) => r.reserve),
            depthClass: Uint8Array.from(rows, (r) => r.depth),
            fuelNeed: Uint8Array.from(rows, (r) => (r.origin === 2 && r.resource === 0 ? 145 : energy[r.resource])),
            waterNeed: Uint8Array.from(rows, (r) => water[r.resource]),
            origin: Uint8Array.from(rows, (r) => r.origin),
            materialKind,
            extractionRisk: Uint8Array.from(rows, (r, k) => {
                const host = rockDisplay[r.cell] & 15;
                const magic = materialKind[k];
                const arcane = magic === 6 ? 0.16 : magic === 4 ? 0.37 : magic === 5 || magic === 7 ? 0.48 : 0;
                return byte(0.04 + 0.18 * r.depth + (host === 4 ? 0.21 : host === 6 ? 0.12 : 0) + arcane);
            })
        };
        const candidates = rows.filter((r) => r.grade >= 175 && r.reserve >= 2 && r.origin !== 2);
        candidates.sort((a, b) => b.reserve - a.reserve || b.grade - a.grade || a.center - b.center);
        const belts: MineralBelt[] = [];
        const used = new Set<string>();
        const prefixes = '青赤玄碧黄丹白紫漠沧苍琉素银鸣寒金玉远祁崇暮云天落龙凤凌涧月';
        const suffixes = '川原麓霞泽石岭峰洲丘山砂河渡池峪陂泉岩海峦谷渚坡林田朔川江沙';
        for (const r of candidates) {
            const code = r.center * resources.length + r.resource;
            const id = 'm_' + code.toString(36).padStart(6, '0');
            if (used.has(id)) continue;
            const draw = G.NoiseCore.mulberry32(seed ^ code);
            let name = '';
            do {
                name =
                    prefixes[Math.floor(draw() * prefixes.length)] +
                    suffixes[Math.floor(draw() * suffixes.length)] +
                    oreNames[r.resource];
            } while (used.has(name));
            used.add(name);
            used.add(id);
            belts.push({ id, name, cell: r.cell, resource: resources[r.resource], grade: r.grade });
            if (belts.length >= 24) break;
        }
        return { deposits, belts };
    }

    // 四邻域按实际海陆连通，不依赖前 90 大流域或历史区块。阈值 89/255 即 35%。
    function guarantee(
        world: GeologyWorld,
        radius: number,
        mask: Uint8Array,
        queue: Int32Array,
        res: GeologyFields['res'],
        rows: Deposit[]
    ) {
        const { P, Cl, Hy } = world;
        const { W, H, cW, cH, elev } = P;
        const dx = turn / W,
            dy = Math.PI / H;
        const area = Float64Array.from(
            { length: H },
            (_, y) => radius * radius * dx * (Math.cos(y * dy) - Math.cos((y + 1) * dy))
        );
        function add(cell: number, resource: 0 | 3) {
            if (cell < 0) return;
            const center = Math.floor((Math.floor(cell / W) * cH) / H) * cW + Math.floor(((cell % W) * cW) / W);
            const field = resource === 0 ? res.salt : res.iron;
            field[center] = Math.max(field[center], 92);
            rows.push({ resource, cell, grade: 92, reserve: 1, depth: 0, origin: 2, center });
        }
        const step = (i: number) => {
            if (mask[i] === 1) {
                mask[i] = 2;
                queue[size++] = i;
            }
        };
        let size = 0;
        for (let j = 0; j < mask.length; j++) {
            if (mask[j] !== 1) continue;
            size = 0;
            step(j);
            let habitable = 0,
                salt = -1,
                iron = -1,
                saltScore = 0,
                ironScore = 0;
            for (let h = 0; h < size; h++) {
                const i = queue[h],
                    x = i % W,
                    y = Math.floor(i / W);
                const left = x ? i - 1 : i + W - 1,
                    right = x + 1 < W ? i + 1 : i - W + 1;
                const north = y ? i - W : wrap(x + Math.floor(W / 2), W);
                const south = y + 1 < H ? i + W : (H - 1) * W + wrap(x + Math.floor(W / 2), W);
                step(left);
                step(right);
                step(north);
                step(south);
                const z = elev[i],
                    T = Cl.Tann[i],
                    rain = Cl.Pann[i];
                if (
                    Cl.snow?.[i] === 2 ||
                    T < -6 ||
                    T > 39 ||
                    z > 4200 ||
                    (rain < 120 && !(Hy.q?.[i] || Hy.wetland?.[i]))
                )
                    continue;
                habitable += area[y];
                const wood = (Cl.veg?.[i] ?? 0) > 68 || (rain > 670 && T > 6);
                const sun = T > 13 && rain < 1050;
                if (
                    z < 140 &&
                    (wood || sun) &&
                    (mask[left] === 0 || mask[right] === 0 || mask[north] === 0 || mask[south] === 0)
                ) {
                    const score = 2 - z / 140 + Number(sun) + Number(wood);
                    if (score > saltScore) {
                        saltScore = score;
                        salt = i;
                    }
                }
                const bog = Hy.wetland?.[i] && rain > 350;
                const laterite = T >= 21 && rain >= 1200 && z < 1400;
                if (bog || laterite) {
                    const score = 1 + Number(Boolean(bog)) + unit(rain / 2600);
                    if (score > ironScore) {
                        ironScore = score;
                        iron = i;
                    }
                }
            }
            if (habitable >= 120000) {
                add(salt, 0);
                add(iron, 3);
            }
        }
    }

    function extract(
        P: Grid,
        res: GeologyFields['res'],
        anchor: Int32Array,
        magicAnchor: Int32Array,
        placer: Record<'tin' | 'precious', Int32Array>,
        material: Uint8Array,
        rock: Uint8Array,
        cover: Uint8Array,
        mask: Uint8Array,
        queue: Int32Array,
        rows: Deposit[]
    ) {
        const { W, cW, cH } = P;
        const seen = new Uint8Array(cW * cH);
        const group = queue.subarray(0, cW * cH);
        // 跨粗格接续矿带时，同时验证两个陆地锚点间的细格连接。
        const joined = (i: number, j: number) => {
            if (i < 0 || j < 0) return false;
            const x = i % W,
                y = Math.floor(i / W),
                dx = wrap((j % W) - x + W / 2, W) - W / 2,
                dy = Math.floor(j / W) - y;
            const n = Math.max(Math.abs(dx), Math.abs(dy));
            for (let k = 1; k < n; k++) {
                const p = Math.round(y + (dy * k) / n) * W + wrap(Math.round(x + (dx * k) / n), W);
                if (mask[p] !== 2) return false;
            }
            return true;
        };
        resources.forEach((key, resource) => {
            const field = res[key],
                threshold = key === 'mana' ? 112 : 132;
            seen.fill(0);
            // 区域潜力确定矿带；露头优先选同一区域、陆路连通且岩性相符的最近格。
            // 深埋矿的母岩可以藏于表层之下。砂矿、沼铁和魔法矿仍保留各自的实际形成位置。
            const suited = (i: number) => {
                const host = rock[i] & 15;
                switch (key) {
                    case 'salt':
                        return host === 7;
                    case 'sulfur':
                    case 'copper':
                        return host === 4;
                    case 'tin':
                        return host === 3;
                    case 'precious':
                        return host === 3 || host === 4;
                    case 'iron':
                        return host <= 4;
                    case 'stone':
                        return host <= 4 || host === 6;
                    case 'coal':
                    case 'oil':
                        return host >= 5;
                    case 'clay':
                        return host === 5 || !!(cover[i] & 1);
                    default:
                        return true;
                }
            };
            const outcrop = (c: number) => {
                const start = anchor[c];
                if (suited(start)) return start;
                const col = c % cW,
                    row = Math.floor(c / cW);
                const right = Math.ceil(((col + 1) * W) / cW),
                    bottom = Math.ceil(((row + 1) * P.H) / cH);
                let best = start,
                    distance = Infinity;
                for (let y = Math.ceil((row * P.H) / cH); y < bottom; y++) {
                    for (let x = Math.ceil((col * W) / cW); x < right; x++) {
                        const i = y * W + x;
                        if (mask[i] !== 2 || !suited(i)) continue;
                        const d = (x - (start % W)) ** 2 + (y - Math.floor(start / W)) ** 2;
                        if (d < distance && joined(start, i)) {
                            best = i;
                            distance = d;
                        }
                    }
                }
                return best;
            };
            const connect = (a: number, b: number) => {
                if (b < 0 || b >= seen.length || seen[b] || field[b] < threshold || !joined(anchor[a], anchor[b]))
                    return;
                seen[b] = 1;
                group[length++] = b;
            };
            let length = 0;
            for (let c = 0; c < seen.length; c++) {
                if (seen[c] || field[c] < threshold || anchor[c] < 0) continue;
                length = 1;
                seen[c] = 1;
                group[0] = c;
                let grade = 0,
                    head = c,
                    sx = 0,
                    sy = 0,
                    sz = 0;
                for (let k = 0; k < length; k++) {
                    const i = group[k],
                        x = i % cW,
                        y = Math.floor(i / cW);
                    if (field[i] > grade) {
                        grade = field[i];
                        head = i;
                    }
                    const angle = ((y + 0.5) * Math.PI) / cH,
                        lon = ((x + 0.5) * turn) / cW;
                    const weight = Math.sin(angle) * field[i];
                    sx += Math.cos(lon) * Math.sin(angle) * weight;
                    sy += Math.sin(lon) * Math.sin(angle) * weight;
                    sz += Math.cos(angle) * weight;
                    connect(i, x ? i - 1 : i + cW - 1);
                    connect(i, x + 1 < cW ? i + 1 : i - cW + 1);
                    connect(i, i - cW);
                    connect(i, i + cW);
                }
                const center = at(
                    (Math.atan2(sy, sx) * cW) / turn,
                    (Math.atan2(Math.hypot(sx, sy), sz) * cH) / Math.PI,
                    cW,
                    cH
                );
                const river = key === 'tin' || key === 'precious' ? placer[key][head] : -1;
                const origin = river >= 0 ? 1 : key === 'mana' ? 4 : key === 'iron' && material[head] & 1 ? 2 : 0;
                const cell =
                    origin === 0
                        ? outcrop(head)
                        : river >= 0
                          ? river
                          : key === 'mana' && magicAnchor[head] >= 0
                            ? magicAnchor[head]
                            : anchor[head];
                const depth =
                    origin === 1 || origin === 2 || key === 'clay' || key === 'salt' || key === 'nitrate'
                        ? 0
                        : key === 'oil'
                          ? 3
                          : key === 'coal' && material[head] & 2
                            ? 2
                            : P.elev[cell] > 1300
                              ? 0
                              : 1;
                const reserve =
                    1 + Number(length >= 2) + Number(length >= 5) + Number(length >= 13) + Number(length >= 35);
                rows.push({ resource, cell, grade, reserve, depth, origin, center });
            }
        });
    }

    function bedrock(lava: number, orogen: number, evaporite: boolean, craton: boolean, carbonate: boolean) {
        if (lava > 0.32) return 4;
        if (orogen > 0.48) return 3;
        if (evaporite) return 7;
        if (craton) return 2;
        return carbonate ? 6 : 5;
    }

    // 区域成因只在粗网格存一份。细格对成因强度插值，再用当地地貌判岩性，不插值岩性编号。
    function refineSurface(
        world: GeologyWorld,
        scale: number,
        mask: Uint8Array,
        anchor: Int32Array,
        closed: Uint8Array,
        tectonics: GeoTectonics,
        regional: {
            lava: Uint8Array;
            orogen: Uint8Array;
            basin: Uint8Array;
            craton: Uint8Array;
            ancient: Uint8Array;
            dust: Uint8Array;
        },
        rock: Uint8Array,
        cover: Uint8Array
    ) {
        const {
            P: { W, H, cW, cH, elev },
            Hy,
            Cl
        } = world;
        const channel = Math.max(1, (Hy.qth ?? 1) * 0.55);
        // 限制不同图幅下的地形探测尺度。坡差以米计，格距以千米计。
        const span = Math.max(5, Math.min(40, scale));
        const bank = (i: number, z: number) => {
            if (mask[i] !== 1 || (Hy.q?.[i] ?? 0) < channel * 3) return false;
            const rise = z - elev[i];
            return rise >= 0 && rise <= 5 + 0.75 * span;
        };
        for (let y = 0; y < H; y++) {
            const gy = ((y + 0.5) * cH) / H - 0.5;
            const cy = Math.floor(gy),
                ty = gy - cy;
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (mask[i] !== 1) continue;
                const gx = ((x + 0.5) * cW) / W - 0.5;
                const cx = Math.floor(gx),
                    tx = gx - cx;
                const a = at(cx, cy, cW, cH),
                    b = at(cx + 1, cy, cW, cH);
                const c = at(cx, cy + 1, cW, cH),
                    d = at(cx + 1, cy + 1, cW, cH);
                // 海湖空格既不稀释陆地成因，也不作为裸岩坡差的低点。
                const wa = anchor[a] < 0 ? 0 : (1 - tx) * (1 - ty);
                const wb = anchor[b] < 0 ? 0 : tx * (1 - ty);
                const wc = anchor[c] < 0 ? 0 : (1 - tx) * ty;
                const wd = anchor[d] < 0 ? 0 : tx * ty;
                const inv = 1 / (255 * (wa + wb + wc + wd));
                const sample = (field: Uint8Array) =>
                    (field[a] * wa + field[b] * wb + field[c] * wc + field[d] * wd) * inv;

                const z = elev[i];
                const l = x ? i - 1 : i + W - 1,
                    r = x + 1 < W ? i + 1 : i - W + 1;
                const u = y ? i - W : at(x, -1, W, H),
                    v = y + 1 < H ? i + W : at(x, H, W, H);
                const west = mask[l] === 1 ? elev[l] : z,
                    east = mask[r] === 1 ? elev[r] : z;
                const north = mask[u] === 1 ? elev[u] : z,
                    south = mask[v] === 1 ? elev[v] : z;
                const rise = z - Math.min(z, west, east, north, south);
                const fall = Math.max(z, west, east, north, south) - z;
                const slope = unit((rise + fall) / (110 + 16 * span));
                const crest = unit((rise - 0.5 * fall) / (160 + 17 * span));
                const valley = unit((fall - rise) / (100 + 12 * span));
                const fault = sample(tectonics.strength);
                const exposure = Math.max(crest, slope * fault);
                const basin = unit(sample(regional.basin) + 0.28 * valley - 0.32 * exposure);
                const lava = sample(regional.lava) * (1 + 0.28 * exposure - 0.25 * valley);
                const orogen = Math.max(
                    sample(regional.orogen) * (1 - 0.34 * valley),
                    exposure * (0.36 + 0.36 * fault + 0.32 * unit(z / 1200))
                );
                const dry = unit(1 - Cl.Pann[i] / Math.max(240, 460 + 33 * Cl.Tann[i]));
                const evaporite =
                    !!closed[i] && dry > 0.51 && ((Hy.filled?.[i] ?? z) > z + 3 || (basin > 0.72 && slope < 0.4));
                const craton = sample(regional.craton) + 0.25 * exposure - 0.36 * valley > 0.5 && z < 1550;
                const carbonate = basin > 0.38 && sample(regional.ancient) > 0.63 && z < 1750;
                rock[i] |= bedrock(lava, orogen, evaporite, craton, carbonate);

                // 河槽看下游落差，漫滩只扩到紧邻大河、与河面相近的低岸，不能翻上峡谷壁。
                const j = Hy.down?.[i] ?? -1;
                const drop = j >= 0 && j < elev.length ? z - Math.max(0, elev[j]) : rise;
                const river = (Hy.q?.[i] ?? 0) > channel && drop < 12 + 2 * span;
                const floodplain = Hy.q && slope < 0.45 && (bank(l, z) || bank(r, z) || bank(u, z) || bank(v, z));
                const alluvium = Hy.wetland?.[i] || river || floodplain;
                const loess =
                    !alluvium && dry > 0.2 && dry < 0.76 && z < 1500 && sample(regional.dust) - 0.4 * slope > 0.61;
                cover[i] |=
                    (alluvium ? 1 : 0) |
                    (loess ? 2 : 0) |
                    (sample(tectonics.volcanic) > 0.52 ? 4 : 0) |
                    (evaporite ? 8 : 0);
            }
        }
    }

    function build(world: GeologyWorld, cfg: GeologyConfig): GeologyFields {
        const { P, Hy, Cl } = world;
        const { W, H, cW, cH, elev } = P;
        const n = W * H,
            cN = cW * cH;
        const coarse = (i: number) => Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
        const small = () => new Uint8Array(cN);
        const mask = new Uint8Array(n),
            rockDisplay = new Uint8Array(n),
            regolithAndConfidence = new Uint8Array(n);
        const anchor = new Int32Array(cN).fill(-1);
        const known = P.editedLakes || P.terrainImport?.lakes;
        let low = Infinity,
            high = -Infinity;
        for (let i = 0; i < n; i++) {
            if (Hy.lake?.[i] || known?.[i]) {
                mask[i] = 3;
                continue;
            }
            if (elev[i] <= 0) continue;
            mask[i] = 1;
            low = Math.min(low, elev[i]);
            high = Math.max(high, elev[i]);
            const c = coarse(i);
            if (anchor[c] === -1) anchor[c] = i;
        }
        const tectonicMode = source(P, low, high);
        // 高四位的 15 专用于用户手绘，程序生成的最高置信度为 14。
        const confidence =
            { procedural: 14, surveyed: 12, hypothetical: 9, geomorphic: 5, minimal: 1 }[tectonicMode] << 4;
        const tectonics: GeoTectonics = { boundary: small(), polarity: small(), strength: small(), volcanic: small() };
        if (tectonicMode === 'surveyed' || (tectonicMode === 'hypothetical' && !P.tectonic))
            survey(P, cfg.radius, tectonics);
        else if (tectonicMode !== 'minimal' && P.tectonic) {
            for (let i = 0; i < cN; i++) {
                const packed = P.tectonic[i];
                const kind = (packed >> 4) & 3,
                    pair = (packed >> 6) & 3;
                const force = byte((packed >>> 9) / 127);
                tectonics.boundary[i] = kind;
                tectonics.polarity[i] = pair;
                tectonics.strength[i] = force;
                if (kind === 1 && pair < 3 && packed & 256) tectonics.volcanic[i] = force;
            }
        }
        if (tectonicMode !== 'minimal')
            for (const v of P.volcanoes ?? []) {
                const i = at((v[0] * cW) / W, (v[1] * cH) / H, cW, cH);
                tectonics.volcanic[i] = 255;
            }
        const M = cfg.magic?.enabled ? world.M : null;
        const alt = small();
        const magicAnchor = new Int32Array(M ? cN : 0).fill(-1);
        for (const node of M?.nodes ?? [])
            if (node.power > 20) alt[at((node.x * cW) / W, (node.y * cH) / H, cW, cH)] = 1;
        for (const site of M?.sites ?? []) {
            const c = at((site.x * cW) / W, (site.y * cH) / H, cW, cH);
            if (site.proto === 'magic-crater') alt[c] = 2;
            if (site.proto === 'magic-spine') alt[c] = 4;
        }
        const order = new Int32Array(n),
            closed = new Uint8Array(n);
        const down = Hy.down;
        const size = down ? drainage(down, order, closed) : 0;
        if (down) {
            for (let k = size - 1; k >= 0; k--) {
                const i = order[k],
                    j = down[i];
                closed[i] = mask[i] === 0 ? 0 : j >= 0 && j < n ? closed[j] : 1;
            }
        }
        const material = small();
        const regional = {
            lava: small(),
            orogen: small(),
            basin: small(),
            craton: small(),
            ancient: small(),
            dust: small()
        };
        const res: GeologyFields['res'] = {
            salt: small(),
            copper: small(),
            tin: small(),
            iron: small(),
            coal: small(),
            oil: small(),
            sulfur: small(),
            nitrate: small(),
            precious: small(),
            stone: small(),
            clay: small(),
            mana: small()
        };
        const volcanicRock = cfg.geoMods?.['geo.volcanicRock'] ?? 1;
        const noise = G.NoiseCore.simplex3(cfg.seed ^ 0x47454f);
        const scale = (Math.PI * cfg.radius) / H;
        const reach = Math.max(1, Math.min(H / 5, Math.round(155 / scale)));
        for (let c = 0; c < cN; c++) {
            if (anchor[c] < 0) continue;
            const cx = c % cW,
                cy = Math.floor(c / cW);
            const center = Math.floor(((cy + 0.5) * H) / cH) * W + Math.floor(((cx + 0.5) * W) / cW);
            if (mask[center] === 1) anchor[c] = center;
            const i = anchor[c],
                x = i % W,
                y = Math.floor(i / W),
                z = elev[i];
            const lat = ((y + 0.5) * Math.PI) / H,
                lon = ((x + 0.5) * turn) / W;
            const side = Math.max(0.05, Math.sin(lat));
            const rx = Math.round(Math.min(W / 4, reach / side));
            const e = at(x + rx, y, W, H),
                w = at(x - rx, y, W, H);
            const u = at(x, y - reach, W, H),
                d = at(x, y + reach, W, H);
            const east = elev[e],
                west = elev[w],
                north = elev[u],
                south = elev[d];
            const sea = !mask[e] || !mask[w] || !mask[u] || !mask[d];
            const rowCurve = z - (east + west) / 2,
                colCurve = z - (north + south) / 2;
            const ridge = unit((Math.max(rowCurve, colCurve) + 0.28 * Math.abs(rowCurve - colCurve)) / 1350);
            const relief = unit(
                (Math.max(z, north, south, east, west) - Math.max(0, Math.min(z, north, south, east, west))) / 1450
            );
            const broad =
                Math.max(0, elev[at(x - 2 * rx, y, W, H)]) +
                Math.max(0, elev[at(x + 2 * rx, y, W, H)]) +
                Math.max(0, elev[at(x, y - 2 * reach, W, H)]) +
                Math.max(0, elev[at(x, y + 2 * reach, W, H)]);
            const basin = unit(0.35 + (broad / 4 - z) / 1200 + 0.4 * (1 - relief) - z / 5500);
            const uplift = unit((P.uplift?.[c] ?? 0) / 2500);
            if (tectonicMode === 'geomorphic') {
                tectonics.strength[c] = byte(0.55 * ridge * unit(z / 1200));
                if (sea && z > 400 && ridge > 0.45) tectonics.volcanic[c] = byte(0.42 * ridge);
            }
            const activity = tectonics.strength[c] / 255;
            const divergent = tectonics.boundary[c] === 2 ? activity : 0;
            const collision = tectonics.boundary[c] === 1 && tectonics.polarity[c] === 3 ? activity : 0;
            const arc = tectonics.boundary[c] === 1 && tectonics.polarity[c] < 3 ? activity : 0;
            const volcano = tectonics.volcanic[c] / 255;
            const lava = unit(volcanicRock * Math.max(volcano, arc * (0.64 + 0.36 * ridge)));
            const orogen = unit(Math.max(uplift, collision, ridge * unit(z / 1100), 0.8 * unit(z / 2300)));
            const shield = (P.tectonic?.[c] ?? 0) & 15;
            // 保留稳定陆块各项判据离阈值的余量，避免二值地盾插值后仍沿粗格中线切开。
            const basement =
                tectonicMode === 'procedural'
                    ? (shield + 0.5) / 8
                    : tectonicMode === 'geomorphic'
                      ? Math.min(z / 480, broad / 1400)
                      : z / 170;
            const stability = Math.min(basement, 1 - activity / 0.28, 1 - relief / 0.7, 1 - z / 3100, sea ? 0.4 : 1);
            const craton = stability > 0.5;
            const dry = unit(1 - Cl.Pann[i] / Math.max(240, 460 + 33 * Cl.Tann[i]));
            const damp = unit(Cl.Pann[i] / 1200);
            const saltLake = closed[i] && ((Hy.filled?.[i] ?? z) > z + 3 || basin > 0.72);
            const coast =
                !mask[at(x + 1, y, W, H)] ||
                !mask[at(x - 1, y, W, H)] ||
                !mask[at(x, y + 1, W, H)] ||
                !mask[at(x, y - 1, W, H)];
            const seawater = coast && z < 120 ? unit(1 - z / 150) : 0;
            const spherical = (freq: number, phase: number) =>
                unit(
                    0.5 +
                        0.7 *
                            noise(
                                Math.cos(lon) * side * freq + phase,
                                Math.sin(lon) * side * freq,
                                Math.cos(lat) * freq
                            )
                );
            const belt = spherical(11, 9),
                intrusion = spherical(19, 31),
                ancient = spherical(7, 65),
                fluid = spherical(23, 82);
            const carbonate = basin > 0.38 && ancient > 0.63 && z < 1750;
            const evaporite = dry > 0.51 && saltLake;
            regional.lava[c] = byte(lava);
            regional.orogen[c] = byte(orogen);
            regional.basin[c] = byte(basin);
            regional.craton[c] = byte(stability);
            regional.ancient[c] = byte(ancient);
            regional.dust[c] = sea ? 0 : byte(belt);
            const host = bedrock(lava, orogen, !!evaporite, craton, carbonate);
            const mana = (M?.mana?.[c] ?? 0) / 100;
            if (M) {
                if (!alt[c] && mana > 0.7) alt[c] = 1;
                res.mana[c] = byte(
                    alt[c] > 1 ? 0.91 : Math.max(alt[c] ? 0.68 : 0, unit((mana - 0.35) * 1.5) * (0.6 + 0.4 * fluid))
                );
            }
            if (tectonicMode === 'minimal') continue;
            // 构造/古地理先验 × 母岩适配 × 剥蚀或埋藏条件 × 连片空间场，末项为次生富集。
            const exposed = 0.62 + 0.38 * Math.max(relief, ridge),
                burial = unit(0.55 * basin + 0.45 * (1 - relief));
            const organic = unit(ancient * 0.85 + 0.15 * belt);
            const remelt = unit(0.92 * orogen + 0.42 * collision + 0.24 * relief) * (1 - 0.83 * lava);
            const peat = unit(1 - 2.75 * Math.abs(burial - 0.65));
            const seal = unit(burial * 1.45 - 0.36) * (0.45 + 0.55 * ancient);
            const bog = Hy.wetland?.[i] ? damp * 0.48 : 0;
            const laterite = unit((Cl.Tann[i] - 17) / 8) * unit((Cl.Pann[i] - 900) / 900) * 0.52;
            res.salt[c] = byte((saltLake ? 0.98 : 0.18 * basin) * dry * (0.66 + 0.34 * fluid) + seawater * dry * 0.77);
            res.copper[c] = byte(
                (1.36 * lava + 0.76 * divergent) * (0.77 + 0.23 * exposed) * (0.57 + 0.58 * fluid) +
                    0.49 * basin * belt * dry
            );
            res.tin[c] = byte(1.38 * remelt * (host === 3 ? 1 : 0.46) * exposed * (0.27 + 0.86 * intrusion));
            const primary = (craton ? 1.15 : host === 3 ? 0.42 : 0.12) * belt * exposed + 0.55 * lava * fluid;
            res.iron[c] = byte(primary + Math.max(bog, laterite));
            // 沼铁覆盖与深埋煤田可在同一粗格内独立存在。
            material[c] = Number(Math.max(bog, laterite) > primary) | (Number(burial > 0.72) << 1);
            res.coal[c] = byte(1.65 * basin * organic * peat * (0.4 + 0.6 * belt));
            res.oil[c] = byte(1.6 * basin * organic * seal * (0.36 + 0.64 * fluid));
            res.sulfur[c] = byte((1.26 * volcano + 0.8 * divergent) * (0.6 + 0.4 * fluid));
            res.nitrate[c] = byte(
                (saltLake ? 1.08 : 0.49) * dry ** 2 * (0.66 + 0.34 * belt) + (carbonate ? 0.69 * (1 - damp) * fluid : 0)
            );
            res.precious[c] = byte((0.95 * orogen + 0.48 * lava) * exposed * (0.31 + 0.85 * fluid));
            const dimensionStone = (host <= 4 ? 0.87 : 0.39) * (0.56 + 0.44 * intrusion);
            const limestone = host === 6 ? 0.72 + 0.22 * belt : 0;
            res.stone[c] = byte(Math.max(dimensionStone, limestone));
            res.clay[c] = byte((0.74 * basin + 0.29 * damp) * (0.32 + 0.68 * fluid));
        }

        for (let i = 0; i < n; i++) {
            const c = coarse(i);
            if (mask[i] !== 1) {
                rockDisplay[i] = mask[i] === 3 || elev[i] >= -200 ? 8 : 1;
                regolithAndConfidence[i] = confidence;
                continue;
            }
            const alteration = M?.surface?.zone[i] === 8 ? 3 : alt[c];
            if (alteration === 3) {
                res.mana[c] = Math.max(res.mana[c], 175);
                magicAnchor[c] = i;
            }
            rockDisplay[i] = alteration << 4;
            regolithAndConfidence[i] = confidence;
            if (tectonicMode === 'minimal') {
                rockDisplay[i] |= 5;
                if (Hy.wetland?.[i] || (Hy.q?.[i] ?? 0) > Math.max(1, (Hy.qth ?? 1) * 0.55))
                    regolithAndConfidence[i] |= 1;
            }
        }
        if (tectonicMode !== 'minimal')
            refineSurface(world, scale, mask, anchor, closed, tectonics, regional, rockDisplay, regolithAndConfidence);
        // 调整原生潜势，再走原有搬运、共生约束、保底和手绘覆盖流程。
        const minerals = cfg.geoMods?.['geo.minerals'] ?? 1;
        if (minerals !== 1) {
            for (const key of resources) {
                if (key === 'mana' || key === 'stone' || key === 'clay') continue;
                const field = res[key];
                for (let j = 0; j < field.length; j++) field[j] = Math.min(255, Math.round(field[j] * minerals));
            }
        }
        const rows: Deposit[] = [];
        const placer = { tin: new Int32Array(cN).fill(-1), precious: new Int32Array(cN).fill(-1) };
        if (down && tectonicMode !== 'minimal') {
            const flux = new Float32Array(n);
            for (const key of ['precious', 'tin'] as const) {
                const field = res[key],
                    richest = new Float32Array(cN);
                transport(
                    down,
                    elev,
                    order,
                    size,
                    flux,
                    closed, // 闭流分类结束后复用，不再申请全图工作缓冲。
                    W,
                    (i) => {
                        if (mask[i] !== 1 || (Hy.q && !Hy.q[i])) return 0;
                        const c = coarse(i);
                        if (field[c] < 110) return 0;
                        const drop = down[i] >= 0 ? Math.max(0, elev[i] - elev[down[i]]) : 0;
                        return field[c] * unit(drop / 280) * 0.12;
                    },
                    (i, mass) => {
                        if (mask[i] !== 1 || mass < 5) return;
                        const c = coarse(i);
                        if (mass > richest[c]) {
                            richest[c] = mass;
                            placer[key][c] = i;
                        }
                    }
                );
                for (let c = 0; c < cN; c++) {
                    const secondary = byte(0.72 * (1 - Math.exp(-richest[c] / 56)));
                    if (secondary < field[c]) placer[key][c] = -1;
                    field[c] = Math.min(255, field[c] + secondary);
                }
            }
        }
        // 原生富铜、富锡分别要求弧岩和分异花岗岩证据；强冲积共生处保留较弱通道的低品位。
        for (let c = 0; c < cN; c++) {
            if (res.copper[c] >= 128 && res.tin[c] >= 128) {
                if (res.copper[c] >= res.tin[c]) res.tin[c] = 116;
                else res.copper[c] = 116;
            }
        }
        guarantee(world, cfg.radius, mask, order, res, rows);
        extract(P, res, anchor, magicAnchor, placer, material, rockDisplay, regolithAndConfidence, mask, order, rows);
        // 先完成自然成矿和保底，再按 (物理格, 矿种) 精确覆盖，禁生掩码不能被保底重新补回。
        const edit = world.geoEdits;
        if (edit) {
            const land = (i: number) => elev[i] > 0 && !known?.[i] && !Hy.lake?.[i];
            edit.geoRockIdx.forEach((i, j) => {
                const rock = edit.geoRockVal[j];
                if (rock && rock !== 255 && land(i)) {
                    rockDisplay[i] = (rockDisplay[i] & 240) | rock;
                    regolithAndConfidence[i] |= 240;
                }
            });
            const override = new Set<number>();
            edit.geoOreIdx.forEach((i, j) => {
                if (edit.geoOreGrade[j] && land(i)) override.add(i * resources.length + edit.geoOreKind[j]);
            });
            let count = 0;
            for (const row of rows) {
                if (!override.has(row.cell * resources.length + row.resource)) rows[count++] = row;
                else res[resources[row.resource]][coarse(row.cell)] = 0;
            }
            rows.length = count;
            edit.geoOreIdx.forEach((cell, j) => {
                const grade = edit.geoOreGrade[j],
                    resource = edit.geoOreKind[j];
                if (!land(cell) || !grade || grade === 255 || (resources[resource] === 'mana' && !cfg.magic?.enabled))
                    return;
                rows.push({
                    cell,
                    resource,
                    grade,
                    reserve: 1 + Math.floor(grade / 51),
                    depth: 0,
                    origin: 3,
                    center: coarse(cell)
                });
            });
            if (override.size)
                for (const row of rows) {
                    const field = res[resources[row.resource]],
                        c = coarse(row.cell);
                    field[c] = Math.max(field[c], row.grade);
                }
        }
        return {
            tectonicMode,
            tectonics,
            rockDisplay,
            regolithAndConfidence,
            res,
            ...tables(rows, cfg.seed, rockDisplay)
        };
    }
    // 单矿相对供给能力。时代决定可采矿种与井深，品位和储量不能替代选冶用水及燃料。
    const firstUse: Record<ResourceKey, number> = {
        salt: 1,
        copper: 2,
        tin: 2,
        iron: 4,
        coal: 5, // 古典阶段可采露头与浅层煤，深层仍需工业开采技术。
        oil: 8,
        sulfur: 7,
        nitrate: 7,
        precious: 2,
        stone: 1,
        clay: 1,
        mana: 3
    };
    function extractable(
        geo: GeoWorldData,
        i: number,
        stage: number,
        availableWater: number,
        fuelCoverage?: number
    ): number {
        const d = geo.deposits;
        const key = resources[d.resource[i]];
        if (!key || stage < firstUse[key]) return 0;
        if (key === 'mana' && (!geo.identity.magicEnabled || d.materialKind[i] !== 4)) return 0;
        const depth = d.depthClass[i];
        if (depth >= 2 && stage < 8) return 0;
        const r = d.regionId[i];
        const summary = geo.regionSummary;
        // 勘探和选址看自然条件。投入生产后改用实际备料，技术解锁不能凭空提供燃料。
        const fuel = unit(fuelCoverage ?? summary?.charcoalPotential[r] ?? 0);
        const water = Math.max(0, Math.min(1, availableWater));
        const process = (1 - (d.waterNeed[i] / 255) * (1 - water)) * (1 - ((0.65 * d.fuelNeed[i]) / 255) * (1 - fuel));
        const quality = (d.grade[i] / 255) * Math.sqrt(d.reserveClass[i] / 5);
        const access = depth === 0 ? 1 : depth === 1 ? (stage < 4 ? 0.68 : 0.9) : depth === 2 ? 0.72 : 0.52;
        return Math.min(1, quality * access * process * (1 - (0.45 * d.extractionRisk[i]) / 255));
    }
    // 首轮城址采用世界终年的技术上限；历史城市另按当地实际发展阶段计算。
    function maxStage(endYear: number) {
        return endYear < 2500 ? 4 : endYear < 3500 ? 5 : endYear < 4450 ? 6 : endYear < 4780 ? 7 : 8;
    }
    const names: Record<ResourceKey, string> = {
        salt: '食盐',
        copper: '铜',
        tin: '锡',
        iron: '铁',
        coal: '煤',
        oil: '油气',
        sulfur: '硫磺',
        nitrate: '硝石',
        precious: '金银宝石',
        stone: '石材',
        clay: '陶土',
        mana: '魔晶'
    };
    G.Geology = { build, resources, tracePlacer, extractable, maxStage, firstUse, names };
})(globalThis);
