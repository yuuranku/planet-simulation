# 源码、运行文件与构建产物映射

手写源码全部在 `src/`（按领域分目录），`site/` 是运行树：大部分 JS 由构建生成、不入库，克隆后先跑 `npm run build:all` 才能直接运行页面。修改功能时改 `src/` 对应源文件，不要直接改生成运行文件。

## 领域映射

| 领域 | 开发源文件 | 运行文件 | 构建命令 |
| --- | --- | --- | --- |
| 自然模拟 | `src/sim/*.ts`；巨型文件分段 `src/sim/parts/<stem>/NN-body.ts`（worker、creation、noise、climate、hydro、planet、render） | `site/engine/core/*.js` | `npm run build:ts` + `npm run build:sim-parts`（分段拼装） |
| 社会与历史 | `src/society/*.ts`、`src/society/history/*.ts`；分段 `src/society/parts/society/`、`src/society/parts/polity/` | `site/engine/core/*.js`、`site/engine/core/history/*.js` | `npm run build:ts` + `npm run build:society-parts` |
| 页面层 | `src/ui/*.ts`；分段 `src/ui/parts/<stem>/`（main、map、timeline、creation-studio） | `site/engine/app/*.js` | `npm run build:ts` + `npm run build:ui-parts` |
| 城市生成 | `src/town/*.ts`（含 `lab/`）；`src/citygen/*.ts` | `site/engine/town/*.js`、`site/engine/citygen/*.js` 与 `assets/*.js` | `npm run build:ts`；`town-worker.js` 头部与 `town-lab.js` 由 `build:town-worker` / `build:town-lab` 生成 |
| 三维地球 | `src/globe/*.js`（ES 模块） | `site/engine/globe/globe-bundle.js` | `npm run build:globe` |
| 世界存档打包 | `src/world-package.ts` | `site/engine/app/world-package.js`（IIFE） | `npm run build:world-package` |
| 根目录小模块 | `src/mod-manifest.ts`、`src/naming.ts`、`src/life-text.ts`、`src/life-story.ts`、`src/viewport.ts`、`src/native-download.ts`、`src/coast-field.ts`、`src/coast-noise.ts`、`src/map-image-export.ts`、`src/map-layer-export.ts`、`src/kernels/noise-core.ts` | `site/engine/core/*.js`、`site/engine/app/*.js`、`site/app/viewport.js`、`android/assets/native-download.js` | `npm run build:ts` |
| Rust 内核 | `src/terrain-analysis/src/*.rs`（`cdylib`，目标 `wasm32-unknown-unknown`）；契约 `src/rust-kernel/kernel-abi.ts`（仅类型契约，无运行输出） | `site/engine/app/terrain-analysis.wasm` | `npm run build:wasm` |

`npm run build:all` 一键执行上面除 WASM 外的全部构建（逐文件转译 + 三个分段拼装 + town 头部/lab + globe + world-package）。`npm run check:types` 对全部 TS 源码做严格模式类型检查。

## 世界生成的线程入口

- 推演入口在 `src/sim/parts/worker/06-body.ts`。读到已有快照就直接加载。需要推演时，各期按原顺序推进，地区物资分配可以在同一期内并行。
- `src/sim/market-workers.ts` 同时是调度器和地区计算线程入口。两个入口都从 `src/sim/resource-balance.ts` 读取分配算法。更新供需规则后，用 `tests/resource-balance.test.cjs` 对照并行和单线程账本。跨地区发运、应急与结转由推演线程按原顺序处理。
- `src/sim/world-snapshot.ts` 按原分块格式压缩快照。压缩线程只接收本块的 Blob，写入队列负责把结果放回对应编号。用 `tests/world-snapshot.test.cjs` 验证失败重试、数组顺序和重新读取。

本地 Go 和 Python 服务为网页和 Worker 提供 `Cross-Origin-Opener-Policy: same-origin` 与 `Cross-Origin-Embedder-Policy: require-corp`。在地图页检查 `crossOriginIsolated`。没有共享内存时，地区分配直接在推演线程执行。压缩独立分块无需共享内存。核对并行度时看浏览器的 Worker 列表，缓存命中和子线程加载都会影响网页请求计数。

## 生成产物（不入库）

下列产物全部被 `.gitignore` 收录、不要提交，CI 与发布工作流都会在干净检出上重新构建：

- `build:ts` 的逐文件输出（`site/engine/core/`、`site/engine/app/`、`site/engine/town/`、`site/engine/citygen/`、`site/app/viewport.js`、`android/assets/native-download.js` 等对应 JS）；
- 分段拼装产物：`worker.js`、`creation.js`、`noise.js`、`climate.js`、`hydro.js`、`planet.js`、`render.js`、`society.js`、`history/polity.js`、`app/main.js`、`app/timeline.js`、`app/creation-studio.js`、`app/map.js`；
- `site/engine/town/town-worker.js`（头部清单）、`site/engine/town/town-lab.js`（同源拼接）、`site/engine/globe/globe-bundle.js`、`site/engine/app/world-package.js`；
- `site/engine/app/terrain-analysis.wasm`（工具链版本差异会改变字节，不做漂移校验；CI 只校验构建成功且非空）。

修改源码后本地执行对应构建只为验证生成与拼装无误，不要把生成文件带进提交。CI 的 node-build 任务构建后会对拼装产物做存在性与语法检查，分段骨架片段（`*.part.js`）只在拼装后检查。

## `site/` 手工维护例外

以下文件没有构建入口、直接维护并入库（新增手工维护文件应先考虑能否进 `src/`，并在本节登记）：

