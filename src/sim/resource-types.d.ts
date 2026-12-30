/** 物品与来源是两级对象。同一个物品可从不同地区、不同途径取得。 */
interface ResourceOption {
    id: string;
    label: string;
}
interface ResourceTemplate extends ResourceOption {
    method: string;
    chance: number;
    share: number;
    habitats: string[];
    description: string;
}
interface ResourcePreference {
    factor: string;
    min: number;
    idealMin: number;
    idealMax: number;
    max: number;
}
interface ResourceSource {
    template: string;
    /** 出现率与开发份额均为 0–100 的整数百分比。 */
    chance: number;
    share: number;
    habitats?: string[];
    environment?: ResourcePreference[];
    /** 空字符串代表当地林木或猎物总体，未设置则为非生物来源。 */
    species?: string;
    mineral?: string;
    rock?: string;
    /** 目标矿床的埋深区间。depth 独立表示可开发深度。 */
    minDepth?: number;
    maxDepth?: number;
    depth?: number;
    forage?: number;
    winter?: number;
    water?: number;
    open?: number;
    pen?: boolean;
}
type ResourceNeed =
    'food' | 'water' | 'clothing' | 'housing' | 'fuel' | 'tools' | 'transport' | 'military' | 'health' | 'luxury';
/** 新建和编辑时计算自动价格，重开时校验并沿用世界快照中的成交基准。 */
type ResourcePriceContext = 'draft' | 'snapshot';
interface PlantProfile {
    origin?: 'multiple' | 'single';
    temperature?: [number, number];
    environment?: ResourcePreference[];
}
interface ResourceItem extends ResourceOption {
    /** 种植或采集的植物从资源本身读取生长条件和起源。 */
    plant?: PlantProfile;
    /** 产物独立命名，可由多种生物供应。同一次采收也可以得到多种共产品。 */
    shared?: true;
    /** 仅在魔法世界影响估值的稀有属性，0–100，不占用库存。 */
    magicAffinity?: number;
    magical: boolean;
    /** 自动估价在配置校验时确定，手动定价直接采用填写的单价。 */
    pricing: 'auto' | 'manual';
    /** 实际产出指数 100 时，每千人每年产出的数量，按物品 unit 计。 */
    annualYield: number;
    /** 每单位物品的固定锚点单价，跨年份、地区不变。 */
    anchorValue: number;
    /** 基准生产条件下的产出倍率（百分比，0–500）。 */
    yieldRate: number;
    /** 完全适生时每平方公里的满储量。狩猎以猎获份计，其余按成品单位。 */
    stockDensity?: number;
    /** 每年按满储量恢复的百分比，0 不恢复，留空采用产地规则。 */
    regenRate?: number;
    /** 世界时代对应的开采/生产倍率（百分比，未指定为100）。 */
    eraRates?: Partial<Record<number, number>>;
    /** 额外排除的适宜产区比例（百分比，0–100）。同物品的所有来源共用。 */
    rarity: number;
    /** 用途的相对优先级。权重同时用于选择用途和同类替代品，不是消耗比例。 */
    needs: Partial<Record<ResourceNeed, number>>;
    /** 仅短缺时可用的用途。值为该用途可动用的本批产量上限（百分比）。 */
    emergency?: Partial<Record<ResourceNeed, number>>;
    description: string;
    unit: string;
    color: number[];
    sources: ResourceSource[];
}
interface ResourceSpecies {
    origin?: PlanetSpecies['origin'];
    id: string;
    intelligent: boolean;
    resourceEnabled: boolean;
    uses: readonly string[];
    habitats: readonly string[];
    spaces?: readonly string[];
    temperature?: readonly number[];
    environment?: readonly ResourcePreference[];
}
/** 只借用历史区块的邻接表和年代，不把推演缓存写进用户的物种库。 */
interface ResourceRegions {
    newW: ArrayLike<number>;
    off: ArrayLike<number>;
    nbr: ArrayLike<number>;
    eid: ArrayLike<number>;
    edges: readonly { km: number; sea?: number | boolean; rough?: number }[];
    Heap: new (size: number) => { n: number; top: number; push(r: number, cost: number): void; pop(): number };
}
/** 每一项是某个物品在各地区的年初实物存量。矿藏和自然种群独立于所有权。 */
interface ResourceStock {
    initial: Float64Array;
    remaining: Float64Array;
    quantity: Float64Array;
    regeneration?: Float64Array;
    /** 合并不同来源的物品时，矿藏是否枯竭仍只看矿床账。 */
    mineralRemaining?: Float64Array;
    /** 自然采收能实现的比例，供人年口粮与各条生产途径共用。 */
    realized?: Float64Array;
    /** 按 nonMining 过滤后的来源顺序记录各项采收率。 */
    bySource?: Float64Array[];
}
type ResourceStockTable = Record<string, ResourceStock>;
interface ResourceStockRecord {
    year: number;
    rows: { id: string; label: string; unit: string; reserve: number; quantity: number; regeneration?: number }[];
}
/** 每轮按历史区块结算一次。前三项均为占区块陆地面积比，灌溉为其中的有效补灌面积。 */
interface ResourceLand {
    cultivated: Float32Array;
    forest: Float32Array;
    pasture: Float32Array;
    irrigated: Float32Array;
    /** 本地耕地实际消耗的年均补灌流量（m³/s），不超过本期划给农业的额度。 */
    irrigationUsed: Float32Array;
    /** 存量与原生上限之比。 */
    forestMaturity: Float32Array;
    fish: Float32Array;
    /** 受耕地竞争和水分约束的实产倍率，不改写自然适宜度。 */
    paddy: Float32Array;
    rainfed: Float32Array;
}
interface ResourcePeriod {
    /** 本轮的非矿年产量，矿物报价、运粮和民用结算共享。不会写入历史账本。 */
    annual?: (region: number) => number[] | Float64Array;
    land?: ResourceLand;
    water?: GeoWaterState;
    stocks?: ResourceStockTable;
    R?: ResourceRegions;
    D?: { Y?: ArrayLike<number> };
    stages?: ArrayLike<number>;
    year?: number;
}
/** 地区生产只读取当期可用量和实际采收率。其余年初、年末账目不传给计算线程。 */
type ResourceYieldStock = Pick<ResourceStock, 'remaining' | 'mineralRemaining' | 'realized' | 'bySource'>;
interface ResourceTiming {
    land?: Pick<ResourceLand, 'paddy' | 'rainfed'>;
    water?: Pick<GeoWaterState, 'drinkingFlow'>;
    stocks?: Record<string, ResourceYieldStock>;
    year: number;
    stage: number;
    arrivals?: ReadonlyMap<string, Float64Array>;
}
type ResourceRegionSummary = Omit<GeoRegionSummary, 'resPotential' | 'shallowResShare' | 'hazardFreq' | 'hazardExposure'>;
interface ResourceContext extends Partial<ResourceTiming> {
    summary: ResourceRegionSummary;
    region: number;
    species: readonly ResourceSpecies[];
    seed: number;
    /** 取水人数。没有人口快照时只评估水源可达性。 */
    population?: number;
    /** 同区争用生活水源的物品必须按完整资源库核算，不随专题图筛选改变。 */
    resources?: readonly ResourceItem[];
    /** 当前区块各智慧物种的人口比例 (0–1)。无人口账本时按适生地估算。 */
    populationShares?: ReadonlyMap<string, number>;
    /** 当地已生效的农业工程和奇观增产比例。 */
    farmBonus?: number;
    /** 可用于本物品的本地生产能力上限，0–100。 */
    capacity?: number;
    layer?: 'surface' | 'cave' | 'seabed';
    deposits?: MineralDepositTable;
}
type ResourceHarvestContext = Pick<ResourceContext, 'seed' | 'species' | 'layer' | 'arrivals'> & { summary: GeoRegionSummary };
interface ResourceYield {
    potential: number;
    output: number;
    reason: string;
}
interface ProductionRanking {
    year: number;
    /** 储量与产量使用物品单位。capacity 只计非矿来源的年产能。 */
    rows: { country: number; share: number; quantity?: number; reserve?: number; initialReserve?: number; regeneration?: number; capacity?: number; mined?: number }[];
    total?: number;
}
interface ResourceResult {
    potential: number;
    output: number;
    sources: ResourceYield[];
}
type MiningPurpose = 'survey' | 'prospect' | 'extraction';
type SurfaceMineShare = (deposit: number, era: number) => number;
interface ResourceMiningPlan {
    /** 按矿种编号记录启用状态，按矿床编号记录分摊开采份额后折算的产出倍率及产品权重。 */
    enabled: Uint8Array;
    shares: Float64Array;
    products: Array<Array<{ id: string; share: number; claim: number }> | undefined>;
}
/** 相同口粮基准下的实收倍率。crops 仅含已收获的种植粮，农业增产限于这一部分。 */
interface ResourceFoodFactors {
    total: Float32Array;
    crops: Float32Array;
}
interface ResourceRulesApi {
    readonly baseYield: number;
    /** 从可达断面等效流量换算民用日取水上限，单位 m³/日。 */
    dailyWater(flow: number): number;
    readonly mineWorkforce: number;
    mineCapacity(people?: number): number;
    combineStocks(renewable?: ResourceStockTable, mineral?: ResourceStockTable): ResourceStockTable;
    mineRates(plan: ResourceMiningPlan, i: number): Map<string, number>;
    /** 传入未扣采收、耕作限制的各途径产量，不分配对象即可还原本轮实产。 */
    realizedOutput(item: ResourceItem, output: ArrayLike<number>, region: number, time: ResourceTiming, farmBonus?: number): number;
    /** 只结算指定辖区，供独立建城、逐期采收的深域使用。 */
    naturalHarvest(context: ResourceHarvestContext, items: readonly ResourceItem[], areaKm2: ArrayLike<number>): {
        stocks: ResourceStockTable;
        labor(region: number, year: number): number;
        collect(region: number, year: number, years: number, people: number): void;
    };
    renewableSupply(geo: GeoWorldData, items: readonly ResourceItem[], species: readonly ResourceSpecies[],
        graph: ResourceRegions & { area: ArrayLike<number> }): {
        stocks: ResourceStockTable;
        land: ResourceLand;
        /** 当期作物的净补灌申请量（m³/s），不含水源可靠度、引水能力等供给端限制。 */
        irrigationDemand(year: number, r: number, people: number, stage: number, moisture: number): number;
        update(year: number, years: number, population: (r: number) => number,
            period?: Pick<ResourcePeriod, 'stages' | 'water'>): ResourceStockTable;
    };
    depositLots(d: MineralDepositTable, i: number, rows: NonNullable<ResourceMiningPlan['products'][number]>):
        { id: string; initial: number }[];
    depositQuantity(d: MineralDepositTable, i: number): number;
    stockPortion(item: ResourceItem, result: ResourceResult): number;
    oreUnits(people: number): number;
    eras: readonly { stage: number; name: string }[];
    eraFor(year: number): number;
    eraDefaults(source: ResourceSource): Pick<ResourceItem, 'eraRates'>;
    stockDefaults(sources: readonly ResourceSource[]): Readonly<{ stockDensity: number; regenRate: number; localForest: boolean }> | undefined;
    magicQuote(item: ResourceItem): number;
    timing(geo: GeoWorldData, species: readonly ResourceSpecies[], region: number, period?: ResourcePeriod, items?: readonly ResourceItem[]): ResourceTiming;
    environment: (ResourceOption & { group: string; unit: string; min: number; max: number; description: string })[];
    validateEnvironment(value: unknown, naturalOnly?: boolean): ResourcePreference[];
    annual(item: Pick<ResourceItem, 'annualYield'>, output: number, population: number): number;
    nonMining(item: ResourceItem): ResourceItem | undefined;
    estimate(item: Pick<ResourceItem, 'annualYield' | 'yieldRate' | 'rarity' | 'needs' | 'emergency'>): number;
    /** 数量乘固定锚点单价，按六位小数记账。 */
    value(quantity: number, anchorValue: number): number;
    miningPlan(geo: GeoWorldData, items: readonly ResourceItem[], purpose?: MiningPurpose, era?: number): ResourceMiningPlan;
    surfaceMineShare(geo: GeoWorldData, items: readonly ResourceItem[], reserved?: Float64Array): SurfaceMineShare;
    foodFactors(
        geo: GeoWorldData,
        items: readonly ResourceItem[],
        species: readonly ResourceSpecies[],
        period?: ResourcePeriod
    ): ResourceFoodFactors | undefined;
    mineralsFor(templateId: string): ResourceOption[];
    mineralShares(items: readonly ResourceItem[]): number[][];
    needs: { id: ResourceNeed; label: string; description: string }[];
    householdNeeds: ReadonlyArray<Readonly<Record<Exclude<ResourceNeed, 'food'>, number>>>;
    methods: ResourceOption[];
    template(id: string): ResourceTemplate;
    templates: ResourceTemplate[];
    minerals: ResourceOption[];
    rocks: ResourceOption[];
    habitats: ResourceOption[];
    defaults(): ResourceItem[];
    source(templateId: string, speciesId?: string): ResourceSource;
    direct(templateId: string): boolean;
    sourceKey(source: ResourceSource): string;
    validate(value: unknown): ResourceItem;
    validateAll(value: unknown, context?: ResourcePriceContext): ResourceItem[];
    contributions(item: ResourceItem, result: ResourceResult): Map<string, number>;
    evaluator(context: ResourceContext): (item: ResourceItem) => ResourceResult;
    evaluate(item: ResourceItem, context: ResourceContext): ResourceResult;
    distribution(
        context: ResourceContext,
        items: readonly ResourceItem[],
        kind: 'biodiversity' | 'resources'
    ): Float32Array;
}
declare var ResourceRules: ResourceRulesApi;
