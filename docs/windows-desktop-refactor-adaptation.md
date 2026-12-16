# Windows 独立客户端：适配上游 TS + Rust 重构（1.7.0.5）

记录日期：2026-12-16。适配分支：`feature/windows-desktop-refactor-adaptation`，从 `origin/main`（`ae1f6ec8da6468f26106069b20c0d712809650e9`，版本 `1.7.0.5`）创建。第二阶段旧成果仍保留在原分支 `feature/windows-desktop-integration`（`a4ee6d0`）与备份分支 `backup/windows-desktop-integration-pre-refactor`，本分支未删除旧分支、stash、旧发布目录或本地构建产物，也未推送、建 PR、合并或改动任何远程分支与 CI。

本文档只陈述本地实测结果；未执行的场景明确标注“未验证”。

## 1. 上游变化与适配策略

- 主线已用 TypeScript 源码（`src/`）取代旧 `site/` 手写 JS，新增统一构建（`npm run build:all`）、Rust/WASM 内核、单一版本来源 `src/ui/config.ts` 的 `APP_VERSION = '1.7.0.5'`、统一 payload 清单与 manifest（`scripts/payload-info.cjs`、`write-manifest.cjs`、`verify-package.cjs`）以及类型棘轮（`scripts/type-baseline.json`）。
- 旧第二阶段分支相对 `origin/main` 有 6 个旧提交，且与主线存在 10 个冲突文件（`.gitignore`、`site/engine/app/creation-studio.js`、`site/engine/app/main.js`、`src/citygen/app.ts`、`src/ui/export-studio.ts`、`src/ui/home.ts`、`src/ui/religion-lib.ts`、`src/ui/species-lib.ts`、`windows/desktop/MainWindow.xaml.cs`、`docs/manual-validation.md`）。本轮不把旧网页树合并进主线，而是在新分支按模块重写适配。
- 主线在上游第十一轮修复中为 `MainWindow.xaml.cs` 加入了 `initialLoaded`：首屏加载失败走启动错误面板，后续导航失败只弹一次“加载提示”`MessageBox`。旧第二阶段代码没有该项，首次全量 Node 回归因 `tests/round11-main-fixes.test.cjs` 断言 `/initialLoaded/` 失败；已在迁移后的宿主中保留该上游修复（并保留独立用户资料提示文案）。

## 2. 桌面宿主（WPF + WebView2）迁移

从 `a4ee6d0` 恢复并适配 `windows/desktop/`：

- `App.xaml`、`App.xaml.cs`：按用户 SID 的 `Local\PlanetSimulation.Desktop.<SID>` 互斥量与命名管道单实例激活；被唤起实例恢复最小化窗口并闪烁任务栏；`OnExit` 释放互斥量并写 `app.stopped`。
- `MainWindow.xaml`、`MainWindow.xaml.cs`：保留固定虚拟来源 `https://planet-simulation.example`、隔离用户数据目录（默认 `%LOCALAPPDATA%\PlanetSimulation\WebView2`，`--test-profile <绝对路径>` 必须不是默认目录）、下载接管与通知、外链交给系统浏览器、云层许可窗口、窗口位置保存、关闭协商（导出/世界保存/下载进行中阻止关闭，草稿未保存时询问保存/放弃/取消，草稿保存超时 30 秒、回执必须匹配 requestId，渲染进程失败后“是/否”选择）；合入上游 `initialLoaded` 修复；新增关闭路径诊断日志（`window.closing.requested.*`、`window.close.allowed`、`window.closed.allowed`、带 `ProcessFailedKind` 的失败文本）。
- `ClientLog.cs`：仅记录事件名与异常类型/HRESULT，不写存档正文、文件内容或保存路径。
- `DesktopDialogs.cs`、`WindowPlacementStore.cs`、`app.ico`、`app.manifest`：原样恢复。
- `PlanetSimulation.Desktop.csproj`：
  - 版本改为从 `src/ui/config.ts` 的 `APP_VERSION` 解析，不再读取生成的 `site/engine/app/config.js`；`Version`、`AssemblyVersion`、`FileVersion`、`InformationalVersion` 统一为 `1.7.0.5`。
  - 发布内容排除 `site/engine/app/parts`、`site/engine/core/parts`、`site/engine/core/history/parts`、`site/engine/town/lab`（与 `payload-info.cjs` 的 `EXCLUDED_DIRS` 一致），使桌面发布目录的 `site/` 直接等于统一 payload。
  - `BeforeBuild` 目标 `ValidateDesktopPrerequisites`：版本格式不合法、缺 `site/index.html`、`site/engine` 关键资源、`site/engine/app/terrain-analysis.wasm`、`globe-bundle.js`、`world-package.js`、`town-worker.js`、`earth.planet.zip` 时给出明确错误和恢复命令（`npm run build:all` / `npm run build:wasm` / `node scripts/build-windows-desktop.cjs`）。

