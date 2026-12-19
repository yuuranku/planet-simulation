# 手工验证清单

Node 测试和构建检查不能覆盖浏览器、WebGL、文件选择器、下载桥接和 Android WebView。涉及页面、地图、城市、三维地球、存档、导出或 Android 的变更，需要按照影响范围执行本清单。

## Windows 文件关联交叉验证

使用独立测试配置和两个临时目录，各放一个同名但内容不同的世界文件 A、B。先记录两个文件的哈希。禁止使用真实存档。

1. 两个同源页面打开同一世界。页面一选择 A 并保存。页面二重新选择 A，页面一再次保存，验证克隆句柄可识别同一文件。
2. 页面二改绑 B，记录此刻两文件哈希。页面一普通保存应停止并提示另存为，检查两个文件均未被这次操作修改。取消另存为也不得写入。
3. 在身份比较期间改绑，核对在途请求没有转写新目标。禁用或模拟 isSameEntry 抛错时，同名替换不得静默写入。注明哪些步骤使用了模拟接口。
4. 菜单分享准备记录和写 ZIP 期间分别请求关闭，确认忙碌保护生效。重开后核对 ZIP 可导入，下载文件名只有一个 .planet.zip 后缀。
5. 在 1.7.11 对同一地图连续滚轮缩放、拖动、切换图层和进出球体，核对视口中心和瓦片边界。用旧版隔离配置导出 ZIP，经新版导入后核对名称、种子、标注和人物，再保存草稿、重启并重开。记录源版本与样本中实际包含的字段。

## 记录方式

每次验证记录以下信息

```text
提交：<commit>
版本：<version>
平台：Windows / Android
浏览器或设备：<name and version>
日期：<YYYY-MM-DD>
结果：通过 / 失败
```

失败项需要附上复现步骤、控制台或 Logcat 输出，以及相关截图或存档。记录可以放在 Pull Request 的“手工验证”部分。发布版本的最终结果写入发布说明。

## Windows 独立客户端

### 第一阶段实测记录

日期：2026-12-14；项目版本：`1.7.0.2`；源码基线：`ba282dd` 加本地第一阶段改动；系统：Windows x64；WebView2 Runtime：`158.0.4370.61`；测试用户资料：`%TEMP%\PlanetSimulation-Stage1-验证-20261214`（隔离配置）。

- [x] Release `win-x64` 自包含发布完成；`dotnet restore --locked-mode` 成功。
- [x] 启动首页，显示 `1.7.0.2`，本地网页通过 `https://planet-simulation.example` 虚拟来源加载。
- [x] 隔离配置中生成随机世界，生成完成（218 个国家、1200 个省份、3810 处聚落）。
- [x] 内置地球 ZIP 成功载入并完成推演（219 个国家、1209 个省份、3858 处聚落）。
- [x] 城市内部地图和 WebGL 三维球体实际渲染。
- [x] 退出并重新启动隔离配置，地球和随机生成世界仍在存档列表中（共 2 个）。
- [ ] 断开网络后冷启动并重复打开本地资源。未验证：本轮没有断网。
- [ ] 点击 HTTP/HTTPS 外部链接并确认由系统默认浏览器打开。未验证：本轮没有执行外链点击。

### 适配 TS + Rust 重构（1.7.0.5）后的第二阶段记录

日期：2026-12-16；项目版本：`1.7.0.5`；分支 `feature/windows-desktop-refactor-adaptation`（从 `origin/main` `ae1f6ec` 创建）；系统 Windows x64；Node v24.22.1；.NET SDK `10.0.405`；WebView2 Runtime `159.0.4402.55`；隔离资料 `.local/windows-desktop-refactor-review/soak-profile`（测试专用 `--test-profile`，未使用默认用户资料）。

完整过程、数据与未验证项见 [`docs/windows-desktop-refactor-adaptation.md`](windows-desktop-refactor-adaptation.md)。以下复选框只勾选本轮实际有过验证证据的条目；标注“自动化”的为 `DesktopChecks` 或 CDP 驱动隔离实例的结果，不等同于真实键盘/鼠标体验。

