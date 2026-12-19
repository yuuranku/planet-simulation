# Mod 运行时与通用扩展框架（第三阶段）

> 本文记录受限 WASM 运行时。新增计算挂钩、独立构建和存档锁见[第一版框架](模组框架第一版开发方案.md)。下文测试数字仅对应当时版本。

本文面向需要让第三方逻辑真正改变世界状态的作者、审核者与生成文档的 AI。**纯声明式 Schema 1保持原样**，其手册不教本文字段；本文描述独立的 **Schema 2 逻辑包 + 实验运行时**。

> 状态说明：运行时默认关闭，逻辑包默认不执行。只有用户在「扩展运行时」面板为当前世界、当前模块摘要逐项授权后，对应阶段才会被调用。所有验证都由宿主完成；模块输出一律视为不可信。

## 1. 能力与边界一览

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| Schema 1 纯声明式包、管理器、组合保存 | 已支持 | 旧校验器拒绝 `schema:2`，不会把逻辑包当规则碎片加载 |
| Schema 2 逻辑包校验与 ZIP 解包（显式文件清单、摘要、CRC、总量） | 已支持 | `ModApi.validate2` / `unpackWithFiles` |
| 独立 Worker + 受限 WebAssembly 模块 | 已支持（Node 实测） | 每个任务新建 Worker，宿主看门狗超时终止 |
| 显式权限授权、按世界/摘要绑定 | 已支持 | IndexedDB 独立存储 `planet-mod-runtime-1`，不随世界导出 |
| 有类型意图事务：规则、资料、阶段、区域、指标、实体、模块状态 | 已支持 | 提交前整批校验；失败不改世界；修订号乐观并发 |
| 规则写入进入真实求解器 | 已支持（A/B 实测） | `state.modRuntime.rules` 经 `Config.toCfg` 进入水文/人文/历史 cfg |
| 地形高度补丁（程序生成地形） | 部分支持（Node 真实算法 A/B 实测） | `terrain` 意图 → `modRuntime.terrainPatches` → `Config.toCfg` 的 `cfg.terrainPatches` → worker 在 `Planet.build` 后、`naturalWorld` 前调用 `TerrainPatches.apply`；影响真实高程、气候派生与水文径流。上传地图、地球参考底图、创作底稿被拒绝；不重算湖盆种子与板块 |
| 人口承载基线/时代上限/硬上限（规则） | 部分支持（边界函数单测 + Society 接线） | 新增 `population.capacityBaseline`、`population.eraCap`、`population.capMax` 三个规则 → `cfg.capacityBaseline/populationEraCap/populationCapMax` → `Society` 用 `PopulationCapacity.bounds`（双精度）计算 `popMin/popMax`；支持 50,000,000,000 与 2^31/2^32 精确整数；整链 `Society.run` 长程 A/B 与显示层审计未做 |
| 气候温度偏移/降水倍率（规则） | 部分支持（真实 `Climate.derive` A/B 实测） | 新增 `climate.temperatureOffset`（±20℃）、`climate.precipitationMultiplier`（0.1–5）规则，在 `Climate.derive` 升采样后统一调整季节温度/降水；实测 `Tann` 偏移 +8℃、`Pann`×1.8，影响雪线/胁迫/分类与下游水文；不支持局地格点场写入与模拟气象场改写 |
| 土壤肥力倍率（规则） | 部分支持（真实 `Soil.compute/coarseFertility` A/B 实测） | 新增 `soil.fertilityMultiplier`（0.25–3）规则 → `cfg.fertilityMultiplier`；`Soil.compute` 逐格肥力乘倍率并夹在 0–1，内部缓存键包含倍率避免串值；实测全分辨率肥力按倍率变化、`coarseFertility` 供 Society 的 `soilF` 随之变化；**整链 `Society.run` 农业潜力/人口 A/B 未做**，仅支持全局倍率 |
| 文化/宗教/物种资料注册（runtime libraries） | 部分支持（三类资料校验与 cfg 合并已验证，传播未测） | `library` 意图经 `HumanRules.validateLibrary` 校验后写入 `modRuntime.libraries`，`Config.toCfg` 合并进 `customLibraries/customReligions/speciesLibraries`；测试覆盖文化注册→cfg 合并/冲突/移除，以及物种与宗教注册→cfg→`HumanRules.species(cfg)` 地表/海底解析；**传播/适应性 A/B、编辑器与全局资料库同步未做** |
| 城镇建筑楼层参数（规则） | 部分支持（真实 town-worker 细节层 A/B 实测） | 新增 `town.storeys`（0.25–3）→ `cfg.storeysScale` → `CityInput.buildAt` 的 `city.storeysScale` → `town/styles.ts resolveParams` 缩放 `p.storeys`（≥1）；测试用真实 town-worker skeleton+detail 消息比较 `partH` 总高度：1.8 倍率提高总高度且部件数不减少、倍率 1 与原版输出一致；并覆盖 `town.density/builtDensity`、`town.blockLength/blockDepth/grid→blockLength/blockDepth/gridWeight`、`town.coverage/lotFront→coverageScale/lotFrontScale`（覆盖率夹 0.05–0.95、临街面宽缩放）改变真实 town-worker 输出；**未覆盖真实城图 UI、缓存键与重开**，城市布局/建筑类型/选址结构写入仍未实现 |
| Schema 2 并入 #11 组合管理器 | 部分支持（代码接入与混合快照测试；已在 Chrome 测试组合导入、取消、保存及刷新） | 模组管理器可导入/启用/保存按组合选择的 Schema 2 包；`ModApi.resolve/analyze` 接管混合解析与声明式编译，`Config.validateState/toCfg` 用 `ModApi.analyze` 处理混合快照，`NativeMods` 指标评估先经 `ModApi.evaluatePackages` 投影；组合导出附带 `logicFiles`（base64 模块字节），导入时逐项校验长度/摘要并安装到 `ModHost` 包存储；**启用组合不会自动授权或自动绑定**，仍需在扩展运行时面板授权/绑定；含 Schema 2 快照的世界需要新客户端（旧 Schema 1 客户端会按版本拒绝） |
| 受控面板、声明动作、显式推进一步（tick） | 已支持（Node 逻辑 + Chrome 无头实测） | 纯文本面板；动作与 tick 都需要独立权限；Chrome 无头夹具验证了面板打开、授权复选框、真实 Worker/IndexedDB 运行与超时终止 |
| 独立系统命名空间、实体与持久状态 | 已支持 | 宿主不含任何专有系统分支；随世界存档保存 |
| 历史续演场景（原版历史求解器检查点） | **不在 #28 职责内** | #28 只提供通用读写、持久化、受控调用与显式 tick 等底层能力；续演算法、推进按钮和专用历史状态由 Mod 作者自行定义（见 §8 与依赖分析文档） |
| 直接重建城图/建筑、任意国界编辑等逐域适配 | 未实现 | 需要各域事务适配器；现仅给出通用规则/注册/实体/状态通道 |
| 浏览器（Chrome 无头夹具）、Android 真机 | 部分实测 | Chrome 无头通过 CDP 夹具验证真实 Worker、IndexedDB 授权、模块运行/自动阶段/超时与面板打开；完整游戏外壳、移动窄屏、主题与 Android WebView 未实测 |
| 绝对安全保证 | 不宣传 | 详见 §6 安全模型与残余风险 |