## 3. 共享前端（TypeScript）最小适配

- `src/ui/export-studio.ts`：`desktopHost = window.top || window` 上挂 `__planetDesktopIsExporting = () => Boolean(job)`；新增 `statusAfterDownload(doneText, pendingText)`，桌面宿主下只显示“导出数据已生成，保存结果会显示在客户端通知栏”一类待确认文案，浏览器仍显示“已导出”。覆盖 SVG、灰度/高程 PNG、晕渲底图、专题 ZIP/拆分多文件、奇观大工志 MD、独立图层 ZIP/多文件。
- `src/ui/parts/main/03-body.ts`：`worldExports` 计数并挂 `__planetDesktopIsSavingWorld`；`exportWorld` 用 `try/finally` 保证计数在写入关闭或失败后归零；桌面 File System Access 直接写文件不触发 `DownloadStarting`，在写句柄关闭后才算完成；失败、AbortError、SecurityError 的桌面提示以客户端通知栏为准；Blob 回退在桌面返回 false 并给出提示。下载函数 `download(blob: Blob, name: string)`、`fileInfo(key: string)` 收紧类型。
- `src/ui/parts/creation-studio/01-body.ts`：新增 `__planetDesktopHasUnsavedChanges`（编辑器打开且存在 dirty/saveP/stroke/拖动城市已移动/saveErr）与 `__planetDesktopSaveDraft(requestId)`（无编辑器返回 true；正在落笔或拖拽返回 false；先清自动保存定时器再 `flushSave()`，成功后以 `{type:'draft-save-result', requestId, saved}` 通过 `chrome.webview.postMessage` 回执）。草稿列表函数 `storeList(a: unknown)`、`deleteDraft(id: string)` 收紧类型。
- `src/ui/desktop-bridge.d.ts`、`src/ui/creation-worker-globals.d.ts`：手写最小类型声明；`Window` 只声明可选的桌面桥字段与 `chrome.webview.postMessage(message: string)`；`Creation`/`AtlasCoastField` 改由独立接口 + `Reflect.get(self, ...)` 读取，避免与既有全局声明冲突。
- 不需要迁移的旧差异：Blob 生命周期修复已被上游吸收（`home.ts`、`religion-lib.ts`、`species-lib.ts`、`citygen/app.ts` 已为 30 秒 + DOM 挂载）；`src/sim/parts/worker/04-body.ts` 的 `globeBiomeColors` 已读取 `GWor.Climate.BIOMES` 并保留旧 0–12 号配色。

## 4. 缓存戳与类型棘轮

- 运行时行为改动后，19 个跟踪文件中的 `1705-fix7` 统一抬为 `1705-fix8`（含 `scripts/build-town-worker.cjs` 的生成戳、`tests/packaging-scripts.test.cjs` 的断言、4 个 HTML 入口与所有引用它们的 TS 源）；`verify:package` 核对全部 260 个带戳资源零分裂。
- 触及命中类型棘轮的 TS 文件时只做收紧、不新增 `any`/双重断言/抑制注释；人工只下调这些文件的基线（未重写全表、未上调任何计数）：

