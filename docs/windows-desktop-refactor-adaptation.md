# Windows 独立客户端：适配上游 TS + Rust 重构（1.7.11）

## 2026-12-17 追加整合 1.7.11

0b89e2d 合入 290131e，保留地图缩放瓦片加载优化、安卓默认横屏规范和桌面文件身份保护。主资源戳改为 1711，文件和程序集版本为 1.7.11.0。Windows 自包含包与 261 项 Node 测试通过。

隔离 Edge 两个标签页共享 IndexedDB 和 OPFS，同文件重新绑定可续写，不同目录同名替换被拒绝。用 1.7.0.5、1.7.10 和 1.7.11 发布脚本生成的测试 ZIP 均由新版本成功解码，草稿刷新后重开通过。样本仅覆盖合成数据，原生选择器与系统覆盖确认仍需单独核验。

## 第五轮文件关联与首页验收

按世界的历史关联键维护变更代数，版本化键与其旧版回退键共用失效范围。关联、删除和迁移尝试均推进对应键的代数。代数表达到上限时清空并推进失效下界，避免旧信任重新有效。跨页面仍通过句柄身份比较验证实际写入目标。首页使用文件信息中的名称和待确认状态，文件名以文本方式展示。

本轮只调整文件关联和展示，缓存戳为 1711-fix1。历史 125.13 分钟长测适用于 1711 发布包。第五轮实测与原生对话框限制见本轮交付报告。

## 2026-12-17 第四轮整合

桌面分支在 e154ed7 修复文件身份判断后，以双亲提交 1f54aa9 合入 e2d030c。沿用上游 1710 资源系列及移除首页闪屏的改动，保留主程序前加载的 world-file-export 模块。三段产品版本的 Windows 文件版本及程序集版本补零。菜单分享从准备世界记录起纳入导出忙碌保护。

同一会话内，只有同一引用或 isSameEntry 明确返回 true 且关联版本仍有效，才能复用写入授权。同名但无法核实的替换句柄必须另存为。关联版本仅在本页面有效，跨页面操作没有全局锁。每次保存固定本次读取的句柄，另一个页面重新绑定不会让在途写入改投新文件。

下文为 1.7.0.5 历史记录。旧包的长测结果只适用于当时的构建。

## 初次适配记录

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

- 运行时行为改动后，19 个跟踪文件中的 `1705-fix7` 统一抬为 `1705-fix9`（含 `scripts/build-town-worker.cjs` 的生成戳、`tests/packaging-scripts.test.cjs` 的断言、4 个 HTML 入口与所有引用它们的 TS 源）；`verify:package` 核对全部 260 个带戳资源零分裂。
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
- `npm.cmd run verify:package`：PASS（`1705-fix9` 全部 260 个带戳资源零分裂、328 个 TS 三表、343 个生成产物覆盖、类型棘轮、ABI 100 项）。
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
- 便携版回归（`python windows/server.py --no-browser`，Python 3.14.6）：`/` 与 `/engine/index.html` 均 200、标题“星球推演 1.7.0.5”；`export-studio.js?build=1705-fix9`、`main.js?build=1705-fix9`、`creation-studio.js?build=1705-fix9` 均 200 且 `Cache-Control: public, max-age=31536000, immutable`，产物中包含三个桌面桥接符号；WASM 255473 字节 `application/wasm`，内置地球 ZIP 27408927 字节。未进行完整浏览器 UI 手工回归。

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

## 10. 第二阶段专项缺陷修复（2026-12-17，`9305e39` 及后续文档提交）

本轮在保留旧分支、stash、既有发布与历史记录的前提下修复复审列出的五项缺陷并补测试。实现提交：`9305e39a8837ccb6488ffbc9ca49814e7d3fbf74`（`fix(desktop): coordinate world export and recover WebView2 failures`，分支 `feature/windows-desktop-refactor-adaptation`，未 push、未建 PR、未合并、未批准）。版本号、正式渠道、依赖、画质与保护设置均未改。缓存戳从 `1705-fix8` 统一抬到 `1705-fix9`；town 戳保持 `1705-town6`。

### 10.1 P0-01 世界文件导出协调与句柄关联失败语义

**根因**：旧 `src/ui/parts/main/03-body.ts` 的 `exportWorld(rec, mode, extra)` 直接 `await worldFile(rec, extra)`，而菜单“保存到世界文件”“另存为”“分享”传入的是 `saveWorld()` 返回的 Promise。旧实现里 `worldFile` 立即访问 `rec.builtin`、`rec.engineVersion`、`rec.state`，只拿到 Promise 对象而非真实记录：生成内容/名称/状态错误，或 Promise 尚在等待本机 IndexedDB/OPFS 写完时文件已开始写；存档失败也可能被绕过。旧 `files` 包装器对 `get/set/del/transfer` 普遍 `.catch(() => null)`：无法区分“没有关联”和“关联数据库失败”，`set` 失败仍 toast 宣称以后直接更新，`get` 失败会静默弹选择器甚至写旧文件，删除/人文转移/导入关联失败提示不准确。旧 `writeHandle` 权限拒绝只抛通用错误，`createWritable` 后写/关闭失败没有回收流。

