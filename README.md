# 星球推演 · 世界生成器

星球推演是一个离线运行的架空世界生成与探索工具。项目从随机种子、高度图或海陆配色图生成星球，再逐层推演地形、气候、水系、人口、文明、宗教、国家、城市、军事和人物历史。Windows 便携版与 Android 应用共用同一套网页界面和世界推演引擎。

项目适合以下场景

- 生成具有地理、气候和水文关系的架空星球。
- 观察文明从聚落发展为国家，再沿时间轴查看政权、领土、城市和人物的变化。
- 使用专题图、三维地球、城市地图和城市内部地图探索世界。
- 导入自己的高度图或海陆配色图，保存并继续编辑世界。
- 将地图和图层导出为图片，或导出世界、城市和资料库存档。

## 当前版本

当前版本为 **1.6.4.2**，提供网页版、Windows 便携版和 Android 安装包。本版改进了平原河曲、手绘河道、类地气候和地理专题图。

1.6.4.2 修复了重摇气候后应用地形与水系草稿失败的问题，复验了空白地图、图纸导入和程序生成。

- 在“编辑 → 湖泊与水系”点源头和下游位置画河，末端可以接入海岸、湖岸或另一条河。选中两节点之间的河段可直接输入河宽（米），下游河段也可选择随流量自动变化。地图缩小时用可辨认的线宽绘制，放大后按地面宽度显示。手绘河线不额外刻出河谷。拖动天然河的节点会直接替换原河道，输入米数时实时预览粗细，按回车或离开输入框即可保存该段宽度。划过可见河线可截断来水。画湖时，已有水面与新画湖区共用连续岸线。
- 新建世界预选类地条件。在第 18 题勾选“分别调节冷热与水汽”，即可在保持温度的同时单独改变水汽，也可组合两个偏移。
- 切换专题时先显示所选地图，再补上高清细节。A5 土壤分析保留土斑内部的底色，相邻土类在边缘按深浅、宽窄逐渐过渡。放大后可以追踪交界，点读仍可查该格土类。群系、气候和文明影响图也保留交界处的颜色渐变。
- 城市内的院道按临街入口衔接庭院与建筑门前，交叉口和转角共用连续的石板铺面。
- 历史政权图与 B6 国家疆域共用国家底色。拖动时间线或切回疆域图时，可以按颜色追踪同一个国家。属国保留自己的底色，B6 图例用宗主色描边。
- 在“地图 → 专题 → 地理”切换九张地理图。展开图例可查看当前世界的气候面积占比、群系分布或主要流域的汇水面积。

### 季风、洋流和适居条件

进入“地图 → 专题 → 季风与洋流”。“季风风场”显示当前季节吹向陆地或海洋的风分量；“洋流与沿岸气温”显示暖流和寒流在海面及沿岸造成的温度偏移。C4 单独绘制暖红、寒蓝的洋流线束，箭头标出流向，放大后可以追踪次一级的流线。切换四季可对照同一地点的气温与降水。

