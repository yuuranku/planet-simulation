// 航海时代键与资源/灾种字面量联合（符合 erasableSyntaxOnly）
type MaritimeEraKey = 'bronze' | 'classical' | 'medieval' | 'sail' | 'steam';
type ResourceKey =
    'salt' | 'copper' | 'tin' | 'iron' | 'coal' | 'oil' | 'sulfur' | 'nitrate' | 'precious' | 'stone' | 'clay' | 'mana';
type HazardKey = 'quake' | 'tsunami' | 'volcano' | 'cyclone' | 'flood' | 'drought' | 'blizzard' | 'arcane';
type DisasterKind = HazardKey | 'locust' | 'famine';

interface DisasterProtection {
    readonly r: number;
    readonly reduction: number;
    readonly protos: readonly string[];
}
type MineralRecord = [year: number, domestic: number, imported: number, equipmentPermille: number];

/** 同一事实在区块、工程和建筑之间共用。发生时间以月为最小单位。 */
interface DisasterFact {
    readonly eventId: string;
    readonly dk: DisasterKind;
    readonly occurredAt: number;
    readonly sourceRegion: number;
    readonly affectedRegions: readonly number[];
    readonly severity: number;
    readonly regionalSeverity: readonly number[]; // 与 affectedRegions 逐项对应，按传播路径衰减
    readonly volcanicWinter?: boolean;
}

interface DisasterRegions extends GeoRegions {
    readonly off: Int32Array;
    readonly nbr: Int32Array;
    readonly eid: Int32Array;
    readonly cx: Float32Array;
    readonly cy: Float32Array;
    readonly coast: Uint8Array;
    readonly area: Float32Array;
}

/** 1. 挂入 world.Geo 并持久化至 WorldSnapshot 的纯数据根 */
interface GeoWorldData {
    readonly schemaVersion: 4;
    readonly geoV: 1 | 2;
    readonly rev: number; // 随创作台地理编辑递增
    readonly identity: {
        readonly seed: number;
        readonly radius: number;
        readonly W: number;
        readonly H: number;
        readonly cW: number;
        readonly cH: number;
        readonly endYear: number;
        readonly magicEnabled: boolean;
        readonly magicTerrain: boolean;
        readonly geoMods?: string;
        readonly tectonicMode: 'procedural' | 'surveyed' | 'hypothetical' | 'geomorphic' | 'minimal';
    };
    readonly surface: {
        // 5 张全分辨率紧凑场 (N = W * H)
        readonly flood: Uint8Array; // 随河道连通和相对河床高差衰减的洪涝危险度
        readonly rockDisplay: Uint8Array; // 合成 9 类主图例 + 水体/未定码
        readonly regolithAndConfidence: Uint8Array; // 低 4 位表层覆盖掩码，高 4 位构造来源编码，15 为手绘
        readonly marineClass: Uint8Array; // 有效海水掩码 + 生态分区 + 量化生产力档位
        readonly coastAndAquifer: Uint8Array; // 近岸港址初评 / 陆地含水层主类型紧凑编码
    };
    readonly coarse: {
        // 544×272 (cW * cH) 粗网格量化场
        readonly res: Readonly<Record<ResourceKey, Uint8Array>>; // 0..255 量化潜势
        readonly hazard: Readonly<Record<HazardKey, Uint8Array>>; // 0..255 量化危险频度代理
        readonly iceMonthMask: Uint16Array; // bit 0..11 有符号相位封冻月份掩码
        readonly upwSeason: Uint8Array; // [4 * cN] 四季量化上升流强度
        readonly gwRecharge: Uint8Array; // 地下水可持续补给量 (0..255)
        readonly gwDepthClass: Uint8Array; // 地下水埋深与凿井难度分级
        readonly gwSalinity: Uint8Array; // 地下水盐度风险 (0..255)
    };
    readonly deposits: MineralDepositTable; // 稀疏矿床表（品位/储量/埋深/燃料需求）
    readonly belts: readonly MineralBelt[]; // 最多 18–30 处命名大矿带（改名键 mineral:m_xxxxxx）
    readonly ports: NaturalPortTable; // 具体天然港址表（港池水深/进港水道/避风/泥沙/冻期）
    readonly rivers: RiverRegimeTable; // 河段级主性格 + 融雪率/洪枯比/泥沙/通水封冻月掩码
    readonly isolation: BiogeographyIsolationEdges;
    readonly springs: GeoSpringTable;
    readonly canals: CanalCandidateTable; // 地峡与流域分水岭运河凿通候选鞍部表
    readonly pulse: ClimatePulseSeries; // 按真实 endYear 采样的冷暖/干湿背景波与火山冬脉冲表
    readonly regionSummary: GeoRegionSummary | null; // R 建立后生成（无人世界可为 null）
    readonly transport: GeoTransportData | null; // R 与聚落建立后生成的多方式有向运输弧
    readonly dynamic: GeoDynamicState | null; // 历史运行期终态慢退化记录
}