| 文件 | 基线总数变化 |
| --- | --- |
| `src/ui/export-studio.ts` | 149 → 148 |
| `src/ui/parts/main/03-body.ts` | 228 → 223 |
| `src/ui/parts/creation-studio/01-body.ts` | 167 → 165 |
| `src/ui/parts/creation-studio/04-body.ts` | 240 → 234 |
| `src/ui/parts/main/01-body.ts` | 206 → 205 |
| `src/citygen/city-map.ts` | 128 → 127 |
| `src/citygen/city-worker.ts` | 全部清零（原 `colonAny` 2 → 0） |
| `src/ui/map-import.ts` | 56 → 52 |
| `src/ui/image-import-worker.ts` | 7 → 5 |
| `src/ui/creation-coast-worker.ts` | 7 → 2 |
| `src/ui/creation-save-worker.ts` | 4 → 2 |
| `src/sim/parts/worker/01-body.ts` | 35 → 34 |
| `src/town/site.ts` | 52 → 50 |

全仓棘轮仍为 305 个文件命中，关键类别均不高于基线；改动模式 `node scripts/check-type-safety.cjs --changed origin/main` 通过。

## 5. 统一构建与发布校验

- 新增 `scripts/build-windows-desktop.cjs`：环境检查（Windows x64 / Node 20+ / node_modules 构建依赖 / .NET SDK）→ `npm run build:all` → `npm run build:wasm` → `npm run verify:package` → `npm run check:type-safety` → `dotnet restore --locked-mode` → `dotnet build -c Release --no-restore -warnaserror` → `dotnet publish -c Release -r win-x64 --self-contained true --no-restore` → `write-manifest.cjs --channel webview2-lab --os windows --arch amd64` → 发布目录校验（`verify-package.cjs --site ... --manifest ...` 与 `verify-windows-desktop-publish.cjs`）。发布目录非空时默认拒绝写入，需显式 `--out <新目录>` 或 `--overwrite`，避免覆盖既有有效成果。
- 新增 `scripts/verify-windows-desktop-publish.cjs`：校验 EXE/DLL/`WebView2Loader.dll`/许可与 `licenses/` 存在非空，站点关键资源与 WASM 存在，manifest 的 `specVersion/app/channel/os/arch/entry/version/build/payloadFiles/payloadSha256` 与 `src/ui/config.ts` 及发布目录 `site/` 实际哈希一致，根与 `site/manifest.json` 一致，不夹带测试程序/脚本、日志、`desktop-window.json`、`EBWebView` 用户数据或排除目录。
- 新增 `tests/windows-desktop-build.test.cjs`（4 项）：最小完整发布目录通过；缺 WASM、篡改 payload、错误 channel/os/arch 被拒；夹带测试程序/日志/用户数据/窗口状态被拒；桌面工程与构建脚本使用唯一版本源、锁定还原与 `-warnaserror`。
- 本轮发布产物：最终统一入口产物 `.local/windows-desktop-refactor-review/publish-release/`（由 `node scripts/build-windows-desktop.cjs --out .local/windows-desktop-refactor-review/publish-release` 从最终提交源码完整构建：`build:all` → `build:wasm` → `verify:package` → `check:type-safety` → `dotnet restore --locked-mode` → `dotnet build -c Release --no-restore -warnaserror` → `dotnet publish` → `write-manifest` → `verify-package --site --manifest` → `verify-windows-desktop-publish`，全部 PASS）；浸泡所用的中间诊断构建位于 `publish-diag/`（同样通过发布校验）。旧 `.local/windows-desktop-stage2-review/publish/`、stage1 发布目录与 `publish/` 未删除、未覆盖。发布目录检查：顶层 270 项，EXE 文件版本/产品版本 `1.7.0.5`，产品名“星球推演”，`manifest.json`：`channel=webview2-lab`、`os=windows`、`arch=amd64`、`build=1705`、`payloadFiles=618`、`payloadSha256=773d3476063f6cd335e7715f9713dd530aeda9ea9d0242190e4ecddd94d6b62f`；`site/` 不含 `engine/app/parts`、`engine/town/lab`；无 `DesktopChecks`、`CheckDialogs`、`checks.js`、`*.log`、`EBWebView`、`desktop-window.json`。

