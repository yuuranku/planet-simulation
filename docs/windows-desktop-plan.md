# 星球推演 Windows 独立客户端实施计划

审计日期：2026-12-14。当前项目版本：`1.7.0.5`。本地桌面开发分支从审计时的 `origin/main`（`ba282dd`）创建；上游随后完成 TypeScript + Rust 重构与多轮修复并推进到 `ae1f6ec`（1.7.0.5）。第二阶段成果保留在 `feature/windows-desktop-integration`（`a4ee6d0`）与备份分支；新适配分支 `feature/windows-desktop-refactor-adaptation` 从 `origin/main` 的 `ae1f6ec` 创建，将宿主与共享前端桥接重新落在主线 TS 源码和统一 payload/manifest 上。历史原型基线 `4d542b4` 不再作为当前依据；未将旧网页树覆盖到新主线。适配细节与实测见 [`docs/windows-desktop-refactor-adaptation.md`](windows-desktop-refactor-adaptation.md)。

## 一、目标和固定决策

桌面版由 C#、.NET 10 WPF 和 Microsoft Edge WebView2 Evergreen 组成。WPF 管理单个原生窗口、窗口状态、系统文件对话框与应用生命周期；页面、推演引擎、城市地图和三维球体继续使用仓库唯一的 `site/`。固定虚拟来源为 `https://planet-simulation.example`，默认 WebView2 用户数据目录为 `%LOCALAPPDATA%\PlanetSimulation\WebView2`。程序文件与用户资料分离。网页版、Windows 便携版和 Android 继续使用现有网页源码。

不引入 Electron、Tauri、其他桌面框架或重复的业务源码。Windows 便携版仍由 `windows/server.py` 提供服务。Inno Setup 安装器、升级、卸载、签名和正式发布不属于当前第二阶段。

## 二、远程同步和第一阶段审计

开发开始时，本地分支在 `4d542b4`（`v1.6.5.6`），远程 `main` 已更新到 `ba282dd`，新增 Go 桌面服务器、TypeScript 构建与类型检查接线、测试基线恢复、Android 与网页更新；网页运行树有大范围变化。远程 `docs/test-baseline.md` 记录 Node 测试已恢复为 58/58 通过。原型分支已基于该最新主线重建，旧分支和原始工作 stash 仍保留作恢复点。

第一阶段代码审计发现：

| 范围 | 结果 |
| --- | --- |
| 技术栈 | WPF、`net10.0-windows`、WebView2 Evergreen、自包含 `win-x64` 符合固定决策。SDK `10.0.405` 与 NuGet 包版本由 `global.json` 和 `packages.lock.json` 锁定。 |
| 虚拟来源与资源 | `site/` 通过固定 HTTPS 虚拟主机映射；首页、iframe、Worker、WASM 和内置 ZIP 必须在发布树保持同源并逐项验收。 |
| 导航与权限 | 拒绝 WebView 主框架/iframe 离开应用来源，外部用户点击交给系统浏览器；宿主对象和 Web 消息保持关闭，新增原生接口应按需最小开放。 |
| 数据隔离 | 默认配置位于 LocalAppData 独立目录。手工验收需要显式 `--test-profile` 隔离目录，不能打开或改动真实存档。 |
| 文件和关闭流程 | 网页已有 File System Access API、`input[type=file]`、Blob 下载、IndexedDB 文件句柄、`beforeunload` 与草稿自动保存；这些路径在 WebView2 中必须分别验证，原生窗口退出不能假设浏览器关闭提示会自动出现。 |
| 构建产物 | `.gitignore` 忽略桌面 `bin/`、`obj/`；`dist/`、SDK、缓存和客户端资料不得提交。发布目录必须整体分发。 |

三维球体原型原先用固定 13 色数组，缺少气候表新增的 13、14 号山地群系。`1.7.0.0` 主线曾改为所有群系统一读取气候色表，这虽避免越界，但会改变原有 0–12 号群系的球体配色。本分支保留原有 13 色，仅对新增群系读取 `G.Climate.BIOMES`，并对异常群系 ID 回退到已有草原色。新增测试检查旧颜色保持、13/14 号映射和回退路径。

第一阶段验证记录在 `windows/desktop/README.md`。当前重建后的客户端需要针对 `1.7.0.2` 重新执行验证；旧版 40 通过、18 失败的记录不再作为当前测试基线。

## 三、实施阶段和验收状态

