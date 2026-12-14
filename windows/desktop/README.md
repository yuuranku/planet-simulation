# Windows 独立窗口原型

本客户端用 C#、.NET 10 WPF 和 Microsoft Edge WebView2 显示仓库中的 `site/`。网页、世界引擎、城市和三维球体共用固定来源 `https://planet-simulation.example/`，发布时将同一提交的 `site/` 原样复制到 EXE 旁。默认 WebView2 用户数据目录为 `%LOCALAPPDATA%\PlanetSimulation\WebView2`，与程序文件分开，且不会读取便携版或浏览器配置。

## 环境与构建

需要 Windows x64、`global.json` 固定的 .NET SDK 10.0.405、Microsoft Edge WebView2 Evergreen Runtime。项目通过 `packages.lock.json` 锁定 `Microsoft.Web.WebView2`，未添加其他 NuGet 依赖。

在 PowerShell 中从本目录构建：

```powershell
dotnet restore --locked-mode
dotnet publish -c Release --no-restore -o ../../dist/windows-desktop-publish
& ../../dist/windows-desktop-publish/PlanetSimulation.exe
```

若使用仓库内的 SDK，可将 `dotnet` 替换为 `../../.local/windows-tools/dotnet-10.0.405/dotnet.exe`。分发或手工复制时保留整个发布目录，不能只复制 EXE。此版本为目录式自包含发布，运行时仍需要 WebView2 Evergreen Runtime。
Microsoft.Web.WebView2 NuGet 包的许可随客户端发布在 `licenses/Microsoft.Web.WebView2-LICENSE.txt`；项目自有许可和声明也会复制到发布目录。

## 隔离测试配置

验收客户端数据时必须使用新建的专用目录，避免读写默认的用户资料。仅在命令行显式提供 `--test-profile <绝对路径>` 时，客户端才会将 WebView2 配置改到该目录；未提供时仍使用上面的固定默认目录。测试目录不能等于默认目录。

```powershell
$profile = Join-Path $env:TEMP 'PlanetSimulation-Desktop-Test'
& ../../dist/windows-desktop-publish/PlanetSimulation.exe --test-profile $profile
```

隔离配置可反复用于单实例、文件导入导出、关闭确认和重启持久化测试。不要将测试存档、测试配置或运行日志提交到 Git。

## 第一阶段验证场景

1. 在隔离配置中启动，确认首页版本、固定 HTTPS 来源、内置资源和 WebView2 Runtime。
2. 断开外网后打开首页及引擎，创建世界并检查 Worker、WASM、内置地球 ZIP 的本地加载。
3. 打开城市地图与三维球体，检查画布完成绘制。
4. 点击外部 HTTPS 链接，确认系统浏览器接管且桌面主窗口保留在本地应用来源。

第二阶段验收清单和记录见 [`docs/manual-validation.md`](../../docs/manual-validation.md)。安装器、覆盖升级和卸载保留数据留待第三阶段。

## 第一阶段验证记录

验证日期：2026-12-14。源码基线：`ba282dd`（项目版本 `1.7.0.2`）加本地第一阶段改动。Windows 主机安装的 WebView2 Evergreen Runtime 为 `158.0.4370.61`，构建使用仓库内 .NET SDK `10.0.405`。

- `dotnet restore --locked-mode` 成功。
- Release、`win-x64`、自包含目录发布成功，无编译警告或错误；完整发布目录位于 `.local/windows-desktop-stage1-review/publish/`。入口为 `PlanetSimulation.exe`，请保留旁边全部运行库和 `site/` 资源。
- `node --test tests/*.test.cjs`：59 项通过、0 项失败。主线原有 58 项之外新增了三维球体群系调色板回归测试。
- 使用 `%TEMP%\PlanetSimulation-Stage1-验证-20261214` 隔离配置启动，首页显示 `1.7.0.2`，虚拟来源为 `https://planet-simulation.example`。
- 新建世界完成生成（218 个国家、1200 个省份、3810 处聚落）；内置地球 ZIP 加载并完成推演（219 个国家、1209 个省份、3858 处聚落）。城市实景地图和 WebGL 三维球体均已实际显示。
- 关闭并重新启动隔离配置后，保存世界列表仍包含地球与新建世界，共 2 个世界。测试没有使用默认 `%LOCALAPPDATA%\PlanetSimulation\WebView2` 用户资料。

本轮没有断开网络来验证离线启动，也没有点击外部链接验证默认浏览器接管；这两项仍需手工验收。浏览器版、便携版和 Android 的完整流程未在本轮重复验收。第二阶段的文件对话框、单实例、关闭保护、窗口恢复和 DPI 场景见手工清单。
