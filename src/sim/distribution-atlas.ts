/* 物种与资源共用同一个地区索引，地图、导出与读数的筛选条件一致。 */
type SpeciesLayer = 'biodiversity' | 'civilizations';
type DistributionTopic = SpeciesLayer | 'resources';
type SpeciesOrigin = { species?: string };
type DistributionMatch = 'any' | 'all';
interface DistributionMark extends ResourceOption {
    color: readonly number[];
    value: number;
}
interface DistributionView extends TradeSelection {
    distributionLayer?: SpeciesLayer;
    balanceLayer?: BalanceLayer;
    balanceTrade?: BalanceTrade;
    distributionIds?: string[];
    distributionMatch?: DistributionMatch;
}
interface DistributionHeat {
    palette: Float32Array;
}
interface MineralDisplayIndex {
    products: Array<string[] | undefined>;
    regionId: Uint32Array;
    regional: Map<number, string[]>;
    belts: (MineralBelt & { deposit: number })[];
}
declare var DistributionAtlas: {
    mines(world: object): MineralDisplayIndex;
    reserves(world: object): ReadonlyMap<string, ReadonlyMap<number, number>>;
    hasDeposit(index: Omit<MineralDisplayIndex, 'belts'>, k: number, view: DistributionView): boolean;
    ramp(topic: DistributionTopic, color?: readonly number[]): number[][];
    heat(world: object, topic: DistributionTopic, ids: readonly string[]): DistributionHeat | undefined;
    civilizations(species: PlanetSpecies[], cultures: SpeciesOrigin[]): PlanetSpecies[];
    query(
        world: object,
        topic: DistributionTopic,
        region: number,
        ids?: readonly string[],
        match?: DistributionMatch
    ): DistributionMark[];
};
(function (G: typeof globalThis) {
    interface Survey {
        cfg?: { speciesLibraries?: PlanetSpecies[]; resourceLibraries?: ResourceItem[] };
        Geo?: GeoWorldData;
        Cv?: { speciesLibraries?: ResourceOption[]; cultures?: SpeciesOrigin[] };
        historyCv?: { cultures?: SpeciesOrigin[] };
        Hc?: ResourcePeriod & {
            Pol?: {
                human?: {
                    economy?: { farmBonus?: ArrayLike<number>; resourceStocks?: ResourceStockTable };
                    snapshots: {
                        offsets: ArrayLike<number>;
                        species: ArrayLike<number>;
                        population: ArrayLike<number>;
                    }[];
                };
            };
        };
    }
    function civilizations(species: PlanetSpecies[], cultures: SpeciesOrigin[]) {
        const formed = new Set(cultures.map((c) => c.species));
        return species.filter((s) => s.intelligent && formed.has(s.id));
    }
    // 仅为可见地区构建数据。切换筛选复用指数，切换世界允许整张缓存回收。
    type Index = {
        cfg: Survey['cfg'];
        geo: GeoWorldData;
        entries: (PlanetSpecies | ResourceItem)[];
        census: object | undefined;
        economy: object | undefined;
        scores: Map<number, Float32Array>;
        ids: readonly string[];
        match: DistributionMatch;
        indices: number[];
        marks: Map<number, DistributionMark[]>;
    };
    const cache = new WeakMap<object, Partial<Record<DistributionTopic, Index>>>();
    function shares(world: Survey, r: number) {
        const census = world.Hc?.Pol?.human?.snapshots.at(-1);
        const residents = world.Cv?.speciesLibraries;
        if (!census || !residents) return;
        const totals = new Map<string, number>();
        let total = 0;
        for (let i = census.offsets[r]; i < census.offsets[r + 1]; i++) {
            const id = residents[census.species[i]]?.id;
            if (!id || census.population[i] <= 0) continue;
            totals.set(id, (totals.get(id) ?? 0) + census.population[i]);
            total += census.population[i];
        }
        for (const [id, n] of totals) totals.set(id, n / total);
        return totals;
    }
    const all: readonly string[] = [];
    function query(
        world: Survey,
        topic: DistributionTopic,
        region: number,
        ids: readonly string[] = all,
        match: DistributionMatch = 'any'
    ) {
        const geo = world.Geo;
        if (!geo?.regionSummary || region <= 0 || region > geo.regionSummary.regionCount) return [];
        const species = world.cfg?.speciesLibraries ?? [];
        const resources = world.cfg?.resourceLibraries ?? [];
        const census = world.Hc?.Pol?.human?.snapshots.at(-1);
        const economy = world.Hc?.Pol?.human?.economy;
        let layers = cache.get(world);
        if (!layers) {
            layers = {};
            cache.set(world, layers);
        }
        let index = layers[topic];
        if (
            !index ||
            index.geo !== geo ||
            index.cfg !== world.cfg ||
            index.census !== census ||
            index.economy !== economy
        ) {
            const entries =
                topic === 'resources'
                    ? resources
                    : topic === 'civilizations'
                      ? civilizations(species, (world.historyCv || world.Cv)?.cultures ?? [])
                      : species;
            index = {
                entries,
                census,
                economy,
                cfg: world.cfg,
                geo,
                scores: new Map(),
                ids: all,
                match: 'any',
                indices: entries.map((_, i) => i),
                marks: new Map()
            };
            layers[topic] = index;
        }
        const { entries } = index;
        if (!entries.length) return [];
        if (
            match !== index.match ||
            ids.length !== index.ids.length ||
            (ids !== index.ids && ids.some((id, i) => id !== index!.ids[i]))
        ) {
            const selected = new Set(ids);
            index.indices = entries.flatMap((x, i) => (!selected.size || selected.has(x.id) ? [i] : []));
            index.ids = ids;
            index.match = match;
            index.marks.clear();
        }
        const hit = index.marks.get(region);
        if (hit) return hit;
        let values = index.scores.get(region);
        if (!values) {
            const populationShares = topic === 'resources' ? undefined : shares(world, region);
            if (topic === 'civilizations') {
                values = Float32Array.from(entries, (entry) => 100 * (populationShares?.get(entry.id) ?? 0));
            } else {
                let population = 0;
                if (census && topic === 'resources') {
                    for (let j = census.offsets[region]; j < census.offsets[region + 1]; j++)
                        population += census.population[j];
                }
                const context: ResourceContext = {
                    summary: geo.regionSummary,
                    region,
                    population,
                    seed: geo.identity.seed,
                    species,
                    farmBonus: economy?.farmBonus?.[region] ?? 0,
                    deposits: geo.deposits,
                    ...ResourceRules.timing(geo, species, region, world.Hc, resources),
                    ...(populationShares && { populationShares })
                };
                values = ResourceRules.distribution(context, resources, topic);
            }
            index.scores.set(region, values);
        }
        const rows: DistributionMark[] = [];
        for (const i of index.indices) {
            if (!(values[i] > 0)) continue;
            const { id, label, color } = entries[i];
            rows.push({ id, label, color, value: Math.round(values[i] * 10) / 10 });
        }
        if (match === 'all' && ids.length && rows.length !== ids.length) rows.length = 0;
        rows.sort((a, b) => b.value - a.value);
        index.marks.set(region, rows);
        return rows;
    }
    // 0、20、40、60、80、100 共六个锚点。图例和区块采样共用同一色带。
    function ramp(topic: DistributionTopic, color?: readonly number[]) {
        const paper = [238, 234, 219];
        if (!color)
            return topic === 'resources'
                ? [paper, [222, 210, 156], [161, 184, 141], [82, 157, 139], [30, 107, 119], [24, 62, 91]]
                : [paper, [211, 211, 160], [159, 188, 136], [99, 158, 114], [43, 117, 100], [24, 70, 74]];
        return [
            paper,
            ...[0.26, 0.53, 0.78, 1].map((t) => paper.map((v, i) => Math.round(v + (color[i] - v) * t))),
            color.map((v) => Math.round(v * 0.6))
        ];
    }
    // 只缓存当前选择的区块颜色，避免在每块高清瓦片上重新求全图渐变。
    const gradients = new WeakMap<
        Survey,
        {
            cfg: Survey['cfg'];
            geo: GeoWorldData;
            census: object | undefined;
            economy: object | undefined;
            topic: DistributionTopic;
            id: string | undefined;
            field: DistributionHeat;
        }
    >();
    function heat(world: Survey, topic: DistributionTopic, ids: readonly string[]) {
        const geo = world.Geo,
            count = geo?.regionSummary?.regionCount;
        if (!geo || !count || ids.length > 1 || topic === 'civilizations') return;
        const id = ids[0],
            prev = gradients.get(world),
            economy = world.Hc?.Pol?.human?.economy,
            census = world.Hc?.Pol?.human?.snapshots.at(-1);
        if (
            prev &&
            prev.cfg === world.cfg &&
            prev.geo === geo &&
            prev.census === census &&
            prev.economy === economy &&
            prev.topic === topic &&
            prev.id === id
        )
            return prev.field;
        const items = topic === 'resources' ? world.cfg?.resourceLibraries : world.cfg?.speciesLibraries;
        if (!items?.length) return;
        const stops = ramp(topic, items.find((item) => item.id === id)?.color);
        const palette = new Float32Array((count + 1) * 3);
        for (let r = 0; r <= count; r++) {
            const marks = query(world, topic, r, ids);
            const score = id
                ? (marks[0]?.value ?? 0)
                : topic === 'resources'
                  ? marks.reduce((sum, x) => sum + x.value, 0) / items.length
                  : (100 * marks.length) / items.length;
            const q = Math.min(5, score / 20),
                i = Math.min(4, Math.floor(q));
            for (let k = 0; k < 3; k++) palette[3 * r + k] = stops[i][k] + (stops[i + 1][k] - stops[i][k]) * (q - i);
        }
        const field = { palette };
        gradients.set(world, { cfg: world.cfg, geo, census, economy, topic, id, field });
        return field;
    }
    // 一份矿床可生产多种物品。沿用经济系统的矿权判定，矿点、矿晕、图例和探针都按物品 ID 筛选。
    const mineCache = new WeakMap<GeoWorldData, {
        items: ResourceItem[] | undefined;
        index: MineralDisplayIndex;
        reserves: Map<string, Map<number, number>>;
    }>();
    function mines(world: Survey & { Geo: GeoWorldData }): MineralDisplayIndex {
        const geo = world.Geo,
            items = world.cfg?.resourceLibraries,
            saved = mineCache.get(geo);
        if (saved && saved.items === items) return saved.index;
        const d = geo.deposits;
        const plan = ResourceRules.miningPlan(geo, items ?? [], 'survey');
        const products = plan.products.map((rows) => rows && [...new Set(rows.map((p) => p.id))]);
        const reserves = new Map<string, Map<number, number>>();
        for (const item of items ?? [])
            if (ResourceRules.nonMining(item) !== item) reserves.set(item.id, new Map());
        const regional = new Map<number, string[]>();
        const belts: MineralDisplayIndex['belts'] = [];
        const byCell = new Map(geo.belts.map((b) => [b.cell + '/' + b.resource, b]));
        for (let i = 0; i < d.count; i++) {
            if (!products[i]?.length) continue;
            const r = d.regionId[i];
            if (r) {
                for (const { id, initial } of ResourceRules.depositLots(d, i, plan.products[i]!)) {
                    const regions = reserves.get(id)!;
                    regions.set(r, (regions.get(r) ?? 0) + initial);
                }
            }
            if (r && !regional.has(r))
                regional.set(
                    r,
                    query(world, 'resources', r).map((row) => row.id)
                );
            const belt = byCell.get(d.headCell[i] + '/' + G.Geology.resources[d.resource[i]]);
            if (belt) belts.push({ ...belt, deposit: i });
        }
        const index = { products, regionId: d.regionId, regional, belts };
        mineCache.set(geo, { items, index, reserves });
        return index;
    }
    function reserves(world: Survey & { Geo: GeoWorldData }) {
        mines(world);
        const initial = mineCache.get(world.Geo)!.reserves;
        const stocks = world.Hc?.Pol?.human?.economy?.resourceStocks;
        if (!stocks) return initial;
        const result = new Map<string, Map<number, number>>();
        for (const [id, rows] of initial) {
            const values = stocks[id]?.remaining;
            result.set(id, values ? new Map(Array.from(rows.keys(), r => [r, values[r]])) : rows);
        }
        return result;
    }
    function hasDeposit(index: Omit<MineralDisplayIndex, 'belts'>, k: number, view: DistributionView) {
        const products = index.products[k],
            ids = view.distributionIds;
        if (view.balanceLayer || !products?.length) return false;
        if (!ids?.length) return true;
        if (!products.some((id) => ids.includes(id))) return false;
        if (view.distributionMatch !== 'all' || ids.length === 1) return true;
        const local = index.regionId[k] ? index.regional.get(index.regionId[k]) : products;
        return !!local && ids.every((id) => local.includes(id));
    }
    G.DistributionAtlas = { query, civilizations, ramp, heat, mines, reserves, hasDeposit };
})(globalThis);