/** 2. 稀疏矿床表：支撑二期采掘成本、深采科技解锁与矿山储量衰减（二期动态扣减不改此静态真源） */
interface MineralDepositTable {
    readonly count: number;
    readonly resource: Uint8Array; // ResourceKey 编码
    readonly headCell: Int32Array; // 矿床核心全分辨率格点
    readonly regionId: Uint32Array; // 所属历史区块 ID (0 表示未归属)
    readonly grade: Uint8Array; // 品位 (0..255)
    readonly reserveClass: Uint8Array; // 标准化地质储量等级 (1..5)
    readonly depthClass: Uint8Array; // 0=地表露头/砂矿, 1=浅井, 2=深井(需蒸汽/魔导排水), 3=超深
    readonly fuelNeed: Uint8Array; // 采冶燃料需求系数
    readonly waterNeed: Uint8Array; // 选冶用水需求系数
    readonly origin: Uint8Array; // 0=原生硬岩, 1=冲积砂矿, 2=风化/沼泽次生保底, 3=手绘, 4=奥术
    readonly materialKind: Uint8Array; // 0 常规，1 石材，2 灰岩，3 陶土，4 魔晶，5 陨石秘银，6 默石，7 古兽骨矿
    readonly extractionRisk: Uint8Array; // 0..255 开采危险度，与品位独立
}

/** 3. 区块级静态全维摘要（索引 0..R.nR，0 号为哨兵）：一次性喂饱二期贸易、财政与大陆驯化生态包 */
interface GeoRegionSummary {
    readonly regionCount: number;
    readonly topologyHash: string; // 绑定 R 拓扑身份，防错配

    // A. 岩石、资源禀赋与盐铁财政物理基础
    readonly dominantRock: Uint8Array;
    readonly secondaryRock: Uint8Array; // 防止区块主岩性吞掉局部稀有成矿母岩
    readonly resPotential: Readonly<Record<ResourceKey, Float32Array>>;
    readonly shallowResShare: Readonly<Record<ResourceKey, Float32Array>>; // 分矿种浅层可采占比！
    readonly saltConcentration: Float32Array; // 盐源空间集中度（供二期结合疆域计算盐税专卖可行性）
    readonly nearestAltSaltKm: Float32Array; // 最近替代盐源物理距离

