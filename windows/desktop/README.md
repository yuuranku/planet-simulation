# Windows 独立客户端（WPF + WebView2）

本目录是 Windows 桌面客户端宿主：C#、.NET 10 WPF 与 Microsoft Edge WebView2。网页、世界引擎、城市和三维球体共用主线同一份 `src/` 构建出的 `site/`，通过固定虚拟来源 `https://planet-simulation.example/` 加载。默认 WebView2 用户数据目录为 `%LOCALAPPDATA%\PlanetSimulation\WebView2`，与程序文件分开，不读取便携版、浏览器或测试存档。

当前为面向上游 TypeScript + Rust 重构（`1.7.11`）的适配版本，仍属实验渠道（`webview2-lab`），未进入正式发布工作流，也不出现在正式下载推荐位。适配细节与实测结果见 [`docs/windows-desktop-refactor-adaptation.md`](../../docs/windows-desktop-refactor-adaptation.md) 与 [`docs/manual-validation.md`](../../docs/manual-validation.md)。

## 环境与一键构建

需要 Windows x64、仓库 `.gitignore` 之外的项目依赖与工具：

- Node.js 20+；在仓库根目录先安装锁定依赖（`npm ci` 或按锁文件安装）。网页构建依赖 `node_modules` 中的 `esbuild`、`typescript`，格式检查另需 `prettier`。
- Rust 工具链需包含 `wasm32-unknown-unknown` 目标，用于 `npm run build:wasm`（可使用项目本地 `RUSTUP_HOME`/`RUSTUP_TOOLCHAIN`，不要求修改全局配置）。
- `.NET SDK 10.0.405`（`windows/desktop/global.json` 固定，`rollForward: latestPatch`）。可放在 PATH，或使用仓库内 `.local/windows-tools/dotnet-10.0.405/dotnet.exe`（脚本优先使用该本地路径）。
- WebView2 Evergreen Runtime（运行客户端时由系统提供）。

在仓库根目录执行：

```powershell
node scripts/build-windows-desktop.cjs --out dist/windows-desktop-publish
```

脚本依次执行：环境检查 → `npm run build:all` → `npm run build:wasm` → `npm run verify:package` → `npm run check:type-safety` → `dotnet restore --locked-mode` → `dotnet build -c Release --no-restore -warnaserror` → `dotnet publish -c Release -r win-x64 --self-contained true --no-restore` → `scripts/write-manifest.cjs --channel webview2-lab --os windows --arch amd64`（根与 `site/manifest.json` 各一份）→ `scripts/verify-package.cjs --site ... --manifest ...` → `scripts/verify-windows-desktop-publish.cjs`。目标目录非空时会拒绝写入；要换新目录或确认后加 `--overwrite`。已有网页/WASM 产物可加 `--skip-web` 或 `--skip-wasm` 复用（仍会经过 `verify:package` 校验）。

也可以手工分步执行（PowerShell 逐条运行）：

```powershell
npm.cmd run build:all
npm.cmd run build:wasm
npm.cmd run verify:package
dotnet restore windows/desktop/PlanetSimulation.Desktop.csproj --locked-mode
dotnet publish windows/desktop/PlanetSimulation.Desktop.csproj -c Release -r win-x64 --self-contained true --no-restore -warnaserror -o dist/windows-desktop-publish
node scripts/write-manifest.cjs --channel webview2-lab --os windows --arch amd64 --site dist/windows-desktop-publish/site --out dist/windows-desktop-publish/manifest.json
Copy-Item dist/windows-desktop-publish/manifest.json dist/windows-desktop-publish/site/manifest.json
node scripts/verify-windows-desktop-publish.cjs dist/windows-desktop-publish
& ./dist/windows-desktop-publish/PlanetSimulation.exe
```

