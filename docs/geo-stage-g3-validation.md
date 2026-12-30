# 星球推演地理底座 Stage G3 验收记录

2026-12-19，Windows x64。以 `main@efce2b8` 上未提交的 [Stage G1](geo-stage-g1-validation.md) 和 [Stage G2](geo-stage-g2-validation.md) 为起点。依据《星球推演地理四大底座补齐计划书》v1.3 第 6、7 节。运行批次、城图 `BUILD` 和 `TILE_REV` 均为 `1712g3`。

**指定自动化门禁全部通过。** 最终全仓 Node 测试 365/365 通过，Go 测试通过。浏览器和 Android 真机目视验收仍待进行，验证范围见下文。

## 使用入口和验证结果

| 范围 | 入口与行为 | 覆盖的验证 |
| --- | --- | --- |
| G3.1 创作台 | 在 03 创作台 E1「水系地质」中点化、擦除或禁生单个矿种，涂抹特殊岩性，点画沙漠泉眼，将已有河段标为时令干谷或常年河。抬笔入栈，撤销魔法设置后会同步切换到可用矿种，Ctrl+Z 和 Ctrl+Y 都产生新的地理修订号。 | `geo-creation-pack` 经模拟 DOM 触发实际画笔和键盘回调，验证保存 Worker、锁头、现势提交与回滚。`world-save-import` 用真实生成器验证 gzip 底稿经 ZIP 重演后，地理数据和世界摘要相同。 |
| G3.2 深域 | 在启用地下和海底的魔法世界切换深域。新版沿母岩、裂隙补给、泉口、落水洞、富矿头和有效海域构造洞网与海床，复用九类地下和九类海底图例。 | `deep-atlas-substrate` 对比旧构建的两组全栅格 SHA-256，验证纬带面积加权的洞网与礁海空间重合、降采样、湖海隔离、热泉聚落和跨世界缓存。重复计算后地表水量和流向不变。 |
| G3.3 城图 | 将历史年份切到不同技术阶段，再进入同一座城市。地理摘要含本地岩性、石材、可采矿种、港口、冻期、渔业、供水、高堤和修订号。九类材质、矿坑、盐畦、魔晶、渔栈、坎儿井、泉池果林与防洪设施使用同一摘要。 | `geo-town` 验证真实 Worker 地物落点、早期无工业煤坑、冻结渔港、主页面与 Worker 色板一致性和 Canvas 绘制指令。 |
| G3.4 球体与高清导出 | 从 A6 水文节律、C5 海洋生态与航境、D2 岩性与矿藏、D3 自然灾害与气候变迁进入球体或导出台。球体继承当前季节与筛选，可独立切换。首次加载或 WebGL 恢复时保留最新选择。PNG 按当前选项分条渲染。SVG 可勾选「大矿带等值圈」和「水文节律与泉眼」。 | `geo-render-state` 验证 29 图和 A6 双模式、真实像素、四季分条 PNG 压缩解码、经度接缝、矢量分层、快速切换取消请求和跨世界回收。球体生命周期使用模拟 DOM 和图形接口。 |

### 深域空间对照

在 `tests/deep-atlas-substrate.test.cjs` 的受控纬带上，以每行两侧纬度对应的球面面积加权。精确率表示目标地貌中落入相应环境的面积占比，召回率表示该环境被目标地貌覆盖的面积占比。下表按测试中的环境边界统计，衡量构造样本上的响应。

| 受控环境 | 物理图宽 | 目标地貌 | 精确率 | 召回率 |
| --- | ---: | --- | ---: | ---: |
| 裂隙喀斯特带 | 128 | 主洞厅或地下河 | 90.66% | 96.73% |
| 同一岩带关闭地下补给与泉源 | 128 | 主洞厅或地下河 | 24.39% | 10.24% |
| 火山岩带 | 128 | 地热洞（熔岩管） | 98.65% | 58.12% |
| 富矿造山带 | 128 | 晶矿脉 | 93.34% | 51.64% |
| 清浅暖海 | 128 和 1664 | 珊瑚礁 | 100% | 100% |
| 冷水藻带 | 128 和 1664 | 海藻林 | 100% | 100% |

