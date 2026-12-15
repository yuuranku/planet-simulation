// 三个 WASM 内核的 ABI 冻结表与 provider 接口。
//
// ABI（应用二进制接口）= JS 与 Rust 两边说定的函数名、槽位编号和数组布局，
// 相当于插头规格：编号只增不改、不复用，任何一端单独改都会读错内存。
// 槽位编号与 src/terrain-analysis/src/{lib,coast,priority_flood}.rs 的 buffer 函数
// 以及 JS 侧 terrain-analysis.js / coast-field.js / hydro.js 的既有用法逐字对齐。
// 本文件只定契约、暂无运行时输出；地基轮之后接入顺序是：补 JS 兜底 provider →
// 再把 wasm provider 接进 worker，届时才按 site 侧既有挂接方式生成运行文件。

/** flood_buffer 槽位：优先洪泛填洼（priority_flood.rs），与 hydro.js 的 FloodBuffer 一致。 */
export const FloodBuffer = {
  Elevation: 0, // Float32Array
  Ocean: 1, // Uint8Array
  Outlets: 2, // Float32Array
  Filled: 3, // Float32Array
  From: 4, // Int32Array
  Order: 5, // Int32Array
  Levels: 6, // Float32Array（掩码版出口高程，与 Mask 成对，只增不改）
  Mask: 7, // Uint8Array（掩码版出口标记）
} as const;

/** coast_buffer 槽位：海岸有符号距离场（coast.rs），与 coast-field.js 一致。 */
export const CoastBuffer = {
  Terrain: 0, // Float32Array
  Strength: 1, // Uint8Array
  Precise: 2, // Uint8Array
  Distance: 3, // Float32Array（有符号距离，结果）
  Hard: 4, // Uint8Array（结果）
} as const;

/** terrain_buffer 槽位：海陆/湖泊连通分量（lib.rs），与 terrain-analysis.js 的 BufferSlot 一致。 */
export const TerrainBuffer = {
  Terrain: 0, // Float32Array
  FineLakes: 1, // Uint8Array
  Water: 2, // Uint8Array
  Lake: 3, // Uint8Array
  WaterComponents: 4, // Int32Array
  LandComponents: 5, // Int32Array
} as const;

/** blur_buffer 槽位：可分离盒模糊（grid.rs），与 climate.js 的 blur 一致。 */
export const BlurBuffer = {
  Src: 0, // Float32Array（输入兼输出）
  Tmp: 1, // Float32Array（中间横向结果）
} as const;

/** grid_buffer 槽位：升降采样（grid.rs），与 planet.js 的 upsample/downsample 一致。 */
export const GridBuffer = {
  Src: 0, // Float32Array
  Out: 1, // Float32Array
} as const;

export interface GridExports {
  memory: WebAssembly.Memory;
  grid_prepare(srcW: number, srcH: number, outW: number, outH: number): number;
  grid_buffer(slot: number): number;
  grid_upsample(sw: number, sh: number, w: number, h: number): void;
  /** mode：0 直方、1 钳高求均（max(v,-200)）、2 正地占比。 */
  grid_downsample(w: number, sw: number, sh: number, mode: number): void;
}

export interface BlurExports {
  memory: WebAssembly.Memory;
  blur_prepare(width: number, height: number): number;
  blur_buffer(slot: number): number;
  blur_run(radius: number, passes: number): void;
}

/** accum_buffer 槽位：径流累积（grid.rs），与 hydro.js 第 3 步一致。 */
export const AccumBuffer = {
  Down: 0, // Int32Array
  Ocean: 1, // Uint8Array
  Cut: 2, // Uint8Array
  Order: 3, // Int32Array（输出，拓扑序）
  Q: 4, // Float32Array（输入兼输出，年径流）
  Seasons: 5, // Float32Array（四季连排，输入兼输出）
  Basin: 6, // Int32Array（输出，流域编号）
} as const;

