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

## 1.8.0 历史地图事件标牌复验（2026-12-30，资源批次 180010）

本批次将首页更新记录、README 和发布说明统一为「星球推演 1.8.0 · 地理基础与mod制作」。检查构建后的 `engine/app/home.js` 和引擎页面中的引用戳，再核对以下事件。

执行 `node --test tests/geo-timeline.test.cjs tests/timeline-era.test.cjs tests/assembled-smoke.test.cjs`，18 项全部通过。H11 的回归用例检查长记录的全文、数字与单位、窄屏换行和靠近画布边缘时的位置。

复现时用种子 `731993` 生成 1088×544 的普通世界，进入 H11「灾害与气候」，定位到第 3510 年 11 月的洪涝。点击事件后，地图标牌应完整显示「凡 5 地被灾，死者约 2 千」，其中「死者约 2 千」应在同一行。

## 1.8.0 验证记录（2026-12-29）

本次在 Windows 11 x64 构建 26200 验证。使用 Node.js 22.21.0、npm 10.9.4、Go 1.27.5、Rust 1.100.1、Python 3.14.0 和 Edge 159.0.4402.78。将当前源码复制到干净目录，含尚未提交的新增文件，在其中重建网页和 WASM。以下命令均以退出码 0 完成。

~~~powershell
npm ci --offline --no-audit --no-fund
npm run build:all
npm run build:wasm
npm run check:types
npm run check:type-safety
npm run format:check
npm run verify:package
node --test --test-reporter=tap --test-concurrency=3 "tests/*.test.cjs"
cargo check --offline --manifest-path src/terrain-analysis/Cargo.toml --target wasm32-unknown-unknown
python -m unittest discover -s tests -p 'test*.py'
go vet ./server-go
go test -count=1 -json ./server-go
npm run prepare:single
node scripts/write-manifest.cjs --channel desktop-single --os windows --arch amd64 --payload-info server-go/payload-info.json --out server-go/payload-manifest.json
node scripts/verify-package.cjs --site server-go/payload --manifest server-go/payload-manifest.json
go test -count=1 -json -tags payload ./server-go
go test -count=1 -json -tags 'window,payload,production' ./server-go
~~~

- Node 通过 1,619 项，失败、取消、跳过和待办均为 0。地理性能用例包含 1088、1632、2176、2720 四种宽度。Python 通过 2 项。Go 三种配置各通过 64 个顶层用例，含子测试各 94 项，均无失败或跳过。
- 编辑世界的人文重建用 `tests/creation-human-rebuild.test.cjs` 复核。跨过 32767 时检查全部标签网格、城市和路端点，检查容量不足不会写入半张图。撤销和重做要覆盖编号、岸线、填色目标及适宜度。新推演的城市与旧历史中的遗址占用同一行号时，应用后省治仍须有效，重新打开世界能继续编辑。
- 在同一份底稿上连续关联重摇，检查自动层和手动层，再退回原版。`tests/editor-partial-history.test.cjs` 使用真实历史引擎，在改地形、重摇、改名、再次重摇之后逐格核对发布的国家编号、国界与当前草稿的对应关系。
- 地区生产在物种到达当年、回退到此前或更换时代和技术阶段时重建基数。`tests/resource-balance.test.cjs` 将连续计算与逐期独立计算逐值对照，确认线程传输只携带生产所需库存、取水和用地信息。
- 列国演变新增固定种子对照。以 1.8.0 资源批次 180006 为基准，使用 `tests/polity-turn-order.test.cjs` 核对战事、宗藩、起义和联姻顺序，再用真实子线程复算带完整资源库的世界。分区测试包含迁空后重新定居、资源库调序、取水变化、混合矿源、异序报价、线程断开、无法分配共享内存和宿主禁止阻塞。另从编辑器计算入口模拟等待期间清除底稿，核对过期请求被拒、海岸版本恢复和新底稿可继续推演。
- 固定的 24 对小世界按原有门槛检查国家数量、政权寿命和人口。建国水文对照比较国家起点、首都、迁徙、交战双方与动员记录，避免相同的战役总数掩盖两段不同的历史。
- 另用 14 个世界对照主属与选侯变动，覆盖 592 个关键月份、17,796 条称号和 208 次席位变化。324 次边疆建置及 6 次海外领地获自治，在当月均有领土和治所。另对建置同月改奉、改朝继承、卫星条约和共主制度终止做了定向回归。
- 对本次工作开始前的源码、仓库 HEAD 和 v1.7.11 分别核对改动文件的类型安全基线。存量命中仅减少。地理快照签名改为在主线程生成，发布校验和最小测试样例同步核对普通世界、个人地球与代码地球副本的身份和读写路径。
- Windows x64 以单文件版和解压后的完整包分别启动，在隔离目录验证总览、编辑、导入、导出和历史。已有世界与空白底稿各覆盖 11 个常规步骤的 121 种有向组合，另从每一步开关魔法弹窗。故障注入覆盖推演失败、写入失败、线程崩溃和其他窗口改写。
- 以 Windows x64 正式包测试 1088×544 世界。变更宗主、区划称谓和主属条款后，分别重开、回拨到改名前再返回末年，核对疆域、称谓、国力榜和国家档案。确认旧规则整包被拒绝后数据区无变化，仍可在同一窗口免推演导入当前整包。另在 2176×1088 地球副本中重新挂载代码模组，核对快照签名与世界键、模组组合一致。
- 单独检查 180008 首次生成的确定性。使用向导的实际资源库和物种库，常规世界取种子 731993，1088×544 和 2176×1088 推演到 4538 年，640×320 到 3650 年。魔法世界取种子 119801，512×256 推演到 4137 年。比较不计运行耗时的完整世界数据，保留数组原始字节和事件顺序。1088×544 另以单线程和多个辅助线程交叉复核。额外模拟只报告 2、4、6、8 个逻辑处理器的机器，分别检查 0、2、3、4 个辅助线程，并验证 4 GB 及以下内存不启用子线程。测试机还要在相同种子、规则和向导配置下，用新目录交替测量不同线程数，比较存档正文与全部数组、军队、战役和战斗影响档案。
- 历史性能以玩家点「开始推演」或重新打开世界为起点，到地图已收到世界且进度条消失为止。每次重开都重启本地服务与浏览器，保留同一存档。区分首次生成、无快照重算和命中快照，完整记录网格、种子、终年、魔法开关和结果。并行回归中的四档地理性能用例单独计时。
- Android 调试构建通过 12 项本地测试、ZIP 对齐和 APK v2 签名校验。使用 APK 内资源及模拟桥验证空白草稿、系统返回和导出。未在 Android 真机验证。桌面跨平台产物均核对架构、清单与资源摘要，Linux、macOS 和 ARM64 未做原生运行验收。

## 1.7.0.5 历史记录（TS + Rust 重构与存量修复，2026-12-15）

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
