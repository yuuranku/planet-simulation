# AGENTS.md — 开发与协作总规范（唯一事实源）

> 本文件是仓库面向人类贡献者与所有 AI 编程助手（Antigravity / Claude Code / Codex / Cursor / Copilot 等）的**唯一操作规范入口**。开始任何修改前请先完整通读本文件。

---

## 1. 绝对红线（违背必致构建失败、线上回归或审核打回）

1. **绝不直接改或提交构建生成产物**：手写源码全在 `src/`；`site/` 下绝大部分 `.js` 与 `terrain-analysis.wasm` 是生成物（不入库）。提交前核对 `git status` 应只剩源码、文档、测试与 `site/` 手工维护例外（清单见 [`docs/source-runtime-map.md`](docs/source-runtime-map.md)）。
2. **改运行时脚本/WASM 必须同步抬强缓存戳**：`server-go` 与 `windows/server.py` 对带 `?build=` / `?v=` 的非 HTML 资源下发 **1 年 `immutable` 强缓存**。改了任何会改变运行时行为的脚本或 WASM，必须同步抬高页面、`worker.js`、子 Worker 与 `town-worker.js` 中的全部引用戳，并运行 `npm run verify:package` 验证闭环。
3. **新增独立 TS 模块默认用 IIFE 包裹**：全仓 328+ 经典脚本共用单一全局 `tsconfig.json`。新增独立模块须使用 `(function (G) { 'use strict'; ... })(globalThis);` 封装私有符号，禁止裸写顶层辅助函数/常量污染全局命名空间（仅 `src/globe/` 为 ES 模块例外，`src/town/*.ts` 沿用拆包全局加载序）。
4. **修改 `site/` 手工文件严禁带入全文件行尾 diff**：修改前后务必跑 `git diff --stat` 检查，禁止编辑器自动把既有的 CRLF 手工文件整文件翻成 LF。特别警惕 `site/engine/town/town-view.js`——它是内联 18 个历史模块的打包快照（无自动构建命令），改动 `src/town/` 不会自动更新主页面加载的 `town-view.js`。
5. **所有 Rust WASM 内核必须保留可降级的 JS 兜底与 ABI 追加原则**：`src/rust-kernel/kernel-abi.ts` 槽位只增不改、不复用；每个 `bind*` 缺失导出时只降级本内核（不连坐其他内核）；每个 WASM 调用点必须有 `try/catch` trap 解绑重试（`panic = "abort"` 下 trap 会毒化 `RefCell`）。
6. **提交前必须跑通全部阻断校验**：包含 `npm run build:all`、`npm run build:wasm`、`npm run check:types`、`npm run verify:package` 与全量测试。禁止用 `package.json` 单行长命令串接 esbuild（会击穿 Windows 命令行长度上限，统一维护在 `scripts/build-ts.cjs`）。
7. **TS 类型安全棘轮与格式化范围**：新增/改动代码禁止显式 `any`（含 `as any`、`Array<any>`、`any[]`、联合里的 `any`）与 `@ts-ignore`/`@ts-nocheck`/`@ts-expect-error`/`eslint-disable` 抑制注释；接口契约（存档、Worker 消息、Rust 绑定）同样禁止，边界适配用 `unknown` + 类型收窄或具体接口。存量命中按 `scripts/type-baseline.json` 按文件×类别计数、只许减少不许增加（`npm run verify:package` 强制校验）；PR 改动到命中基线的文件时，该文件类型洞总数还必须严格低于基线（CI 用 `check-type-safety.cjs --changed <base>` 对着改动清单自动验），基线为零的文件无净下降义务、只需保持零，纯空白 diff 自动豁免净下降；确需上调基线必须在 PR 中说明边界理由。已在 parts 分段登记的 `@ts-ignore`（顶层 return 拼装场景）是唯一例外。新文件格式化以 `.prettierrc.json` 为准，`npm run format:check` 第一阶段只覆盖守门脚本与测试，存量域随第二阶段样板逐域加入（见 [`docs/change-runbooks.md`](docs/change-runbooks.md) §6）。
8. **Android 端必须保持默认横屏（`sensorLandscape`）**：`android/AndroidManifest.xml` 中 `MainActivity` 须固定 `android:screenOrientation="sensorLandscape"`（配合 `MainActivity.java` 运行时 `SCREEN_ORIENTATION_SENSOR_LANDSCAPE`、`orientation|screenSize` 无重建旋转与横屏沉浸式系统栏隐藏），严禁改为竖屏或未锁定方向的 `unspecified` / `fullSensor`（`npm run verify:package` 强制校验）。