**修复（`src/ui/world-file-export.ts`，426 行，独立 IIFE 注册 `window.WorldFileExport`；`03-body.ts` 接入）**：
- `createWorldExporter(deps)` 在入口同步 `worldExports++`，`finally` 递减，`isSaving()` 立即为真；`03-body.ts` 的 `__planetDesktopIsSavingWorld` 直接绑定 `exporter.isSaving()`（旧重复计数变量已移除）。
- Promise `source` 先 await；reject → 停止并 toast `世界存档准备失败：...已停止导出，未写入或生成世界文件`、返回 false；null/undefined 或 key/engineVersion/rulesVersion 不完整 → 不编码不写文件、返回 false；await 后 `lastSaveSucceeded() !== true` → 停止并 toast `世界存档未能保存…未写入或生成世界文件`。首页已经解析的 record 路径保持不要求 `_lastSaveSucceeded`。
- `createWorldFileLinks` 用 `oncomplete/onerror/onabort` 包装 IndexedDB 事务，对 `get/set/del/transfer` 返回可经 toast 展示的拒绝；保留版本键与 legacy 键兼容；优先调用 `WorldStore.moveFileHandle`，失败传播。
- `writeWorldFileHandle` 先 `queryPermission/requestPermission`；非 `granted` 抛 `NotAllowedError` 且不创建写入流；`createWritable → write → close`，写/关闭失败调用 `stream.abort()` 回收，abort 自身失败只 `console.warn` 并保留主错误。
- 导出次序：已有关联→直接写回成功（`已更新世界文件…`，返回 true）；关联读取失败→明确提示“本次不会自动写回旧文件，请重新选择保存位置”，继续显式 picker/回退下载；原位置写失败→提示重新选择，用户取消（AbortError）静默返回 false；picker 仅 `SecurityError/NotAllowedError` 回退宿主下载，其余提示失败；新文件写入成功但 `links.set` 失败→`本次已保存到「…」：文件内容已写入。但未能记住这个保存位置…下次保存需要重新选择位置。` 返回 **true**（文件确已写出，不宣称关联成功）；写文件失败→`世界文件写入失败：…。原世界存档仍保留。` 返回 false；桌面无 picker→宿主下载/系统保存对话框并 toast待通知栏确认、返回 false；普通浏览器回退下载并提示默认下载文件夹、返回 true；Android 保持原生下载钩子。
- `03-body.ts`：`fileInfo` 返回 `Promise<string>` 并传播 `files.get` 拒绝；`renderFileInfo` 失败隐藏关联名并 toast `读取已关联的世界文件信息失败：…`；首页列表/删除的 `files.del` 失败保留已删存档但 toast 需重选位置；人文提交 `files.transfer` 失败 toast“人文世界已保存，但未能转移旧文件位置关联…请重新选择保存位置。”；`01-body.ts` 的导入关联设置、创建迁移、重摇 `Studio.linkWorld/transfer` 分别捕获并给 `creationNotice` 提示“世界已保存到本机，但未能…保存位置关联”；`src/ui/home.ts` 的 `[data-fileinfo]` 读取失败显示“无法读取已关联的世界文件信息（保存时需要重新选择位置）”，`loadBuiltin` 去掉 `as any`。未改 `saveWorld` 原子语义或存档格式。

### 10.2 P1-01 citygen 桌面导出文案

**根因**：`src/citygen/app.ts` 的 `export-json` 在 `download()` 后立即写“完整布局数据已导出”成功文案；桌面宿主下载由原生系统保存对话框接管，用户取消/写入失败时页面仍显示已导出。`export-input`、`export-svg` 在 `download()` 前清空 status 而桌面完全没有待确认提示。

**修复**：`isDesktopHost()` 读 `window.__planetDesktopHost === true`（`interface Window` 显式声明）；`export-input` 在桌面显示“城市输入 JSON 已生成；请在系统保存对话框中确认，最终保存状态会显示在客户端通知栏。”，`export-json` 显示“完整布局数据已生成；请在系统保存对话框中确认，保存结果会显示在客户端通知栏。”，`export-svg` 显示“城市 SVG 已生成；请在系统保存对话框中确认，最终保存状态会显示在客户端通知栏。”；点击先清空旧 status；浏览器/Android 非桌面成功文案保持。`export-json` catch 改 `unknown` 收窄，`citygen/app.ts` 基线 `colonAny 39→38`。下载内容、文件名与 Android 钩子未改。

### 10.3 P1-02 发布校验漏检编译碎片

**根因**：`scripts/verify-windows-desktop-publish.cjs` 只对 `listPayloadFiles`（已按 `payload-info.cjs` 的 `isPayloadExcluded` 过滤掉四个排除目录）结果正则检查泄漏；`listed` 永远不含被排除项，实际 `site/` 树里夹带 `engine/app/parts`、`engine/core/parts`、`engine/core/history/parts`、`engine/town/lab` 时不会报错，未登记的额外文件或空文件也可混过。

**修复**：校验器引入 `isPayloadExcluded`，对 `walk(siteDir)` 得到的**实际 site 树**逐个检查：凡被统一 payload 规则排除（除根 manifest）即 fail；实际非排除文件排序后与 `listPayloadFiles` 严格逐项相等；payload 中任一 0 字节文件即 fail；保留原关键资源/WASM/根与站点 manifest/哈希检查。统一规则本身未改，.NET 自包含根目录运行库不在 `site/` 内不受误杀。

### 10.4 P2-01 csproj 恢复命令

`windows/desktop/PlanetSimulation.Desktop.csproj` 两处错误提示 `node scripts/windows-desktop-build.cjs` 更正为真实存在的一键构建脚本 `node scripts/build-windows-desktop.cjs`（网页资源缺失与 WASM 缺失两项）；其他前置检查不变，回归测试核对所有提及的恢复脚本存在。

### 10.5 P1-03 WebView2 进程异常恢复策略与接入

**根因**：旧 `OnProcessFailed` 对所有 `ProcessFailedKind` 一刀切置 `webViewProcessFailed=true` 并调用启动错误整页遮罩，不区分可自动重建的 GPU/Utility/Sandbox 等子进程退出、主框架 renderer 无响应（WebView2 会每隔数秒重复上报直到恢复）、renderer 退出与 browser 环境退出；没有先诊断后提示、没有去重/探针恢复，也用启动失败遮罩覆盖正在运行的应用。