## 2. 版本契约

| 维度 | 常量 | 值 | 作用 |
| --- | --- | --- | --- |
| 包格式 Schema | `ModApi.PACKAGE_SCHEMA` | `2` | 与 Schema 1 分开；旧客户端最先检查 `schema===1` |
| 宿主 API | `ModApi.HOST_API` | `1.0.0` | 清单、模块声明与输入快照字段的契约版本 |
| 模块 ABI | `ModApi.ABI` | `1` | WebAssembly 导出与 JSON 协议版本 |
| 模块状态版本 | `logic[].stateSchema` | 1–1000 | 每个模块独立；变化时拒绝自动迁移 |
| 游戏版本 | `gameVersions` | 三段或四段数字或尾部 `*` | 创建时校验；已存世界的快照不受补丁版本影响 |
| 运行时叠加层 | `state.modRuntime.format` | `1` | 世界内的运行时数据格式 |

运行时叠加层不是发布版本号；游戏补丁不会自动使旧外观世界或旧运行时叠加层失效（规则值仍逐项校验）。

## 3. Schema 2 逻辑包格式

下例展示结构，打包前须用实际模块的字节数和 SHA-256 替换占位值。单包 JSON 只允许声明式内容；带逻辑模块必须打成 ZIP。ZIP 根目录只能有 `mod.json` 以及 `logic[].file` 明确列出的文件，禁止未声明文件、子目录碎片、远程引用或自动下载。

```json
{
  "schema": 2,
  "id": "demo.counter",
  "name": "演示计数器",
  "version": "1.0.0",
  "apiVersion": "1.0.0",
  "gameVersions": ["1.7.11"],
  "requires": {}, "conflicts": [], "loadAfter": [],
  "rules": {},
  "logic": [{
    "id": "counter",
    "file": "logic/counter.wasm",
    "sha256": "64位小写十六进制",
    "bytes": 1234,
    "permissions": ["read", "write", "persist", "render", "interact", "advance"],
    "phases": ["world.afterCreate", "world.edit", "tick"],
    "stateSchema": 1,
    "apiVersion": "1.0.0",
    "abi": 1
  }]
}
```

计算挂钩使用 `framework: 1` 和 1–48 个 hooks，每项包含 key、mode、code。mode 取 before、after 或 replace。workerOverlay 是 64 位小写十六进制摘要。两者的构建和适用范围见[框架说明](模组框架第一版开发方案.md)。

### 3.1 字段与限额（全部由程序强制）

| 项 | 规则 |
| --- | --- |
| 顶层字段 | 仅 `schema,id,name,version,apiVersion,gameVersions,requires,loadAfter,conflicts,rules,periods,libraries,regions,system,scope,author,description,license,homepage,logic,framework,hooks,workerOverlay`；未知字段拒绝 |
| 声明式部分 | 与 Schema 1 同一校验器（字段白名单、数值范围、资料/阶段/区域/指标上限） |
| `logic` | 0–8 个模块；至少要有逻辑模块、有效声明、计算挂钩或推演模块摘要，否则拒绝 |
| 模块 ID | `^[a-z][a-z0-9]*([.-][a-z0-9]+)*$`，≤ 32 字符，包内唯一 |
| 模块文件 | `^logic/[a-z0-9][a-z0-9-]{0,31}\.wasm$`；不得重复；ZIP 中每个文件都必须被声明 |
| 单模块字节 | 1–262144（256 KiB）；声明 `bytes` 与实际长度必须相等 |
| 摘要 | `sha256` 64 位小写十六进制，宿主对实际字节重新计算 |
| 权限 | `read write register render interact persist advance` 的子集，无重复 |
| 阶段 | `world.beforeCreate world.afterCreate human.afterCreate history.afterSolve world.edit world.export world.unload tick state.migrate` 的非空子集 |
| 整包上限 | 压缩包 ≤ 2 MiB；解压逻辑文件总量 ≤ 1 MiB；ZIP64 拒绝 |
| ZIP 结构 | 根目录仅 `mod.json` + 声明逻辑文件；中央目录项数 ≤ 9；支持 store/deflate-raw；逐项 CRC32、长度、区间不重叠、可执行位/加密标志拒绝 |

## 4. 模块 ABI（固定宿主协议）

模块是纯计算 WebAssembly，**不能**访问页面、文件、网络、账号、凭据、进程或本体世界对象。

- 静态策略（宿主解析二进制段，不依赖 `WebAssembly.validate` 单独判定）：
  - 无任何 import；无函数表（table 段非空即拒绝）；无 `start` 段；唯一内存且必须带 max，`max ≤ 64` 页（≤ 4 MiB）；只能是经典无共享内存。
  - 导出**恰好**为 `memory`（memory）、`alloc`（i32→i32）、`run`（i32→i64）。
- 调用顺序：
  1. 宿主把输入 JSON（UTF-8，≤ 1 MiB）序列化；
  2. 调用 `alloc(len)` 得到指针，复核 `ptr + len` 位于当前内存内，写入输入；
  3. 调用 `run(len)`，返回 i64：高 32 位为输出指针，低 32 位为输出字节长度；
  4. 复核输出长度 ≤ 64 KiB、指针在界内、UTF-8 合法、JSON 合法（嵌套 ≤ 12、数组 ≤ 4096、字段 ≤ 512、禁止 `__proto__/constructor/prototype`）、顶层为对象并只含 `state,intents,panel,log,subscriptions`。
- 输入 JSON 字段：`apiVersion,abi,modId,modVersion,moduleId,moduleDigest,phase,action,inputs,tick,worldId,baseRevision,world,state,entities`。`entities` 只包含本模块命名空间（`id@version#模块id`）上一提交的实体集合副本；`ModHost.ownEntities(world, mod, moduleId)` 可在宿主侧读取同一份受控副本。`inputs` 只在已提交面板声明动作后发送，键必须是该面板 `fields` 中声明的字段，数值须为有限数字、文本 ≤200 字符、选择须在 `options` 内。
- `world` 仅在授予 `read` 后提供，否则为 `null`；宿主把当前状态与只读计算视图（面板在调用时传入 `appMain.data`）裁剪为：`worldId,revision,year,stats{最多 32 个有限数值字段},rules{声明式与运行时规则合并，最多 64 项},cities[≤48]{x,y,pop,name},countries[≤48]{pop,area,x,y,name},collections{cultures,religions,languages,provinces,works,wonders,rivers,tribes,species,heritage,naturals 各 {count,names[≤16]}},modules`（其他模块的私有状态与实体被剔除）。
  - `state` 仅为本模块上一提交的 `state`（其它模块状态不跨命名空间）。
