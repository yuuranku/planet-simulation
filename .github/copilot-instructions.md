# GitHub Copilot Instructions

本仓库所有开发与协作规范以根目录 [`AGENTS.md`](../AGENTS.md) 为唯一事实源。生成代码或修改文件时请严格遵守：

1. **只修改 `src/` 源码**（或 `docs/source-runtime-map.md` 中列明的手工维护例外），绝不建议或提交 `site/` 下的构建产物与 `.wasm`。
2. **新增独立 TS 文件必须包裹在 IIFE `(function (G) { 'use strict'; ... })(globalThis);` 内**（`src/globe/` ES 模块除外），并同步登记 `scripts/build-ts.cjs` 与 `.gitignore`。
3. **所有 Rust WASM 改动须遵守只增不改槽位原则**，提供等价 JS 兜底并在调用点补 `try/catch` trap 解绑重试。
4. **任何修改运行时脚本或 WASM 的改动必须同步抬高 `?build=` 缓存戳**（含主页面与 `worker.js` 交集以及 4 处 WASM URL），并通过 `npm run verify:package` 检查。
5. **保持 `site/` 手工文件既有行尾**，避免无意义的整文件格式化 diff；详细步骤见 `docs/change-runbooks.md`。