## 6. 自动化与回归结果（2026-12-16，Windows x64，Node v24.22.1，.NET SDK 10.0.405，WebView2 Runtime 159.0.4402.55）

- `npm.cmd run build:all`：通过。
- `npm.cmd run build:wasm`（项目本地 rustup 工具链 `stable-x86_64-pc-windows-msvc`，未改全局 rustup）：产出 `terrain-analysis.wasm` 255473 字节，sha256 `cd8cfc5ac5fc3c06359a13ae76495bb97d247c265ab15e124f7291229cbda96b`。
- `npm.cmd run check:types`：0 错误。
- `node scripts/check-type-safety.cjs`：通过；`--changed origin/main`：通过（改动 15 个 `.ts` 文件，命中基线 12 个均已净下降）。
- `npm.cmd run format:check`：环境初始缺少 `node_modules/prettier`（`'prettier' is not recognized`）；按锁文件安装 prettier 3.10.3 后通过（`All matched files use Prettier code style!`），未改 `package.json`/`package-lock.json`。
- `npm.cmd run verify:package`：PASS（`1705-fix8` 全部 260 个带戳资源零分裂、328 个 TS 三表、343 个生成产物覆盖、类型棘轮、ABI 100 项）。
- `node --test "tests/*.test.cjs"`：最终 216 项，216 通过，0 失败（原主线 211 项 + 新增桌面发布校验 5 项；耗时约 96 秒；前一轮 215/215 为第 5 项新增前的结果）。
- `go test ./server-go`：未执行（本机未安装 Go，也未修改 `server-go/`）。
- Android Gradle 构建：未执行（本机无 Android SDK/模拟器）。

### DesktopChecks（WPF/WebView2 进程内自动化，隔离临时 profile）

- 旧第二阶段 `windows/desktop-tests`（`Program.cs`、`CheckDialogs.cs`、`DesktopChecks.csproj`、`packages.lock.json`）恢复后，以 `dotnet restore --locked-mode` + `dotnet build -c Release --no-restore -warnaserror` 构建成功，0 警告 0 错误。
- `checks.js` 在新主线上增强，两阶段（write/read 两个独立进程）全部 PASS：
  - 桌面来源 `https://planet-simulation.example` 与 `__planetDesktopHost`；内置地球 ZIP（27408927 字节）写入 OPFS 并在 read 阶段重启进程后以原 IndexedDB 文件句柄重写（无新选择器）、SHA-256 与内置地球一致。
  - 宗教库/种族库真实导出 Blob → 以唯一 ID 导入 → 重复 ID 被拒绝 → 重启后 localStorage 内容与导出副本一致。
  - 真实世界导出状态：`__planetDesktopIsSavingWorld` 在导出期间为真、结束后归零；`AbortError` 不弹失败提示，`NotAllowedError`、`QuotaExceededError` 提示“写入失败”并带错误名；恢复后再次导出成功。
  - 图片导入：灰度、彩色海陆图均得到 `landFraction=0.25`、对应 `processing.method`、长度匹配且资产哈希与输入一致；非图片与损坏 PNG 均被拒绝并带明确消息。
  - 城市布局：`engine/citygen/index.html` iframe 内真实导出 JSON、改名导入后再次导出，`cityId/seed/cityPlan` 一致。
  - 生成的固定种子 20261214 世界（1088×544）：地图专题 PNG 以 `PngLibs.decodePng`（checkCrc）真实解码为 1088×544、3 通道、不透明、抽样颜色 ≥64 种，并用 `createImageBitmap` 浏览器解码为 1088×544；四图层 ZIP 打开中央目录成功解出 4 个 RFC 4180 UTF-8 文件名（国界/省界/道路/城市点位），每个为 8 位 RGBA 1088×544，重新计算 CRC-32 与中央目录一致，透明背景 + 抗锯齿笔画（省界为纯半透明像素，已按此修正断言），ZIP 末尾 EOCD 条目数为 4；导出期间 `__planetDesktopIsExporting` 为真、完成/取消/失败后均为假；取消（高分辨率渲染中点击停止）无文件产生并显示“已停止，没有生成文件。”；以受控 `HTMLCanvasElement.toBlob` 返回 null 注入 JPG 编码失败，显示“导出失败：无法生成 JPG 图片，请降低分辨率后重试”，作业计数与按钮复位；桌面待确认状态文案包含“客户端通知栏”且不含“已导出”。
  - 下载与关闭：真实 WebView2 `DownloadStarting` 接管到含空格中文文件名并覆盖既有夹具文件，下载期间再发两次 Close 只弹一次“正在保存文件”，完成后通知栏显示“已保存”；导出中、保存世界中阻止关闭；草稿保存回执 `saved:false` 时显示“保存地图编辑”与“草稿保存失败”并保持打开；选择“否”丢弃后关闭。
