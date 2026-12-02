# 源码、运行文件与构建产物映射

`site/` 是实际运行的网页发布树。`src/` 只保存部分模块的开发源代码。修改前先确认下表中的维护入口和产物关系。

## 有明确构建入口的模块

| 开发源文件 | 运行文件 | 构建命令 | 维护要求 |
| --- | --- | --- | --- |
| `src/globe/entry.js` 及依赖 | `site/engine/globe/globe-bundle.js` | `npm run build:globe` | 修改源码后重新生成 bundle，并审查产物变化 |
| `src/world-package.ts` | `site/engine/app/world-package.js` | `npm run build:world-package` | 修改源码后重新生成 IIFE 产物 |

## 有源文件但当前未接入统一构建的模块

| 开发源文件 | 运行文件 | 当前状态 |
| --- | --- | --- |
| `src/coast-field.ts` | `site/engine/core/coast-field.js` | 仓库保存运行文件，需按现有构建方式同步 |
| `src/coast-noise.ts` | `site/engine/core/coast-noise.js` | 仓库保存运行文件，需按现有构建方式同步 |
| `src/map-image-export.ts` | `site/engine/app/map-image-export.js` | 仓库保存运行文件，需按现有构建方式同步 |
| `src/map-layer-export.ts` | `site/engine/app/map-layer-export.js` | 仓库保存运行文件，需按现有构建方式同步 |
| `src/viewport.ts` | `site/app/viewport.js` | 仓库保存运行文件，需按现有构建方式同步 |
| `src/native-download.ts` | `android/assets/native-download.js` | Android 下载桥接运行文件 |
| `src/town/*.ts` | `site/engine/town/*.js` | 城市内部地图运行文件，构建方式按城市模块维护 |

## Rust/WASM

| 源文件 | 运行产物 | 当前状态 |
| --- | --- | --- |
| `src/terrain-analysis/src/*.rs` | `site/engine/app/terrain-analysis.wasm` | Rust crate 使用 `cdylib`，生成目标为 `wasm32-unknown-unknown` |

顶层 `package.json` 没有 Rust/WASM 生成脚本。修改 Rust 代码后需要使用项目维护者确认过的 Rust/WASM 工具链构建，检查 WASM 文件被网页加载，并在提交中记录工具链和构建命令。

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
npm run build:globe
npm run build:world-package
```

随后检查对应 `site/` 产物是否生成、页面能否加载、浏览器控制台是否出现错误。不要把 `node_modules/`、临时目录、调试日志或本地 APK 提交到仓库。