- 资源与超时：模块大小、输入/输出、内存页由宿主静态与运行时双重限制；宿主对每次 `run` 新建专用 Worker 并设置 **1500 ms 看门狗**，超时 `terminate()` 并返回 `TIMEOUT`。编译、实例化、执行全部在该 Worker 中发生。同步 WebAssembly 指令数没有逐条计数，依靠有界内存 + 无导入 + 硬超时；这是明确的能力边界，而非绝对安全保证。

## 5. 权限、授权与存储

- 权限含义：`read` 读取世界切片；`write` 写规则与实体；`register` 注册资料/阶段/区域/指标；`render` 显示受控面板；`interact` 响应面板声明动作；`persist` 写模块状态；`advance` 显式推进一步。
- 授权粒度：`(worldId, 模块 id@版本#模块 id, sha256, 权限)`。模块摘要变化即失效，必须重新授权。授权只通过面板中的复选框显式产生。
- 授权不随世界导出（`state.modRuntime` 不含授权）；导入组合、导入世界或恢复旧世界都不会自动授权。用户可随时逐项撤销或点击「撤销此模块全部授权」（`ModHost.revokeAll`，返回被撤销的权限列表），下一次运行立即生效；`ModHost.listGrants` 返回当前世界该模块已授予的权限清单，用于面板与审计显示。
- 存储位置：`planet-mod-runtime-1` IndexedDB 的 `grants` 与 `packages` 两个对象仓库。`grants` 是用户本机授权记录；`packages` 保存逻辑包清单与模块字节（按 `id@version`，同版本内容不同直接拒绝）。内存后端仅用于测试。
- 内容哈希只证明字节完整性，**不证明作者身份**。
- 卸载逻辑包：`ModHost.uninstallPackage(mod)` 只移除本地包清单与模块字节（面板按钮「卸载逻辑包」），返回是否存在；世界里的 `modRuntime` 独立状态与授权记录保留，因此重新安装相同内容的包后可继续使用，缺包时不会执行该模块（`runAuto` 报 `MISSING_PACKAGE`）。

## 6. 世界事务与生命周期

- 运行时数据位于 `state.modRuntime`：`{format:1, worldId, revision, modules:{ "id@version#模块id": {digest, stateSchema, state, entities, panel, tick} }, rules, libraries, periods, regions, metrics}`。
- `worldId` 由创建世界时的 `seed/res/a` 稳定摘要派生；每次写入绑定 `worldId + revision + 模块 + 摘要`。任务执行前记录基线修订号；提交时若世界修订号已变化返回 `STALE_REVISION`。
- 写入先克隆叠加层到草稿，按模块输出逐条校验，全部通过后只赋值一次 `world.modRuntime` 并 `revision+1`；任何错误都不留半个世界。同一事务重复写同一 `(目标,键/ID)` 返回 `CONFLICT`。
- 模块不得递归触发其他模块；每个任务只执行一次 `run`，没有模块间回调通道。
- 阶段由宿主在对应流程调用 `ModHost.run({world, mod, moduleId, phase})`。`tick` 必须给出严格递增的正整数，并同时要求 `advance` 授权；任何阶段都不会自动推进。
- 世界绑定与自动阶段：面板中的「为此世界绑定」调用 `ModHost.bindModule`（写入 `modRuntime.bindings`，修订号 +1，不授予权限）。只有**已绑定**、逻辑包与摘要仍匹配、且模块声明的全部权限都已授予的模块，才会在世界就绪（`onReady`）时由 `ModHost.runAuto(world, 'world.afterCreate')` 自动执行该阶段**一次**，并在面板点击「导出运行时」时先由 `ModHost.runAuto(world, 'world.export')` 执行导出前阶段**一次**；`modRuntime.autoRuns` 记录已执行项，重载/重算/重复导出不会重复触发。缺包（`MISSING_PACKAGE`）、内容变化（`DIGEST_CHANGED`）、权限不足（`PERMISSION`）只进入跳过诊断，不执行也不删除世界数据；`tick` 被 `runAuto` 硬拒绝。自动阶段若产生规则类 dirty，仍需用户在面板显式点击「应用更改并重算人文层」。
- `dirty` 域：`rules/libraries/periods/regions/metrics/state/entities`。修改规则、资料、阶段或区域后需要重算（宿主界面提供「应用更改并重算人文层」按钮，走既有生成流程）；只改模块状态/实体时只需保存与刷新面板；`state` 与 `entities` 不影响本体求解。
- 派生指标消费：`ModHost.deriveMetrics(world, view)` 把 `modRuntime.metrics` 中每个模块注册的表达式交给既有 `ModManifest.evaluate` 对传入只读视图求值（每块最多 128 行、每行最多 32 个值），运行时面板以纯文本显示前 8 行；不写回世界、不改变本体状态。`ModApi.metricPackages(world)` 把运行时指标块转换为 Schema 1 形态的临时包，由 `NativeMods.syncSystems` 合并进既有「系统指标」查询/地图叠加面板（`M.evaluate` 求值、有坐标时沿用现有点层绘制与搜索分页）；运行时注册/移除后需重新进入世界或重新同步地图才会刷新该系统面板。
- 模块面板：模块返回 `panel:{title, rows:[{label,value}], actions?:[{id,label}], fields?:[{id,label,type:'number'|'text'|'select',options?:[string],default?:number|string}],table?:{columns:[string],rows:[[string]]},notice?:string}`（≤ 16 行、≤ 8 动作、≤ 8 字段、选择项 ≤ 16；表格最多 8 列 × 64 行、列名 ≤32 字符、单元 ≤80 字符；notice ≤300 字符；全部纯文本，不使用 HTML）；宿主用 `textContent`/原生控件渲染，不接受 HTML/CSS/脚本。动作只允许把面板中声明的 `action id` 发送给模块，且要求 `interact`；输入值仅转发 `fields` 声明字段并通过宿主类型校验（`INVALID_INPUT`；无动作传 inputs 为 `BAD_INPUTS`）。

### 6.1 意图格式

