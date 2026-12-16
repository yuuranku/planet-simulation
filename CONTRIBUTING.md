# 贡献指南

感谢参与星球推演的开发。提交代码、文档、测试、图片、字体、纹理或其他资源前，请先确认修改的目的、影响范围和验证方式。功能变更需要同步更新相关文档，涉及界面的修改需要说明手工验证结果。

## 开始开发

项目采用全量 TypeScript / ES 模块源码（`src/`）、Rust/WASM 计算内核、Go 跨平台桌面服务端、Python 开发服务与 Android WebView 容器架构。开始修改前请先阅读唯一开发规范入口 [<code>AGENTS.md</code>](AGENTS.md) 与 [<code>README.md</code>](README.md)。

常用命令如下

    npm ci
    npm run build:all
    npm run build:wasm
    npm run check:types
    npm run verify:package
    node --test "tests/*.test.cjs"
    python windows/server.py

<code>site/</code> 是运行树：手写源码全部在 <code>src/</code>（按领域分目录，归属表见 [<code>AGENTS.md</code>](AGENTS.md)），绝大部分 <code>site/</code> 下的 JS 由构建生成、不入库，克隆后先执行 <code>npm run build:all</code> 才能运行页面；干净检出跑全量测试前还必须执行 <code>npm run build:wasm</code>（需要先安装 <code>wasm32-unknown-unknown</code> 目标，如 <code>rustup target add wasm32-unknown-unknown</code>），否则内核对照测试会因 WASM 文件缺失成批失败——只改 TS 也不例外。修改手写代码改 <code>src/</code> 对应源文件，运行对应构建验证生成成功即可，<b>不要提交生成产物</b>（<code>.gitignore</code> 已收录，CI 会在干净检出上重新构建）。<code>site/</code> 下的手工维护例外（数据表、第三方库段、外壳脚本、evidence、部分 town 数据模块、全部页面与样式资源）直接改运行文件，并在 Pull Request 中说明原因和验证步骤；例外清单见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)。

## Commit 提交规范

每个提交都必须署名，并包含正确的 Git 作者姓名和邮箱。作者信息应代表实际提交者，禁止使用他人身份或无法追溯的匿名信息。维护者可以根据仓库权限要求使用 GPG 或 SSH 对提交签名。

