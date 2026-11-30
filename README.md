# 星球推演 · 世界生成器

星球推演是一个离线的架空世界生成与探索工具。你可以从随机种子、高度图或海陆配色图生成星球，逐层查看地形、气候、河湖、国家与城市，再沿时间轴观察文明、政权和人物的演变。Windows 便携版与 Android 应用共用同一套地图与推演引擎。

## 1.6.0 更新

- 优化世界地图和城市地图的交互。安卓端支持单指拖动、双指缩放，并改进了小屏布局。
- 细化城市中宫殿、神殿、书院等特殊地块的建筑、庭院、步道与入口，修复地块只显示地名而缺少建筑的情况。
- 修复桥梁跨海、道路穿越城墙、山地郊外道路断连，以及山地城市的地块和码头布置。城市道路恢复原版绘制样式。
- 地图支持导出 PNG、JPG 和 WebP。国界、省界、道路和城市可分别导出为透明 PNG，用于叠图。专题图导出 PNG 时可将海洋和湖泊设为透明。

## 下载安装

从 [GitHub Releases](https://github.com/yuuranku/planet-simulation/releases) 下载对应版本。

- **Windows 便携版**。完整解压 ZIP，双击 `启动世界生成器.cmd`。使用时请保持启动窗口开启。
- **Android APK**。支持 Android 8.0 及以上。覆盖安装需要相同的应用包名和发布签名。

世界保存在当前设备的浏览器或应用中。更新或更换设备前，建议导出世界文件、城市存档以及需要保留的种族、文化和宗教库。读取世界时会按保存的种子和设置重新推演，政治历史可能随版本变化。已保存的人物经历仍以存档为准。

## 从源码运行

使用 Python 3 运行 `python windows/server.py`，然后打开 `http://127.0.0.1:18860/`。服务仅监听本机。`site/` 已包含网页运行所需的脚本与资源，无需先安装 Node.js。

- `site/` 包含应用界面、世界生成与城市地图引擎。
- `src/` 包含交互、地图导出和城市生成的 TypeScript 模块，以及编译为 WebAssembly 的 Rust 地形分析模块。
- `windows/` 包含本机启动服务。`android/` 包含安卓 WebView 容器与 [构建说明](android/README.md)。
- 三维地球的构建入口位于 `src/globe/`。修改入口后可使用 `npm ci` 安装依赖，再运行 `npm run build:globe`。

`tests/` 中有部分历史规则测试仍使用旧版生成数据夹具。

第三方许可与素材声明见 [`site/engine/licenses/`](site/engine/licenses/)、[`site/engine/globe/`](site/engine/globe/) 和 [`android/assets/licenses/`](android/assets/licenses/)。项目其余源码的授权条款尚未指定。