| 意图 | 权限 | 校验 |
| --- | --- | --- |
| `{"op":"set","target":"rules","key":"agriculture.yield","value":"2.5"}` | write | 键必须在 `ModManifest.SCHEMA` 且非 `preset.*`；值通过该规则校验器；同事务同键一次 |
| `{"op":"remove","target":"rules","key":"agriculture.yield"}` | write | 仅移除 `modRuntime.rules` 中的运行时覆盖（不修改声明式包）；键不存在返回 `MISSING_RULE` |
| `{"op":"remove","target":"metric"}` | register | 移除本模块已注册的指标块（无则无操作）；删除后 `deriveMetrics` 不再返回该块 |
| `{"op":"remove","target":"library","kind":"culture","id":"x.y"}` | register | 仅移除 `modRuntime.libraries` 中对应 `kind+id` 的运行时资料；不存在返回 `MISSING_LIBRARY`，不动声明式内容 |
| `{"op":"set","target":"library","entry":{...}}` | register | 用 Schema 1 `libraries` 校验器；`kind:id` 在模块内与声明式快照中唯一；组合总量 ≤ 128 |
| `{"op":"set","target":"period","entry":{from,until,target,value,label}}` | register | Schema 1 `periods` 校验器；与声明式阶段及已有运行时阶段按目标不重叠 |
| `{"op":"set","target":"region","entry":{...}}` | register | Schema 1 `regions` 校验器；运行时 + 声明式 ≤ 24 条 |
| `{"op":"set","target":"metric","scope":"world","system":[...]}` | register | Schema 1 `system` 校验器；每模块一组，覆盖本模块上一组 |
| `{"op":"set"|"create"|"remove","target":"entity","collection":"towers","id":"t1","value":{...}}` | write | 集合/ID 具名格式；`create` 遇到既有 ID 冲突；`value` 为 JSON 对象 ≤ 2 KiB；总实体 ≤ 256；`remove` 不存在则拒绝 |
| `{"op":"set"|"remove","target":"terrain","id":"hill1","patch":{x,y,radius,delta}}` | write | `id` 必填且同模块同名覆盖；`x,y` 为整数网格坐标（x 环绕、y 行），`radius` 1–64 格，`delta` ±3000 米；合计 ≤ 32 条、位置+半径不重复、中心须在 `world.res × res/2` 内；仅程序生成地形可用（地球参考底图/上传地图/创作底稿会拒绝）；`remove` 缺失返回 `MISSING_PATCH`。写入后 `dirty` 含 `terrain`，需重建世界生效 |
| 模块状态 | persist | 来自输出顶层 `state`（对象，≤ 16 KiB）；非空修改必须有 `persist` 授权 |

`world.state.modRuntime.rules` 由 `Config.toCfg` 合并进与声明式相同的规则字段表；`libraries/periods/regions` 追加进 `customLibraries/customReligions/speciesLibraries/historyPeriods/regionRules`。`libraries` 合并若与声明式 ID 冲突会被校验或 `toCfg` 拒绝。

### 6.2 公共注册表（跨包协作）

模块可通过 `register` 权限写入自己命名空间的公共定义：`{"op":"set"|"create"|"remove","target":"registry","collection":"集合名","id":"稳定id","value":{...}}`。`collection` 为 `^[a-z][a-z0-9-]{0,31}$`，`id` 为 `^[a-z][a-z0-9._-]{0,63}$`；`value` 必须为 ≤2 KiB 的 JSON 对象；全组合共最多 256 条定义；同事务重复写冲突，`create` 遇既有 ID 冲突，`remove` 缺失报 `MISSING_REGISTRY`。数据存于 `state.modRuntime.registries[模块id][collection][id]`，随世界快照保存并可被 `ModHost.snapshot(world, true)` 的 `registries` 读取（总计 ≤32 KiB，超出截断；未授予 `read` 时为 null）。各模块只能写自己的命名空间，其他模块只读；删除只允许删自己的条目。用于科技/魔法/制度等未内置系统的作者自定义定义，由 Mod 逻辑自行解释，本体不内置专有分支。
## 7. 错误码与恢复

| 错误码 | 含义 | 恢复 |
| --- | --- | --- |
| `WASM_FORMAT / WASM_SIZE / WASM_IMPORT / WASM_TABLE / WASM_MEMORY / WASM_EXPORT / WASM_START / WASM_INVALID` | 模块不符合静态策略 | 修正模块并重新打包；已装旧内容不受影响 |
| `TIMEOUT` | 单次运行超过 1500 ms | Worker 已终止，世界未修改；优化算法后重试 |
| `TRAP / BAD_UTF8 / BAD_JSON / BAD_OUTPUT / OUT_OF_BOUNDS / OUTPUT_TOO_LARGE / INPUT_TOO_LARGE` | 执行异常或输出不合协议 | 世界未修改；修正模块 |
| `PERMISSION / UNDECLARED_ACTION` | 缺少声明或用户授权；或动作未在已提交面板中声明 | 由用户显式授权；动作标识必须来自当前模块面板 |
| `STALE_REVISION / STALE_TICK` | 世界或 tick 已前进 | 重新读取面板后重试；旧任务不得重放 |
| `CONFLICT / MISSING_ENTITY / MISSING_RULE / MISSING_LIBRARY / MISSING_PATCH / ENTITY_LIMIT / STATE_TOO_LARGE` | 重复写入、移除不存在的运行时项或配额超限 | 调整事务内容；失败不改世界 |
| `INVALID_INTENT / BAD_INTENT / BAD_PANEL / BAD_STATE / INVALID_INPUT / BAD_INPUTS` | 内容校验失败（含未声明/类型不符的动作输入、或未伴随动作的 inputs） | 修正输出；世界未变 |
| `DIGEST_MISMATCH / PACKAGE_CONFLICT` | 字节与声明不符或同版本内容不同 | 重新打包并授权 |
| `CORRUPT_RUNTIME / WRONG_WORLD / STATE_VERSION` | 世界叠加层损坏/串档/状态版本变化 | 保留原世界；从备份恢复或提供显式迁移；不自动覆盖 |

运行失败、超时、无效意图都不会修改 `state.modRuntime`。导入/授权写入失败只影响本地对应记录。世界导出仍包含 `modRuntime`（无授权），缺包或缺逻辑字节时只禁用该逻辑路径并保留世界与诊断，不静默跳过逻辑后覆盖存档。

## 8. 独立系统与显式推进（tick）

