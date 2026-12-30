/* 联合人口账本：文明从属于种族，信仰可以独立改变。 */
interface SocialStratumBasis {
    year: number;
    population: number;
    /** 全国人口加权的发展阶段，保留阶段间的连续变化。 */
    stage: number;
    /** 当年跨境发出与运抵粮食，按全国口粮需求折算。未采集该期时留空。 */
    trade: number | null;
}
interface SocialStratumSample extends SocialStratumBasis {
    regime: string;
    livelihood: string;
    counts: number[];
    needs: Partial<Record<ResourceNeed, number>>;
}
interface SocialStratumPolity {
    born: number;
    died: number | null;
    rebel?: boolean;
    target?: number;
    strata?: SocialStratumSample[];
}
(function (G: typeof globalThis & { HumanPopulation?: object }) {
    'use strict';
    type Identity = 'culture' | 'religion' | 'species';
    function create(nRegions: number, speciesOf: (culture: number) => number) {
        type Group = Record<Identity | 'population', number>;
        const regions = Array.from({ length: nRegions + 1 }, (): Group[] => []);
        const totals = new Float64Array(nRegions + 1);
        // 联合组通常很少，直接按三维身份查找，保留原先的插入顺序与组对象身份。
        function indexOf(groups: readonly Group[], species: number, culture: number, religion: number) {
            for (let i = 0; i < groups.length; i++) {
                const g = groups[i];
                if (g.species === species && g.culture === culture && g.religion === religion)
                    return i;
            }
            return -1;
        }
        function add(r: number, species: number, culture: number, religion: number, population: number) {
            if (!regions[r] || !Number.isSafeInteger(population) || population < 0)
                throw new Error('非法人口或区块');
            if (!population)
                return;
            if (culture !== -1 && speciesOf(culture) !== species)
                throw Error('人口所属的文明和种族不一致');
            const groups = regions[r], i = indexOf(groups, species, culture, religion);
            if (i >= 0)
                groups[i].population += population;
            else
                groups.push({ species, culture, religion, population });
            totals[r] += population;
        }
        function move(from: number, to: number, species: number, culture: number, religion: number, population: number) {
            if (!regions[from] || !regions[to] || !Number.isSafeInteger(population) || population < 0)
                throw new Error('非法迁移');
            const groups = regions[from], i = indexOf(groups, species, culture, religion);
            if (i < 0 || !population || from === to)
                return 0;
            const g = groups[i], n = Math.min(population, g.population);
            g.population -= n;
            totals[from] -= n;
            if (!g.population)
                groups.splice(i, 1);
            add(to, species, culture, religion, n);
            return n;
        }
        function adjust(r: number, species: number, culture: number, religion: number, delta: number) {
            if (!Number.isSafeInteger(delta))
                throw new Error('非法人口变化');
            if (delta >= 0) {
                add(r, species, culture, religion, delta);
                return delta;
            }
            const groups = regions[r], i = indexOf(groups, species, culture, religion);
            const n = Math.min(-delta, i < 0 ? 0 : groups[i].population);
            if (n) {
                const old = groups[i];
                old.population -= n;
                totals[r] -= n;
                if (!old.population)
                    groups.splice(i, 1);
            }
            return -n;
        }
        function convert(r: number, field: 'culture' | 'religion', target: number, fraction: number, source?: number) {
            if (field !== 'culture' && field !== 'religion')
                throw new Error('非法认同维度');
            if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1)
                throw new Error('非法转化比例');
            const owner = field === 'culture' && target !== -1 ? speciesOf(target) : null;
            let changed = 0;
            // 新增加的组已有目标身份，不会在本轮重复转换。删除当前组后下一个组会前移。
            const groups = regions[r];
            for (let i = 0; i < groups.length; i++) {
                const g = groups[i];
                if ((owner !== null && owner !== g.species) || g[field] === target || (source !== undefined && g[field] !== source))
                    continue;
                const n = Math.min(g.population, Math.floor(g.population * fraction));
                if (!n)
                    continue;
                g.population -= n;
                totals[r] -= n;
                if (!g.population)
                    groups.splice(i--, 1);
                add(r, g.species, field === 'culture' ? target : g.culture, field === 'religion' ? target : g.religion, n);
                changed += n;
            }
            return changed;
        }
        function groups(r: number) { return regions[r].map(g => ({ ...g })); }
        // 推演热路径只读访问当前组，不复制数组。人口增减必须经过账本方法。
        function view(r: number): readonly Readonly<Group>[] { return regions[r]; }
        function groupCount(r: number) { return regions[r].length; }
        function total(r: number) { return totals[r]; }
        function dominant(r: number, field: Identity) {
            const groups = regions[r];
            if (groups.length === 1)
                return groups[0][field];
            // 联合组自身过半时，它的任一认同都已占多数。直接按现有人数求和，避免累计舍入误判平局。
            let population = 0;
            let largest: Group | undefined;
            for (const g of groups) {
                population += g.population;
                if (!largest || g.population > largest.population)
                    largest = g;
            }
            if (!largest)
                return -1;
            if (Number.isSafeInteger(population) && largest.population > population / 2)
                return largest[field];
            const counts = new Map<number, number>();
            let best = -1, max = 0;
            for (const g of groups) {
                const v = g[field], n = (counts.get(v) || 0) + g.population;
                counts.set(v, n);
                if (n > max || (n === max && v < best)) {
                    best = v;
                    max = n;
                }
            }
            return best;
        }
        function share(r: number, field: Identity, value: number) {
            if (!totals[r])
                return 0;
            let n = 0;
            for (const g of regions[r])
                if (g[field] === value)
                    n += g.population;
            return n / totals[r];
        }
        // 只存存在的联合组；压缩区块偏移不删减少数群体。
        function snapshot(year: number) {
            const offsets = new Uint32Array(regions.length + 1);
            for (let r = 0; r < regions.length; r++)
                offsets[r + 1] = offsets[r] + regions[r].length;
            const n = offsets[regions.length], species = new Int32Array(n), culture = new Int32Array(n), religion = new Int32Array(n), population = new Float64Array(n);
            let i = 0;
            for (const region of regions)
                for (const g of region) {
                    species[i] = g.species;
                    culture[i] = g.culture;
                    religion[i] = g.religion;
                    population[i] = g.population;
                    i++;
                }
            return { year, offsets, species, culture, religion, population };
        }
        return { add, move, adjust, convert, groups, view, groupCount, total, dominant, share, snapshot };
    }
    // 每期按当时的归属统计。尚未独立的起义军占地仍归原国家，与终年地图口径一致。
    function recordStrata(
        polities: SocialStratumPolity[],
        owner: ArrayLike<number>,
        stage: ArrayLike<number>,
        human: { total(r: number): number },
        food: { foodDemand: ArrayLike<number>; flows?: readonly TradeFlow[] } | null,
        year: number,
        institutions: (p: number) => { regime: string; livelihood: string },
        mode: 'census' | 'first' | 'current' = 'census'
    ) {
        const firstOnly = mode === 'first';
        const needs: Record<number, Partial<Record<ResourceNeed, number>>> = {};
        const census = new Map<number, { population: number; stages: number; demand: number; volume: number }>();
        const national = (r: number) => {
            const p = owner[r], q = polities[p];
            return q?.rebel ? (q.target ?? -1) : p;
        };
        for (let r = 1; r < owner.length; r++) {
            const p = national(r), q = polities[p];
            if (!q || q.born > year || (q.died !== null && q.died <= year)) continue;
            if (firstOnly && q.strata) continue;
            const recorded = q.strata?.at(-1);
            if (recorded?.year === year && mode !== 'current') {
                needs[p] = recorded.needs;
                continue;
            }
            const population = human.total(r);
            if (!population) continue;
            let stats = census.get(p);
            if (!stats) census.set(p, stats = { population: 0, stages: 0, demand: 0, volume: 0 });
            stats.population += population;
            stats.stages += population * stage[r];
            stats.demand += food?.foodDemand[r] ?? 0;
        }
        if (food?.flows) {
            for (const flow of food.flows) {
                if (flow.good !== '@food') continue;
                const a = national(flow.from), b = national(flow.to);
                if (a < 0 || b < 0 || a === b) continue;
                const seller = census.get(a), buyer = census.get(b);
                if (seller) seller.volume += flow.sent;
                if (buyer) buyer.volume += flow.received;
            }
        }
        for (const [p, { population, stages, demand, volume }] of census) {
            const {regime, livelihood} = institutions(p);
            const basis = {year, population, stage: stages / population,
                trade: food?.flows && demand > 0 ? volume / demand : null};
            const sample = stratumSample(basis, regime, livelihood);
            if (mode !== 'current') (polities[p].strata ??= []).push(sample);
            if (!firstOnly) needs[p] = sample.needs;
        }
        if (!firstOnly) {
            for (let p = 0; p < polities.length; p++) {
                const q = polities[p];
                if (q.rebel && q.target !== undefined && needs[q.target]) needs[p] = needs[q.target];
            }
        }
        return needs;
    }

    // 模型权重，列序与国家面板一致。每位居民只按家庭主要身份归入一个阶层。
    //                                     农牧   依附   工匠   商贾   军户   文职   上层
    const strataWeights = [
        [94,   0,    1,    0,   4,    .5,   .5], // 游群
        [87,   4,    3,    1,   3,    1,    1],  // 村落
        [77,  10,    4,    2,   4,    1.5,  1.5], // 酋邦
        [61,  17,    9,    4,   5,    2,    2],  // 城邦
        [55,  23,    9,    4,   5,    2.5,  1.5], // 王国
        [48,  26,   11,    5,   5,    3,    2],  // 古典帝国
        [37,  39,    9,    4,   6,    3,    2],  // 封建
        [44,  21,   15,    8,   5,    6,    1],  // 集权
        [28,   6,   34,   15,   4,   12,    1]   // 当代
    ];
    function stratumSample(sample: SocialStratumBasis, regime: string, livelihood: string): SocialStratumSample {
        const population = Number.isFinite(sample.population) && sample.population > 0 ? Math.round(sample.population) : 0;
        const stage = Number.isFinite(sample.stage) ? Math.max(0, Math.min(8, sample.stage)) : 0;
        const trade = sample.trade;
        const i = Math.max(0, Math.min(7, Math.floor(stage))), t = stage - i;
        const weights = strataWeights[i].map((v, k) => v + (strataWeights[i + 1][k] - v) * t);
        // 生计类型和政体在同一时期也会造成差异。商运强度影响工商户，边际收益递减。
        if (livelihood === 'maritime') { weights[2] *= 1.2; weights[3] *= 1.65; }
        if (livelihood === 'agrarian') weights[0] *= 1.13;
        if (livelihood === 'pastoral' || regime === 'nomad') {
            weights[0] *= 1.35; weights[1] *= .35; weights[4] *= 1.7;
        }
        if (regime === 'feudal' || regime === 'clan') {
            weights[1] *= 1.45; weights[6] *= 1.4;
        } else if (regime === 'central' || regime === 'theo') {
            weights[5] *= regime === 'theo' ? 1.9 : 1.55;
        } else if (regime === 'republic' || regime === 'city') {
            weights[3] *= 1.6; weights[6] *= .62; weights[1] *= .68;
        } else if (regime === 'tribal' || regime === 'primitive') {
            weights[0] *= 1.4; weights[1] *= .3; weights[5] *= .5;
        }
        const commerce = trade && trade > 0 ? trade / (.07 + trade) : 0;
        weights[3] *= 1 + 1.4 * commerce;
        weights[2] *= 1 + .3 * commerce;
        // 最大余数法确保小国的人数同样与户口账本逐人相符。
        const total = weights.reduce((a, b) => a + b, 0);
        const counts = new Array<number>(weights.length).fill(0);
        if (population > 0 && total > 0) {
            const quotas = weights.map(w => population * w / total);
            for (let k = 0; k < quotas.length; k++) counts[k] = Math.floor(quotas[k]);
            const remainder = population - counts.reduce((a, b) => a + b, 0);
            const order = quotas.map((_, k) => k).sort((a, b) => (quotas[b] - counts[b]) - (quotas[a] - counts[a]));
            for (let j = 0; j < remainder; j++) counts[order[j]]++;
        }
        const result = { ...sample, population, stage, regime, livelihood, counts };
        return { ...result, needs: strataNeeds(result) };
    }
    function strataNeeds(sample: Pick<SocialStratumSample, 'population' | 'counts'>): Partial<Record<ResourceNeed, number>> {
        const result: Partial<Record<ResourceNeed, number>> = {food:1};
        const pop = Number.isFinite(sample.population) && sample.population > 0 ? sample.population : 0;
        for (const { id: need } of ResourceRules.needs) {
            if (need === 'food') continue;
            if (pop <= 0) {
                result[need] = 1;
                continue;
            }
            const demand = sample.counts.reduce((sum, n, i) => sum + n * ResourceRules.householdNeeds[i][need], 0);
            result[need] = demand / pop;
        }
        return result;
    }
    G.HumanPopulation = { create, recordStrata, strataNeeds };
})(typeof self !== 'undefined' ? self : globalThis);