### 数据约定与取舍

- 维持世界包 `FORMAT = 5`，`CreationGeoBlock v1` 只新增九个稀疏数组列和 `geoEditMeta`。物理格宽高各为底稿的两倍。岩性与泉眼按格号严格递增，矿种按格号与种类的组合严格递增，同一格可保留不同矿种。擦除恢复自然，矿品位 255 表示禁生，泉流 65535 表示禁生。单个底稿解压上限 256 MiB，矿种记录至多 262,144 项，河道锚点至多 32,768 个。读取时检查布局、长度、偏移重叠、构造器、枚举和范围。
- 河段按归一化空间锚点投影到最近的河网折线，横跨经度接缝时按短弧量距。半径取 5 格和物理宽度的 1/128 中较大者。范围内没有合适河段时保留锚点，供河网恢复后再匹配。
- 旧世界 `gv=1` 保持深域原结果。`Geo` 的快照同时保存 `geoSchema=1`，缺失或不匹配的地理缓存会重新计算。正式世界包和创作底稿可继续读取。
- 城址以陆地四邻两步内的矿头为本地来源。品位至少 165，盐矿还允许储量等级至少 4。当地历史科技决定是否可采，煤、油和深矿要求达到第八阶段并已知工场制造。城图缓存包含历史年份和地理修订号。
- 球体专题缓存保留至多四幅纹理，键包含世界代数、地理修订和视图参数。SVG 矿带取矿晕强度 35% 和 60% 两级等值圈，按图幅经度切开。道格拉斯–普克算法保留河段端点与接缝交点。新增地理图层合计上限 40 万顶点，超限会提示减少图层，避免输出残缺矢量。

## 本地入口与端口切换

- 在 Go 服务 `http://127.0.0.1:18971/` 实际请求 29 个页面和资源，包括首页、引擎、创作台、各 Worker、地理模块、城图、Globe、导出台与 WASM。全部 HTTP 200，共 3,003,333 字节，与磁盘产物逐字节相同。HTML 均引用当前批次，带戳资源返回 `immutable`。
- 两个实际 Go 服务进程共用独立的 `PLANET_WORLD_DATA` 目录。通过构建后的 Worker 生成带喀斯特、同格两种矿、泉眼与时令河的世界。在 18971 端口通过 `WorldSnapshot.save` 写入，在 18972 端口读回。校验 `geoSchema=1`、`Geo.rev=5`，地表、矿床、泉眼和河段表全部深比较相同，地理根校验通过。两个端口分别完成 68 和 58 次请求。
- 电脑控制工具的浏览器宿主不可用，Edge 操作未获准。实际浏览器 IndexedDB、WebGL 画面、下载交互与 Android 真机横屏尚未目视验收。自动化使用内存 IndexedDB 和 Android 桥接模拟，另有 Android 横屏配置门禁。没有测量浏览器或真机双世界切换、压缩峰值与显存。

## 四档实测

使用 Node.js v22.21.0，Rust 1.100.1，Go 1.27.5。数据来自本轮全仓测试中的 `geo-memory-perf.test.cjs`。每档单独启动带显式 GC 的 Node 子进程，运行实际生成 Worker 和 WASM。种子 602423356，默认配置，`gv=2`。测试按可用内存并发执行，复跑起始阶段与前一轮最大档快照测试有重叠。耗时含资源竞争，单次观测用于复核量级。两轮常驻、Geo 本体、工作区和消息缓冲区字节数一致。