- 模块可用任意命名空间的 `entities`、`state` 定义自己的实体/资源/计数器；宿主没有为任何系统写专用分支；卸载逻辑包或换世界通过 `worldId + 模块键` 隔离。
- 用户可在面板选择 `tick` 阶段并显式推进一步（修订号每步 +1）；输入带 `tick`。随机性应由模块用输入里的确定字段（世界种子可由模块自身的持久状态保存）派生；宿主不注入墙钟或网络随机。
- 独立状态检查点：`ModHost.exportCheckpoint(world, 模块键)` 导出 `{format:1, worldId, moduleKey, revision, digest, stateSchema, tick, state, entities, checksum}`（不含授权）；`ModHost.importCheckpoint(world, mod, moduleId, checkpoint)` 校验校验和/世界/模块摘要/状态版本/实体配额后恢复并把世界修订号 +1，可用于回滚后在同一 tick 重算。面板提供「导出运行时 / 导入运行时」按钮（整份运行时叠加层，同样不含授权）。
- 状态版本迁移：`ModHost.migrateModule(world, fromMod, toMod, moduleId)` 仅在新旧模块 `stateSchema` 不同、旧状态摘要与 `fromMod` 相符、新模块声明 `state.migrate` 阶段且用户已对新模块授予 `persist` 时执行；新模块在 Worker 中以 `phase:'state.migrate'` 收到 `{state, entities, fromStateSchema, toStateSchema, world:null}`，只能返回新的 `state`（拒绝 intents/panel），成功后状态迁到新版本键并删除旧键、修订号 +1；失败、缺少授权或校验不符时世界不变。迁移前建议先 `exportCheckpoint` 备份，失败可用 `importCheckpoint` 回滚；面板在检测到同模块旧 schema 状态时显示「从 vX（旧版本）迁移状态」按钮（需先为新模块勾选「保存独立状态」授权，界面按钮未浏览器实测）。
- 这只是**模块自定义的时间模拟**，不是本体玩法。#28 不提供具体历史续演算法、全局「推进一回合」按钮或原版 `History` 检查点接口；历史续演只是检验 API 自由度的假设性应用场景，由 Mod 作者用自己的状态、事件与推演循环实现。原版求解器为何不能直接续算、以及 Mod 若要与原版风格历史交互需要自备哪些状态，见[历史续演检查点依赖分析](历史续演检查点依赖分析.md)（供作者参考，不是框架待办）。

## 9. 交互入口与辅助 API

- 引擎页面加载：`core/mod-api.js`（依赖 `core/mod-manifest.js`）、`app/mod-host.js`、`app/mod-ui.js`；专用 Worker 为 `app/mod-worker.js`（独立线程加载，不经 HTML 引入）。
- `ModApi`：`validate/resolve/analyze/unpack/unpackWithFiles/moduleBytes/sha256/capabilities/LIMITS`。
- `ModHost`：`useIndexedDb/useMemoryStores/setWorkerFactory/installPackage/uninstallPackage/packages/grant/revoke/revokeAll/hasGrant/listGrants/bindModule/unbindModule/runAuto/migrateModule/run/overlayOf/snapshot/deriveMetrics/ownEntities/checkpoint/exportCheckpoint/importCheckpoint/runtimeExport/runtimeImport/worldId`。
- `ModUi.attach(app, save, recompute)`：在世界就绪时由 `main` 调用，添加「扩展运行时」按钮与面板；导入、逐项授权、运行阶段、面板动作、重算按钮都在该对话框内。
- 组合档案：模组管理器导出的 `{profile:1, packages}` 在包含 Schema 2 包时追加 `logicFiles:[{id,version,file,data(base64)}]`；导入时先解析/编译混合组合，再把 Schema 2 逻辑模块字节按长度与 SHA-256 校验后安装到 `ModHost` 包存储（不通过则不加入组合）。世界快照 `modSnapshot` 可同时包含 Schema 1 与 Schema 2 包；Schema 2 的声明式部分与运行时写入（`modRuntime`）分别生效，`loadAfter`/`requires` 负责声明式顺序。
- CLI：`node docs/check-mod.cjs 文件...` 同时支持 Schema 1 与 Schema 2；逻辑包只做静态校验（长度/摘要/策略不执行），输出会标明逻辑模块数量。

### 9.1 运行时诊断

`ModHost.diagnose(world)` 返回 `{ok, issues:[{code,module?,message}], summary:{revision,modules,bound,patches,registries}|null}`：检查运行时规则是否仍通过 `ModManifest` 校验、每个世界绑定是否存在且摘要一致、绑定模块声明的权限是否全部授予、每个已有独立状态是否存在对应模块声明且摘要一致（不一致提示需要显式迁移），以及缺失逻辑包/MISSING_PACKAGE_STATE 等问题。运行时面板在末尾展示「运行时诊断」及最多 12 条问题；诊断只读，不修改世界与授权。
### 9.3 运行时修正器（modifier）与扩展阶段钩子

**修正器意图**（`write` 权限）：`{"op":"set"|"remove","target":"modifier","id":"frost","key":"agriculture.yield","mode":"add"|"multiply"|"set"|"min"|"max","value":0.8,"scope":"world"|"country"|"province"|"city","scopeId":"...","fromYear":1800,"untilYear":1900}`。

- `id` 为 `^[a-zA-Z][a-zA-Z0-9._:-]{0,63}$`，按 `(modId,id)` 唯一；同模块 set 覆盖、remove 缺失报 `MISSING_MODIFIER`。同一事务同一 id 只能写一次。
- `key` 必须是 `ModManifest` 中存在的数值型规则键（枚举/未知键拒绝，报 `BAD_INTENT`）；`mode` 仅 add/multiply/set/min/max；`value` 有限数且绝对值 ≤1e9；`scope` 默认 `world`；非 world 作用域必须有 1–96 字符的 `scopeId`；`fromYear/untilYear` 为整数（−100000..1000000）且 from≤until。修正器合计 ≤128 条（`MODIFIER_LIMIT`）。
- 存储：`state.modRuntime.modifiers: [{id,modId,key,mode,value,scope,scopeId?,fromYear?,untilYear?}]`，随运行时事务提交、持久化、备份、恢复和运行时导出；`ModHost.snapshot(world,true)` 返回公开的 `modifiers`（未授予 read 时为 null）。`diagnose` 目前不校验修正器语义。
- **真实消费（世界作用域）**：`Config.toCfg` 在应用显式运行时规则之后调用 `applyRuntimeModifiers`，按数组声明顺序对 `RULE_FIELDS[key]` 指向的数值 cfg 字段执行运算，并只在 `cfg.endYear` 落入 `[fromYear,untilYear]`（省略即不限）时生效；`cfg.modifiers` 保留完整列表。`city/country/province` 作用域的世界 cfg 字段不改写，它们的真实消费点在 `CityInput.buildAt` 的城镇尺度输入（见下条）；历史政体、经济、魔法、外交等其它本体求解器尚未接线。
- 示例：`agriculture.yield=1.2` 叠加 frost `multiply 0.5`、warm `add 0.3`、cap `min 0.65`、floor `max 0.2` → 先 1.2×0.5=0.6，+0.3=0.9，国家作用域不影响全局，min→0.65，max→0.65；修改 warm 窗口越过 endYear 后 → 0.6。测试 `tests/mod-modifiers.test.cjs` 覆盖该顺序、年份窗口、快照可见、非法输入不改世界、移除与 `MISSING_MODIFIER`。
- **城市/国家作用域真实消费（城镇尺度）**：`CityInput.buildAt` 构造 town-worker 输入后调用 `CityInput.applyCityModifiers(input.city, cfg.modifiers, c.name, year, countryName, provinceName)`（国家名取 `c.countryName ?? pick(Cv.countries, c.country).name`，省名取 `Cv.provinces[c.prov ?? c.province]?.name`；真实历史 `apply.ts` 会以 `Object.assign(Cv,{provinces})` 写入含 `name` 的省数组并给城市写 `c.prov`）。匹配 `scope:"city" && scopeId===城名`、`scope:"country" && scopeId===国名` 或 `scope:"province" && scopeId===省名`、年份落入窗口的修正器按声明顺序应用到该城 town 输入：`town.density → builtDensity`、`town.blockLength → blockLength`、`town.blockDepth → blockDepth`、`town.storeys → storeysScale`、`town.coverage → coverageScale`、`town.lotFront → lotFrontScale`，支持 add/multiply/set/min/max，缺失基础值按 1。城市级作用于该城，国家级作用于该国所有城市；其他城市/国家/省不匹配；`town.grid` 等未支持的键在主机 `applyOutput` 提交时即被 `BAD_INTENT` 拒绝，不会保存无消费点的假修正器（`world` 作用域仍可使用 `town.grid` 等任意数值规则键）。测试 `tests/mod-city-modifiers.test.cjs` 覆盖六键运算、城市 add 后国家 multiply 的声明顺序、同国另一城市继承国家倍率但不受别城城市修正影响、年份窗口、默认基础值与“city/country 修正器不改变世界级 cfg 字段”。`province` 作用域及国家/省在历史政体等其它求解器中的消费点仍是待接入项。