    // B. 水文、地下水与农业水热谱系（支撑二期多作物谱系与丰歉税基）
    readonly riverRegime: Uint8Array; // 主性格 0..6
    readonly riverWetMask: Uint16Array; // 主河段的常年通水月份，位 0..11
    // 河段并集：1 融雪，2 高泥沙，4 冬封，8 断流，16 灵泉，32 仅年流量。
    // 区域专用位 64 表示有河湖或泉井补水点，128 表示临外泄淡水湖。
    readonly riverAuxMask: Uint8Array;
    readonly meltShare: Float32Array;
    readonly sedimentRisk: Float32Array;
    readonly sustainableGwYield: Float32Array; // 区块地下水年可持续取用总量代理
    readonly gwWellAccess: Float32Array; // 古代人力凿井可达比例
    readonly drinkingAccess?: Float32Array; // 聚落可取淡水的全年可靠度，0–1
    readonly drinkingFlow?: Float32Array; // 可达地表断面或可持续泉井的保守流量，m³/s
    readonly irrigationRel: Float32Array;
    readonly floodplainShare: Float32Array; // 天然冲积漫滩耕地占比
    readonly arableSlopeShare: Float32Array; // 适宜开垦平缓土地占比
    readonly cropSoilFactor?: Float32Array; // 启用土壤时，地区陆地面积加权肥力对应的种植产量系数
    readonly gddBase5: Uint16Array; // >=5°C 有效积温（决定麦/稻/热带作物北界）
    readonly frostFreeMonths: Uint8Array; // 无霜月数 (0..12)
    readonly coldestMonthT: Float32Array; // 最冷月均温（越冬作物与果树硬边界）
    readonly growingSeasonMask: Uint16Array; // 12 位生长季月份掩码
    readonly wetSeasonMask: Uint16Array; // 12 位有效雨季月份掩码（区分雨热同期季风区与夏干地中海区）
    readonly seasonalWaterBalance: Float32Array; // 生长季水分盈亏
    readonly growingTemp?: Float32Array; // 生长季内逐月均温，生长季为空时不参与作物评价
    readonly latitude?: Float32Array; // 陆地面积加权纬度，北纬为正
    readonly elevation?: Float32Array; // 陆地面积加权平均海拔，米

    // C. 大陆生物地理、畜牧战马生境、原生林材与疫病屏障（支撑二期大陆驯化生态包）
    readonly landmassId: Uint32Array; // 物理四邻域连通陆块 ID
    readonly bioregionId: Uint16Array; // 综合深水海峡、荒漠与高山切分的生物地理区 ID
    readonly endemicityPotential: Float32Array; // 长期孤立特有生态强度 (0..1)
    readonly pasturePotential: Float32Array; // 年均天然牧草潜势
    readonly winterForage: Float32Array; // 严冬可利用饲草底线（决定马牛羊自然越冬上限）
    readonly waterSpacingKm: Float32Array; // 旱季水源平均间距（约束骑乘兽与商队通行）
    readonly openTerrainShare: Float32Array; // 开阔平缓草地占比（战马驰骋与游牧适宜度）
    readonly primevalForest: Float32Array; // 未受人文毁林污染的原生森林潜势
    readonly shipTimberPotential: Float32Array; // 造船桅杆与龙骨硬木长材潜势
    readonly charcoalPotential: Float32Array; // 无煤区木炭冶炼燃料潜势
    readonly forestRegenRate: Float32Array; // 森林自然年更新恢复率
    readonly vectorHabitatPotential: Float32Array; // 湿热媒介生境适宜度（疟疾/热带疫病静态本底）
    readonly livestockDiseaseBarrier: Float32Array; // 牲畜与战马生态疫病屏障阻力（类采采蝇带）

    // D. 海洋、港口与 7+1 灾害风险因子（供二期计算预期年财政灾损 EAL）
    readonly marineFishPotential: Float32Array; // 静态近海渔业资源潜势（未乘时代船只转化率）
    readonly bestPortId: Int32Array; // 区块最优天然港址索引 (-1 表示无海港)
    readonly portCount: Uint8Array;
    readonly iceMonthMask: Uint16Array; // 沿海代表性 12 位封冻月份掩码
    readonly climateSens: Float32Array; // 对全球气候脉动的承载敏感度 (0..1)
    readonly hazardFreq: Readonly<Record<HazardKey, Float32Array>>; // 年发生频度代理 λ
    readonly hazardExposure: Readonly<Record<HazardKey, Float32Array>>; // 自然低地/断层场地暴露因子
}

/** 4. 陆块间生物扩散与 Wallace 深水/浅海陆桥稀疏边（挂入 GeoWorldData） */
interface BiogeographyIsolationEdges {
    readonly fromLandmass: Uint32Array;
    readonly toLandmass: Uint32Array;
    readonly straitWidthKm: Float32Array; // 最短跨海距离
    readonly sillDepthM: Float32Array; // 全分辨率提取的海槛最浅水深（负值，深海沟 vs 浅陆架）
    readonly landBridgePotential: Float32Array; // 冰期低海平面成陆桥潜势 (0..1，区分华莱士线深水隔离)
    readonly isolationCost: Float32Array; // 综合跨海与极端荒漠/冰盖扩散阻力
}