**修复**：新增 `windows/desktop/ProcessHealth.cs`（纯 C#，无 WPF/WebView2 依赖）与 `windows/desktop-tests/ProcessHealthChecks.cs`（7 个策略场景，`--policy-only` 或默认 DesktopChecks 先运行）；`MainWindow.xaml` 增加原生底部 `ProcessNotice`（琥珀色提示条、Assertive live setting）和 `ProcessNoticeText`；`MainWindow.xaml.cs` 在真实 `webView.ProcessFailed += OnProcessFailed` 订阅映射所有 `CoreWebView2ProcessFailedKind` 与 `CoreWebView2ProcessFailedReason` 到策略枚举，按决策更新提示与日志。状态与动作：
- `Healthy → Unresponsive`：主框架 `RendererUnresponsive` 首次显示“网页暂时无响应…不会自动刷新…”原生提示条，启动 750ms tick 的探针计时器；重复事件只累加 `ConsecutiveUnresponsive`，不再触发 UI，诊断日志按 1,2,4,8… 采样；探针 `TryBeginProbe(now, 2000)` 仅在 Unresponsive、无在途探针、且距上次探针完成≥2 秒时发出，执行只读 `ExecuteScriptAsync("1")` 并以 2 秒 `WaitAsync` 等待；超时不取消或不重发，底层脚本任务真正结束后由 `ContinueWith` 经 `Dispatcher.BeginInvoke` 返回结果；仅匹配 token 的成功探针使状态回 `Healthy`、隐藏并清空提示、停止计时器并写 `webview.process.recovered.notice=True`。失败探针保持提示；迟到/重复完成不恢复。
- `RendererExited` → `PageUnavailable`：显示“当前页面的渲染进程已退出，本页无法继续使用…请关闭并重新启动…”；停止探针；不调用 `Reload`（避免丢失未提交编辑），后续无响应事件不降级覆盖，探针不可启动。
- `BrowserExited` → `EnvironmentUnavailable`：显示“网页运行环境已退出…请关闭并重新启动…”；后续事件/探针不再修改状态（迟到探针不能“复活”），初始化路径若已不可用直接返回。
- `GpuProcessExited / UtilityProcessExited / SandboxHelperProcessExited / PpapiPluginProcessExited / PpapiBrokerProcessExited / FrameRenderProcessExited / UnknownProcessExited`：仅诊断计数与日志，不改健康状态、不弹提示、不覆盖现有提示。
- 窗口关闭：`OnWindowClosing` 记录 `window.closing.requested.ready=…health=…downloads=…checking=…`；`Unresponsive/PageUnavailable/EnvironmentUnavailable` 阻止自动关闭并弹原生 Yes/No“无法确认编辑是否已保存”，No 保持窗口打开（稍后恢复可解除），Yes 才退出；异步关闭检查（草稿/保存探测）返回与异常路径都检查 `closed || PageProcessInterrupted`，关闭期间才升级的故障不沿用旧结果放行，异常记 `window.close.check.interrupted`；`OnClosed` 先 `MarkClosed()`/停计时器，使之后事件、迟到探针 completion 全部 no-op；`InitializeAsync` 在创建后/环境就绪后/注入脚本后分别复核 `closed` 与 `EnvironmentUnavailable`，导航失败分支在故障时不再弹启动错误覆盖。
- 权威语义核对：本地 WebView2 SDK `Microsoft.Web.WebView2.Core.xml`（1.0.4370.26，运行时 159.0.4402.55）说明 GPU/Utility/Sandbox 自动重建、无需应用恢复；主框架无响应会持续上报直到恢复；主框架 renderer 退出后 WebView2 会自动创建新 renderer 并导航到错误页、可用 `Reload` 恢复；browser 进程退出后 WebView 进入 Closed，应用必须重建 WebView。本轮按“不自动 Reload、提示用户关闭重启而不丢未提交编辑”的产品取舍处理 renderer 退出（未新增自刷）；注意自然 renderer 退出时引擎内部可能已被 WebView2 带到错误页（见 10.6 测试边界），原生提示会在其上方显示并保护关闭。

### 10.6 验证证据、修复前后与边界（状态用词：通过 / 部分通过 / 模拟验证通过 / 自然未复现 / 未验证）