**扩展阶段钩子**：`ModUi.attach` 在世界就绪后按固定顺序尽力自动运行 `human.afterCreate` → `history.afterSolve` → `world.afterCreate`（每个阶段对每个绑定模块最多成功记录一次，记录在 `autoRuns`；不满足声明/权限/摘要的模块按 `runAuto` 规则跳过；需在面板勾选对应权限并在模块中声明阶段）。`world.export` 在导出运行时前触发，`tick` 仅用户显式触发。`human.afterCreate`/`history.afterSolve` 目前是在整世界生成完成后（`world.afterCreate` 之前）调用的后置钩子，**不是**本体求解器内部的实时插入点；自动钩子使 `dirty` 含 `modifiers` 时会提示在面板点击重算。Chrome 无头夹具实测：同时声明两阶段的模块依次在 `human.afterCreate`、`history.afterSolve` 各成功运行一次、重复调用不再运行，并写入一条 `modifier`；控制台异常 0。
### 9.4 运行时事件日志与面板时间线

- 事件意图（`write` 权限）：`{"op":"emit","target":"event","type":"harvest.good","subject":"省:青州","message":"丰收","year":1800,"data":{...}}`；仅支持 `emit`。`type` 匹配 `^[a-z][a-z0-9._-]{0,47}$`；`subject` 可选 1–96 字符；`message` 可选 ≤200 字符；`year` 可选整数（−100000..1000000）；`data` 可选 ≤2 KiB JSON 对象；违规抛 `BAD_INTENT` 且事务不落地。
- 存储：`state.modRuntime.events` 公开环形日志，每条 `{id,modId,type,at,year?,subject?,message?,data?}`；最多 128 条，超出丢弃最旧；只追加不可修改/撤销（可用运行时备份回滚事件日志）。随事务提交、备份/恢复、运行时导出/导入与诊断数据保留。
- 读取：`ModHost.listEvents(world)` 返回完整日志；`snapshot(world,true)` 的 `events` 为最近 64 条（未授予 read 时为 null）。宿主不会因 emit 自动回调其他模块；其他模块在自己的 `run/tick` 中读取 `snapshot.events` 后自行响应（事件日志不是自动回调/订阅机制）。
- 面板：存在事件时显示「事件时间线（最近 N / 共 M 条）」，按新到旧最多列出 12 条，包含年份/本地时间、类型、subject、message、来源模块。Chrome 无头夹具实测面板显示「事件时间线」「夹具事件」「fixture.ping」，控制台异常 0。
- 测试 `tests/mod-events.test.cjs`：一次 emit 的字段/脏标记/`snapshot.events` 可见、无 read 时为 null、7 类非法输入不改世界、环形容纳 128 条并保留最新（首条 ev.1、末条 ev.128；快照仅 64）、备份恢复同时回滚事件日志。
- **事件驱动派发（`event.handle`）**：模块输出可带 `subscriptions: ["<事件类型>", "*"]`（≤16 个），需声明 `read` 权限并已授予 `read`；存于模块状态 `subs`，随运行时持久化/备份。宿主在 `run` 提交了本次新产生的事件后，自动按事件顺序向同世界匹配订阅的模块调用 `run({phase:'event.handle', event})`；处理器必须声明 `event.handle` 阶段、已授予 `read`，并以 JSON 输入接收事件负载 `event`。每次级联最多 64 次投递（含处理中产生的新事件），到顶截断并丢弃剩余队列，防无限循环；处理器可继续 `emit` 新事件，队列继续投递（同一 `run` 内重入时只入队不重开派发器）。处理器运行与发布者同样受限：声明/授权/事务/自动备份/serial 串行；处理器失败只回滚它自己的本次提交，不影响发布者与其他订阅者。派发在发布者 `run` 返回前完成（可等待）；跨模块执行顺序按 `overlay.modules` 键顺序。仅本次事务新提交的事件参与当前级联；无 `event.handle` 阶段、缺包、摘要不符或缺少 `read` 声明/授权时记失败并跳过。测试 `tests/mod-events-dispatch.test.cjs` 覆盖发布→订阅处理→回执事件与两次提交的修订变化，以及自订阅死循环在 64 次投递被截断（总计 65 条事件、修订 +65，运行时从绑定后的 1 到 66）。

### 9.2 持久化运行时备份与回滚

