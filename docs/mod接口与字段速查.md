# Mod API 开发文档 · Schema 1

[制作规范与发布手册](mod规范与发布手册.md) · 原生模组管理器 / Schema 1

本页描述 Schema 1 声明式 JSON。该格式没有第三方脚本执行入口。原本独立加载器的 scripts、任意 CSS、二进制贴图和自定义推演算法不能直接导入。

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
| description | 可选，限 500 字符 |
| homepage | 可选，限 512 字符，HTTP/HTTPS 网址，不含账号密码，仅以文本显示 |
| rules | 可选，外观、预填或[生成参数](mod-systems.md)到字符串值的映射，marker 也接受行数组 |
| regions、periods、libraries | 可选，分别声明区域规则、历史阶段、候选资料，详见[世界扩展](mod-systems.md) |
| system、scope | 可选，指标数组及其作用域。scope 需要同时声明 system |

author、license、description、homepage 提供时需非空，不含控制字符，长度按 UTF-16 代码单元计算。

gameVersions、loadAfter、conflicts 和 requires 各最多 256 项。扩展数组另有限额。仅接受数字 schema 1。遇到未知清单字段、规则名或更高 schema 时会拒绝加载并提示检查清单或升级客户端，恢复旧世界时也不会跳过这些检查。示例扩展包依赖教程第二版，另一个可选包存在时优先加载它。

```json
{
  "schema": 1,
  "id": "demo.indigo.extra",
  "name": "靛蓝强调色",
  "version": "1.0.0",
  "gameVersions": ["1.7.11"],
  "requires": {"demo.indigo": "1.1.0"},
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

## 额外预填字段

以下键直接写在 rules 中，无需 preset. 前缀。数值写为十进制字符串，例如 `"radius.radiusKm": "6371"`。玩家可在向导中修改预填值。

| 键 | 含义 | 范围 |
|---|---|---|
| `north.areaPercent` | 北极大陆占比 | 0.5–10 |
| `south.areaPercent` | 南极大陆占比 | 0.5–10 |
| `star.solarConstantWm2` | 辐照度 | 800–1800 |
| `radius.radiusKm` | 半径 | 3000–10000 |
| `day.rotationPeriodHours` | 自转周期 | 6–96 |
| `orbit.orbitalPeriodDays` | 公转周期 | 60–1200 |
| `orbit.axialTiltDegrees` | 轴倾角 | 0–90 |
| `moons.moonCount` | 卫星数 | 0–8，整数 |
| `plates.plateCount` | 板块数 | 4–32，整数 |
| `plates.tectonicActivity` | 构造活动 | 0–1 |
| `land.landPercent` | 陆地占比 | 5–80 |
| `structure.continentCount` | 大陆核心数 | 3–12，整数 |
| `culture.civilizationCount` | 文化圈数 | 1–40，整数 |
| `culture.languageCount` | 语言数 | 1–80，整数 |
| `culture.religionCount` | 宗教数 | 1–40，整数 |
| `politics.stateCount` | 国家数量目标 | 1–480，整数 |
| `nomad.nomadPercent` | 游牧部落占比 | 0–60 |
| `age.year` | 历史结束年份 | 1800–4840，整数 |
| `workScale` | 工程规模 | off、modest、normal、grand |
| `wonderDensity` | 奇观密度 | sparse、normal、rich |
| `wonderSurvival` | 奇观留存 | low、normal、high |
| `wonderMyth` | 奇观叙事 | realistic、legend、fantasy |

## 文件与容量

ZIP 只读入内存。根目录含 mod.json，其余 JSON 文件直接写规则字段。Schema 1 的根目录碎片始终只包含规则，不要放入资料库或资源索引。命名子目录预留给后续格式，当前一律拒绝。文件名以小写字母开头，主名限小写字母、数字和短横线，最多 32 字符，扩展名 .json。禁止重名、子目录、加密、归档注释、流式数据描述符。仅支持存储或 Deflate。逐项核对长度和 CRC。

单 JSON 及每个 ZIP 条目不超过 64 KiB。每包最多 32 项，ZIP 不超过 512 KiB，累计解压不超过 256 KiB。组合导入上限 16 MiB，最多 256 包。规范化快照的 JSON 长度上限为 262144 个 UTF-16 代码单元。

## 本体集成

源码位于 `src/mod-manifest.ts` 和 `src/ui/mod-manager.ts`。源码仓库需先运行 `npm ci` 和 `npm run build:all` 生成网页脚本，再进行校验。unpack 解析字节，resolve 校验版本与依赖，compile 合并规则，presets 对照向导白名单检查选项。安装库在 IndexedDB 中，组合在单个读写事务中按修订号保存。世界状态 modSnapshot 保存清单并参与世界键计算，原版世界不新增字段。地图和城镇通过已有消息传递 modVisuals 及其所需的子集。新启用组合严格匹配游戏版本。已有世界按 Schema 1 恢复，仍验证声明、依赖和字段，但不要求补丁版本相同。空快照无效。

运行 `node --test tests/mod-manifest.test.cjs` 检查解析、冲突、ZIP 与世界隔离。另见[制作教程](mod制作入门教程.md)和[玩家指南](mod管理器使用指南.md)。

## 扩展边界

本体的 `ModManifest.SCHEMA` 保存只读字段描述，`capabilities()` 列出键，`describe("preset.day")` 返回匹配描述，`pick(rules,"map","town")` 从已校验规则提取指定作用域，另有 ui、wizard、poi 和 simulation。`analyze(items,game)` 返回 rules 与 overrides（name、from、to）。这些是本体接口，模组不能执行代码或注册校验函数。

## 推演边界

外观只影响显示，向导预填可由玩家修改。[生成参数、区域规则、历史阶段与资料库](mod-systems.md)可改变生成结果。system 计算指标和图层，不写回世界。

例如，展示电力供需估算可以用 system。要实现跨区输电、持续保存电网状态等行为，请评估[受限运行时](mod运行时与扩展框架.md)或[可信代码包](代码模组制作与加载.md)。仅在 Schema 1 清单中加入自定义字段会被拒绝。