- **自动化**：`npm.cmd run build:all` 通过（`build:ts done: 327 files`，新模块生成 `site/engine/app/world-file-export.js` 并被忽略）；`npm.cmd run build:wasm` 通过（`terrain-analysis.wasm` 255473 字节、sha256 `cd8cfc5ac5fc3c06359a13ae76495bb97d247c265ab15e124f7291229cbda96b`）；`npm.cmd run check:types` 0 错误；`node scripts/check-type-safety.cjs --changed origin/main` 通过（改动 18 个 `.ts`，命中基线 14 个均净下降或豁免）；全量 `npm.cmd run verify:package` 通过（`1705-fix9`、329 个 src TS 登记、344 个输出 ignore、类型棘轮均不高于基线、ABI 100 项）；`npm.cmd run format:check` 通过（守门脚本/测试范围）。
- **Node 回归**：`node --test "tests/*.test.cjs"` 最终 **229 项全部通过、0 失败、0 取消/跳过**（耗时约 90 秒）；较修复前 216 项增加 13 项：`tests/world-file-export.test.cjs` 10 项（esbuild 转译真实 `src/ui/world-file-export.ts` + 内存 fake IndexedDB/文件字典，覆盖 Promise 等待/无效记录/存档 reject 或 `lastSaveSucceeded=false` 不写文件、写入成功但关联失败仍成功且文案不承诺自动更新、`links.get` 失败不静默不写旧文件、write/close 失败 abort 回收且 abort 失败不覆盖主错误、AbortError 静默、权限拒绝不建流、links 错误传播与键兼容、桌面/浏览器回退下载文案）、`tests/windows-desktop-build.test.cjs` 追加 3 项（共 8 项；四目录与嵌套子目录碎片拒绝、实际树未登记文件/0 字节文件/根站点 manifest 不一致拒绝、csproj 恢复脚本存在且指向实际脚本）。
- **DesktopChecks 真实 WebView2 两阶段（最终清理后重建）**：无参 `DesktopChecks.exe` 退出码 **0**；先 `ProcessHealth policy checks PASS (7 cases)`；write/read 两独立子进程 WebView2 159.0.4402.55，`PASS desktop origin` 两次；citygen 真实 iframe 验证 `完整布局数据已生成；请在系统保存对话框中确认，保存结果会显示在客户端通知栏。`、input/SVG 待确认文案、JSON blob 可解析且导入改名往返保持 cityId/seed/cityPlan；write 阶段真实 WebView2 下载接管/覆盖、关闭拦截（“正在导出”“正在保存世界”“保存地图编辑, 草稿保存失败”）、放弃退出均保留；read 阶段经隐藏 `#menu.hidden=false` + 真实点击 `[data-act=export]`、`saveAs`、`share` 走真实产品 `exportWorld(savedPromise)`：立刻 `__planetDesktopIsSavingWorld()===true`、等待后真实 OPFS 句柄写出有效 ZIP（154362 字节 `PK` 头）、成功 toast；第二次普通保存复用记住的 IndexedDB 关联句柄（不调用 picker）；`saveAs` 与 `share` 各自弹出 picker 夹具句柄并写出有效 ZIP。**边界**：为避免系统保存对话框人工输入，仅在隔离 profile 的测试页面中注入 `showSaveFilePicker` 返回 OPFS 真实可写句柄，未自动点击或取消真实系统对话框；真实下载事件由原测试覆盖，直接写入路径为真实 OPFS + IndexedDB 句柄持久化。
- **WebView2 进程健康验证状态**：纯策略单测 **通过**（7 cases：重复无响应去重/采样、失败与超时探针保持提示、成功/迟到/重复 token、子进程只诊断、renderer 退出后无降级、browser 退出后无回退、关闭 no-op、reason/exitcode 变体）。真实 WebView2 + WPF 窗口集成检查（read 阶段 `CheckProcessHealthAsync`）**模拟验证通过**：通过仅 `InternalsVisibleTo("DesktopChecks")` 可见的 `InjectProcessFailureForChecks` 以真实策略/应用路径注入 `RendererUnresponsive` 两次（第二次不重复弹，原生 `ProcessNotice` 可见且文案为暂时无响应），由真实 750ms `DispatcherTimer` 调真实 WebView2 `ExecuteScriptAsync("1")` 只读探针恢复为 Healthy 并清空提示，日志 `webview.process.injected.RendererUnresponsive...episode.1/2` → `webview.process.recovered.notice=True`；随后注入 `RendererExited`（Crashed，1234）进入 PageUnavailable，页面位置/readyState/引擎标记前后未变（测试注入事件本身不触发真实崩溃导航，因此不能替代真实 crash 自动错误页），原生提示为页面已退出，`Window.Close()` 在 `No` 时保持打开且只弹“无法确认编辑是否已保存”，`Yes` 后正常退出并记 `window.closed.allowed=False` 后放行。**未覆盖**：GPU/Utility/Sandbox/Frame/PPAPI 事件到真实界面（仅策略单测）、BrowserExited 到界面/环境不可用关闭（仅策略单测）、真实磁盘写入 close/abort 与真实 `showSaveFilePicker` 的系统级失败/权限对话框、真实进程崩溃/恢复或自然 renderer 退出后的 WebView2 自动错误页。真实 WebView2 进程故障注入/自然复现 **未验证 / 自然未复现**；日志未被清空、晚期探针归宿未做真实故障的端到端物理注入，不虚报。
- **最终重建**：`node scripts/build-windows-desktop.cjs --out .local/windows-desktop-stage2-final-review/publish-final --skip-web --skip-wasm` 在刚完成的 `build:all`、`build:wasm`、`verify:package` 后复用已校验产物完成 publish/restamp 校验；`publish-final/` 顶层 EXE/DLL/许可/站点/manifest 全，`PlanetSimulation.exe` 与 `PlanetSimulation.dll` 文件版本 `1.7.0.5`，manifest `channel=webview2-lab/os=windows/arch=amd64/build=1705/payloadFiles=619/payloadSha256=b4aa5dcc623f35a8f36afdd2dee7fdf193e944edfb7daac6bde75bf87ea63dcf`，`verify-package` 与 `verify-windows-desktop-publish` 再次 PASS；实际 site 620 项（619 payload + manifest），无排除碎片、无空文件、无测试程序/脚本/日志/EBWebView/desktop-window.json。EXE SHA-256 `CBE2B2F288FF5C93AC545C1D07F72F64C84F77040BED6E2B92F97FF207A4D7AA`；manifest SHA-256 `AFF9F2FA91C30F637A7F788ED7ED8C99B63A8627F0C54577608C388879BB1ED6`。先前 `publish/` 与旧审查发布均保留未删；`publish-final/main.js` 含 `__planetDesktopIsSavingWorld = () => exporter.isSaving()` 清理后的桥接。
- **隔离启动与 CDP 冒烟**：`publish-final/PlanetSimulation.exe --test-profile %TEMP%\PlanetSimulation-Stage2-Final-20261217-014028`（PID 138116）以环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9445 --remote-allow-origins=* …"` 启动，标题“星球推演 1.7.0.5”、固定来源；通过首页真实“进入地图”按钮推演内置地球完成（2176×1088，“多尔塞特”，种子 265278529，`_lastSaveSucceeded=true`），点击球体工具后 WebGL 上下文为 `ANGLE (NVIDIA GeForce RTX 5090 D v2 (0x002B8C) Direct3D11 …)`，球体标题“地球 · 现实地形对照 · 球体”，主题下拉值 `terrain`/显示“自然地表”，速度 `1`/“1 小时/秒”，播放按钮“暂停”（`aria-pressed=true`），画布 744×1133 可见。此启动与推演是测试自动化真实应用路径，不触碰默认 profile。
- **球体进出循环（真实工具按钮）**：`globe-cycles.cjs` 对上述最终实例共 21 轮（`CYCLE_COUNT=21`，每轮真实点击 `[data-tool=globe]` 退出并再点击进入；退后校验 `globeWrap.hidden=true` 与主地图恢复，进入等待可见 WebGL canvas 与非加载态）；**21/21 通过、0 失败**，每轮耗时约 2033–2083ms（含 700ms 退出后等待 + 900ms 进入稳定 + 轮间 300ms），球体标题/画布 744×1133/WebGL 均恢复，长测并行采样期间未改变渲染器 PID。scripts/results：`.local/windows-desktop-stage2-final-review/globe-cycles.cjs`、`globe-cycles.jsonl`、`globe-cycles.log`、`globe-cycles-summary.json`。这是球体 iframe/工具的进出循环，**不是**进程退出重启循环。
- **进程级退出重启循环（真实最终 EXE，两轮记录）**：
  - 尝试 1（`process-cycles.cjs`，`process-cycles-run1-*.log/jsonl`，结果 13/21）：在长测独占运行期间首轮并发探针（PID 133172/106364）因单实例互斥量立即委托退出，不计成功。长测完成后以相同脚本串行运行 21 次，13 成功、8 失败；逐条原始记录显示失败均发生在首页已渲染（`title=星球推演 1.7.0.5`、`origin=https://planet-simulation.example`、`__planetDesktopHost=true`）之后，测试脚本立即读 `client.log`/引擎，在异步 `webview.navigation.completed`/`app.started` 落盘或 engine `ready` 前提前判失败并中止本轮（典型总耗时约 3.1s 或 46s 无 CDP 端口——后者多为上一轮中止后残留的旧 WebView2/同 profile 句柄尚未释放）；成功轮均为同一套应用流程完整通过。没有证据表明是产品崩溃或数据损坏；原始数据保留，不覆盖不挑拣。
  - 修正轮 2（`process-cycles2.cjs`，`process-cycles-run2.log/jsonl/summary.json`）：仅把对异步启动的 `app.started`/`webview.navigation.completed` 日志落盘、引擎 iframe 就绪的检查改为有界等待（每项最多 25s，每 250ms 查询），不改变应用；使用全新 `%TEMP%\PlanetSimulation-Stage2-Cycles2-1797451065628` 下 21 个独立 profile、21 个不同 PID；每次启动后验证首页标题/固定来源/宿主标志、引擎 `MapImport/WorldStore/Home` 就绪、隔离 `client.log` 的 `app.started` 与 `webview.navigation.completed`，随后只调用 `CloseMainWindow`（不杀进程），等待退出并验证 `window.closed.allowed=True`、`app.stopped` 与同 profile 的 `msedgewebview2.exe` 子进程残留数 **0**。结果：**21/21 通过、0 失败**，每轮端到端约 6.08–7.15s（均值 6.40s），21 个唯一 PID/profile，全部 `engineReady=true`、首页来源/标题正确、日志启动/恢复/正常退出标记完整、WebView2 残留 0。结论：进程级正常启动→就绪→正常关闭→无残留，21/21 通过；它不是“强制杀进程再恢复”的崩溃注入，正常关闭由 `CloseMainWindow` 触发。首轮竞态脚本保留作测试质量记录。

