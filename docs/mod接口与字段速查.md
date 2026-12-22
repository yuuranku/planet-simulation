# Mod API 开发文档 · Schema 1 与 3

[制作规范与发布手册](mod规范与发布手册.md) · 原生模组管理器 / Schema 1 与 3

下文先描述 Schema 1 声明式 JSON。代码包见文末的 Schema 3 专节。Schema 1 没有第三方脚本执行入口。原本独立加载器的 scripts、任意 CSS、二进制贴图和自定义推演算法不能直接导入。

## 清单

| 字段 | 类型及限制 |
|---|---|
| schema | 必填，数字 1 |
| id | 必填，最多 64 字符。小写字母开头，后接小写字母或数字，可用点或短横线分段，不能有空段 |
| name | 必填，非空字符串，最多 100 个 UTF-16 代码单元，不得包含控制字符 |
| version | 必填，三段数字字符串，每段最多 9 位，无多余前导零 |
| gameVersions | 必填，非空数组，三段或四段精确版本或尾部通配 `1.7.*`、`1.7.0.*`，任一匹配即可。不能只写 * |
| requires | 可选，前置 ID 到精确版本或星号的映射 |
| loadAfter | 可选，ID 数组，仅在目标已启用时建立顺序约束 |
| conflicts | 可选，互斥 ID 数组，任一侧声明即可 |
| author、license | 可选，各限 100 字符 |
| description | 格式可选，发布必填。限 500 个 UTF-16 代码单元。声明包须包含操作步骤 |
| homepage | 可选，限 512 字符，HTTP/HTTPS 网址，不含账号密码，仅以文本显示 |
| rules | 可选，以下字段到字符串值的映射，marker 也接受行数组 |

author、license、description、homepage 提供时需非空，不含控制字符，长度按 UTF-16 代码单元计算。

清单顶层数组和依赖表上限均为 256 项。仅接受数字 schema 1。遇到未知清单字段、规则名或更高 schema 时会拒绝加载并提示检查清单或升级客户端，恢复旧世界时也不会跳过这些检查。示例扩展包依赖教程第二版，另一个可选包存在时优先加载它。

```json
{
  "schema": 1,
  "id": "demo.indigo.extra",
  "name": "靛蓝强调色",
  "description": "需要靛蓝地图 1.1.1。启用两包并保存组合，新建世界查看控件的靛蓝强调色。",
  "version": "1.0.1",
  "gameVersions": ["1.7.11"],
  "requires": {"demo.indigo": "1.1.1"},
  "loadAfter": ["demo.optional"],
  "conflicts": ["demo.other-accent"],
  "rules": {"accent": "#3366AA"}
}
```

## 扩展字段

| 字段 | 值与消费端 |
|---|---|
| accent | 引擎内的 `--accent` 变量，影响使用该变量的控件 |
| titleColor、statsColor | 世界名称与统计文字颜色 |
| roadColor | 地图陆路描边色，不改路网生成 |
| marker、markerColor | 81 位 0/1 字符串或 9 个各含 9 位 0/1 的字符串组成的数组（自动合并为字符串），按行排列 9×9 像素，1 绘制、0 透明。颜色默认 #173957。港口、site 和选中状态继续用原版标记，普通专题并未统一排除首都 |
| townTint | 城镇线程对地表每个 RGB 通道混入八分之一指定颜色，不改变透明度 |
| preset.题目ID | 采用游戏 Config.Q 中已有选项的字符串 ID。仅预填向导，不锁定用户选择 |

所有颜色都为 #RRGGBB。只有后加载包在 requires 或 loadAfter **直接**列出当前字段提供者时才允许覆盖该字段。若 A、B、C 都写同一字段，B 依赖 A，C 只依赖 A，则 C 不能覆盖 B。仅调整箭头顺序不授予覆盖权。同包碎片重名始终报错。解析器按依赖拓扑排序，用玩家顺序打破平局，循环会显示闭合路径。

单独指定 markerColor 不会修改原版图标，需要组合中有 marker。综合地图专题使用手绘图例，不套用 marker。高清导出与历史时间轴暂不套用视觉规则。请分别在深浅背景下检查标题、统计文字和道路的可读性，避免接近背景的颜色。

## 向导选项速查

键写作 `preset.day`，值写作字符串 `"20"`。仅在每份向导状态首次选择来源时预填，返回重选会保留手动修改。另设的军事选项不在此表。

