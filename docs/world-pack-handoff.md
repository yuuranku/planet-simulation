# 世界数据包交接清单（替代 PR #30 的导出核心）

> 状态：核心编解码、Worker 打包/解包与免推演直装、导出工作室与主流程接线、自动化单测及 275.75 MB 真浏览器端到端实测均已完成。口径已经拍板：
> **格式底座以本套为准**，编解码核心归 `WorldSnapshot.serialize/deserialize` 唯一一份，
> 文件外壳（manifest + 分块）吸收 PR #30 的实测经验；**覆盖层全量进包**——
> 人物/标记/命名/嵌字/证据文档/照片缺任何一样，都会被用户当作导出缺陷。

## 已完成（本地构建、单测与真浏览器实测通过）

1. **快照与编解码核心**：
   - `src/sim/world-snapshot.ts`：抽出与存储无关的 `serialize/deserialize`（支持 `includeTerrain: true` 完整打包地形 `P` 及重摇/编辑附属字段），保留循环引用与对象同一性；修复未展开懒加载军事日志（`lazyHistory`）二次打包静默丢失问题，新增 `archiveStats` 支持未展开态精确估算体积；原有 `save/read` 行为不变。
   - `src/world-package.ts`：完整实现 `encodeFull/decodeFull` 与毫秒级文件头探测 `peekSchema(blob)`；支持清单（格式/引擎/规则/签名/世界元数据）、`state.json`、`assets/<hash>.bin` 原图资产、城图布局、`overlays.json` 与证据照片全量进包（保留 `photo.mime`），每块附带 SHA-256 与字节大小校验（坏块报路径）；已压缩分块使用 ZIP Store（`level: 0`）配合 `zipSync` 规避无嵌套 Worker 环境报错；`decodeFull` 使用零递归中央目录迭代解包器 `unpackFullPack` 彻底解决 Web Worker 解包 1,500+ 分块时 `fflate.Unzip.push` 递归爆栈问题。
2. **Worker 打包/解包与免推演直装**：
   - `src/sim/parts/worker/01-body.ts`、`03-body.ts`、`06-body.ts`：Worker 加载 `../app/world-package.js`，新增 `estimateWorldPack`、`exportWorldPack`、`decodeWorldPack`、`commitWorldPack`、`discardWorldPack` 5 条消息协议；通过 `hydrateWorldPack` 与 `rebindPlanetObject` 恢复函数与地理/历史绑定直接 `publishWorld` 点亮地图；后台本机快照写入推迟到首帧瓦片与覆盖层补算空闲后再异步落盘，避免抢占首帧出图。
3. **覆盖层全量收集、导入分流与导出工作室界面**：
   - `src/ui/world-repository.ts`：新增 `cityWorldIdForKey`、`listCityLayouts`、`putCityLayouts`，同步读写实时城图库与世界仓库。
   - `src/ui/parts/main/01-body.ts`、`03-body.ts`：全量收集世界配置、底图资产、城图布局、人物、标记、改名、嵌字、标签文档与照片（证据照片任一缺失即停导并列出缺失编号）；导入入口通过 `peekSchema` 自动分流 `.planet-pack.zip` 与旧 `.planet.zip` 配方包，两阶段原子装载（全部验签/校验/入库成功后再 `commitWorldPack`，任一步失败 `discardWorldPack` 不伤原世界）。
   - `src/ui/export-studio.ts`、`site/engine/app/export-studio.css`、`site/engine/index.html`、`site/app/site.js`、`site/app/engine-bridge.js`：导出工作室新增第 5 个 Tab「世界数据包（完整存档 · 免推演）」，展示内容明细、预计体积、≥50 MB 大包提醒、缺图红字阻断与版本绑定说明，实时回传导出进度；地图工具抽屉新增「完整数据包」直达入口。
4. **缓存戳、类型安全与自动化测试**：
   - 缓存戳全链路同步至 `1711r8`（含 `export-studio.css`、`engine-bridge.js`、`site.js`）；类型安全棘轮持续净下降（`colonAny 19185 → 19157`、`arrayAny 821 → 817`、`asAny 307 → 306`），`--changed origin/main`、`check:types` 与 `format:check` 均通过。
   - `tests/world-pack.test.cjs` 扩充至 **9 项**（全量往返含覆盖层/照片/原图/城图、`includeTerrain` 含 `P` 往返、懒加载军事日志未展开二次打包、篡改报块、无覆盖层包、引擎/规则版本拒绝、`peekSchema` 自动分流、3,000 分块零递归防爆栈回归），9/9 全部通过。
5. **真浏览器百兆大包全链路验证**：
   - Microsoft Edge `159.0.4402.72` 实测 `2720×1360` 大世界（327 国、1,487 省、4,121 聚落、88,790 场战役、5,556 支部队）：首次推演 `228.0 s`，导出 `275.75 MB`（1,917 个 SHA-256 分块）耗时 `60.5 s`，全新空白环境免推演导入耗时 `12.9 s`（提速约 18×）+ 首帧彩色出图 `2.2 s`，覆盖层/照片逐字节/城图/军事日志全部精确一致，未展开历史二次导出仍完整保留 `275.75 MB`，篡改分块与跨引擎版本均精准拒装且不伤原世界，旧 `.planet.zip` 配方包兼容正常。

## 决策与遗留说明

- **打包位置**：选定 **Worker 内打包/解包**（无需主线程重复加载 `world-snapshot.js`，也不必跨线程拷贝数百 MB 推演数组），仅由主线程轻量收集覆盖层、原图资产、城图布局与照片传给 Worker。
- **底座与 PR #30 对齐**：以本套为唯一核心（`WorldSnapshot.serialize/deserialize`），吸收 PR #30 的分块与限额经验；manifest 按 `schema: 'planet-world-pack'` 与 `format` 字段版本化，为后续演进留口。
- **版本绑定口径**：完整数据包明确绑定当前引擎版本与规则版本，跨版本时拒绝免推演直装并提示改用对应版本打开或使用 `.planet.zip` 配方包跨版本重演。
- **旧配方包兼容**：旧 `.planet.zip`（`FORMAT = 5` 配方包）保持只读兼容不动，与 `.planet-pack.zip` 共用导入入口自动分流。
- **CI 补充项**：本地验证环境未安装 Rust/Cargo，未本地重编 `site/engine/app/terrain-analysis.wasm`（本 PR 未改动 Rust 源码）；由 CI 环境完成 WASM 构建及全量 `verify:package` / WASM 对比测试终验。