/** 5. 独立于 R.edges 的多方式有向运输弧图（支撑二期多品类多跳贸易网） */
interface GeoTransportData {
    readonly arcCount: number;
    readonly fromRegion: Uint32Array;
    readonly toRegion: Uint32Array;
    readonly fromPort: Int32Array; // 海/河港节点 ID (-1 为内陆节点)
    readonly toPort: Int32Array;
    readonly regionEdgeIdx: Int32Array; // 对应 R.edges 下标（跨洋直连弧无对应边时为 -1）
    readonly mode: Uint8Array; // 0=常年陆路, 1=荒漠绿洲/干谷驼道, 2=内河顺流, 3=内河逆流, 4=近海沿岸, 5=远洋风帆双弧
    readonly distanceKm: Float32Array;
    readonly climbM: Float32Array; // 陆路累计爬升米数（决定大宗粮矿驮运损耗）
    readonly maxWaterGapKm: Float32Array; // 沿途最大绝水间距
    readonly minChannelDepthM: Float32Array; // 水路最浅吃水限制 / 急滩瓶颈
    readonly transshipCost: Float32Array; // 河海/水陆换乘与过坝搬运天然阻力
    readonly openMonthMask: Uint16Array; // 12 位可通行月份掩码（含海冰封冻与时令河旱断）
    readonly daysByEraSeason: Float32Array; // [arcCount * 5(MaritimeEra) * 4(Season)] 预计算有向通行日数（不可达为 Infinity）
    readonly hazardLossRate: Float32Array; // [arcCount * 4(Season)] 四季风暴/无风滞留/大漩涡货损率
    readonly pathOffsets: Uint32Array;
    readonly pathCells: Int32Array; // 稳定路径格点（供渲染、测线与商路动画直接复用）
}

/** 当期实际水源约束。常年地理、各期生产和上游用水各算一次。 */
interface GeoWaterState {
    readonly drinkingFlow: Float32Array; // 民用可取断面等效流量 m³/s，仍按千分之一折算日取水额度
    readonly wellFraction: Float32Array; // 地区民用取水中来自泉井的比例，0–1
    readonly irrigationFlow: Float32Array; // 优先留出生活用水后实际划拨的农用流量 m³/s
    readonly irrigationRel: Float32Array; // 0..1 含工程、断流和上游引水
    readonly productionRel: Float32Array; // 0..1 饮用、灌溉和下泄留水后仍可用于采矿生产的水源可靠度
    readonly moisture: Float32Array; // 生长季对常年湿度的倍率，1 为常年
}

/** 本轮生成的主取水口与输沙起点，不进入世界快照。 */
interface GeoIntakes {
    readonly cell: Int32Array;
    readonly flow: Float32Array;
    readonly channel: Int32Array;
    readonly wetland: Float32Array; // 陆域湿地面积占比
    readonly delta: Float32Array; // 三角洲平原面积占比
    readonly iceMargin: ReadonlyMap<number, Float32Array>; // 海路各月最冷水温距结冰线的温差 °C
    readonly fishingArea: Float64Array; // 按渔场分摊、生产力和冬封期折算的有效近海面积 km²
}

/** 6. 历史运行期动态慢反馈状态（与静态真源严格分离） */
interface GeoDynamicState {
    readonly year: number;
    readonly erosion: Float32Array; // [R.nR + 1] 坡面水土流失累积损耗 (0..0.20)
    readonly salinization: Float32Array; // [R.nR + 1] 灌区次生盐碱化累积损耗 (0..0.20)
}

