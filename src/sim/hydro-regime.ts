/** 静态水文。输入是塑形、手绘和实测替换均已结束的物理河网，不依赖前 90 大流域的制图编号。 */
(function (G: {
    HydroRegime: HydroRegimeModule;
    Creation?: { snapWadi(block: CreationGeoBlock, field: GeoHydroChannels): Int32Array };
}) {
    'use strict';
    const unit = (v: number): number => Math.max(0, Math.min(1, v));
    const quantize = (v: number): number => Math.round(255 * unit(v));

    // 河网顺序、顶点归格、出口或干流归属任一变化都会使河段统计失效。
    function topologyHash(rivers: GeoHydroChannels | undefined): string {
        if (!rivers) return '0';
        let hash = 2166136261;
        const add = (a: ArrayLike<number>): void => {
            hash = Math.imul(hash ^ a.length, 16777619);
            for (let i = 0; i < a.length; i++) hash = Math.imul(hash ^ a[i], 16777619);
        };
        add(rivers.offs);
        add(rivers.cells);
        add(rivers.outlets);
        add(rivers.ends);
        for (const stem of rivers.stems) add(stem.r);
        return (hash >>> 0).toString(16);
    }

    function springSources(world: GeoHydroWorld): Set<number> {
        const sources = new Set<number>();
        if (!world.M || world.cfg?.magic?.enabled === false) return sources;
        const { W, H } = world.P;
        for (const site of world.M.sites ?? []) {
            if (site.proto !== 'magic-spring' && site.proto !== 'magic-fall') continue;
            const x = Math.floor(site.x),
                y = Math.floor(site.y);
            // 显示折线可较物理格偏移一个格宽。
            for (let row = Math.max(0, y - 1); row <= Math.min(y + 1, H - 1); row++)
                for (let dx = -1; dx <= 1; dx++) sources.add(row * W + ((x + W + dx) % W));
        }
        return sources;
    }

    function regimes(world: GeoHydroWorld, surface: GeoWorldData['surface'], load: number): RiverRegimeTable {
        const { P, Hy, Cl } = world;
        const { W, H, elev } = P;
        const channels = Hy.rivers;
        const count = channels ? channels.offs.length - 1 : 0;
        const result: RiverRegimeTable = {
            count,
            topologyHash: topologyHash(channels),
            regime: new Uint8Array(count),
            auxMask: new Uint8Array(count),
            peakSeason: new Uint8Array(count).fill(255),
            minFlow: new Float32Array(count),
            floodRatio: new Float32Array(count),
            meltShare: Hy.riverMeltShare ?? new Float32Array(count),
            sedimentLoad: new Uint8Array(count),
            wetMonthMask: new Uint16Array(count),
            iceMonthMask: new Uint16Array(count)
        };
        if (!channels) return result;
        const { pts, offs, cells, ends, outlets } = channels;
        const sources = springSources(world);
        const magic = world.cfg?.magic?.enabled === false ? null : world.M;
        const tree = magic?.tree;
        for (let r = 0; r < count; r++) {
            const start = offs[r],
                stop = offs[r + 1];
            if (start < 0 || stop <= start || stop > cells.length || stop * 7 > pts.length) continue;
            const joined = ends[r] === 3 ? outlets[r] : -1;
            let peak = 0,
                anchor = -1,
                arcane = false,
                high = 0;
            for (let v = start; v < stop; v++) {
                const i = cells[v];
                if (i < 0 || i >= W * H || i === joined) continue;
                high = Math.max(high, elev[i]);
                if (pts[v * 7 + 2] > peak) {
                    peak = pts[v * 7 + 2];
                    anchor = v;
                }
                if (sources.has(i) || magic?.surface?.zone[i] === 5) arcane = true;
                if (tree) {
                    const dx = Math.abs((i % W) - tree.x);
                    if (Math.hypot(Math.min(dx, W - dx), Math.floor(i / W) - tree.y) <= tree.radius) arcane = true;
                }
            }
            if (anchor < 0) continue;
            const cell = cells[anchor],
                j = anchor * 7 + 3;
            const snow = result.meltShare[r];
            let flags = (snow >= 0.15 ? 1 : 0) | (arcane ? 16 : 0);
            if (Hy.annualOnly) {
                // 预览四季值是年值的副本，不能反推洪枯、通航窗口或常年稳流。
                result.auxMask[r] = flags | 32;
                continue;
            }
            let low = Infinity,
                highFlow = 0;
            for (let s = 0; s < 4; s++) {
                const q = pts[j + s];
                if (q > highFlow) {
                    highFlow = q;
                    result.peakSeason[r] = s;
                }
                low = Math.min(low, q);
            }
            if (highFlow <= 0) continue;
            const ratio = highFlow / Math.max(0.001, low);
            result.minFlow[r] = low;
            result.floodRatio[r] = ratio;
            // 四季锚定 3、6、9、12 月，有符号插值保留南北季相。淡水冻结阈值随流量略降。
            const iceThreshold = -0.8 * Math.log1p(peak / 50);
            const lapse = 0.0065 * Math.max(0, elev[cell]);
            for (let month = 0; month < 12; month++) {
                const phase = (month + 10) % 12,
                    s = Math.floor(phase / 3),
                    t = (s + 1) % 4;
                const w = (phase % 3) / 3;
                const monthly = pts[j + s] * (1 - w) + pts[j + t] * w;
                if (monthly < 0.07 * peak) continue;
                result.wetMonthMask[r] |= 1 << month;
                const temp = Cl.Ts ? Cl.Ts[s][cell] * (1 - w) + Cl.Ts[t][cell] * w - lapse : Cl.Tann[cell];
                if (temp < iceThreshold) result.iceMonthMask[r] |= 1 << month;
            }
            // 上游落差、松散物源和洪峰共同控制冲淤；稀疏植被削弱拦沙。
            const cover = surface.regolithAndConfidence[cell] & 3;
            const sediment = quantize(
                load *
                    (0.32 * unit((high - elev[cell]) / 1000) +
                        0.3 * unit((highFlow / peak - 1) / 2) +
                        (cover ? 0.23 : 0.03) +
                        0.15 * (1 - (Cl.veg?.[cell] ?? 0) / 255))
            );
            result.sedimentLoad[r] = sediment;
            if (sediment >= 145) flags |= 2;
            if (result.iceMonthMask[r]) flags |= 4;
            if (result.wetMonthMask[r] !== 4095) flags |= 8;
            result.auxMask[r] = flags;
            if (arcane && !(flags & 8)) result.regime[r] = 6;
            else if (snow >= 0.45 || (snow >= 0.28 && Cl.Pann[cell] < 350)) result.regime[r] = 4;
            else if (flags & 8) result.regime[r] = 5;
            else if (ratio >= 4 && flags & 2) result.regime[r] = 3;
            else result.regime[r] = ratio >= 2.2 ? 2 : 1;
        }
        const edit = world.geoEdits;
        if (edit?.geoWadiMode.length) {
            if (!G.Creation) throw Error('缺少地理底稿读取器');
            const hits = G.Creation.snapWadi(edit, channels);
            // 保留实测流量与融雪质量守恒，仅覆盖河段性格、断流标记和通水窗口。
            const modes = new Map<number, number>();
            hits.forEach((r, i) => {
                if (r >= 0) modes.set(r, edit.geoWadiMode[i]);
            });
            for (const [r, mode] of modes) {
                if (mode === 1) {
                    result.regime[r] = 5;
                    result.auxMask[r] |= 8;
                    const peak = result.peakSeason[r] < 4 ? result.peakSeason[r] : 1;
                    if (!result.wetMonthMask[r] || result.wetMonthMask[r] === 4095) {
                        result.wetMonthMask[r] = 0;
                        for (let m = 0; m < 5; m++) result.wetMonthMask[r] |= 1 << ((peak * 3 + m) % 12);
                    }
                } else if (mode === 2) {
                    result.regime[r] = 1;
                    result.auxMask[r] &= ~8;
                    result.wetMonthMask[r] = 4095;
                }
            }
        }
        return result;
    }

    /** 按面积折算的补给代理。山前潜流只从高地入渗预算转移，不再次计入 Hy.q。 */
    function groundwater(
        world: GeoHydroWorld,
        surface: GeoWorldData['surface'],
        rechargeRate: number
    ): Omit<GeoHydroFields, 'rivers'> {
        const { P, K, Cl, Hy } = world;
        const { W, H, cW, cH, elev } = P;
        const { rockDisplay, regolithAndConfidence, coastAndAquifer, marineClass } = surface;
        const n = cW * cH;
        const area = new Float32Array(n),
            recharge = new Float32Array(n),
            salt = new Float32Array(n);
        const crest = new Float32Array(n),
            floor = new Float32Array(n).fill(Infinity);
        const fanWater = new Float32Array(n),
            host = new Int32Array(n).fill(-1);
        const gwRecharge = new Uint8Array(n),
            gwDepthClass = new Uint8Array(n),
            gwSalinity = new Uint8Array(n);
        for (let y = 0; y < H; y++) {
            const row = Math.floor((y * cH) / H) * cW,
                weight = Math.sin((Math.PI * (y + 0.5)) / H);
            for (let x = 0; x < W; x++) {
                const i = y * W + x,
                    h = elev[i];
                coastAndAquifer[i] &= 240;
                if (h <= 0 || marineClass[i] || Hy.lake?.[i] || P.terrainImport?.lakes?.[i] || P.editedLakes?.[i])
                    continue;
                const c = row + Math.floor((x * cW) / W);
                const rock = rockDisplay[i] & 15,
                    cover = regolithAndConfidence[i] & 15;
                const temp = Cl.Tann[i],
                    rain = Math.max(0, Cl.Pann[i]);
                const dry = unit(1 - rain / Math.max(180, 440 + 33 * temp));
                const frozen = temp < -4 || Cl.snow?.[i] === 2;
                const coast =
                    h < 28 &&
                    (coastAndAquifer[i] ||
                        marineClass[y * W + ((x + W - 1) % W)] ||
                        marineClass[y * W + ((x + 1) % W)] ||
                        (y && marineClass[i - W]) ||
                        (y + 1 < H && marineClass[i + W]));
                const closed = Hy.down?.[i] === -1 || (Hy.filled?.[i] ?? h) - h > 15;
                const brine = rock === 7 || (cover & 8) !== 0;
                const risk = unit((coast ? 0.56 : 0) + (brine ? 0.74 : 0) + dry * (closed ? 0.72 : 0.22));
                const porous = cover & 1 || rock === 5 || rock === 8;
                const kind = frozen ? 1 : risk >= 0.55 ? 5 : rock === 6 ? 4 : porous ? 3 : 1;
                coastAndAquifer[i] |= kind;
                const seep = frozen ? 0.006 : kind === 4 ? 0.34 : porous ? 0.22 : 0.105;
                recharge[c] += weight * rain * seep * (1 - 0.9 * dry) * rechargeRate;
                salt[c] += weight * risk;
                area[c] += weight;
                crest[c] = Math.max(crest[c], h);
                floor[c] = Math.min(floor[c], h);
                // 复出口选在透水介质低位，允许完全没有地表河道的山麓。
                if ((kind === 3 || kind === 4) && (host[c] < 0 || h < elev[host[c]])) host[c] = i;
            }
        }

        const km = K.cellKm ?? (2 * Math.PI * (world.cfg?.radius ?? 6371)) / cW;
        // 从湿润高地向相邻沉积扇的坡折带分流。只转移一次，避免多个出口重复瓜分同一水源。
        for (let c = 0; c < n; c++) {
            if (crest[c] < 450 || recharge[c] < 15 * area[c] || !area[c]) continue;
            const x = c % cW,
                y = Math.floor(c / cW);
            const cos = Math.sin((Math.PI * (y + 0.5)) / cH);
            let target = -1,
                best = 0;
            for (let dy = -1; dy <= 1; dy++) {
                if (y + dy < 0 || y + dy >= cH) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    const d = (y + dy) * cW + ((x + cW + dx) % cW);
                    if (d === c || host[d] < 0) continue;
                    const distance = Math.hypot(dx * cos, dy) * km;
                    const relief = crest[c] - elev[host[d]];
                    if (distance > 180 || relief < 320 || crest[d] - floor[d] > relief * 0.55) continue;
                    const slopeBreak = relief / Math.max(40, distance);
                    const score = slopeBreak * (regolithAndConfidence[host[d]] & 1 ? 1.5 : 1);
                    if (score > best) {
                        best = score;
                        target = d;
                    }
                }
            }
            if (target >= 0) {
                const share = recharge[c] * unit(best / 10) * 0.32;
                recharge[c] -= share;
                fanWater[target] += share;
            }
        }

        const springScore = new Uint8Array(n);
        for (let c = 0; c < n; c++) {
            if (!area[c]) continue;
            const water = (recharge[c] + fanWater[c]) / area[c];
            gwRecharge[c] = quantize(water / 400);
            gwSalinity[c] = quantize(salt[c] / area[c]);
            const i = host[c];
            const fan = fanWater[c] > 3 * area[c];
            const depthM = (fan ? 15 : i < 0 ? 160 : 54) / (1 + water / 45) + (crest[c] - floor[c]) / 180;
            gwDepthClass[c] = depthM < 5 ? 1 : depthM < 20 ? 2 : depthM < 80 ? 3 : 4;
            if (i < 0 || gwSalinity[c] >= 128) continue;
            if (fan && (coastAndAquifer[i] & 15) === 3) {
                // 同一扇面在全分辨率上按透水介质、位置和高差收边。
                const x = c % cW,
                    y = Math.floor(c / cW);
                for (let py = Math.ceil((y * H) / cH); py < Math.ceil(((y + 1) * H) / cH); py++)
                    for (let px = Math.ceil((x * W) / cW); px < Math.ceil(((x + 1) * W) / cW); px++) {
                        const j = py * W + px;
                        if ((coastAndAquifer[j] & 15) === 3 && elev[j] < elev[i] + 90) coastAndAquifer[j]--;
                    }
                springScore[c] = quantize(fanWater[c] / area[c] / 65);
            } else if ((coastAndAquifer[i] & 15) === 4 && crest[c] - floor[c] >= 30) {
                springScore[c] = quantize(water / 430);
            }
        }
        // 每个局部补给峰仅取一处泉，按格号打破等值平台，避免密集重复印记。
        const cells: number[] = [],
            kinds: number[] = [],
            flows: number[] = [];
        for (let c = 0; c < n; c++) {
            if (springScore[c] < 45) continue;
            const x = c % cW,
                y = Math.floor(c / cW);
            let best = c;
            for (let row = Math.max(0, y - 1); row <= Math.min(cH - 1, y + 1); row++)
                for (let dx = -1; dx <= 1; dx++) {
                    const d = row * cW + ((x + cW + dx) % cW);
                    if (springScore[d] > springScore[best] || (springScore[d] === springScore[best] && d < best))
                        best = d;
                }
            if (best !== c) continue;
            cells.push(host[c]);
            kinds.push(coastAndAquifer[host[c]] & 15);
            flows.push(springScore[c]);
        }
        const edit = world.geoEdits;
        if (edit?.geoSpringIdx.length) {
            const replaced = new Set<number>();
            edit.geoSpringIdx.forEach((i, k) => {
                if (edit.geoSpringFlow[k]) replaced.add(i);
            });
            let keep = 0;
            for (let j = 0; j < cells.length; j++) {
                if (replaced.has(cells[j])) continue;
                cells[keep] = cells[j];
                kinds[keep] = kinds[j];
                flows[keep++] = flows[j];
            }
            cells.length = kinds.length = flows.length = keep;
            edit.geoSpringIdx.forEach((i, k) => {
                const amount = edit.geoSpringFlow[k];
                if (!amount || amount === 65535 || !(coastAndAquifer[i] & 15)) return;
                const kind = (rockDisplay[i] & 15) === 6 ? 4 : 2;
                const flow = Math.ceil(amount / 257);
                const c = Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
                coastAndAquifer[i] = (coastAndAquifer[i] & 240) | kind;
                gwRecharge[c] = Math.max(flow, gwRecharge[c]);
                gwDepthClass[c] = 1;
                gwSalinity[c] = Math.min(80, gwSalinity[c]);
                cells.push(i);
                kinds.push(kind);
                flows.push(flow);
            });
        }
        const springs = {
            count: cells.length,
            cell: Int32Array.from(cells),
            kind: Uint8Array.from(kinds),
            flow: Uint8Array.from(flows)
        };
        return { gwRecharge, gwDepthClass, gwSalinity, springs };
    }

    function build(world: GeoHydroWorld, surface: GeoWorldData['surface'], mods?: GeoModifiers): GeoHydroFields {
        return {
            ...groundwater(world, surface, mods?.['geo.recharge'] ?? 1),
            rivers: regimes(world, surface, mods?.['geo.sediment'] ?? 1)
        };
    }

    /** 城址与城图共用湖泊出口判定。内流、直接通海和没有可靠排水路径的湖不计入淡水。 */
    function lakeOutlet(Hy: GeoInput['Hy'], land: (i: number) => boolean) {
        const { lake, down } = Hy;
        const exits = new Map<number, number>();
        return (i: number) => {
            if (!lake || !down || !lake[i]) return -1;
            if (exits.has(i)) return exits.get(i)!;
            const path: number[] = [];
            while (i >= 0 && lake[i] && !exits.has(i)) {
                exits.set(i, -1);
                path.push(i);
                i = down[i];
            }
            const outlet = i < 0 ? -1 : lake[i] ? exits.get(i)! : land(i) && down[i] >= 0 ? i : -1;
            for (const cell of path) exits.set(cell, outlet);
            return outlet;
        };
    }
    function lakeOutflow(Hy: GeoInput['Hy'], land: (i: number) => boolean) {
        const outlet = lakeOutlet(Hy, land);
        return (i: number) => outlet(i) >= 0;
    }

    /** 粗格的周期水库只分配现有年补给，不修改河网或写入快照。 */
    function waterAccess(geo: GeoWorldData, Hy: GeoInput['Hy'], K?: GeoInput['K']): GeoWaterAccess {
        const { W, H, cW, cH } = geo.identity;
        const { gwDepthClass, gwRecharge, gwSalinity } = geo.coarse;
        const coarse = (i: number) => Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
        // 前四项为季均出流 / 全年季均值，第五项为最枯季。外来潜流无当地降水记录时均匀释放。
        const releases = new Float32Array(cW * cH * 5).fill(1);
        const rain = K?.Ps;
        if (rain) {
            for (let c = 0; c < cW * cH; c++) {
                const total = rain[0][c] + rain[1][c] + rain[2][c] + rain[3][c];
                if (!(total > 0)) continue;
                // 浅层平均滞留两季，深层四季。保留比例 = 滞留季数 / (滞留季数 + 1)。
                const retain = gwDepthClass[c] === 1 ? 2 / 3 : 4 / 5;
                // 解 S4 = S0，跨年承接上季蓄量。四季出流总和等于年补给，避免固定某个半球的起汛季。
                let storage = 0;
                for (let s = 0; s < 4; s++) storage = retain * (storage + rain[s][c]);
                storage /= 1 - retain ** 4;
                for (let s = 0; s < 4; s++) {
                    const available = storage + rain[s][c];
                    storage = retain * available;
                    const release = (4 * (available - storage)) / total;
                    releases[5 * c + s] = release;
                    releases[5 * c + 4] = Math.min(releases[5 * c + 4], release);
                }
            }
        }

        const fresh = (i: number, c: number) => {
            const kind = geo.surface.coastAndAquifer[i] & 15;
            return kind > 0 && kind !== 5 && gwSalinity[c] < 128;
        };
        function annualWell(i: number, c = coarse(i)) {
            const depth = gwDepthClass[c];
            if ((depth !== 1 && depth !== 2) || !fresh(i, c)) return 0;
            return (gwRecharge[c] / 255) * (1 - gwSalinity[c] / 255) * (depth === 1 ? 1 : 0.7);
        }
        function well(i: number, season = 4) {
            const c = coarse(i);
            return annualWell(i, c) * releases[5 * c + season];
        }
        // 泉眼已在地表出露，不受当地井深限制。河水、泉水、井水可能同源，只取最有利者。
        const springs = new Map<number, number>();
        for (let p = 0; p < geo.springs.count; p++) {
            const i = geo.springs.cell[p];
            if (fresh(i, coarse(i))) springs.set(i, geo.springs.flow[p] / 255);
        }
        function annualYield(i: number) {
            return Math.max(annualWell(i), springs.get(i) ?? 0);
        }
        function spring(i: number, season = 4) {
            const flow = springs.get(i);
            return flow ? flow * releases[5 * coarse(i) + season] : 0;
        }
        // 合流共格可从任一支流补水。无季节观测的预览不推断断流。
        const masks = new Map<number, number>();
        const channels = Hy.rivers;
        if (channels) {
            for (let r = 0; r < geo.rivers.count; r++) {
                const { wetMonthMask, iceMonthMask, auxMask } = geo.rivers;
                const wet = auxMask[r] & 32 && !(auxMask[r] & 8) ? 4095 : wetMonthMask[r];
                const mask = wet & ~iceMonthMask[r];
                for (let v = channels.offs[r]; v < channels.offs[r + 1]; v++) {
                    const i = channels.cells[v];
                    masks.set(i, (masks.get(i) ?? 0) | mask);
                }
            }
        }
        function riverOpen(i: number, season = 4) {
            const mask = masks.get(i) ?? 4095;
            return season === 4 ? mask === 4095 : !!(mask & (1 << (3 * season + 2)));
        }
        function riverReliability(i: number) {
            const mask = masks.get(i) ?? 4095;
            if (mask === 4095) return 1;
            let months = 0;
            for (let bits = mask; bits; bits &= bits - 1) months++;
            return months / 12;
        }
        const marine = geo.surface.marineClass;
        const outlet = lakeOutlet(Hy, (i) => !marine[i]);
        const waterKind = (j: number) => (marine[j] ? 1 : Hy.lake?.[j] ? (outlet(j) >= 0 ? 4 : 2) : 0);
        function shore(i: number) {
            if (i < 0 || i >= W * H || marine[i] || Hy.lake?.[i]) return 0;
            const x = i % W;
            return (
                (i >= W ? waterKind(i - W) : 0) |
                (i + W < W * H ? waterKind(i + W) : 0) |
                waterKind(x ? i - 1 : i + W - 1) |
                waterKind(x === W - 1 ? i - W + 1 : i + 1)
            );
        }
        function localWater(i: number) {
            const stream = unit((Hy.q?.[i] ?? 0) / (Hy.qth || 1)) * riverReliability(i);
            return Math.max(stream, well(i), spring(i), shore(i) & 4 ? 0.72 : 0);
        }
        const threshold = 0.2 * (Hy.qth || 1);
        function refill(i: number, season = 4) {
            return (
                ((Hy.q?.[i] || 0) >= threshold && riverOpen(i, season)) ||
                well(i, season) >= 0.12 ||
                spring(i, season) >= 0.08 ||
                !!(shore(i) & 4)
            );
        }
        // 日常取水只需小型水源。地表径流要达到补水标准或属于已测河道，不能把坡面径流当河。
        // 同一湖泊只看外泄口，不按岸线长度重复累计。泉井的总量由地区面积积分另算。
        function drinking(i: number) {
            if (i < 0 || i >= W * H || marine[i] || Hy.lake?.[i]) return { access: 0, flow: 0, cell: -1 };
            let access = Math.max(unit(well(i) / 0.12), unit(spring(i) / 0.08));
            let flow = 0,
                cell = -1;
            function channel(j: number) {
                const q = Hy.q?.[j] ?? 0;
                if (q <= 0) return;
                const reliability = riverReliability(j);
                if (q * reliability > flow) {
                    flow = q * reliability;
                    cell = j;
                }
                access = Math.max(access, reliability);
            }
            if (masks.has(i) || (Hy.q?.[i] ?? 0) >= threshold) channel(i);
            if (shore(i) & 4) {
                const x = i % W;
                const nbrs = [x ? i - 1 : i + W - 1, x === W - 1 ? i - W + 1 : i + 1];
                if (i >= W) nbrs.push(i - W);
                if (i + W < W * H) nbrs.push(i + W);
                for (const j of nbrs) {
                    const exit = outlet(j);
                    if (exit >= 0) channel(exit);
                }
            }
            return { access, flow, cell };
        }
        return { annualYield, well, spring, shore, localWater, drinking, riverOpen, riverReliability, refill };
    }

    G.HydroRegime = { build, topologyHash, lakeOutflow, waterAccess };
})(globalThis);