- 数据表：`site/engine/core/libraries.js`、`site/engine/data/naturals.js`、`wonders.js`、`works.js`、`site/engine/city/city-libraries.js`；
- 第三方库切分段：`site/engine/app/assets/png-decoder-libs.js`（fflate/iobuffer/fast-png，尾部暴露 `globalThis.PngLibs`）、`site/engine/citygen/assets/city-site-libs.js`（polygon-clipping 等，尾部暴露全局）；
- 外壳与页面脚本：`site/app/site.js`、`engine-bridge.js`、`globe-shell.js`、`planet.js`、`site/engine/town/town-view.js`（内联多模块的打包产物，头部保留来源路径标注；当前没有构建命令重生成它，直接手工维护并入库——它是历史打包快照，改 `src/town/` 不会自动进入此文件，新增城图视图模块时注意双源漂移）、`site/engine/app/world-assets.js`（原始地图资源的独立 IndexedDB 存储）、`site/entry-init.js`（页面主题预设）、`site/engine/entry-init.js`（顶层页面跳转）；
- 照片墙：`site/engine/evidence/evidence.js`（IndexedDB 照片存储与导入，仍是手写 JS）；
- globe 页面脚本：`site/engine/globe/globe-magic.js`、`globe-sidebar.js`、`map-loading.js`；
- town 数据/预制模块：`civic-prefabs.js`、`fort-courts.js`、`hollow-city.js`、`natural-grounds.js`、`prefab-kit.js`、`region-biomes.js`、`region-landscape.js`、`region-naturals.js`、`region-texture.js`、`region-works.js`、`tree-ground.js`、`wonder-compounds.js`、`wonder-grounds.js`、`work-grounds.js`（均在 `site/engine/town/`）；
- 页面、样式与资源：全部 `.html`、`.css`、字体、图片、纹理与 `site/engine/data/earth/` 等静态资源。

## 分段源码约定

巨型文件在源目录的 `parts/<stem>/` 下按语句/节边界切段：`NN-body.ts` 是转 TS 后的片段（同一 TS 程序内段间 TS→TS 互引不加 `declare`；引用 `.part.js` 骨架形参或 `site/` 手工全局时按需加 `declare`）；`00-head` / `02-open` / `99-tail` 等 `.part.js` 是拼装骨架（IIFE 头尾、函数头尾），常驻手工维护、本身不是完整脚本。拼装脚本为 `scripts/build-sim-parts.cjs`、`build-society-parts.cjs`、`build-ui-parts.cjs`。与别的域同名的私有顶层名在转 TS 时已加域后缀改名（如 `*Sim`、`*SimCre`、`*Pol`、`*Soc`、`*Hyd`、`*Pl`、`*Wor`、`*Ren`、`*RenB`、`*Tl`、`*Main`、`*Studio`），不要改回。新拆段沿用同一配方并补拼装后等价/冒烟验证（见 `AGENTS.md` §4 与 `docs/change-runbooks.md`）。

## Rust/WASM

修改 Rust 后运行 `npm run build:wasm`（脚本 `scripts/build-wasm.cjs`：cargo release 构建 `wasm32-unknown-unknown` 并写入 `site/engine/app/terrain-analysis.wasm`，打印字节数与 sha256），再检查网页能加载 WASM 且加载失败时走 JS 兜底。CI 的 rust 任务做 `cargo check` + release 构建并校验产物非空。ABI 槽位表冻结在 `src/rust-kernel/kernel-abi.ts`（只追加、不重编号，并由 `scripts/verify-package.cjs` 守门），分工见 `docs/ts-rust-refactor.md`，历史迁移台账已归档至 `docs/history/ts-rust-refactor-log.md`。

## 构建相关 PR 的要求

- 只提交源码与文档改动；生成产物保持不入库状态（若误带入 `.gitignore` 外的新生成文件，先登记进 `.gitignore`）。
- PR 说明构建命令、类型检查与测试结果；拼装文件改动附运行时冒烟结果；改 Rust 附 JS/WASM 双路径对照结果。
- 不要把 `node_modules/`、临时目录、调试日志或本地 APK 提交到仓库。

## 模组加载与平台构建

| 源码 | 运行位置与用途 |
|---|---|
| `src/mod-archive.ts`、`src/mod-manifest.ts`、`src/mod-overlay.ts` | `site/engine/core/mod-*.js`，包读取、旧规则和代码计划，CLI 复用同一批产物 |
| `src/mod-compat-worker.ts`、`src/mod-compat.ts`、`src/mod-js-check.ts` | `scripts/build-ts.cjs` 打包成 `site/engine/core/mod-compat-worker.js`，游戏按需使用，CLI 复用同一文件 |
| `src/ui/mod-library.ts`、`src/ui/mod-launch.ts`、`src/ui/mod-manager.ts` | `site/engine/app/mod-*.js`，存储、准备启动和管理器 |
| `src/mod-runtime.ts` | `site/app/mod-runtime.js`，在显式入口之前装入 |
| `scripts/mod-catalog.cjs` | 生成 `site/mod-catalog.json`，网页资源变化后重算 |
| `site/app/mod-navigation.js` | 手写的页面导航、授权请求和返回原版逻辑 |
| `site/__mods/sw.js` | 手写并跟踪的 Service Worker，不经 TS 构建 |
| `android/prepare-mod-assets.cjs` | 由 Gradle 处理 APK 构建副本，保留 `assets/templates/` 与 `assets/site/mod-catalog.json` |
| `android/src/cn/planet/world/{MainActivity,ModFiles,ModTransfer}.java` | 原生页面切换、差分读取和拉取传输 |

脚本编译产物、生成目录与 APK 私有副本均不入库。开发约定见[模组加载架构](模组加载架构.md)。