| 键 | 题目 | 允许的字符串值与含义 |
|---|---|---|
| `preset.north` | 北极是否有大陆 | `land` 有大陆、`ocean` 以海洋为主、`random` 随机、`separate` 单独大陆 |
| `preset.south` | 南极是否有大陆 | `land` 有大陆、`ocean` 以海洋为主、`random` 随机、`separate` 单独大陆 |
| `preset.star` | 恒星与光照 | `1260` 暖橙恒星、柔和光照、`1361` 黄色恒星、类地光照、`1460` 偏亮恒星、较强光照 |
| `preset.radius` | 星球大小 | `5200` 较小类地星球、`6400` 约地球大小、`8000` 较大类地星球、`6371` 地球平均半径 |
| `preset.day` | 一天多长 | `20` 20 小时、`26` 26 小时、`32` 32 小时、`24` 24 小时 |
| `preset.spin` | 自转方向 | `pro` 顺行、`retro` 逆行、`random` 随机 |
| `preset.orbit` | 公转与季节 | `A` 一年 360 日、`B` 一年 320 日、`C` 一年 420 日、`earth` 一年 365.242 日 |
| `preset.moons` | 卫星与星环 | `one` 一颗主要卫星、`many` 多颗小卫星、`none` 无卫星、`ring` 仅主星环 |
| `preset.plates` | 板块与构造 | `8` 8 块、`14` 14 块主要板块、`20` 20 块、`earth` 类地板块体系 |
| `preset.land` | 陆地占比 | `0.25` 25%、`0.35` 35%、`0.45` 45%、`0.29` 29% |
| `preset.structure` | 大陆总体结构 | `A` 偏聚合、`B` 相对分散、`C` 裂解附属陆块丰富 |
| `preset.coast` | 海岸与岛屿倾向 | `A` 完整陆缘、`B` 海湾半岛与岛弧均衡、`C` 破碎陆缘 |
| `preset.interior` | 内陆地形倾向 | `A` 低地较广、`B` 山系、高原与盆地多样、`C` 山地较多 |
| `preset.era` | 人口承载基线 | `A` 较低基线、`B` 中等基线、`C` 较高基线 |
| `preset.culture` | 文化与宗教复杂度 | `A` 8 个文化圈、`B` 14 个文化圈、`C` 20 个文化圈 |
| `preset.politics` | 政治格局（国家数量） | `S` 约 120 国、`M` 约 210 国、`L` 约 320 国 |
| `preset.climate` | 气候调节——冷热与水汽 | `A` 类地平均、`B` 偏热偏湿润、`C` 更热更湿润、`D` 偏冷偏干燥、`E` 很冷很干燥 |
| `preset.newWorld` | 是否有新大陆 | `yes` 有新大陆、`no` 没有新大陆、`random` 随机 |
| `preset.lakes` | 湖泊与内陆水体 | `A` 湖泊稀少、`B` 类地、`C` 湖泊众多 |
| `preset.age` | 文明时代（现在是文明纪元第几年） | `classical` 古典时代、`medieval` 中世纪、`preind` 前工业时代、`industrial` 早期工业时代 |
| `preset.nomad` | 游牧与部落政体占比 | `A` 约 35%、`B` 约 25%、`C` 约 15% |

## 文件与容量

ZIP 只读入内存。根目录含 mod.json，其余 JSON 文件直接写规则字段。Schema 1 的根目录碎片始终只包含规则，不要放入资料库或资源索引。命名子目录预留给后续格式，当前一律拒绝。文件名以小写字母开头，主名限小写字母、数字和短横线，最多 32 字符，扩展名 .json。禁止重名、子目录、加密、归档注释、流式数据描述符。仅支持存储或 Deflate。逐项核对长度和 CRC。

单 JSON 及每个 ZIP 条目不超过 64 KiB。每包最多 32 项，ZIP 不超过 512 KiB，累计解压不超过 256 KiB。组合导入上限 1 MiB，最多 256 包。规范化快照的 JSON 长度上限为 262144 个 UTF-16 代码单元。

## 本体集成

源码位于 `src/mod-manifest.ts` 和 `src/ui/mod-manager.ts`。源码仓库需先运行 `npm ci` 和 `npm run build:all` 生成网页脚本，再进行校验。unpack 解析字节，resolve 校验版本与依赖，compile 合并规则，presets 对照向导白名单检查选项。安装库在 IndexedDB 中，组合在单个读写事务中按修订号保存。世界状态 modSnapshot 保存清单并参与世界键计算，原版世界不新增字段。地图和城镇通过已有消息传递 modVisuals 及其所需的子集。导入、保存组合和新建世界时会按当前问卷检查预设选项。启用组合时还会检查游戏版本。已有世界按 Schema 1 恢复，仍验证声明、依赖和字段，但不要求补丁版本相同。打开旧档时以存档中最终选项 st.a 为准，不再按当前问卷校验已失效的预填值。若最终选项本身无效，仍会拒绝载入。空快照无效。

运行 `node --test tests/mod-manifest.test.cjs` 检查解析、冲突、ZIP 与世界隔离。另见[制作教程](mod制作入门教程.md)和[玩家指南](mod管理器使用指南.md)。

## 扩展边界

本体的 `ModManifest.SCHEMA` 保存只读字段描述，`capabilities()` 列出键，`describe("preset.day")` 返回匹配描述，`pick(rules,"map","town")` 从已校验规则提取指定作用域，另有 ui 和 wizard。`analyze(items,game)` 返回 rules 与 overrides（name、from、to）。这些是本体接口，模组不能执行代码或注册校验函数。