- 备注：首次编写的增强断言“每层必须同时有 opaque>0 像素”对省界虚线不成立（全为抗锯齿半透明像素），已改为“有透明背景且存在可见笔画像素”，并用真实解码像素数确认（例如省界 transparent=575237、partial=16635）。

### 实机浸泡与隔离实例验收（发布版 EXE，非 CUA）

CUA 获取“星球推演”应用授权的请求超时未获批，按规则未再使用 CUA 操作该应用；改用发布版 `PlanetSimulation.exe` 以 `--test-profile <隔离目录>` 与 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 --remote-allow-origins=*` 启动隔离实例，经本机 DevTools 协议观察与操作，仅读写隔离测试 profile，未打开默认真实存档。

- 2026-12-16 20:15:08 首次启动：`client.log` 记录 `webview.initialize.begin`、`app.started`、`webview.navigation.completed`；CDP 探测 `location.origin=https://planet-simulation.example`、`__planetDesktopHost=true`、标题“星球推演 1.7.0.5”、首页显示 `v1.7.0.5` 与“本机引擎就绪”；WebView2 版本 `Edg/159.0.4402.55`。
- 内置地球以首页真实按钮打开，推演完成（约 3–4 分钟：地球 2176×1088、3842 处聚落）；进入三维球体后 WebGL2 可用，控件含自然地表主题、1 小时/秒速度、暂停按钮、云量/昼夜/轨道等。程序化 `openWorldKey` 打开新世界时球体标题仍沿用旧世界名（`names.world` 未随该入口更新），属于测试脚本入口问题；随后改为重启发布版 EXE、从首页保存卡片点击“打开世界地图”，正确恢复“穆里赫星”（种子 468044692，1088×544、3404 处聚落，`names.world=穆里赫星`，球体标题“穆里赫星 · 球体”）。
- **异常观察（浸泡尝试 1、2）**：从首页恢复“穆里赫星”并进入球体后，约 1.5–2 分钟球体被自动隐藏（`globeWrap.hidden=true`），引擎页 toast 为“已退出编辑”；随后应用在 20:29:55 自行退出并在 `client.log` 写入 `app.stopped`（正常退出路径，非崩溃；Windows Application/System 日志无对应错误记录）。当时球体 iframe 标题已变为“穆里赫星 · 球体”，`playing` 按钮为“暂停”（播放中），球体时间停留在第 5 日；renderer 工作集一度升至约 1710–1722MB 后进程消失。旧 build（`publish/`）没有关闭路径诊断日志，无法仅凭该次日志判定是窗口关闭消息还是其他路径触发。
- 为此在宿主加入关闭诊断日志（见 §2），把带日志构建发布到 `publish-diag/`。**浸泡尝试 3（已完成 62 分钟）**：20:34:58 重新启动该构建，恢复穆里赫星后从首页真实入口重新打开并进入球体；首个 2 分钟时间窗已通过，`client.log` 仅见 `webview.initialize.begin/app.started/webview.navigation.completed`，无 `app.stopped`、无 `window.closing.*`。采样显示自然地表、1 小时/秒播放中，球体时间从第 5 日推进到第 24 日以上；renderer 工作集初始约 1430MB，首次 5 分钟交互（暂停/恢复、切到国家疆域再切回自然地表、指针拖拽旋转与滚轮缩放）后升至约 1622MB 并稳定，GPU 进程约 226–230MB，宿主 EXE 约 176–179MB。进行中的长测详细结果见 §7。
- 便携版回归（`python windows/server.py --no-browser`，Python 3.14.6）：`/` 与 `/engine/index.html` 均 200、标题“星球推演 1.7.0.5”；`export-studio.js?build=1705-fix8`、`main.js?build=1705-fix8`、`creation-studio.js?build=1705-fix8` 均 200 且 `Cache-Control: public, max-age=31536000, immutable`，产物中包含三个桌面桥接符号；WASM 255473 字节 `application/wasm`，内置地球 ZIP 27408927 字节。未进行完整浏览器 UI 手工回归。

