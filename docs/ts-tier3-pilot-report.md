# Issue #29 第三档 A/B 试点评估报告

> 评估基线：`main` (`290131e`)，分支 `feat/issue-29-pilot`；TypeScript 版本 `7.0.2`（tsgo 原生编译器）。  
> 一键复现命令：`node scripts/audit-tier3.cjs`（只读，不修改 `tsconfig.json` 或运行时构建）。

---

## 一、第三档 A：`noUncheckedIndexedAccess` 试点评估

### 1.1 结论摘要

- **暂不在全仓 `tsconfig.json` 开启 `noUncheckedIndexedAccess`**。
- 试点前全仓（328 个 `.ts` 文件）在 `npx tsc --noEmit --noUncheckedIndexedAccess` 下共 **10,629** 处错误；仅清理单个中型几何域文件 `src/town/geom.ts`（158 处自身错误）并收窄其定长元组返回类型后，全仓错误净下降 **383** 处至 **10,246** 处（273 个文件有错，55 个文件 0 错误）。
- 这表明：优先治理**高扇出基础几何/工具模块**（特别是把固定维度返回值从 `number[]` 收窄为定长元组），能产生显著的跨文件级联消错收益。

### 1.2 9 个样板文件核对

核对任务清单中的 9 个零/低 `any` 样板文件在 `--noUncheckedIndexedAccess` 下的实测结果：

| 样板文件 | `noUncheckedIndexedAccess` 错误数 | 典型特征 / 根因 |
| --- | ---: | --- |
| `src/rust-kernel/kernel-abi.ts` | 0 | 纯常量与接口定义，无未守卫下标访问 |
| `src/viewport.ts` | 0 | 纯标量运算与 DOM API，无动态数组下标 |
| `src/native-download.ts` | 0 | 基于方法调用与 `Map`/流接口，无裸数组索引 |
| `src/world-package.ts` | 2 | 仅 2 处局部下标未判空（L193） |
| `src/life-text.ts` | 2 | 仅 2 处数组取值未判空（L133-134） |
| `src/life-story.ts` | 3 | 数组取值返回 `string \| undefined` 与 `exactOptionalPropertyTypes` 联动（L81、L95） |
| `src/naming.ts` | 8 | 环形取模 `list[(c + t) % list.length]`、权重表 `E.w[i]` 与函数表 `forms[t % forms.length]()` |
| `src/coast-field.ts` | 10 | `Float32Array` / `Uint8Array` 网格下标 `distance[j]`、`terrain[i]`、`precise[i]` |
| `src/kernels/noise-core.ts` | 44 | Simplex 2D/3D 热循环查表 `P[ii + P[jj]]`、`GX[g]`、`g3[g]` |

**核心启发**：
1. 3 个零错误文件均避免裸下标读取或使用具名结构/方法访问；
2. 4 个低错误文件（`world-package.ts`、`life-text.ts`、`life-story.ts`、`naming.ts`，合计 15 处）均可低成本用「局部读取 + 判空 / `??`」收口；
3. 数值/网格密集型内核（`noise-core.ts`、`coast-field.ts`）错误集中在 TypedArray 查表，强行全局开启会导致大量无语义噪音或诱发滥用 `!`。

### 1.3 中型域试点：`src/town/geom.ts` 完整清理

- **清理前**：`noUncheckedIndexedAccess` **158** 处错误；`scripts/type-baseline.json` 命中 `{ arrayAny: 3, colonAny: 3 }`（共 6 处显式 `any`）；另含 2 处历史非空断言（`st.pop()!`、`mark!`）。
- **清理后**：
  - `npx tsc --noEmit --noUncheckedIndexedAccess` 下 `src/town/geom.ts` **0 错误**；
  - 全仓错误从 **10,629** 降至 **10,246**（除本文件 158 处外，通过定长元组返回类型顺带消除了 `src/town/` 下游调用点 **225** 处级联错误）；
  - `scripts/type-baseline.json` 中 `src/town/geom.ts` 显式 `any` 计数 **6 → 0**（整条记录清零移除）；
  - 全文件 **0 处 `!` 非空断言**，无任何 `@ts-ignore` / `@ts-expect-error`。