例如要新增电力供需系统，需要本体先实现发电、消耗与跨地区输电的推演逻辑，明确线程传输、存档迁移和显示方式，再开放受限的设备参数供包作者配置。仅在 JSON 写新字段会被拒绝。

## 推演边界

Schema 1 仅提供外观和向导预填。外观仅用于显示。预填选项可由玩家修改，最终选择与手动选择相同参数的作用一致。推演算法不读取 modSnapshot。Schema 1 不接受公式、脚本或自定义推演逻辑。

## Schema 3 代码与资源 ZIP

参阅[编辑器 JSON Schema](代码模组清单.schema.json)和[可运行的最小示例](mod制作入门教程.md#5-制作第一个代码包schema-3)。清单不要加入编辑器自定义字段。客户端以 ZIP 中的 `mod.json` 为准。

| 字段 | 约束 |
|---|---|
| `schema`、`apiVersion` | 数字 `3` 和字符串 `"3.0.0"`，均必填 |
| `id`、`name`、`version`、`gameVersions` | 必填，沿用 Schema 1 格式。元数据沿用 Schema 1 限制。发布时填写 `description`，并在 `add` 登记 `README.md` |
| `requires`、`loadAfter`、`conflicts` | 精确三段版本或 `*` 的前置映射、可选排序 ID 列表、互斥 ID 列表。依赖和排序按类型独立解析，勿跨类型声明前置或顺序 |
| `add` | 相对于 `add/` 的文件路径数组，映射到挂载根的 `mods/<id>/` |
| `replace` | 数组项为 `{target,baseSha256,supersedes?}`，源固定为 `override/<target>`。两个摘要字段的值格式见[发布手册](mod规范与发布手册.md) |
| `entries` | 最多 128 项，每项 `{context,path}`。path 必须是 add 中的小写 `.js` 后缀路径，不能重复同一上下文和路径 |

可选集合省略时为空。禁止 `rules`。新增和替换合计 1 至 4096 个文件。未在 entries 中列出的新增文件不会自动执行。按依赖与玩家顺序解出包顺序，同一包内按清单顺序加载。

| context | 运行位置 | 入口文件 |
|---|---|---|
| shell | 外壳页面 | index.html |
| engine | 引擎页面 | engine/index.html |
| globe | 三维页面 | engine/globe/globe.html |
| world | 世界 Worker | engine/core/worker.js |
| city | 城市 Worker | engine/citygen/assets/city-worker.js |
| town | 城镇 Worker | engine/town/town-worker.js |
| export | 导出 Worker | engine/app/export-worker.js |

只有相应页面或 Worker 实际加载时才执行入口。页面与 Worker 各有独立的全局环境，Worker 中没有 DOM。入口是经典脚本。自动装载的 `PlanetMods` 提供 `apiVersion`、当前平台的 `mountId` 和 `resolveAsset(id, path)`。例如 `PlanetMods.resolveAsset('demo.signal', 'signal.js')` 返回挂载内资源 URL。这里的 path 不带 `add/`。没有通用生命周期订阅或自定义状态迁移 API。

CLI 成功退出码为 0，失败为 1，诊断使用文字。出现「原始文件版本不匹配」时核对源构建，出现「文件冲突」时核对各包目标和覆盖授权，出现「兼容声明已过期」时重算被覆盖文件的摘要并重新测试。

## 校验与运行差异

编辑器 Schema 做静态形状检查。运行时长度以 JavaScript UTF-16 代码单元计，部分罕见字符或表情占两个单元。homepage 不接受含账号或密码的网址。add 与 replace 合计最多 4096 项，最终虚拟路径不超过 4096 字符。还要用 CLI 检查 ZIP 正文、重复键、组合依赖和宿主文件摘要。Android 同时限制单项 64 MiB、总计 256 MiB、最终收据 4 MiB、入口列表 JSON 少于 4,194,304 个 UTF-16 代码单元及 65536 项文件，长路径会更早耗尽收据空间。

覆盖并同时注入入口时，HTML 标记须在标准文档 head 内首个脚本之前，前面只保留字符集、样式链接、元信息和标题。Worker 标记放在严格模式声明之后、业务语句之前。严格模式声明保留分号，许可证及其他注释放到标记之后。不要把标记写在字符串或另一条注释中。世界 Worker 有入口或被整体替换时，宿主会在脚本末尾追加就绪应答，推演前核对请求号、协议和挂载身份。世界线程的 `self.name` 用作请求号，`planet-mod-world-ready` 为宿主保留消息。网页脚本的同步加载或执行错误会阻断启动，作者自行启动的异步工作仍要自行处理失败。

可直接使用的 Worker 文件开头

```js
"use strict";
/*planet-mod-entry*/
// 在这里添加许可证注释和业务代码
```不要在使用中的部署目录内热替换发行文件，更新前应退出所有模组窗口。
