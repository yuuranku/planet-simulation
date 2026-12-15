# TS + Rust 重构设计

状态：七步施工全部完成（2026-12-15），逐簇验收证据记在根目录 `STATE.md`，不要只看本文。

## 一句话目标

把 `site/` 里约 19.4 万行手写 JS 渐进迁成「TS 管编排和规则、Rust 管纯数组重计算」，页面加载方式不变（经典脚本加全局注册），每簇可用行为等价证据验收、可独立回滚。不做一次性大搬家，不改 ES module 加载体系。

## 现状盘点（2026-12-14 实测，重构前快照）

| 区域 | 文件 | 行数 | 说明 |
| --- | --- | --- | --- |
| `site/engine/town` | 21 | 66,416 | `town-worker.js` 27,104 行、`town-lab.js` 21,306 行是两个打包巨块 |
| `site/engine/core` | 74 | 59,838 | 纯计算包，`history/` 占 19,042 行规则模拟 |
| `site/engine/app` | 57 | 42,335 | UI/存储/编排，引擎页靠 98 个脚本顺序加载 |
| `site/engine/citygen` | 10 | 17,399 | 其中约 5,459 行是第三方库打包，空间自有代码约在 5,488 行之后 |
| `site/engine/evidence` | 1 | 3,135 | 单文件，DOM 渲染为主，统计很薄 |
| `src/globe` | 15 | 1,742 | 纯 JS 未转 TS；`site/engine/globe/globe-bundle.js` 是其产物 |

已在 Rust 的三个内核共 611 行（`src/terrain-analysis/src/`）：填洼排水 `flood_*`、海岸有符号距离 `coast_*`、海陆连通分量 `terrain_*`。调用方式统一为：JS 把 TypedArray 拷进 WASM 工作区，Rust 算完，JS 再拷回。

重构前记账的两个结构问题（均已解决）：

1. 三个内核都没有 JS 兜底。`worker.js` 收到任何消息先实例化 WASM，失败就拒绝整条消息，Rust 不可用时整个推演不可用。现已全部补 JS 兜底，WASM 加载失败自动降级。
2. `town-lab.js` 与 `town-worker.js` 有 10,774 行逐字重复，Lab 的 `skeleton` 段已落后于 Worker 版。现已改同源生成：lab 由同一批 `src/town/` 输出拼接生成（见 `docs/town-worker-split.md`）。

## 目标结构（绞杀式）

「绞杀式」就是先让每个 TS 模块在文件末尾注册回同名的 `G.*` 门面，调用方零改动，再在模块内部逐个把顶层抓取改成显式依赖。

```text
src/
  kernels/        纯数组层：rng、noise-core、grid（blur/升降采样）、coast-context
  rust-kernel/    WASM 客户端：加载、ABI 槽位表、provider 接口（见 kernel-abi.ts）
  terrain-analysis/ Rust 内核 crate 本体（src/ 下 27 个 .rs 文件）
  sim/            自然世界生成：planet / climate / hydro / render / creation / noise 等，
                  巨型文件按段放在 sim/parts/<stem>/，构建时拼回单个运行文件
  society/        人类域：society / history 规则模拟，只收敛类型，不搬计算；
                  巨型文件 society 与 polity 按段放在 society/parts/
  ui/             页面层：UI 与存储，巨型文件按段放在 ui/parts/
  town/           按打包标记拆包，Worker 协议不变（见 docs/town-worker-split.md）
  citygen/        plan 与 render 已分离，迁移照抄此分法
  globe/          保持 ES module，不动构建形态
  根目录          life-text.ts、naming.ts、life-story.ts 等独立小模块
```

实际落地的目录名以 `src/` 为准：本文初稿的 `domain-physical/`、`domain-human/`、`app/` 即上表的 `sim/`、`society/`、`ui/`。

层次规则：下层不许碰 DOM、不许碰存储、不许读全局可变状态；上层只通过契约调用下层。内核层（Rust 或 JS 兜底）只接受 TypedArray 和标量参数，只返回数组。

## 契约冻结顺序（改错代价从高到低）

1. 世界存档形状：`state` 字段、规则版本 `TERRAIN_V/SOIL_V/CLIMATE_V/HISTORY_V`、ZIP `FORMAT=5`、旧版本按旧规则重演的语义。
2. 数组帧布局：Worker 回传的 `buf/mask/w/h`、`regionOf/civ/rel/nR` 等历史数组的排布。Rust 内核的输入输出最终对齐这套布局。
3. 消息协议：`worker.js` 的约 30 种 `m.type` 与回执形状、town Worker 的 7 入 7 出、跨 iframe 的 `daylight-atlas` 与 `globe-*` 信封。统一成带判别字段的联合类型。
4. Noise 上下文：把 `setCoastVersion/setCoastScale/setCoastWarp` 等「先设置、后采样」的时序接口冻结为显式传入的 `CoastContext` 对象（含五个 WeakMap 缓存的归属）。不做完这步，不动海岸距离场的 Rust 化。
5. Creation 底稿格式：doc 字段与 `pack()` 打包格式，主线程、保存 Worker、推演 Worker 三方共享。
6. 内核 ABI：全仓 31 组 Rust 内核（100 个 `extern "C"` 导出）的槽位编号表冻结在 `src/rust-kernel/kernel-abi.ts`，并由 `scripts/verify-package.cjs` 在 CI 中守门。编号只增不改、不复用。