/** 7. 模块纯函数查询契约（挂在 G.GeoSubstrate 上，不进入快照对象图） */
interface GeoSubstrateModule {
    intakes(summary: GeoRegionSummary): GeoIntakes | undefined;
    disasterSampler(
        geo: GeoWorldData,
        regions: DisasterRegions,
        terrain: Pick<GeoInput, 'K' | 'Hy' | 'cfg'>,
        seed: number
    ): (year: number, years: number, silt?: Float32Array, moisture?: Float32Array, floodBuffer?: Float32Array) => DisasterFact[];
    display(world: Pick<RegionalWorld, 'Geo' | '_soloGeoOverlay'>): GeoDisplay;
    overlay(
        world: RegionalWorld,
        seed: number,
        hazardSeed: number,
        soloGeology: boolean,
        soloPlates?: boolean
    ): GeoWorldData;
    probe(
        world: RegionalWorld,
        cell: number,
        topic: string,
        generation: number,
        season: number,
        land: boolean,
        lake: boolean,
        view?: DistributionView
    ): GeoProbe;
    buildWorldGeo(world: GeoInput, cfg: GeoConfig, unchanged?: GeoWorldData): GeoWorldData;
    summarizeForRegions(
        world: RegionalWorld,
        R: GeoRegions
    ): { summary: GeoRegionSummary; transport: GeoTransportData };
    validateSnapshotGeo(world: unknown): boolean;
    pulseAt(
        pulse: ClimatePulseSeries,
        year: number
    ): { readonly dT: number; readonly dMoisture: number; readonly volcanicShock: number; readonly magicTrend: number };
    travelDays(transport: GeoTransportData, arcId: number, era: MaritimeEraKey, month: number): number;
}

interface ClimatePulseSeries {
    readonly endYear: number;
    readonly dT: Float32Array;
    readonly dMoisture: Float32Array;
    readonly magicTrend: Float32Array;
    readonly volcanicShock: Float32Array;
}
interface CanalCandidateTable {
    readonly count: number;
    readonly fromCell: Int32Array;
    readonly toCell: Int32Array;
    readonly saddleCell: Int32Array;
    readonly cutKm: Float32Array;
    readonly riseM: Float32Array;
    readonly earthworkClass: Uint8Array;
    readonly savedKm: Float32Array;
    readonly kind: Uint8Array; // 0 地峡，1 分水岭
}
/** 创作台地理块 v1。仅在编辑过的草稿里分配，rev=0 表示自然生成。 */
interface CreationGeoBlock {
    geoEditMeta: { version: 1; W: number; H: number; rev: number };
    geoRockIdx: Int32Array;
    geoRockVal: Uint8Array;
    geoOreIdx: Int32Array;
    geoOreKind: Uint8Array;
    geoOreGrade: Uint8Array; // 0 自动，1..254 手绘，255 禁生
    geoSpringIdx: Int32Array;
    geoSpringFlow: Uint16Array; // 0 自动，1..65534 泉流，65535 禁生
    geoWadiAnchors: Float32Array;
    geoWadiMode: Uint8Array; // 每个归一化锚点一项，0 自动，1 时令，2 常年
}

interface MineralBelt {
    readonly id: string;
    readonly name: string;
    readonly cell: number;
    readonly resource: ResourceKey;
    readonly grade: number;
}

interface GeoSettlementSites {
    portScores: Uint8Array;
    portCell: Map<number, number>;
    springIndex: Map<number, number>;
    springSupply: Map<number, number>;
    mine: Map<number, number>;
}

interface NaturalPortTable {
    readonly count: number;
    readonly cell: Int32Array; // 陆侧港址
    readonly waterCell: Int32Array; // 相邻港池
    readonly score: Uint8Array;
    readonly shelter: Uint8Array;
    readonly sediment: Uint8Array;
    readonly transfer: Uint8Array;
    readonly hinterland: Uint8Array;
    readonly risk: Uint8Array;
    readonly depthM: Uint16Array;
    readonly channelDepthM: Uint16Array;
    readonly iceMonthMask: Uint16Array;
}

type GeoModifiers = Partial<Record<
    'geo.volcanicRock' | 'geo.minerals' | 'geo.recharge' | 'geo.sediment' |
    'geo.upwelling' | 'geo.productivity' | 'geo.hazard', number>>;
interface GeologyConfig {
    readonly geoMods?: GeoModifiers;
    seed: number;
    radius: number;
    retro?: boolean;
    magic?: { enabled?: boolean; terrain?: boolean };
}

