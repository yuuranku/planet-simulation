# 声明式世界扩展（草案）

需要执行第三方逻辑、显式授权、事务写入和持久状态时，见独立的[运行时与通用扩展框架](mod运行时与扩展框架.md)（Schema 2，实验，默认不执行）；本文只描述 Schema 1 声明式路径，并保持其校验语义不变。

## 影响生成结果的规则

将下表的键写在 mod.json 的 rules 内，数值用十进制字符串，档位用表内的枚举字符串。创建世界时绑定组合。参数作用于使用该算法的生成阶段，已有世界不会因安装新包而变化。手工地图、固定历史或外部资料可能绕过部分生成步骤。默认不启用任何修改。道路等级限整数。

| 键 | 含义 | 范围 |
|---|---|---|
| `agriculture.soilExponent` | 土壤敏感度 | 0.1–3 |
| `agriculture.irrigation` | 灌溉增益 | 0–4 |
| `settlement.floodPenalty` | 泛滥惩罚 | 0–1 |
| `cities.capitalWeight` | 首都吸引力 | 0.1–6 |
| `cities.metroWeight` | 大都会权重 | 0.1–10 |
| `cities.townWeight` | 城镇权重 | 0.1–5 |
| `population.foodDaily` | 每日能量需求 | 1000–5000 |
| `population.habitatExponent` | 宜居敏感度 | 0.1–3 |
| `population.capacityBaseline` | 自然承载基线倍率 | 0.05–1000 |
| `population.eraCap` | 时代承载上限（人，双精度整数） | 1–1,000,000,000,000 |
| `population.capMax` | 人口硬上限（人，双精度整数） | 0–1,000,000,000,000 |
| `wonders.frequency` | 奇观生成倍率 | 0.1–3 |
| `wonders.survival` | 奇观留存倍率 | 0–2 |
| `works.scale` | 重大工程推演规模档（off/modest/normal/grand）→ cfg.workScale | 枚举 |
| `wonders.density` | 奇观密度档（sparse/normal/rich）→ cfg.wonderDensity | 枚举 |
| `wonders.survivalMode` | 奇观留存档（low/normal/high）→ cfg.wonderSurvival | 枚举 |
| `wonders.myth` | 奇观叙事风格（realistic/legend/fantasy）→ cfg.wonderMyth | 枚举 |
| `water.channelThreshold` | 河道流量阈值倍率 | 0.5–3 |
| `geology.plateSpeed` | 板块运动倍率 | 0.2–3 |
| `climate.tropicalEdge` | 热带环流边界纬度 | 18–42 |
| `climate.polarEdge` | 极地环流边界纬度 | 44–74 |
| `climate.temperatureOffset` | 年均温偏移（℃，可为负） | -20–20 |
| `climate.precipitationMultiplier` | 降水倍率 | 0.1–5 |
| `planet.rotationHours` | 自转周期（小时）→ cfg.day | 0.5–240 |
| `planet.yearDays` | 公转周期（地球日）→ cfg.yearDays | 1–4000 |
| `planet.axialTilt` | 轴倾角（度）→ cfg.tilt | 0–90 |
| `planet.solarConstant` | 恒星辐射（W/m²）→ cfg.flux | 500–2000 |
| `planet.landFraction` | 陆地比例 → cfg.land | 0.05–0.95 |
| `planet.tectonicActivity` | 构造活动强度 → cfg.activity | 0.2–3 |
| `planet.plateCount` | 板块数量 → cfg.plates（整数） | 2–64 |
| `society.countryCount` | 国家与政体数量 → cfg.countries（整数） | 1–300 |
| `society.cultureCount` | 文化数量 → cfg.cultures（整数） | 1–200 |
| `society.languageCount` | 语言数量 → cfg.languages（整数） | 1–200 |
| `society.religionCount` | 宗教数量 → cfg.religions（整数） | 1–100 |
| `society.townCount` | 聚落目标数量 → cfg.towns（整数） | 1–20000 |
| `society.nomadShare` | 游牧/自治人口比例 → cfg.nomadShare | 0–1 |
| `society.tribalShare` | 部落向国家过渡比例（旧版目标）→ cfg.tribal | 0–1 |
| `history.birthRate` | 出生倍率 | 0–1.5 |
| `culture.assimilation` | 文化同化倍率 | 0–3 |
| `religion.spread` | 信仰传播倍率 | 0–3 |
| `history.policyInterval` | 多物种政策评估周期（整数） | 10–200 |
| `town.density` | 建成区密度倍率 | 0.5–2 |
| `town.blockLength` | 街区长度倍率 | 0.65–1.8 |
| `town.blockDepth` | 街区纵深倍率 | 0.65–1.8 |
| `town.grid` | 网格路网权重 | 0–1 |
| `town.storeys` | 建筑楼层倍率（城镇风格楼层按四舍五入缩放，≥1） | 0.25–3 |
| `town.coverage` | 建筑覆盖率倍率（覆盖率乘以倍率并夹在 0.05–0.95） | 0.5–1.5 |
| `town.lotFront` | 临街面宽倍率（地块临街面宽乘以倍率） | 0.5–1.5 |
| `history.revolt` | 动乱概率倍率 | 0–2 |
| `history.famine` | 饥荒触发倍率 | 0–2 |
| `agriculture.yield` | 农业产能倍率 | 0.25–4 |
| `soil.fertilityMultiplier` | 土壤肥力倍率（作用于 Soil.compute 肥力并夹在 0–1） | 0.25–3 |
| `cities.urbanShare` | 城镇人口分配比例 | 0.01–0.95 |
| `roads.level` | 交通等级 | 0–2 |
| `works.frequency` | 工程开工概率倍率 | 0–3 |
| `works.duration` | 施工年限倍率 | 0.25–4 |
| `works.burden` | 工程劳役压力倍率 | 0–3 |
| `politics.empireSize` | 帝国基础规模门槛 | 5–100 |
| `politics.republicStage` | 首都革命所需发展阶段 | 3–8 |
| `history.unrest` | 动乱阈值倍率 | 0.5–1.5 |

