# 测试基线

本文档记录项目当前可复现的测试状态。测试结果需要包含执行环境、完整命令、通过数量、失败数量和失败原因。

## 标准命令

在仓库根目录执行

```powershell
npm ci
node --test tests/*.test.cjs
```

CI 使用同一条 Node 测试命令，并将完整输出作为构建产物上传。

## 1.7.0 验证记录

Windows，Node.js 22.21.0。执行 `npm ci --offline --no-audit --no-fund` 和 `node --test tests/*.test.cjs`，共 58 项，36 项通过，22 项失败。存档导入的 5 项测试均通过。

| 测试文件 | 失败项 | 观察结果 |
| --- | ---: | --- |
| civilization-statehood、ruler-culture-history | 12 | 推演政体时读取未定义对象的索引 1 |
| history-worker-transfer | 3 | 测试环境没有找到预期的 Worker 源码标记 |
| life-vassal | 4 | 人物历史测试读取未定义对象的 works 属性 |
| military-release、rulers-release | 2 | 人口数组及统治者来源标记与预期不符 |
| theocracy-trait | 1 | 实际权重 1.6，断言预期 1 |

以下为此前记录，测试数量和覆盖范围不同。

## 1.6.2 基线

基线版本：`1.6.2`

记录日期：2026-12-03

执行环境：Windows 工作区，Node.js 已安装，仓库 `main` 提交 `71eb079`

上次审计结果：测试命令退出码为 `1`。观察到约 40 条通过输出和 37 条失败输出。失败项集中在以下范围

- `tests/civilization-statehood.test.cjs`
- `tests/history-worker-transfer.test.cjs`
- `tests/military-release.test.cjs`
- `tests/ruler-culture-history.test.cjs`
- `tests/rulers-release.test.cjs`
- `tests/theocracy-trait.test.cjs`

主要错误包括

- `history/polity` 运行路径出现 `Cannot read properties of undefined (reading '1')`。
- Worker 传输测试没有找到预期的源码标记。
- 军事发布测试套件失败。
- 统治者历史测试套件失败。
- 宗教特征测试出现 `1.6 !== 1` 的断言差异。

这些失败是当前基线记录，不代表本次提交引入了回归。未完成定位前，CI 会执行测试并上传日志，但测试任务允许失败。修复全部基线失败后，应更新本节的结果，并把 CI 测试任务改为阻断检查。

## 提交测试结果的格式

Pull Request 中应记录

```text
环境：Windows 11、Node.js 20.x
命令：npm ci
命令：node --test tests/*.test.cjs
结果：退出码 0
通过：N
失败：0
手工验证：无，或列出页面和步骤
```

涉及地图、城市、三维地球、Android、存档或发布文件时，还需要记录对应手工验证步骤和结果。

## 基线恢复条件

当以下条件全部满足时，可以移除 CI 测试任务的非阻断设置

1. `node --test tests/*.test.cjs` 退出码为 0。
2. 所有测试夹具与当前推演规则版本一致。
3. 历史、军事、宗教和 Worker 测试均有明确的失败回归覆盖。
4. CI 与本地执行使用同一条命令。
5. Pull Request 中已经记录一次完整通过结果。