export interface AccumExports {
  memory: WebAssembly.Memory;
  accum_prepare(cells: number, seasonCount: number): number;
  accum_buffer(slot: number): number;
  /** 返回入序格数 nOrd。 */
  accum_run(seasonCount: number): number;
}

/** gradient_buffer 槽位：时间线渐变层（grid.rs），与 timeline.js buildGradient 一致。 */
export const GradientBuffer = {
  Region: 0, // Uint32Array
  R: 1, G: 2, B: 3, A: 4, // Float32Array（每区块颜色/强度）
  Crisp: 5, // Uint8Array
  CoarseR: 6, CoarseG: 7, CoarseB: 8, CoarseA: 9, // Float32Array（粗格，输出兼下一层输入）
  CoarseN: 10, // Float32Array（粗格计数）
  Out: 11, // Float32Array（全分辨率 RGBA，非钳制浮点；JS 拷回 Uint8Clamped 时钳制）
} as const;

export interface GradientExports {
  memory: WebAssembly.Memory;
  gradient_prepare(cells: number, regions: number, coarse: number, outCells: number): number;
  gradient_buffer(slot: number): number;
  gradient_run(w: number, h: number, block: number, coarseW: number, coarseH: number, own: number): void;
}

/** path_buffer 槽位：网格寻路（path.rs），与 town-worker 的 astar/dijkstra 一致。 */
export const PathBuffer = {
  Cost: 0, // Float32Array
  G: 1, // Float32Array（输出：距离场）
  From: 2, // Int32Array
  Closed: 3, // Uint8Array
  Path: 4, // Int32Array（输出：起点到终点的路径）
  Sources: 5, // Int32Array（dijkstra 起点列表）
} as const;

export interface PathExports {
  memory: WebAssembly.Memory;
  path_prepare(n: number, sourceCount: number): number;
  path_buffer(slot: number): number;
  /** 返回路径长度，0 = 无路（与 JS 的 null 同义）。 */
  path_astar(n: number, start: number, goal: number, hScale: number, maxExpand: number): number;
  path_dijkstra(n: number, sourceCount: number): void;
}

/** cost_buffer 槽位：城市代价场（cost.rs），与 town-worker buildCost 一致。 */
export const CostBuffer = {
  Out: 0, // Float32Array（输出）
  Land: 1, // Float32Array（连续海岸距离浮点值，>0 为陆地；初版误用 Int32 截断 (0,1) 沿岸格，已修正为浮点）
  Kind: 2, // Uint8Array
  Slope: 3, RiverD: 4, ShoreD: 5, // Float32Array
  Snow: 6, RealmBad: 7, // Uint8Array（JS 预计算整表）
  Attract: 8, // Float64Array（JS 预计算，含 Math.exp）
  DeepRidge: 9, DeepReserve: 10, AncientRidge: 11, // Uint8Array（fine 栅格）
  Creek: 12, // Float32Array（fine 栅格）
} as const;

export interface CostExports {
  memory: WebAssembly.Memory;
  cost_prepare(n: number, nf: number, hasSnow: number, hasRealm: number, attractOn: number, deepOn: number, sealedOn: number, ancientOn: number, creekOn: number): number;
  cost_buffer(slot: number): number;
  cost_run(n: number, nf: number, cf: number, half: number, cell: number, forBuild: number, slopeCost: number, maxSlope: number, floodBand: number, creekBand2: number, hasSnow: number, hasRealm: number, attractOn: number, deepOn: number, sealedOn: number, ancientOn: number, ancientForest: number, creekOn: number): void;
}

/** img_buffer 槽位：地形底图预处理（cost.rs 的 TerrainPrep），与 terrainImageFine 前段一致。 */
export const ImgBuffer = {
  Dem: 0, Depth: 1, // Float32Array（fine 栅格）
  Eo: 2, Dw: 3, Tmp: 4, Mid: 5, Es: 6, Ds: 7, // Float32Array（输出宽高栅格）
  DemS: 8, DepthS: 9, // Float64Array（逐像素采样，绘制循环直接读）
} as const;