政体两项取整数。首都革命仍要求动乱波及首都。帝国规模按世界尺度调整。开工概率受原版上限限制，关闭工程时倍率无效。

人口三项在 `PopulationCapacity.bounds` 中以双精度计算：承载基线倍率先作用于自然承载范围；未显式指定 `population.eraCap` 时沿用时代上限（超出时按原比例缩放最低值）；`population.capMax` 最后夹住上下界。实际人口取上下界中点，可达到 50,000,000,000 等极大值而不经过 32 位截断；但地图密度权重与显示仍沿用原版 Float32/界面规则，不保证极大值下逐格密度精度。

气候两项在 `Climate.derive` 中对升采样后的季节温度/降水统一施加（温度加偏移、降水乘倍率），之后的 `Tann/Pann`、雪线、季节胁迫、柯本/群系与下游水文均读取调整后的值；`Climate.simulate` 的原始月/季场不改写。当前只支持全局参数，尚不支持局地温度/降水场写入与视效联动。

星球/社会十项规则写入 `Config.toCfg` 的最终物理与数量字段，覆盖问卷值并参与真实 `Planet.build` → `Climate.simulate/derive` → 水文/人文流程（同种子实测太阳常数、自转/公转周期、轴倾角、陆地比例、构造活动组合覆盖会改变真实气候派生结果）；各值范围由规则校验器强制，非法值在 `toCfg` 抛出 `运行时规则值无效`。自转/公转/轴倾角/陆地比例大幅改动可能使既有历史与文化的合理性变差，由作者自行承担观感与一致性风险。

### 人文资料

自动化夹具 [河口诸邦](../tests/fixtures/mods/estuary/mod.json) 包含三种 libraries 条目。每项使用带命名空间的 id，kind 为 culture、religion 或 species，按游戏的人文资料规则校验。新增条目进入本世界的生成候选库，不修改玩家的全局库。候选项不保证被抽中。每包最多 32 项，组合最多 128 项。多物种政策周期取整数。以夹具为起点，用 node docs/check-mod.cjs 文件路径 执行校验。

### 区域写入

参见自动化夹具 [高产都市](../tests/fixtures/mods/agropolis/mod.json)。顶层 regions 的每条规则用 field 在 low 到 high 的闭区间内筛选格子。可用 temperature、rainfall、biome、climate、slope（归一化）、coastal（0 或 1）。农业和宜居度只处理非冰陆地。capacity 仅影响已适宜定居的区域。

每次执行 新值 = 旧值 × factor + offset，按依赖排序及包内顺序生效。factor 范围 0–4，offset 范围 −1–1。agriculture 和 habitability 每步限制在 0–1，capacity 从倍率 1 开始，每步限制在 0–4。每包最多 16 条，组合最多 24 条。修改的是人文计算，地表群系本身不改变。

