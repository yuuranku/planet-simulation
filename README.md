# 星球推演 · 世界生成器

星球推演是一款可以离线使用的架空世界生成器。给它一颗随机种子，或亲手画出第一块陆地，就能从山脉和河流开始，推演气候、居民、文明与国家的历史。你可以在三维地球上看四季变化，沿时间轴追溯一座城的兴衰，再放大到街区，看河道、桥梁和院落。

## 模组管理与开发

制作第一个模组，或查找某项功能对应的源码和替换路径，请看[模组开发手册](docs/模组开发手册.md)。也可以下载[离线交互版](docs/模组开发手册.html)，用浏览器打开后搜索文件、按改动类型生成检查清单。手册示例需要包含 [#46](https://github.com/yuuranku/planet-simulation/pull/46) 的源码构建。发行版 `v1.7.11` 尚未包含这次合并。制作替换包时，请载入目标构建的 `site/mod-catalog.json` 核对路径和摘要。

在支持模组的版本中，从首页「模组管理」导入组合。参阅[制作规范与发布手册](docs/mod规范与发布手册.md)、[玩家指南](docs/mod管理器使用指南.md)、[制作教程](docs/mod制作入门教程.md)和[字段与预设速查](docs/mod接口与字段速查.md)。

本分支的模组管理器支持 Schema 1 声明式 JSON / ZIP，以及 Schema 3 代码与资源 ZIP（API 3.0.0）。发行版请以实际提供的功能为准。代码包要在原版首页「启动前检查」后「保存并启动」。**第三方脚本可读写游戏数据，请只启动可信的包。** 先分别备份组合与世界。故障时直接回到原始首页，Android 可用系统返回键回原版。详见[权限与恢复说明](docs/模组加载架构.md)和[编辑器清单结构](docs/代码模组清单.schema.json)。

## 当前版本

**[星球推演 1.7.11 · 地图缩放瓦片加载与海岸等高线清晰度优化](https://github.com/yuuranku/planet-simulation/releases/tag/v1.7.11)**

重构四叉树瓦片跨级回退合成与渐进上屏机制，优化连续缩放防饥饿调度与后台条带优先级，消除地图放大缩小及平移时海岸线与等高线变模糊的现象。

**[下载桌面版与 Android APK（GitHub Releases）](https://github.com/yuuranku/planet-simulation/releases/tag/v1.7.11)** · [所有版本](https://github.com/yuuranku/planet-simulation/releases) · [打包与渠道规范](docs/packaging.md) · [地球数据来源](site/engine/data/earth/SOURCES.md)

- **Windows / macOS / Linux 桌面版**　优先下载对应平台的**单文件自解压版**（`planet-server-<版本>-<系统>-<架构>[.exe]`），双击即用，升级只需替换这一个文件；也提供包含 `site/` 目录的**免安装完整包 ZIP**（`planet-simulation-<版本>-<系统>-<架构>.zip`）。默认端口是 `18971`。
- **Android 8.0 及以上**　下载 `planet-simulation-<版本>-android.apk` 后直接覆盖安装。包名和签名与上一版相同，卸载旧版会清除本地数据。

**升级前请导出重要世界和资料库。** 保留旧版目录，确认新版能打开存档后再处理旧文件。

## 1.7.11 · 地图缩放瓦片加载与海岸等高线清晰度优化

- **四叉树瓦片跨级回退与渐进上屏**　重构地图瓦片合成逻辑，视野中心高清瓦片就绪后优先即时上屏；放大或平移露出未缓存边缘时自动回退裁剪最近一代已缓存祖先瓦片，从高倍率缩小时自动下采样复用已缓存的高清子瓦片，彻底解决等待整屏凑齐或平移露边时整幅底图退回低清概览导致的海岸线与等高线模糊问题。
- **缩放动画与持续手势防饥饿调度**　桌面端地形与水系专题在缩放过程中实时重绘锐利矢量与已缓存四叉树瓦片，取消整屏截图拉伸预览；连续滚轮缩放或拖拽平移期间按节流推进瓦片预热，保留覆盖视口缺失区域的在途祖先瓦片，动画与手势停稳当帧立即收口高质量重绘。
- **底图分辨率感知与后台条带优先级**　`tileZoom` 按当前实际已就绪底图分辨率判定瓦片切入时机并收紧临界欠采样容差；主推演线程在首帧全图底图送达后，将当前可见视口的全部高清瓦片条带排在后台全图精化之前优先完成。

## 1.7.10 · TypeScript 与 Rust 双引擎架构、单文件自解压与稳定性升级

- **TypeScript + Rust/WASM 双引擎架构**　全仓约 19.4 万行脚本按自然模拟、社会历史、页面编排、城镇生成、三维地球与纯计算内核六大领域迁移为严格模式 TypeScript（328 个模块），运行产物全部由构建脚本从源码生成；海岸有符号距离场、气候八段主循环、雨滴水力侵蚀、优先洪泛填洼、径流流域、城镇寻路与地形预处理、时间线渐变等 31 组数值重计算内核（100 个导出）统一迁入 Rust/WebAssembly，保留原有存档格式与推演规则兼容。
- **WASM 实例级容错与全链路 JS 兜底**　冻结 `kernel-abi` 槽位契约，全部 31 组 WASM 内核均配备逐值或容差对齐的 JavaScript 参考实现。单个导出缺失仅降级对应内核；运行期异常按 WASM 实例隔离熔断并自动回退 JS 兜底重试，不中断推演、不跨实例连坐。
- **一主三辅打包与跨平台单文件自解压**　桌面端采用 Go 原生服务端统一构建 Windows、macOS、Linux（amd64 / arm64）六目标产物，新增内嵌完整载荷的单文件自解压主线版（`planet-server-*`），首次运行按「版本 + 内容哈希」释放至独立用户目录并自动打开页面，重复启动自动探测复用同版或更新版实例；完整包 ZIP 与 Android 共享同一构建载荷并经 `manifest.json`（SHA-256）统一校验。
- **城镇同源拆包与多窗口并发存储**　将 `town-worker` 与 `town-lab` 拆分为 62 个共享模块同源拼装，消除重复代码并保持 `layoutHash` 一致；`WorldStore` 升级多窗口三路增量合并、`BroadcastChannel` 跨标签页同步与断线自动重连，保护并发操作下的世界存档与地球资源。
- **类型安全棘轮与全仓巡检修复**　启用八项 TypeScript 严格编译开关并建立类型安全棘轮、三表一致性与跨入口强缓存戳守门，扩展至 210 余项全平台阻断式回归测试；完成多轮全仓深度巡检修复（覆盖单图重摇省治选定、政权夺地与圣战建国迁都兜底、创作台草稿与河流恢复、三维地球贴图降采样及多端外壳边界防护）。

## 1.7.0.5 · 空世界编辑、橡皮擦与板块推演

- **空世界**　进入编辑器时自动关闭星球视图，画布背景由青色改为深灰色。
- **地形橡皮擦**　板块推演生成的陆地也能擦回海洋。撤销可恢复原地形，重做可再次擦除。
- **专题图擦除**　已核对国家、省份、文明、语言、宗教五类图层的擦除、撤销和重做。
- **随机种子**　每次点击「板块推演生成」都会换一个随机种子。撤销或重做时，种子和地形一起恢复。
- **地图性能**　缩放时整层切换清晰度，减少地图分块逐渐出现的现象。复用城市和奇观图标，减少应用人文编辑时的重复计算。

## 1.7.0.4 · 地图编辑、历史推演与存档修复

- **地图编辑**　从地图右边缘画到左边缘时，笔刷沿最近的路径接续。快速切换世界或反复进出编辑器，旧任务不会再覆盖新草稿。
- **存档导入**　先还原世界，成功后再写入本机存档。两张照片编号相同但内容不同时，分别保存，并更新世界和城镇笔记里的引用。
- **文明与交通**　删除文明后，原有语言仍可在「未归属语言」里找回。城市不足两座时也能清理失效的自动路线，手绘路线会保留。
- **历史与人物**　修正宗主国尚未建立或已经灭亡时的效忠关系。编年史不再提前显示后续事件，短任期能精确到月。切换世界后，旧的人物档案请求不会写进新世界。
- **人口与粮食**　地区面板可查看近期的多笔迁徙和文化交流记录。地图和历史面板分别列出本地净产、调粮、驻军人数与额外口粮。
- **地图显示与导出**　保留三维球体原有的群系颜色，补齐新群系的配色。取消导出或切换世界时释放画布、瓦片和后台任务，低内存设备会限制导出倍率。

### 下载与运行

| 平台 | 使用方法 |
| --- | --- |
| [Windows / macOS / Linux 单文件版（主线）](https://github.com/yuuranku/planet-simulation/releases/tag/v1.7.11) | 下载单个 `planet-server-<版本>-<系统>-<架构>[.exe]` 直接运行（macOS 未签名首次需右键「打开」），自动释放资源并打开浏览器。 |
| [Windows / macOS / Linux 完整包 ZIP（备用）](https://github.com/yuuranku/planet-simulation/releases/tag/v1.7.11) | 完整解压 `planet-simulation-<版本>-<系统>-<架构>.zip`，直接运行目录内的 `planet-server[.exe]`，使用期间保留启动窗口。 |
| [Android 8.0 及以上](https://github.com/yuuranku/planet-simulation/releases/tag/v1.7.11) | 安装 APK。默认横屏，支持左右翻转。首页右上角打开「摄像头条」可在挖孔一侧留黑边，关闭后恢复全屏。 |

**更新前请先导出重要存档和资料库。** Windows 版默认端口从 `18860` 改为 `18971`，旧版世界不会自动出现在新端口的列表中。请在旧版导出世界文件，再到新版总览选择「导入存档」。Android 版沿用上一版的包名和签名，建议直接覆盖安装，避免卸载时清除本地数据。

## 1.7.0 新增内容

- **魔法与地貌**　新建世界的第六步是「魔法与奥秘」，默认关闭。开启后可调整魔力浓度、魔源、风系、魔法纪元等设置。浓度影响魔法师人数。九种远古地貌可以组合生成，在综合地图上还能看到大漩涡、熔岩原和冰原的不同着色。
- **三层世界**　地表、地下和海底共用经纬度与历史年轴。可在种族库设置居民的生存空间，切换地图查看地下城与海底聚落。
- **奇观与重大工程**　70 种基础奇观，开启魔法后再增加 16 种。22 类重大工程参与历史推演。打开 B11「兴趣点地图」，查看建造者、年代、保存状况和工程影响，或导出《奇观大工志》。
- **从世界到街区**　点城名、城标自动居中放大，也可以拖到画面中央后继续缩放。实景会切换为城市标签，点「介绍」可定位主要建筑，并在城市和奇观之间往返。
- **种族与历史**　每个文明归属一个种族。国家的意识形态与族群政策影响国家对不同居民的态度。「人口与族群」可查看居民迁徙，「魔潮纪事」可追踪魔法思潮的传播。
- **创作台**　从空白世界起步，或编辑已有地图。在右侧「1.4 魔法地貌」调整选址，创建国家时可指定主体文明、官方语言、国教和宗主国。魔法政体只在开启魔法后出现。
- **安卓操作**　拖动和双指缩放时复用已绘制的画面，停下后补绘细节。减少同时绘制的地图块，降低高分辨率屏幕的绘制负担。

### 体验示例世界

在 Windows 便携版的 `docs` 文件夹选一份 `.planet.zip`，从总览导入。请保留存档本身的压缩格式。安卓用户也可以将这些文件复制到手机后导入。

- 「母树与环海」可以从望海母树进入树干里的城市。
- 「遗脊与高原」适合拉远观察巨兽遗脊形成的山脉。
- 「四族与生存空间」可以对照地表、地下和海底的居民。
- 「法师与诸族」可以查看奇观、运河和各国的族群政策。

## 功能

### 世界生成

- 使用随机种子生成世界。
- 上传高度图或海陆配色图生成自定义地形。
- 调整世界半径、地形、海岸和文明推演相关设置。
- 计算地形高程、海陆分布、海岸线、湖泊、河流、气候和生态区域。
- 使用 Rust 编译的 WebAssembly 地形分析模块处理部分地形和水文计算。

### 文明与历史

- 生成聚落、人口、文明、文化、宗教和国家。
- 推演国家形成、扩张、分裂、继承、复兴、附庸和政权更替。
- 记录省份、行政区、领土、道路、城市和宗教历史。
- 支持军事组织、战争、战役、攻守城、军队和战报。
- 沿时间轴查看历史事件、政权、城市、人物、文化和宗教的演变。
- 在历史城市或省份中创建人物，生成其生涯经历和人物叙事。
- 管理自定义的种族、文化和宗教资料库。

### 地图与城市

- 查看地形、人口、气候、水系、国家、省界、道路、城市和其他专题图层。
- 支持地图缩放、拖动、搜索、标记、重命名和专题样式切换。
- 打开三维地球查看自然地表、地形起伏、昼夜光照、云层、恒星、卫星、轨道和其他天体。
- 生成城市布局，查看道路、河流、桥梁、城墙、码头、宫殿、神殿、书院和其他特殊地块。
- 支持城市地图和城市内部地图的交互浏览。
- 将完整地图导出为 PNG、JPG 和 WebP。
- 将国界、省界、道路和城市分别导出为透明 PNG，便于在外部软件中叠加使用。
- 导出专题图时可以将海洋和湖泊设为透明。

### 平台支持

- Windows 便携版内置 Go 本地服务器，从源码运行也可以使用 Python。
- Android 通过 WebView 加载共享的 <code>site/</code> 网页资源。
- Android 支持系统文件选择器处理世界和图片导入，使用原生桥接处理文件保存。
- Android 支持 Android 8.0 及以上版本，具体构建条件见 [<code>android/README.md</code>](android/README.md)。

## 从源码运行

### Windows 和浏览器

需要 Python 3。在仓库根目录执行

    python windows/server.py

然后访问 <code>http://127.0.0.1:18971/</code>。服务器只监听本机，并将 <code>site/</code> 作为网站根目录。网页运行所需的脚本、样式、字体、图片、纹理和 WebAssembly 文件在执行 `npm run build:all`（及 `npm run build:wasm`）后生成到 `site/`（生成产物不入库）；正式发布包里已包含构建好的 `site/`，直接运行不需要先安装 Node.js。

### 免安装桌面服务器（Go，Windows / macOS / Linux）

`<code>windows/server.py</code>` 的跨平台等价实现在 `<code>server-go/</code>`，编译成单个可执行文件后不需要预装 Python。本地构建：

    go build -o planet-server ./server-go
    ./planet-server            # 或在 Windows/macOS 改为对应可执行文件名

正式发布包有两种形态（见 [<code>docs/packaging.md</code>](docs/packaging.md)）：单文件自解压版（`planet-server-<版本>-<系统>-<架构>[.exe]`，payload 内嵌在二进制里，双击即用，升级只需替换这一个文件），以及 ZIP 完整包（可执行文件 + `site/` + `manifest.json`）。单文件本地构建（Windows PowerShell 5.1 请逐条执行，勿使用 `&&`）：

```powershell
npm run build:all
npm run build:wasm
npm run prepare:single
node scripts/write-manifest.cjs --channel desktop-single --os windows --arch amd64 --payload-info server-go/payload-info.json --out server-go/payload-manifest.json
go build -tags payload -o planet-server-single.exe ./server-go
```

行为与 Python 版一致：只监听本机、占用时自动试备用端口、记住上次端口、重复启动自动复用已有实例；`--no-browser` 跳过自动打开浏览器，`-site <目录>` 或环境变量 `PLANET_SITE` 可指定网页目录（默认取可执行文件旁的 `site/`，其次当前工作目录的 `site/`）。在仓库根目录执行时直接读仓库的 `site/`。正式包里的桌面 ZIP 与单文件由 `.github/workflows/release.yml` 在推送版本 tag 时自动构建（六个目标：三系统 × amd64/arm64，同一 payload 构建两次封装），并经统一校验脚本核对关键文件与 manifest 哈希。

注意：桌面版 ZIP 是免安装运行包，不含安装程序；macOS 二进制未签名，首次运行需右键「打开」；Windows 未签名程序可能触发 SmartScreen 提示，请仅从本仓库 Releases 下载。

### Node.js 构建

**构建提示**　直接运行前先执行 `npm run build:all` 生成 `site/` 运行文件（生成产物不入库，CI 构建后测试）；globe bundle 由当前源码重新生成，与发布包内的版本可能有工具链差异。

需要 Node.js 和 npm。安装依赖

    npm ci

当前提供的构建命令如下

| 命令 | 作用 | 输入 | 输出 |
| --- | --- | --- | --- |
| <code>npm run build:globe</code> | 构建三维地球模块 | <code>src/globe/entry.js</code> 及其依赖 | <code>site/engine/globe/globe-bundle.js</code> |
| <code>npm run build:world-package</code> | 构建世界存档模块 | <code>src/world-package.ts</code> | <code>site/engine/app/world-package.js</code> |
| <code>npm run build:ts</code> | 逐文件转译 TS 模块到运行文件 | <code>src/</code> 下各领域目录（sim、society、ui、town、citygen、kernels 等）及根目录小模块 | <code>site/</code> 与 <code>android/assets/</code> 中的对应 JS |
| <code>npm run build:all</code> | 一键构建全部网页运行文件（逐文件转译、巨型文件分段拼装、town 头部与 lab 拼接、globe 与 world-package 打包） | 全部 TS/JS 源码 | <code>site/</code> 中的对应 JS（生成产物，不入库） |
| <code>npm run build:wasm</code> | 构建 Rust 地形分析内核（改 Rust 后或干净检出跑测试前必跑） | <code>src/terrain-analysis/src/*.rs</code> | <code>site/engine/app/terrain-analysis.wasm</code>（生成产物，不入库） |
| <code>npm run check:types</code> | 严格类型检查（不生成文件） | <code>src/**/*.ts</code> | — |
| <code>npm run verify:package</code> | 统一包校验与三表/ABI/缓存戳守门 | `site/` 与 `src/` | 校验结果 |

仓库保存 Rust 地形分析模块的源代码；<code>site/engine/app/terrain-analysis.wasm</code> 是生成产物、不入库，修改 Rust 模块后用 <code>npm run build:wasm</code> 重新生成（需要本地 Rust 工具链和 <code>wasm32-unknown-unknown</code> 目标）。重构设计见 [<code>docs/ts-rust-refactor.md</code>](docs/ts-rust-refactor.md)，开发规范与 AI 协作入口见 [<code>AGENTS.md</code>](AGENTS.md)，历史迁移台账已归档至 [<code>docs/history/ts-rust-refactor-log.md</code>](docs/history/ts-rust-refactor-log.md)。

### Android 构建

Android 构建需要 JDK 17、Android SDK Platform 35、Android SDK Build Tools，以及 Gradle 8.9。构建前请阅读 [<code>android/README.md</code>](android/README.md)。先在仓库根目录执行 `npm run build:all` 与 `npm run build:wasm`（生成 `site/` 运行树、WASM 与 `android/assets/native-download.js`），再在 `android/` 目录执行：

    gradle assembleDebug

调试 APK 位于 <code>android/build/outputs/apk/debug/</code>。正式发布需要使用项目原发布密钥签名，密钥和密码必须保存在仓库之外。

## 开发环境基线

手写源码全部在 <code>src/</code> 目录（按领域分目录），TS 转译输出、打包产物和 WASM 是生成文件、不入库：克隆后首次运行前先执行一键构建（<code>npm run build:all</code>，WASM 另需 <code>npm run build:wasm</code>），之后即可直接运行本地服务。修改源码、执行完整验证时，建议使用以下环境。

| 工具 | 基线版本 | 用途 |
| --- | --- | --- |
| Windows | Windows 10 或更高版本 | 本地服务和 Android 开发环境 |
| Node.js | 20 LTS 或更高版本 | npm 依赖、esbuild 和 Node 测试 |
| npm | 随 Node.js 提供的版本 | 按 `package-lock.json` 安装依赖 |
| Python | Python 3.10 或更高版本 | 开发级本地 HTTP 服务（`windows/server.py`） |
| Go | 1.22 或更高版本（见 `go.mod`） | 桌面分发服务端与单文件自解压构建（`server-go/`） |
| Rust | stable 工具链 | Rust 地形分析模块 |
| Rust target | `wasm32-unknown-unknown` | 生成地形分析 WebAssembly |
| JDK | 17 | Android 构建 |
| Android SDK Platform | 35 | Android 编译 |
| Android Build Tools | 35.x | Android 打包 |
| Gradle | 8.9 | Android 构建 |

首次配置 Node 环境时执行

    npm ci

验证网页构建和测试环境

    npm run build:all
    npm run build:wasm
    node --test tests/*.test.cjs

Rust/WASM 环境需要安装目标工具链

    rustup target add wasm32-unknown-unknown

Rust 模块通过顶层脚本构建：修改 Rust 源码时执行 <code>npm run build:wasm</code> 重新生成 `site/engine/app/terrain-analysis.wasm`（不入库）；模块地图见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)。

Android 环境的详细 SDK、签名和 WebView 说明仍以 [<code>android/README.md</code>](android/README.md) 为准。正式签名密钥、密码和本地 SDK 路径不能提交到仓库。

## 持续集成

GitHub Actions 配置位于 [<code>.github/workflows/ci.yml</code>](.github/workflows/ci.yml)。每次向 `main` 推送或创建 Pull Request 时，CI 会执行以下检查

- Linux 任务使用 Node.js 20 安装锁定依赖，执行 `check:types`、`build:all` 与 `build:wasm`，检查仓库 JS 语法并运行 `verify:package`（含 manifest 校验）、Go 单元测试与双模式/Windows 交叉编译，再跑全量 Node 回归测试并上传日志。
- Windows 任务使用 Node.js 22 在 Windows 上完整跑一遍 `npm ci`、`build:all`、`build:wasm`、`check:types`、`verify:package` 与全量测试。

测试失败会使 CI 失败。基线记录见 [<code>docs/test-baseline.md</code>](docs/test-baseline.md)。

CI 不保存 Android 发布签名，也不生成正式 APK。Android Debug 构建需要 JDK、Android SDK 和 Gradle 环境，发布包按照 [<code>docs/release-checklist.md</code>](docs/release-checklist.md) 执行。

## 面向开发者的项目结构

    planet-simulation/
    ├─ AGENTS.md                    唯一开发与 AI 协作规范总入口（CLAUDE.md 指向本文件）
    ├─ README.md                    项目介绍、运行方式和开发者入口
    ├─ CONTRIBUTING.md              提交、分支、Issue、PR 和社区协作规范
    ├─ LICENSE / NOTICE.md          项目许可证（PolyForm Noncommercial 1.0.0）与第三方声明
    ├─ package.json / tsconfig.json Node.js 依赖、构建命令与 TS 全局配置
    ├─ go.mod                       Go 桌面服务端模块声明
    ├─ .editorconfig / .gitattributes 编码、换行与文本/二进制属性约定
    ├─ .github/workflows/           ci.yml（全平台阻断 CI）与 release.yml（桌面双渠道发版）
    ├─ scripts/                     TS 批量编译、分段拼装、WASM 构建、manifest 生成与统一守门脚本
    ├─ server-go/                   跨平台桌面服务端与单文件自解压渠道（含单元测试）
    ├─ docs/                        工程规范、渠道设计、防漏步 Runbook、存档契约、测试基线与归档
    │  ├─ change-runbooks.md        5 类高频变更防漏步清单
    │  ├─ save-and-rules-contract.md 存档格式与推演规则版本演进契约
    │  ├─ packaging.md              打包与渠道规范（一主三辅）
    │  ├─ source-runtime-map.md     源码、生成产物与 site/ 手工例外唯一映射表
    │  ├─ release-checklist.md      桌面、Android 和 GitHub Release 清单
    │  ├─ test-baseline.md          测试基线与标准验收命令
    │  ├─ ts-rust-refactor.md       TS + Rust 迁移设计与冻结契约
    │  ├─ manual-validation.md      浏览器、地图、城市和 Android 手工验证
    │  ├─ troubleshooting.md        常见故障排查
    │  └─ history/                  历史验收归档（含原 STATE.md 迁移台账）
    │
    ├─ site/                        网页运行树（绝大部分 JS 与 WASM 由构建生成、不入库）
    │  ├─ index.html                首页入口
    │  ├─ app/                      首页、共享导航和平台适配
    │  │  ├─ planet.js              首页星球展示
    │  │  ├─ site.js                首页交互和世界入口
    │  │  ├─ viewport.js            视口和响应式设置
    │  │  ├─ engine-bridge.js       首页与世界引擎之间的通信
    │  │  ├─ globe-shell.js         三维地球页面外层通信
    │  │  ├─ *.css                  首页、字体、主题和 Android 样式
    │  │  ├─ fonts/                 首页字体
    │  │  └─ glyphs/                首页 SVG 图标
    │  │
    │  └─ engine/                   世界生成、推演和地图引擎
    │     ├─ index.html             世界引擎入口
    │     ├─ app/                   引擎界面、导入导出和任务调度
    │     │  ├─ main.js             引擎主界面和 Worker 通信
    │     │  ├─ home.js             世界主页和存档入口
    │     │  ├─ wizard.js           世界生成向导
    │     │  ├─ map.js              地图显示和交互
    │     │  ├─ city.js             城市入口和城市数据交互
    │     │  ├─ world-store.js      世界状态和浏览器存储
    │     │  ├─ world-package.js    世界 ZIP 存档运行文件
    │     │  ├─ map-import.js       图片地图导入
    │     │  ├─ map-image-export.js 完整地图图片导出
    │     │  ├─ map-layer-export.js 图层导出
    │     │  ├─ creation-*.js       世界创建和编辑任务
    │     │  ├─ export-*.js         地图导出任务
    │     │  ├─ *-worker.js         后台 Worker 任务
    │     │  ├─ terrain-analysis.js 地形分析 WASM 的加载和调用
    │     │  ├─ terrain-analysis.wasm Rust 地形分析运行文件
    │     │  └─ ui/                 引擎界面图片
    │     │
    │     ├─ core/                  世界生成和文明推演核心逻辑
    │     │  ├─ planet.js           星球和地形基础数据
    │     │  ├─ noise.js             随机噪声和种子计算
    │     │  ├─ climate.js           气候计算
    │     │  ├─ hydro.js             水系和湖泊
    │     │  ├─ terrain-*.js         地形、海岸和高度图处理
    │     │  ├─ human-*.js           人口、经济、军事基础和人类规则
    │     │  ├─ religions.js         宗教规则
    │     │  ├─ military.js          军事和战争
    │     │  ├─ navigation*.js       地图导航和陆路交通
    │     │  ├─ life*.js             人物生命、经历和叙事
    │     │  ├─ creation*.js         世界创建流程
    │     │  ├─ render.js             世界数据渲染
    │     │  ├─ worker.js             世界推演 Worker 入口
    │     │  └─ history/              日期、地区、领土、政权、行政、城市和宗教历史
    │     │
    │     ├─ city/                  城市资料库和城市相关数据
    │     ├─ citygen/               独立城市生成器
    │     │  ├─ app.js              城市生成器入口
    │     │  ├─ assets/             城市生成和绘制模块
    │     │  └─ city-maps/          城市地图 JSON 样例和目录
    │     ├─ town/                  城市内部地图和建筑地块
    │     ├─ globe/                 三维地球页面和运行资源
    │     │  └─ celestial/          行星、卫星、恒星和云层纹理
    │     ├─ evidence/              人文编辑和证据展示界面
    │     │  ├─ assets/             纸张、边框、图钉、夹子和墙面素材
    │     │  └─ fonts/              证据展示字体
    │     ├─ docs/                  引擎内部说明
    │     └─ licenses/              网页依赖许可
    │
    ├─ src/                        全部手写源码（按领域分目录，归属见 AGENTS.md 第 1 节）
    │  ├─ sim/                     自然模拟：行星、气候、水文、渲染、worker、creation、noise
    │  ├─ society/                 社会与历史：society、polity、military、life、命名、日期
    │  ├─ ui/                      页面层：main、map、timeline、creation-studio、导出
    │  ├─ town/、citygen/          城市生成
    │  ├─ globe/                   三维地球（ES 模块，构建为 globe-bundle.js）
    │  ├─ kernels/                 纯计算内核抽象（noise-core）
    │  ├─ terrain-analysis/        Rust 地形分析模块
    │  │  └─ src/                  海岸场、优先洪水和 WASM 导出接口
    │  ├─ rust-kernel/             WASM 绑定接口表（kernel-abi.ts）
    │  └─ 根目录小模块            world-package.ts、coast-field.ts、coast-noise.ts、
    │                             map-image-export.ts、map-layer-export.ts、native-download.ts、
    │                             viewport.ts、naming.ts、life-text.ts、life-story.ts 等
    │
    ├─ tests/                      Node.js 回归测试和测试夹具
    ├─ windows/                    Windows 本地 HTTP 服务
    │  └─ server.py
    └─ android/                    Android WebView 容器和 Gradle 配置
       ├─ src/cn/planet/world/     Android 原生入口
       ├─ assets/                  下载桥接和第三方许可
       ├─ res/                     应用图标和资源
       └─ README.md                Android 构建和签名说明

### 运行入口之间的关系

Windows 启动 [<code>windows/server.py</code>](windows/server.py)，服务器将 [<code>site/</code>](site/) 作为网页根目录。浏览器首先加载 [<code>site/index.html</code>](site/index.html)，首页脚本位于 <code>site/app/</code>。用户进入世界后，页面通过通信打开 <code>site/engine/index.html</code>。

世界引擎页面按顺序加载 <code>site/engine/core/</code>、<code>site/engine/app/</code>、<code>site/engine/town/</code> 和 <code>site/engine/evidence/</code> 中的模块。世界生成和历史推演运行在 <code>site/engine/core/worker.js</code> 中，地图界面和用户操作主要由 <code>site/engine/app/</code> 负责。

三维地球页面是 <code>site/engine/globe/globe.html</code>。主页面将自然地表、专题纹理和天文配置通过页面消息传入，三维渲染运行在 <code>globe-bundle.js</code> 中。

城市生成器页面是 <code>site/engine/citygen/index.html</code>，城市内部地图页面是 <code>site/engine/town/lab.html</code>。两者共享部分城市布局和建筑模块。

Android 构建会把根目录的 <code>site/</code> 复制到 APK 的 <code>assets/site/</code>，并由 <code>android/src/cn/planet/world/MainActivity.java</code> 提供 WebView 资源映射、系统文件选择器和下载保存桥接。

### 开发源代码和发布文件

手写源码全部在 <code>src/</code>（按 sim/society/ui/town/citygen/globe 等领域分目录），<code>site/</code> 是运行树：绝大部分 JS 由构建生成、不入库，克隆后先跑 <code>npm run build:all</code> 才能运行。修改功能改 <code>src/</code> 对应源文件；领域归属与提交前检查见 [<code>AGENTS.md</code>](AGENTS.md)。

| 开发源文件 | 运行文件 | 构建命令或产物关系 |
| --- | --- | --- |
| <code>src/globe/entry.js</code> 及其依赖 | <code>site/engine/globe/globe-bundle.js</code> | <code>npm run build:globe</code> |
| <code>src/world-package.ts</code> | <code>site/engine/app/world-package.js</code> | <code>npm run build:world-package</code> |
| <code>src/coast-field.ts</code> | <code>site/engine/core/coast-field.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/coast-noise.ts</code> | <code>site/engine/core/coast-noise.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/map-image-export.ts</code> | <code>site/engine/app/map-image-export.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/map-layer-export.ts</code> | <code>site/engine/app/map-layer-export.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/viewport.ts</code> | <code>site/app/viewport.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/town/*.ts</code> | <code>site/engine/town/*.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |
| <code>src/sim/*.ts</code> 及 <code>parts/</code> 分段 | <code>site/engine/core/*.js</code> | `build:ts` + `build:sim-parts` 拼装（worker、creation、noise、climate、hydro、planet、render） |
| <code>src/society/*.ts</code> 及 <code>parts/</code> 分段 | <code>site/engine/core/*.js</code>、`history/*.js` | `build:ts` + `build:society-parts` 拼装（society、polity） |
| <code>src/ui/*.ts</code> 及 <code>parts/</code> 分段 | <code>site/engine/app/*.js</code> | `build:ts` + `build:ui-parts` 拼装（main、map、timeline、creation-studio） |
| <code>src/citygen/*.ts</code> | <code>site/engine/citygen/*.js</code> | `npm run build:ts` 生成（不入库） |
| <code>src/town/*.ts</code>（头部与 lab） | <code>site/engine/town/town-worker.js</code>、<code>town-lab.js</code> | `build:town-worker` / `build:town-lab` 生成 |
| <code>src/terrain-analysis/src/*.rs</code> | <code>site/engine/app/terrain-analysis.wasm</code> | `npm run build:wasm` 编译产物（不入库） |
| <code>src/native-download.ts</code> | <code>android/assets/native-download.js</code> | `npm run build:ts` 生成（不入库，CI 构建后测试） |

<code>site/</code> 下仍有少量手工维护文件（数据表、第三方库切分段、外壳脚本、evidence 照片墙、部分 town 数据模块及全部页面与样式资源），清单见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)；其余 JS 一律改 <code>src/</code> 源文件后重新构建，不要直接改生成运行文件。

完整的源码、运行文件和构建产物关系见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)。

## 测试

项目使用 Node.js 内置测试运行器。可以在仓库根目录执行

    node --test tests/*.test.cjs

测试覆盖文明建国、文化标题、历史 Worker 数据传输、人物生涯、军事、政权复兴、统治者命名、宗教特征和世界存档导入。

提交代码时请记录完整测试命令、通过数量、失败数量和失败原因。涉及地图、城市、Android 或三维地球的改动，还需要补充对应的手工验证步骤。

测试基线和已知失败项见 [<code>docs/test-baseline.md</code>](docs/test-baseline.md)。测试基线变化时，应先更新该文档，再在 Pull Request 中说明原因。

## 存档和兼容性

世界存档包含推演设置、地图输入、编辑稿、人物、标记和资料库信息。读取存档时，项目会根据保存的种子和设置重新推演，因此不同版本可能产生不同的政治历史结果。已保存的人物经历以存档内容为准。

发布或升级前请导出重要世界、城市和资料库。导入旧存档后建议另存为当前版本的 ZIP 文件。

## 第三方资源和许可

第三方依赖和素材的许可声明位于以下目录

- [<code>site/engine/licenses/</code>](site/engine/licenses/)
- [<code>site/engine/globe/</code>](site/engine/globe/)
- [<code>android/assets/licenses/</code>](android/assets/licenses/)
- [<code>site/app/fonts/</code>](site/app/fonts/)
- [<code>site/engine/evidence/fonts/</code>](site/engine/evidence/fonts/)

项目源码使用根目录的 <code>LICENSE</code> 文件中的 PolyForm Noncommercial License 1.0.0。项目其余第三方源码、字体、图片、纹理和其他资源仍然受各自许可证约束。贡献者提交第三方代码、字体、图片、纹理或其他资源前，必须确认许可证允许项目使用和再分发，并在对应目录补充许可说明。

## 许可证和署名

项目源码使用 [<code>PolyForm Noncommercial License 1.0.0</code>](LICENSE)。项目允许协议范围内的非商业使用、研究、修改和分发。商业用途需要获得版权所有者的单独书面授权。

基于本项目源码制作并公开发布的软件、网站、视频、文章、教程、演示或其他宣传材料，应在明显位置注明项目名称和源码地址。具体署名要求见 [<code>NOTICE.md</code>](NOTICE.md)。第三方字体、纹理、图片、代码和依赖仍然受各自许可证约束。

## 验证、性能和故障排查

- 浏览器、地图、城市、三维地球和 Android 手工验证见 [<code>docs/manual-validation.md</code>](docs/manual-validation.md)。
- 性能记录方法和固定场景见 [<code>docs/performance-baseline.md</code>](docs/performance-baseline.md)。
- 常见运行、构建、存档和 Android 问题见 [<code>docs/troubleshooting.md</code>](docs/troubleshooting.md)。

## 参与贡献

提交代码前请阅读 [<code>CONTRIBUTING.md</code>](CONTRIBUTING.md)。其中包含提交署名、Conventional Commits、分支、Issue、Pull Request、代码风格、代码审查、版本发布和自动化检查规范。

版本发布按照 [<code>docs/release-checklist.md</code>](docs/release-checklist.md) 执行。该清单覆盖版本号、构建产物、存档兼容性、Windows 包、Android APK、许可文件和发布说明。

## 项目链接

- [GitHub 仓库](https://github.com/yuuranku/planet-simulation)
- [GitHub Releases](https://github.com/yuuranku/planet-simulation/releases)

## 全端本地诊断系统

本分支构建的网页版、桌面本地服务页面和 Android WebView 共用诊断功能。系统在本机记录最近的操作阶段、错误类型和恢复结果。前台操作中断后，在同一浏览器、同一网址和端口重开，可能看到「上次运行可能意外中断」。目前无法确认原生进程是否崩溃。已发布的旧安装包不含这项改动。

### 如何反馈问题

1. 点击总览右上角「帮助与反馈」。地图里可点左侧信息图标，或在引擎菜单中选择「帮助与反馈」。引擎启动失败也可以从总览导出。
2. 选择本次运行、查看上一次运行或选择历史记录。遇到画面异常时，先点「报告刚刚的问题」冻结最近操作。可以展开「预览报告摘要」。
3. 点「导出诊断包」，检查下载结果。中断提示上的同名按钮可直接导出。下载失败或取消后，记录仍在，也可以「复制简要报告」。
4. 检查 ZIP 里的「报告摘要.txt」和其他文本，另附操作步骤、预期和实际结果，私下交给项目维护者。请勿把个人信息或未经检查的附件贴到公开 Issue。

页面加载后可以离线导出。诊断包不含世界存档、截图、完整网址或个人文件路径。**不会自动上传**。在「帮助与反馈」中可暂停记录、恢复记录或单独清空诊断记录。存储不可用时会根据已确认的偏好决定是否保留本次运行，清空失败会明确提示。详见[记录范围与离线解析](docs/local-diagnostics.md)。