分发时必须保留整个发布目录（EXE、托管/原生运行库、`site/`、`licenses/`、`LICENSE`、`NOTICE.md`、`manifest.json`），不能只复制 EXE。这是目录式自包含发布，运行时仍依赖系统 WebView2 Evergreen Runtime。

## 版本、资源与发布校验

- 版本号唯一来源是 `src/ui/config.ts` 的 `APP_VERSION`。三段产品版本（如 `1.7.10`）只在文件和程序集版本末尾补零（`1.7.10.0`），四段版本原样使用。每段取 0–65534。`PlanetSimulation.Desktop.csproj` 构建时直接从该文件解析 `Version/AssemblyVersion/FileVersion/InformationalVersion`，不读取生成的 `config.js`，也不维护手写版本号；`manifest.json` 与站点显示版本来自同一处。
- `PlanetSimulation.Desktop.csproj` 的 `BeforeBuild` 检查 `site/` 入口、引擎核心、`globe-bundle.js`、`world-package.js`、`town-worker.js`、`terrain-analysis.wasm`、内置地球 ZIP 等关键资源；缺失时给出需执行的恢复命令。`site/engine/{app,core,core/history}/parts` 与 `site/engine/town/lab` 不随桌面发布，发布目录的 `site/` 与统一 payload 口径相同。
- `scripts/verify-windows-desktop-publish.cjs` 校验运行文件与许可、站点资源、根/站点 manifest 一致、manifest 与 `src/ui/config.ts` 及 `site/` 实际哈希一致，并拒绝夹带 `DesktopChecks`、`CheckDialogs`、`checks.js`、日志、`desktop-window.json`、`EBWebView` 用户数据或已排除目录。

## 隔离测试配置

验收时必须使用新建的专用绝对路径，避免读写默认用户资料。仅当命令行显式提供 `--test-profile <绝对路径>` 时才会改到该目录；该路径不能等于默认目录。

```powershell
$profile = Join-Path $env:TEMP 'PlanetSimulation-Desktop-Test'
& ./dist/windows-desktop-publish/PlanetSimulation.exe --test-profile $profile
```

隔离配置中会生成 `EBWebView/`、`logs/client.log`、`desktop-window.json`。这些运行数据不得提交到 Git，也不得放入发布目录。

## 桌面集成行为

