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
