# 上游增量移植盘点（2026-12-15）

状态：**已全部移植完成（2026-12-15）**，验收证据见 `STATE.md` 子任务表「上游增量移植 U1–U7」行。

背景：重构分支与上游 `main` 的共同基点是 `6fde30b`（1.7.0.2）。此后上游合入 PR #4–#8 并发布 1.7.0.4，共 15 个提交、90 个文件、+3854/−1649 行；其中 37 个文件与重构分支两侧都改过。直接向 `main` 提 PR 是 82 提交、474 文件、26 万行 diff，无法逐行审。本盘点按移植单元列清：上游改了什么、重构分支现状、落点、难度。移植顺序建议：U4 → U1 → U6 → U2 → U5 → U7（U3 无需移植）。

## U1 PR #4：Linux/macOS 启动（ff4bcf4，3 文件，+20/−3）

- `windows/server.py`：`os.startfile` 改跨平台 `webbrowser.open`。重构分支**未包含**（还是 `os.startfile`）。
- `start.sh`：重构分支**没有**此文件。
- `README.md`：启动说明。
- 落点：直接port（U7 的 1.7.0.4 也改了 `windows/server.py` +4/−1，两次一起 port 到上游最终版）。
- 难度：低。

## U2 PR #5：测试基线修复（ecb1494，12 文件，+186/−78）

- `site/engine/core/military.js` +21 行：征兵供给回滚快照（不成战事时全数退回预扣供给）。
  重构分支的 `src/society/military.ts` **没有**这段（grep `rollback` 无）。
  落点：移植到 TS 对应征兵函数（搜索 `tick.food.foodAvailable` 定位）。
- 测试 7 文件（`tests/civilization-statehood/history-worker-transfer/life-vassal/military-release/ruler-culture-history/rulers-release/theocracy-trait` + 新增 `tests/military-fixture-terrain.cjs`）：重构分支**未包含**，这正是本地 22 个基线失败的来源。
  落点：整文件复制上游版本（加载路径都是 `site/engine/...` 构建输出，路径不变）。
- `.github/workflows/ci.yml`：删 `continue-on-error`。重构分支 ci.yml 仍有（第 84 行）。
- `docs/test-baseline.md`：上游更新版整体覆盖（重构分支有一份旧的）。
- 难度：中低。军事修复是唯一需要定位移植的代码块，其余是复制。移植后本地基线失败应清零或大幅减少，顺带把「对照失败名单」的临时办法退役。

## U3 PR #6：TS 统一构建（8826c53，22 文件，+2087/−1190）

- TS 源码（`src/town/institution-art.ts`、`institution-grounds.ts`、`src/map-layer-export.ts`、`src/viewport.ts`、`src/world-package.ts`）与重构分支**逐文件比对完全一致**（已实测 diff 为 0 行），无需移植。
- 其余都是构建接线与生成产物刷新：重构分支的 `build:ts` 覆盖面更大且已统一全域；唯一路线差异是上游的「漂移检查」步——重构分支故意去掉（生成物不入库、CI 先构建再测），保留重构做法。
- 难度：无（不移植）。

## U4 PR #7：Go 跨平台服务端（8247d61 + ba282dd 合并调整，5 文件，+338/−1）

- `server-go/main.go`（最终版 276 行）、`go.mod`、`.github/workflows/release.yml`：重构分支**完全没有**。
- 落点：整目录复制上游最终版（1.7.0.4 又改了 `server-go/main.go` +15/−?，取 `origin/main` 当前版本一次到位）。
- 难度：低（新文件，无冲突面）。

## U5 globe 群系配色修复（6a37424，2 文件，+57/−6）

- `site/engine/core/worker.js` +18/−5：保留旧版群系配色的逻辑。
  落点：移植到 `src/sim/parts/worker/` 中含群系配色的段（按上游 hunks 的上下文搜索定位）。
- `tests/globe-biome-palette.test.cjs`：新增测试，整文件复制（检查其加载清单与重构后的构建输出路径是否一致）。
- 难度：低–中（18 行定位移植）。

## U6 PR #8：Windows 桌面原型（392004c + ff5495d + ec38a68，14 文件，+504/−6）