export interface ImgExports {
  memory: WebAssembly.Memory;
  img_prepare(nf: number, cells: number): number;
  img_buffer(slot: number): number;
  img_run(nf: number, cf: number, half: number, w2: number, h: number, s: number, rad: number, radW: number): void;
}

/** erode_buffer 槽位：水滴侵蚀（erode.rs），与 planet.js erode 一致。 */
export const ErodeBuffer = {
  Elev: 0, // Float32Array（输入原始高程）
  Locked: 1, // Uint8Array（锁定掩码，全零表示无锁定）
  Out: 2, // Float32Array（输出高程）
} as const;

export interface ErodeExports {
  memory: WebAssembly.Memory;
  /** state = JS mulberry32 当前状态（getState），Rust 在内部续走同一条随机流。 */
  erode_prepare(w: number, h: number, state: number): number;
  erode_buffer(slot: number): number;
  /** JS 写入 Elev/Locked 后调用：工作场 h = elev * (1/40000)（f32 舍入）。 */
  erode_seed(): void;
  erode_run(drops: number): void;
  erode_finish(): void;
  /** 当前随机流状态，JS 写回 rnd.setState。 */
  erode_rng_state(): number;
}

/** sd_buffer 槽位：带符号海岸距离场（sd.rs），与 noise.js coastSD 一致。 */
export const SdBuffer = {
  A: 0, // Float32Array（输入高程）
  Out: 1, // Float32Array（输出带符号距离，格，CAP=8 截顶并模糊）
} as const;

export interface SdExports {
  memory: WebAssembly.Memory;
  sd_prepare(w: number, h: number, globalH: number, firstRow: number): number;
  sd_buffer(slot: number): number;
  sd_run(): void;
}

/** dt_buffer 槽位：分块精确海岸距离（dt.rs），与 noise.js buildCoastDT 后段一致。 */
export const DtBuffer = {
  Cv: 0, // Float32Array（输入亚采样场 n×n）
  Out: 1, // Float32Array（输出 m×m 带号距离）
  RowScale2: 2, // Float64Array（逐行纬度缩放²，JS 预算）
} as const;

export interface DtExports {
  memory: WebAssembly.Memory;
  dt_prepare(n: number): number;
  dt_buffer(slot: number): number;
  dt_run(): void;
}

/** prox_buffer 槽位：海岸邻近场与岸边反差（prox.rs），与 noise.js coastProx/shoreGrade 一致。 */
export const ProxBuffer = {
  A: 0, // Float32Array（输入高程）
  Prox: 1, // Float32Array（输出邻近场）
  Grade: 2, // Float32Array（输出岸边梯度场，grade=1 时有效）
} as const;

export interface ProxExports {
  memory: WebAssembly.Memory;
  prox_prepare(w: number, h: number): number;
  prox_buffer(slot: number): number;
  /** grade=0 只算 Prox；grade=1 连 Grade 一起算。 */
  prox_run(grade: number): void;
}

/** adv_buffer 槽位：水汽输送（adv.rs），与 climate.js simulate 的上游预计算+迭代一致。 */
export const AdvBuffer = {
  U: 0, V: 1, EC: 2, T: 3, RateB: 4, // Float32Array（输入）
  Background: 5, // Float32Array（入/出，upstream 时按 lee 折减）
  Evap: 6, // Float32Array（入/出，海面在 upstream 后 *= 0.22）
  IsLand: 7, // Uint8Array（输入）
  CosLat: 8, // Float64Array（输入，逐行）
  A: 9, B: 10, C: 11, D: 12, // Int32Array（输出：上游四邻索引）
  TX: 13, TY: 14, RR: 15, RC: 16, // Float64Array（输出：权重/释放率/留存率）
  M: 17, Mn: 18, // Float32Array（迭代工作场）
  Rain: 19, // Float32Array（输出：末步降水率）
} as const;

export interface AdvExports {
  memory: WebAssembly.Memory;
  adv_prepare(w: number, h: number): number;
  adv_buffer(slot: number): number;
  adv_upstream(tau: number, cellKm: number): void;
  adv_iterate(iters: number): void;
}

