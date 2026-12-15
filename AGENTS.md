# AGENTS.md — 开发规范（人与其他贡献者、AI 助手共同遵循）

本文件是仓库的开发入口规范。详细设计见链接的文档，本文件只定规则与流程。

## 1. 源码在哪里（按域归属）

手写源码全部在 `src/`，按领域分目录；`site/` 是运行树，绝大部分 JS 是构建生成物（不入库，见 `docs/source-runtime-map.md` 的映射表与手工维护例外清单）。

| 领域 | 源码位置 | 运行输出 |
| --- | --- | --- |
| 自然模拟（行星、气候、水文、渲染、worker、creation、noise） | `src/sim/`，巨型文件分段在 `src/sim/parts/<stem>/` | `site/engine/core/*.js` |
| 社会与历史（society、polity、military、life、命名、日期） | `src/society/`、`src/society/history/`，巨型文件分段在 `src/society/parts/<stem>/` | `site/engine/core/*.js`、`site/engine/core/history/*.js` |
| 页面层（main、map、timeline、creation-studio、导出等） | `src/ui/`，巨型文件分段在 `src/ui/parts/<stem>/` | `site/engine/app/*.js` |
| 城市生成 | `src/town/`（含 `lab/`）、`src/citygen/` | `site/engine/town/*.js`、`site/engine/citygen/*.js` |
| 三维地球 | `src/globe/*.js`（ES 模块，唯一不走经典脚本的域） | `site/engine/globe/globe-bundle.js` |
| 纯计算内核抽象 | `src/kernels/noise-core.ts` | `site/engine/core/noise-core.js`（`G.NoiseCore`） |
| Rust 内核 | `src/terrain-analysis/src/*.rs`；JS 侧绑定契约 `src/rust-kernel/kernel-abi.ts` | `site/engine/app/terrain-analysis.wasm` |
| 世界存档打包 | `src/world-package.ts` | `site/engine/app/world-package.js` |
| 根目录小模块 | `src/naming.ts`、`src/life-text.ts`、`src/life-story.ts`、`src/viewport.ts`、`src/native-download.ts` 等 | 对应 `site/` 与 `android/assets/` 路径 |

新增功能先落到上表对应领域的目录；跨域共享的类型/纯函数放 `src/kernels/` 或既有所有者模块，不要在另一域复制一份。

## 2. 修改规则

- 改手写代码改 `src/` 下的 TS/JS 源文件，不要直接改 `site/` 下的生成运行文件。`site/` 手工维护例外（数据表、第三方库段、外壳脚本、页面与样式等，清单见 source-runtime-map）直接改运行文件并在 PR 说明。
- 运行时保持经典脚本 + `G.*` 全局注册模型：TS 源文件默认不加 `import`/`export`，靠加载顺序共享全局。只有 `src/globe/` 是 ES 模块例外。新增文件要同步登记：`scripts/build-ts.cjs` 的编译清单（npm 入口不变，清单在脚本里，Windows 命令行长度限制下禁止把命令串回 `package.json`）、页面或 worker 的加载清单、建立上下文时先加载的依赖（如 noise-core 在 noise 之前）。
- 巨型文件的分段源码命名 `src/<domain>/parts/<stem>/NN-body.ts`，同目录的 `00-head`/`99-tail` 等 `.part.js` 是拼装骨架片段（常驻、手工维护、不是完整脚本）。拼装脚本：`scripts/build-sim-parts.cjs`、`build-society-parts.cjs`、`build-ui-parts.cjs`。改分段时注意：跨段（TS→TS）引用的名字属于同一个 TS 程序，不要加 `declare` 占位；与 `.part.js` 骨架片段的边界（头尾片段声明的形参/函数签名）允许必要的 `declare` 桥接；与别的域同名的私有顶层名要按既定后缀改名（如 `*Sim`、`*Pol`、`*Tl`），改名须用拼装后单文件的符号级重命名，并同步 head/tail 片段与注册表的简写属性 `{旧名: 新名}`——历史上简写漏改出过真实 bug，改后必须跑运行时冒烟（见 §5）。

- 缓存戳红线：改任何运行时 JS/WASM 内容后，必须同步抬高该文件在全部加载清单（页面、worker、子 worker）里的 `?build=` 戳；页面与 Worker 共用同一文件的戳须与 worker 的 `RESOURCE_BUILD` 一致。改完跑 `npm run verify:package`——它会自动计算页面与 Worker 的戳交集。历史教训：漏抬戳会让修复在老用户强缓存（`immutable`）里永远不生效。
- `site/engine/town/town-view.js` 是内联多个历史模块的打包产物且没有构建命令重生成它：改 `src/town/` 不会自动更新主页面，必须手工同步或重打该文件（与 `src/town/` 的关系见 `docs/source-runtime-map.md`）。
- 新增独立 TS 模块默认用 IIFE `(function (G) { ... })(window/globalThis)` 包裹并注册到 `G.*`，避免污染单一全局 tsconfig 命名空间、与别域顶层名相撞。

