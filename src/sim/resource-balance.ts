/** 终年地区供需。按服务点归一化；不直接把桶、担和石相加。 */
type BalanceLayer = 'needs' | 'goods';
type BalanceTrade = 'before' | 'after' | 'impact';
interface ResourceAccount extends ResourceOption {
    supply: number;
    demand: number;
    met: number;
    mineralShortfall: number;
    mineralHome: number;
    mineralImport: number;
    foodImport: number;
    foodExport: number;
    goodsImport: number;
    goodsExport: number;
}
interface BalanceDetail extends ResourceAccount {
    population: number;
    breakdown: ResourceAccount[];
    comparison: { before: number | null; after: number | null };
    needFactor?: number;
    supplyValue: number;
    demandValue: number;
    shortageValue: number;
    unpriced: number;
}
/** 本轮结算结果。只把已兑现的应急口粮送入人口账，冶炼燃料留给下一轮。 */
interface RegionalSupply {
    relief: Float64Array;
    furnace: Float64Array;
    waterGap: Float32Array;
    fuelGap: Float32Array;
    healthGap: Float32Array;
}
interface ResourceTradeFrame {
    supply?: RegionalSupply;
    period?: ResourcePeriod;
    geo: GeoWorldData;
    cfg: { speciesLibraries?: readonly ResourceSpecies[]; resourceLibraries?: readonly ResourceItem[] };
    population: ArrayLike<number>;
    economy: {
        supply?: RegionalSupply;
        foodDemand: ArrayLike<number>;
        foodProduction?: ArrayLike<number>;
        foodAfterFort: ArrayLike<number>;
        foodImport: ArrayLike<number>;
        guards?: ArrayLike<number>;
        mineralMarket?: MineralMarketSnapshot;
        farmBonus?: ArrayLike<number>;
        goodsTrade?: readonly TradeFlow[];
        trade?: Pick<TradeHistory, 'frames'>;
        needFactors?: Partial<Record<ResourceNeed, ArrayLike<number>>>;
    };
    /** 只传入本期已通行且排除交战、封锁等情况的有向跨国路线。 */
    routes: readonly TradeLink[];
    /** 当年已通行的国内有向段，国内多段调剂与出入境接驳共用。 */
    domesticRoutes?: readonly TradeLink[];
}
type MineralHouseholds = Pick<ResourceTradeFrame, 'period' | 'cfg' | 'economy' | 'population'> & {
    settled?: (r: number) => boolean;
    furnace?: ArrayLike<number>;
};
interface ProductionTable {
    summary: ResourceRegionSummary;
    seed: number;
    species: readonly ResourceSpecies[];
    fresh: readonly ResourceItem[];
    goods: { item: ResourceItem; local: ResourceItem | undefined; fresh: boolean | undefined }[];
    time: ResourceTiming;
    population: Float64Array;
    stages: Float64Array;
    bonus: Float64Array;
    output: Float64Array;
}
declare var ResourceBalance: {
    productionSolver(table: ProductionTable, lane: number, count: number): (year: number) => void;
    startPeriod(geo: GeoWorldData, cfg: ResourceTradeFrame['cfg'], period: ResourcePeriod, population: Float64Array,
        farmBonus?: ArrayLike<number>): () => ResourcePeriod;
    localSolver(formula: MarketFormula): (row: MarketRow) => void;
    feederRoads(links: readonly TradeLink[], reverse: boolean): (port: number) => TradeStop[];
    mineralOffers(
        geo: GeoWorldData, frame: MineralHouseholds, snapshot: MineralMarketSnapshot,
        market: MineralMarket, regions: readonly number[]
    ): Record<string, number[]>;
    readonly foodPerPerson: number;
    supply(size: number): RegionalSupply;
    foodBasket(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        record: FoodRecord,
        population: ArrayLike<number>,
        economy: ResourceTradeFrame['economy'],
        period?: ResourcePeriod
    ): FoodMix;
    mineralShipments(market: MineralMarketSnapshot | undefined, population: ArrayLike<number>): TradeFlow[];
    trade(frame: ResourceTradeFrame): TradeFlow[];
    colors: Record<ResourceNeed, string>;
    detail(world: object, region: number, layer: BalanceLayer, id?: string, trade?: BalanceTrade): BalanceDetail | null;
    change(world: object, layer: BalanceLayer, id?: string): (region: number) => number | undefined;
    paint(world: object, layer: BalanceLayer, id?: string, trade?: BalanceTrade): (region: number) => number[] | undefined;
};
(function (G: typeof globalThis) {
    const colors: Record<ResourceNeed, string> = {
        food: '#b48735',
        water: '#3988aa',
        clothing: '#9274aa',
        housing: '#a96746',
        fuel: '#d16138',
        tools: '#687a91',
        transport: '#289588',
        military: '#aa4658',
        health: '#78a04b',
        luxury: '#b35e98'
    };
    type Series = ArrayLike<number>;
    type Economy = ResourceTradeFrame['economy'];
    interface World {
        Geo?: GeoWorldData;
        cfg?: ResourceTradeFrame['cfg'];
        Hc?: ResourcePeriod & { Pol?: { human?: { economy: Economy; snapshots: readonly { offsets: Series; population: Series }[] } } };
    }
    function row(id: string, label: string): ResourceAccount {
        return {
            id,
            label,
            supply: 0,
            demand: 0,
            met: 0,
            mineralShortfall: 0,
            mineralHome: 0,
            mineralImport: 0,
            foodImport: 0,
            foodExport: 0,
            goodsImport: 0,
            goodsExport: 0
        };
    }
    function add(target: ResourceAccount, part: ResourceAccount) {
        target.supply += part.supply;
        target.demand += part.demand;
        target.met += part.met;
        target.mineralShortfall += part.mineralShortfall;
        target.mineralHome += part.mineralHome;
        target.mineralImport += part.mineralImport;
        target.foodImport += part.foodImport;
        target.foodExport += part.foodExport;
        target.goodsImport += part.goodsImport;
        target.goodsExport += part.goodsExport;
    }
    // 粮账已经按物种、文化与人口计算过，口粮不再叠加同一倍率。
    function factor(e: Economy, r: number, id: ResourceNeed) {
        return id === 'food' ? 1 : (e.needFactors?.[id]?.[r] ?? 1);
    }
    // 一千人的基础生活、生产及公共需求为 100 点。口粮、严寒、缺水和驻军按区修正。
    function requirements(g: GeoRegionSummary, r: number, people: number, e: Economy) {
        const p = people / 1000,
            cold = Math.max(0, Math.min(1, (10 - g.coldestMonthT[r]) / 30));
        const demand = {
            food: e.foodDemand[r] * foodPerPerson,
            water: p * (20 + 4 * (1 - g.irrigationRel[r])),
            clothing: p * (8 + 4 * cold),
            housing: p * 10,
            fuel: p * (9 + 9 * cold),
            tools: p * 7,
            transport: p * 5,
            military: 5 * p + 0.025 * (e.guards?.[r] ?? 0),
            health: 4 * p,
            luxury: 2 * p
        };
        return ResourceRules.needs.map(({ id }) => demand[id] * factor(e, r, id));
    }
    type Use = MarketUse;
    type Quantities = number[] | Float64Array;
    function supply(size: number): RegionalSupply {
        return {
            relief: new Float64Array(size),
            furnace: new Float64Array(size),
            waterGap: new Float32Array(size),
            fuelGap: new Float32Array(size),
            healthGap: new Float32Array(size)
        };
    }
    const foodPerPerson = 0.03;
    const epsilon = 1e-9;
    const needIndex = (key: ResourceNeed) => ResourceRules.needs.findIndex(({ id }) => id === key);
    function plan(items: readonly ResourceItem[]) {
        const foodIndex = needIndex('food');
        const sharesByGood = ResourceRules.mineralShares(items);
        const normal: Use[] = [],
            emergency: Use[] = [];
        let useCount = 0;
        const preference = ResourceRules.needs.map(() => 0);
        const goods = items.map((item, i) => {
            const local = ResourceRules.nonMining(item);
            const uses: Use[] = [];
            let total = 0;
            for (const [j, need] of ResourceRules.needs.entries()) {
                const weight = item.needs[need.id];
                if (!weight) continue;
                const limit = item.emergency?.[need.id];
                const use = { i, j, weight, limit, index: useCount++ };
                uses.push(use);
                if (!limit) total += weight;
                if (!local) continue;
                if (limit) emergency.push(use);
                else {
                    normal.push(use);
                    preference[j] += weight;
                }
            }
            return { item, uses, total, fresh: local?.sources.some((s) => s.template === 'fresh'), local, shares: sharesByGood[i] };
        });
        const staples = normal.filter(({ j }) => j === foodIndex);
        const shipping = normal.filter(({ j }) => j !== foodIndex);
        // 矿物已通过专用市场调运，余量只能在当地补普通需求。
        const materials = goods.flatMap(({ local, uses }) =>
            local ? [] : uses.filter(({ j, limit }) => j !== foodIndex && !limit)
        );
        const mixed = normal.filter(({ i, j }) => j !== foodIndex && goods[i].shares.some((v) => v > 0));
        const localUses = normal.concat(materials);
        // 同用途的备选和可调拨的矿物在建表时分组，各区无需遍历无关品种。
        const substitutes = ResourceRules.needs.map((_, j) => localUses.filter(use => use.j === j));
        const versatile = localUses.filter(use => goods[use.i].uses.length > 1);
        const ores = goods.flatMap(({ item, shares, uses, total }, i) => {
            const keys = shares.flatMap((share, k) => share ? [k] : []);
            return keys.length ? [{ i, item, shares, keys, uses, total }] : [];
        });
        return {
            goods, fresh: drinkingGoods(items), normal, emergency, staples, shipping, preference, materials, mixed, localUses, foodIndex,
            // 矿物报价和单区粮单当场用完余额。交易库存必须独占，不能共用此行。
            scratch: { free: new Float64Array(goods.length), missing: new Float64Array(substitutes.length), localUse: new Float64Array(useCount) },
            emergencyOres: emergency.some(({ i }) => goods[i].shares.some(v => v > 0)),
            useCount, substitutes, versatile, ores, allocate: allocator(goods.length, substitutes.length),
            waterIndex: needIndex('water'), fuelIndex: needIndex('fuel'), healthIndex: needIndex('health')
        };
    }
    type Plan = ReturnType<typeof plan>;
    // 推演图和资源库在本次建档期间只读。切换图或物品组合时重新编译。
    const plans = new WeakMap<ResourceRegions, { items: readonly ResourceItem[]; catalog: Plan }>();
    function marketPlan(items: readonly ResourceItem[], period?: ResourcePeriod) {
        const graph = period?.R;
        if (!graph) return plan(items);
        const prior = plans.get(graph);
        if (prior?.items === items) return prior.catalog;
        const catalog = plan(items);
        plans.set(graph, { items, catalog });
        return catalog;
    }
    function deliveries(record: FoodRecord, visit: (lot: FoodDelivery) => void) {
        for (const flow of record.food) {
            if (flow.lots) flow.lots.forEach(visit);
            else visit(flow);
        }
        record.domestic?.forEach(visit);
    }
    // 贸易前保留国内调剂。只撤回跨境批次，发货地还原发出量，收货地扣除实收量。
    const domesticBooks = new WeakMap<FoodRecord, {
        record: FoodRecord;
        sent: Map<number, number>;
        received: Map<number, number>;
    }>();
    function domesticFood(frame: FoodRecord) {
        const cached = domesticBooks.get(frame);
        if (cached) return cached;
        const sent = new Map<number, number>(), received = new Map<number, number>();
        deliveries({ food: frame.food }, (lot) => {
            sent.set(lot.from, (sent.get(lot.from) ?? 0) + lot.sent);
            received.set(lot.to, (received.get(lot.to) ?? 0) + lot.received);
        });
        const record: FoodRecord = { ...frame, food: [] };
        const book = { record, sent, received };
        domesticBooks.set(frame, book);
        return book;
    }
    // 先算发粮区自己的物资分配。常规口粮可换品种，其他用途已占用的量和应急份额都不装船。
    const foodBasket: typeof ResourceBalance.foodBasket = (geo, cfg, record, population, economy, period) => {
        const result: FoodMix = {};
        if (!geo.regionSummary || !cfg.resourceLibraries?.length) return result;
        const sent = new Map<number, number>();
        deliveries(record, ({ from, sent: n }) => sent.set(from, (sent.get(from) ?? 0) + n));
        if (!sent.size) return result;
        const catalog = marketPlan(cfg.resourceLibraries, period);
        const { goods, staples } = catalog;
        const { trade: previousTrade, ...local } = economy;
        function pack(r: number, shipped: number, stock: Prepared) {
            settleLocal(stock, catalog);
            const mix = [];
            let total = 0;
            for (const { i, weight, index } of staples) {
                const { item, total: weights } = goods[i];
                const edible = stock.annual[i] * weight / weights;
                const amount = Math.min(edible, stock.free[i] + stock.localUse[index]);
                if (!(amount > epsilon)) continue;
                mix.push({ good: item.id, amount });
                total += amount;
            }
            if (!total) return;
            // 不能把少量可追溯产物放大到超过其年产量。差额仍按生计粮记账。
            const scale = foodPerPerson / Math.max(total, shipped * foodPerPerson);
            for (const part of mix) part.amount *= scale;
            result[r] = mix;
        }
        // 仅调出区需要组装粮单。先汇总同一来源的发运量，再独立核对各区可用的粮食品种。
        if (G.MarketWorkers?.available(population.length)) {
            const ok = G.MarketWorkers.run(cfg.resourceLibraries, catalog, population,
                (r, row) => prepareStock(geo, cfg, local, r, population[r], catalog, period, false, false, row),
                (r, stock) => {
                    finishStock(stock, catalog);
                    pack(r, sent.get(r)!, stock);
                }, Array.from(sent.keys()));
            if (ok) return result;
        }
        for (const [r, shipped] of sent) pack(r, shipped, domesticStock(geo, cfg, local, r, population[r], catalog, period, false, false, catalog.scratch));
        return result;
    };
    // 每批实物按发出量扣库存、按到货量入账。粮运禁止转售，调出区不会同时调入。
    const foodBooks = new WeakMap<FoodRecord, Map<number, Map<string, number>>>();
    function localFood(record: FoodRecord, r: number) {
        const cached = foodBooks.get(record);
        if (cached) return cached.get(r);
        const book = new Map<number, Map<string, number>>();
        const adjust = (region: number, good: string, delta: number) => {
            let quantities = book.get(region);
            if (!quantities) book.set(region, (quantities = new Map()));
            quantities.set(good, (quantities.get(good) ?? 0) + delta);
        };
        deliveries(record, ({ from, to, sent, received }) => {
            let remaining = foodPerPerson;
            for (const { good, amount } of record.foodMix?.[from] ?? []) {
                adjust(from, good, -sent * amount);
                adjust(to, good, received * amount);
                remaining -= amount;
            }
            if (remaining > epsilon) adjust(from, '@food', -sent * remaining);
        });
        foodBooks.set(record, book);
        return book.get(r);
    }

    // 所有尚有库存和需求的配对同时按权重分配。每轮耗尽一份库存、填平一项需求或碰到该用途的上限。
    // 同一物品只有一个余额，已满足的用途不再占用下一轮的量。
    function allocator(size: number, needs: number) {
        // 每份商品表自用计算空间。只复用临时权重，不跨地区保留供需量。
        const active: Use[] = [];
        const supplyRate = new Float64Array(size);
        const demandRate = new Float64Array(needs);
        return function allocate(
            uses: Use[],
            free: Quantities,
            missing: Quantities,
            record: (use: Use, amount: number) => void,
            maxAmount?: (use: Use) => number,
            capacity = Infinity
        ) {
            let elapsed = 0;
            let count = uses.length;
            let candidates = uses;
            while (count && capacity > epsilon) {
                supplyRate.fill(0);
                demandRate.fill(0);
                let rate = 0, step = Infinity, remaining = 0;
                // 权重为正，累计权重只增不减，能支持的分配步长只会缩短。
                // 边累加边取最小值等价于对最终权重再扫描一遍，不改变扣货与记账次序。
                for (let k = 0; k < count; k++) {
                    const use = candidates[k];
                    const { i, j, weight } = use;
                    const supply = free[i], demand = missing[j];
                    if (!(supply > epsilon && demand > epsilon)) continue;
                    if (maxAmount) {
                        const limit = maxAmount(use) / weight;
                        if (elapsed > 0 && limit <= elapsed + epsilon) continue;
                        step = Math.min(step, limit - elapsed);
                    }
                    active[remaining++] = use;
                    supplyRate[i] += weight;
                    demandRate[j] += weight;
                    rate += weight;
                    step = Math.min(step, supply / supplyRate[i], demand / demandRate[j]);
                }
                if (!remaining) return;
                count = remaining;
                candidates = active;
                step = Math.min(step, capacity / rate);
                if (!(step > epsilon)) return;
                for (let k = 0; k < count; k++) {
                    const use = active[k];
                    const { i, j, weight } = use;
                    const amount = Math.min(free[i], missing[j], step * weight);
                    free[i] -= amount;
                    missing[j] -= amount;
                    record(use, amount);
                }
                capacity -= step * rate;
                elapsed += step;
            }
        };
    }

    // 复用分途径的自然基数，农业工程和当期用地在结算时计入。
    interface YieldIndex {
        species: ResourceTradeFrame['cfg']['speciesLibraries'];
        resources: ResourceTradeFrame['cfg']['resourceLibraries'];
        arrivals: ResourceTiming['arrivals'];
        fresh: ResourceItem[];
        regions: Map<number, {
            stage: number;
            era: number;
            from: number; until: number;
            sources: (number[] | undefined)[];
        }>;
    }
    const yields = new WeakMap<GeoWorldData, YieldIndex>();
    // 争用取水量时保留全部含淡水来源的物品，以及原库中的先后次序。
    const drinkingGoods = (items: readonly ResourceItem[] = []) =>
        items.filter(item => item.sources.some(s => s.template === 'fresh'));
    function localProduction(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        r: number,
        bonus: number,
        goods: Plan['goods'],
        population: number,
        period?: ResourcePeriod
    ) {
        const time = ResourceRules.timing(geo, cfg.speciesLibraries ?? [], r, period, cfg.resourceLibraries);
        let index = yields.get(geo);
        if (!index || index.species !== cfg.speciesLibraries || index.resources !== cfg.resourceLibraries || index.arrivals !== time.arrivals) {
            index = { species: cfg.speciesLibraries, resources: cfg.resourceLibraries, arrivals: time.arrivals, fresh: drinkingGoods(cfg.resourceLibraries), regions: new Map() };
            yields.set(geo, index);
        }
        return productionAt(geo.regionSummary!, geo.identity.seed, index.species ?? [], index.fresh, goods, time,
            index.regions, r, population, bonus, new Array<number>(goods.length));
    }
    // 单线程与并行计算共用全部算式。区块之间没有求和，也不消费随机数。
    function productionAt(
        summary: ResourceRegionSummary, seed: number, species: readonly ResourceSpecies[], resources: readonly ResourceItem[],
        goods: ProductionTable['goods'], time: ResourceTiming, regions: YieldIndex['regions'],
        r: number, population: number, bonus: number, output: Quantities
    ) {
        const prior = regions.get(r);
        const era = ResourceRules.eraFor(time.year);
        const context: ResourceContext = { summary, region: r, population, species, resources, seed, ...time };
        // 只缓存气候、时代与传播决定的分途径基数。地块份额、库存和可取水量随期变化。
        let basis = prior;
        if (!basis || basis.stage !== time.stage || basis.era !== era || time.year < basis.from || time.year >= basis.until) {
            // 同一份传播表中，两次抵达之间可用的物种不变。回看早年时重新核对。
            let until = Infinity;
            if (time.arrivals) for (const years of time.arrivals.values()) {
                const arrival = years[r];
                if (arrival > time.year && arrival < until) until = arrival;
            }
            const { stocks, land, water, ...fixed } = context;
            const evaluate = ResourceRules.evaluator(fixed);
            const sources = goods.map(({ local, fresh }) => {
                if (!local || fresh) return;
                const values = evaluate(local).sources.map(source => source.output);
                // 基数全为零的商品不受当期用地、余量或补灌倍率影响。
                return values.some(Boolean) ? values : undefined;
            });
            basis = { stage: time.stage, era, from: time.year, until, sources };
            regions.set(r, basis);
        }
        let freshYield: ReturnType<typeof ResourceRules.evaluator> | undefined;
        for (let i = 0; i < goods.length; i++) {
            const { item, local, fresh } = goods[i];
            const values = basis.sources[i];
            if (local && fresh) {
                const water = (freshYield ??= ResourceRules.evaluator(context))(local);
                output[i] = ResourceRules.annual(item, water.output, population);
            } else if (local && values) {
                output[i] = ResourceRules.annual(item, ResourceRules.realizedOutput(local, values, r, time, bonus), population);
            } else output[i] = 0;
        }
        return output;
    }
    const productionSolver: typeof ResourceBalance.productionSolver = (table, lane, count) => {
        const { summary, seed, species, fresh, goods, time, population, stages, bonus } = table;
        const regions: YieldIndex['regions'] = new Map();
        const rows: Float64Array[] = [];
        const n = goods.length;
        for (let r = 1 + lane; r < population.length; r += count)
            rows[r] = table.output.subarray(r * n, (r + 1) * n);
        // 每个区始终归同一个线程，跨年复用该区基数。只写自己的行。
        return year => {
            time.year = year;
            for (let r = 1 + lane; r < population.length; r += count) {
                if (!(population[r] > 0)) {
                    rows[r].fill(0);
                    continue;
                }
                time.stage = stages[r];
                productionAt(summary, seed, species, fresh, goods, time, regions, r, population[r], bonus[r], rows[r]);
            }
        };
    };
    // 本轮从采收结束到人口变化前，共用同一批非矿年产量。未启用子线程时按需计算。
    const startPeriod: typeof ResourceBalance.startPeriod = (geo, cfg, period, population, farmBonus) => {
        if (!geo.regionSummary || !cfg.resourceLibraries?.length) return () => period;
        const catalog = marketPlan(cfg.resourceLibraries, period);
        const { stages } = period;
        const finish = stages && stages.length === population.length && G.MarketWorkers?.available(population.length)
            ? G.MarketWorkers.produce({
                summary: geo.regionSummary, seed: geo.identity.seed, species: cfg.speciesLibraries, fresh: catalog.fresh,
                goods: catalog.goods, population, stages, farmBonus,
                time: ResourceRules.timing(geo, cfg.speciesLibraries ?? [], 1, period, cfg.resourceLibraries)
            })
            : undefined;
        return () => {
            const rows = finish?.();
            if (rows) return { ...period, annual: r => rows[r] };
            const annual = new Array<Quantities>(population.length);
            return { ...period, annual: r => annual[r] ??= localProduction(geo, cfg, r, farmBonus?.[r] ?? 0, catalog.goods, population[r], period) };
        };
    };
    // 矿产市场按可达人口计算供给强度，跨国货单和各区到货必须使用相同的换算率。
    function mineralShipments(market: MineralMarketSnapshot | undefined, population: Series): TradeFlow[] {
        if (!market?.flows.length) return [];
        const factor = new Map<number, number>();
        for (let r = 1; r < market.owner.length; r++) {
            const owner = market.owner[r];
            if (owner >= 0) factor.set(owner, (factor.get(owner) ?? 0) + ResourceRules.oreUnits(population[r]));
        }
        const shipments: TradeFlow[] = [];
        for (const flow of market.flows) {
            const n = factor.get(market.owner[flow.to]) ?? 0;
            if (n > 0) shipments.push({ ...flow, sent: flow.sent * n, received: flow.received * n });
        }
        return shipments;
    }
    interface Stock {
        free: Quantities;
        missing: Quantities;
        target: number[];
        furnaceNeed: number;
        extraFuel: number;
    }
    function prepareStock(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        e: Economy,
        r: number,
        population: number,
        catalog: Plan,
        period?: ResourcePeriod,
        before = false,
        detailed = false,
        batch?: MarketRow
    ) {
        const g = geo.regionSummary!,
            market = e.mineralMarket,
            m = market?.markets[market.owner[r]];
        const { goods, normal, foodIndex } = catalog;
        const target = requirements(g, r, population, e);
        const annual = period?.annual?.(r) ?? localProduction(geo, cfg, r, e.farmBonus?.[r] ?? 0, goods, population, period);
        const parts: ResourceAccount[][] = detailed ? goods.map(() => []) : [];
        const frame = e.trade?.frames.at(-1);
        const domestic = before && frame ? domesticFood(frame) : undefined;
        const food = frame && localFood(domestic?.record ?? frame, r);
        const free = batch?.free ?? annual.slice();
        batch?.free.set(annual);
        const oreFactor = ResourceRules.oreUnits(population);
        let dedicatedFuel = 0;
        const reserves: { amount: number; imported: number; mixedUnused?: number }[] = [];
        // 战略矿物的专用需求独立结算。混合来源可用同品补缺，不把矿运放回普通出口库存。
        if (detailed) for (let i = 0; i < goods.length; i++) {
            const { item, uses } = goods[i];
            for (const { j } of uses) {
                const part = row(item.id, item.label);
                parts[i][j] = part;
                if (j === foodIndex) part.foodExport = Math.max(0, -(food?.get(item.id) ?? 0));
            }
        }
        if (m) for (const { i, item, shares, keys, uses, total } of catalog.ores) {
            const netStock = m.products[item.id];
            const arrivals = m.importedProducts[item.id];
            const departures = m.exportedProducts?.[item.id];
            // 没有货源的纯矿品不能抵扣任何用途。查阅明细时仍须计入专用需求和短缺。
            if (!detailed && !goods[i].local && !netStock && !arrivals && !departures) continue;
            let amount = 0, importedSpare = 0;
            for (const { j, weight, limit } of uses) {
                if (limit) continue;
                for (const k of keys) {
                    const scale = (weight / total) * oreFactor;
                    // products 已经扣除出口并计入到岸。还原到贸易前时按产品和矿种分别回拨。
                    const landed = arrivals?.[k] ?? 0;
                    const net = netStock?.[k] ?? 0;
                    const sent = departures?.[k] ?? 0;
                    const original = net - landed + sent;
                    // 仅从各区实际结余中出货，不把全国出口均摊给没有结余的居民。
                    const debit = sent * (m.exportWeights?.[item.id]?.[r] ?? 1);
                    const homeAfterExport = Math.max(0, original - debit);
                    const available = (before ? Math.max(0, original) : homeAfterExport + landed) * scale;
                    const wanted = m.demand[k] * shares[k] * scale;
                    const imported = before ? 0 : landed * scale;
                    const fill = Math.min(free[i], Math.max(0, wanted - available));
                    free[i] -= fill;
                    const surplus = j !== foodIndex ? Math.max(0, available - wanted) : 0;
                    const spareImports = Math.min(imported, surplus);
                    amount += surplus;
                    importedSpare += spareImports;
                    if (j === catalog.fuelIndex) dedicatedFuel += Math.min(available, wanted) + fill;
                    if (!detailed) continue;
                    const part = parts[i][j];
                    part.mineralImport += imported - spareImports;
                    part.mineralHome += available - surplus - (imported - spareImports);
                    part.supply += available - surplus + fill;
                    part.mineralShortfall += Math.max(0, wanted - available - fill);
                    part.demand += wanted;
                    part.met += Math.min(available, wanted) + fill;
                }
            }
            // 先扣完各用途的专用份额，再让纯矿产余量参与本地分配。混合来源仍用自身的普通库存。
            if (!amount) continue;
            reserves[i] = { amount, imported: importedSpare };
            if (!goods[i].local) free[i] = amount;
        }

        // 驻防及粮运已在粮账扣过，按同一口径保留调入量和常规食物的可用上限。
        const received = domestic?.received.get(r) ?? 0;
        const cap = Math.max(0, e.foodAfterFort[r] + (domestic?.sent.get(r) ?? 0) - received) * foodPerPerson;
        const delivered = Math.max(0, e.foodImport[r] - received) * foodPerPerson;
        const inbound = Math.min(cap, delivered);
        // 已留作工业燃料的专用矿物冲抵备料需求。剩余部分和居民共用当地库存及到货量。
        const furnaceNeed = market?.fuelDemand?.[r] ?? 0;
        const extraFuel = Math.max(0, furnaceNeed - dedicatedFuel);
        target[catalog.fuelIndex] += extraFuel;
        const missing = batch?.missing ?? target.slice();
        batch?.missing.set(target);
        missing[foodIndex] = Math.max(0, Math.min(cap, target[foodIndex]) - inbound);
        const localUse = (batch?.localUse ?? new Array<number>(catalog.useCount)).fill(0);
        const used = (use: Use, amount: number) => {
            localUse[use.index] += amount;
            if (!detailed) return;
            const part = parts[use.i][use.j];
            part.supply += amount;
            part.met += amount;
            part.demand += amount;
        };
        const subsistence = row('@food', '生计粮');
        subsistence.foodExport = Math.max(0, -(food?.get('@food') ?? 0));
        if (detailed && inbound > 0) {
            const receive = (part: ResourceAccount, amount: number) => {
                const consumed = amount * Math.min(1, target[foodIndex] / inbound);
                part.foodImport = amount;
                part.supply += amount;
                part.met += consumed;
                part.demand += consumed;
            };
            let traced = 0;
            for (const { i, j } of normal) {
                if (j !== foodIndex) continue;
                const quantity = food?.get(goods[i].item.id) ?? 0;
                if (quantity <= 0) continue;
                const amount = quantity * (inbound / delivered);
                receive(parts[i][j], amount);
                traced += amount;
            }
            if (inbound - traced > epsilon) receive(subsistence, inbound - traced);
        }
        // 只有混合矿源可能已经用普通产量抵扣了专用需求。
        const initial = m && catalog.emergencyOres ? free.slice() : annual;
        return {
            m, detailed, reserves, free, missing, parts, target, cap, inbound, initial, localUse, used, subsistence,
            furnaceNeed, extraFuel, food, annual, production: e.foodProduction?.[r]
        };
    }

    type Prepared = ReturnType<typeof prepareStock>;

    // 本地常规用途与替代品只读商品规则，所有改动都限定在当前地区这一行。
    function distribute(catalog: MarketFormula, allocate: Plan['allocate'], free: Quantities,
        missing: Quantities, localUse: Quantities, used: Prepared['used']) {
        const { goods, localUses } = catalog;
        allocate(localUses, free, missing, used);
        // 例如富余石料可以接手木材已承担的营建量，腾出木材补燃料缺口。
        for (const use of catalog.versatile) {
            if (missing[use.j] <= epsilon) continue;
            for (const other of goods[use.i].uses) {
                if (other.limit || other.j === use.j) continue;
                let swappable = localUse[other.index];
                if (swappable <= epsilon) continue;
                for (const alt of catalog.substitutes[other.j]) {
                    if (free[alt.i] <= epsilon) continue;
                    const amount = Math.min(swappable, free[alt.i], missing[use.j]);
                    free[alt.i] -= amount;
                    missing[use.j] -= amount;
                    swappable -= amount;
                    used(alt, amount);
                    used(other, -amount);
                    used(use, amount);
                    if (swappable <= epsilon || missing[use.j] <= epsilon) break;
                }
            }
        }
    }

    function localSolver(formula: MarketFormula) {
        const allocate = allocator(formula.goods.length, formula.substitutes.length);
        return ({ free, missing, localUse }: MarketRow) => {
            distribute(formula, allocate, free, missing, localUse, (use, amount) => {
                localUse[use.index] += amount;
            });
        };
    }

    function finishStock(stock: Prepared, catalog: Plan) {
        const { m, detailed, missing, used, reserves, parts, cap, inbound, target, production, subsistence } = stock;
        const { mixed, goods, foodIndex } = catalog;
        // 混合来源先使用普通库存。额外的矿产只补本地缺口，不混入可再次出口的普通货物。
        if (m && mixed.some(({ i }) => reserves[i])) {
            const stock = new Array<number>(goods.length).fill(0);
            for (const { i } of mixed) stock[i] = reserves[i]?.amount ?? 0;
            catalog.allocate(mixed, stock, missing, (use, amount) => {
                const { i, j } = use;
                const imported = amount * (reserves[i].imported / reserves[i].amount);
                used(use, amount);
                if (!detailed) return;
                parts[i][j].mineralHome += amount - imported;
                parts[i][j].mineralImport += imported;
            });
            for (const { i, j, weight } of mixed) {
                const reserve = reserves[i];
                if (!reserve) continue;
                reserve.mixedUnused = stock[i];
                if (!detailed) continue;
                const { item, total } = goods[i];
                const remainder = stock[i] * weight / (total - (item.emergency?.food ? 0 : (item.needs.food ?? 0)));
                const imported = remainder * (reserve.imported / reserve.amount);
                parts[i][j].mineralImport += imported;
                parts[i][j].mineralHome += remainder - imported;
                parts[i][j].supply += remainder;
            }
        }
        // 人口粮账含未单列的生计活动。仅认已生产、扣过军需与外运、尚未被具名食物解释的口粮。
        // 先用常规口粮，不能因物资库没有列全当地食物而消耗应急物资。
        if (production !== undefined && missing[foodIndex] > epsilon) {
            const spent = Math.max(0, Math.min(cap, target[foodIndex]) - inbound - missing[foodIndex]);
            const available = Math.max(0, production * foodPerPerson - spent - subsistence.foodExport);
            const eaten = Math.min(missing[foodIndex], available);
            missing[foodIndex] -= eaten;
            subsistence.supply += eaten;
            subsistence.met += eaten;
            subsistence.demand += eaten;
        }
    }

    function domesticStock(geo: GeoWorldData, cfg: ResourceTradeFrame['cfg'], e: Economy, r: number, population: number,
        catalog: Plan, period?: ResourcePeriod, before = false, detailed = false, scratch?: MarketRow) {
        const stock = prepareStock(geo, cfg, e, r, population, catalog, period, before, detailed, scratch);
        distribute(catalog, catalog.allocate, stock.free, stock.missing, stock.localUse, stock.used);
        finishStock(stock, catalog);
        return stock;
    }
    // 先锁定已结算的专用矿物，再动用常规分配之后的应急份额。报价与明细使用同一笔扣减。
    function settleLocal(stock: Prepared, catalog: Plan) {
        const { free, missing, target, cap, initial, used } = stock;
        const { materials, foodIndex, emergency } = catalog;
        for (const { i } of materials) free[i] = 0;
        missing[foodIndex] += Math.max(0, target[foodIndex] - cap);
        const before = missing[foodIndex];
        if (emergency.length) catalog.allocate(emergency, free, missing, used, ({ i, limit }) => initial[i] * limit! / 100);
        const relief = Math.max(0, before - missing[foodIndex]) / foodPerPerson;
        if (!stock.food) return relief;
        // 粮运在普通货物报价前扣实物。若调出的品种也在本地餐桌上，只在当期已确认的口粮总量内换粮。
        for (const use of catalog.staples) {
            const { i, index } = use;
            const sent = -(stock.food.get(catalog.goods[i].item.id) ?? 0);
            if (sent <= 0) continue;
            const replace = Math.min(stock.localUse[index], Math.max(0, sent - free[i]));
            free[i] = Math.max(0, free[i] - sent);
            if (replace <= epsilon) continue;
            used(use, -replace);
            if (stock.production !== undefined) {
                stock.subsistence.met += replace;
                stock.subsistence.supply += replace;
                stock.subsistence.demand += replace;
            } else missing[foodIndex] += replace;
        }
        return relief;
    }

    const mineralOffers: typeof ResourceBalance.mineralOffers = (geo, frame, snapshot, market, regions) => {
        const { cfg, economy, population, period } = frame;
        const catalog = marketPlan(cfg.resourceLibraries!, period);
        const offers: Record<string, number[]> = Object.create(null);
        const weights: Record<string, Record<number, number>> = Object.create(null);
        const candidates: { i: number; spare: number[]; byRegion: Record<number, number>; sum: number }[] = [];
        for (const [i, { item, shares, uses }] of catalog.goods.entries()) {
            const amounts = market.products[item.id];
            if (!amounts) continue;
            // 国别市场先给出可售上限。货品还需逐项保留已承诺的专用量，不能用同矿种另一种货品抵扣。
            const spare = amounts.map((n, k) => Math.max(0, n - market.demand[k] * shares[k]));
            if (!spare.some((n) => n > epsilon)) continue;
            offers[item.id] = spare;
            if (!uses.some((u) => !u.limit && u.j !== catalog.foodIndex)) continue;
            const byRegion: Record<number, number> = Object.create(null);
            weights[item.id] = byRegion;
            candidates.push({ i, spare, byRegion, sum: 0 });
        }
        if (!candidates.length) return offers;
        const e = { ...economy, mineralMarket: snapshot };
        // 只报价民用分配后真正剩下的矿产。
        function quote(r: number, { reserves, free }: Prepared) {
            for (const candidate of candidates) {
                const reserve = reserves[candidate.i];
                // 纯矿产的余额就在当地库存中，混合来源只计单列的矿产余额。
                candidate.byRegion[r] = reserve ? (reserve.mixedUnused ?? free[candidate.i]) / reserve.amount : 0;
            }
        }
        // 仅本国的区块能并行核算留用量，国与国之间仍按原先的抵达、报价和成交次序结算。
        const done = G.MarketWorkers?.run(cfg.resourceLibraries!, catalog, population,
            (r, row) => prepareStock(geo, cfg, e, r, population[r], catalog, period, false, false, row),
            (r, stock) => {
                finishStock(stock, catalog);
                quote(r, stock);
            }, regions);
        let people = 0;
        // 按原区序累加，不按批次完成顺序执行浮点加法。
        for (const r of regions) {
            if (!(population[r] > 0)) continue;
            people += population[r];
            if (!done) quote(r, domesticStock(geo, cfg, e, r, population[r], catalog, period, false, false, catalog.scratch));
            for (const candidate of candidates) candidate.sum += candidate.byRegion[r] * population[r];
        }
        for (const { spare, byRegion, sum } of candidates) {
            // 按人口折算全国可售量，出货时按各区未用余量扣减。
            const fraction = people > 0 ? sum / people : 0;
            for (let k = 0; k < spare.length; k++) spare[k] *= fraction;
            if (fraction > 0) for (const r of regions) if (population[r] > 0) byRegion[r] /= fraction;
        }
        market.exportWeights = weights;
        return offers;
    };

    function budget(
        geo: GeoWorldData,
        cfg: ResourceTradeFrame['cfg'],
        e: Economy,
        r: number,
        population: number,
        catalog: Plan,
        period?: ResourcePeriod,
        flows: readonly TradeFlow[] = [],
        before = false
    ) {
        const { goods, normal, preference, materials, foodIndex } = catalog;
        const stock = domesticStock(geo, cfg, e, r, population, catalog, period, before, true);
        const { reserves, free, missing, parts, target, cap, inbound, localUse, subsistence } = stock;
        // 按替换后的实际去向拆分矿物来源。已消耗量由 used 入账，只追加未用余量。
        if (e.mineralMarket && materials.length) {
            for (const use of materials) {
                const { i, j, weight } = use;
                const reserve = reserves[i];
                if (!reserve?.amount) continue;
                const { item, total } = goods[i];
                const nonFood = total - (item.emergency?.food ? 0 : (item.needs.food ?? 0));
                const unused = (free[i] * weight) / nonFood;
                const quantity = localUse[use.index] + unused;
                const foreign = quantity * (reserve.imported / reserve.amount);
                const part = parts[i][j];
                part.mineralHome += quantity - foreign;
                part.mineralImport += foreign;
                part.supply += unused;
            }
        }
        settleLocal(stock, catalog);
        // 本地常规来源不够时，已运到的同用途替代品按实际到岸量入账。
        for (const flow of flows) {
            const i = goods.findIndex((x) => x.item.id === flow.good);
            const j = ResourceRules.needs.findIndex((x) => x.id === flow.need);
            if (i < 0 || j < 0) continue;
            const part = parts[i]?.[j];
            if (!part) continue;
            if (flow.from === r) {
                part.goodsExport += flow.sent;
                free[i] = Math.max(0, free[i] - flow.sent);
            } else {
                const amount = Math.min(missing[j], flow.received);
                part.goodsImport += flow.received;
                part.supply += flow.received;
                part.met += amount;
                part.demand += amount;
                missing[j] -= amount;
            }
        }
        // 余量仍可在贸易时按接收地需要改作其他用途。这里只为地图归类一次，不能再次入账。
        let extraFood = Math.max(0, cap - Math.max(inbound, target[foodIndex]));
        for (const [i, { item, total, uses }] of goods.entries()) {
            if (free[i] <= epsilon) continue;
            const nonFood = total - (item.emergency?.food ? 0 : (item.needs.food ?? 0));
            if (!nonFood) {
                const amount = Math.min(extraFood, free[i]);
                parts[i][foodIndex].supply += amount;
                extraFood -= amount;
            } else {
                for (const { j, weight, limit } of uses)
                    if (!limit && j !== foodIndex) parts[i][j].supply += (free[i] * weight) / nonFood;
            }
        }
        if (e.foodProduction && extraFood > epsilon) subsistence.supply += extraFood;
        // 基础需求在供给之前确定，仅把尚未满足的部分分摊到可选物品，零产地也能发出需求。
        for (const { i, j, weight } of normal) parts[i][j].demand += (missing[j] * weight) / preference[j];
        const byGood = goods.map(({ item }) => row(item.id, item.label));
        const byNeed = ResourceRules.needs.map(({ id, label }, j) => {
            const category = row(id, label);
            if (!preference[j]) category.demand = missing[j];
            return category;
        });
        for (const [i, { uses }] of goods.entries())
            for (const { j } of uses) {
                add(byNeed[j], parts[i][j]);
                add(byGood[i], parts[i][j]);
            }
        add(byNeed[foodIndex], subsistence);
        const total = row('', '全部需求');
        for (const category of byNeed) add(total, category);
        return { total, byGood, byNeed, parts, population, free, missing, subsistence };
    }
    type FreightTier = 'water' | 'bulk' | 'perishable' | 'standard' | 'precious';
    // 同一批货物的运输条件由来源和常规用途决定，改名、复制、切换收货用途都不改变途中损耗。
    function freightTier({ item, local, fresh }: Plan['goods'][number]): FreightTier {
        const from = (method: string) => local?.sources.some(s => ResourceRules.template(s.template).method === method);
        const regular = (need: ResourceNeed) => !!item.needs[need] && !item.emergency?.[need];
        if (fresh && regular('water')) return 'water';
        if (from('forest')) return 'bulk';
        if (item.anchorValue >= 6 || regular('luxury') || (regular('health') && !regular('food') && from('gather')))
            return 'precious';
        if (from('herd') || from('fish') || regular('food')) return 'perishable';
        if ((regular('housing') || regular('fuel')) && item.anchorValue < 1.2) return 'bulk';
        return 'standard';
    }
    const FREIGHT_SPEC: Record<FreightTier, { maxRoad: number; maxSea: number; roadDecay: number; seaDecay: number; desertBlock?: boolean }> = {
        // 淡水特设：仅限短途陆路引水/载水，不可远途或跨海大宗贩运。
        water: { maxRoad: 4.5, maxSea: 0, roadDecay: 2.6, seaDecay: 0, desertBlock: false },
        bulk: { maxRoad: 10, maxSea: 45, roadDecay: 14, seaDecay: 95, desertBlock: true },
        perishable: { maxRoad: 22, maxSea: 55, roadDecay: 34, seaDecay: 110 },
        standard: { maxRoad: 42, maxSea: 120, roadDecay: 72, seaDecay: 240 },
        precious: { maxRoad: 90, maxSea: 200, roadDecay: 165, seaDecay: 380 }
    };
    function legRetention(tier: FreightTier, mode: TradeLink['mode'], days: number, arid: number) {
        if (tier === 'water') {
            if (mode !== 'road' || days > FREIGHT_SPEC.water.maxRoad) return 0;
            return 1 / (1 + (days / FREIGHT_SPEC.water.roadDecay) ** 2);
        }
        const spec = FREIGHT_SPEC[tier];
        if (days > journeyLimit(tier, mode) || (mode === 'road' && spec.desertBlock && arid > 0.35)) return 0;
        const decay = mode !== 'road' ? spec.seaDecay : spec.roadDecay / (1 + (tier === 'perishable' ? 0.95 : 0.45) * arid);
        return 1 / (1 + days / Math.max(1, decay));
    }
    function journeyLimit(tier: FreightTier, mode: TradeLink['mode']) {
        return mode === 'road' ? FREIGHT_SPEC[tier].maxRoad : FREIGHT_SPEC[tier].maxSea;
    }
    // 集货从口岸反向查找，分拨顺向查找。只经国内路网及内河，各口岸只搜索一次。
    // 保留各段的水陆、旱度及运力引用，接驳不能绕过主干线同样的禁运与折损。
    function feederRoads(links: readonly TradeLink[], reverse: boolean) {
        const roads: TradeLink[][] = [], cached: TradeStop[][] = [];
        // 同一张路网依次查各口岸。按首次发现次序取各地最短路径，等时路径维持原序。
        const best: (TradeStop | undefined)[] = [], queue: TradeStop[] = [];
        for (const leg of links) {
            if (leg.mode === 'sea' || !(leg.days >= 0 && leg.days <= 24)) continue;
            (roads[reverse ? leg.to : leg.from] ??= []).push(leg);
        }
        return (port: number) => {
            const known = cached[port];
            if (known) return known;
            const first: TradeStop = {r: port, days: 0, legs: []};
            const visited = [port];
            best[port] = first;
            queue.length = 0;
            queue.push(first);
            for (let i = 0; i < queue.length; i++) {
                const here = queue[i];
                if (best[here.r] !== here || !roads[here.r]) continue;
                for (const leg of roads[here.r]) {
                    const r = reverse ? leg.from : leg.to, days = here.days + leg.days;
                    if (days > 24 || days >= (best[r]?.days ?? Infinity)) continue;
                    if (!best[r]) visited.push(r);
                    const next = { r, days, legs: reverse ? [leg, ...here.legs] : [...here.legs, leg] };
                    best[r] = next;
                    queue.push(next);
                }
            }
            const stops = visited.map(r => best[r]!);
            for (const r of visited) best[r] = undefined;
            stops.sort((a,b) => a.days - b.days);
            cached[port] = stops;
            return stops;
        };
    }
    /** 沿已通行的路、港按等效经济距离调运。货物按物理属性分层计损，淡水仅走短途独立配额。 */
    function trade({ geo, cfg, economy, population, routes, domesticRoutes = [], period, supply }: ResourceTradeFrame): TradeFlow[] {
        const flows: TradeFlow[] = [];
        // 同一组逐区数组会跨期复用。荒废、迁空或断供后不能继承上一期的备料与缺口。
        if (supply) for (const column of Object.values(supply)) column.fill(0);
        if (!geo.regionSummary || !cfg.resourceLibraries?.length || (!supply && !routes.length && !domesticRoutes.length)) return flows;
        const catalog = marketPlan(cfg.resourceLibraries, period);
        const markets = new Array<Stock | undefined>(population.length);
        function settle(region: number, base: Prepared) {
            const relief = settleLocal(base, catalog);
            if (supply) {
                const shortage = Math.max(0, economy.foodDemand[region] - economy.foodAfterFort[region]);
                supply.relief[region] = Math.min(shortage, relief);
            }
            const { free, missing, target, furnaceNeed, extraFuel } = base;
            return { free, missing, target, furnaceNeed, extraFuel };
        }
        // 各地库存独立，全部备好后再按既定顺序发运。
        if (supply && G.MarketWorkers) {
            const ok = G.MarketWorkers.run(cfg.resourceLibraries, catalog, population,
                (region, row) => prepareStock(geo, cfg, economy, region, population[region], catalog, period, false, false, row),
                (region, base) => {
                    finishStock(base, catalog);
                    markets[region] = settle(region, base);
                });
            if (!ok) markets.fill(undefined);
        }
        function market(region: number): Stock {
            return markets[region] ??= settle(region, domesticStock(geo, cfg, economy, region, population[region], catalog, period));
        }
        const tiers = catalog.goods.map(freightTier);
        const useSpecs = catalog.shipping.map((use) => {
            const good = catalog.goods[use.i];
            const need = ResourceRules.needs[use.j].id;
            const tier = tiers[use.i];
            // 有限运力下，高单位价值商品适度获得更高装运权重，避免低值重货挤占商队。
            const valueWeight = use.weight * Math.pow(Math.max(0.25, good.item.anchorValue), 0.26);
            return { use: { ...use, weight: valueWeight }, tier, good: good.item.id, need };
        });
        const waterSpecs = useSpecs.filter((s) => s.tier === 'water');
        const cargoSpecs = useSpecs.filter((s) => s.tier !== 'water');

        function feeders(legs: readonly TradeLink[]) {
            return { collect: feederRoads(legs, true), distribute: feederRoads(legs, false) };
        }
        const general = feeders(domesticRoutes);
        // 货类限制在寻路前生效。新通河道或穿沙捷径不应挤掉原有的淡水、大宗货道路。
        const networks = new Map<FreightTier, typeof general>();
        function restricted(tier: FreightTier) {
            const known = networks.get(tier);
            if (known) return known;
            const legs = domesticRoutes.filter(leg => legRetention(tier, leg.mode, leg.days, leg.arid ?? 0) > 0);
            const network = legs.length === domesticRoutes.length ? general : feeders(legs);
            networks.set(tier, network);
            return network;
        }
        function catchment(sites: TradeStop[], exclude?: number) {
            const entries = [];
            let people = 0;
            for (const stop of sites) {
                const { r, days } = stop;
                if (!(population[r] > 0)) continue;
                if (exclude !== undefined && (!stop.legs.length || stop.legs.some(leg => leg.from === exclude))) continue;
                people += population[r] / (1 + days / 24);
                entries.push({ r, days, legs: stop.legs, stock: market(r) });
            }
            return { entries, people };
        }
        // 每条有向段只有一份运力。直接调剂、多段调剂和跨境接驳从同一处扣除。
        function allowance(link: TradeLink, people: number) {
            const { mode, days } = link;
            const rate = mode === 'sea' ? 0.022 : mode === 'river' ? 0.011 : 0.0036 / (1 + 0.85 * (link.arid ?? 0));
            return {
                cargo: people * rate / (1 + days / (mode === 'road' ? 22 : 75)),
                water: mode === 'road' && days <= FREIGHT_SPEC.water.maxRoad ? people * 0.0014 / (1 + days * 0.6) : 0
            };
        }
        const slots = new Map<TradeLink, ReturnType<typeof allowance>>();
        const room = (leg: TradeLink) => {
            let value = slots.get(leg);
            if (!value) {
                value = allowance(leg, Math.min(population[leg.from], population[leg.to]));
                slots.set(leg, value);
            }
            return value;
        };
        function retention(tier: FreightTier, stop: TradeStop) {
            let keep = 1;
            for (const leg of stop.legs) {
                const free = room(leg);
                if ((tier === 'water' ? free.water : free.cargo) <= epsilon) return 0;
                keep *= legRetention(tier, leg.mode, leg.days, leg.arid ?? 0);
            }
            return keep;
        }
        // 先按各段实际装货量反推能发出的最大值，成交时再按逐段净到货量扣减下一段。
        function capacity(tier: FreightTier, stop: TradeStop, debit?: number) {
            const key = tier === 'water' ? 'water' : 'cargo';
            let keep = 1, limit = Infinity;
            for (const leg of stop.legs) {
                const free = room(leg);
                limit = Math.min(limit, free[key] / keep);
                if (debit !== undefined) free[key] = Math.max(0, free[key] - debit * keep);
                keep *= legRetention(tier, leg.mode, leg.days, leg.arid ?? 0);
            }
            return limit;
        }
        const effectiveDistance = (r: TradeLink) =>
            r.mode !== 'road' ? r.days * 0.35 : r.days * (1 + 0.75 * (r.arid ?? 0));
        const byCost = (a: TradeLink, b: TradeLink) =>
            effectiveDistance(a) - effectiveDistance(b) || a.from - b.from || a.to - b.to || a.edge - b.edge;
        const locals: ReturnType<typeof catchment>[] = [];
        const local = (r: number) => locals[r] ??= catchment([{ r, days: 0, legs: [] }]);
        // 一次只分配一个批次。物品和用途索引均来自本期商品表，不需逐条路线重建索引。
        const available = new Float64Array(catalog.goods.length);
        const required = new Float64Array(ResourceRules.needs.length);
        const nearest = new Float64Array(catalog.goods.length);
        const limits = new Float64Array(catalog.useCount);
        const shipments = new Float64Array(catalog.useCount);
        const mainRetention = new Float64Array(catalog.goods.length);
        const candidates: Use[] = [], manifest: typeof useSpecs = [];
        const orders = new Map<number, number>();
        const localOrders = new Float64Array(required.length);
        const record = (use: Use, amount: number) => { shipments[use.index] += amount; };
        const maximum = (use: Use) => limits[use.index];
        function dispatch(link: TradeLink, phase: 'direct' | 'internal' | 'foreign') {
            const { from, to, days, mode } = link;
            const arid = link.arid ?? 0;
            if (!(Number.isFinite(days) && days >= 0) || from === to) return;
            const internal = phase !== 'foreign';
            const home = internal ? room(link) : undefined;
            if (home && home.cargo <= epsilon && home.water <= epsilon) return;
            // 国内多段只在目的地最后一段调度，货源须沿可达路径来货，不让货物绕回原地。
            function terminals({ collect, distribute }: typeof general) {
                const origin = phase === 'direct' ? local(from) : catchment(collect(from), internal ? to : undefined);
                const destination = internal ? local(to) : catchment(distribute(to));
                return { origin, destination };
            }
            const all = terminals(general);
            const { origin, destination } = all;
            if (!origin.people || !destination.people) return;
            let water: typeof all | undefined, bulk: typeof all | undefined;
            function access(tier: FreightTier) {
                if (phase === 'direct' || (tier !== 'water' && tier !== 'bulk')) return all;
                if (tier === 'water') return water ??= terminals(restricted(tier));
                return bulk ??= terminals(restricted(tier));
            }
            const quota = home ?? allowance(link, Math.min(origin.people, destination.people));
            const dispatchBatch = (specs: typeof useSpecs, key: 'water' | 'cargo') => {
                const cap = quota[key];
                if (!(cap > epsilon) || !specs.length) return;
                const single = origin.entries.length === 1 && destination.entries.length === 1;
                const oneSink = destination.entries.length === 1 ? destination.entries[0].stock.missing : undefined;
                required.fill(0);
                orders.clear();
                localOrders.fill(0);
                candidates.length = manifest.length = 0;
                // 商品表中同一物品的用途相邻。第一个有需求的用途负责计算该物品的集货量。
                let lastGood = -1;
                for (const spec of specs) {
                    const { use, tier } = spec;
                    const { i, j, index } = use;
                    if (oneSink && !(oneSink[j] > epsilon)) continue;
                    if (single && !(origin.entries[0].stock.free[i] > epsilon)) continue;
                    if (i !== lastGood) {
                        lastGood = i;
                        available[i] = 0;
                        const keepMain = legRetention(tier, mode, days, arid);
                        if (!(keepMain > 0)) continue;
                        mainRetention[i] = keepMain;
                        if (phase === 'direct') {
                            available[i] = origin.entries[0].stock.free[i];
                            nearest[i] = 0;
                        } else {
                            nearest[i] = Infinity;
                            for (const site of access(tier).origin.entries) {
                                if (site.days + days > journeyLimit(tier, mode)) break;
                                if (!(site.stock.free[i] > epsilon)) continue;
                                const keep = retention(tier, site);
                                if (!keep) continue;
                                nearest[i] = Math.min(nearest[i], site.days);
                                available[i] += Math.min(site.stock.free[i], capacity(tier, site)) * keep;
                            }
                        }
                    }
                    if (!(available[i] > epsilon)) continue;
                    const mainRet = mainRetention[i];
                    // 同一收货区的替代品只计最大订单。保留差量累加顺序，避免改变精度。
                    let demand = 0;
                    if (internal) {
                        demand = destination.entries[0].stock.missing[j] / mainRet;
                        if (demand > localOrders[j]) {
                            required[j] += demand - localOrders[j];
                            localOrders[j] = demand;
                        }
                    } else {
                        for (const site of access(tier).destination.entries) {
                            if (nearest[i] + days + site.days > journeyLimit(tier, mode)) break;
                            if (!(site.stock.missing[j] > epsilon)) continue;
                            const keep = retention(tier, site);
                            if (!keep) continue;
                            const amount = Math.min(site.stock.missing[j] / keep, capacity(tier, site)) / mainRet;
                            demand += amount;
                            const order = site.r * required.length + j;
                            const prior = orders.get(order) ?? 0;
                            if (amount > prior) {
                                orders.set(order, amount);
                                required[j] += amount - prior;
                            }
                        }
                    }
                    if (!(demand > epsilon)) continue;
                    limits[index] = demand;
                    shipments[index] = 0;
                    candidates.push(use);
                    manifest.push(spec);
                }
                if (!candidates.length) return;
                catalog.allocate(candidates, available, required, record, maximum, cap);
                // 先按权重定各物品的配额，再把行程余量最短的货卸在近端，留足能走完全程的货给腹地。
                if (destination.entries.length > 1 && manifest.length > 1) {
                    const reach = (spec: typeof manifest[number]) => journeyLimit(spec.tier, mode) - nearest[spec.use.i];
                    manifest.sort((a, b) => reach(a) - reach(b));
                }
                for (const { use, tier, good, need } of manifest) {
                    const amount = shipments[use.index];
                    if (!(amount > epsilon)) continue;
                    const { i, j } = use;
                    const mainRet = mainRetention[i];
                    const { origin: { entries: originEntries }, destination: { entries: destEntries } } = access(tier);
                    let left = amount, a = 0, b = 0;
                    while (left > epsilon && a < originEntries.length && b < destEntries.length) {
                        const source = originEntries[a], sink = destEntries[b];
                        const totalDays = source.days + days + sink.days;
                        const rSrc = retention(tier, source);
                        const rDst = retention(tier, sink);
                        const free = source.stock.free, missing = sink.stock.missing;
                        if (free[i] <= epsilon || !(rSrc > 0)) { a++; continue; }
                        if (missing[j] <= epsilon || !(rDst > 0)) { b++; continue; }
                        if (totalDays > journeyLimit(tier, mode)) {
                            if (source.days >= sink.days) a++;
                            else b++;
                            continue;
                        }
                        const inbound = mainRet * rDst;
                        const originLimit = Math.min(free[i], capacity(tier, source)) * rSrc;
                        const destLimit = Math.min(missing[j] / inbound, capacity(tier, sink) / mainRet);
                        const loaded = Math.min(left, originLimit, destLimit, quota[key]);
                        if (!(loaded > epsilon)) {
                            if (quota[key] <= epsilon) break;
                            if (originLimit <= destLimit) a++;
                            else b++;
                            continue;
                        }
                        const sent = loaded / rSrc, received = loaded * inbound;
                        quota[key] -= loaded;
                        capacity(tier, source, sent);
                        capacity(tier, sink, loaded * mainRet);
                        free[i] = Math.max(0, free[i] - sent);
                        missing[j] = Math.max(0, missing[j] - received);
                        left -= loaded;
                        flows.push({
                            ...link, from: source.r, to: sink.r, days: totalDays,
                            good, need, sent, received
                        });
                    }
                }
            };

            dispatchBatch(cargoSpecs, 'cargo');
            if (quota.water > epsilon && waterSpecs.length)
                dispatchBatch(waterSpecs, 'water');
        }
        const domestic = [...domesticRoutes].sort(byCost);
        for (const link of domestic) dispatch(link, 'direct');
        for (const link of domestic) dispatch(link, 'internal');
        for (const link of [...routes].sort(byCost)) dispatch(link, 'foreign');
        // 没有外贸路线的地区也要结算。民用取暖优先，冶炼只能使用已备妥的余量和专用矿物。
        if (supply) {
            const { waterIndex, fuelIndex, healthIndex } = catalog;
            for (let r = 1; r < population.length; r++) {
                if (!(population[r] > 0)) continue;
                const { missing, target, furnaceNeed, extraFuel } = market(r);
                const gap = (j: number, industrial = 0) => {
                    const demand = target[j] - industrial;
                    return demand > epsilon ? Math.max(0, missing[j] - industrial) / demand : 0;
                };
                supply.furnace[r] = Math.max(0, furnaceNeed - Math.min(extraFuel, missing[fuelIndex]));
                supply.waterGap[r] = gap(waterIndex);
                supply.fuelGap[r] = gap(fuelIndex, extraFuel);
                supply.healthGap[r] = gap(healthIndex);
            }
        }
        return flows;
    }
    // A10 只查本地区。本期航次按端点建一次索引，出口扣发运量、进口只记净到货。
    const records = new WeakMap<readonly TradeFlow[], Map<number, TradeFlow[]>>();
    function localFlows(flows: readonly TradeFlow[], r: number) {
        let index = records.get(flows);
        if (!index) {
            index = new Map();
            for (const flow of flows) {
                for (const region of [flow.from, flow.to]) {
                    let rows = index.get(region);
                    if (!rows) index.set(region, (rows = []));
                    rows.push(flow);
                }
            }
            records.set(flows, index);
        }
        return index.get(r) ?? [];
    }
    function account(world: World, r: number, goods: Plan, before: boolean) {
        const geo = world.Geo,
            g = geo?.regionSummary,
            human = world.Hc?.Pol?.human,
            census = human?.snapshots.at(-1);
        if (!geo || !g || !human || !census || r <= 0 || r > g.regionCount) return null;
        let population = 0;
        for (let i = census.offsets[r]; i < census.offsets[r + 1]; i++) population += census.population[i];
        if (!(population > 0)) return null;
        const e = human.economy;
        const deliveries = e.goodsTrade?.length ? localFlows(e.goodsTrade, r) : [];
        const owners = e.trade?.frames.at(-1)?.owners;
        const domestic = (flow: TradeFlow) => !!owners && owners[flow.from] >= 0 && owners[flow.from] === owners[flow.to];
        return budget(
            geo,
            world.cfg ?? {},
            e,
            r,
            population,
            goods,
            world.Hc,
            before ? deliveries.filter(domestic) : deliveries,
            before
        );
    }
    function coverage(row: ResourceAccount) {
        return row.demand > 0 ? Math.min(1, row.met / row.demand) : null;
    }
    function detail(world: World, region: number, layer: BalanceLayer, id = '', trade: BalanceTrade = 'after'): BalanceDetail | null {
        const catalog = plan(world.cfg?.resourceLibraries ?? []);
        const goods = catalog.goods;
        const before = trade === 'before';
        const ledger = account(world, region, catalog, before);
        if (!ledger) return null;
        const { total, byGood, byNeed, parts, population } = ledger;
        const rows = layer === 'needs' ? byNeed : byGood;
        const index = rows.findIndex((x) => x.id === id);
        if (id && index < 0) return null;
        const selected = id ? rows[index] : total;
        const other = account(world, region, catalog, !before)!;
        const opposite = !id ? other.total : (layer === 'needs' ? other.byNeed : other.byGood)[index];
        const comparison = {
            before: coverage(before ? selected : opposite),
            after: coverage(before ? opposite : selected)
        };
        const breakdown = !id
            ? rows
            : layer === 'needs'
              ? parts.map((a) => a[index]).filter(Boolean)
              : byNeed.flatMap((n, j) => (parts[index][j] ? [{ ...parts[index][j], id: n.id, label: n.label }] : []));
        if ((ledger.subsistence.supply || ledger.subsistence.foodExport) && ((layer === 'needs' && id === 'food') || (layer === 'goods' && !id)))
            breakdown.push(ledger.subsistence);
        breakdown.sort((a, b) => b.demand - b.met - (a.demand - a.met) || b.supply - a.supply);
        // 不同物品先按各自固定价换算，再合并为同一需求的价值。缺口逐项累计。
        let supplyValue = 0,
            demandValue = 0,
            shortageValue = 0,
            priced = 0;
        for (let i = 0; i < goods.length; i++) {
            if (layer === 'goods' && index >= 0 && i !== index) continue;
            const entry = layer === 'needs' && index >= 0 ? parts[i][index] : byGood[i];
            if (!entry) continue;
            const price = goods[i].item.anchorValue;
            supplyValue += ResourceRules.value(entry.supply, price);
            demandValue += ResourceRules.value(entry.demand, price);
            shortageValue += ResourceRules.value(Math.max(0, entry.demand - entry.met), price);
            priced += entry.demand;
        }
        const detail: BalanceDetail = {
            ...selected,
            comparison,
            breakdown,
            population,
            supplyValue,
            demandValue,
            shortageValue,
            unpriced: Math.max(0, selected.demand - priced)
        };
        if (layer === 'needs' && index >= 0)
            detail.needFactor = factor(world.Hc!.Pol!.human!.economy, region, ResourceRules.needs[index].id);
        return detail;
    }
    function score(x: ResourceAccount) {
        if (!x.demand) return x.supply > 0 ? 2 : NaN;
        const ratio = x.met / x.demand;
        return ratio < 0.999999 ? ratio : Math.min(2, x.supply / x.demand);
    }
    // 红褐、土黄、灰绿、蓝绿分别对应短缺、偏紧、平衡和有余。保留同档内的供需差异。
    const stops = [
        [0, 156, 57, 45],
        [0.5, 188, 88, 65],
        [0.8, 216, 173, 95],
        [1, 154, 181, 163],
        [1.5, 49, 132, 130]
    ];
    function balanceColor(value: number) {
        for (let i = 1; i < stops.length; i++) {
            const a = stops[i - 1],
                b = stops[i];
            if (value > b[0]) continue;
            const t = (value - a[0]) / (b[0] - a[0]);
            return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
        }
        return stops[stops.length - 1].slice(1);
    }
    function impactColor(delta: number) {
        const neutral = [231, 228, 216], end = delta < 0 ? [184, 88, 66] : [25, 131, 125];
        const t = Math.sqrt(Math.min(1, Math.abs(delta) / 0.3));
        return neutral.map((v, i) => v + (end[i] - v) * t);
    }
    // 供需色阶要区分余量，贸易影响只比较满足率。两种指标共用每期的一次核算。
    type SeriesPair = { scores: Float32Array; coverage: Float32Array };
    type Cache = {
        economy: Economy;
        census: object | undefined;
        items: ResourceTradeFrame['cfg']['resourceLibraries'];
        flows: Economy['goodsTrade'];
        frame: TradeFrame | undefined;
        minerals: MineralMarketSnapshot | undefined;
        goods: Plan;
        values: Record<'before' | 'after', Map<number, SeriesPair>>;
    };
    const cache = new WeakMap<World, Cache>();
    function metric(world: World, layer: BalanceLayer, id: string, trade: BalanceTrade) {
        const human = world.Hc?.Pol?.human;
        if (!human) return () => undefined;
        const economy = human.economy, census = human.snapshots.at(-1), items = world.cfg?.resourceLibraries;
        let saved = cache.get(world);
        const frame = economy.trade?.frames.at(-1);
        if (!saved || saved.economy !== economy || saved.census !== census || saved.items !== items ||
            saved.flows !== economy.goodsTrade ||
            saved.frame !== frame || saved.minerals !== economy.mineralMarket) {
            saved = {
                economy,
                census,
                items,
                flows: economy.goodsTrade,
                goods: plan(items ?? []),
                frame,
                minerals: economy.mineralMarket,
                values: { before: new Map(), after: new Map() }
            };
            cache.set(world, saved);
        }
        const { goods, values } = saved;
        const offset =
            layer === 'needs'
                ? ResourceRules.needs.findIndex((n) => n.id === id)
                : goods.goods.findIndex((x) => x.item.id === id);
        if (id && offset < 0) return () => undefined;
        const index = !id ? 0 : 1 + offset + (layer === 'needs' ? 0 : ResourceRules.needs.length);
        function measure(region: number, phase: 'before' | 'after') {
            const table = values[phase];
            let result = table.get(region);
            if (!result) {
                const a = account(world, region, goods, phase === 'before');
                const rows = a ? [a.total, ...a.byNeed, ...a.byGood] : [];
                result = {
                    scores: Float32Array.from(rows, score),
                    coverage: Float32Array.from(rows, (row) => coverage(row) ?? NaN)
                };
                table.set(region, result);
            }
            return result;
        }
        return (region: number) => {
            if (trade === 'impact') {
                const delta = measure(region, 'after').coverage[index] - measure(region, 'before').coverage[index];
                return Number.isFinite(delta) ? delta : undefined;
            }
            const value = measure(region, trade).scores[index];
            return Number.isFinite(value) ? value : undefined;
        };
    }
    function change(world: World, layer: BalanceLayer, id = '') {
        return metric(world, layer, id, 'impact');
    }
    function paint(world: World, layer: BalanceLayer, id = '', trade: BalanceTrade = 'after') {
        const get = metric(world, layer, id, trade);
        const ramp = trade === 'impact' ? impactColor : balanceColor;
        return (region: number) => {
            const value = get(region);
            return value === undefined ? undefined : ramp(value);
        };
    }
    G.ResourceBalance = {
        startPeriod, productionSolver, localSolver, feederRoads, colors, detail, paint, change, trade, supply, foodPerPerson, foodBasket, mineralShipments, mineralOffers };
})(globalThis);