| 阶段 | 交付范围 | 状态 |
| --- | --- | --- |
| 1. 独立窗口渲染原型 | WPF、固定 HTTPS 虚拟主机、本地资源、Worker/WASM、世界生成、内置地球、城市与三维球体。 | 已并入第二阶段适配；2026-12-16 复测构建与发布目录校验通过。详见 `windows/desktop/README.md` 与 `docs/windows-desktop-refactor-adaptation.md`。 |
| 2. 桌面功能集成 | 单实例、原生保存对话框与下载状态、导入导出兼容、关闭保护、固定数据持久化、窗口状态、异常日志、外链和高 DPI。 | 开发中（适配 1.7.0.5 主线）：宿主、桥接、统一构建与发布校验、DesktopChecks 自动化已在新主线通过；实机浸泡与未验证项见 `docs/windows-desktop-refactor-adaptation.md` §6–§8。 |
| 3. 安装、升级与卸载 | Inno Setup、干净环境安装、覆盖升级、卸载和重装保留数据。 | 未开始，当前不实施。 |
| 4. 发布准备 | Windows CI、正式安装器、签名与 GitHub Release。 | 未开始，当前不实施。 |

第二阶段先在 `windows/desktop/` 实现桌面行为。只有必须接通下载结果或退出协商时才对共享网页做最小兼容改动，并验证网页版、便携版和 Android 原有路径不变。桌面用户资料绝不自动导入浏览器或便携版存档；迁移使用项目已有的世界 ZIP、城市和资料库文件格式，由用户主动选择。

## 四、源码和发布文件映射

| 用途 | 路径 | 处理方式 |
| --- | --- | --- |
| 唯一网页运行树 | 由 `src/` 构建出的 `site/` | 作为桌面发布文件复制并排除分段编译中间目录；只在确有集成需求时改 `src/` 并抬缓存戳。 |
| 桌面宿主 | `windows/desktop/` | WPF、WebView2、原生文件/窗口/生命周期、版本和发布配置；统一构建脚本 `scripts/build-windows-desktop.cjs`、发布校验 `scripts/verify-windows-desktop-publish.cjs`。 |
| 网页保存和导入 | `src/ui/export-studio.ts`、`src/ui/parts/main/03-body.ts`、`src/ui/map-import.ts`、`src/ui/home.ts`、`src/ui/religion-lib.ts`、`src/ui/species-lib.ts`、`src/citygen/app.ts` | 审计现有 ZIP、图片、图层、城市与资料库文件流程，桌面适配不得改变格式；上游已吸收的修复不重复迁移。 |
| 草稿和离开页面 | `src/ui/parts/creation-studio/01-body.ts`、`src/ui/world-store.ts` 等、`src/ui/desktop-bridge.d.ts` | 保持原有草稿、自动保存和浏览器存储行为；桌面关闭时明确协商。 |
| Worker 和三维数据 | `src/sim/parts/worker/`、`src/ui/creation-*-worker.ts`、`src/globe/` | 共享引擎只在回归修复必要范围改动；本次仅做类型收紧与既有桥接，不改推演/球体算法。 |
| 验收记录 | `docs/windows-desktop-refactor-adaptation.md`、`docs/manual-validation.md`、`windows/desktop/README.md` | 记录实际系统、Runtime、版本、步骤、结果及未验证原因。 |

## 五、数据与安全边界

- 虚拟 HTTPS 来源、默认 LocalAppData 配置目录和 WebView2 环境身份在后续版本保持不变。
- 用户数据只放 WebView2 固定用户资料目录；可执行文件和发布资源放程序目录。升级或卸载脚本不得递归删除用户资料。
- 不读取、修补或删除用户浏览器、便携版和 Android 存储。浏览器存档迁移必须通过用户主动导出和导入。
- 外部导航仅允许用户主动点击的 HTTP/HTTPS 链接交给系统浏览器；原生文件桥接只处理明确定义的消息。
- 诊断日志只写必要的事件和错误类型，避免记录存档正文、文件内容和无关个人路径。

## 六、第三阶段启动条件

第二阶段第六轮已收敛共享文件信息显示与恢复问题。技术验收中的原生保存、覆盖和重启关联需要实际系统对话框证据，具体状态见本轮本地交付报告。第三阶段仍需用户单独授权。

只有在第二阶段 P0 文件、保存、关闭和持久化验收通过，隔离测试数据在客户端重启后完整，发布目录资源完整且文档同步之后，才建议开始 Inno Setup。安装器工作另起分支；须先准备包含已有数据的覆盖升级、缺失 WebView2 Runtime、断网安装、卸载和重装测试，并保持用户资料目录独立。
