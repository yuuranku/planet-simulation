# 高频变更防漏步清单（Change Runbooks）

本文件是 [`AGENTS.md`](../AGENTS.md) 第 2 节路由表对应的可操作清单。修改对应模块时请逐项勾选，避免漏登记或踩强缓存地雷。

---

## 1. 新增一个 `.ts` 文件

1. **选定目录与封装形态**：按 `AGENTS.md` §3 放入对应域目录；除 `src/globe/`（ES 模块）与 `src/town/*.ts`（沿用全局拆包顺序）外，**一律用 IIFE `(function (G) { 'use strict'; ... })(globalThis);` 包裹**，通过 `G.<ModuleName> = ...` 注册接口。
2. **登记构建清单**：在 `scripts/build-ts.cjs` 的编译数组中加入 `["src/.../foo.ts", "site/.../foo.js"]`（禁止把 esbuild 命令串回 `package.json`）。
3. **登记忽略规则**：在 `.gitignore` 加入对应 `site/.../foo.js` 输出路径（`npm run verify:package` 的三表守门会自动校验）。
4. **若属 `src/town/*.ts`**：同步登记到 `scripts/build-town-worker.cjs` 的 `convertedOutputs` 拓扑序数组（`build-town-lab.cjs` 会自动联动）；若属 `src/town/lab/*.ts`，登记到 `scripts/build-town-lab.cjs`。
5. **接入加载清单**：在对应 HTML 或 Worker `importScripts` 中按依赖顺序加载并附带当前批 `?build=` 缓存戳。
6. **验证**：跑 `npm run build:all`、`npm run check:types`、`npm run verify:package` 及相关单测。

---

## 2. 新增或调整 `parts/` 分段 / 新增拼装 Stem

1. **命名规范**：正文段命名 `NN-body.ts`（两位数字保证字典序）；骨架头尾 `.part.js` 手工维护，不要放入 `tsconfig.json`。
2. **`declare` 与命名冲突**：
   - 同程序内 TS → TS 互引不加 `declare`；引用 `.part.js` 骨架头形参或 `site/` 手工全局时在段头补 `declare`。
   - 私有顶层名与他域撞名时，按域后缀重命名（`*Sim`、`*SimCre`、`*Pol`、`*Soc`、`*Hyd`、`*Pl`、`*Wor`、`*Ren`、`*RenB`、`*Tl`、`*Main`、`*Studio`），并全段排查对象简写 `{x}` 与解构 `{x}`。
3. **登记构建与忽略**：
   - 新增段号须同步登记 `scripts/build-ts.cjs` 与 `.gitignore`；
   - 若新增整个拼装 stem，须同步更新对应 `scripts/build-*-parts.cjs` 的 `STEMS` 列表以及 `.github/workflows/ci.yml` 的产物语法校验清单。
4. **验证**：跑 `npm run build:all`、`npm run check:types`、`node --test tests/assembled-smoke.test.cjs`。

---

## 3. 新增或修改 Rust WASM 导出与缓冲槽位

1. **Rust 侧规范**（`src/terrain-analysis/src/*.rs`）：
   - `prepare()` 必须对所有 `checked_mul` 及按元素字节宽度（`f32/i32` 用 `isize::MAX / 4`，`f64` 用 `isize::MAX / 8`）做上限校验，越界或非法参数返回 `false` 而非 panic；
   - `run()` 开头必须显式清零所有“条件写入”的输出缓冲（防止二次重摇残留上次世界脏数据）。
2. **ABI 冻结契约**（`src/rust-kernel/kernel-abi.ts`）：
   - 槽位编号**只允许末尾追加**，禁止重编号、复用或删除；同步更新注释与 `KernelProvider` 接口。
3. **JS 桥接与兜底**：
   - `bind*()` 校验 `memory` 及本内核全部必需导出，缺任一导出只降级本内核（调用 `bind*Fallback()`），禁止抛错连坐其他内核；
   - 新增末尾槽位须在拷贝数据前检查 `xxx_buffer(newSlot) !== 0`（旧缓存 WASM 返回 0 时立即解绑并走 JS 兜底，避免写地址 0）；
   - 每个 `*_prepare` / `*_run` 后重新读取 `memory.buffer`（防止 `memory.grow()` 后 detached ArrayBuffer）；
   - 每个调用入口仅用 `try/catch` 包裹 WASM 执行段（不包参数校验和上层 UI 回调），捕获异常时立刻调 `bind*Fallback()` 解绑毒化的 `RefCell` 并以 JS 兜底重试一次。
4. **接入全链路加载点与同步 4 处 WASM 戳**：
   - 4 个独立 WASM 加载点：`src/sim/parts/worker/99-tail.part.js`、`src/ui/terrain-analysis.ts`（继承 `index.html` 戳）、`src/ui/creation-coast-worker.ts`、`src/town/site.ts`；
   - 修改 WASM 后必须同步抬升这 4 处 `?build=` 戳及对应绑定 JS 的戳（`npm run verify:package` 强制校验）。