- `ModHost.backupRuntime(world, label='手动备份')`：把当前 `modRuntime` 完整覆盖层（规则、资料库、时段、区域规则、指标、模块状态/实体/面板、绑定、地形补丁、注册表）快照保存到本机存储，返回 `{id,label,at,revision,digest,bytes}`；标签 1–60 字符；单份上限 8 MB（超限 `BACKUP_TOO_LARGE`），每世界最多保留 8 份，超限时优先清理最旧的「自动 · …」备份，手动备份不会先被淘汰。
- `ModHost.listBackups(world)`：按新到旧列出摘要（不含快照正文）。
- `ModHost.restoreBackup(world, id)`：先验证备份属于当前世界并通过 `overlayOf` 结构校验，再把快照恢复到 `world.modRuntime`；恢复前若当前运行时结构合法会自动插入一份「自动 · 恢复前」备份（当前状态过大时仍允许恢复旧备份）；找不到返回 `BACKUP_MISSING`。恢复不改动历史/地形/人物/模块安装与授权，也不触发重算；恢复后请重新打开面板核对并视需要点击重算。
- `ModHost.deleteBackup(world, id)`：删除指定备份，缺失返回 `BACKUP_MISSING`。
- 自动备份：`run` 在每次真正提交前（仅当世界已有 `modRuntime`）尽力保存「自动 · 运行前 <phase>」；自动备份失败（如存储配额）不阻塞本次提交。`bindModule`/`unbindModule`/`grant` 不单独备份，但会被下一次运行前快照包含。
- 持久化：内存模式（测试）与 IndexedDB 模式均保存备份；IndexedDB 数据库 `planet-mod-runtime-1` 升级为版本 2，新增 `backups` 对象仓库（按 worldId 存数组），旧版本自动升级且不影响原 `grants`/`packages`。备份仅存于本机，不写入世界包/运行时导出（`runtimeExport` 不包含备份），也不包含授权记录。
- 面板：「运行时备份与回滚」区提供「备份当前运行时」、列出各备份（时间、标签、修订、大小）及逐项「恢复」「删除」按钮；恢复/删除后刷新面板。Chrome 无头夹具实测点击备份按钮显示「已备份 · 修订 4 · 1 KiB」且列表出现「手动备份」，控制台异常 0；Node 测试覆盖自动备份、手动备份、恢复回滚规则/模块状态、恢复前自动备份、删除、标签与上限裁剪。
## 10. 测试证据与未覆盖项

- `tests/mod-domain-society.test.cjs`：`society.townCount`（1–20000 整数）、`society.nomadShare`（0–1）、`society.tribalShare`（0–1）经 `Config.toCfg` 分别写入 `cfg.towns/nomadShare/tribal`，并验证零值可用及非整数/越界/非数字拒绝。对应消费点：`src/society/parts/society/12-body.ts`（`cfg.towns` 作为聚落目标）、`14-body.ts`（`cfg.nomadShare` 自治系数、`cfg.tribal` 旧版部族目标）、`src/society/history/index.ts` 传给 `HistoryPolity.run` 的目标参数。**整链 Society/历史生成 A/B 与统计一致性尚未在本测试中执行**。


- `tests/mod-domain-poi.test.cjs`：运行时枚举规则 `works.scale`、`wonders.density`、`wonders.survivalMode`、`wonders.myth` 经 `Config.toCfg` 覆盖 `cfg.workScale/wonderDensity/wonderSurvival/wonderMyth`（枚举值保持字符串，不转数字），并可与数值倍率 `works.frequency`/`wonders.survival` 共存；未知档位值抛 `运行时规则值无效`。真实历史/工程生成的整链 A/B 未在本测试中执行。


- `tests/mod-domain-planet.test.cjs`：运行时规则 `planet.rotationHours/yearDays/axialTilt/solarConstant/landFraction/tectonicActivity` 与 `society.countryCount/cultureCount/languageCount/religionCount` 经 `Config.toCfg` 覆盖物理与数量 cfg 字段；同种子真实 `Planet.build`+`Climate.simulate/derive` 在基线/覆盖组合下派生数组摘要不同；越界、零值、非整数等非法值被拒；``planet.plateCount``（2–64 整数）→ ``cfg.plates`` 与已有 ``geology.plateSpeed`` → ``cfg.plateSpeed`` 联合实测：4 板块基线 vs 24 板块×2 速的真实地形/气候派生不同。


- 轻量性能基线（仓库外 D:\GPT\星球模拟器\_reviewdata\mod-bench.cjs，Node v24.20.0 / Intel Core Ultra 7 255HX）：8 次真实 worker_threads 冷启动+运行平均 38.13 ms/次；4000 城市/100 国家/50 文化的只读视图快照投影 0.062 ms/次、输出 6428 字节（200 次均值）；deriveMetrics 对 cities 范围求值 1.04 ms/次、每模块返回 128 行（50 次均值）。仅为 Node 进程内微基准，不含浏览器冷启动、完整游戏生成/平移缩放/城图渲染、Android 或峰值内存数据。



