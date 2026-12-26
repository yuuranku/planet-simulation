# 测试基线

本文档记录项目当前可复现的测试状态。测试结果需要包含执行环境、完整命令、通过数量、失败数量和失败原因。

## 标准命令

在仓库根目录执行

```powershell
npm ci
npm run build:all
npm run build:wasm
npm run check:types
npm run verify:package
node --test "tests/*.test.cjs"
go test ./server-go
```

CI 使用同一套命令，并将完整测试输出作为构建产物上传。

注意：
- 干净检出后生成产物都不在仓库里，即使只改 TS，也必须在全量测试前执行 `npm run build:all` 和 `npm run build:wasm`（需 `rustup target add wasm32-unknown-unknown`）。跳过 `build:wasm` 会导致 WASM 内核对照类测试因缺少 `site/engine/app/terrain-analysis.wasm` 成批失败。
- `tests/` 下另有 3 个非 `.test.cjs` 结尾的脚本（`climate-desert.cjs`、`military-fixture-terrain.cjs`、`wall-from.cjs`），属于测试辅助夹具/诊断脚本，不作为独立用例接入 `node --test "tests/*.test.cjs"`。

## 本地诊断分支验证（2026-12-19）

Windows x64、Node.js 24.22.1、Go 1.27.5。依赖安装后按上方命令构建并运行全量测试，265 项通过，0 失败、0 跳过。新增 6 项诊断包和源码定位回归。额外运行类型棘轮、格式检查以及 [Edge 隔离浏览器验证](local-diagnostics.md)。诊断浏览器脚本按需单独运行，不计入 Node 用例数。

浏览器验证覆盖首页引擎缺件、异常与中断导出、同源多标签、离线手动冻结、WASM 加载失败转 JS、WebGL 上下文丢失和恢复、存储降级、保留上限和本机文件导出。文件选择用测试替身，进程中断用抑制正常离页信号模拟。原生崩溃捕获不在本轮范围内。

## 1.7.0.5 历史验证基线（TS + Rust 重构与存量修复，2026-12-15）

- Linux（GitHub Actions `ubuntu-latest`，Node.js 20）与 Windows（`windows-latest`，Node.js 22）：执行 `npm ci`、`npm run build:all`、`npm run build:wasm`、`npm run check:types`、`npm run verify:package`、`go test ./server-go` 与 `node --test "tests/*.test.cjs"`，**全部 0 失败、退出码 0**。
- 测试套件覆盖：文明建国与社会历史规则、军事征召回滚与时间轴、法理/教会/摇篮/省治、全部 31 组 Rust WASM 内核同输入对照与缺失导出/trap 降级、三维地球入口契约、13 个拼装产物 + `town-lab.js` 冒烟、PNG 编解码与资源库、打包校验脚本、WorldStore 多窗口原子合并、存档导入导出兼容及 Go 单文件自解压单元测试。

## 1.7.0.2 历史记录（基线恢复，2026-12-14）

Linux（WSL2），Node.js 24.19.0。执行 `npm ci` 和 `node --test tests/*.test.cjs`，共 58 项，58 项通过，0 项失败，退出码 0。CI 的 `test-baseline` 任务自此移除 `continue-on-error`，测试失败将阻断合并。

此前 22 项失败已分类处理：21 项为 1.7.0 代码变化后测试夹具/期望未同步（`frontier`/`finalStage`/`settlementYear`/`eraAt` 等生产契约字段、`HistoryPeoples.origins` 入参、Worker 改为「摘要分片 + `historyCampaign` 按需取完整军报」的新协议、`found`/`elect`/`rebel2` 上位方式词表、国家数量目标只在收束期生效的设计），按新契约更新夹具与断言；1 项为产品真 bug——军事推演在战争门槛判定前已预扣供给，不足千人的边境摩擦取消战役时未退还粮款，现于 `military.js` 的 `resolve` 中对征兵前的粮仓、人口占用与驻军名额做快照、低于门槛时整体回滚。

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
环境：Windows 11 / Linux、Node.js 22.x
命令：npm ci
命令：npm run build:all
命令：npm run build:wasm
命令：npm run check:types
命令：npm run verify:package
命令：node --test "tests/*.test.cjs"
结果：退出码 0
通过：N
失败：0
手工验证：无，或列出页面和步骤
```

涉及地图、城市、三维地球、Android、存档或发布文件时，还需要记录对应手工验证步骤和结果。

## 基线恢复条件（已满足）

2026-12-14 起，测试任务已改为阻断检查（工作流中不再有 `continue-on-error`）。恢复时满足的条件为：

1. `node --test tests/*.test.cjs` 退出码为 0。
2. 所有测试夹具与当前推演规则版本一致。
3. 历史、军事、宗教和 Worker 测试均有明确的失败回归覆盖。
4. CI 与本地执行使用同一条命令。
5. Pull Request 中已经记录一次完整通过结果。

今后若测试再次变红，应先定位是产品问题还是夹具过期，不得直接恢复非阻断设置。
