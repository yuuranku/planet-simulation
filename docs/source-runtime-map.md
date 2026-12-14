# 源码、运行文件与构建产物映射

`site/` 是实际运行的网页发布树。`src/` 只保存部分模块的开发源代码。修改前先确认下表中的维护入口和产物关系。

## 有明确构建入口的模块

所有 `src/**/*.ts` 均已接入统一构建：`npm run build:ts` 逐文件转译经典脚本模块（不打包、保持全局挂接方式不变），`src/world-package.ts` 仍由 `npm run build:world-package` 打包为 IIFE。`npm run check:types`（`tsc --noEmit`，严格模式）校验全部 TS 源码；CI 在构建后对各运行文件做漂移检查，产物与仓库不一致即失败——修改 TS 后必须重新生成并提交对应运行文件，不要再直接改运行文件。

| 开发源文件 | 运行文件 | 构建命令 | 维护要求 |
| --- | --- | --- | --- |
| `src/coast-field.ts` | `site/engine/core/coast-field.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/coast-noise.ts` | `site/engine/core/coast-noise.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/viewport.ts` | `site/app/viewport.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/map-image-export.ts` | `site/engine/app/map-image-export.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/map-layer-export.ts` | `site/engine/app/map-layer-export.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/native-download.ts` | `android/assets/native-download.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/town/*.ts` | `site/engine/town/*.js` | `npm run build:ts` | 改 TS 后重新生成运行文件 |
| `src/world-package.ts` | `site/engine/app/world-package.js` | `npm run build:world-package` | 修改源码后重新生成 IIFE 产物 |
| `src/globe/entry.js` 及依赖 | `site/engine/globe/globe-bundle.js` | `npm run build:globe` | 修改源码后重新生成 bundle，并审查产物变化；bundle 漂移检查尚未接入 CI（压缩产物差异无法直接审阅），改动需浏览器验证 |

## 仍只有运行文件、没有 TS 源的模块

`site/engine/core/`、`site/engine/app/`、`site/engine/citygen/`、`site/engine/evidence/`、`site/engine/town/` 中的其余 JS 仍直接维护运行文件（见下节）。把它们迁入 `src/` 时应沿用上面的模式：一个模块一个 PR，移植后用标记等价比对确认行为不变，再纳入 `build:ts` 与漂移检查。

## Rust/WASM

| 源文件 | 运行产物 | 当前状态 |
| --- | --- | --- |
| `src/terrain-analysis/src/*.rs` | `site/engine/app/terrain-analysis.wasm` | Rust crate 使用 `cdylib`，生成目标为 `wasm32-unknown-unknown` |

修改 Rust 代码后运行 `npm run build:wasm`（脚本：`scripts/build-wasm.cjs`，生成 `wasm32-unknown-unknown` release 产物并写入 `site/engine/app/terrain-analysis.wasm`，打印字节数与 sha256），再检查 WASM 文件被网页加载。CI 的 rust 任务会做 `cargo check` 加 release 构建并校验产物非空。ABI 槽位表冻结在 `src/rust-kernel/kernel-abi.ts`；不做字节级漂移校验（工具链版本差异会改变字节），重构分工与进度见 `docs/ts-rust-refactor.md` 与根目录 `STATE.md`。

## 只有运行文件的核心模块

以下目录中的很多文件没有对应的 `src/` 源文件，修改时直接维护运行文件

- `site/engine/core/`
- `site/engine/app/`
- `site/engine/city/`
- `site/engine/evidence/`

重要入口包括

| 运行文件 | 职责 |
| --- | --- |
| `site/engine/core/worker.js` | 世界生成和历史推演 Worker 入口 |
| `site/engine/app/main.js` | 引擎界面初始化和 Worker 通信 |
| `site/engine/app/world-store.js` | 世界状态和浏览器存储 |
| `site/engine/app/map.js` | 地图显示和交互 |
| `site/engine/app/timeline.js` | 历史时间线 |
| `site/engine/app/military-panel.js` | 军事界面 |
| `site/engine/globe/globe.html` | 三维地球页面入口 |
| `site/engine/town/lab.html` | 城市内部地图入口 |

直接修改运行文件时，Pull Request 必须说明修改路径、运行入口、验证方式和是否需要同步开发源文件。

## 构建产物审查

构建相关 Pull Request 至少执行

```powershell
npm ci
npm run check:types
npm run build:globe
npm run build:world-package
npm run build:ts
```

随后检查对应 `site/` 产物是否生成、页面能否加载、浏览器控制台是否出现错误。不要把 `node_modules/`、临时目录、调试日志或本地 APK 提交到仓库。