### 10.7 三维球体稳定性长测（最终 `publish-final` 隔离实例；已完成 125 分钟）

- **长测最终结果（完整 125 分钟计划，正常完成）**：以最终 `publish-final/PlanetSimulation.exe`（SHA-256 `CBE2B2F2…7A4D7AA`，PID 138116）于隔离 profile `C:\Users\ADMINI~1\AppData\Local\Temp\PlanetSimulation-Stage2-Final-20261217-014028` 运行球体自然地表；调度开始 `2026-12-16T17:45:01.264Z`（本地 `2026-12-17 01:45:01 +08:00`），正常结束 `2026-12-16T19:50:10.520Z`（本地 `03:50:10 +08:00`），总时长 **4509s = 125.15 分钟（≥120 分钟）**，实际采样窗口首条 `01:45:04.444` → 末条 `03:49:50.547`（`soak-analysis.json`，7486.1s）。`soak.csv` 共 **376 条样本 + 1 行表头 = 377 行，40 列全部行列数一致**；`visible`/`play_ok`/`playing`/`frame_ok`/`app_pid_matches` 均 376/376 true，`globe_hidden` 376/376 false，`theme=自然地表`、`speed=1`、`probe_error` 全空、`success_samples=376`；相邻采样间隔 p50 20.008s、最大 20.241s，最小 3.118s 为启动首条后紧接的轮询校准（之后均约 20s）。`failed_samples=0`、`cdp_errors=0`、`samples_visible=376`、`invisible=0`。全程 EXE PID 138116、browser PID 137448、renderer PID 127348、GPU PID 30776 未变，WebView2 相关子进程数恒 6（含 crashpad 等、按本轮 profile 过滤）。**自然 ProcessFailed/恢复、自动刷新、页面不可见、应用退出均未出现**（`client.log` 整个长测区间仅启动三行，无 `webview.process.failed.*`、无 `window.closing.*`、无 `app.stopped`，直到测试结束 03:51:55 手动 `CloseMainWindow` 才依次写 `window.closing.requested…health=Healthy…downloads=0`、`window.close.allowed`、`window.closed.allowed=True`、`app.stopped`，证明正常关闭路径；持续运行 125 分钟说明未自行崩溃，但不证明真实 WebView2 故障恢复已被自然复现）。
- **长测资源（单位 MB；工作集 WS/私有 private，CPU 为进程累计秒；首值→末值，范围与均值）**：