在柯本气候图指向陆地，可查最暖月、最冷月、月均温超过 10 °C 的月份数和夏冬代表季雨量。月温由四季估算。划分阈值参照 [Beck 等的柯本–盖格分类表](https://www.nature.com/articles/s41597-023-02549-6)。冬干的冷大陆气候按暖季长短和冬季严寒程度细分，点读同时列出当地季风是否出现明显反转。

同样的年雨量可以形成不同的土壤和适居条件。推演将四季降水与当季温度配对，分别估算生长季缺水、湿季过量降水与冷热压力。河流与湖泊使用同一份逐季降水、融雪和蒸散收支。作物缺水时段的实际河流流量、土壤肥力及坡度，共同影响农业与宜居评分。

专题交界的颜色会相互融合。切换不同专题时，点读始终使用指针所在格的气候、土壤、群系和流域。人口图另列出平滑后的邻域密度，便于对照图面颜色。

类地天文参数参照 [NASA 地球资料](https://science.nasa.gov/earth/facts/)。模型中海陆受热差和洋流热输送的物理依据见[美国国家气象局季风说明](https://www.weather.gov/twc/MonsoonInfo)与 [NOAA 洋流说明](https://oceanservice.noaa.gov/facts/current.html)。

### 运行 Windows 便携版或 Android 版

Windows 64 位便携版已附运行时。将整个便携 ZIP 解压到本机文件夹，再双击 `启动世界生成器.cmd`；浏览器打开后保持启动窗口运行。Android 用户可在手机上打开本版 APK 安装，应用默认横屏，支持左右两个横屏方向。需要把世界带到其他设备时，可在应用内将世界导出为存档。

### 运行网页发布 ZIP

解压后，将含有 `index.html`、`app/` 和 `engine/` 的目录设为静态网站根目录。使用支持 Web Workers 和 WebAssembly 的现代浏览器，通过本机 HTTP 或 HTTPS 地址打开首页。静态服务需将 `.wasm` 文件作为 `application/wasm` 提供。已安装 Python 3 的用户可在该目录运行 `python -m http.server 18860 --bind 127.0.0.1`，再打开 <http://127.0.0.1:18860/>。

下文所述的 `site/` 对应本包根目录。Windows 启动器、Android 工程、源码构建及测试目录属于完整开发仓库。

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

- Windows 通过 Python 本地静态服务运行网页。
- Android 通过 WebView 加载共享的 <code>site/</code> 网页资源。
- Android 支持系统文件选择器处理世界和图片导入，使用原生桥接处理文件保存。
- Android 支持 Android 8.0 及以上版本，具体构建条件见 [<code>android/README.md</code>](android/README.md)。

## 下载和运行发布版

发布包可以从 [GitHub Releases](https://github.com/yuuranku/planet-simulation/releases) 获取。

Windows 版本需要完整解压 ZIP，然后运行压缩包中的 <code>启动世界生成器.cmd</code>。运行期间请保持启动窗口开启。程序默认在本机 <code>127.0.0.1:18860</code> 端口提供网页服务。

Android 版本以 APK 形式安装。覆盖安装需要使用相同的应用包名和发布签名。

世界数据保存在当前设备的浏览器或应用存储中，安装包不包含用户存档。更新应用或更换设备前，请导出需要保留的世界文件、城市存档以及种族、文化和宗教资料库。

## 从源码运行

### Windows 和浏览器

需要 Python 3。在仓库根目录执行

    python windows/server.py

然后访问 <code>http://127.0.0.1:18860/</code>。服务器只监听本机，并将 <code>site/</code> 作为网站根目录。网页运行所需的脚本、样式、字体、图片、纹理和 WebAssembly 文件已经包含在仓库中，直接运行网页不需要先安装 Node.js。

### Node.js 构建

需要 Node.js 和 npm。安装依赖

    npm ci

当前提供的构建命令如下

| 命令 | 作用 | 输入 | 输出 |
| --- | --- | --- | --- |
| <code>npm run build:globe</code> | 构建三维地球模块 | <code>src/globe/entry.js</code> 及其依赖 | <code>site/engine/globe/globe-bundle.js</code> |
| <code>npm run build:world-package</code> | 构建世界存档模块 | <code>src/world-package.ts</code> | <code>site/engine/app/world-package.js</code> |

仓库还保存了 Rust 地形分析模块的源代码和已经生成的 <code>site/engine/app/terrain-analysis.wasm</code>。当前顶层 <code>package.json</code> 没有提供 Rust/WASM 的自动构建命令。修改 Rust 模块时，需要按照本地 Rust 和 WebAssembly 工具链配置单独构建，并确认生成的 WASM 文件能够被网页引擎加载。

### Android 构建

Android 构建需要 JDK 17、Android SDK Platform 35、Android SDK Build Tools，以及 Gradle 8.9。构建前请阅读 [<code>android/README.md</code>](android/README.md)。在 <code>android/</code> 目录执行

    gradle assembleDebug

调试 APK 位于 <code>android/build/outputs/apk/debug/</code>。正式发布需要使用项目原发布密钥签名，密钥和密码必须保存在仓库之外。

## 开发环境基线

项目的网页运行文件已经提交到仓库，直接运行 Windows 本地服务不需要 Node.js。修改源码、重新生成发布文件或执行完整验证时，建议使用以下环境。

| 工具 | 基线版本 | 用途 |
| --- | --- | --- |
| Windows | Windows 10 或更高版本 | 本地服务和 Android 开发环境 |
| Node.js | 20 LTS 或更高版本 | npm 依赖、esbuild 和 Node 测试 |
| npm | 随 Node.js 提供的版本 | 按 `package-lock.json` 安装依赖 |
| Python | Python 3.10 或更高版本 | Windows 本地 HTTP 服务 |
| Rust | stable 工具链 | Rust 地形分析模块 |
| Rust target | `wasm32-unknown-unknown` | 生成地形分析 WebAssembly |
| JDK | 17 | Android 构建 |
| Android SDK Platform | 35 | Android 编译 |
| Android Build Tools | 35.x | Android 打包 |
| Gradle | 8.9 | Android 构建 |

首次配置 Node 环境时执行

    npm ci

验证网页构建和测试环境

    npm run build:globe
    npm run build:world-package
    node --test tests/*.test.cjs

Rust/WASM 环境需要安装目标工具链

    rustup target add wasm32-unknown-unknown

Rust 模块当前没有接入顶层 npm 构建脚本。修改 Rust 源码时，需要根据 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md) 生成并检查对应的 `site/engine/app/terrain-analysis.wasm`。

Android 环境的详细 SDK、签名和 WebView 说明仍以 [<code>android/README.md</code>](android/README.md) 为准。正式签名密钥、密码和本地 SDK 路径不能提交到仓库。

## 持续集成

GitHub Actions 配置位于 [<code>.github/workflows/ci.yml</code>](.github/workflows/ci.yml)。每次向 `main` 推送或创建 Pull Request 时，CI 会执行以下检查

- 使用 Node.js 20 安装锁定依赖。
- 检查仓库中的 JavaScript 和 CommonJS 测试文件语法。
- 构建三维地球 bundle 和世界存档 bundle。
- 检查 Rust 地形分析 crate 能否通过 `wasm32-unknown-unknown` 目标的编译检查。
- 执行 Node.js 回归测试并上传原始日志。

当前历史规则测试存在已知失败项，详细记录在 [<code>docs/test-baseline.md</code>](docs/test-baseline.md)。在这些失败修复前，CI 会执行测试并保留日志，但测试基线任务允许失败。构建、语法检查和 Rust 编译检查仍会阻断 Pull Request。测试恢复后，应移除工作流中的非阻断设置。

CI 不保存 Android 发布签名，也不生成正式 APK。Android Debug 构建需要 JDK、Android SDK 和 Gradle 环境，发布包按照 [<code>docs/release-checklist.md</code>](docs/release-checklist.md) 执行。

## 面向开发者的项目结构

    planet-simulation-main/
    ├─ README.md                    项目介绍、运行方式和开发者入口
    ├─ CONTRIBUTING.md              提交、分支、Issue、PR 和发布规范
    ├─ package.json                 Node.js 依赖和构建命令
    ├─ package-lock.json            Node.js 依赖锁定文件
    ├─ .editorconfig                编辑器编码、换行和缩进约定
    ├─ .gitignore                   构建产物、本地状态和敏感文件忽略规则
    ├─ .gitattributes               文本和二进制文件属性
    ├─ .github/workflows/ci.yml     GitHub Actions 构建、语法、Rust 和测试检查
    ├─ docs/                        测试基线、源码映射和发布清单
    │  ├─ test-baseline.md          测试基线和已知失败项
    │  ├─ source-runtime-map.md     源码、运行文件和构建产物映射
    │  ├─ release-checklist.md      Windows、Android 和 GitHub Release 清单
    │  ├─ manual-validation.md      浏览器、地图、城市和 Android 手工验证
    │  ├─ performance-baseline.md   固定场景性能记录方法
    │  └─ troubleshooting.md        常见故障排查
    │
    ├─ site/                        可直接运行的网页发布树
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
    ├─ src/                        部分模块的开发源代码
    │  ├─ globe/                   三维地球构建入口和模块
    │  ├─ town/                    城市内部绘制的 TypeScript 源文件
    │  ├─ terrain-analysis/        Rust 地形分析模块
    │  │  └─ src/                  海岸场、优先洪水和 WASM 导出接口
    │  ├─ world-package.ts         世界存档源文件
    │  ├─ map-image-export.ts      地图图片导出源文件
    │  ├─ map-layer-export.ts      图层导出源文件
    │  ├─ coast-field.ts           海岸场 WASM 调用源文件
    │  ├─ coast-noise.ts           海岸噪声源文件
    │  ├─ native-download.ts       Android 下载桥接源文件
    │  └─ viewport.ts              视口源文件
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

<code>site/</code> 是可以直接运行的网页树。<code>src/</code> 只保存部分模块的开发源代码，修改某个功能前需要确认该模块的源文件、构建命令和 <code>site/</code> 中运行文件之间的关系。

| 开发源文件 | 运行文件 | 构建命令或产物关系 |
| --- | --- | --- |
| <code>src/globe/entry.js</code> 及其依赖 | <code>site/engine/globe/globe-bundle.js</code> | <code>npm run build:globe</code> |
| <code>src/world-package.ts</code> | <code>site/engine/app/world-package.js</code> | <code>npm run build:world-package</code> |
| <code>src/coast-field.ts</code> | <code>site/engine/core/coast-field.js</code> | 当前由仓库中的对应运行文件提供 |
| <code>src/coast-noise.ts</code> | <code>site/engine/core/coast-noise.js</code> | 当前由仓库中的对应运行文件提供 |
| <code>src/map-image-export.ts</code> | <code>site/engine/app/map-image-export.js</code> | 当前由仓库中的对应运行文件提供 |
| <code>src/map-layer-export.ts</code> | <code>site/engine/app/map-layer-export.js</code> | 当前由仓库中的对应运行文件提供 |
| <code>src/viewport.ts</code> | <code>site/app/viewport.js</code> | 当前由仓库中的对应运行文件提供 |
| <code>src/town/*.ts</code> | <code>site/engine/town/*.js</code> | 城市绘制运行文件 |
| <code>src/terrain-analysis/*.rs</code> | <code>site/engine/app/terrain-analysis.wasm</code> | Rust/WASM 编译产物 |
| <code>src/native-download.ts</code> | <code>android/assets/native-download.js</code> | Android 下载桥接运行文件 |

部分 <code>site/engine/</code> 核心 JavaScript 目前只以发布树中的运行文件形式存在，修改时应直接阅读对应的 <code>site/engine/</code> 文件，并在 PR 中说明验证方式。

完整的源码、运行文件和构建产物关系见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)。

## 测试

项目使用 Node.js 内置测试运行器。可以在仓库根目录执行

    node --test tests/*.test.cjs

测试覆盖文明建国、文化标题、历史 Worker 数据传输、人物生涯、军事、政权复兴、统治者命名、宗教特征和世界存档导入。

部分历史规则测试仍依赖旧版生成数据夹具。提交代码时请记录完整测试命令、通过数量、失败数量和失败原因。涉及地图、城市、Android 或三维地球的改动，还需要补充对应的手工验证步骤。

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
