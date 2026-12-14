# town-worker 拆包（已完成）

原 `site/engine/town/town-worker.js`（27,104 行）是 62 个源码片段拍平进一个 IIFE 的打包产物。
拆包两步都已完成，片段源文件已删除，本目录只留这份说明：

1. 第一步：按打包标记切成 62 个片段，`npm run build:town-worker` 按序拼接，逐字节一致。
2. 第二步：逐片段转 TS 独立文件到 `src/town/<stem>.ts`（子代理分批机械转换：只加类型、
   代码逐行照抄），验收为转译产物与原片段逐 token 等价。最后 27 片是强连通圈，
   整圈转换后原子拼装：清占位 declare、按加载期依赖拓扑排序加载、删片段。

现在的结构：

- 源码在 `src/town/*.ts`（62 份对应原片段 + bridge-water、institution-* 四份既有文件）。
- `npm run build:ts` 编出 `site/engine/town/<stem>.js`（经典脚本，顶层名进全局作用域；
  已转 TS 同处一个程序，跨文件引用靠全局可见，不需要 import/export）。
- `npm run build:town-worker` 生成纯头部的 `town-worker.js`：注入脚本 + 62 份按拓扑序
  importScripts，`worker-entry.js` 殿后挂 `self.onmessage`。

改代码请改 `src/town/*.ts` 后跑 `npm run build:ts && npm run build:town-worker` 提交。
新增文件要同步三处：build:ts 条目、build-town-worker.cjs 的清单（按加载依赖排位）、CI 漂移表。

生成级验收：`tests/town-generation-hash.test.cjs` 用合成输入真实跑 skeleton+audit 钉
layoutHash（JS 与 WASM 两路径同值）。未做：`town-lab.js` 仍是
另一份已分叉的打包副本（与原 worker 约 10,774 行重复），由同一批源码重新生成或退役待定。