interface GeologyWorld {
    geoEdits?: CreationGeoBlock;
    P: {
        W: number;
        H: number;
        cW: number;
        cH: number;
        elev: ArrayLike<number>;
        bSegs?: readonly ArrayLike<number>[];
        cores?: readonly unknown[];
        volcanoes?: readonly (readonly number[])[];
        tectonic?: Uint16Array;
        uplift?: ArrayLike<number>;
        terrainImport?: { geology?: string; surveyed?: boolean; lakes?: ArrayLike<number> };
        editedLakes?: ArrayLike<number>;
    };
    K: {
        U?: readonly ArrayLike<number>[];
        V?: readonly ArrayLike<number>[];
        T0?: readonly ArrayLike<number>[];
        anomaly?: ArrayLike<number>;
        distOcean?: ArrayLike<number>;
        distLand?: ArrayLike<number>;
    };
    Cl: {
        Tann: ArrayLike<number>;
        Pann: ArrayLike<number>;
        snow?: ArrayLike<number>;
        Ts?: readonly ArrayLike<number>[] | null;
        veg?: ArrayLike<number>;
    };
    Hy: {
        down?: ArrayLike<number>;
        q?: ArrayLike<number>;
        qth?: number;
        lake?: ArrayLike<number>;
        wetland?: ArrayLike<number>;
        deltaSoft?: ArrayLike<number>;
        filled?: ArrayLike<number>;
        plume?: ArrayLike<number>;
    };
    M?: {
        sites?: readonly { x: number; y: number; proto: string }[];
        nodes?: readonly { x: number; y: number; power: number }[];
        mana?: ArrayLike<number>;
        surface?: { zone: ArrayLike<number> };
    } | null;
}

interface GeoTectonics {
    boundary: Uint8Array; // 0 无，1 汇聚，2 离散，3 转换
    polarity: Uint8Array; // 1 洋洋，2 洋陆，3 陆陆
    strength: Uint8Array;
    volcanic: Uint8Array; // 活动火山潜势
}
interface GeologyFields {
    tectonicMode: GeoWorldData['identity']['tectonicMode'];
    tectonics: GeoTectonics;
    rockDisplay: Uint8Array; // 低 4 位基岩，高 4 位奥术改造
    regolithAndConfidence: Uint8Array;
    res: Record<ResourceKey, Uint8Array>;
    deposits: MineralDepositTable;
    belts: MineralBelt[];
}
interface OceanFields {
    marineClass: Uint8Array; // 低 4 位生态，高 4 位渔业生产力档位
    coastAndAquifer: Uint8Array; // 高 4 位港址评分，低 4 位含水层
    upwSeason: Uint8Array;
    iceMonthMask: Uint16Array;
    ports: NaturalPortTable;
}
interface GeologyModule {
    firstUse: Readonly<Record<ResourceKey, number>>;
    names: Readonly<Record<ResourceKey, string>>;
    maxStage(endYear: number): number;
    extractable(geo: GeoWorldData, i: number, stage: number, availableWater: number, fuelCoverage?: number): number;
    build(world: GeologyWorld, cfg: GeologyConfig): GeologyFields;
    resources: readonly ResourceKey[];
    tracePlacer(
        down: ArrayLike<number>,
        elev: ArrayLike<number>,
        erosion: ArrayLike<number>,
        deposit: Float64Array,
        width?: number
    ): { eroded: number; deposited: number; exported: number };
}
interface OceanModule {
    build(world: GeologyWorld, cfg: GeologyConfig, tectonics?: GeoTectonics): OceanFields;
    fishery(geo: GeoWorldData, domain: Uint8Array, era: number): Float64Array;
    fishingArea(geo: GeoWorldData, era: number, count: number, region: (cell: number) => number): Float64Array;
    iceMargins(world: RegionalWorld): (coarse: number) => Float32Array;
}
declare var Geology: GeologyModule;
declare var Ocean: OceanModule;
declare var NoiseCore: NoiseCoreApi;