---

## 2. 按任务类型路由（动手前按表查防漏步清单）

| 你的任务 | 必读/必做文档 | 关键联动文件 |
| --- | --- | --- |
| 新增一个 `.ts` 文件 | [`docs/change-runbooks.md#1`](docs/change-runbooks.md) | `scripts/build-ts.cjs`、`.gitignore`、HTML/Worker 清单 |
| 新增或调整 `parts/` 分段 | [`docs/change-runbooks.md#2`](docs/change-runbooks.md) | `scripts/build-*-parts.cjs`、`.github/workflows/ci.yml`、`.gitignore` |
| 新增或修改 Rust WASM 导出/槽位 | [`docs/change-runbooks.md#3`](docs/change-runbooks.md) | `src/terrain-analysis/src/*.rs`、`kernel-abi.ts`、4 处 WASM 加载点与戳、对照/降级测试 |
| 新增 Worker 或 HTML 脚本引用 | [`docs/change-runbooks.md#4`](docs/change-runbooks.md) | 对应 HTML / Worker、`scripts/verify-package.cjs` |
| 修改 TS 类型、新增显式 any 或扩格式化范围 | [`docs/change-runbooks.md#6`](docs/change-runbooks.md) | `scripts/check-type-safety.cjs`、`scripts/type-baseline.json`、`.prettierrc.json` |
| 修改存档格式、分享键或推演规则版本 | [`docs/save-and-rules-contract.md`](docs/save-and-rules-contract.md) | `src/ui/config.ts`、`src/world-package.ts`、`src/sim/human-rules.ts` |
| 修改打包流程、发布新版本 | [`docs/packaging.md`](docs/packaging.md) & [`docs/release-checklist.md`](docs/release-checklist.md) | `src/ui/config.ts`（唯一 `APP_VERSION`）、`windows/server.py`、`android/`、`.github/workflows/release.yml` |

---

## 3. 源码目录按域归属

| 领域 | 源码位置 | 运行输出（构建生成，不入库） |
| --- | --- | --- |
| 自然模拟（行星、气候、水文、渲染、worker、creation、noise） | `src/sim/`，巨型文件分段在 `src/sim/parts/<stem>/` | `site/engine/core/*.js` |
| 社会与历史（society、polity、military、life、命名、日期） | `src/society/`、`src/society/history/`，`src/society/parts/<stem>/` | `site/engine/core/*.js`、`site/engine/core/history/*.js` |
| 页面层（main、map、timeline、creation-studio、导出、存储） | `src/ui/`，`src/ui/parts/<stem>/` | `site/engine/app/*.js` |
| 城市生成 | `src/town/`（含 `lab/`）、`src/citygen/` | `site/engine/town/*.js`、`site/engine/citygen/*.js` |
| 三维地球 | `src/globe/*.js`（唯一 ES 模块域） | `site/engine/globe/globe-bundle.js` |
| 纯计算内核抽象 | `src/kernels/noise-core.ts` | `site/engine/core/noise-core.js` |
| Rust WASM 内核与 ABI | `src/terrain-analysis/src/*.rs`、`src/rust-kernel/kernel-abi.ts` | `site/engine/app/terrain-analysis.wasm` |
| 世界存档打包 | `src/world-package.ts` | `site/engine/app/world-package.js` |
| 根目录小模块 | `src/naming.ts`、`src/viewport.ts`、`src/native-download.ts` 等 | `site/` 与 `android/assets/` 对应 JS |

---

## 4. 分段源码与 TypeScript 约定

