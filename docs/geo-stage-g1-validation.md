# 星球推演地理底座 Stage G1 验收记录

基于 `main@efce2b8`，2026-12-19 在 Windows 工作区验证。新增 7 个地理测试文件，共 41 项。全量 300 项均通过，零失败，零跳过。应用版号、世界包外层格式、内置地球固定入口和人文规则版本保持原值。

## 功能范围

- **G1.0** 新世界默认 `gv=2`，旧链接缺省 `e` 时按 `gv=1` 只读派生。普通快照在级联删除前缀后追加 `gv/gs`。地球使用 `earth-personal` 单槽和独立计算签名。解压后检查网格、列类型、河段、区域、航弧和终年，损坏时走完整重算。单图重摇、创作底稿和权威快照分别保存。创作地理块提供 G1 空壳、校验和序列化。
- **G1.1–G1.3** 地质、海洋、河段节律及地下水使用共享类型契约。稀疏表保存矿床、矿带、天然港和泉眼。内置地球的流量与融雪按同一采样格取值。地质矿晕只在相连陆地和同类基岩内扩散。
- **G1.4–G1.5** 七类自然危险与可选魔灾分开保存频度代理和场地暴露，气候波以实际终年截断。人文分区建好后生成区块摘要与有向运输弧，保留原有政区邻接距离。危险强度、海峡剖面和运河绕行收益是静态模拟估计，G1 不扣除人口、矿藏、木材或财政存量。
- **视图** 外壳 29 图，A6 的流域与水文节律共用一个入口。C5 支持四季和独立图例，D2 支持岩性或灰底、矿种筛选、分级矿印、矿带定位与改名，D3 独立于板块标注。主图和季节河道复用折线，保留手绘定宽。探针区分海、湖、陆地。视图参数独立于世界身份，纳入瓦片、球体纹理和导出请求。

## 阻断校验

| 操作 | 结果 |
| --- | --- |
| `npm.cmd run build:wasm` | 通过，Rust 1.100.1，生成 255,436 字节 |
| `npm.cmd run build:all` | 通过 |
| `npm.cmd run check:types` | 通过，项目配置下零错误 |
| `npm.cmd run check:type-safety` | 通过，所有类别均在基线内 |
| `node scripts/check-type-safety.cjs --changed main` | 通过，基线写回后仍有 37 个改动文件命中，另 2 个已清零 |
| `npm.cmd run format:check` | 通过，覆盖已登记的 4 个新增实现模块 |
| `npm.cmd run verify:package` | 通过，缓存戳 `1712g1`，33 个页面与 Worker 共用脚本、65 个城图转换子模块、4 处 WASM 加载与 100 个 ABI 导出均通过核对 |
| `node --test "tests/*.test.cjs"` | 300/300，包括真实 Go 服务换端口回归 |
| `node --test "tests/geo-*.test.cjs"` | 41/41 |

本机系统路径缺少 Cargo，使用仓库外的临时 Rust 工具链，按 Rust 官方发布清单核对组件摘要。Go 构建缓存使用可写的工作区临时目录。未修改全局配置。额外对新增类型声明和噪声接口单独关闭 `skipLibCheck` 检查通过。全仓额外关闭该选项时，原始 `main` 和当前工作区都报相同的两条 `lib.dom.d.ts` 重载冲突，涉及 `blur` 和 `open`。仓库配置保留原值。

### 新增测试

| 文件 | 通过数 | 主要断言 |
| --- | ---: | --- |
| `tests/geo-snapshot-roundtrip.test.cjs` | 2 | 真实 Worker 冷生成、热恢复、军史懒加载、视觉重摇隔离、坏快照重算、地球压缩块 |
| `tests/geo-repository-lifecycle.test.cjs` | 4 | 版本签名、固定身份、旧库清理、共享块、中断恢复、Android 消息桥与 HTTP |
| `tests/geo-substrate-earth.test.cjs` | 9 | 五类地形来源、地球板界与湖泊、砂矿、保底生境、海冰相位、风向、港池、魔法矩阵 |
| `tests/geo-hydro-conservation.test.cjs` | 9 | 积雪库、支流汇流、人工河道、实测河段、泉眼、地下水与 JS/WASM 顺序 |
| `tests/geo-transport-contract.test.cjs` | 7 | 同对陆海并存、双向异轨、河运方向、两类运河、海槛、区块摘要与非整十年脉动 |
| `tests/geo-render-state.test.cjs` | 5 | 外壳、视图隔离、像素、图例、河道折线、探针、矿带搜索、球体与导出 |
| `tests/geo-creation-pack.test.cjs` | 5 | 地理底稿与旧稿、同格多矿、擦除与禁生、损坏输入、矿带改名及 ZIP 往返 |