5. **测试必补**：补齐同输入 Rust vs JS 黄金对照测试 + 多次调用防脏数据测试 + 缺失导出/trap 降级测试（`tests/wasm-missing-exports.test.cjs` / `tests/wasm-kernel-fallback.test.cjs`）。

---

## 4. 新增 Worker 或 HTML 脚本引用（强缓存防踩坑）

1. **记住服务端缓存策略**：`server-go/main.go` 与 `windows/server.py` 对所有带 `?build=` / `?v=` 且非 `.html`/`/` 的请求下发 `Cache-Control: public, max-age=31536000, immutable`。
2. **任何被修改的运行时脚本都必须抬戳**：
   - 若脚本同时出现在 `site/engine/index.html` 与 `src/sim/parts/worker/01-body.ts`（共 33 个交集文件），两端必须使用同一个 `RESOURCE_BUILD`；
   - 若修改了 `src/town/site.ts` / `skeleton.ts` / `landform.ts` 或 `site/engine/town/town-view.js`，必须同步抬高 `town-view.js` 的 `BUILD`、`site/engine/index.html`、`scripts/build-town-worker.cjs` 和 `site/engine/town/lab.html`；
   - 若修改了 `src/globe/*`，同步抬高 `site/engine/globe/globe.html` 中 `globe-bundle.js` 的戳。
3. **验证**：执行 `npm run build:all && npm run verify:package`。

---

## 5. 修改 `site/engine/town/town-view.js` 或城市视图

- `site/engine/town/town-view.js` 是历史 esbuild 打包快照（内联 18 个模块），**没有自动重打脚本**，但运行期由 `site/engine/index.html` 加载。
- 修改城市生成逻辑（Worker 侧 `src/town/*.ts`）会通过 `build:all` 自动更新 `town-worker.js` 与 `town-lab.js`；修改城市交互/主页面渲染逻辑目前仍须改 `site/engine/town/town-view.js`，且必须核对 `git diff --stat` 确保没有整文件行尾转换，并同步抬高 `BUILD` 与 `index.html` 戳。

---

## 6. TS 类型安全棘轮与格式化（新增 any / 压基线 / 扩格式化范围时）

1. **动手前自查**：运行 `npm run check:type-safety` 确认基线干净，并记下你要改文件的基线计数；改完再跑一次。失败信息按 `文件: 类别=现值 超过基线 N` 逐项列出。改到命中文件时另跑 `node scripts/check-type-safety.cjs --changed <base>`：该文件类型洞总数必须严格低于基线（基线为零的文件无此义务；纯空白 diff 自动豁免）。
2. **消掉新增 any 的常用改法**：
   - 函数参数无类型：按实际入参写具体接口/联合类型；只是透传给内部逻辑的，给参数定结构接口而不是 `Record<string, any>`；
   - 无类型边界（`window`/`globalThis`、Worker `event.data`、WASM exports）：先接 `unknown`，用 `typeof`/`in` 守卫或类型谓词函数收窄，再在窄化后使用；
   - IIFE 作用域参数：新模块直接写具体 Scope 接口；存量 `(function (G: any))` 只在所在域进入样板阶段时整域收紧。