| 进程 | WS 首次→末次 / 范围 / 均值 | 私有 首次→末次 / 范围 / 均值 | CPU 首次→末次 |
| --- | --- | --- | --- |
| 进程 | WS 首次→末次 / 范围 / 均值 | 私有 首次→末次 / 范围 / 均值 | CPU 首次→末次 |
| --- | --- | --- | --- |
| `PlanetSimulation.exe` | 160.87→165.08 / 157.79–166.93 / 162.54 | — | 3.75→44.39 s |
| WebView2 browser（父进程直连） | 179.98→181.47 / 179.98–182.45 / 181.12 | 84.07→83.30 / 83.17–84.42 / 83.28 | 10.48→65.08 s |
| WebView2 GPU（`--type=gpu-process`） | 243.28→235.54 / 231.69–273.22 / 235.26 | 603.04→585.61 / 545.69–869.12 / 565.53 | 93.16→1611.94 s |
| WebView2 renderer（`--type=renderer`） | 2446.36→2358.41 / 2324.84–2452.33 / 2355.85 | 2368.27→2282.77 / 2246.64–2374.80 / 2280.64 | 364.22→2159.00 s |
| WebView2 browser（父进程直连） | 179.98→181.47 / 179.98–182.45 / 181.12 | 84.07→83.30 / 83.17–84.42 / 83.28 | 10.48→65.08 s |
| WebView2 GPU（`--type=gpu-process`） | 243.28→235.54 / 231.69–273.22 / 235.26 | 603.04→585.61 / 545.69–869.12 / 565.53 | 93.16→1611.94 s |

  - 实测 renderer 在进入球体后的最初样本 WS 2446.36MB（私有 2368.27MB），约前 10 分钟后回落到 2350–2359MB 区间并维持至末条（峰值 2452.33MB 出现在首段）；10 分钟间隔点 WS：0′2446.36、10′2350.65、20′2349.86、30′2352.75、40′2358.25、50′2358.78、60′2358.65、70′2357.13、80′2356.83、90′2356.86、100′2356.78、110′2356.53、120′2357.66、末条 2358.41MB；**末值比首次低约 88MB，未出现旧 62 分钟基准中“从约 1.43GB 阶梯升到约 1.68GB 不回落”的持续单调上涨**（本轮起始已是约 2.45GB 较高的稳态，不能据此说内存低或根因解决）。GPU WS 稳定约 234–236MB（峰值 273.22MB），私有在 545–869MB 间随专题/重绘起伏后末值 585.61MB；browser、宿主平稳；renderer CPU 全程按 1 小时/秒推进（末时钟第 312 日 13:43，末条 `playing=true`），未发生卡死/白屏。**长测期间未做每 5 分钟主题切换/指针拖拽交互**（仅只读采样，另有独立 21 次球体进出工具切换，见 10.6），因此不能与旧带交互长测逐项等价；旧 62 分钟仍只作修复前基准。CDP 每轮状态查询往返（含等待只读采样）约 2.15–3.06s，均值约 2.58s，属采样方法而非纯消息延迟。
- 采样脚本 `.local/windows-desktop-stage2-final-review/soak.cjs`、`analyze-soak.cjs`，原始数据 `soak.csv`、`soak-summary.json`、`soak-progress.json`、`soak.log`、`soak-done.txt`、`soak-analysis.json`；所有数据系真实采样，未编辑伪造；采样只读，不强制故障/不干预页面状态。结论：**计划 ≥120 分钟（实际 125.15 分钟）最终实例稳定性采样通过（376/376 有效样本、0 自然故障/0 响应性丢失观测）**；真实 WebView2 崩溃/无响应恢复仍未自然复现，内存根因未定位，故不宣称此类故障风险已消除。
- 采样 CSV 表头 40 列（`iso,epoch_ms,exe_pid,exe_cpu_s,exe_ws_mb,browser_pid,browser_cpu_s,browser_ws_mb,browser_private_mb,renderer_pid,renderer_cpu_s,renderer_ws_mb,renderer_private_mb,gpu_pid,gpu_cpu_s,gpu_ws_mb,gpu_private_mb,utility_pid,utility_cpu_s,utility_ws_mb,util_other_count,webview_proc_count,visible,title,app_pid_matches,play_ok,playing,theme,speed,globe_hidden,globe_webgl,globe_title,globe_body,frame_label,frame_ok,cdp_ms,probe_error,client_log_start,client_log_end,invisible_count`），数据写入 `.local/windows-desktop-stage2-final-review/soak.csv`、`.local/.../soak-summary.json`、`.local/.../soak-progress.json`、`.local/.../soak.log`；采样脚本 `.local/.../soak.cjs`、`ps-snap.ps1`、`ps-win.ps1`、`cdp.cjs`。旧脚本表头错位与 GPU 正则漏采问题已在本轮重写避免；采样时逐行 40 列校验；GPU 角色按 WebView2 命令行 `--type=gpu-process` 与该 profile 的父浏览器进程关系精确归类，不依赖已失效的 `--type=gpu`。

### 10.8 未验证 / 剩余风险

- 真实桌面键盘/鼠标/中文输入法、人工操作系统保存对话框、真实取消/权限拒绝/磁盘写满/配额失败对话框：CUA 仍超时，仅自动化注入/OPFS/Node 策略覆盖，未人工验收。
- 真实 WebView2 `ProcessFailed` 自然事件（GPU/Utility/Sandbox/Frame 子进程崩溃、renderer 崩溃/无响应、browser 退出）未自然复现；注入事件不能替代自然故障。真实 renderer 退出时 WebView2 会自动导航到错误页（SDK 语义），本轮未真实验证该自动错误页与原生 ProcessNotice 的叠加显示。无自动 Reload/重启是产品取舍，避免丢编辑，但用户需要手动关闭重启。
- 文件句柄迁移（`moveFileHandle`）失败时的回滚语义沿用旧存储实现；本轮保证错误不再被吞，但不新增事务补偿。真实文件系统权限/配额与系统级保存对话框失败场景未覆盖。
- 进程级退出重启：正常启动→就绪→`CloseMainWindow` 正常退出循环第二轮 21/21 通过（首轮测试轮询竞态失败记录保留，见 §10.6）；球体 iframe 进出循环 21/21 通过，两者不同。强制杀进程或真实 WebView2 进程故障未做自然复现。
- 其余工程边界延续 §8：多 DPI/多屏、物理断网冷启动、物理缺失 Runtime/资源提示、Android/Go 回归、安装器/升级/卸载（未进入第三阶段）。最终发布为自包含目录，运行依赖系统 WebView2 Evergreen Runtime。

## 11. 第二阶段第三轮热修（2026-12-17，`1705-fix10`，P0-02 / P1-04 / P2-02）

本节仅记录本轮新执行的结果；§6–§10 的历史测试与 125.15 分钟长测保持原文，不冒充本轮重跑。分支仍为 `feature/windows-desktop-refactor-adaptation`，版本 `1.7.0.5`、渠道 `webview2-lab` 未变；本轮只做本地提交，未 push、建 PR、合并、批准、签名、安装器、自动更新或正式 Release。

### 11.1 修复摘要与源码位置