项目推荐采用 [Conventional Commits 1.0.0](https://www.conventionalcommits.org/zh-hans/v1.0.0/) 规范。

### 提交格式

    <type>(<scope>): <subject>

    <body>

    <footer>

| 字段 | 含义 | 是否必须 |
| --- | --- | --- |
| <code>type</code> | 提交类型 | 必须 |
| <code>scope</code> | 受影响的模块或范围 | 可选，涉及多个模块时建议填写 |
| <code>subject</code> | 简短、明确的变更描述 | 必须 |
| <code>body</code> | 变更背景、实现方式和兼容性说明 | 可选，复杂变更建议填写 |
| <code>footer</code> | Issue 关联、破坏性变更或迁移说明 | 可选 |

<code>subject</code> 使用中文或英文均可，但一次提交内应保持语言一致。提交标题应直接说明实际变化，建议使用动词开头，避免句末标点和含义模糊的描述。

### 提交类型

| 类型 | 用途 | 项目示例 |
| --- | --- | --- |
| <code>feat</code> | 新增功能 | 增加新的地图图层或导出格式 |
| <code>fix</code> | 修复缺陷 | 修复旧世界 ZIP 导入失败 |
| <code>docs</code> | 修改文档 | 更新 README 或 Android 构建说明 |
| <code>style</code> | 修改代码格式，不影响逻辑 | 调整缩进或空白字符 |
| <code>refactor</code> | 代码重构，不改变功能目标 | 拆分历史推演模块 |
| <code>perf</code> | 性能优化 | 降低地图导出内存占用 |
| <code>test</code> | 新增或修改测试 | 增加存档兼容性测试 |
| <code>build</code> | 构建系统或外部依赖变更 | 更新 esbuild 或 Android 构建配置 |
| <code>ci</code> | 持续集成配置变更 | 修改 GitHub Actions |
| <code>chore</code> | 其他维护性变更 | 整理忽略规则或许可证文件 |
| <code>revert</code> | 撤销已有提交 | 撤销某个错误发布 |

### 提交示例

    feat(history): 增加政权复兴事件记录
    fix(save): 修复旧版世界 ZIP 的底图恢复
    docs(readme): 更新项目结构和本地运行说明
    refactor(core): 拆分历史行政处理模块
    perf(export): 降低大尺寸地图导出的峰值内存
    test(world-package): 增加旧规则存档导入测试
    build(android): 更新 Android WebView 依赖
    chore(licenses): 补充三维地球纹理许可说明

### 提交要求

- 每个提交只处理一个相对独立的变更。
- 提交标题保持简洁，正文说明必要的背景、影响和验证方式。
- 统一使用中文或英文，避免在同一提交标题中混用语言。
- 不提交密码、密钥、签名文件、个人敏感信息或本地路径信息。
- 不提交缓存、构建目录、临时文件、APK、密钥库或未使用的调试素材。
- 不使用 <code>update</code>、<code>修改代码</code>、<code>修复问题</code> 等无法说明实际变化的标题。
- 破坏性变更在 <code>type</code> 后使用 <code>!</code>，或在 footer 中写明 <code>BREAKING CHANGE</code>。
- 修改存档格式、推演规则、资源路径或构建产物时，必须在正文或 footer 中说明兼容性影响。
- 添加第三方依赖或素材时，必须说明用途、版本和许可证来源。

破坏性变更示例

    feat(world-package)!: 升级世界存档格式

    BREAKING CHANGE: 旧版客户端无法读取新的存档格式，请在发布说明中提供迁移方案。

## 分支管理

<code>main</code> 保存正式稳定版本。新开发工作应从最新的目标分支创建短生命周期分支，并通过 Pull Request 合并。推荐使用以下命名

| 分支 | 用途 |
| --- | --- |
| <code>main</code> | 正式稳定版本 |
| <code>develop</code> | 日常开发分支，可由维护者按发布节奏启用 |
| <code>feature/*</code> | 新功能开发 |
| <code>fix/*</code> | 一般缺陷修复 |
| <code>hotfix/*</code> | 正式版本的紧急修复 |
| <code>release/*</code> | 版本发布准备 |
| <code>docs/*</code> | 文档修改 |
| <code>refactor/*</code> | 代码重构 |

分支命名示例

    feature/map-layer-export
    fix/world-save-import
    hotfix/android-file-save
    release/v1.6.3
    docs/project-structure
    refactor/history-polity

建议禁止直接向 <code>main</code> 推送、强制推送和未经审核的合并。分支合并策略由维护者根据仓库设置决定，提交者应遵守目标仓库的分支保护规则。

## 提交工作流程

1. 从最新的目标分支创建符合命名规范的工作分支。
2. 配置并检查自己的提交署名。

       git config user.name "你的姓名"
       git config user.email "你的邮箱"
       git config --get user.name
       git config --get user.email

3. 每次提交只包含一个相对独立的变更，并使用符合规范的提交标题。
4. 根据修改范围执行测试、构建和手工验证。
5. 推送工作分支并创建 Pull Request，填写变更范围、测试结果和兼容性影响。
6. 根据代码审查意见更新分支，保持后续提交能够清楚反映修改过程。
7. 由项目所有者 `@yuuranku` 审核并合并，发布分支和版本标签由维护者统一管理。

## Issue 提交规范

提交 Issue 前请先搜索已有问题，确认标题能够准确描述问题或建议。推荐使用以下标签

| 标签 | 用途 |
| --- | --- |
| <code>bug</code> | 缺陷反馈 |
| <code>enhancement</code> | 现有功能增强 |
| <code>feature</code> | 新功能建议 |
| <code>documentation</code> | 文档问题 |
| <code>question</code> | 使用咨询 |
| <code>security</code> | 安全相关问题 |
| <code>duplicate</code> | 重复问题 |
| <code>invalid</code> | 无效问题 |
| <code>wontfix</code> | 当前不计划处理 |
| <code>good first issue</code> | 适合新贡献者的问题 |
| <code>help wanted</code> | 需要社区协助的问题 |

Bug Issue 至少包含以下内容

- 问题标题
- 项目版本和来源，例如发布包或源码工作区
- 操作系统、浏览器或 Android 设备信息
- 复现步骤
- 预期行为
- 实际行为
- 相关截图、错误日志或存档信息
- 是否能够稳定复现

功能建议应说明使用场景、期望行为、涉及的地图或推演模块，以及对现有存档和性能的影响。安全漏洞请先通过项目维护者提供的私密渠道报告，公开 Issue 中不要披露可直接利用的漏洞细节、密钥或用户数据。

## Pull Request 规范

Pull Request 标题建议沿用 Conventional Commits。正文需要让没有参与本次开发的维护者能够理解修改内容和验证结果。仓库通过 `.github/CODEOWNERS` 将 `@yuuranku` 设置为默认审核人，Pull Request 应主动请求其审核。

推荐结构

    ## 变更说明

    描述本次变更的内容、背景和原因。

    ## 变更类型

    - [ ] 新增功能
    - [ ] 缺陷修复
    - [ ] 性能优化
    - [ ] 代码重构
    - [ ] 文档更新
    - [ ] 测试变更
    - [ ] 构建或依赖变更
    - [ ] 破坏性变更

    ## 关联 Issue

    Closes #

    ## 影响范围

    说明受影响的网页页面、推演模块、存档格式、Windows、Android 或发布文件。

    ## 测试说明

    说明执行的命令、通过和失败结果，以及必要的手工验证步骤。

    ## 截图或演示

    界面、地图、城市或 Android 行为发生变化时，附上截图或录屏。

    ## 提交检查

    - [ ] 提交包含正确的作者姓名和邮箱
    - [ ] 提交标题符合 Conventional Commits
    - [ ] 已通过相关测试，或已说明既有失败
    - [ ] 已执行对应的构建命令
    - [ ] 已更新相关文档
    - [ ] 已确认没有无关文件、缓存文件或临时文件
    - [ ] 已确认没有密码、密钥或个人敏感信息
    - [ ] 已检查第三方资源的许可证

### 合并前检查

- `@yuuranku` 已审核通过，或项目所有者明确指定了替代审核人。
- 必要的 CI 检查已经通过，或维护者已记录例外原因。
- 不存在未解决的合并冲突。
- 必须处理的审查意见已经解决。
- 不引入已知安全漏洞。
- 不破坏现有功能，或已在 PR 中说明兼容性变化、迁移步骤和回滚方式。

涉及 <code>site/</code> 下 JS 的 PR 应说明改动落在哪个 <code>src/</code> 源文件（或属于手工维护例外）、执行过的构建命令，以及审查者如何在干净检出上复现构建结果；生成产物不要随 PR 提交。

## 代码和资源规范

### 文件和代码

| 项目 | 约定 |
| --- | --- |
| 文件编码 | UTF-8 |
| 换行符 | 源代码、Markdown、配置文件使用 LF |
| 缩进 | 遵循所在文件的现有风格，新增代码默认使用 2 个空格，Rust 和 Java 按语言惯例执行 |
| 文件命名 | 遵循当前目录约定，JavaScript、TypeScript 和 CSS 文件使用小写短横线命名 |
| 变量命名 | 遵循 JavaScript、TypeScript、Rust、Python 和 Java 的语言惯例 |
| 注释 | 说明复杂逻辑、数据格式、线程通信和设计原因 |
| 格式化 | 保持已有文件的格式，避免无关的全文件格式化 |
| 依赖 | 固定版本并说明用途，更新依赖时同步检查许可证和构建结果 |
| 测试 | 新功能和缺陷修复根据影响范围添加或更新必要测试 |

<code>site/</code> 是运行树，其中大部分 JS 是构建生成物（不入库）；<code>.gitattributes</code> 保留手工维护文件的字节和换行。修改 <code>site/</code> 手工维护文件时避免编辑器自动转换大量无关文件，生成文件不要手动编辑（改 <code>src/</code> 后重新构建）。

### 依赖和构建产物

提交依赖、源码或发布文件时，必须遵守以下规则。

可以提交的内容包括

- `package.json` 和 `package-lock.json`。
- `src/terrain-analysis/Cargo.toml` 和 `src/terrain-analysis/Cargo.lock`。
- `src/` 下的手写源码（TS/Rust/globe ES 模块）与分段拼装骨架片段（`*.part.js`）。
- `site/` 下的手工维护文件（数据表、第三方库段、外壳脚本、页面、样式与资源，清单见 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md)）。
- 项目自有或已经确认许可证允许使用的字体、图片、纹理和其他资源。
- 构建、Android 和 CI 配置文件。

以下内容不得提交（生成产物，由 CI 与发布工作流构建，`.gitignore` 已收录）

- `build:ts` 输出、三个分段拼装脚本的产物（worker/creation/noise/climate/hydro/planet/render/society/polity/main/timeline/creation-studio/map 等运行文件）、`town-worker.js` 头部、`town-lab.js`、`globe-bundle.js`、`world-package.js`、`android/assets/native-download.js`。
- `site/engine/app/terrain-analysis.wasm`（用 `npm run build:wasm` 生成）。
- `node_modules/`。
- Android `build/`、Gradle 缓存和本地构建目录。
- APK、AAB、临时安装包和本地导出的发布包。
- 调试日志、测试输出、临时地图和临时图片。
- 用户存档、个人设备数据和从受限制来源提取的素材。
- 密钥、签名文件、密码、令牌和本地 SDK 路径配置。

修改 `src/` 文件后，必须执行对应构建命令（或 `npm run build:all`）验证生成与拼装无误，但不要提交生成产物；CI 会在干净检出上重新构建并校验拼装产物存在与语法。修改 `site/` 手工维护例外文件时，必须在提交或 Pull Request 中写明运行文件路径、验证方式，以及是否需要同步其他页面或构建配置。

新增、删除或升级依赖时，必须同步更新锁文件，并在提交说明中写明依赖用途、版本变化、许可证和对构建产物的影响。第三方资源必须在对应目录保留许可证或来源说明。

提交前应确认工作区没有未跟踪的依赖目录、构建目录、日志、用户数据或个人配置。发布产物的生成和检查按照 [<code>docs/source-runtime-map.md</code>](docs/source-runtime-map.md) 与 [<code>docs/release-checklist.md</code>](docs/release-checklist.md) 执行。

### 图片、字体、纹理和其他资源

- 资源应放入与功能对应的目录，例如 <code>site/engine/globe/celestial/</code>、<code>site/engine/evidence/assets/</code> 或 <code>site/app/fonts/</code>。
- 文件名应表达内容和用途，避免使用个人电脑生成的随机名称。
- 提交前确认尺寸、格式、颜色空间和文件大小适合运行环境。
- 第三方资源必须随资源目录提供许可证或来源说明。
- 不提交从用户存档、个人设备或其他受限制来源提取的素材。
- 修改资源清单时，同时检查引用它的页面和加载路径。

## 测试和验证

### Node.js 测试

    node --test tests/*.test.cjs

测试覆盖文明历史、文化和宗教、人物、军事、存档导入及 Worker 数据传输。记录通过数量、失败数量和失败原因，与 [<code>docs/test-baseline.md</code>](docs/test-baseline.md) 的基线对照，不能只报告通过的测试。

### 构建验证

提交前按 [<code>AGENTS.md</code>](AGENTS.md) 第 5 节执行：

    npm ci
    npm run build:all
    npm run build:wasm
    npm run check:types
    node --test tests/*.test.cjs

<code>build:wasm</code> 是标准前置步骤（干净检出只改 TS 也必须先跑，否则内核对照测试成批失败）。修改 Rust 或 WASM 绑定时在此基础上另做 JS/WASM 双路径对照与加载失败降级验证。修改网页功能时运行 <code>python windows/server.py</code> 或 <code>go run ./server-go</code>，至少验证首页、世界生成、地图交互、受影响的导入导出流程和浏览器控制台错误。修改 Android 容器时，按照 [<code>android/README.md</code>](android/README.md) 构建调试 APK，并记录 Android 版本、设备和验证结果。

## 版本和发布

项目版本推荐采用 [Semantic Versioning 2.0.0](https://semver.org/lang/zh-CN/)

| 版本号 | 适用情况 |
| --- | --- |
| <code>MAJOR</code> | 产生不向下兼容的变更 |
| <code>MINOR</code> | 增加向下兼容的新功能 |
| <code>PATCH</code> | 修复向下兼容的缺陷 |

版本示例

    v1.6.2
    v1.6.3
    v1.7.0
    v2.0.0
    v2.0.0-alpha.1
    v2.0.0-beta.1
    v2.0.0-rc.1

发布准备至少需要检查以下内容

- README、更新说明和版本号已经同步。
- Windows 服务、网页标题和 Android <code>versionName</code> 使用同一版本号。
- Android <code>versionCode</code> 已递增，正式包使用正确的发布签名。
- 世界 ZIP 导入、导出和旧规则兼容性已经验证。
- 三维地球、地图导出、城市地图和受影响的移动端流程已经验证。
- 第三方依赖和资源许可说明完整。
- 发布包不包含密码、密钥、调试日志、缓存和本地临时文件。
- 桌面 ZIP 与单文件自解压版由 <code>.github/workflows/release.yml</code> 在干净检出上执行 <code>npm ci</code>、<code>build:all</code> 与 <code>build:wasm</code> 后用同一 payload 打包，并校验核心 JS 与 WASM 齐全；推送 tag 前可先用 workflow_dispatch 试打包验证。
- 发布说明写明已知问题、兼容性变化和必要的迁移步骤。

## 自动化检查

下面的工具适合按项目规模逐步加入

| 工具 | 作用 | 当前状态 |
| --- | --- | --- |
| Commitlint | 检查 Commit 信息 | 规范已定义，仓库当前未强制安装 |
| Husky 或原生 Git hooks | 提交前执行检查 | 按维护者决定启用 |
| EditorConfig | 统一编辑器格式 | 已通过根目录 <code>.editorconfig</code> 提供基础约定 |
| GitHub Actions | 自动构建、测试、Go 编译与包校验 | 已通过 `.github/workflows/ci.yml` 与 `release.yml` 阻断启用 |
| Dependabot | 依赖更新和安全维护 | 可按需启用 |
| Gitleaks | 检测密码和密钥 | 建议在公开发布前加入 CI |
| semantic-release | 自动版本发布 | 当前使用人工版本发布流程 |

自动化工具必须与项目实际构建环境匹配。CI 应至少能够安装 Node.js 依赖、执行 Node.js 测试、运行可用的构建命令，并在涉及 Android 时明确是否提供 Android SDK 环境。

## 许可和贡献者责任

提交代码和资源即表示提交者有权将其贡献提供给项目，并同意维护者按照根目录 <code>LICENSE</code> 中的 PolyForm Noncommercial License 1.0.0 处理这些贡献。贡献者仍需确认自己有权提交相关代码和资源，并遵守第三方许可证要求。

提交第三方依赖、字体、纹理、图片或其他素材时，必须保留原始许可证要求，并在对应目录添加来源和声明。