- [x] `npm run build:all`、`npm run build:wasm`、`check:types`、`type-safety`（全量 + changed）、`format:check`、`verify:package` 通过；`dotnet restore --locked-mode`、Release `warnaserror` 构建/发布通过，0 警告 0 错误（发布目录 `.local/windows-desktop-refactor-review/publish/`，诊断构建另见 `publish-diag/`）。
- [x] 首页固定 `https://planet-simulation.example`、`__planetDesktopHost=true`（CDP 实测），页面标题“星球推演 1.7.0.5”、首页版本标签 `v1.7.0.5`，WebView2 Runtime `Edg/159.0.4402.55`。
- [x] 内置地球 ZIP 在隔离 profile 首页推演完成（2176×1088、3842 聚落）；种子 468044692“穆里赫星”创建完成（1088×544、3404 聚落）并在关闭/重启后由首页卡片恢复，`names.world` 与球体标题一致。
- [x] 三维球体 WebGL2 打开、自然地表 1 小时/秒运行；长时浸泡数据、交互与异常观察见适配文档 §7。
- [x] 资料库（宗教/种族）真实导出 Blob、带唯一 ID 导入、重复 ID 拒绝、重启后持久化（DesktopChecks 自动化，通过）。
- [x] 世界 ZIP 导出：桌面通知栏状态、写回原 IndexedDB 句柄、保存中阻止关闭、失败/取消/配额错误注入与恢复（DesktopChecks 自动化，通过）；旧阶段人工另存为、覆盖确认、权限不足/磁盘写满的系统对话框未逐一手动点击，见下方未验证项。
- [x] 地图专题 PNG 1088×544 真实解码并浏览器 `createImageBitmap` 解码；独立图层四张 PNG 从 ZIP 实际解出、CRC-32、尺寸、RGBA、透明背景与可见笔画、导出中/完成/取消/失败状态（DesktopChecks 自动化，通过）。
- [x] 图片导入：灰度与彩色海陆图 `processFile` 结果一致性与资产哈希；非图片/损坏 PNG 拒绝；城市布局导出/导入往返（DesktopChecks 自动化，通过）。
- [x] 下载接管：真实 WebView2 `DownloadStarting` 改为含空格中文路径并覆盖既有夹具文件，下载中重复 Close 只提示一次“正在保存文件”，完成后通知栏“已保存”；另模拟取消（无完成提示并记 `download.cancelled`）、草稿保存失败回执、放弃退出（DesktopChecks 自动化，通过）。
- [x] 便携版 Python 服务器（3.14.6）首页/引擎页 200、标题版本一致、`1705-fix9` 强缓存头、桥接符号与 WASM/ZIP 可获取（HTTP 回归，非完整 UI 手工）。
- [ ] 真实键盘/鼠标、中文输入法、系统保存对话框人工操作、标题栏/Alt+F4 原生关闭：本会话 CUA 授权超时，未做真实桌面输入；自动化仅覆盖注入对话框与真实下载事件，见未验证项。
- [ ] 100%/125%/150%/200% DPI、多显示器移动与分辨率变化：未实测。
- [x] WebView2 外部 DNS 阻断模拟（`--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE planet-simulation.example"`，进程级参数，未改系统网络设置）：最终发布版隔离实例首页、引擎（149 个资源全为虚拟主机、外部请求 0）、内置地球推演（2176×1088、3819 聚落）与三维球体（WebGL2，球体 iframe 外部请求 0）加载通过；见适配文档 §6 补测。
- [ ] 物理断网冷启动、物理缺失 Runtime/站点资源的界面提示：本轮未做；仅有工程 `BeforeBuild` 资源检查与代码审阅。
- [ ] Android 构建/真机、`go test ./server-go`：本机环境缺失，未执行。

### 第二阶段专项缺陷修复（2026-12-17，1.7.0.5，`9305e39` / `bdee6bb`）

