// 十年步长的历史气候响应。只有 dynamic 的两列随世界存档，其余均为本轮推演私有。
interface ClimateRegions extends GeoRegions {
    slope: ArrayLike<number>;
    coast: ArrayLike<number>;
    pasture: ArrayLike<number>;
    weight: ArrayLike<number>;
}
interface ClimateWorks {
    terraceK: ArrayLike<number>;
    irrigationK: ArrayLike<number>;
}
interface BlizzardCause {
    sourceEventId: string;
    sourceYear: number;
    forageLoss: number;
}
// 种植端只申报本期实际耕地需水。可用水量、工程和上游取水在流域中结算。
type IrrigationDemand = (year: number, r: number, people: number, stage: number, moisture: number) => number;
interface BasinBudget {
    // 储水量用 m³，其他为 m³/s。共享断面的入流、本地径流、沿程损失和下泄只记在首个地区。
    storage: Float64Array;
    recharge: Float64Array;
    pumped: Float64Array;
    spill: Float64Array;
    diverted: Float64Array;
    inflow: Float64Array;
    local: Float64Array;
    loss: Float64Array;
    outflow: Float64Array;
}
interface FrontierClimate {
    water: GeoWaterState;
    budget: BasinBudget;
    silt: Float32Array;
    floodBuffer: Float32Array;
    openMonths(id: number): number;
    pressure: Float32Array;
    collapse: Uint8Array;
    base: Float64Array;
    stage(
        year: number,
        stages: ArrayLike<number>,
        works: ClimateWorks | null,
        occupied: (r: number) => number,
        residents: (r: number) => number,
        demand?: IrrigationDemand
    ): void;
    refreshWater(
        stages: ArrayLike<number>,
        works: ClimateWorks | null,
        residents: (r: number) => number,
        demand: IrrigationDemand
    ): void;
    factor(r: number): number;
    riverMonths: Uint8Array;
    waterStress: Float32Array;
    founding(r: number): number;
    dryDistance(a: number, b: number, km: number): number;
    balance(r: number, capacity: number, works: number): number;
    frontier(
        shortage: Float64Array,
        food: { foodAvailable: ArrayLike<number>; foodDemand: ArrayLike<number> },
        shock: ArrayLike<number>,
        pastoralOwner: (r: number) => number
    ): void;
    recordBlizzard(r: number, owner: number, fact: DisasterFact, impact: number): void;
    blizzardCause(r: number): BlizzardCause | undefined;
    pull(from: number, to: number): number;
    flight(from: number, to: number): number;
    raid(from: number, to: number, farm: boolean): number;
}
declare var HistoryClimate: {
    calibrate(series: Float32Array, end: number): Float64Array;
    create(
        geo: GeoWorldData,
        summary: GeoRegionSummary,
        R: ClimateRegions,
        Hy: GeoInput['Hy'],
        sw: number,
        sh: number
    ): FrontierClimate;
};