/** cadv_buffer 槽位：海岸热异常平流（cadv.rs），与 climate.js simulate 的两遍扫描一致。 */
export const CadvBuffer = {
  Anomaly: 0, Coastal: 1, IsLand: 2, // Float32 / Float32(入出) / Uint8
  Westerly: 3, KeepNeg: 4, KeepPos: 5, // Float64Array（逐行，JS 预算 tanh/exp）
} as const;

export interface CadvExports {
  memory: WebAssembly.Memory;
  cadv_prepare(w: number, h: number): number;
  cadv_buffer(slot: number): number;
  cadv_run(meridionalKeep: number): void;
}

/** temp_buffer 槽位：逐季温度场（temp.rs），与 climate.js simulate 季节温度段一致。 */
export const TempBuffer = {
  T: 0, Breeze: 1, T0ann: 2, // Float32Array（T/Breeze 输出，T0ann 入/出）
  IsLand: 3, LakeCover: 4, ContinW: 5, ContinS: 6, Coastal: 7, Anomaly: 8, // 输入（Uint8/Float32）
  CoastLand: 9, CoastReach: 10, DistOcean: 11, DistLand: 12, EC: 13, RegionalLand: 14, // Int32/Float32 输入
  FetchEastSea: 15, FetchWestSea: 16, FetchEquatorSea: 17, FetchEastLee: 18, FetchWestLee: 19, // Float32 输入
  RowConst: 20, // Float64Array（12/行，JS 预算，含超越函数项）
  Bands: 21, // Float64Array（4/行 normalBands 拍平）
  UpwindRidge: 22, // Float64Array（逐格，JS 预算 log1p 项）
  Weights: 23, // Float64Array（32，TEMP_NORMAL）
} as const;

export interface TempExports {
  memory: WebAssembly.Memory;
  temp_prepare(w: number, h: number): number;
  temp_buffer(slot: number): number;
  temp_run(first: number, cellKm: number, tempBias: number, fluxTerm: number): void;
}

/** press_buffer 槽位：逐季气压场（press.rs），exp 直算、容差验收（见 STATE）。 */
export const PressBuffer = {
  Pp: 0, ThB: 1, Lat: 2, ItczArr: 3, ItczMix: 4, // Float32Array
} as const;

export interface PressExports {
  memory: WebAssembly.Memory;
  press_prepare(w: number, h: number): number;
  press_buffer(slot: number): number;
  press_run(hE: number, fE: number, itczBase: number): void;
}

/** wind_buffer 槽位：逐季风场（wind.rs），sin/cos/tanh/exp 直算、容差验收。 */
export const WindBuffer = {
  U: 0, V: 1, Breeze: 2, Pp: 3, // Float32Array（Breeze 入/出）
  RowPressure: 4, Lat: 5, CosLat: 6, // Float32Array（逐行）
  RegionalLand: 7, FetchEqSea: 8, FetchEqDeep: 9, CoastX: 10, CoastY: 11, // Float32Array
  ItczArr: 12, ItczMix: 13, // Float32Array（逐列/逐行）
} as const;

export interface WindExports {
  memory: WebAssembly.Memory;
  wind_prepare(w: number, h: number): number;
  wind_buffer(slot: number): number;
  wind_run(declSeason: number, declPrev: number, cellKm: number, hE: number, fE: number, retro: number, itczBase: number): void;
}

/** itcz_buffer 槽位：ITCZ 加权核（itcz.rs），exp 直算、容差验收。 */
export const ItczBuffer = {
  Out: 0, T: 1, IsLand: 2, CosLat: 3, Lat: 4, // Float32 / Float32 / Uint8 / Float32(H) / Float32(H)
} as const;

export interface ItczExports {
  memory: WebAssembly.Memory;
  itcz_prepare(w: number, h: number): number;
  itcz_buffer(slot: number): number;
  itcz_run(base: number): void;
}

