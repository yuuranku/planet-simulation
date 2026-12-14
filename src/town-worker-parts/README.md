# town-worker 片段（拆包第一步）

`site/engine/town/town-worker.js`（27,104 行）原本是一次打包产物：62 个源码标记部位
（`// 星球推演 · 城市生成器源码/src/xxx`）被拍平进一个立即执行函数，共用同一作用域，
靠后缀改名避冲突（如 `culture`/`culture2`）。

这里是按标记原样切出的 62 个片段，文件名序号即原拼接顺序。

规则：

- 片段不是独立模块，不许单独加载、不许加 `import`/`export`——它们靠共享作用域互相调用。
- 改生成代码请改这里的片段，然后跑 `npm run build:town-worker` 重新拼
  `site/engine/town/town-worker.js` 提交。CI 漂移表含该产物，忘拼会红。
- 拆分当时的验收：62 片按序拼接与拆分前原文件逐字节一致（md5 9bd4adda08436784aa6b7e58e02f8be5，LF 归一化），行为零变化。
- 第二步（进行中）：叶子片段（不引用其他片段的）逐批转 TS 独立文件到 `src/town/<stem>.ts`，
  由 `build:ts` 编出 `site/engine/town/<stem>.js`，经头部 importScripts 在拼接 IIFE 之前加载；
  名单与加载顺序在 `scripts/build-town-worker.cjs` 的 `convertedParts` 里，转换后删共和国片段文件。
  验收：转译产物与原片段逐 token 等价、worker 加载冒烟、town 测试全绿。非叶子片段仍按上面规则拼接，
  不要动片段的函数改名和执行顺序。design 文档里的 layoutHash 全量验收待真实输入夹具补上后加。
  `town-lab.js` 是另一份已分叉的打包副本（与本文件 10,774 行重复），不从这里生成，退役与否单独决定。