- **实际工作量**：503 行源码 → 599 行（+96 行），单文件一次迭代完成，改动集中且运行时数值逻辑等价。
- **代表性修法（已沉淀至 `docs/change-runbooks.md` §6 第 7 条）**：
  1. **前置长度校验 + 成对坐标局部判空**：在 `area`、`perimeter`、`pointInPoly`、`distPolySeg`、`obb`、`satDepth`、`polysOverlap` 等函数中前置 `if (n < 4) return ...`，循环内先读 `const xi = p[i], yi = p[i + 1], ...; if (xi === undefined || ...) continue;`，同时防奇数长度/稀疏数组 `NaN`；
  2. **定长元组替代宽泛 `number[]`**：将 `centroid(p)` 改为 `[number, number]`、`bbox(p)` 改为 `[number, number, number, number]`、`segX(...)` 改为 `[number, number] | null`、`insetEdges` 内 `V` 改为 `Array<[number, number]>`、`marching` 内 `ip` 改为 `[number, number]`，直接消除本文件及下游解构报错；
  3. **消除无谓临时数组与 `!`**：`chaikin` 用标量 `q0..q3` 替代 4 元临时数组；`douglas` 用 `for (let top = st.pop(); top !== undefined; top = st.pop())` 替代 `st.pop()!`；
  4. **泛型收紧容器类**：`Grid` 改为 `class Grid<T = number>`，`query` 内对 `stamp` 补 `typeof id === "number"` 与 `mark !== undefined` 守卫，清零 6 处显式 `any` 与 `mark!`。

### 1.4 全仓错误按域分布与分批推进建议

清理 `src/town/geom.ts` 后，全仓 10,246 处错误按域分布如下：

| 域 | 剩余错误数 | 占比 | 建议推进优先级 |
| --- | ---: | ---: | --- |
| `(root)` 根目录小模块 | 60 | 0.6% | **P1（首批）**：体量小、高复用，1-2 个 PR 即可清零 |
| `kernels` | 44 | 0.4% | **P1（首批）**：仅 `noise-core.ts` 单文件，需兼顾热循环性能 |
| `citygen` | 604 | 5.9% | **P2**：10 个完整 `.ts` 文件，无 `parts/` 分段，易于整域闭环 |
| `ui` | 659 | 6.4% | **P2**：错误密度低，多为事件/配置数组读取 |
| `sim` | 2,381 | 23.2% | **P3**：含大量 TypedArray 网格与 `parts/` 分段 |
| `society` | 2,985 | 29.1% | **P3**：含历史模拟表与 `parts/` 分段 |
| `town` | 3,513 | 34.3% | **P3**：几何密集，建议优先继续清理 `graph.ts`/`site.ts` 等高扇出基础模块 |

**分批推进策略**：
1. 保持全仓 `tsconfig.json` 不开 `noUncheckedIndexedAccess`；
2. 对已清零的域/文件清单，可建立只读的 `tsconfig.indexed-access-pilot.json`（或由 CI 增量校验已清零文件清单不反弹）；
3. 按 `P1 → P2 → P3` 随业务改动顺手推进，优先收窄高扇出公共函数的返回元组类型。

---

## 二、第三档 B：ESLint 类型规则与 `src/globe/` `checkJs` 评估

### 2.1 `@typescript-eslint` 依赖兼容性与统计口径

- **关键环境约束**：本仓库当前锁定 `typescript: ^7.0.2`（原生编译器 tsgo，`require('typescript').createProgram === undefined`），且 `devDependencies` 未安装 `eslint` / `typescript-eslint`。
- `typescript-eslint` v8 的 typed linting（`projectService` / `project`）强依赖 TypeScript 5.x/6.x JS 编译器 API，**在 TS 7.0.2 下无法直接运行**。为避免降级 TS 破坏 `erasableSyntaxOnly` 与全仓极速类型检查，本试点采用零新增依赖的只读静态扫描脚本 `scripts/audit-tier3.cjs` 覆盖全部 **207** 个完整 `.ts` 文件（自动排除 **121** 个 `src/*/parts/` 非完整片段）。

### 2.2 完整 `.ts` 文件（207 个）目标规则风险面实测

