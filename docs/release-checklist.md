# 发布清单

本文档用于 Windows 发布包、Android APK 和 GitHub Release。发布前按顺序完成检查，并在发布说明中记录已知问题。渠道定义、包格式（`manifest.json`）、版本单一来源与统一校验要求见 [<code>docs/packaging.md</code>](packaging.md)。

## 1. 版本准备

- [ ] 确认版本号遵循项目版本策略，例如 `1.6.3`。
- [ ] 版本单一来源是 `src/ui/config.ts` 的 `APP_VERSION`；同步检查网页标题、生成的 `site/engine/app/config.js`（不入库，由 `build:all` 生成）、`windows/server.py`、Android `versionName` 和相关发布说明。
- [ ] Android `versionCode` 已递增。
- [ ] 检查 README 和 Android 文档中的运行说明。
- [ ] 创建发布分支或从已审核的提交创建发布标签。

## 2. 依赖和构建

- [ ] 使用干净工作区执行 `npm ci`。
- [ ] 执行 `npm run build:all`（全部网页运行文件；生成产物不入库，发布打包必须在构建之后）。
- [ ] 配置 Rust 的 `wasm32-unknown-unknown` 目标并执行 `npm run build:wasm`，确认 `site/engine/app/terrain-analysis.wasm` 非空。
- [ ] 检查 7 个关键产物齐全且非空：`site/index.html`、`site/engine/index.html`、`site/engine/core/worker.js`、`site/engine/core/history/polity.js`、`site/engine/globe/globe-bundle.js`、`site/engine/app/world-package.js`、`site/engine/app/terrain-analysis.wasm`。
- [ ] 执行 `npm run verify:package`（统一校验：全位点版本一致、5 HTML 与 2 Worker 引用存在、全链路缓存戳、三表与 ABI 守门）；对每个包再带 `--manifest <stage>/manifest.json` 复验哈希一致。
- [ ] 检查 `site/` 中的脚本、样式、字体、纹理、WASM 和资源清单完整。

## 3. 自动化测试

- [ ] 执行 `node --test tests/*.test.cjs`。
- [ ] 记录通过数量、失败数量和失败原因。
- [ ] 确认已知失败项与 [<code>docs/test-baseline.md</code>](test-baseline.md) 一致。
- [ ] 如果本次修复了测试基线，先更新测试基线文档。CI 全部任务（Node 构建、Rust 编译检查、测试基线、Windows 构建）在合并前必须全绿，没有非阻断任务。

## 4. Windows 验证

- [ ] 执行 `python windows/server.py --no-browser`，或用 Go 服务端 `go run ./server-go --no-browser`（桌面 ZIP 内的 `planet-server` 为同一实现）。
- [ ] 打开首页并进入世界引擎。
- [ ] 创建一个随机世界。
- [ ] 打开地图、专题图层和历史时间线。
- [ ] 验证世界 ZIP 导入和导出。
- [ ] 验证地图图片和图层导出。
- [ ] 检查浏览器控制台和本地服务输出没有新增错误。
- [ ] 桌面发布包只包含发布需要的文件，不包含密钥、缓存、日志和开发依赖。

## 5. Android 验证

- [ ] 在 `android/` 目录执行 `gradle assembleDebug`。
- [ ] 确认 `site/` 被复制到 APK 的 `assets/site/`。
- [ ] 确认入口页面注入了 `native-download.js`。
- [ ] 确认 `android/AndroidManifest.xml` 与 `MainActivity.java` 保持默认横屏（`sensorLandscape`），在 Android 8.0 或更高版本设备上启动即默认横屏并支持左右翻转切换。
- [ ] 验证文件选择器导入图片和世界存档。
- [ ] 验证世界、城市和资料库文件保存。
- [ ] 验证地图、城市和三维地球页面。
- [ ] 正式发布使用仓库外的发布签名和密码。

## 6. 存档兼容性

- [ ] 导入当前版本生成的世界 ZIP。
- [ ] 导入项目声明支持的旧规则存档。
- [ ] 验证底图、编辑稿、人物、改名、标记和资料库信息。
- [ ] 检查重新推演后的政治历史变化是否符合当前版本说明。
- [ ] 对重要世界、城市和资料库完成备份。
- [ ] 在发布说明中写明存档兼容性和迁移要求。

## 7. 许可和发布包

- [ ] 检查 `site/engine/licenses/` 和 `android/assets/licenses/` 内容完整。
- [ ] 检查新加入的字体、纹理、图片、代码和依赖都有来源及许可说明。
- [ ] 发布包不包含密码、签名文件、个人路径、用户存档、调试日志和临时文件。
- [ ] GitHub Release 附件：桌面免安装 ZIP（`planet-simulation-*.zip`）、单文件自解压版（`planet-server-*`）、桌面窗口版（`planet-app-*`）（均为 Windows/macOS/Linux × amd64/arm64、共享同一次构建的 payload）与唯一汇总校验文件 `sha256sums.txt` 由 `.github/workflows/release.yml` 在推送版本 tag 时自动构建并单次挂到同一 Release；Android APK 仍手工上传。手工「Windows 便携 ZIP」渠道已取消（见 `docs/packaging.md`），不要再手工上传该形态。工作流在打包前先执行 `npm ci`、`build:all` 与 `build:wasm` 并校验核心 JS 与 WASM 齐全；正式发布前可先手动触发 workflow_dispatch 试打包（只构建不上传），确认日志无关键文件缺失。所有桌面附件的 SHA-256 统一汇总在 `sha256sums.txt`。
- [ ] 桌面包抽查：ZIP 解压后直接运行 `planet-server`（Windows 为 `.exe`），确认能打开首页并进入世界引擎，关闭窗口即停止；单文件渠道另抽查新旧两版各一次——新版按 `payload-<版本>-<哈希8>/` 独立目录释放、旧版目录保留共存互不覆盖，同端口重启后存档仍在。macOS 未签名二进制首次打开需右键「打开」。
- [ ] 发布说明包含变更、兼容性、已知问题、构建提交和验证结果。
- [ ] 发布后从 Release 下载文件，做一次干净环境安装验证。

## 模组兼容与恢复

- [ ] 网页与 WASM 构建完成后核对 `mod-catalog.json`、七个入口、Service Worker 的 MIME 与更新流程。无模组的游戏不得依赖模组启动服务。
- [ ] 使用[人工回归清单](manual-validation.md)留存旧世界、组合升级备份、代码包信任、回原版、跨端口缺包恢复、清理及离线重启证据。
- [ ] Android 执行 `gradle testDebugUnitTest assembleDebug`，核对 APK 模板和下载桥。附真机的确认、取消、进程中断、故障恢复及重复启动传输量记录。单独列明未测机型和失败项目。