## 分布图与指标

自动化夹具 [城市电网](../tests/fixtures/mods/power/mod.json) 估算城市日供需，[温带栖息地](../tests/fixtures/mods/habitat/mod.json) 计算适生条件。这些夹具只用于测试，不随安装包分发，也不在默认组合启用。导入 mod.json，启用并保存组合，新建世界，在地图底栏选择「系统指标」。选择指标后点「显示图层」，正值绿、负值红，点大小随绝对值增大。显示当前世界数据，应用人文编辑后重新读取。无坐标的对象仅提供列表。支持搜索和分页。模组定义随世界快照保存，派生值按需计算。

顶层 scope 默认 world，可用下表的集合名逐条计算（上限 16384 条），或 cells 读取环境采样点（最多 128×64）。cities 可读 pop、capitalFlag、seatFlag，countries 可读 pop、area。cells 提供 elevation、temperature、rainfall、biome、climate、lake、flow、frost、irrigation、land。坐标为 x、y。year 是世界结束年份。地表采样不能代表精确边界。

| 领域 | 输入 | 可用于 |
| --- | --- | --- |
| 人口 | `population` 总人口、`populationDensityMean` 有人居住陆地平均人口密度 | 估算粮食、能源需求 |
| 聚落与行政 | `cities` 城市、`countries` 国家、`provinces` 省份 | 计算平均每国城市数 |
| 物种与部落 | `species` 物种资料库条目、`tribes` 部落 | 统计资料覆盖和部落规模（数量） |
| 文化 | `cultures` 文化、`languages` 语言、`religions` 宗教 | 比较文化、语言条目数量 |
| 工程与交通 | `works` 工程、`bridges` 桥梁、`forts` 要塞 | 估算每百城设施数 |
| 地标 | `heritage` 遗产、`naturals` 自然景观、`wonders` 奇观 | 自定义景观评分 |
| 水文 | `rivers` 河流、`smallLakes` 小湖、`deltas` 三角洲、`basinCount` 流域数 | 计算河流与流域数量比 |
| 板块 | `plates` 板块 | 统计世界构造复杂度 |
| 魔法 | `magicEnabled` 有魔法数据为 1，否则为 0 | 控制魔法加成 |

除人口两项、流域数和魔法标志外，均取世界视图数组长度。视图可能简化或省略内容，空数组计零，缺失或非数组显示暂无数据。物种条目数不能代表野外种群数。

## 编写方式

在已有 mod.json 顶层添加下面的 system 数组。示例假设每人每天用电 8 千瓦时，换算成每日兆瓦时。系数由作者自行设定。

```json
{
  "system": [
    {"key":"daily","label":"每日用电量（千瓦时）","op":"multiply","a":"population","b":8},
    {"key":"mwh","label":"每日用电量（兆瓦时）","op":"divide","a":"daily","b":1000}
  ]
}
```

每包 1–32 行。a、b 可填常数、输入名、同包前面定义的指标名。支持 add、subtract、multiply、divide、min、max、gt、gte、lt、lte、eq、abs、floor。比较返回 0 或 1，abs 和 floor 的 b 填 0。除零或缺数据的结果及后续依赖项显示暂无数据。不同包独立命名，禁止执行脚本。旧版客户端不认识 system，将拒绝加载。

## 范围与限制

问卷、18 个向导数值和工程、奇观选项属于预填，玩家可以修改。system 用来计算指标和图层，不能写回世界。生成结果可由 rules、regions、periods 和 libraries 影响。Schema 1 不执行包内代码。

Schema 1 尚未提供任意修改国界、制度、语言、直接重建单个城市的建筑、创建历史事件、继续历史推演或保存独立动态系统状态的接口。新增写入目标需要本体实现校验、依赖重算、存档兼容和回归测试。

## 历史阶段

参考夹具 [河口诸邦](../tests/fixtures/mods/estuary/mod.json) 中的 periods。每条包含 from（开始年份，含）、until（结束年份，不含）、label（时间轴注记）、target 和 value（该阶段的绝对倍率，数值类型）。目标限 history.birthRate、culture.assimilation 和 religion.spread，范围与上表一致。按原版各算法的计算时间点取值，区间结束后使用基础倍率。不会增加原版推演步数或延长历史。

同一目标的区间可以首尾相接，不能重叠。每包最多 32 条，每个组合最多 128 条。时间轴在起始年标记阶段，超出世界结束年份的阶段不显示。
