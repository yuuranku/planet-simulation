# STATE

TS + Rust 重构台账。子任务状态只有四种：未开始 / 进行中 / 完成附证据 / 放弃附理由。
设计全文在 `docs/ts-rust-refactor.md`，本文件只记进度和结构现状，不要复制设计内容。

## 子任务

| 子任务 | 状态 | 证据 / 备注 |
| --- | --- | --- |
| 地基：设计文档、ABI 冻结、build:wasm、CI 真构建 | 完成 | `docs/ts-rust-refactor.md`、`src/rust-kernel/kernel-abi.ts`、`scripts/build-wasm.cjs` 已落盘；本地实跑 `npm run build:wasm` 成功（cargo 1.98.0，产物 37,535 字节，sha256=f7e1a4cc…，六个导出名与 memory 均在产物中，试生成后已恢复仓库内原 wasm 保持零行为改动）；`npm run check:types` 通过；CI rust 任务增加同一 release 构建 |
| 三内核 JS 兜底 + provider 接口 + outlets 回调入 Rust | 完成 | `tests/wasm-kernel-fallback.test.cjs` 3/3：flood（掩码+旧回调两模式）、coast、terrain（含 fineLakes 两情形）兜底与真 WASM 逐值完全一致；Rust 新增 `flood_run_masked` 与槽位 6/7，hydro 三调用点改掩码整表传；worker 加载失败改绑兜底继续服务；creation-coast-worker 只加载一次。全量测试 39 过（基线 36+新增3）/22 挂，失败名单与改动前逐项相同（本分支基线旧账，合并后以 58/58 为准） |
| Noise CoastContext 显式化 | 进行中 | 内部封装完成：全部标量/注册表/六缓存收进 context 对象（`createCoastContext`/`withCoastContext`），旧 setter 写当前 context 行为不变，删除只写不读的 sLo/sHi；新旧 A/B 场景（setter 时序+六采样点+prepareCoastPatch+surveyedShore 回调）逐值一致，双 context 隔离与嵌套恢复有测试锁定。调用方迁移完成（render）：`Render.create` 每渲染器建一份 context，推演期默认上下文里的扭曲/地形绑定经新增只读查询口（coastWarpOf/terrainPolicyOf/surveyedShoreOf）快照回填，render/renderTerrainPatch/sampleElev 三入口进本上下文采样，旧标量重设改写本上下文不再互扰；新旧 A/B（两版海岸版本×sampleElev 六点+terrain 像素）逐值一致，两渲染器交错隔离有常驻测试锁定。worker 推演段未迁：生成函数跨 await，上下文会随消息交错串话，保留原重设模式（异步交错下显式上下文会串话，属已知约束非遗漏） |
| 样板簇 TS 迁移（core 纯函数小文件） | 完成 | `src/history/date.ts`、`src/life-text.ts` 已接入 `build:ts` 与 CI 漂移表；新旧两版 A/B 行为等价脚本全过（date 全函数多值域 + life-text 24 个事件分支 + biography 三路径逐字一致，过程中抓到并修正一处转录多加 `.toFixed`）；构建连跑两遍产物 md5 不变；`check:types` 通过。naming.js 不在本簇：它依赖 CultureLibrary 数据形状，留到世界数据契约轮 |
| kernels 层（rng / noise-core / grid） | 进行中 | 第一步完成：mulberry32/perm/simplex2/3/fbm3/ridged3/fbm2 抽到 `src/kernels/noise-core.ts` → `site/engine/core/noise-core.js`（G.NoiseCore），noise.js 改解构引用，worker importScripts 与引擎页脚本表已前置加载；A/B 逐值等价（种子序列+采样网格+海岸场景），快照测试锁定，life-vassal 加载清单同步。全量 56 过（基线 36+新增20）/22 挂，失败名单与基线相同。grid 层（planet 升降采样已在 Rust、climate blur 已在 Rust）与海岸上下文调用方迁移未做 |
| Rust 第一梯队（blur、升降采样、径流累积、town 四内核、timeline 两内核） | 完成 | 已完成：blur、planet 升降采样（三模式）、hydro 径流累积+流域、timeline 渐变层（均在 `grid.rs`/既有内核）；town 四项——astar/dijkstra（`path.rs`，带回调的湖岸调用留 JS）、buildCost（`cost.rs`，exp 与 magicCover 判定留 JS 整表）、terrainImageFine 预处理段（采样+两遍盒模糊进 Rust，约 470 行绘制分支与噪声留在 JS 读预计算数组）——JS 原实现全部留兜底，等价测试逐值全过（`tests/wasm-kernel-fallback.test.cjs`、`tests/town-*.test.cjs` 共 12 项）。timeline 的 buildPalettes 不搬：邻接图便宜、着色走 Render |
| Rust 第二梯队：Planet.erode 雨滴侵蚀 | 完成 | `erode.rs` 镜像 JS 循环（Float32 存储舍入、mulberry32 状态由 JS 喂入续流并写回，分段推进保住 32768 步进的进度回调）；黄金测试实测逐位等价——96×48 网格 2 万滴水同种子全格精确一致、locked 掩码保真、随机状态同步（`tests/erode-kernel.test.cjs` 3 项）。mulberry32 新增 getState/setState 口（序列不变）。海岸距离场第一块已完成：coastSD 两遍倒角 EDT 入 Rust（`sd.rs`，Float32 存储语义逐位镜像），JS 原实现留兜底，经 coastSurface 采样四种网格逐点精确一致（`tests/coast-sd-kernel.test.cjs` 3 项）；buildCoastDT 分块精确距离第二块已完成：种子+两遍 Felzenszwalb EDT 入 Rust（`dt.rs`，行缩放² 由 JS 预算传入避免 cos 1ulp 差异），经 coastSurface 密集采样（128×64 网格 5.7 万点）逐点精确一致，近岸覆盖断言保证分块路径真走过。shoreGrade/coastProx 第三块亦已完成并收口：prox.rs 一次算邻近场（两遍 3×3 均值）与岸边梯度，JS 缓存语义不变；coastT 的 tanh 表刻意留 JS（跨语言差 1 ulp 风险）。海岸距离组至此全套入 Rust 且逐位等价。Climate 主循环第一步已完成（拆分法改为段抽取而非整函数重写）：simulate 的水汽上游预计算与半拉格朗日迭代（44–130 步×4 季，最烫一段）抽成命名纯函数并入 Rust（`adv.rs`），JS 原体保留为 advectUpstreamJs/advectIterateJs 兜底；合成输入下 adv 八表、background、evap、rain 逐位一致。海岸热异常平流第二段已完成：纬向+经向两遍扫描抽成 coastalAdvectJs 并入 Rust（`cadv.rs`），逐行 westerly/keep 由 JS 预算 tanh/exp 传入，双 retro 下逐位一致。逐季温度场第三段已完成：季节温度循环抽成 temperatureSeasonJs（normalAdjustment 经回调复用，JS 路径不变），Rust 路径逐行常量与 upwindRidge 的 log1p 项由 JS 预算传入，四季双网格 T/seaBreeze/T0ann 逐位一致（途中黄金测试抓到 ridge 的 b[1]/b[2] 转录错一处并修正）。气压段已完成（用户拍板激进方案：剩余 exp/sin 段 Rust 直算、容差验收）：Pp 四项高斯入 Rust（`press.rs`），实测最大差为 0（12711 点全等），断言放宽到 1e-6 hPa 吸收跨平台语义差异。风场段已完成：三圈环流+梯度风+越赤道气流（sin/cos/tanh/exp 直算）入 Rust（`wind.rs`），双 retro 下 u/v/seaBreeze 实测最大差 0（断言 1e-9）。itczOf 核段已完成：逐经度 exp 加权平均入 Rust（`itcz.rs`），平滑+摆动尾段留 JS（itczTailJs），完整输出实测最大差 0。simulate 仅剩降水蒸发段与降水终算段；town blockDetail/audit 待输出契约固定 |
| town 按打包标记拆包 + layoutHash 验收 | 进行中 | 第一步完成：62 个标记片段切到 `src/town-worker-parts/*.part.js`，`npm run build:town-worker` 按序拼接，产物与原文件逐字节一致（md5 校验），CI 已含漂移项。片段仍共用一个 IIFE 作用域、不是独立模块；逐片段转真模块与 layoutHash 验收未做。town-lab 不单独迁移，见设计文档 |
| app 存储合并（5 个 IndexedDB 收成一个封装） | 完成 | `G.WorldStore.openDb(name, version, store, opts)` 统一打开/缓存/重试/版本变更关闭，库名与 store 不变；world-assets、main 文件句柄、创作草稿、evidence 照片四处改调用，world-store 自身 open 保留原错误语义。全仓 `indexedDB.open` 只剩 world-store 两处（init 与助手）、earth-cache 与 city-layout-store 各一处自管。全量 59 过（基线 36+新增23）/22 挂，失败名单与基线逐字相同；新增 `tests/world-store-open-db.test.cjs` 3 项锁定升级建库/缓存/失败重试/blocked 拒绝 |
| globe 收尾（死代码 globe-entry.js、map-loading 双副本）+ citygen 迁移 | 进行中 | 死副本已清：删 `src/globe/globe-entry.js`（引用不存在文件的死入口）、`src/globe/map-loading.js` 与 `src/globe/globe-sidebar.js`（无人引用的过期副本，site 版为超集且是 globe.html 实际加载者）；`build:globe` 对 entry 的打包不受影响（临时产物验证）。citygen TS 迁移未做；globe-bundle 漂移单独跟进 |

## 结构现状

- 运行时仍是经典脚本加 `G.*` 全局注册，加载顺序见各 HTML 与 `worker.js` 的 importScripts 清单。
- Rust 三个内核（flood/coast/terrain）已在岗但无 JS 兜底，WASM 加载失败会拒绝全部推演消息；兜底是第二子任务。
- 基线是 #4–#7 全部合并后的统一仓库：TS 构建与漂移检查（`build:ts` / `check:types`）已在，测试基线 58/58。
- `src/rust-kernel/kernel-abi.ts` 只定契约、无运行时输出；接入轮次再按既有挂接方式生成运行文件。