- **P0-02（最高优先，旧目标误写回）**：`src/ui/world-file-export.ts` 在导出器内维护串行队列与同步忙碌计数；把 IndexedDB 旧关联仅当作“曾关联”，不跨页面会话直接信任。新关联/明确确认后的目标只记在当前页面会话，代数由 `WorldFileLinks.revision()` 提供（set/del/transfer 入口即使随后失败也推进）；外部改绑、删除尝试、重建页面后须重新确认或重选；写失败撤销该目标信任；新目标 set 期间若关联代数被外部改动则不记忆旧目标。set 失败尽力删除旧关联且不再静默吞错，但仍如实报告文件内容已写入新目标。只有确认返回 `true` 才写旧目标；取消/异常/关联变化或缺少确认能力均不自动写旧文件。`src/ui/parts/main/03-body.ts` 的 `confirmTarget` 接入真实 `window.confirm`，`fileInfo`/首页提示反映“保存时确认是否更新”，导入、另存、创作、重命名与删除关联失败的提示与真实状态一致。
- **P1-04（最终下载名重复后缀）**：同一导出模块新增并导出 `worldArchiveFilename`，文件选择器建议名与下载回退 UI 共用它，只追加一次精确的 `.planet.zip`；空/空白/非字符串名回退为 `世界`。`03-body.ts` 的 `downloadArchive` 直接把规范化后的名字交给真实 `a.download`，不再二次追加。单元回归从生成产物提取真实主线程封装并用真实锚点路径核对；Android 无 toast、桌面待系统确认语义保留。
- **P2-02（保存失败提示不可执行）**：`03-body.ts` 的 `storeSaved`/`saveEarth` 失败提示、`01-body.ts` 的 `savePeople` 与 `rollToast` 失败分支均改为保留当前窗口、检查磁盘空间/权限后重试、恢复前暂不能导出世界文件；移除保存失败时无法执行的“另存为/导出”建议，不吞错、不改变 `_lastSaveSucceeded` 的真值状态机。`cacheWarning` 属缓存层提示，保持原样；`person.ts` 的两个 catch 仍透传主流程错误。引擎/Save/SaveAs 仍等待真实记录和保存结果，保留原 P0-01 守卫。
- 同步把 `1705-fix9 → 1705-fix10`，仅涉本轮运行时改动与打包戳测试夹具；`1705-town6`/`1705-globe5` 等其他域戳未动。为使抬戳触及的命中基线的 TS 文件满足类型棘轮，仅在这些文件做局部无 any 补类型/清理，不新增任何 `any` 或抑制注释；`scripts/type-baseline.json` 只下调本轮触及文件，命中文件 305→303，`colonAny 19618→19600`、`arrayAny 833→831`、`asAny 323→316`，其余类别不变。

### 11.2 本轮真实执行的验证

| 检查 | 结果 | 本轮证据 |
| --- | --- | --- |
| `npm.cmd run build:all` | 通过 | `.local/windows-desktop-stage2-hotfix-review/logs/build-all-final.log`，`build:ts done: 327 files`，全量拼装 exit 0 |
| `npm.cmd run build:wasm` | 通过 | `logs/build-wasm-final.log` exit 0（本地隔离 rustup-home 的工具链，Release 缓存命中）；`terrain-analysis.wasm` 255473 字节，SHA-256 `cd8cfc5ac5fc3c06359a13ae76495bb97d247c265ab15e124f7291229cbda96b`，与旧发布相同，未改 Rust 源 |
| `npm.cmd run check:types` | 通过 | `logs/check-types-final.log` exit 0 |
| `node scripts/check-type-safety.cjs` | 通过 | `logs/check-type-safety-final.log`；修完仅抬戳文件的类型缺口后，改动模式 `--changed afdf0d3` 通过：改动 15 个 `.ts`，命中基线 11 个均已净下降 |
| `npm.cmd run format:check` | 通过 | `logs/format-check-final.log`；三个新测试单独 Prettier（`logs/format-new-tests.log`），未全仓格式化 |
| `npm.cmd run verify:package` | 通过 | `logs/verify-package-final.log`，含缓存戳全链路、三表守门（329 个 TS 登记、344 个生成文件忽略）、源守门 973 个跟踪文件、类型棘轮与 100 个 Rust 导出 ABI 绑定 |
| 全量 Node `node --test "tests/*.test.cjs"` | 通过 | `logs/node-full-final.log`：246 tests / 246 pass / 0 fail，耗时约 96.47 s，exit 0（历史 229/229 不是本次结果） |
| 原 repro 只读指向新发布 | 通过 | `logs/repro-old-script-on-new-publish.log`：`{ staleTargetWritten: false, incorrectDownloadName: false }`，exit 0；原脚本 SHA-256 `B50057B24F99965976B30230CCF1AE6C0955098BC4B9FC948B783063F1D2F27E`，执行前后哈希一致；脚本未改。输出中第一条成功 toast 如实说明 B 已写入但关联未记住，第二条显示 A 的确认函数缺失而不写回 |
| 隔离新发布包 | 通过 | `node scripts/build-windows-desktop.cjs --out .local/windows-desktop-stage2-hotfix-review/publish-final --skip-web --skip-wasm --configuration Release`，`logs/build-desktop-publish.log` exit 0，`verify-windows-desktop-publish: PASS`；619 payload 文件，payloadSha256 `8f912fb1be79dbda125fc80ce39283de2c8c1ed90769e402a2c76cfdb79672c4`；manifest `version=1.7.0.5 build=1705 channel=webview2-lab os=windows arch=amd64` 未变；EXE 169472 字节 SHA-256 `CBE2B2F288FF5C93AC545C1D07F72F64C84F77040BED6E2B92F97FF207A4D7AA` 与本轮只改站点的预期一致；DLL 80384 字节 SHA-256 `8628BA910D88292ACF5921F3E304F7E8CF821B6A6713F1CED3F60646C9C66FA2`；manifest SHA-256 `A0CB28823FDF70EE14888B465E4FBC3C1D0C648EB49CBAEA0AAECA8602C5312D` |
| 重建并运行 `DesktopChecks` | 通过（自动化、注入边界） | Release `-warnaserror` 构建 0 警告 0 错误（`logs/desktopchecks-build-final.log`，exit 0）；输出目录 `checks.js` 与源哈希一致 `AAFC1421EE1AC9729D1D500997CC8C879F1AB9CB97139A086FE3EE4A866985B9`；`logs/desktopchecks-final.stdout.log` + `.stderr.log` exit 0，总耗时 115.24 s；write/read 是两个独立子进程，WebView2 `159.0.4402.55`，`ProcessHealth policy checks PASS (7 cases)`；隔离 profile `C:\Users\Administrator\AppData\Local\Temp\PlanetSimulation-Checks-u0xbxv4d.vq5`；运行前无自己的 `PlanetSimulation`/`DesktopChecks` 进程，结束后退出；stderr 仅 libpng iCCP 警告与 PowerShell 包装提示。 |