/** evap_buffer 槽位：降水蒸发预备段（evap.rs），exp/hypot 直算、容差验收；cl 由 JS 预算。 */
export const EvapBuffer = {
  Evap: 0, RateB: 1, Background: 2, M: 3, // Float32Array（输出）
  T: 4, U: 5, V: 6, Pp: 7, Anomaly: 8, IsLand: 9, LakeCover: 10, DistOcean: 11, EC: 12, // 输入
  Lat: 13, ItczArr: 14, ItczMix: 15, ItczWidth: 16, // Float32Array（逐行/逐列）
  Cl: 17, // Float64Array（JS 预算，含 simplex）
} as const;

export interface EvapExports {
  memory: WebAssembly.Memory;
  evap_prepare(w: number, h: number): number;
  evap_buffer(slot: number): number;
  evap_run(hE: number, fE: number, itczBase: number): void;
}

/** precip_buffer 槽位：降水终算段（precip.rs），exp/pow/ln 直算、容差验收。 */
export const PrecipBuffer = {
  Pr: 0, Passing: 1, Weights: 2, // Float32Array（输出）
  Rain: 3, Background: 4, Coastal: 5, Breeze: 6, WindSea: 7, T: 8, Pp: 9, U: 10, V: 11,
  Contin: 12, DistLand: 13, DistOcean: 14, EC: 15, RegionalLand: 16, // Float32Array（输入）
  FetchEastSea: 17, FetchWestSea: 18, FetchEqSea: 19, FetchEastLee: 20, FetchWestLee: 21, // Float32Array
  Infl0: 22, Infl1: 23, Infl2: 24, Infl3: 25, Infl4: 26, Infl5: 27, Infl6: 28, // Float32Array（circulationContext 七场）
  TField0: 29, TField1: 30, TField2: 31, TField3: 32, TField4: 33, TField5: 34, TField6: 35, TField7: 36, // Float32Array（transient 八向）
  IsLand: 37, CoastLand: 38, // Uint8 / Int32
  Lat: 39, ItczArr: 40, ItczMix: 41, // Float32Array（逐行/逐列）
  Bands: 42, Ridge: 43, RainWeights: 44, MoisturePath: 45, Dirs: 46, // Float64Array（JS 预算/常量）
  SummerRow: 47, WinterRow: 48, SpringRow: 49, WarmRow: 50, // Float64Array（逐行，JS 预算）
  NormalWarmRow: 51, NormalSpringRow: 52, // Float64Array（逐行，仅 normal_adjust 用：倾角比钳制 min(1.55, tilt/EARTH_TILT)；旧 wasm 无此槽位时 JS 侧放弃 WASM 路径走兜底）
} as const;

export interface PrecipExports {
  memory: WebAssembly.Memory;
  precip_prepare(w: number, h: number): number;
  precip_buffer(slot: number): number;
  precip_run(hE: number, fE: number, cellKm: number, moisture: number, vapourGain: number, extraMoisture: number, itczBase: number): void;
}

/** chamfer_buffer 槽位：两遍倒角距离（chamfer.rs），逐行 dx/dg 由 JS 预算，逐位一致。 */
export const ChamferBuffer = {
  Mask: 0, Out: 1, DxRow: 2, DgRow: 3, // Uint8 / Float32 / Float64(H) / Float64(H)
} as const;

export interface ChamferExports {
  memory: WebAssembly.Memory;
  chamfer_prepare(w: number, h: number, cellKm: number): number;
  chamfer_buffer(slot: number): number;
  chamfer_run(): void;
}

/** coastland_buffer 槽位：最近海岸陆格（coastland.rs），纯比较逐位一致。 */
export const CoastLandBuffer = {
  Out: 0, Land: 1, Distance: 2, CosLat: 3, // Int32 / Uint8 / Float32 / Float32(H)
} as const;

export interface CoastLandExports {
  memory: WebAssembly.Memory;
  coastland_prepare(w: number, h: number): number;
  coastland_buffer(slot: number): number;
  coastland_run(cellKm: number): void;
}