| 物理分辨率 | 生成至 ready ms | 其中地理 ms | main 常驻 MB | G3 常驻 MB | 净变化 MB | Geo 本体 MB | 地理全图浮点 MB | 写快照 ms | 读快照 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1088×544 | 120,076 | 1,077 | 192.49 | 198.51 | +6.01 | 10.54 | 2.37 | 16,897 | 1,724 |
| 1632×816 | 335,608 | 10,822 | 374.06 | 377.32 | +3.26 | 15.27 | 5.33 | 18,982 | 2,401 |
| 2176×1088 | 398,918 | 8,865 | 625.72 | 623.63 | -2.09 | 21.68 | 9.47 | 19,044 | 4,104 |
| 2720×1360 | 467,105 | 9,527 | 941.64 | 932.78 | -8.86 | 28.75 | 14.80 | 31,121 | 17,173 |

常驻栏为生成前后在空闲时各执行五次 GC 后的 ArrayBuffer 差。对照取 G1 验收留存的同种子、同尺寸 `main@efce2b8` 记录。MB 为十进制。Geo 本体按不同缓冲区去重计量，包含运输网络中每条有向弧在五个时代、四个季节的航时数据。它与整个引擎相对 main 的净变化是两个独立指标。1088 档净增 6.01 MB，高于计划书约 5.6 MB 的估算。2720 档 Geo 本体为 28.75 MB，计入全引擎原有缓冲的复用与缩减后，常驻较 main 减少 8.86 MB。四档从小到大的常驻净变化依次为 6,013,435、3,260,281、-2,092,808、-8,863,769 字节。最大档地理构建只申请一块全图浮点缓冲，常驻净增上限 21.2 MB 通过断言。快照使用真实分块与 gzip 压缩，存储后端为内存 IndexedDB 模拟。每档在读回后校验地理结构及岩性字节。

| 宽度 | ready 序列化 B | ready 数组 B | geo 摘要序列化 B | geo 摘要数组 B |
| ---: | ---: | ---: | ---: | ---: |
| 1088 | 8,803,855 | 2,638,746 | 112,341 | 96,365 |
| 1632 | 9,534,061 | 3,984,233 | 129,809 | 112,915 |
| 2176 | 11,772,631 | 5,754,973 | 143,380 | 125,974 |
| 2720 | 14,318,703 | 7,820,553 | 152,436 | 134,474 |

在 `publishWorld` 的 ready 回调捕获实际消息。序列化列用 V8 Serializer 计量，包含对象与元数据，数组列按底层 ArrayBuffer 去重。浏览器和 WebView 的传输协议及分配开销可能不同。发布消息没有传递完整的地表栅格、粗格和运输表。

## 工程门禁

| 顺序 | 命令 | 实测结果 |
| --- | --- | --- |
| 1 | `npm.cmd run build:all` | 通过，网页、Worker、分段与球体构建完成 |
| 2 | `npm.cmd run build:wasm` | 通过，255,436 字节，SHA-256 为 `11a03ad4cf8e287d3aa87f73aceb88ba15512bd8e174a4657c5f5a29d7fa345c` |
| 3 | `npm.cmd run check:types` | 通过，0 错误 |
| 4 | `npm.cmd run check:type-safety` | 通过，全仓 288 个命中文件均未超过基线 |
| 4 | `node scripts/check-type-safety.cjs --changed main` | 通过，相对 main 检查 109 个 TS 文件，其中 88 个命中基线 |
| 5 | `npm.cmd run format:check` | 通过。另核对 5 个地理专项测试文件和 1 个辅助文件的格式 |
| 6 | `npm.cmd run verify:package` | 通过，含 6b、7c、100 个 Rust 导出绑定及 Android 横屏配置 |
| 7 | `node --test "tests/*.test.cjs"` | 365/365 通过，较 G2 增加 23 项。0 失败、0 跳过、0 取消。耗时 526.0 秒 |
| 8 | `go test ./server-go` | 通过。另用 `go test -count=1 ./server-go` 禁用结果缓存复验通过 |