- 单实例：按当前用户 SID 的 `Local\PlanetSimulation.Desktop.<SID>` 互斥量；再次启动经命名管道通知已有窗口恢复并激活，不产生并行数据目录。
- 下载与保存：WebView2 `DownloadStarting` 由宿主接管到系统保存对话框并跟踪状态，通知栏显示“正在保存/已保存/已取消/失败”；下载进行中阻止关闭。网页在桌面宿主下不再宣称“已导出”，而以客户端通知栏结果为准：地图导出由 `__planetDesktopIsExporting` 阻止关闭，城市输入/完整布局/SVG 导出仅显示“已生成，请在系统保存对话框中确认，保存结果在客户端通知栏”；世界文件由 `createWorldExporter` 在入口同步置忙（`__planetDesktopIsSavingWorld`）、`finally` 解除，自动写回/另存为路径经宿主保存对话框与通知栏确认。
- 世界文件：`src/ui/world-file-export.ts` 集中处理本机世界记录与句柄。File System Access 直接写入不触发下载事件；写入前先等存档 Promise、核对 `_lastSaveSucceeded` 为 true；原位置写回失败/权限拒绝/写入中失败会释放写入流并提示改选位置或保留原存档；`links.get/set/del/transfer` 的 IndexedDB 失败明确提示“文件位置关联未更新/请重新选择保存位置”，不吞成“已自动更新”。取消静默返回，桌面无选择器时回退宿主下载并等待通知栏结果，重启后仍可从 IndexedDB 文件句柄继续回写。
- 关闭协商：关闭时通过顶层桥接读取导出中、保存世界中、草稿未保存；必要时弹原生提示。草稿保存请求带随机 `requestId`，仅接受固定来源的 `draft-save-result` 且 `requestId` 匹配，30 秒超时按失败处理。
- WebView2 进程健康（`ProcessHealth.cs` 与 `MainWindow.xaml.cs`）：`RenderProcessUnresponsive` 首次在原生底部提示条（`ProcessNotice`）显示暂时无响应，重复事件不刷屏，由每 2 秒间隔、2 秒超时的只读 `ExecuteScriptAsync("1")` 探针确认才恢复并清除提示；`RenderProcessExited` 显示当前页面不可继续并需重启，不自动 Reload（避免丢失未提交编辑）；`BrowserProcessExited` 显示运行环境已退出并需重启；GPU、Utility、Sandbox、PPAPI、未知子进程及 Frame 子进程事件只写诊断日志，不覆盖提示、不弹错。无响应/页面或环境不可用时（含关闭检查期间才升级的情况）阻止自动关闭，弹“无法确认编辑是否已保存”让用户选择是否退出；关闭后所有迟到事件/探针失效。
- 诊断日志：`logs/client.log` 只写事件名、进程事件类别/原因/退出码/健康状态（`webview.process.failed.*`、`webview.process.recovered.notice=*`）与关闭路径标志（`window.closing.requested.*`、`window.close.allowed`、`window.closed.allowed`、`window.close.check.interrupted` 等），不写存档正文、保存内容或用户路径。`DesktopChecks` 的进程健康界面检查通过仅测试程序集可见的 `InjectProcessFailureForChecks` 走同一 `OnFailure/ApplyProcessHealth` 路径，日志前缀为 `webview.process.injected.*`，明确区别于真实 WebView2 事件。
- 外链：仅用户主动点击的外部 HTTP/HTTPS 链接交给系统默认浏览器；应用内云层许可链接在原生只读窗口显示。

## 自动化检查

`windows/desktop-tests/` 是独立的 WPF/WebView2 进程内检查工程（不属于发布目录）。还原/构建并运行（隔离临时 profile、无需人工操作真实文件对话框）：

```powershell
dotnet restore windows/desktop-tests/DesktopChecks.csproj --locked-mode
dotnet build windows/desktop-tests/DesktopChecks.csproj -c Release --no-restore -warnaserror
& ./windows/desktop-tests/bin/Release/net10.0-windows/win-x64/DesktopChecks.exe
```

`DesktopChecks` 以两个独立子进程（write/read）覆盖：固定来源、资料库导出导入及重复 ID 拒绝、地球 ZIP 写入/重启后句柄回写与 SHA-256、下载接管/覆盖/关闭拦截、关闭协商（导出、保存世界、草稿保存失败、放弃退出）、地图与图层真实 PNG/ZIP 解码与 CRC/透明度断言、取消与编码失败清理、图片导入（灰度/海陆图/损坏/不支持格式）、城市布局往返与 citygen 三个导出按钮的桌面待确认文案、世界菜单真实导出的同步置忙/等待存档/真实 ZIP 与句柄复用（OPFS 真实可写流，仅 `showSaveFilePicker` 用夹具句柄）、纯策略 `ProcessHealth` 检查（`--policy-only`），以及 read 阶段经测试注入触发的无响应→真实只读探针恢复提示与页面退出→原生关闭保护的界面集成检查。结果与范围见 `docs/windows-desktop-refactor-adaptation.md`；它不能替代真实桌面输入、DPI、物理断网、真实 WebView2 进程崩溃/恢复等人工或自然验收。

## 当前验收状态摘要（2026-12-17，第二阶段专项修复）