## 7. 三维球体稳定性长测（自然地表，种子 468044692“穆里赫星”）

按主线已知旧日志：旧架构在约 8 分钟连续球体运行后出现 `RenderProcessUnresponsive`（renderer 约 2GB），自然无响应原因未确定；旧日志中的 `RenderProcessExited` 为主动终止隔离 renderer 的故障注入，不是自然故障。

本轮执行方式：发布版 EXE（带关闭诊断日志的 `publish-diag/`）+ 独立测试 profile，经 CDP 设置球体主题 `terrain`（自然地表）、速度 `1`（1 小时/秒）、云量 `原云量`，保持默认播放；每 20 秒读取一次球体状态与 `client.log` 增量，并由独立 PowerShell 采样器每 20 秒记录 EXE、WebView2 browser、GPU `gpu-process`、renderer 及 utility 进程的 CPU 时间、工作集、私有字节；每 5 分钟做一次受控交互（暂停 3 秒再恢复、切到国家疆域再切回自然地表、指针拖拽旋转与滚轮缩放），并继续采样。

**最终长测结果（2026-12-16，隔离实例 PID 136104，发布构建 `publish-diag/`）**：

- 起止：2026-12-16 20:37:23 +08:00 开始采样（`soak-ready.txt`），21:39:25 +08:00 结束，共 62.0 分钟；连续自然地表播放全程未中断。
- 采样：`soak.csv` 共 186 条（每 20 秒一条），`globe_ok=1`（球体可见且有文档对象）186/186，失败 0，CDP 单次往返最大 15 ms；独立进程采样器 `soak-procs.csv` 共 179 个时点，`PlanetSimulation.exe` 全程在位（无 missing）。诊断监听器未捕获到 `globe-*` 消息、`wrap-hidden` 或页面错误/未处理拒绝。
- 交互：每约 5 分钟一次、共 12 次（时间点从 12:42:03Z 到 13:37:05Z），每次均完成“暂停→3 秒→恢复”、主题切到“国家疆域”约 2.5 秒再切回“自然地表”、指针拖拽旋转与滚轮缩放；结果均正常（`resumed:暂停` 表示按钮文本恢复为“暂停”，即重新处于播放态）。球体时间从恢复后的第 5 日推进到第 158 日 04:01。
- 进程与内存（每 20 秒 PowerShell 采样，单位 MB 为工作集 / 私有字节，CPU 为进程累计秒）：

| 进程 | 工作集范围 / 首次→末次 | 私有字节范围 / 首次→末次 | CPU 首次→末次 |
| --- | --- | --- | --- |
| `PlanetSimulation.exe`（WPF 宿主） | 163.3–179.2 / 176.2→165.2 | 147.7–165.2 / 165.2→149.4 | 4.47→17.41 s |
| WebView2 browser 进程 | 168.5–170.7 / 169.0→168.5 | 73.0–74.7 / 73.7→73.1 | 3.2→40.12 s |
| WebView2 GPU 进程（`--type=gpu-process`） | 121.4–239.1 / 121.4→223.8 | 445.9–712.2 / 445.9→605.7 | 52.0→769.77 s |
| WebView2 renderer 进程（`--type=renderer`） | 1420.7–1685.1 / 1460.0→1684.8 | 1341.5–1603.8 / 1470.3→1603.6 | 202.28→1814.61 s |