/** circ_buffer 槽位：环流背景七场（circ.rs），逐行偏移 JS 预算，逐位一致。 */
export const CircBuffer = {
  F0: 0, F1: 1, F2: 2, F3: 3, F4: 4, F5: 5, F6: 6, // Float32Array（输出）
  Land: 7, Highland: 8, // Float32Array（输入）
  NearEq: 9, Pole: 10, DxRow: 11, // Int32Array（逐行，JS 预算）
} as const;

export interface CircExports {
  memory: WebAssembly.Memory;
  circ_prepare(w: number, h: number): number;
  circ_buffer(slot: number): number;
  circ_run(): void;
}

/** mexp_buffer 槽位：海洋暴露四流场（mexp.rs），逐行 exp 因子 JS 预算，逐位一致。 */
export const MexpBuffer = {
  EastSea: 0, EastLee: 1, WestSea: 2, WestLee: 3, EqSea: 4, EqLee: 5, EqDeepSea: 6, EqDeepLee: 7, // Float32Array（输出）
  Land: 8, Elevation: 9, // Uint8 / Float32（输入）
  KeepRow: 10, RidgeRow: 11, RechargeRow: 12, WRow: 13, // Float64Array（逐行，JS 预算）
} as const;

export interface MexpExports {
  memory: WebAssembly.Memory;
  mexp_prepare(w: number, h: number): number;
  mexp_buffer(slot: number): number;
  mexp_run(retro: number, vertKeepA: number, vertKeepB: number, ridgeCell: number, rechargeA: number, rechargeB: number): void;
}

/** windmarine_buffer 槽位：风向海洋到达率（windmarine.rs），逐行 cos 与逐格 hypot 风速 JS 预算，逐位一致。 */
export const WindMarineBuffer = {
  Out: 0, IsLand: 1, Height: 2, U: 3, V: 4, // Float32 / Uint8 / Float32 / Float32 / Float32
  CosRow: 5, Speed: 6, // Float64Array(H) / Float64Array(N)（JS 预算）
} as const;

export interface WindMarineExports {
  memory: WebAssembly.Memory;
  windmarine_prepare(w: number, h: number): number;
  windmarine_buffer(slot: number): number;
  windmarine_run(decay: number, reachSteps: number): void;
}

/** ocean_buffer 槽位：风带表层输运（ocean.rs），exp/tanh/hypot 直算、容差验收。 */
export const OceanBuffer = {
  CurU: 0, CurV: 1, Anomaly: 2, // Float32Array（输出）
  IsLand: 3, DistLand: 4, WestD: 5, EastD: 6, // Uint8 / Float32（输入）
  Lat: 7, CosLat: 8, AnnualAir: 9, // Float32Array（逐行）
} as const;

export interface OceanExports {
  memory: WebAssembly.Memory;
  ocean_prepare(w: number, h: number): number;
  ocean_buffer(slot: number): number;
  ocean_run(cellKm: number, hE: number, fE: number, retro: number): void;
}

/** tfetch_buffer 槽位：过境天气八向海洋暴露（tfetch.rs），decay 由 JS 预算，逐位一致。 */
export const TFetchBuffer = {
  F0: 0, F1: 1, F2: 2, F3: 3, F4: 4, F5: 5, F6: 6, F7: 7, // Float32Array（八向输出）
  Land: 8, Height: 9, // Float32Array（输入）
  CosLat: 10, // Float32Array（逐行）
} as const;

export interface TFetchExports {
  memory: WebAssembly.Memory;
  tfetch_prepare(w: number, h: number): number;
  tfetch_buffer(slot: number): number;
  tfetch_run(km: number, decay: number): void;
}

/** onshore_buffer 槽位：季风陆向投影中圈（onshore.rs），前后 blur 留 JS，逐位一致。 */
export const OnshoreBuffer = {
  F0: 0, F1: 1, F2: 2, F3: 3, // Float32Array（四季输出）
  Land: 4, // Float32Array（模糊陆比例，JS blur 产物）
  U0: 5, U1: 6, U2: 7, U3: 8, V0: 9, V1: 10, V2: 11, V3: 12, // Float32Array
  CosLat: 13, // Float32Array（逐行）
} as const;