- 五项缺陷（P0-01 世界导出与句柄失败、P1-01 citygen 文案、P1-02 发布校验碎片盲区、P1-03 WebView2 进程失败恢复、P2-01 csproj 恢复命令）已修复并本地提交；Node 全量回归与包校验通过，最新全量数字见适配文档 §10。
- 最终发布目录 `.local/windows-desktop-stage2-final-review/publish-final/`：`verify-package` 与 `verify-windows-desktop-publish` PASS（payload 619 文件、实际树无被排除碎片/无空文件），`PlanetSimulation.exe` 文件版本 `1.7.0.5`；运行时仍为实验渠道 `webview2-lab`。
- 真实 WebView2 `DesktopChecks`（write/read 两独立进程）通过；进程健康部分中无响应/页面退出为**测试注入事件 + 真实只读探针/真实 WPF 提示与关闭流程**，GPU/Browser 退出至界面与真实自然故障仍未实机复现。
- 稳定性长测已完成：最终 `publish-final` 隔离实例 `2026-12-17 01:45:01 → 03:50:10 +08:00` 共 **125.15 分钟**、**376/376** 有效样本（40 列 CSV，0 失败/0 CDP 错误，自然地表、持续播放，无自然 `webview.process.*`/`app.stopped` 事件）；renderer WS 首 2446MB→10 分钟后约 2358MB 并稳定至 2350–2359MB（峰值 2452MB），GPU 峰值 WS 273MB/私有 869MB，进程/关闭日志见适配文档 §10.7。真实故障恢复未自然复现，内存根因未定位，不以旧构建 62 分钟结果代替。
- 进出循环：真实球体工具按钮 21/21 次退出/重新进入 WebGL 球体通过；另以真实 `CloseMainWindow` 正常关闭→重新启动在 21 个独立隔离 profile 上完成 **21/21** 次进程级循环（第二轮记录；首轮异步等待竞态 13/21 保留），每轮验证首页/引擎就绪、`app.stopped`、WebView2 残留 0。强制杀进程恢复未做，见适配文档 §10.6。
- 尚未实测：真实桌面键鼠/中文输入法/系统保存对话框人工操作、多 DPI/多屏、物理断网、物理缺失 Runtime/站点资源、Android/Go、真实 WebView2 `ProcessFailed` 进程终止自然复现。安装器、升级与卸载仍属第三阶段，未开始。

## 历史验收状态摘要（2026-12-16，修复前）

- 构建、类型检查、类型棘轮、格式检查、`verify:package`、Node 回归（216/216）、DesktopChecks 均通过；最终统一入口发布产物位于 `.local/windows-desktop-refactor-review/publish-release/`（通过 `verify-package --site --manifest` 与 `verify-windows-desktop-publish`）。
- 单实例：隔离 profile 中第二进程 5 秒内退出码 0、仅保留一个窗口；修复了被重定向的第二实例写入默认 `client.log` 的缺陷并已在发布版复测。
- 发布版 EXE 在隔离 profile 中启动、生成/恢复世界、打开三维球体、长时自然地表浸泡见 `docs/windows-desktop-refactor-adaptation.md` §6–§7；早期浸泡尝试中曾出现应用自行退出（`app.stopped`）与球体被自动隐藏，已加入关闭诊断日志并以新构建重测。
- 外部 DNS 阻断模拟（WebView2 `--host-resolver-rules`，非物理断网）下首页、引擎、内置地球推演与三维球体加载通过，见适配文档 §6 补测。
- 尚未实测：真实桌面输入（CUA 授权超时）、多 DPI/多屏恢复、物理断网冷启动、物理缺失 Runtime/站点资源的界面提示、Android/Go 测试。旧第二阶段实测记录保留在备份分支历史中，不作为本轮结果引用；安装器、升级与卸载仍属第三阶段，本轮未开始。

第五轮文件关联修复按世界键隔离变更状态。首页文件信息显示及跨页面身份保护的验证范围见 [开发记录](../../docs/windows-desktop-refactor-adaptation.md)。
第六轮共享前端统一使用版本化世界身份，保留旧键回退。真实 Windows 文件选择与覆盖的人工验收边界见本轮本地交付报告。测试启动须使用独立的 `--test-profile` 绝对路径。