3. **确需登记基线时**：只有边界适配无法当场类型化（如第三方裸全局）才允许；在 `scripts/type-baseline.json` 对应文件把该类别计数上调到实际值（或跑 `node scripts/check-type-safety.cjs --write-baseline` 后人工核对 diff 只多了这一项），并在 PR 描述写明文件、类别、理由。禁止用该方式批量登记新代码。
4. **压低基线时**：改好类型后跑 `node scripts/check-type-safety.cjs --write-baseline`，提交基线文件，PR 里报该文件前后计数。棘轮只比当前值与基线，不自动改基线。
5. **抑制注释**：禁止新增 `@ts-ignore`/`@ts-nocheck`/`@ts-expect-error`/`eslint-disable`。唯一例外是 `parts/` 分段已登记的顶层 return 拼装场景（基线 16 处）；新增同类场景必须同时登记基线并在 PR 说明为何不能改分段骨架解决。
6. **扩格式化范围**：确认某域完整 `.ts` 文件已在样板阶段跑通后，把文件加进 `package.json` 的 `format`/`format:check` 清单，跑 `npm run format` 再跑 `npm run build:all && npm run check:types && npm run verify:package` 与相关测试；格式化不改运行时行为时，生成产物应不变，若有变化按红线第 2 条同步抬戳。`parts/` 片段、生成的基线 JSON、`site/` 产物永远不进格式化清单。
7. **更严的 tsconfig 开关（`noUncheckedIndexedAccess`）与越界守卫规范**：单开实验分支量错误数，按域逐个评估，**试点阶段绝不在全仓 `tsconfig.json` 直接开启**（当前全仓清理 `src/town/geom.ts` 后仍有 10,246 处错误，详测与分批方案见 [`docs/ts-tier3-pilot-report.md`](ts-tier3-pilot-report.md)）。编写或清理索引密集型代码时，遵循以下推荐守卫写法，**禁止用满屏 `!` 非空断言糊弄**：
   - **前置长度校验**：在进入成对/多点几何循环前先守卫最小长度（如 `if (n < 4) return 0;`、`if (n < 3 || dist.length < n) return null;`），明确输入契约；
   - **局部读取 + 显式 `undefined` 判空收窄**：先将 `p[i]`、`p[i + 1]` 读入局部变量再统一判空（`if (xi === undefined || yi === undefined) continue;`），既消除 `TS2532`/`TS18048`，又避免重复索引与奇数长度/稀疏数组引发的 `NaN` 污染；
   - **定长元组替代宽泛 `number[]`**：固定维度的返回值或内部点对（如 `centroid(p): [number, number]`、`bbox(p): [number, number, number, number]`、`segX(...): [number, number] | null`、`V: Array<[number, number]>`）改用定长元组，可同时消除调用方大量级联越界错误；
   - **循环弹栈替代 `.pop()!`**：用 `for (let top = st.pop(); top !== undefined; top = st.pop())` 替代 `while (st.length) { const x = st.pop()!; }`；
   - **有界查表 / TypedArray 安全读取**：对已知长度不变式且缺省值语义明确的热循环查表（如 `Float64Array`/`Uint8Array` 或 `span.start[j]`），可用局部 `?? 0` 或判空分支收窄；切忌无脑加 `!`；
   - **只读自查入口**：`node scripts/audit-tier3.cjs` 可一键复现全仓 `--noUncheckedIndexedAccess`、完整 `.ts` 的 `@typescript-eslint` 类型规则风险面及 `src/globe/` `checkJs`（`tsconfig.globe-check.json`）统计。
8. **存量分配表（谁做什么，不搞清零运动）**：基线命中按域计数如下（`scripts/type-baseline.json` 生成时刻的存量；`rust-kernel/` 与 `world-package.ts` 为 0 命中）。总量靠每个碰代码的人在自己改的文件上顺手下压，不设「某一个 PR 清零两万处」的目标：

   | 域 | 命中文件 | 显式 any 合计 | `as unknown as` 双断言 | `@ts-ignore` |
   |---|---|---|---|---|
   | `ui` | 67 | 6823 | 21 | 0 |
   | `society` | 88 | 4358 | 1 | 10 |
   | `town` | 64 | 4299 | 1 | 0 |
   | `sim` | 71 | 3894 | 0 | 6 |
   | `citygen` | 10 | 2365 | 3 | 0 |
   | 根目录小模块（coast-field 等 6 文件） | 6 | 4 | 8 | 0 |
   | `kernels` | 1 | 0 | 1 | 0 |

   推进顺序：先清空小域当样板（kernels、根目录小模块），再按单文件逐个认领大域文件（建议从所在域最近要改的文件开始）。认领时在自己 PR 描述写明文件与预期下调数，避免两人同改一个文件。基线为零的域（`rust-kernel/`、`world-package.ts`）没有认领任务，保持零即可。
9. **给 AI Agent 的常驻指令（读到本节即执行，不需要任何人转抄或额外提示）**：
   - 当你改动本仓库任何 `.ts` 文件时，先用 `npm run check:type-safety` 看该文件基线计数；计数为零时你只需保持零，禁止引入任何显式 `any` 与抑制注释；
   - 计数大于零时，你必须在本次范围内把参数/返回值/字段补上具体类型或结构接口（无类型边界先 `unknown` 再用 `typeof`/`in` 守卫或类型谓词收窄），使该文件类型洞总数**严格低于基线**；一次任务以一个文件为宜，不顺手改邻域文件；不改变运行时逻辑、字符串与数值；
   - 交付前依次跑：`node scripts/check-type-safety.cjs --write-baseline`（人工核对基线 diff 只降你改的文件）→ `node scripts/check-type-safety.cjs --changed <base>`（确认净下降）→ `npm run check:types` → `npm run build:all` → `npm run verify:package` → 相关单测，文件在格式化清单内时再跑 `npm run format:check`；
   - 回报时写明该文件改动前后各类计数、新接口清单、测试结果与生成产物是否有变化（有变化按 AGENTS.md 红线第 2 条抬戳）；
   - 禁止：全仓格式化、批量文本替换 `any`、调高基线、改 `parts/` 骨架、改存档/Worker 契约形状。纯空白格式化 diff 会被 `--changed` 自动豁免净下降要求，但逐类上限仍然适用。