### 11.3 本轮新增回归、修复前对照与证据边界

- `tests/world-file-export-safety.test.cjs`（P0-02，9 tests，esbuild 编译真实 TS IIFE + 真实 links 封装 + 持久内存 IndexedDB 替身，无真实用户文件）：修复后全部通过，覆盖同会话 set 失败/删除失败/删除接口缺失、页面重建与版本键失效、拒绝/确认/重复保存不再询问、取消另存/写入或关闭失败不误报、改绑 B 后只写 B 与外部改动失效、慢导出串行、异常后忙碌解除、旧目标写失败撤销信任、关联代数在 set 期间被外部改动时不沿用确认。修复前最终夹具（`logs/pre-fix-p0-02-v2.log`，旧 TS 快照、退出 1、7 tests 中 1 pass / 6 fail）：前两项旧真实写入 A（未确认自动写回）；其余四项为旧实现缺少确认接线/能力断言，最后一异常安全项旧实现已通过，不能概括成“旧实现全失败”。
- `tests/world-download-name.test.cjs`（P1-04，5 tests，加载当前生成的 main.js/world-file-export.js）：修复后全部通过。旧发布对照 `logs/pre-fix-p1-04-old-release.log`（旧发布 main.js/world-file-export.js 与旧 TS，exit 1，5 tests 中 2 pass / 3 fail）：真实锚点重复后缀实际 `验收星.planet.zip.planet.zip`、Android/回退同样重复、旧发布没有共享 `worldArchiveFilename`；正常选择器与 P0-01 守卫旧版已通过，不夸大为全部失败。
- `tests/save-failure-guidance.test.cjs`（P2-02，3 tests）：从当前生成 main.js 提取真实保存失败/toast 路径，检查抛配额错误时保留窗口/重试/不导出，不出现不可执行的导出/另存为建议；检查普通世界与地球存档失败均置 `_lastSaveSucceeded=false`、恢复置 true；源码静态核对各处失败提示与未误伤 `cacheWarning`、守卫仍存在。P2 原始问题来自二次复审静态指出，**未保留 P2 专属修复前运行日志**；不伪装已对旧实现跑过新测试。
- 定向套件 `logs/unit-twelfth.log`：上述新测试加旧 `world-file-export`（10）与 `reroll-save-failure`（3）共 30 tests / 30 pass；最终全量 246/246 为权威全量结果。`checks.js` 仅改测试；期间旧测试夹具的错误（把首次重开导出留在无确认状态、把 P1 块误放入错误分支等）均由本轮调试发现并修正，未通过删断言或跳过测试规避；中间失败日志保留不当作最终结果。
- **DesktopChecks 本轮新增断言**：read 阶段首次重开时跨进程信任失效——注入拒绝确认，旧 OPFS 内容仍为 `fixture`、只询问一次、toast 为取消更新且未写入；再注入明确确认 `true`，OPFS 真实恢复期望字节、未调用选择器且同会话第二次保存不重复询问；随后在删除隔离 profile 夹具后无选择器回退桌面导出，capture 拦截真实锚点并抓取 Blob，`a.download` 为 `地球 · 现实地形对照.planet.zip`；写阶段末真实普通世界名 `验收星` 无选择器回退，`a.download` 为 `验收星.planet.zip`（154365 字节）且 toast 待系统确认；检查结束恢复确认函数与原点击。**这些确认框、选择器和权限边界是在一次性测试 profile/JS 测试边界注入的，不等价于用户点击真实的系统原生 WebView2 confirm/SaveFileDialog，也未人工检查下载文件落盘。**
- **未验证/未执行**：真实原生系统保存对话框、真实系统覆盖确认/取消的键鼠人工验收；磁盘满/配额失败的真实系统故障；真实用户数据目录与真实存档的操作；CUA 原生交互未重放；本轮未重跑两小时长测（前端热修无内存/进程策略改动，旧 125.15 分钟/376 有效样本/0 自然故障仅作为历史证据）。未改 Rust 源；未推送、建 PR、合并、批准、签发 Release、签名/安装器/自动更新。所有日志与隔离发布在 ignored `.local/windows-desktop-stage2-hotfix-review/`，不进提交；原旧发布目录和原旧 repro 保持只读。

### 11.4 回滚策略

- 运行时代码回滚：按 Conventional Commits 逐项 `git revert` 对应修复/测试/文档提交即可回到 `afdf0d3` 行为；不要回滚旧发布或旧 repro 目录，不重写历史、不推送。回滚后必须重跑构建、戳一致性校验与回归；本轮新测试在旧语义上会按上节预期失败，不能当作通过基线。
- 数据兼容：未改版本号、存档格式、IndexedDB store 名/版本、Rust ABI 或规则；旧 IndexedDB 文件关联仍被读取，但跨页面会话需重新确认或重选，不迁移不删档。若需回退新发布，使用既有旧隔离发布目录，勿删除用户数据目录。回滚不涉及外部发布/服务器。
# 第二阶段第六轮文件关联收尾

首页、保存列表和当前世界菜单使用与导出一致的版本化身份。身份包含世界 key、引擎版本和规则版本，写入 HTML 属性前使用 URI 编码。关联查询继续支持旧裸 key 回退，版本键优先。共享文件信息渲染器保留原有 `b` 节点，并丢弃过期或已移除节点的查询结果。菜单查询同时检查请求代次和当前世界身份。

正式回归覆盖版本隔离、旧键回退、同名文件、原节点恢复和异步结果顺序。DesktopChecks 增加真实 WebView2 DOM 属性解析及节点恢复检查。Windows 系统保存与覆盖的实际操作结果及工具限制见本轮本地交付报告。保存对话框的人工验收仍需单独完成。
