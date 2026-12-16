# town-worker 拆包（已完成）

原 `site/engine/town/town-worker.js`（27,104 行）是 62 个源码片段拍平进一个 IIFE 的打包产物。
拆包两步都已完成，片段源文件已删除：

1. 第一步：按打包标记切成 62 个片段，按序拼接逐字节一致（机制已退役）。
2. 第二步：逐片段转 TS 独立文件到 `src/town/<stem>.ts`（机械转换：只加类型、
   代码逐行照抄），验收为转译产物与原片段逐 token 等价。最后 27 片是强连通圈，
   整圈转换后原子拼装：清占位 declare、按加载期依赖拓扑排序加载、删片段。

现在的结构：

- 源码在 `src/town/*.ts`（62 份对应原片段 + bridge-water、institution-* 四份既有文件）。
- `npm run build:ts` 编出 `site/engine/town/<stem>.js`（经典脚本，顶层名进全局作用域；
  已转 TS 同处一个 TS 程序，跨文件引用靠全局可见，不需要 import/export）。
- `npm run build:town-worker` 生成纯头部的 `town-worker.js`：注入脚本 + 62 份按拓扑序
  importScripts，`worker-entry.js` 殿后挂 `self.onmessage`。
- `town-lab.js` 已改同源生成：`scripts/build-town-lab.cjs` 按同一拓扑序拼 61 份共用
  输出（去 worker-entry）加 `src/town/lab/*.ts` 的 9 份 lab 独有输出。

改代码请改 `src/town/*.ts` 后跑 `npm run build:ts && npm run build:town-worker`。
新增文件要同步两处：`build:ts` 条目、`scripts/build-town-worker.cjs` 的清单（按加载依赖排位）。
生成产物不入库，CI 先 `build:all` 再跑测试。

生成级验收：`tests/town-generation-hash.test.cjs` 用合成输入真实跑 skeleton+audit 钉
layoutHash（JS 与 WASM 两路径同值，含内陆/滨海/河谷三场景）。