| 规则类别 | 实测候选/来源数 | 分布与典型命中 | 落地建议 |
| --- | ---: | --- | --- |
| `no-floating-promises` | 10 处候选（约 8 处真悬空） | `citygen/app.ts` (`openCity`、`start`)、`ui/city.ts` (`openFort`)、`ui/map-import.ts` (`paint`)、`ui/person.ts` (`finish`) | **首批推荐**（待支持 TS 7 的 type-aware linter 就绪，如 `tsgolint` / `oxlint --type-aware` 或 `typescript-eslint` 支持 TS 7 后即可开启） |
| `no-misused-promises` | 21 处 | `addEventListener(..., async ...)`、`self.onmessage = async ...`、`el.ontoggle = async ...`、`ui/home.ts:427` `.forEach(async ...)` | **首批推荐**，命中全为真实异步回调风险，单 PR 即可修完 |
| `switch-exhaustive-check` | 18 个 `switch` 中 10 个无 `default:` | `town` 5、`sim` 4、`society` 1 | **首批推荐**，体量极小，补 `default` 或 `never` 穷尽校验成本低 |
| `no-unsafe-*` (`assignment`/`member-access`/`call`/`return`/`argument`) | 177 个完整文件含 **13,348** 处显式 `any` 源（30 个文件已为 0） | `town` 4,260、`ui` 2,534、`citygen` 2,337、`society` 2,216、`sim` 2,000、`(root)` 1；按每次引用扩散 2–4 倍估算，直接开启将触发 **2.5 万–5 万+** 报错 | **禁止现阶段全仓开启**；先依托现有 `check-type-safety.cjs` 显式 `any` 棘轮持续下压，仅对已清零的 30 个完整 `.ts` 文件后续可率先开启 |

### 2.3 `src/globe/` 只读 `checkJs` 配置与错误分布

已新增独立只读检查配置 [`tsconfig.globe-check.json`](../tsconfig.globe-check.json)（`allowJs: true`、`checkJs: true`、`strict: false`、`noEmit: true`，不改动 `src/globe/` 的 ES 模块形态与 `npm run build:globe` 打包流程）。

实测 `src/globe/`（共 12 个 `.js` 文件）结果：

#### 模式 1：`npx tsc -p tsconfig.globe-check.json`（`strict: false`）—— 共 **27** 处错误（9 个文件 0 错误）

| 文件 | 错误数 | 错误码分布 | 根因归类 |
| --- | ---: | --- | --- |
| `src/globe/globe-celestial.js` | 16 | `TS2339`: 16 | DOM 查询结果窄化缺失（`HTMLElement`/`Element` 上访问 `.checked`、`.value`、`.disabled`、`.options`、`.dataset`、`.hidden`） |
| `src/globe/entry.js` | 10 | `TS2339`: 10 | 6 处 DOM 窄化（`.disabled`、`.value`、`.checked`）+ 4 处 `window` 自定义挂载（`loadAtlasTheme`、`mountGlobeMagic`、`WorldAtlasMapLoading`） |
| `src/globe/globe-environment.js` | 1 | `TS2339`: 1 | 1 处 `HTMLElement` 访问 `.value`（L115） |
| 其余 9 个文件 | 0 | — | 全部零错误通过 |

#### 模式 2：`npx tsc -p tsconfig.globe-check.json --strict`（`strict: true`）—— 共 **351** 处错误

- 按文件：`globe-celestial.js` (122)、`entry.js` (107)、`globe-motion.js` (36)、`globe-surface.js` (22)、`globe-environment.js` (20)、`globe-relief.js` (16)、`globe-clouds.js` (10)、`globe-rings.js` (9)、`globe-star.js` (5)、`globe-lighting.js` (2)、`globe-names.js` (2)；`globe-surface-lighting.js` 0 错误。
- 按错误码：`TS7006` (118)、`TS7005` (50)、`TS7031` (41)、`TS18047` (39)、`TS2339` (33)、`TS2531` (28)、`TS7034` (19)、`TS7016` (9)、`TS7053` (9)、`TS18046` (3)、`TS2345` (2)。

**`src/globe/` 推荐收口路径**：
1. **阶段 1（极低成本，推荐立刻排期）**：在 `strict: false` 下补一个局部 `src/globe/globe-globals.d.ts`（声明 `window` 上 3 个挂载接口）+ 用 `instanceof HTMLInputElement / HTMLSelectElement / HTMLButtonElement / HTMLElement` 窄化 23 处 DOM 访问，即可让 `npx tsc -p tsconfig.globe-check.json` 达到 **0 错误**并接入 CI 阻断；
2. **阶段 2（按需渐进）**：在关键算法文件（`globe-surface.js`、`globe-motion.js`、`globe-celestial.js`）逐步补 JSDoc `@param` / `@returns` 注解，再评估开启 `strict: true` 或迁移为 `.ts` ES 模块。