/** 河段索引与 Hy.rivers.offs 一致，切角、视图裁岸均不重新编号。 */
interface RiverRegimeTable {
    readonly count: number;
    readonly topologyHash: string;
    readonly regime: Uint8Array; // 0 未定，1 稳流，2 泛滥，3 悬河，4 融雪，5 时令，6 灵泉
    readonly auxMask: Uint8Array; // 1 融雪，2 高泥沙，4 冬封，8 断流，16 灵泉，32 仅年流量
    readonly peakSeason: Uint8Array; // 0 春分至 3 冬至，资料不足时 255
    readonly minFlow: Float32Array; // 最枯季年化流量 m³/s
    readonly floodRatio: Float32Array; // 洪枯比，分母下限 0.001 m³/s
    readonly meltShare: Float32Array; // 季节积雪的年径流贡献率 0..1
    readonly sedimentLoad: Uint8Array; // 冲淤潜势 0..255
    readonly wetMonthMask: Uint16Array; // 第 0..11 位 = 1..12 月
    readonly iceMonthMask: Uint16Array;
}

interface GeoSpringTable {
    readonly count: number;
    readonly cell: Int32Array;
    readonly kind: Uint8Array; // 2 山前潜流复出口，4 岩溶泉
    readonly flow: Uint8Array; // 0..255 相对补给强度，不能与地表径流相加
}

interface GeoHydroStem {
    r: readonly number[];
    q?: number;
    tier: number;
    km: number;
    mouth: string;
}

interface GeoHydroChannels {
    pts: Float32Array;
    offs: Int32Array;
    cells: Int32Array;
    outlets: Int32Array;
    ends: Uint8Array;
    tiers: Uint8Array;
    stems: readonly GeoHydroStem[];
    fixedMouths: Uint8Array | null;
}

interface GeoHydroWorld extends GeologyWorld {
    cfg?: { radius: number; magic?: { enabled?: boolean } };
    K: GeologyWorld['K'] & { cellKm?: number };
    Hy: GeologyWorld['Hy'] & {
        rivers?: GeoHydroChannels;
        annualOnly?: boolean;
        riverMeltShare?: Float32Array;
    };
    M?: (NonNullable<GeologyWorld['M']> & { tree?: { x: number; y: number; radius: number } }) | null;
}

interface GeoHydroFields {
    rivers: RiverRegimeTable;
    springs: GeoSpringTable;
    gwRecharge: Uint8Array;
    gwSalinity: Uint8Array;
    gwDepthClass: Uint8Array; // 0 无，1 <5 m，2 <20 m，3 <80 m，4 更深
}

/** 仅生成阶段使用。按物理格取值；不传 season 时返回枯季也有保证的水源。 */
interface GeoWaterAccess {
    annualYield(i: number): number; // 全年可持续取水，同源泉井取较大者
    well(i: number, season?: number): number;
    spring(i: number, season?: number): number;
    shore(i: number): number; // 相邻的水面位集，1 海水（含内海），2 封闭湖，4 外泄淡水湖
    localWater(i: number): number;
    drinking(i: number): { access: number; flow: number; cell: number }; // 陆格的生活水可取程度、河湖可靠流量 m³/s
    riverOpen(i: number, season?: number): boolean;
    riverReliability(i: number): number;
    refill(i: number, season?: number): boolean;
}
interface HydroRegimeModule {
    lakeOutflow(Hy: GeoInput['Hy'], land: (i: number) => boolean): (i: number) => boolean;
    waterAccess(geo: GeoWorldData, Hy: GeoInput['Hy'], K?: GeoInput['K']): GeoWaterAccess;
    build(world: GeoHydroWorld, surface: GeoWorldData['surface'], mods?: GeoModifiers): GeoHydroFields;
    topologyHash(rivers: GeoHydroChannels | undefined): string;
}
declare var HydroRegime: HydroRegimeModule;

/** 单点探针的地理摘要。季节下标 0..3，强度 0..255，渔场等级 0..15。 */
interface GeoProbe {
    season: number;
    geoV: number;
    rev: number;
    generation: number;
    rock: number;
    regolith: number;
    arcaneAlt: number;
    manualRock: boolean;
    tectonicMode: GeoWorldData['identity']['tectonicMode'];
    resources: { key: ResourceKey; grade: number; reserveClass: number; depthClass: number; manual: boolean; unassigned: boolean }[];
    marineClass: number;
    productivity: number;
    iceMonthMask: number;
    upwSeason: number[];
    portScore: number;
    aquiferClass: number;
    gwRecharge: number;
    gwDepthClass: number;
    gwSalinity: number;
    regime: number;
    meltShare: number;
    sedimentLoad: number;
    openMonthMask: number;
    riverIceMask: number;
    hazard: Record<HazardKey, number>;
}