日期：2026-12-17；系统 Windows x64；Node v24.22.1；.NET SDK 10.0.405；WebView2 Runtime 159.0.4402.55；最终发布 `.local/windows-desktop-stage2-final-review/publish-final/`；长测隔离资料 `%TEMP%\PlanetSimulation-Stage2-Final-20261217-014028`。过程、原始数据与边界见[适配文档 §10](windows-desktop-refactor-adaptation.md#10-第二阶段专项缺陷修复2026-12-17-9305e39-及后续文档提交)。以下仅勾选有证据项，复选框不等于人工验收。

- [x] 自动化：`build:all`、`build:wasm`、`check:types`、`check:type-safety`、`verify:package`、`format:check` 通过；**Node 全量 229/229**（修复前 216；新增 `world-file-export.test.cjs` 10 项与发布校验 3 项，均通过）。`--changed origin/main` 类型棘轮通过；基线下调：`citygen/app.ts colonAny 39→38`，`ui/home.ts asAny 2→0`，`main/01-body.ts colonAny 199→198`，`main/03-body.ts colonAny 220→187、asAny 2→1`。
- [x] 最终自包含发布重建：`publish-final/` EXE/DLL 版本 `1.7.0.5`，manifest `channel=webview2-lab/build=1705/payloadFiles=619`，两校验器 PASS；实际 site 620 项无排除碎片、无空文件、无测试/日志/用户数据。旧发布保留。
- [x] 真实 WebView2 `DesktopChecks.exe` 无参两阶段退出码 0（write/read；WebView2 159.0.4402.55）。真实世界菜单 export/saveAs/share 走带 `saveWorld()` Promise 的产品路径，置忙→真实 OPFS ZIP→记住并复用句柄/另存为；citygen 真实 iframe 三个导出按钮待确认文案与布局往返通过；原下载接管、关闭拦截与放弃退出仍通过。**边界：picker 为 OPFS 夹具注入，未人工操作系统保存对话框。**
- [x] P0-01 句柄/分区失败语义：Node 策略注入覆盖 save reject/`lastSaveSucceeded=false` 不写、写成功但 links.set 失败文案不误报、links.get 失败不写旧文件、write/close abort 回收与主错误保留、权限拒/取消/回退下载；真实 WebView2 验证保存中阻止关闭与真实 OPFS 写入。真实磁盘配额/权限拒绝对话框未人工覆盖。
- [x] P1-02 发布校验新增 3 项回归通过：实际 site 树任一统一 payload 规则排除目录（含嵌套）碎片拒绝、实际树未登记文件/0 字节文件/根站点 manifest 不一致拒绝；旧真实发布与新最终发布均 PASS。P2-01 两处 csproj 恢复命令指向真实脚本并测试核对。
- [x] P1-03 策略与界面：`ProcessHealthChecks --policy-only` 7 cases（无响应去重/采样、成功/迟到/失败探针、子进程只诊断、Renderer/Browser/Closed 状态）。真实 WPF/WebView2 read 阶段经仅测试可见的 `InjectProcessFailureForChecks` 模拟注入：无响应提示条出现一次→真实只读 `ExecuteScriptAsync("1")` 探针恢复健康并清空；RendererExited 提示且关闭经原生 No 保留、Yes 确认退出。**状态：模拟验证通过；自然 ProcessFailed 未复现；GPU/Utility/Sandbox/Frame/PPAPI、BrowserExited 到界面仅策略单测，非实机故障。**
- [x] 最终 `publish-final` 隔离实例经真实首页按钮推演地球（2176×1088）并打开球体：真实 WebGL ANGLE RTX 5090、自然地表 `terrain`、速度 `1` 小时/秒、播放中；`globe-cycles.cjs` 用真实球体工具按钮完成 **21/21** 次退出/重新进入球体并校验可见 WebGL canvas，0 失败（`.local/.../globe-cycles.jsonl`）。这是球体 iframe 往返，不是进程重启循环。
- [x] 进程级正常退出/重新启动循环 ≥20 次（最终 `publish-final` EXE）：第二轮 `process-cycles2.cjs` 在全新隔离目录创建 21 个独立 profile、21 个不同 PID，每次启动校验首页标题/固定来源/`__planetDesktopHost`、引擎 `MapImport/WorldStore/Home` 就绪与 `client.log` 的 `app.started`/`webview.navigation.completed`，仅经 `CloseMainWindow` 正常关闭，验证 `window.closed.allowed=True`、`app.stopped` 且同 profile 的 `msedgewebview2.exe` 残留 **0**；**21/21 通过、0 失败**（每轮约 6.08–7.15s，均值 6.40s，原始 `process-cycles-run2.jsonl`）。首轮 `process-cycles.cjs` 13/21 的失败记录保留：失败发生在首页已渲染后、测试脚本无等待提前读异步启动日志/引擎或受先前中止轮次残留影响，属测试竞态而非应用崩溃；修正等待后全通过。**这验证正常启停；未做强制杀进程后的恢复注入，真实 WebView2 崩溃/无响应恢复仍为模拟验证/自然未复现。**
- [ ] 自然 WebView2 进程故障（GPU/Utility/Sandbox/Frame/PPAPI/renderer/browser 真实退出或 renderer 无响应）与真实 renderer 自动错误页+原生提示叠加：未自然复现/未验证。
- [ ] 真实键鼠、中文输入法、原生保存对话框人工操作、多 DPI/多屏、物理断网冷启动、物理缺失 Runtime/站点资源、Android/Go：仍未人工/实机验收，延续上文未验证项。
- [x] 球体 ≥120 分钟稳定性长测（最终 `publish-final` 隔离实例，真实 WebGL ANGLE RTX 5090，自然地表 `terrain`、速度 `1` 小时/秒、持续播放）：`2026-12-17 01:45:01 → 03:50:10 +08:00`，**125.15 分钟**；`soak.csv` **376 条样本、40 列全部行列数一致**（p50 20.008s），376/376 `visible/playing/frame_ok` 为真、0 failed/0 cdp_errors，PID 全程稳定、无 `webview.process.*`/`app.stopped` 事件；renderer WS 首 2446MB → 约 10 分钟后约 2358MB 并至末条稳定在 2350–2359MB（峰值 2452MB，末值 2358.41MB，比首次低约 88MB；未复现旧 62 分钟基准的持续阶梯上涨，但起点已高，内存根因未定位）；GPU 峰值 WS 273MB/私有 869MB、末值 235.54/585.61MB；测试后正常关闭并记 `app.stopped`。长测只读采样、未做每 5 分钟主题/指针交互；数据 `.local/windows-desktop-stage2-final-review/soak.csv`、`soak-summary.json`、`soak-analysis.json`；详见适配文档 §10.7。

### 第二阶段待验收（旧清单，保留供逐项核对）

- [ ] 重复启动同一客户端会聚焦已有窗口；最小化后可恢复；启动竞争和异常退出不产生并行数据目录。
- [ ] 对每种网页下载使用 Windows 保存对话框，覆盖中文路径、空格文件名、覆盖确认、取消、权限不足和写入失败。
- [ ] 世界 ZIP 导出并在隔离存档中重新导入；地图、图层、城市布局和资料库文件逐项核对原有格式。
- [ ] 高度图和海陆图文件导入；取消选择、损坏文件及不支持格式有正确结果。
- [ ] 在有未保存编辑时分别通过标题栏关闭与 Alt+F4 退出；取消后编辑状态完整，保存失败不会关闭窗口。
- [ ] 正常退出和重新启动后，localStorage、IndexedDB、草稿、资料库和窗口设置保持完整。
- [ ] 100%、125%、150%、200% DPI，多屏幕移动、分辨率变化、中文输入法、滚轮、拖拽、右键及快捷键。
- [ ] WebView2 Runtime 缺失、本地资源缺失、页面加载失败及渲染进程异常提示；诊断日志不含存档正文。
- [ ] 外部链接、应用内许可页面、地图、城市编辑和三维球体交互回归。

## 首页和世界入口

- [ ] 启动 `python windows/server.py --no-browser`（或 `go run ./server-go --no-browser`）。
- [ ] 打开 `http://127.0.0.1:18971/`。
- [ ] 首页样式、字体、图标和星球预览正常加载。
- [ ] 能从首页进入世界引擎。
- [ ] 浏览器控制台没有新增错误。

## 世界创建和地图

- [ ] 使用随机种子创建一个世界。
- [ ] 使用高度图创建一个世界，确认文件选择和解析结果正常。
- [ ] 使用海陆配色图创建一个世界。
- [ ] 地形、气候、水系、人口和文明任务能够完成。
- [ ] 地图可以缩放、拖动和搜索。
- [ ] 地形、气候、水系、国家、省界、道路和城市图层可以切换。
- [ ] 地图标记、重命名和专题样式可以保存。

## 历史、人物、宗教和军事

- [ ] 时间线可以切换日期和历史事件。
- [ ] 国家、政权、城市、人物、文化和宗教详情可以打开。
- [ ] 人物创建、人物生涯和人物叙事可以查看。
- [ ] 军事地图、军队、战争和战报页面可以打开。
- [ ] 自定义种族、文化和宗教资料库可以保存和重新加载。

## 存档和导出

- [ ] 导出当前世界 ZIP。
- [ ] 在新页面或清理后的浏览器存储中重新导入 ZIP。
- [ ] 检查底图、编辑稿、人物、标记、改名和资料库信息。
- [ ] 导出完整地图 PNG、JPG 或 WebP。
- [ ] 导出国家、省界、道路和城市透明图层。
- [ ] 检查大尺寸导出是否出现浏览器错误或内存异常。

## 城市和三维地球

- [ ] 打开城市地图并查看道路、河流、桥梁、城墙和建筑地块。
- [ ] 打开城市内部地图实验室。
- [ ] 打开三维地球页面。
- [ ] 检查自然地表、专题纹理、地形起伏、昼夜、云层、恒星、卫星和轨道。
- [ ] 检查 WebGL 不可用时页面能显示明确错误。

## Android

- [ ] 通过 Gradle 构建 Debug APK。
- [ ] 在 Android 8.0 或更高版本设备上启动应用，确认默认进入横屏（`sensorLandscape`）且左右翻转横屏时不重建页面。
- [ ] 验证世界和图片文件选择器。
- [ ] 验证世界、城市和资料库文件保存。
- [ ] 验证首页、世界引擎、地图、城市和三维地球页面。
- [ ] 检查旋转、返回键、屏幕尺寸和键盘输入。

## Windows 多世界文件关联收尾

第六轮已增加版本化文件身份和同节点恢复的 WebView2 DOM 回归。真实系统保存、覆盖确认与取消、重启后关联的人工检查仍需使用独立测试配置和可丢弃文件。

使用独立测试配置及两个临时中文目录。将世界 A、B 分别另存，再返回 A 普通保存，核对只有 A 的文件内容改变。检查首页无关联时隐藏文件行，关联时显示文件名，重启后提示确认。对同名不同目录文件核对 SHA-256，分别取消覆盖和确认覆盖。系统对话框验证应记录实际操作和文件哈希。

### 第二阶段合并前的 Windows 原生文件人工核查

以下项目尚未完成真实系统对话框验收。自动化已覆盖版本身份、同节点恢复、文件保护和 WebView2 测试存储。人工核查使用独立的 `--test-profile` 绝对路径和本轮新建的可丢弃文件。若已有用户客户端运行，请先由使用者自行正常关闭。不要选择个人存档。

- [ ] 使用最终发布版首次保存到中文目录，确认系统对话框实际出现，文件仅含一个 `.planet.zip` 后缀。记录完整测试路径、大小和 SHA-256，并通过客户端导入核对世界内容。
- [ ] 创建两个可区分的测试世界，分别保存到不同目录中的同名文件。切换世界并普通保存，逐次比较两个文件的 SHA-256 和内容，确认仅当前关联目标变化。
- [ ] 另存为时选择本轮已有测试文件，在系统覆盖提示中取消。核对两个文件哈希不变、关联不变，且没有成功提示。
- [ ] 再次选择同一测试文件并明确确认覆盖。核对目标内容更新、另一文件不变，并重新导入验证。
- [ ] 分别取消打开、保存、另存为对话框，关闭一次系统选择窗口。核对没有空文件、错误关联或成功提示，随后正常保存应可用。
- [ ] 正常关闭客户端，确认测试实例和对应 WebView2 子进程退出。使用同一测试配置重启，核对首页世界和关联显示。
- [ ] 重启后对已关联文件先拒绝更新，核对哈希不变，再明确同意并核对正确目标更新。再次普通保存，核对会话内行为。
- [ ] 分别记录 File System Access API、WebView2 DownloadStarting、WPF SaveFileDialog 和 JavaScript window.confirm 的实际触发情况。没有触发的路径保留未验证状态。

记录核查日期、客户端版本、测试路径、操作前后哈希、导入结果和异常。多屏、DPI、中文输入法、物理断网和 Runtime 缺失可按设备条件另行补测。