export interface OnshoreExports {
  memory: WebAssembly.Memory;
  onshore_prepare(w: number, h: number): number;
  onshore_buffer(slot: number): number;
  onshore_run(span: number): void;
}

/** swater_buffer 槽位：季降水回收（swater.rs，含 waterYear 复刻），soil 分母由 JS 传入，逐位一致。 */
export const SWaterBuffer = {
  Ps0: 0, Ps1: 1, Ps2: 2, Ps3: 3, // Float32Array（原地改写）
  T0: 4, T1: 5, T2: 6, T3: 7, // Float32Array
  Front0: 8, Front1: 9, Front2: 10, Front3: 11, // Float32Array
  Weight0: 12, Weight1: 13, Weight2: 14, Weight3: 15, // Float32Array
  Land: 16, Height: 17, // Float32Array
} as const;

export interface SWaterExports {
  memory: WebAssembly.Memory;
  swater_prepare(n: number): number;
  swater_buffer(slot: number): number;
  swater_run(soilDenom: number): void;
}

/** terrain_analyze 返回的统计块：4 个 Uint32，依次为海洋格数、陆地格数、湖格数、陆块数。 */
export type TerrainStats = readonly [ocean: number, landCells: number, lakeCells: number, landComponents: number];

export interface FloodExports {
  memory: WebAssembly.Memory;
  flood_prepare(width: number, height: number, track: number): number;
  /** 返回槽位在 WASM 内存中的字节偏移（JS 直接拿它建 TypedArray 视图）。 */
  flood_buffer(slot: number): number;
  flood_run(drawnShore: number): number;
  /** 掩码版：出口判定已在 levels/mask 里，种子筛选与堆入在内核内完成。 */
  flood_run_masked?(drawnShore: number): number;
}

export interface CoastExports {
  memory: WebAssembly.Memory;
  coast_prepare(width: number, height: number, flags: number): number;
  coast_buffer(slot: number): number;
  coast_run(): void;
}

export interface TerrainExports {
  memory: WebAssembly.Memory;
  terrain_prepare(width: number, height: number, hasFineLakes: number): number;
  terrain_buffer(slot: number): number;
  /** 返回统计块在 WASM 内存中的字节偏移，按 TerrainStats 的 4 个 Uint32 读取。 */
  terrain_analyze(): number;
}

/**
 * 内核 provider：同一组内核接口的两种实现（wasm 真身 / js 兜底）。
 * worker 启动时优先 wasm，加载失败降级 js 并在进度上标注慢速模式，
 * 不许再出现「WASM 不可用就拒绝所有消息」。
 * 实现轮落在 kernels 时按此形状补 js 参考实现：flood 用 Hydro.Heap 复刻，
 * coast 是两遍正反松弛，terrain 连通分量是 BFS 标记。
 */
export interface KernelProvider {
  readonly name: "wasm" | "js-fallback";
  flood: FloodExports;
  coast: CoastExports;
  terrain: TerrainExports;
  blur: BlurExports;
  grid: GridExports;
  accum: AccumExports;
  gradient: GradientExports;
  path: PathExports;
  cost: CostExports;
  img: ImgExports;
  erode: ErodeExports;
  sd: SdExports;
  dt: DtExports;
  prox: ProxExports;
  adv: AdvExports;
  cadv: CadvExports;
  temp: TempExports;
  press: PressExports;
  wind: WindExports;
  itcz: ItczExports;
  evap: EvapExports;
  precip: PrecipExports;
  chamfer: ChamferExports;
  coastland: CoastLandExports;
  circ: CircExports;
  mexp: MexpExports;
  windmarine: WindMarineExports;
  ocean: OceanExports;
  tfetch: TFetchExports;
  onshore: OnshoreExports;
  swater: SWaterExports;
}