- 巨型单文件分段位于 `src/<domain>/parts/<stem>/NN-body.ts`，同目录的 `00-head`/`02-open`/`99-tail` 等 `.part.js` 为手工维护拼装骨架（非完整脚本）。
- **`declare` 精准口径**：同一 TS 程序内段间互引（TS → TS）不要加多余 `declare`；但引用定义在 `.part.js` 骨架头里的函数形参/局部绑定，或引用 `site/` 手工脚本全局对象时，允许并需要按需声明 `declare`。
- **跨域同名符号后缀规范**：与他域冲突的私有顶层名按域后缀隔离（既有约定：`*Sim`、`*SimCre`、`*Pol`、`*Soc`、`*Hyd`、`*Pl`、`*Wor`、`*Ren`、`*RenB`、`*Tl`、`*Main`、`*Studio`），改名后必须审计对象字面量简写 `{x}` 与解构 `{x}`，并用运行时冒烟验证。
- **类型收紧原则（棘轮）**：`strict: true` 已拦隐式 `any`，显式 `any` 则按红线第 7 条执行：新增为零、存量只降不升。新函数参数/返回值/接口字段要写具体类型；接无类型边界（`window`/`globalThis` 挂载、Worker 消息）先落 `unknown` 再用类型谓词或运行时校验收窄；IIFE 的 `(function (G: any))` 存量随所在域第二阶段样板逐域收紧为具体 Scope 接口，不在单次 PR 里全仓改名。
- **AI Agent 常驻指令（读到这里即执行，不需任何人转抄）**：当你改动本仓库代码时，凡改到命中 `scripts/type-baseline.json` 的 `.ts` 文件，你都必须在交付前完成：① 给本次范围内函数参数/返回值/字段补具体类型或结构接口，无类型边界先 `unknown` 再收窄，禁止新增任何形态的显式 `any` 与抑制注释；② 跑 `node scripts/check-type-safety.cjs --write-baseline` 压低该文件基线（人工核对基线 diff 只降你改的文件），再跑 `node scripts/check-type-safety.cjs --changed <base>` 确认净下降；③ 跑 `check:types`、`build:all`、`verify:package` 与相关测试并在回复里报告该文件改动前后计数。基线为零的文件你只需保持零、不承担净下降义务；一次任务以一个文件为宜，禁止全仓格式化、批量替换与调高基线。
- **格式化口径**：以 `.prettierrc.json`（4 空格、单引号、`printWidth 120`、行尾 LF）为准，与存量全文件风格对齐，避免为格式化本身制造千行空白 diff。`parts/` 分段片段不是完整程序，不做 Prettier 对象；`site/` 生成产物与 `scripts/type-baseline.json`（机器生成基线）同样豁免。某域进入样板/推广阶段时，把该域完整 `.ts` 文件加入 `package.json` 的 `format`/`format:check` 清单并在同 PR 格式化 + 跑测试。

---

## 5. TS 与 Rust 分工与冻结契约

- **Rust 只收纯 TypedArray/数值表计算**（无 DOM、无存储、无跨调用脏状态，每次 `run()` 必须显式清零条件写入的输出缓冲）。社会/历史规则、Canvas 绘制、DOM、命名文本留在 TS。
- **六项冻结契约**（详见 [`docs/ts-rust-refactor.md`](docs/ts-rust-refactor.md)）：① 世界存档与规则版本（[`docs/save-and-rules-contract.md`](docs/save-and-rules-contract.md)）；② 数组帧布局；③ Worker / iframe 消息协议（含 `aborted` 与异步代数取消）；④ Noise `CoastContext`（渲染器隔离，不可把显式 context 跨 `await` 传播）；⑤ Creation 底稿序列化形状；⑥ WASM ABI 槽位表。

---

## 6. 提交前标准验收命令

```bash
npm ci
npm run build:all                  # 全量网页产物（Windows PowerShell 5.1 请逐条执行，勿用 &&）
npm run build:wasm                 # 构建 Rust WASM（需 wasm32-unknown-unknown；干净检出必跑）
npm run check:types                # 全仓 tsc --noEmit，必须 0 错误
npm run check:type-safety          # 显式 any / 抑制注释棘轮（也含在 verify:package 内）
npm run format:check               # 第一阶段范围格式化检查（清单见 package.json）
npm run verify:package             # 版本号、全 HTML/Worker 依赖、全链路缓存戳、三表与 ABI 守门
node --test "tests/*.test.cjs"     # 全量 Node 回归测试（Windows 下必须带引号 glob）
go test ./server-go                # 若修改了 server-go/，必须补跑 Go 单元测试与双模式编译
```

- 涉及界面/交互改动请参考 [`docs/manual-validation.md`](docs/manual-validation.md) 在 `http://127.0.0.1:18971/` 实测；
- 提交信息遵循 Conventional Commits（`<type>(<scope>): <subject>`），分支与社区审核流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。