## 旧版确定性对照

固定时钟，以同一配置分别运行原始构建与最终构建的生成和编年入口。对 `P / K / Cl / Hy / Cv / Hc / history / M` 原有字段逐项比对，TypedArray 按原始字节计算摘要，排除新增元数据、函数及运行耗时。两组均未发现差异。抽样结果不代表穷举所有合法输入。

| 1088×544 世界 | 终年 | 城市 | 国家 | 对照字段 | TypedArray 计数字节 | 差异 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 普通，种子 602423356 | 4679 | 3519 | 228 | 242 | 188,677,951 | 0 |
| 开启奥术塑形，种子 165579 | 4603 | 3383 | 217 | 267 | 195,046,307 | 0 |

内置地球使用实际 2176×1088 档案完整冷生成与热读，1,806 条实测河段全部载入，平均融雪率约 16.90%。热读命中地球缓存并通过地理校验。雪霜缓冲优化另做 36 帧对照，覆盖两极、接缝和不同缩放，6,306,336 字节完全一致。

## 常驻内存与验证边界

种子 602423356，在 Node 中运行 Worker 及 WASM，生成并建立渲染器后等到空闲，强制 GC 五次，扣除进程启动时的 ArrayBuffer 基数。计量单位为十进制 MB。表中 `Geo` 按底层缓冲去重，发布消息只传制图所需的紧凑数据。

| 宽度 | 旧常驻 | 新常驻 | 净变化 | Geo 根 | ready 新增字节 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1088 | 192.49 | 197.37 | +4.87 | 10.48 | 96,365 |
| 1632 | 374.06 | 375.58 | +1.52 | 15.26 | 112,915 |
| 2176 | 625.72 | 622.25 | -3.47 | 21.66 | 125,974 |
| 2720 | 941.64 | 930.70 | -10.94 | 28.83 | 134,474 |

最大档 6,535 个区块、38,074 条有向弧。完整地理根超过计划书对各表合计约 21.2 MB 的估算，其中运输表保留每条弧的 5 时代 × 4 季浮点航时。渲染器复用霜冻场、以相邻两行缓存积雪、用字节存储二值低地掩膜后，实测常驻净增量满足目标。这一结果只覆盖 Node 的常驻数组，不含 JS 对象堆、显存、双世界切换和快照压缩峰值。

桌面真实 Go 服务换端口测试通过。IndexedDB、AndroidWorldData 和地理 HTTP 生命周期另用测试后端与真实 MessageChannel 验证。引擎入口 HTTP 返回 200。浏览器宿主不可用，Edge 启动受策略限制且控制未获授权，未人工验看浏览器画面与双击交互。未测 Android 真机与 WebView 峰值。

## 类型安全棘轮和文件清单

相对 `main@efce2b8`，39 个原先命中基线的文件全部净下降，合计 3,494 → 3,311，减少 183 处。按类别复核无上调、无新增基线、无未改文件变动。新增 TypeScript 和声明文件均无显式 `any`、双重断言或抑制注释。

