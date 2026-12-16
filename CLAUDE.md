# CLAUDE.md

本仓库全部开发规范、源码归属、修改红线、构建与验收命令均以根目录 [`AGENTS.md`](AGENTS.md) 为**唯一事实源（SSOT）**。

在开始任何代码修改前，请务必先完整阅读 `AGENTS.md`，并牢记最高优先级红线：
1. 改手写代码只改 `src/`，严禁提交 `site/` 生成产物或 `.wasm`。
2. 改任何运行时 JS/WASM 必须同步抬升强缓存 `?build=` 戳并运行 `npm run verify:package`。
3. 改 `site/` 手工文件严禁带入整文件行尾 diff；`town-view.js` 为无构建快照，与 `src/town/` 不会自动同步。
4. 新增独立 TS 模块默认用 IIFE 包裹防污染全局 `tsconfig` 命名空间。
5. 提交前按顺序跑通 `npm run build:all`、`npm run build:wasm`、`npm run check:types`、`npm run verify:package` 与 `node --test "tests/*.test.cjs"`。