interface GeoConfig extends GeologyConfig {
    soilV?: number;
    endYear?: number;
    era?: number;
    geoV?: number;
    geoEditRev?: number;
}
interface GeoInput extends GeoHydroWorld {
    cfg?: GeoConfig;
    Cl: GeologyWorld['Cl'] & { Ps?: readonly ArrayLike<number>[] | null; dryStress?: ArrayLike<number> };
    K: GeoHydroWorld['K'] & {
        cW?: number;
        cH?: number;
        Ps?: readonly ArrayLike<number>[];
        curU?: ArrayLike<number>;
        curV?: ArrayLike<number>;
    };
    Hy: GeoHydroWorld['Hy'] & { basinId?: ArrayLike<number> };
    M?: (NonNullable<GeoHydroWorld['M']> & { regions?: ArrayLike<number>; settings?: { era: number; intensity?: number } }) | null;
}
interface GeoRegions {
    nR: number;
    regionOf: Int32Array;
    center: Int32Array;
    edges: readonly { a: number; b: number; km: number; sea: number }[];
}
interface GeoHistoryInput {
    roads?: readonly { cells: Int32Array | number[] }[];
    oasisSites?: readonly { cell: number; water?: number }[];
    weight?: ArrayLike<number>;
    W: number;
    H: number;
    settlements: readonly { cell: number }[];
    seaLanes: readonly {
        sa: number;
        sb: number;
        lines: readonly Float32Array[];
        km: number;
        sheltered: boolean;
        oneWay: boolean;
        season: number; // -1 无优选季，0..3 为春分至冬至
        imp?: string;
        flow?: string;
        seasonMask?: number;
        allYear?: boolean;
    }[];
}
interface MaritimeTechnology {
    readonly NN: number;
    readonly Y: ArrayLike<number>;
    readonly ideaA: ArrayLike<number>;
    readonly NAV: number;
    readonly STEAM: number;
}
interface RegionalWorld extends GeoInput {
    Geo: GeoWorldData;
    cfg: GeoConfig;
    Cv: { hist: GeoHistoryInput };
    Hc?: { R: GeoRegions; Pol?: object };
    _soloGeoOverlay?: GeoWorldData;
}
declare var GeoSubstrate: GeoSubstrateModule;

interface GeoDisplay {
    geoV: number;
    rev: number;
    belts: MineralDisplayIndex['belts'];
    rivers: Pick<RiverRegimeTable, 'count' | 'regime'>;
    springs: GeoSpringTable;
    ports: Pick<NaturalPortTable, 'count' | 'cell' | 'waterCell' | 'score' | 'iceMonthMask'>;
    deposits: Pick<MineralDepositTable, 'count' | 'headCell' | 'resource' | 'grade'> & Omit<MineralDisplayIndex, 'belts'>;
    pulse: ClimatePulseSeries;
}

type OriginCategory = 'agrarian' | 'pastoral' | 'maritime' | 'highland' | 'tribal' | 'new-world';

interface OriginGeoInput {
    newWorld: boolean;
    biome: number;
    kop: number;
    elevM: number;
    eN: number;
    slopeN: number;
    localReliefM: number;
    oceanCoast: boolean;
    seaIce: boolean;
    portScore: number;
    portOpenMonths?: number;
    fisheryScore: number;
    coastalExposure: number;
    pot: number;
    soilQuality: number;
    waterSupply: number;
    rainfed: number;
    riverOrder: number;
    alluvialOrLoess: boolean;
    floodplain: boolean;
    pasture: number;
    localPasture: number;
    steppeNeighbors: number;
    steppeSeed?: boolean;
    woodland: number;
    canopy: number;
    mountainRock: boolean;
    mineScore: number;
}

interface OriginGeoContext {
    fit: Record<OriginCategory, number>;
    softFit: Record<OriginCategory, number>;
    natural: OriginCategory;
    newWorld: boolean;
    steppeSeed?: boolean;
}