- `windows/desktop/` 全套（App.xaml(.cs)、MainWindow.xaml(.cs)、csproj、global.json、README、WebView2 许可证、packages.lock.json）：新目录，整目录复制。
- `docs/windows-desktop-plan.md`、`docs/manual-validation.md`、`docs/release-checklist.md`：复制/覆盖。
- `.gitignore`、`ci.yml`、`release.yml` 的小增量：手工并入。
- 难度：低（新目录为主）。

## U7 1.7.0.4 修复版（1578343，42 文件，+731/−375）

分三类：

### 版本号（多为 ±2 行的生成文件）

- 落点：`src/ui/config.ts` 的 `APP_VERSION`（当前 `1.7.0.2`）、`site/engine/index.html`、`site/index.html`、`site/engine/citygen/index.html`、`site/engine/globe/globe.html`、`android/AndroidManifest.xml`、`android/build.gradle`、`android/README.md`。生成文件里的版本号随构建传播，不用逐个改。
- 难度：低。

### ui 实质修复（中–高难度）

上游在已拼装的 JS 上改，重构分支对应的是分段 TS（私有名已加后缀改名，如 `clampStudio`、`tlDollar`），移植要逐块对号：

| 上游文件 | 行数 | 落点 |
| --- | --- | --- |
| `site/engine/app/main.js` | +148 | `src/ui/parts/main/`（3 段） |
| `site/engine/app/creation-studio.js` | +122 | `src/ui/parts/creation-studio/`（6 段） |
| `site/engine/app/export-studio.js` | +115 | `src/ui/export-studio.ts`（整文件） |
| `site/engine/app/timeline.js` | +85 | `src/ui/parts/timeline/`（4 段） |
| `site/engine/app/map.js` | +51 | `src/ui/parts/map/`（3 段） |
| `site/engine/app/ruler-life.js` | +47 | `src/ui/ruler-life.ts`（整文件） |
| `site/engine/app/home.js` | +21 | `src/ui/home.ts`（整文件） |

整文件的基本是照搬 diff；分段的要先把上游 hunk 里的旧名映射到改名后的名字再落段。

### sim/society 实质修复（中难度）

| 上游文件 | 行数 | 落点 |
| --- | --- | --- |
| `site/engine/core/worker.js` | +33 | `src/sim/parts/worker/` 对应段 |
| `site/engine/core/history/polity.js` | +26 | `src/society/parts/polity/` 对应段 |
| `site/engine/core/creation.js` | +13 | `src/sim/parts/creation/` 对应段 |
| `site/engine/core/history/date.js` | +11 | `src/society/history/date.ts` |
| `site/engine/evidence/evidence.js` | +30 | 原文件（仍是 plain JS，未转 TS） |
| `site/app/site.js`、`engine-bridge.js` | +10/+2 | 原文件（仍是 plain JS） |
| `site/engine/index.html` | 244 行变更 | 原文件（静态页，脚本清单与重构一致：拼装后的同名运行文件） |
| `site/engine/town/town-worker.js` ±6 | — | 查明落点（头部脚本或 `src/town/worker-entry.ts`） |

## U9：1.7.0.5（eb18821）— 已完成

上游单提交 23 文件。行为移植：creation 橡皮擦改擦回海洋 + applyState 恢复 plateSeed；creation-studio 删擦除参照系/深灰底/tectonic 随机种子/leaveGlobe 调用；main 新增 leaveGlobe；home 1.7.0.5 更新说明。静态直通：entry-init 两份、neta-splash 三文件、site.js 入口戳。版本同步 1.7.0.5（config、server.py、android、两 index、README）。戳批次：config/main/worker/world-store/map = 1705-save1，其余改动文件 1705，WASM 保持 1704-wasm1。新增 tests/editor-eraser.test.cjs（适配先加载 noise-core）7/7，全量 144/144。

## 移植完成后的合并形态

全部移植完后，重构分支包含上游全部提交内容，向 `main` 提 PR 时可快进合入（diff 仍是 26 万行量级，但无冲突、无需逐行审，维护者看 STATE 证据包 + CI 即可）。或者长期保持 fork 为主线、上游停更。