| 已修改的基线文件 | 改前 | 改后 | 减少 |
| --- | ---: | ---: | ---: |
| `src/citygen/city-map.ts` | 122 | 120 | 2 |
| `src/sim/parts/climate/01-body.ts` | 29 | 28 | 1 |
| `src/sim/parts/creation/01-body.ts` | 77 | 76 | 1 |
| `src/sim/parts/creation/04-body.ts` | 106 | 101 | 5 |
| `src/sim/parts/hydro/01-body.ts` | 141 | 138 | 3 |
| `src/sim/parts/hydro/06-body.ts` | 7 | 0 | 7 |
| `src/sim/parts/hydro/07-body.ts` | 22 | 19 | 3 |
| `src/sim/parts/hydro/14-body.ts` | 5 | 3 | 2 |
| `src/sim/parts/planet/05-body.ts` | 18 | 13 | 5 |
| `src/sim/parts/planet/06-body.ts` | 2 | 1 | 1 |
| `src/sim/parts/planet/12-body.ts` | 3 | 1 | 2 |
| `src/sim/parts/render/01-body.ts` | 23 | 19 | 4 |
| `src/sim/parts/render/02-body.ts` | 18 | 15 | 3 |
| `src/sim/parts/render/05-body.ts` | 48 | 46 | 2 |
| `src/sim/parts/render/06-body.ts` | 42 | 41 | 1 |
| `src/sim/parts/render/08-body.ts` | 16 | 15 | 1 |
| `src/sim/parts/worker/01-body.ts` | 20 | 19 | 1 |
| `src/sim/parts/worker/02-body.ts` | 105 | 82 | 23 |
| `src/sim/parts/worker/03-body.ts` | 92 | 85 | 7 |
| `src/sim/parts/worker/04-body.ts` | 64 | 53 | 11 |
| `src/sim/parts/worker/05-body.ts` | 139 | 137 | 2 |
| `src/sim/parts/worker/06-body.ts` | 15 | 13 | 2 |
| `src/sim/terrain-import.ts` | 136 | 132 | 4 |
| `src/society/history/index.ts` | 63 | 51 | 12 |
| `src/society/history/magic-civil.ts` | 44 | 43 | 1 |
| `src/society/parts/society/23-body.ts` | 21 | 19 | 2 |
| `src/town/site.ts` | 42 | 41 | 1 |
| `src/ui/config.ts` | 26 | 23 | 3 |
| `src/ui/export-studio.ts` | 140 | 139 | 1 |
| `src/ui/map-import.ts` | 46 | 45 | 1 |
| `src/ui/parts/creation-studio/01-body.ts` | 157 | 156 | 1 |
| `src/ui/parts/creation-studio/04-body.ts` | 232 | 229 | 3 |
| `src/ui/parts/creation-studio/05-body.ts` | 225 | 214 | 11 |
| `src/ui/parts/main/01-body.ts` | 191 | 174 | 17 |
| `src/ui/parts/main/02-body.ts` | 300 | 290 | 10 |
| `src/ui/parts/main/03-body.ts` | 203 | 200 | 3 |
| `src/ui/parts/map/01-body.ts` | 233 | 222 | 11 |
| `src/ui/parts/map/02-body.ts` | 320 | 308 | 12 |
| `src/ui/tile-store.ts` | 1 | 0 | 1 |

### 其余文件

新增地理测试文件见上方测试表。本记录位于 `docs/geo-stage-g1-validation.md`。手工维护的 9 个站点文件逐一与原始字节核对，CRLF 或 LF 均保持原样。构建生成物未纳入变更清单。

- **新增核心与声明**　`src/sim/geo-types.d.ts`、`src/sim/geology.ts`、`src/sim/hazards.ts`、`src/sim/hydro-regime.ts`、`src/sim/ocean.ts`
- **新增测试辅助**　`tests/helpers/geo-earth.cjs`、`tests/helpers/world-backends.cjs`
- **其他源码**　`src/citygen/city-worker.ts`、`src/globe/entry.js`、`src/sim/earth-cache.ts`、`src/sim/parts/hydro/99-tail.part.js`、`src/sim/world-snapshot.ts`、`src/ui/creation-coast-worker.ts`、`src/ui/creation-save-worker.ts`、`src/ui/image-import-worker.ts`、`src/ui/world-repository.ts`、`src/world-package.ts`
- **手工维护的站点文件**　`site/app/engine-bridge.js`、`site/app/engine-theme.css`、`site/app/site.js`、`site/engine/citygen/index.html`、`site/engine/globe/globe.html`、`site/engine/index.html`、`site/engine/town/lab.html`、`site/engine/town/town-view.js`、`site/index.html`
- **工程、守门与原有测试**　`.gitignore`、`package.json`、`scripts/build-town-worker.cjs`、`scripts/build-ts.cjs`、`scripts/type-baseline.json`、`scripts/verify-package.cjs`、`tests/packaging-scripts.test.cjs`、`tests/world-repository.test.cjs`