## 3. TS 与 Rust 的分工

- Rust 只收纯计算：输入输出是 TypedArray/数值表、无 DOM、无存储、无全局可变状态的内核（气候各段、升降采样、侵蚀、径流累积、距离场、town 路径/成本、timeline 渐变等）。社会/历史规则模拟、Canvas 绘制、DOM、命名与文本生成不进 Rust（设计理由见 `docs/ts-rust-refactor.md`）。
- 每个 Rust 内核必须保留 JS 兜底实现，WASM 加载失败时自动降级继续服务、不能拒绝消息。新增内核要同时写 JS 版与绑定（bind/bindFallback 模式，参照既有内核），并补同输入对照测试：能逐位一致的要求逐位一致；使用超越函数直算的段按设计文档的容差约定验收，并在测试里钉死容差。
- WASM 接口冻结在 `src/rust-kernel/kernel-abi.ts` 的槽位表：只允许在末尾追加槽位，禁止重编号、复用或删除已有槽位。改 ABI 要同步 JS 分发层与测试。
- 改 Rust 后运行 `npm run build:wasm` 重新生成并验证页面能加载；产物不入库（`.gitignore` 已收录），不要提交 `.wasm`。

## 4. 冻结的契约（改动前先看）

契约冻结顺序与具体内容见 `docs/ts-rust-refactor.md`。修改下列任一项时，必须在 PR 中说明兼容性影响并补验证：

1. 世界存档的形状与版本号规则（`G.WorldPackage`、`src/world-package.ts`）：旧存档须能打开并重新推演；格式升级要提供迁移或明确声明不兼容。
2. 数组帧布局（行星/气候/水文之间的共享 TypedArray 形状）。
3. Worker 与 iframe 的消息协议（worker 的 `handle`/消息类型、globe 的 `postMessage` 类型）：改名、增删字段要同步所有发送与接收端，含 `aborted`/取消语义。
4. Noise 的 CoastContext（海岸上下文的注册与回填语义）：render 按渲染器隔离、worker 推演段保留默认上下文，不要把显式 context 带进跨 await 的生成流程。
5. Creation 文档格式（编辑稿、底图、标记的序列化形状）。
6. WASM ABI 槽位表（见 §3）。

## 5. 提交前检查（按改动范围执行）

```bash
npm ci
npm run build:all            # 全部网页运行文件（生成产物不入库，CI 会重新构建）
npm run build:wasm           # Rust 内核（需 rustup target add wasm32-unknown-unknown）；干净检出只改 TS 也必须先跑这一步再测，否则内核对照测试成批失败
npm run check:types          # 全仓 TS 类型检查，必须零错误
npm run verify:package       # 统一包校验：关键文件、版本四处一致、页面与 Worker 缓存戳交集同步
node --test tests/*.test.cjs # 全量测试；记录通过/失败数，与 docs/test-baseline.md 对照
```

- 碰了 Rust 或 WASM 绑定：`npm run build:wasm` 已在上面的全量测试前置步骤里（干净检出必跑），覆盖 JS 兜底与 WASM 两条路径跑同输入对照（既有 harness 如 `tests/town-generation-hash.test.cjs`、`tests/erode-kernel.test.cjs`、`tests/wasm-kernel-fallback.test.cjs`）；再手动验证一次 WASM 加载失败时页面能降级运行（例如临时改名/拦截 wasm 请求后生成一个世界，走通保存与导出）。
- 碰了分段拼装文件：跑对应拼装脚本后对产物做运行时冒烟（vm 加载注册键、同种子生成链），不要只看语法通过；改名后用搜索确认无旧名残留（exports 简写 `{x}`、解构属性名最易漏）。
- 碰了页面/交互：用本地服务跑手工验证——`python windows/server.py` 或 `go run ./server-go`，至少走通首页、创建一个世界、地图与时间线、导入导出，并看控制台无新增错误（清单见 `docs/manual-validation.md`）。
- 碰了存档格式或推演规则版本：用当前版与声明支持的旧版存档各导一次、重新打开推演，记录差异。
- 生成产物不要提交；`git status` 应只剩源码、文档和手工维护文件。发版流程（版本号同步、桌面 ZIP、Android）按 `docs/release-checklist.md`，渠道结构与包格式（manifest、版本单一来源、自解压约定）按 `docs/packaging.md`；桌面 ZIP 与单文件自解压版（同一 payload 两种封装）由 `.github/workflows/release.yml` 在构建后打包，推送 tag 前可先用 workflow_dispatch 试触发一次。

## 6. 提交规范摘要

Conventional Commits（细则见 `CONTRIBUTING.md`）：`<type>(<scope>): <subject>`，一个提交只做一件事，破坏性变更用 `!` 或 footer 注明。PR 正文写清变更范围、测试命令与结果、兼容性影响；涉及 `site/` 手工维护文件的改动说明理由与验证方式。
