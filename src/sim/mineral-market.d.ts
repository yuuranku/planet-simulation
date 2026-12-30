/** 终年供应强度，数组均按 Geology.resources 排列。 */
interface MineralMarket {
    /** 扣掉出口的国内留用量、扣掉运损的到岸量、各矿种原有需求目标。 */
    domestic: number[];
    imported: number[];
    demand: number[];
    /** 实际启用产品对可用供应量的贡献。其中进口部分单独列出，不可重复相加。 */
    products: Record<string, number[]>;
    importedProducts: Record<string, number[]>;
    /** 出口方实际发出的供应强度，含在途损耗。仅有出口的市场记录。 */
    exportedProducts?: Record<string, number[]>;
    /** 地区出口扣减相对本市场人均发货量的倍数，按本地未用余量核算。 */
    exportWeights?: Record<string, Record<number, number>>;
}

interface MineralMarketSnapshot {
    /** 本期矿区为下期采冶备料的燃料需求，按年计，与地区民用共用同一供给。 */
    fuelDemand?: Float64Array;
    /** 地下存量按物品和矿区归属，剩余量取期初，产量取本期实际开采的年均值。 */
    stocks?: ResourceStockTable;
    /** 各矿区本年实际开采量，按商品单位计，未扣运损或出口。 */
    production?: Record<number, Record<string, number>>;
    /** 依照实际出口产品分摊的矿物供应强度，不与口粮或普通货品点数相加。 */
    flows: TradeFlow[];
    /** 地区到终年实际控制者的索引，-1 表示没有可抵达的市场。 */
    owner: Int32Array;
    markets: Record<number, MineralMarket>;
}
