/** 推演期的航段。行政与物资调拨共享港镇、通航年和航向，函数不进入存档。 */
interface WaterPort {
    r: number;
    idx: number;
    x: number;
    y: number;
    tier?: string;
    fort?: boolean;
    founded: number;
    ruined?: number | null;
}
interface WaterRoute {
    a: number;
    b: number;
    start: WaterPort;
    end: WaterPort;
    year: number;
    lane: string;
    oneWay?: boolean;
    days?: number;
    daysAt?: (year: number) => number;
}
/** 有向线路以区块编号为端点。陆运 edge 索引 R.edges，水运 lane 指向当时的海路或内河航道。 */
interface TradeLink {
    from: number;
    to: number;
    days: number;
    mode: 'road' | 'river' | 'sea';
    edge: number;
    lane?: string;
    arid?: number;
    toll?: number;
}
// 接驳路径只在结算期间存活，按发运方向引用本期实际开通的路段。
interface TradeStop {
    r: number;
    days: number;
    legs: TradeLink[];
}
interface TradeFlow extends TradeLink {
    sent: number;
    received: number;
    good: string;
    need?: ResourceNeed;
}
/** 口岸只标示商路，腹地集散的实际产销区另记。 */
type FoodDelivery = Pick<TradeFlow, 'from' | 'to' | 'sent' | 'received'>;
interface FoodFlow extends TradeFlow {
    lots?: FoodDelivery[];
}
type FoodMix = Record<number, { good: string; amount: number }[]>;
interface FoodRecord {
    food: FoodFlow[];
    domestic?: FoodDelivery[];
    /** 各产地每人年口粮中可追溯的物品数量。 */
    foodMix?: FoodMix;
}
interface TradePolicy {
    owner: ArrayLike<number>;
    roadYear: ArrayLike<number>;
    roadSpeed: number;
    embargo: (a: number, b: number) => boolean;
    capture?: boolean;
}
type TradeClass = 'all' | 'food' | 'minerals' | 'goods';
interface TradeSettlement {
    from: number;
    to: number;
    mode: TradeFlow['mode'];
    group: Exclude<TradeClass, 'all'>;
    good: string;
    quantity: number;
    value: number;
    loss: number;
}
type TradeMode = 'any' | TradeLink['mode'];
type NeedFactors = Partial<Record<ResourceNeed, Float32Array>>;
interface TradeSelection {
    tradeYear?: number;
    tradeCountry?: number;
    tradeGroup?: TradeClass;
    tradeMode?: TradeMode;
    tradeGood?: string;
}
interface TradeFrame extends FoodRecord {
    year: number;
    owners: Int32Array;
    goods: TradeFlow[];
    minerals: TradeFlow[];
    census: boolean;
}
interface TradeHistory {
    frames: TradeFrame[];
    links: TradeLink[];
    domesticLinks: TradeLink[];
}
interface TradePartner {
    id: number;
    name: string;
    imports: number;
    exports: number;
}
interface TradeSummary extends TradePartner {
    x?: number;
    y?: number;
    color: number[];
    partners: number;
    main: string;
    mainId?: number;
}
interface TradePanel {
    year: number;
    years: number[];
    peak: number;
    group: TradeClass;
    mode: TradeMode;
    good: string;
    items: ResourceOption[];
    loss: number;
    sent: number;
    received: number;
    unit: string;
    physicalUnit?: string;
    price?: number;
    countries: TradeSummary[];
    focus?: TradeSummary;
    leaders: TradePartner[];
}
interface TradeDisplay {
    panel: TradePanel;
}
