// Pure carrying-capacity bounds shared by Society's population model. Double precision, no 32-bit casts.
(function (G: typeof globalThis) {
    'use strict';
    type BoundsInput = {
        popMode?: string; popRange?: readonly number[]; eraMax: number; baseline?: number; absoluteMax?: number;
    };
    type Bounds = Readonly<{ popMin: number; popMax: number }>;
    const MAX_POPULATION = 1e12;
    const MAX_BASELINE = 1e6;
    const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
    function bounds(rawMin: number, rawMax: number, input: BoundsInput): Bounds {
        if (!finite(rawMin) || !finite(rawMax) || rawMin < 0 || rawMax < rawMin) throw Error('人口承载原始范围无效');
        if (!finite(input.eraMax) || input.eraMax <= 0 || input.eraMax > MAX_POPULATION) throw Error('人口时代上限无效');
        const baseline = input.baseline ?? 1;
        if (!finite(baseline) || baseline <= 0 || baseline > MAX_BASELINE) throw Error('人口承载基线倍率无效');
        const absoluteMax = input.absoluteMax;
        if (absoluteMax !== undefined && (!finite(absoluteMax) || absoluteMax < 0 || absoluteMax > MAX_POPULATION)) throw Error('人口硬上限无效');
        const capMin = Math.floor(rawMin * baseline), capMax = Math.ceil(rawMax * baseline);
        let popMin: number, popMax: number;
        if (input.popMode === 'range' && input.popRange) {
            const lo = input.popRange[0], hi = input.popRange[1];
            if (!finite(lo) || !finite(hi) || lo < 0 || hi < lo || hi > MAX_POPULATION) throw Error('人口指定范围无效');
            popMin = lo;
            popMax = Math.min(hi, capMax);
            popMin = Math.min(popMin, popMax);
        } else if (capMax > input.eraMax) {
            popMax = input.eraMax;
            popMin = capMax > 0 ? Math.floor(capMin * input.eraMax / capMax) : 0;
        } else {
            popMin = capMin;
            popMax = capMax;
        }
        if (absoluteMax !== undefined) {
            popMax = Math.min(popMax, Math.floor(absoluteMax));
            popMin = Math.min(popMin, popMax);
        }
        return Object.freeze({ popMin, popMax });
    }
    Object.assign(G, { PopulationCapacity: Object.freeze({ bounds, LIMITS: Object.freeze({ MAX_POPULATION, MAX_BASELINE }) }) });
})(globalThis);