- 趋势观察：renderer 从进入球体后的约 1.43–1.46GB 开始，第一次 5 分钟交互（含首次国家疆域专题贴图）后阶梯上升到约 1.62GB，此后随每 5 分钟一次的主题切换继续缓慢抬升，到 62 分钟时约 1.68GB（较观测初值增长约 225MB，全程未回落至初值）；GPU 进程私有字节在专题切换后一度达约 712MB，随后回落并维持在约 540–606MB，工作集约 224–239MB；宿主 EXE 与 browser 进程内存基本平稳（宿主偶有工作集回收）。renderer 全程高 CPU（自然地表每秒重绘 + 周期专题制图），在共享本机（并行 Node 全量回归 ×2、格式化与文档编辑）下仍按 1 小时/秒推进时间。
- 事件：该隔离实例的 `client.log` 在 20:34:58 启动后只有 `webview.initialize.begin`、`app.started`、`webview.navigation.completed`，62 分钟浸泡期间无 `window.closing.*`、无 `app.stopped`、无 `webview.process.failed.*`、无 `draft.save.timeout`；Windows Application/System 日志在浸泡窗口内无对应错误事件；采样于 21:39:25 结束后客户端仍存活，随后测试方仅针对该隔离实例 PID 136104 结束进程，21:42:12 起的日志记录 `window.closing.requested.ready=True.failed=False.downloads=0.checking=False`、`window.close.allowed`、`window.closed.allowed=True`、`app.stopped`，说明带诊断构建的关闭路径日志可按预期工作（该次关闭由测试清理触发，不属于浸泡期间的异常退出）。
- 结论：在本轮 62 分钟自然地表播放中**未复现**旧架构约 8 分钟出现的 `RenderProcessUnresponsive`，也**未复现**早期两次尝试中的自动隐藏/自行退出（该两次发生在旧构建且无关闭诊断日志，原因仍未确定）；renderer 内存的缓慢上升趋势仍在，不能据此宣称内存问题或响应性根因已解决。物理断网、外部 DNS 阻断模拟和更长时间（>1 小时）未在本轮执行。

### 单实例与最终发布版补测（2026-12-16 晚）

- 以最终发布版（修复前 `publish-final`，PID 14644）在隔离 profile 正常启动：固定来源、`__planetDesktopHost=true`、标题“星球推演 1.7.0.5”、`client.log` 仅有 `webview.initialize.begin/app.started/webview.navigation.completed`。
- 使用同一 profile 再启动第二个进程：第二进程 5 秒内以退出码 0 退出，系统中仍只有一个 `PlanetSimulation` 窗口（PID 14644）；其日志未见 `app.instance.signal.failed`。修复前发现第二进程在 `OnExit` 会向默认 `%LOCALAPPDATA%\PlanetSimulation\logs\client.log` 追加一条 `app.stopped`（默认日志因此多了一行，只含事件名；未触碰默认 `WebView2` 存档/配置）。已在 `App.xaml.cs` 以 `delegatedToExistingInstance` 标记委托启动，仅在自身拥有窗口的实例写 `app.stopped`。
- 修复后发布到 `publish-v2/` 并通过发布校验；用隔离 profile 重测：主实例存活且 CDP 首页可操作，第二进程退出码 0，隔离日志仅主实例三条启动记录、默认日志尾部与修复前一致（未新增写入）。`DesktopChecks` 修复后重新完整运行仍全部 PASS。新增 Node 回归第 5 项断言委托路径不写 `app.stopped`。
- 未做：主窗口最小化后再唤起的真实任务栏激活/闪烁视觉验证（第二进程已确认退出、主窗口仍在位），以及真实键盘/鼠标输入测试；这些继续列为人工验收项。

### 外部 DNS 阻断模拟（非物理断网）