(function (G: typeof globalThis) {
    'use strict';
    const unit = (x: number) => Math.min(1, Math.max(0, x));

    // 每个样点在 [y, min(y+10,E)) 生效。对截断后的非对称响应求零点，不能先去均值再截断。
    function calibrate(series: Float32Array, end: number): Float64Array {
        const raw = Float64Array.from(series, (x) => x * (x < 0 ? 0.1 : 0.056));
        const response = (x: number) => Math.max(-0.18, Math.min(0.1, x));
        let lo = -Math.max(...raw) - 0.18,
            hi = 0.1 - Math.min(...raw);
        for (let pass = 0; pass < 48; pass++) {
            let integral = 0;
            const mid = (lo + hi) / 2;
            for (let i = 0; i * 10 < end; i++) integral += response(raw[i] + mid) * Math.min(10, end - i * 10);
            if (integral > 0) hi = mid;
            else lo = mid;
        }
        return raw.map((x) => response(x + (lo + hi) / 2));
    }

    // 区域湿旱沿同一流域同步。大尺度异常与前期湿度的差值构成两个有滞后的空间分量；
    // 用出水口经度连续混合，跨经线接缝没有突变。各分量单独校准以免长期偏向某一岸。
    function regionalWeather(pulse: ClimatePulseSeries) {
        const rainfall = pulse.dMoisture;
        return [0, 1, 2, 3].map((k) => {
            const sign = k < 2 ? 0.65 : -0.65;
            const anomaly = rainfall.map((p, i) => {
                const wave =
                    k % 2
                        ? rainfall[Math.max(0, i - 1)] - rainfall[Math.max(0, i - 4)]
                        : p - rainfall[Math.max(0, i - 2)];
                return p + sign * wave;
            });
            // 浅层地下水补给比当期降水滞后。末段按实际年长计，不多扣一轮。
            const reserve = new Float32Array(anomaly.length);
            for (let i = 0; i < reserve.length; i++) {
                const dt = i ? Math.min(10, pulse.endYear - (i - 1) * 10) : 10;
                const previous = i ? reserve[i - 1] : 0;
                reserve[i] = previous + (1 - Math.exp(-dt / 20)) * (anomaly[i] - 0.25 * pulse.dT[i] - previous);
            }
            return {
                anomaly,
                reserve,
                moisture: calibrate(anomaly, pulse.endYear),
                recharge: calibrate(reserve, pulse.endYear)
            };
        });
    }

    interface CrossSection {
        regions: number[];
        cell: number;
        q: number;
        upstream: number;
        length: number;
        next: CrossSection | undefined;
        natural: number;
        incoming: number;
    }

    // 只在初始化时走一次完整河网。推演每期按上游到下游的顺序遍历取水断面。
    // 同一格可以服务两岸不同地区，河流反复穿过同一行政区也不会在区级图上绕圈。
    function basins(
        geo: GeoWorldData,
        s: GeoRegionSummary,
        R: ClimateRegions,
        Hy: GeoInput['Hy'],
        sw: number,
        sh: number
    ) {
        const { W, H } = geo.identity;
        const n = R.nR + 1;
        const center = (r: number) =>
            Math.floor(((Math.floor(R.center[r] / sw) + 0.5) * H) / sh) * W +
            Math.floor((((R.center[r] % sw) + 0.5) * W) / sw);
        const region = (i: number) =>
            R.regionOf[Math.floor((Math.floor(i / W) * sh) / H) * sw + Math.floor(((i % W) * sw) / W)];
        const intake = G.GeoSubstrate.intakes(s);
        const sections: CrossSection[] = [];
        const byCell = new Map<number, CrossSection>();
        const reliable = new Float32Array(n);
        const sediment: number[][] = Array.from({ length: n }, () => []);
        const phase = new Float64Array(n);
        for (let r = 1; r < n; r++) {
            const cell = intake?.cell[r] ?? center(r);
            const q = Math.max(0, Hy.q?.[cell] ?? 0);
            let section = byCell.get(cell);
            if (!section) {
                section = { regions: [], cell, q, upstream: 0, length: 0, natural: 0, incoming: 0, next: undefined };
                sections.push(section);
                if (cell >= 0) byCell.set(cell, section);
            }
            section.regions.push(r);
            reliable[r] = q ? unit((intake?.flow[r] ?? s.drinkingFlow?.[r] ?? 0) / q) : 0;
        }
        const down = Hy.down;
        const seen = new Set<number>();
        function trace(cell: number, visit: (i: number) => void) {
            seen.clear();
            while (down && cell >= 0) {
                seen.add(cell);
                const next = down[cell];
                if (!(next >= 0 && next < W * H) || geo.surface.marineClass?.[next]) break;
                if (seen.has(next)) return -1;
                visit(next);
                cell = next;
            }
            return cell;
        }
        for (const section of sections) {
            if (!(section.q > 0)) continue;
            const end = trace(section.cell, (i) => {
                section.next ??= byCell.get(i);
                section.length++;
            });
            // 编辑的异常流向不能让同一份水循环补给。
            if (end < 0) section.next = undefined;
            if (section.next) section.next.upstream += section.q;
        }
        sections.sort((a, b) => b.length - a.length);
        for (let r = 1; r < n; r++) {
            const start = intake?.channel[r] ?? -1;
            const path = sediment[r];
            let trapped = false;
            const mouth = trace(start >= 0 ? start : center(r), (i) => {
                if (Hy.lake?.[i]) trapped = true;
                if (trapped || path.length === 8) return;
                const b = region(i);
                if (b && b !== r && !path.includes(b)) path.push(b);
            });
            if (mouth < 0) path.length = 0;
            // 同一流域以出口的季节降水作相位修正。雨季在相反半年的流域不作同步处理。
            const outlet = mouth >= 0 ? mouth : center(r);
            const wet = s.wetSeasonMask[region(outlet) || r];
            let shift = 0;
            for (let m = 0; m < 12; m++) if (wet & (1 << m)) shift += m >= 3 && m < 9 ? 1 : -1;
            phase[r] = (4 + (4 * ((outlet % W) + 0.5)) / W + shift / 12) % 4;
        }
        return { sections, sediment, phase, reliable, intake };
    }

    // 日常取水仍按已有千分之一的可开发率换算。用 m³/s 核算实际引水，井储量用 m³。
    const accessible = 0.001;
    const secondsPerYear = 365.25 * 86400;
    function allocations(s: GeoRegionSummary, R: ClimateRegions, network: ReturnType<typeof basins>) {
        const n = R.nR + 1;
        const column = () => new Float64Array(n);
        const water: GeoWaterState = {
            drinkingFlow: new Float32Array(n),
            wellFraction: new Float32Array(n),
            irrigationFlow: new Float32Array(n),
            irrigationRel: new Float32Array(n),
            productionRel: new Float32Array(n),
            moisture: new Float32Array(n)
        };
        const budget: BasinBudget = {
            storage: column(),
            recharge: column(),
            spill: column(),
            pumped: column(),
            diverted: column(),
            inflow: column(),
            local: column(),
            loss: column(),
            outflow: column()
        };
        const { storage, recharge, spill, pumped, diverted, inflow, local, loss, outflow } = budget;
        const normal = column(),
            well = column(),
            household = column(),
            irrigation = column();
        const householdRiver = column(),
            farmRiver = column();
        const { sections, reliable } = network;
        for (let r = 1; r < n; r++) {
            // 与静态泉井一致的 400 mm/年折算，仅模拟古代人力能取用的浅层。储备上限为十年补给。
            normal[r] = (s.sustainableGwYield?.[r] ?? 0) * 400 * 3.17e-5 * accessible;
            storage[r] = 10 * secondsPerYear * normal[r];
        }

        function distribute(
            years: number,
            stages: ArrayLike<number>,
            residents: (r: number) => number,
            works: ClimateWorks | null,
            stress: Float32Array,
            lag: Float32Array,
            year: number,
            demand?: IrrigationDemand
        ) {
            const seconds = years * secondsPerYear;
            for (const node of sections) node.incoming = node.natural = 0;
            for (const node of sections) {
                const a = node.regions[0];
                // 下游 Q 已包括上游来水，只有断面的正差额是本地新增径流。负差额沿程损失。
                const pass = node.upstream > node.q ? node.q / node.upstream : 1;
                const melt = unit(s.meltShare[a]);
                local[a] = Math.max(0, node.q - node.upstream) * (1 + (water.moisture[a] - 1) * (1 - 0.6 * melt));
                inflow[a] = node.incoming;
                loss[a] = inflow[a] * (1 - pass);
                const stream = inflow[a] * pass + local[a];
                const natural = node.natural * pass + local[a];
                // 沿线累积引水不超过同期自然流量的一半，保留下泄与生态水量。
                const available = Math.max(0, stream - 0.5 * natural);
                let drinks = 0,
                    farms = 0;
                for (const r of node.regions) {
                    const people = Math.max(0, residents(r));
                    const worksK = unit(works?.irrigationK[r] ?? 0);
                    recharge[r] = normal[r] * lag[r];
                    // 同一口井既受补给与有限库存约束，也受提水能力约束。坎儿井等工程只能改善提取。
                    well[r] = Math.min(
                        recharge[r] + storage[r] / (seconds || 10 * secondsPerYear),
                        normal[r] * (1 + 0.6 * worksK + 0.2 * unit(stages[r] / 6))
                    );
                    const supply = reliable[r] * stream;
                    // 含清洁、公用和可外运少量余水的取水上限，需求计算仍由居民和阶层决定。
                    household[r] = (people * 0.045) / 86400;
                    householdRiver[r] = Math.min(household[r], accessible * supply);
                    drinks += householdRiver[r];
                    const rel = unit(s.irrigationRel[r] + 0.35 * worksK * (1 - s.irrigationRel[r])) * (1 - stress[r]);
                    water.irrigationRel[r] = rel;
                    const required =
                        people > 0 && demand ? Math.max(0, demand(year, r, people, stages[r], water.moisture[r])) : 0;
                    const normalRel = s.irrigationRel[r];
                    irrigation[r] = required * (normalRel > 0 ? unit(rel / normalRel) : rel);
                    farmRiver[r] = Math.min(irrigation[r], supply * (0.1 + 0.2 * worksK));
                    farms += farmRiver[r];
                }
                // 两岸共享断面。先保民用，再按各自可用量比例分配剩余水，不按地区编号抢水。
                const drinking = Math.min(drinks, accessible * stream, available);
                const field = Math.min(farms, available - drinking);
                let delivered = 0;
                for (const r of node.regions) {
                    const domestic = drinks ? householdRiver[r] * (drinking / drinks) : 0;
                    // 同一含水层可能补给河道。总引水只取两种来源可用上限的较大者，先留井水保民用。
                    const share = farms ? farmRiver[r] * (field / farms) : 0;
                    const extra = Math.max(0, well[r] - domestic);
                    const intake = Math.min(extra, Math.max(0, household[r] - domestic));
                    const quota = Math.max(extra, share) - intake;
                    const farm = Math.min(share, quota);
                    delivered += farm;
                    diverted[r] = domestic + farm;
                    const draw = Math.min(quota - farm, Math.max(0, irrigation[r] - farm));
                    pumped[r] = intake + draw;
                    if (seconds > 0) {
                        const reserve = storage[r] + seconds * (recharge[r] - pumped[r]);
                        const capacity = normal[r] * 10 * secondsPerYear;
                        storage[r] = Math.max(0, Math.min(capacity, reserve));
                        spill[r] = Math.max(0, reserve - storage[r]) / seconds;
                    } else spill[r] = 0;
                    water.drinkingFlow[r] = (domestic + intake) / accessible;
                    water.wellFraction[r] = intake > 0 ? intake / (domestic + intake) : 0;
                    water.irrigationFlow[r] = farm + draw;
                    const fraction =
                        irrigation[r] > 0
                            ? unit((farm + draw) / irrigation[r])
                            : Number(well[r] + reliable[r] * available > 0);
                    water.irrigationRel[r] *= fraction;
                    const drinkGap = household[r] > 0 ? unit(1 - (2 * (domestic + intake)) / household[r]) : 0;
                    stress[r] = Math.max(stress[r], 0.6 * drinkGap, irrigation[r] > 0 ? 0.4 * (1 - fraction) : 0);
                }
                outflow[a] = Math.max(0, stream - drinking - delivered);
                // 矿区看还可取的水，不看有没有农田。各岸共用扣除取水与生态下泄后的断面余量。
                const spare = node.q > 0 ? unit((available - drinking - delivered) / (0.5 * node.q)) : 0;
                for (const r of node.regions) {
                    const ground = normal[r] > 0 ? unit((well[r] - pumped[r]) / normal[r]) * s.gwWellAccess[r] : 0;
                    const access = Math.max(s.irrigationRel[r], s.drinkingAccess?.[r] ?? 0);
                    water.productionRel[r] = Math.max(ground, spare * Math.min(reliable[r], access));
                }
                if (node.next) {
                    node.next.incoming += outflow[a];
                    node.next.natural += natural;
                }
            }
        }
        return { water, budget, distribute };
    }

    // 来沙是相对淤积强度。湿地截沙占用调蓄空间，三角洲河床积沙则持续压低通航水深。
    // 两者仅在本轮推演中变化，不改动海岸线、流向或常年湿地底图。
    function sedimentStorage(intake: GeoIntakes | undefined, silt: Float32Array, water: GeoWaterState) {
        const floodBuffer = new Float32Array(silt.length);
        const marsh = new Float32Array(silt.length);
        const bed = new Float32Array(silt.length);
        function settle(r: number, dt: number) {
            const wetland = unit(6 * (intake?.wetland[r] ?? 0));
            const delta = unit(4 * (intake?.delta[r] ?? 0));
            let load = silt[r];
            if (wetland || delta) {
                // 覆盖面积决定蓄积上限。丰水期冲刷加快，末期按实际十年步长的分数计。
                const flush = 1 - Math.exp(-dt * (0.05 + 0.22 * unit(water.moisture[r] - 0.5)));
                if (wetland) {
                    const capacity = 0.2 * wetland;
                    const prior = marsh[r];
                    marsh[r] = Math.min(capacity, prior * (1 - flush) + dt * load * 0.65 * wetland);
                    if (dt > 0) load = Math.max(0, load + (prior - marsh[r]) / dt);
                    floodBuffer[r] = 0.25 * wetland * unit(1 - marsh[r] / capacity);
                }
                if (delta) {
                    const prior = bed[r];
                    bed[r] = Math.min(0.2 * delta, prior * (1 - flush) + dt * load * 0.5 * delta);
                    // 新沉积已在本期来沙内，只额外计入未被冲走的旧浅滩。
                    load += prior * (1 - flush);
                }
            }
            silt[r] = Math.min(0.2, load);
        }
        return { floodBuffer, settle };
    }

    function create(
        geo: GeoWorldData,
        s: GeoRegionSummary,
        R: ClimateRegions,
        Hy: GeoInput['Hy'],
        sw: number,
        sh: number
    ): FrontierClimate {
        if (geo.geoV < 2 || !geo.dynamic) throw Error('缺少地理推演的土地状态');
        const { erosion, salinization } = geo.dynamic;
        const { W, H, cW, cH } = geo.identity;
        const { pulse } = geo,
            n = R.nR + 1;
        const f = () => new Float32Array(n);
        const heat = calibrate(pulse.dT, pulse.endYear);
        const zones = regionalWeather(pulse);
        const network = basins(geo, s, R, Hy, sw, sh);
        const { water, budget, distribute } = allocations(s, R, network);
        const lag = f(),
            wet = new Float64Array(n);
        const riverMonths = new Uint8Array(n),
            normalMonths = new Uint8Array(n);
        const waterStress = f(),
            storageShare = f(),
            aridity = f();
        const base = new Float64Array(n),
            factorK = new Float64Array(n);
        const silt = f(),
            pressure = f(),
            attractiveness = f(),
            slope = f(),
            salt = f(),
            graze = f();
        const { floodBuffer, settle } = sedimentStorage(network.intake, silt, water);
        const collapse = new Uint8Array(n),
            severe = new Uint8Array(n),
            consecutive = new Uint8Array(n);
        for (let r = 1; r < n; r++) {
            const cell = R.center[r];
            const x = Math.floor((((cell % sw) + 0.5) * W) / sw),
                y = Math.floor(((Math.floor(cell / sw) + 0.5) * H) / sh);
            const i = y * W + x,
                j = Math.floor((y * cH) / H) * cW + Math.floor((x * cW) / W);
            const thin = (geo.surface.rockDisplay[i] & 15) === 6 || !(geo.surface.regolithAndConfidence[i] & 1);
            slope[r] = unit(5 * R.slope[r]) * (thin ? 1 : 0.32) * (1 - 0.65 * s.arableSlopeShare[r]);
            const closed = Hy.down?.[i] === -1 || (!R.coast[r] && geo.coarse.gwSalinity[j] > 85);
            salt[r] = unit(-s.seasonalWaterBalance[r] / 450) * (closed ? 1 : 0.18);
            graze[r] = Math.max(R.pasture[r], s.pasturePotential[r]);
            for (let mask = s.riverWetMask[r]; mask; mask &= mask - 1) normalMonths[r]++;
            storageShare[r] = unit(0.55 * s.gwWellAccess[r] + 0.45 * s.irrigationRel[r]);
            aridity[r] = unit(-s.seasonalWaterBalance[r] / 450);
        }
        // 已满足人口、城邑和文明门槛的候选才使用此系数，不改各大陆轮次和国家名额。
        function founding(r: number) {
            const flood = s.hazardFreq.flood[r] * s.hazardExposure.flood[r];
            return (
                1 + 0.09 * (storageShare[r] - 0.3) + 0.035 * (riverMonths[r] / 12) - 0.1 * flood - 0.14 * waterStress[r]
            );
        }
        // 沿途井泉枯竭造成的额外无水路程，不超过实际路线长度。
        function dryDistance(a: number, b: number, km: number) {
            return (
                0.5 *
                (waterStress[a] * Math.min(km, s.waterSpacingKm[a]) +
                    waterStress[b] * Math.min(km, s.waterSpacingKm[b]))
            );
        }

        let previous = -1;
        const sailing = geo.transport?.openMonthMask.slice();
        // 只让曾有机会跨过结冰点的航线逐期重算，热带海路直接沿用常年窗口。
        const coldest = Math.min(0, ...pulse.dT),
            warmest = Math.max(0, ...pulse.dT);
        const seasonalSea = Array.from(network.intake?.iceMargin ?? []).filter(([, margin]) =>
            margin.some((t) => t + coldest < 0 && t + warmest >= 0)
        );
        // 分配本身会计入缺水压力。终年人口变动后，从相同气候重新分水，不重走气候和土壤演替。
        let terminalStress: Float32Array | undefined;
        function refreshWater(
            stages: ArrayLike<number>,
            works: ClimateWorks | null,
            residents: (r: number) => number,
            demand: IrrigationDemand
        ) {
            if (!terminalStress) throw new Error('尚未推演至终年，不能重算终局供水');
            waterStress.set(terminalStress);
            distribute(0, stages, residents, works, waterStress, lag, pulse.endYear, demand);
        }
        function stage(
            y: number,
            stages: ArrayLike<number>,
            works: ClimateWorks | null,
            occupied: (r: number) => number,
            residents: (r: number) => number = () => 0,
            demand?: IrrigationDemand
        ) {
            if (y === previous) return;
            const t = Math.ceil(y / 10),
                dt = (y - Math.max(0, previous)) / 10;
            previous = y;
            if (sailing) {
                for (const [id, margin] of seasonalSea) {
                    let mask = 0;
                    for (let m = 0; m < 12; m++) if (margin[m] + pulse.dT[t] >= 0) mask |= 1 << m;
                    sailing[id] = mask;
                }
            }
            silt.fill(0);
            for (let r = 1; r < n; r++) {
                // 各河段留下一半来沙，尾闾承接余量。分段权重之和为一，绝不在支流复制。
                const path = network.sediment[r];
                let load = erosion[r];
                for (let i = 0; i < path.length && load > 0; i++) {
                    const b = path[i];
                    const deposit = i + 1 === path.length ? load : 0.5 * load;
                    silt[b] += deposit;
                    load -= deposit;
                }
                const k = Math.floor(network.phase[r]);
                const a = zones[k],
                    b = zones[(k + 1) % 4];
                const blend = network.phase[r] - k;
                const rain = a.anomaly[t] * (1 - blend) + b.anomaly[t] * blend;
                const reserve = a.reserve[t] * (1 - blend) + b.reserve[t] * blend;
                water.moisture[r] = 0.5 + unit(0.5 + 0.2 * rain);
                lag[r] = 0.5 + unit(0.5 + 0.2 * reserve);
                const rainfall = a.moisture[t] * (1 - blend) + b.moisture[t] * blend;
                const groundwater = a.recharge[t] * (1 - blend) + b.recharge[t] * blend;
                wet[r] = rainfall + storageShare[r] * (groundwater - rainfall);
                const seasonal = s.riverRegime[r] === 5;
                const drawdown = unit(-reserve / 1.8) * (0.35 + 0.65 * aridity[r]);
                const loss = drawdown * (seasonal ? 0.85 : 0.35) * (1 - 0.6 * s.meltShare[r]);
                riverMonths[r] = Math.round(normalMonths[r] * (1 - loss));
                const lost = normalMonths[r] ? 1 - riverMonths[r] / normalMonths[r] : 0;
                const springLoss = drawdown * (1 - 0.6 * storageShare[r]);
                waterStress[r] = unit(normalMonths[r] ? 0.55 * springLoss + 0.45 * lost : springLoss);
            }
            // 与采收同样按 [y, y+10) 预留，末段不足十年按实际长度。终年只计算可用量。
            if (y === pulse.endYear && demand) terminalStress = waterStress.slice();
            distribute(Math.min(10, pulse.endYear - y), stages, residents, works, waterStress, lag, y, demand);
            for (let r = 1; r < n; r++) {
                settle(r, dt);
                const terrace = works?.terraceK[r] ?? 0;
                const farm = unit((stages[r] - 1) / 4) * unit(occupied(r)) * (1 - 0.6 * graze[r]);
                const irrigation = water.irrigationFlow[r] > 0 ? water.irrigationRel[r] : 0;
                erosion[r] = Math.min(
                    0.2,
                    Math.max(
                        0,
                        erosion[r] +
                            dt *
                                (0.0017 * slope[r] * farm * (1 - 0.9 * terrace) -
                                    erosion[r] * (0.012 * (1 - farm) + 0.03 * terrace))
                    )
                );
                salinization[r] = Math.min(
                    0.2,
                    Math.max(
                        0,
                        salinization[r] +
                            dt *
                                (0.0014 * farm * irrigation * salt[r] -
                                    0.009 * (1 - farm * irrigation) * salinization[r])
                    )
                );
                const thermal = unit(0.35 + 0.4 * graze[r] - s.coldestMonthT[r] / 80);
                // 静态区域权重的凸组合保持上下限与时间均值。灾变和慢退化在校准之外结算。
                const climate = 1 + (0.42 + 0.58 * s.climateSens[r]) * (heat[t] * thermal + wet[r] * (1 - thermal));
                // 有实际种植计划时，水田与旱地实收已按到水量折算。未申请补灌的地块也不扣灌溉损失。
                const irrigationLoss = demand ? 0 : farm * s.irrigationRel[r] * waterStress[r] * 0.09;
                const shock = t ? pulse.volcanicShock[t - 1] : 0;
                const magic = geo.identity.magicEnabled
                    ? 1 + 0.045 * (pulse.magicTrend[t] - 1) * unit(s.resPotential.mana[r])
                    : 1;
                factorK[r] =
                    climate *
                    (1 - irrigationLoss) *
                    magic *
                    (1 - 0.13 * shock) *
                    (1 - erosion[r]) *
                    (1 - salinization[r]);
            }
        }
        // MagicCivil.start 在 stepStage 之后调整本期 capK。工程和底线在真实承载读取点合成一次。
        function balance(r: number, capacity: number, works: number) {
            const catastrophic = capacity < 0.5 * base[r] * factorK[r];
            return Math.max(base[r] * (catastrophic ? 0.1 : 0.65), capacity * works);
        }
        // 灾害在本轮末结算。下一轮只追溯实际受灾的牧区及其当时的游牧政权，
        // 同区多次暴雪取草料损失最大的一次。已经入账的灾亡与余粮均不在这里扣除。
        const snow = new Map<number, { owner: number; fact: DisasterFact; impact: number }>();
        const displaced = new Map<number, { cause: BlizzardCause; ordinary: number; appeal: number }>();
        const surplusFood = new Uint8Array(n);
        function recordBlizzard(r: number, owner: number, fact: DisasterFact, impact: number) {
            if (fact.dk !== 'blizzard' || owner < 0 || graze[r] < 0.45 || impact <= (snow.get(r)?.impact ?? 0)) return;
            snow.set(r, { owner, fact, impact });
        }
        function frontier(
            shortage: Float64Array,
            food: { foodAvailable: ArrayLike<number>; foodDemand: ArrayLike<number> },
            shock: ArrayLike<number>,
            pastoralOwner: (r: number) => number
        ) {
            displaced.clear();
            for (let r = 1; r < n; r++) {
                const surplus = unit((food.foodAvailable[r] - food.foodDemand[r]) / Math.max(1, food.foodDemand[r]));
                surplusFood[r] = Number(surplus > 0 && food.foodDemand[r] > 0);
                const mild = unit(1 - Math.abs(s.coldestMonthT[r] - 6) / 34);
                const pasture =
                    0.45 * s.winterForage[r] +
                    0.25 * s.pasturePotential[r] +
                    0.3 * s.irrigationRel[r] * (1 - waterStress[r]);
                attractiveness[r] = 0.3 * mild + 0.35 * pasture + 0.35 * surplus - shortage[r] - 0.35 * shock[r];
                if (graze[r] < 0.45) continue;
                const cold = unit((1 - factorK[r]) * 8) * (1 - 0.55 * s.winterForage[r]);
                const deficit = unit(0.7 * cold + shortage[r] + 0.8 * shock[r]);
                consecutive[r] = deficit > 0.12 ? Math.min(6, consecutive[r] + 1) : 0;
                pressure[r] = unit(0.6 * pressure[r] + deficit * Math.min(0.7, 0.22 * consecutive[r]));
                const event = snow.get(r);
                let loss = 0;
                if (event && event.owner === pastoralOwner(r) && food.foodDemand[r] > 0) {
                    // 雪埋草场，越冬牧草和本轮可调余粮共同缓冲。只将短缺计入迁徙和劫粮意向。
                    loss = unit(event.impact) * unit(graze[r]) * (1 - 0.7 * s.winterForage[r]) * (1 - 0.75 * surplus);
                    const cause = {
                        sourceEventId: event.fact.eventId,
                        sourceYear: Math.floor(event.fact.occurredAt),
                        forageLoss: loss
                    };
                    displaced.set(r, { cause, ordinary: pressure[r], appeal: attractiveness[r] });
                    pressure[r] += 0.8 * loss * (1 - pressure[r]);
                    attractiveness[r] -= 0.5 * loss;
                }
                severe[r] =
                    shortage[r] >= 0.35 && (Math.max(shock[r], loss) >= 0.45 || cold > 0.65)
                        ? Math.min(3, severe[r] + 1)
                        : 0;
                collapse[r] = severe[r] >= 2 ? 1 : 0;
            }
            snow.clear();
        }
        function pull(a: number, b: number): number {
            if (!pressure[a] || !R.weight[b] || attractiveness[b] <= 0) return 0;
            return pressure[a] * unit((attractiveness[b] - attractiveness[a]) * 2.5);
        }
        // 去掉本场白灾后的同一路线作对照，普通迁徙不记作避荒人数。
        function flight(a: number, b: number) {
            const event = displaced.get(a);
            if (!event) return 0;
            const ordinary = event.ordinary * unit((attractiveness[b] - event.appeal) * 2.5);
            return Math.max(0, pull(a, b) - ordinary);
        }
        function raid(a: number, b: number, farm: boolean) {
            if (collapse[a]) return 0;
            if (displaced.has(a) && (!farm || !surplusFood[b])) return 0;
            return pull(a, b);
        }
        return {
            water,
            budget,
            silt,
            floodBuffer,
            openMonths: (id) => sailing?.[id] ?? 0,
            pressure,
            collapse,
            base,
            stage,
            refreshWater,
            riverMonths,
            waterStress,
            founding,
            dryDistance,
            factor: (r) => factorK[r],
            balance,
            frontier,
            recordBlizzard,
            blizzardCause: (r) => displaced.get(r)?.cause,
            raid,
            flight,
            pull
        };
    }
    G.HistoryClimate = { create, calibrate };
})(globalThis);