- 6b 核对城图手工快照、主页面、实验室与全部 65 个 Worker 子模块。全仓交叉检查了 267 个带戳资源、33 个跨页面与 Worker 共用文件、4 处 WASM 加载点。7c 校验四模块构建与加载顺序、外壳与引擎、导出与球体专题、地理快照签名和地理块的九列构造器。打包脚本测试也覆盖破坏登记表及构造器的反例。
- `git diff --stat`、`git -c core.whitespace=cr-at-eol diff --check` 和 `git status --short` 已核对。相对 G2，改动的 12 份站点手工文件均保留原行尾。其中城图的 natural-grounds、work-grounds、town-view 和球体 globe-magic 保持 CRLF，三个指定 HTML 均保持 LF。没有生成脚本或 WASM 被跟踪。工作区保留 G1、G2 与 G3 的本地变更。

## 本轮类型基线

执行 `node scripts/check-type-safety.cjs --write-baseline`。下表以任务开始时的本地 G2 基线为对照，按文件汇总所有类别。每个类别均未增加，33 个文件全部严格下降，合计从 5,677 降到 5,473，减少 204 处。没有改动本轮范围以外的基线。

| 源码 | G2 | G3 | 减少 |
| --- | ---: | ---: | ---: |
| `src/citygen/city-map.ts` | 118 | 114 | 4 |
| `src/sim/city-input.ts` | 239 | 215 | 24 |
| `src/sim/deep-atlas.ts` | 126 | 99 | 27 |
| `src/sim/parts/creation/01-body.ts` | 76 | 75 | 1 |
| `src/sim/parts/creation/02-body.ts` | 94 | 93 | 1 |
| `src/sim/parts/creation/04-body.ts` | 101 | 97 | 4 |
| `src/sim/parts/render/02-body.ts` | 15 | 12 | 3 |
| `src/sim/parts/render/08-body.ts` | 15 | 13 | 2 |
| `src/sim/parts/worker/01-body.ts` | 18 | 12 | 6 |
| `src/sim/parts/worker/03-body.ts` | 84 | 81 | 3 |
| `src/sim/parts/worker/05-body.ts` | 132 | 130 | 2 |
| `src/sim/parts/worker/06-body.ts` | 11 | 9 | 2 |
| `src/town/building-materials.ts` | 5 | 0 | 5 |
| `src/town/city-landscape.ts` | 5 | 0 | 5 |
| `src/town/harbor.ts` | 25 | 22 | 3 |
| `src/town/lab/render.ts` | 38 | 37 | 1 |
| `src/town/site.ts` | 40 | 34 | 6 |
| `src/town/skeleton.ts` | 2539 | 2536 | 3 |
| `src/ui/builtin-earth.ts` | 23 | 19 | 4 |
| `src/ui/city.ts` | 58 | 54 | 4 |
| `src/ui/compo-map.ts` | 64 | 59 | 5 |
| `src/ui/export-studio.ts` | 137 | 119 | 18 |
| `src/ui/export-worker.ts` | 36 | 0 | 36 |
| `src/ui/map-detail.ts` | 101 | 96 | 5 |
| `src/ui/map-import.ts` | 41 | 37 | 4 |
| `src/ui/parts/creation-studio/01-body.ts` | 155 | 152 | 3 |
| `src/ui/parts/creation-studio/03-body.ts` | 160 | 158 | 2 |
| `src/ui/parts/creation-studio/04-body.ts` | 227 | 226 | 1 |
| `src/ui/parts/creation-studio/05-body.ts` | 214 | 212 | 2 |
| `src/ui/parts/creation-studio/06-body.ts` | 138 | 136 | 2 |
| `src/ui/parts/main/01-body.ts` | 171 | 166 | 5 |
| `src/ui/parts/main/02-body.ts` | 272 | 265 | 7 |
| `src/ui/parts/main/03-body.ts` | 199 | 195 | 4 |

另有 12 个改动文件保持 0 → 0。包括 `src/sim/geo-types.d.ts`、`src/sim/geology.ts`、`src/sim/hazards.ts`、`src/sim/hydro-regime.ts`、`src/citygen/city-worker.ts`、`src/sim/world-snapshot.ts`、`src/town/contract.ts`、`src/ui/creation-coast-worker.ts`、`src/ui/creation-save-worker.ts`、`src/ui/image-import-worker.ts`、`src/ui/tile-store.ts`、`src/world-package.ts`。