## Rust 迁移清单

判断标准：输入是类型数组或纯对象、输出不碰 DOM、不依赖全局可变状态。三个条件全中才搬。

已在岗（先补 JS 兜底实现，WASM 加载失败降级慢速模式）：

- `flood_*` 优先洪泛填洼。顺带把 `hydro.js` 里 JS 逐格回调算 `outlets` 的循环收进 Rust，改为传掩码数组。
- `coast_*` 海岸有符号距离场。
- `terrain_*` 海陆与湖泊连通分量。

第一梯队（纯数组进出，风险低）：

- `Climate.blur`（滑动窗口求和顺序须逐字复刻，或基线允许 1ulp 差异）
- `Planet` 的 `upsample/downsample`
- `hydro` 的径流累积与流域划分（先把 `runoffSeasons` 读的气候数组拆成参数）
- `terrain-coast` 的距离变换与连通标记内核（`reconstruct` 本体留在 TS）
- town 的 `astar`、`dijkstra`、`buildCost`、`terrainImageFine`
- timeline 的渐变层 `buildGradient` 与相邻配色 `buildPalettes`

第二梯队（收益大，须先做前置重构）：

- 海岸距离场全套：已完成（coastSD、buildCoastDT 分块 EDT、coastProx/shoreGrade 均入 Rust 且逐位等价，见 STATE；仅 coastT 的 tanh 表留 JS）。
- Climate 主循环：已完成。拆分方式为段抽取（编排留 simulate、纯段成命名函数并入 Rust，JS 原体作兜底）：水汽上游+迭代、海岸平流、逐季温度、气压、风场、itcz 核、降水蒸发、降水终算八段全部入 Rust，实测逐位一致或容差内一致（exp/sin 段按用户确认的激进方案直算加容差断言；段外整表 helper 八批也已全部入 Rust，标量 helper 按既定规则留 JS）。
- `Planet.erode` 雨滴侵蚀：已完成。黄金测试证明逐位等价（96×48×2 万滴全格一致，含 locked 与随机状态同步），故按逐位标准验收，无容差放宽。
- town 的 `blockDetail`、`audit`：已评估为非纯数组（程序化生成/图校验），明确不搬 Rust，留待 TS 模块化时定契约。

明确不搬：`society` 与 `history/*` 规则模拟、`Render.create` 采样器闭包（Context 显式化前）、所有 Canvas/Path2D 绘制、DOM 与浏览器存储、命名与文本生成。

## 施工顺序

状态（2026-12-15）：七步全部完成，历史逐簇验收记录已归档至 [`docs/history/ts-rust-refactor-log.md`](history/ts-rust-refactor-log.md)。

1. 地基：本文档、`STATE.md` 台账、`npm run build:wasm`、`src/rust-kernel/kernel-abi.ts` 冻结 ABI、CI 从只有 `cargo check` 改为真正 `cargo build` 出 WASM 产物。
2. 内核兜底：给三个内核补 JS 参考实现与 provider 接口，WASM 加载失败降级而不拒绝消息；`creation-coast-worker` 改为只加载一次 WASM。
3. 样板簇：选一小簇纯函数先迁 TS（如 core 的 date/naming 组），验证逐 token 等价比对和漂移检查流程。
4. `kernels/` 层：rng、noise-core、grid 与 CoastContext 显式化。
5. Rust 第一梯队：每个内核一个 PR，带同输入黄金对比测试。
6. town 拆包：先按 62 个打包标记同名同序拆成 TS 模块，用 `layoutHash` 证明输出不变；再换 town 的四个 Rust 内核。
7. app/globe/citygen 收尾：五个 IndexedDB 合并为一个存储封装；`town-lab` 改为由同一批源码生成或退役。globe 死副本已清（`globe-entry.js`、`src` 下 map-loading/globe-sidebar 过期副本删除，site 版为实际加载者）。

## 每簇验收标准（一句话，可判定）

- TS 迁移簇：新产物与原 JS 逐 token 语义等价（归一化空白/引号/尾随逗号后比对），或同输入输出哈希一致；相关 `node --test` 全绿；生成产物不入库，CI 先 `build:all` 生成再跑测试。
- Rust 内核：同一种子、同输入下 JS 版与 Rust 版输出数组逐值比对（浮点允许约定内的误差带并写明）；WASM 兜底路径（强制加载失败）能完整走通一次世界生成。
- 结构拆分（如 town 拆包）：拆分前后同一输入的 `layoutHash` 不变。

## 已知约束

- 全量测试基线已全绿并设为 CI 阻断检查（见 [`docs/test-baseline.md`](test-baseline.md)），任何测试失败均须定位修复，不得忽略基线失败。
- WASM 产物和全部生成文件都不入库：CI 只校验构建成功和产物非空。不同工具链版本生成的 WASM 字节可能不同，这与 globe bundle 同类，不做字节级漂移校验。
- `globe-bundle.js` 漂移已定性：是工具链漂移不是源码漂移，已按当前源码重新生成；现为生成产物、不入库，由 `build:globe` 构建。
