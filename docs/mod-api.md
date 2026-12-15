# Mod API 开发文档 · Schema 1

接口接受声明式 JSON。没有第三方脚本执行入口。原本独立加载器的 scripts、任意 CSS、二进制贴图和自定义推演算法不能直接导入。

## 清单

| 字段 | 类型及限制 |
|---|---|
| schema | 必填，数字 1 |
| id | 必填，最多 64 字符。小写字母开头，后接小写字母或数字，可用点或短横线分段，不能有空段 |
| name | 必填，非空字符串，最多 100 个 UTF-16 代码单元 |
| version | 必填，三段数字字符串，每段最多 9 位，无多余前导零 |
| gameVersions | 必填，非空数组，四段数字版本，逐项精确匹配 |
| requires | 可选，前置 ID 到精确版本或星号的映射 |
| loadAfter | 可选，ID 数组，仅在目标已启用时建立顺序约束 |
| conflicts | 可选，互斥 ID 数组，任一侧声明即可 |
| rules | 可选，以下字段到字符串值的映射 |

数组和依赖表上限均为 256 项。未知清单字段会被拒绝。示例扩展包依赖教程第二版，另一个可选包存在时优先加载它。

```json
{
  "schema": 1,
  "id": "demo.indigo.extra",
  "name": "靛蓝强调色",
  "version": "1.0.0",
  "gameVersions": ["1.7.0.5"],
  "requires": {"demo.indigo": "1.1.0"},
  "loadAfter": ["demo.optional"],
  "conflicts": ["demo.other-accent"],
  "rules": {"accent": "#3366AA"}
}
```

## 扩展字段

| 字段 | 值与消费端 |
|---|---|
| accent | 界面强调色变量，影响使用该变量的控件 |
| titleColor、statsColor | 世界名称与统计文字颜色 |
| roadColor | 地图陆路描边色，不改路网生成 |
| marker、markerColor | 81 位 0/1 字符串，按行排列 9×9 像素，1 绘制、0 透明。颜色默认 #173957。港口、特殊地点和选中状态继续用原版标记 |
| townTint | 城镇线程对地表每个 RGB 通道混入八分之一指定颜色，不改变透明度 |
| preset.题目ID | 采用游戏 Config.Q 中已有选项的字符串 ID。仅预填向导，不锁定用户选择 |

所有颜色都为 #RRGGBB。规则重名一律报错，不能靠调整顺序覆盖。解析器按依赖拓扑排序，用玩家顺序打破平局，循环会显示闭合路径。

## 文件与容量

ZIP 只读入内存。根目录含 mod.json，其余 JSON 文件直接写规则字段。文件名以小写字母开头，主名限小写字母、数字和短横线，最多 32 字符，扩展名 .json。禁止重名、子目录、加密、归档注释、流式数据描述符。仅支持存储或 Deflate。逐项核对长度和 CRC。

单 JSON 及每个 ZIP 条目不超过 64 KiB。每包最多 32 项，ZIP 不超过 512 KiB，累计解压不超过 256 KiB。组合导入上限 1 MiB，最多 256 包。规范化快照的 JSON 长度上限为 262144 个 UTF-16 代码单元。

## 本体集成

核心位于 site/engine/core/mod-manifest.js。unpack 解析字节，resolve 校验版本与依赖，compile 合并规则，presets 对照向导白名单检查选项。安装库在 IndexedDB 中，组合在单个读写事务中按修订号保存。世界状态 modSnapshot 保存清单并参与世界键计算，原版世界不新增字段。地图和城镇通过已有消息传递 modVisuals 及其所需的子集。新启用组合严格匹配游戏版本。已有世界按 Schema 1 恢复，仍验证声明、依赖和字段，但不要求补丁版本相同。空快照无效。

运行 `node --test tests/mod-manifest.test.cjs` 检查解析、冲突、ZIP 与世界隔离。另见[制作教程](mod-tutorial.md)和[玩家指南](native-mods.md)。