- `tests/mod-third-stage.test.cjs`：能力表一致性、Schema 2 校验、ZIP 显式清单/篡改/长度、混合解析、Worker 策略拒绝、授权门控、过期修订号、失败回滚、冲突、实体/状态/面板/tick、注册区间重叠、无限循环看门狗硬终止、世界导出不带授权。
- `tests/mod-runtime-config.test.cjs`：同种子 A/B，`state.modRuntime.rules['water.channelThreshold']='2'` 经 `Config.toCfg` 使真实 `Hydro.simulate` 阈值翻倍且上游径流不变。
- `tests/mod-domain-climate.test.cjs`：同种子 A/B，运行时规则 `climate.tropicalEdge='18'`（基线为默认 30）经 `Config.toCfg` 改变真实 `Climate.simulate/derive` 的派生数组摘要，非法值（'99'）被拒绝；这是气候域的规则适配证据，不代表结构性地貌/温度场写入已实现。
- `tests/mod-domain-terrain.test.cjs`：地形补丁 `{x,y,radius,delta}` 经 `Config.toCfg` 输出到 cfg，`TerrainPatches.apply` 改变真实 `Planet.build` 高程（中心叠加 delta、远处不变、minE/maxE 更新），并改变真实 `Climate.derive/Hydro.simulate` 输出；越界/超范围/未知字段/重复位置均拒绝。意图层（`terrain` set/remove、授权、同 id 覆盖、移除缺失报 `MISSING_PATCH`、越界与超限拒绝）由 `tests/mod-third-stage.test.cjs` 覆盖。
- `tests/mod-domain-library.test.cjs`：`library` 意图通过 `HumanRules.validateLibrary` 校验并写入 `modRuntime.libraries`，`Config.toCfg` 输出 `customLibraries` 含该条目；重复写入返回 `CONFLICT` 且世界不变；移除意图后 cfg 不再注入，再次移除返回 `MISSING_LIBRARY`。
- `tests/fixtures/mods/`：原 #28 的 power/habitat/agropolis/estuary 玩法示例已从 `docs/examples/` 迁入，只用于自动化验证，不再作为面向玩家的发布示例；`docs/examples/` 只保留 #11 的外观/问卷/依赖模板。
- 浏览器实测（仓库外证据）：`D:\GPT\星球模拟器\_reviewdata\browser-test.cjs` 启动本机 Chrome 无头（CDP）加载临时夹具页，真实执行 `ModHost.useIndexedDb → unpackWithFiles → installPackage → bindModule → grant → run → tick → runAuto → 无限循环超时 → ModUi.attach/对话框`：全部成功、无控制台异常，IndexedDB 授权保持、真实 Worker 超时约 1513 ms；截图 `D:\GPT\星球模拟器\_reviewdata\浏览器实测-扩展运行时.png`。补测：向真实 `<input id=mrRtFile type=file>` 注入 runtime.json 并触发 change，面板显示「已导入运行时状态 · 修订 4 · 模块 1 个 · 授权不会随导入自动授予」，控制台异常 0；导出按钮的下载点击未拦截验证。另向真实 `<input id=mrFile type=file>` 注入 browser.pkg.zip 并触发 change，状态显示「已安装 browser.pkg@1.0.0，尚未授予任何权限」，控制台异常 0，验证了 ModUi 的 ZIP 导入处理器（解包/安装/刷新面板）。同一夹具中模块面板带 `table/notice`：真实对话框内渲染出 1 个原生 `<table>`，`td` 文本为「单元一」「42」，提示文本存在，异常 0。该夹具不覆盖完整游戏外壳与移动端。
- 真实游戏外壳交互（仓库外 `_reviewdata/shell-interactive.cjs`，无头 Chrome/CDP）：走完「首页 → 程序生成推荐 → 世界总结 → #wizNext 开始推演」，等待默认程序世界完成真实生成（地形/气候/人文/历史全链，约 138–170 s），世界就绪后 iframe 出现 `#modRuntimeButton`，点击打开 `#modRuntimeDialog`（标题「扩展运行时（实验）」）；随后在该世界的 `app.state`/`app.data`（真实视图约 4000 个城市）上通过 `ModHost` 安装测试 ZIP、绑定（修订 1）、授予 read/write/persist、以 `phase:'world.edit'` 运行：修订 2，`modRuntime.rules.water.channelThreshold='1.5'`、模块状态 `{n:1}`，`hasGrant` 为真，全程未捕获异常 0；再调用 `app.persistEvidence()`（内部走 `saveWorld`）保存，世界库查询命中 `rev=2` 且 `modules=['shell.fx@1.0.0#fixture']`；探针修正键名后复测确认保存记录中 `modRuntime.rules['water.channelThreshold']='1.5'`（`saveWorld` 原样保存 `app.state`）；截图 `D:\GPT\星球模拟器\_reviewdata\游戏外壳-交互.png`。**已验证保存→刷新→点击已保存世界重新打开**：刷新后点击 `#currentName`（已保存世界）重新载入并再次生成世界（约 120 s），重开后 `app.state.modRuntime.revision=2`、`modRuntime.rules['water.channelThreshold']='1.5'`、`app.data` 就绪且 `#modRuntimeButton` 存在，异常 0；**已修复并实测重算按钮**：此前 `ModUi.attach` 的 recompute 回调误传 `stateOf(appMain)`（`stateOf` 期望世界记录，触发「旧版或未知规则」错误）；改为 `generate(stateOf({engineVersion:VER,rulesVersion:HumanRules.VERSION,state:appMain.state}))` 后在重开世界点击 `#mrRecompute` 显示「已应用并保存。若世界已重建，请重新打开本面板。」（约 3 s、未捕获异常 0），state 的 `rev=2`、规则 `1.5` 保留；是否完整重跑世界并产生差异未单独确认（可能命中缓存或为异步生成）；随后读取面板 DOM 确认 open=true，含 `shell.fx`、`fixture`、「运行时诊断」与面板标题，异常 0，模块状态在重开/重算后的面板显示已核对；面板导出按钮下载点击仍未拦截验证（导入已在浏览器夹具验证）；主题明暗、窄屏、键盘/返回、Android 未测；`_reviewdata/shell-smoke.cjs` 仅做首页与 iframe 加载冒烟。测试夹具 wasm 的分配基址改为数据段之后，避免真实大视图输入覆盖静态输出。
- 不在 #28 职责内：具体历史续演算法、推进按钮或任何成品玩法 Mod；由 Mod 作者通过本框架自行实现。
- 未完成（框架能力）：更多逐域专用事务适配与受控视图；完整游戏外壳/主题/移动窄屏与 Android 实机交互回归；真实第三方发布的不可信包压力评估。评审时应把以上项视为待办而不是已完成。

### 输入容量与裁剪

每次调用完整输入上限为 1 MiB。调用者应按实际字节数分配 WASM 内存。宿主优先保留模块私有状态、实体、输入参数与触发事件。共享投影按完整消息的 UTF-8 字节数计量，目标为 48 KiB 或私有数据加 8 KiB 中较大者，受总上限约束。超出目标时先移除较旧事件，再按需缩减其他共享字段。world.omitted 记录本次额外裁剪的数组条数或对象顶层键数，未包含各字段初次采样时已排除的内容。没有 read 权限时 world 为 null。

## 组合保存与本地权限

组合 JSON 的导入和导出均以 16 MiB 为限，包含 Base64 模块字节及 JSON 格式开销。超限时请拆分组合。单包的清单、ZIP、模块大小限制仍分别生效。导入只修改草稿。点击“保存组合”后，组合与逻辑文件在同一 IndexedDB 事务中写入。其他窗口已保存新版本时，请重新打开管理器。首次读取优先使用运行时库，缺少组合记录时读取旧管理器库，首次成功保存后使用新库。

授权和运行时备份按本机存档标识隔离。导入副本需重新授权，同一种子不能共享权限。旧测试版按种子派生的授权和备份不会自动关联到新标识。请在升级前先导出重要世界。每个世界按需读取最多八份运行时备份。恢复会先尝试保留当前运行时，手动备份占满时请先腾出一个位置。

自动阶段按包版本、模块 ID 和阶段记录一次。更换同版本模块字节需要重新授权，已经执行的阶段返回 ALREADY_RAN，避免重复写入。状态版本相同可沿用原状态，版本不同需要显式迁移。地形补丁、修正器与动态指标按模块区分所有者。

### 修正器叠加与重算

逐年计算的历史参数先取当年有效的分期值，再按声明顺序应用世界修正器。城镇参数从当前城市的基础值开始，依次应用匹配国家、省份或城市的修正器。每一步都按字段注册表的上下界截断，下一步使用截断后的值。例子中，楼层倍率从 1.5 加 1 后再乘 2，结果为上限 3。不能通过在修正器中附带 min 或 max 自行放宽限制。其他世界级数值在生成配置时校验，非法配置会导致提交失败。

从扩展面板重算会保留本机存档标识，使用原存档键替换旧记录。重算请求发出后，请等待生成结束，并确认没有保存错误。跨窗口授权以本地数据库记录为准。对同一世界的备份增删在单次读写事务中完成。这不提供多窗口同时编辑同一世界时的内容合并。