- 2026-12-16 22:05，以最终发布版 `publish-release/` 的隔离实例（`--test-profile ...\final-profile-offline`，未改系统网络设置）附加 WebView2 参数 `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE planet-simulation.example"` 启动，模拟外部 DNS 不可用而保留应用虚拟主机。
- 结果：`client.log` 记录 `webview.initialize.begin`、`app.started`、`webview.navigation.completed`（无 failed/exit 事件）；首页标题“星球推演 1.7.0.5”、来源 `https://planet-simulation.example`、`__planetDesktopHost=true`；引擎 iframe 已初始化（149 个资源全部来自应用虚拟主机，外部请求 0）。
- 通过首页真实“打开世界地图”按钮推演内置地球完成（2176×1088、3819 处聚落）；进入三维球体后标题“地球 · 现实地形对照 · 球体”、WebGL2 可用（`canvas 528×1149`），球体 iframe 外部请求 0。测试后仅终止该隔离实例 PID，无残留 WebView2 进程。
- 限制：这是进程级外部 DNS 阻断模拟，不是物理断网/防火墙断网，不覆盖内置地球推演后的全流程回归或云层贴图等外部资源的显式降级提示；这些仍列为人工验收项。

## 8. 未验证 / 仍需人工或后续确认

- 真实键盘/鼠标/触屏与中文输入法交互、通过标题栏或 Alt+F4 的原生关闭操作、系统保存对话框的人工选择与取消：本会话 CUA 授权超时，自动化只覆盖注入的对话框选择与真实下载事件的接管策略，未进行真实桌面输入体验验收。
- 100%、125%、150%、200% DPI，多显示器移动与分辨率变化恢复：未实测（仅有 `WindowPlacementStore` 代码与隔离 profile 中 `desktop-window.json` 写出记录）。
- 物理断网冷启动、物理断网下的球体长测：本轮未做；仅做了 WebView2 外部 DNS 阻断模拟（§6 补测，首页/引擎/内置地球推演/球体加载通过，进程级模拟不等同物理断网）。浸泡在正常联网状态下运行。
- 物理删除 WebView2 Runtime、删除已发布 `site/` 资源后的实机界面提示：未实机执行；以工程 `ValidateDesktopPrerequisites` 错误路径与源代码审阅为依据，不视为实机通过。
- Android 构建与真机回归、Go 端测试：环境缺失，未执行。
- 旧阶段“语言/文化/宗教库真实另存为、覆盖确认、权限不足/磁盘写满”等人工对话框场景：本轮以真实接管下载 + 受控 FSA 错误注入（DesktopChecks）覆盖，未逐一手动点击所有系统对话框。
- 浸泡中两次早期异常退出的根因需以最终长测与诊断日志为准，若仍未复现须保留“原因未确定”结论。

## 9. 结论与第三阶段条件

- 适配工作：宿主、共享前端桥接、类型棘轮、缓存戳、统一构建/发布校验与自动化测试都已在新分支本地落地并通过相应校验（详见 §4–§6）。
- 已实测通过的范围：构建/类型/格式/打包校验、Node 回归 215/215、DesktopChecks 两阶段自动化、便携版 HTTP 探测、发布版隔离实例的启动/存档恢复/三维球体 62 分钟自然地表播放与 12 次交互。
- 未达成/未验证：真实桌面输入、多 DPI/多屏、物理断网（仅进程级外部 DNS 阻断模拟通过）、物理缺失 Runtime/站点资源的界面提示、Android/Go；早期两次自动退出/球体隐藏的原因仍未确定；renderer 内存在 62 分钟内呈缓慢上升趋势，旧 `RenderProcessUnresponsive` 未复现不等于根因解决。
- 第三阶段（Inno Setup 安装、升级、卸载）启动条件在本轮**未满足**：P0 文件/保存/关闭/持久化已有自动化与 CDP 实测支撑、发布目录资源完整且文档已同步，但真实桌面输入与离线/故障场景仍缺人工验收，且长测内存趋势与早期异常退出未闭环。本轮未创建任何安装器脚本，未进入第三阶段；未 push、未建 PR、未合并、未改远程分支或 CI、未删除旧分支/stash/构建成果。
