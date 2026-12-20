# 打包与渠道规范（一主三辅）

本项目有多种分发外壳，历史上各自演进，出现过版本多处手写、服务双实现、桌面渠道重叠等问题。本规范冻结今后的渠道结构与包格式：**一个载荷、四种外壳、一套包格式**。源码归属与构建命令见 [`source-runtime-map.md`](source-runtime-map.md)，开发流程见根目录 [`AGENTS.md`](../AGENTS.md)，发布操作见 [`release-checklist.md`](release-checklist.md)。

## 1. 渠道定义

| 渠道 | 外壳 | 定位 | 现状 |
| --- | --- | --- | --- |
| **桌面主线** | Go 单文件（自解压）`planet-server[.exe]` | 桌面官方默认渠道：下载一个文件双击即用，免解压、免安装 | 已实现：发布工作流构建时内嵌 payload，启动时按版本自解压（见 §5） |
| **桌面完整包（备用）** | ZIP：`planet-server[.exe]` + `site/` + `manifest.json` | 可检查、可替换单个数据文件、便于归档留底的备用渠道 | 已由 `.github/workflows/release.yml` 自动构建（六目标） |
| **Android** | APK（Gradle/WebView 容器） | 移动渠道：同一份 payload、同源数据说明；固定默认双向感应横屏（`sensorLandscape`） | 手工/正式渠道，版本、默认横屏配置与 manifest 须与主线一致 |
| **WebView2 桌面原型** | `windows/desktop/` C# 壳 | 实验渠道：不进正式发布；转化条件见 §7 | 原型，未接入发布工作流 |
| **Python 本地服务** | `windows/server.py` | 仅开发入口（无 Go/Rust 环境时调试构建产物），不是分发渠道 | 保留，行为与 Go 版保持基本一致，不进任何发布包 |

手工制作的 Windows 便携 ZIP（启动器 `.cmd` 一类）就此取消，Windows 桌面以自动打的完整包/单文件为准。

## 2. 一个载荷

- 每次发布只构建一次 payload：`npm run build:all`（全部网页运行文件）+ `npm run build:wasm`（Rust 内核），产物为 `site/` 全树。
- 所有渠道消费同一份 payload 构建产物，禁止各渠道单独重编前端。payload 的一致性由 manifest 中的哈希（§3）保证；校验脚本对每个包比对该哈希。
- 生成产物不入库（见 source-runtime-map）；发布流程必须在干净检出构建后打包，禁止直接复制仓库里的 `site/` 打包（会缺核心 JS 与 WASM）。

## 3. 统一包格式

每个发布包根目录必须且只能有一份 `manifest.json`，字段如下（`specVersion` 将来只允许追加字段，不改已有字段含义）：

```json
{
  "specVersion": 1,
  "app": "planet-simulation",
  "version": "1.7.0.5",
  "build": "1705",
  "channel": "desktop-single | desktop-zip | android | webview2-lab",
  "os": "windows | macos | linux | android",
  "arch": "amd64 | arm64 | none",
  "entry": "index.html",
  "payloadFiles": 744,
  "payloadSha256": "<对 payload 文件清单（相对路径 + 单文件 sha256，按路径排序拼接）再求的 sha256>"
}
```

- 包内布局（完整包）：可执行文件 `planet-server[.exe]`、目录 `site/`（同时附 `site/manifest.json` 供 HTTP 探测）、根目录 `manifest.json`、随包许可说明（`LICENSE`、`NOTICE.md`）。单文件渠道的 manifest 内嵌于二进制，解压后写入 payload 目录根部同名文件，两者内容一致。
- 文件命名：桌面 ZIP 为 `planet-simulation-<version>-<os>-<arch>.zip`（macOS 统一用 `macos`）；单文件为 `planet-server-<version>-<os>-<arch>[.exe]`；APK 为 `planet-simulation-<version>-android.apk`。同一版本同一渠道只能有一个现行产物，旧版本不要在下载页与现行产物并列误导。
- Android 的 manifest 目标位置在 APK 的 `assets/` 根下，`channel` 为 `android`，`arch` 为 `none`（当前 Gradle 打包尚未自动写入，待发版脚本补齐）。

## 4. 版本单一来源

- 唯一版本源：`src/ui/config.ts` 的 `APP_VERSION`（当前 `1.7.11`）。其余位置一律由发布脚本注入或由 `scripts/verify-package.cjs` 强校验同步（`site/index.html` 与 `site/engine/index.html` 标题、`windows/server.py` 的 `APP_VERSION`/`BUILD`、`android/build.gradle` 的 `versionName`/`versionCode`、`android/AndroidManifest.xml` 的 `android:label`）；Go 服务端由发布工作流 `-ldflags` 注入 (`main.AppVersion`/`main.Build`)；Android `versionCode` 按公式派生：`major*1000000 + minor*10000 + patch*100 + build`（如 `1.7.10` → `1071000`、`1.7.0.5` → `1070005`，三段版本号 build 位为 0）。
- 缓存戳（脚本 `?build=`/`?v=`）是派生项不是版本：任何会改变行为的脚本改动，必须同步抬高该文件在全部加载清单（页面、worker importScripts、子 worker）中的戳；worker 依赖的戳与主线程入口戳同批核对（先例：#9 的 city-input/society 漏抬戳导致同端口升级继续用旧逻辑）。校验脚本应覆盖“内容变了但戳没变”的检查面。
- 构建号 `build` 是版本数字拼接（去掉点，如 `1.7.0.5` → `1705`）加可选的迭代后缀，仅用于缓存命名，规则由打包脚本生成，禁止各处手写不一致。

## 5. 桌面主线：单文件自解压

目标：用户下载一个 `planet-server` 文件，双击即完成“安装”并打开页面；升级只替换这一个文件。实现归属 `server-go`，发布工作流在构建 payload 后以 `go:embed` 编入。

启动流程（规范行为，实现须遵守）：

1. 若命令行带 `-site <目录>` 或环境变量 `PLANET_SITE`，直接服务该目录（开发/调试旁路，不走自解压），行为与现行一致。
2. 否则先按 §6 的复用规则探测本机已运行实例：若已有同版本或更新版本的实例在跑，打开浏览器指向它并退出（不解压、不覆盖）。
3. 本版本资源放在专属目录 `payload-<版本>-<内容哈希前8位>/`，不同版本互不覆盖：
   - 检查该目录下 `<payload>/manifest.json` 与内嵌 manifest 一致，且 7 个关键文件（`index.html`、`engine/index.html`、`engine/core/worker.js`、`engine/core/history/polity.js`、`engine/globe/globe-bundle.js`、`engine/app/world-package.js`、`engine/app/terrain-analysis.wasm`）齐全非空 → 直接服务。
   - 目录不存在或不完整 → 在提取锁（`appDir` 下 `.extract.lock`，单轮等待至多 15 秒、最多重试 3 轮即最长 45 秒、滞留 120 秒的过期锁改名接管并清理）内先解压到带 PID 后缀的临时目录，写齐全部文件后将 manifest 作为最后一笔写完，再改名就位；目标已存在但不完整时先改名留存为 `.stale-<纳秒>`，不同版本以各自 `payload-<版本>-<哈希8>/` 目录共存、互不覆盖。
   - 只有旧版在跑时：新版仍解压到自己的目录并在备用端口服务，旧版在其目录里不受影响（代价是端口不同、浏览器按端口隔离存档，这正是必须先关旧版再双击新版一次的原因）。
4. 服务行为与现行 Go 服务一致（§6）。

目录约定（用户级，不写系统目录）：

| 平台 | payload 目录 | 状态目录（端口记录等） |
| --- | --- | --- |
| Windows | `%LOCALAPPDATA%\PlanetSimulation\payload-<版本>-<哈希>/` | `%LOCALAPPDATA%\PlanetSimulation\state\` |
| macOS | `~/Library/Application Support/PlanetSimulation/payload-<版本>-<哈希>/` | 同级 `state/` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/planetsimulation/payload-<版本>-<哈希>/` | 同级 `state/` |

状态目录独立于 payload：各版本资源目录互不影响，端口记录只在状态目录；浏览器存档按来源（协议+主机+端口）隔离，状态目录保持端口稳定即保证升级后数据不变（见 §6 注）。

## 6. 本地服务行为契约（所有外壳的服务实现共同遵守）

Go 版（分发级）与 Python 版（开发级）都必须满足：

- 只监听 `127.0.0.1`；默认端口 `18971`，被占用时按记录的上次端口优先、其次自默认端口起顺序尝试备用端口；上次端口写入状态目录的 `本机端口.txt`（内容仅数字）。
- 提供身份端点 `/__planet_atlas_build__` 返回纯数字构建号（如 `1705`），配合 `/manifest.json`（或回退读取 `/engine/index.html` 标题）供重复启动探测：同版本（且内容哈希一致）或更新版本实例存活时，新进程只打开浏览器指向运行实例，不再起第二个服务。
- 支持 `--no-browser` 跳过自动开浏览器；Go 与 Python 均支持 `-site <目录>` / `PLANET_SITE` 指定服务目录。
- 带版本号的静态资源可长期缓存（缓存戳规则见 §4）；无版本号资源不长期缓存。
- 注（数据归属）：浏览器存档（IndexedDB）按来源隔离。`127.0.0.1:<端口>` 与 WebView2 虚拟主机 `https://<AppHost>` 是两个不同的数据仓库，跨外壳不自动互通；在各渠道说明中必须如实写明，不得把“换了个外壳”描述成数据丢失或数据迁移。

### 6.1 本机数据接口（统一世界仓库原生后端：桌面 Go 服务与 Android 桥）

- **桌面 Go 服务**：默认数据目录为 `payloadAppDir()/world-data`（与版本 payload 目录、状态目录同级但独立，升级换 exe 或换端口重启均不动它）；支持在界面通过「存档位置」自定义任意目录，配置持久化至 `payloadAppDir()/state/storage-config.json`；优先级为命令行 `-data-dir` > 环境变量 `PLANET_WORLD_DATA` > `state/storage-config.json` > 默认 `world-data`（前两者会锁定界面修改）。目录不可用时服务照常启动，页面静默回退浏览器存储。
  - 端点（均在回环监听内，`no-cache`；`POST /__planet_data__/location/*` 额外校验同源回环 `Origin`）：
    - `GET /__planet_data__/ping` 返回 `ok`；
    - `GET /__planet_data__/blob` 列出全部内容块摘要（按字典序）；
    - `PUT/GET/HEAD/DELETE /__planet_data__/blob/<sha256>` 内容寻址二进制块（写入时校验摘要一致，不一致 422，落盘为同目录临时文件加改名；`HEAD` 返回 `Content-Length`）；
    - `PUT/GET/DELETE /__planet_data__/kv/<store>/<key>` 结构化记录（信封存原键，文件名是键的 SHA-256，每次写入均原子覆盖）；
    - `GET /__planet_data__/kv/<store>` 列出全部原键（附 `?values=1` 时批量返回 `{key, value, sha256}` 用于启动加载与迁移校验）。Go 服务跳过不可读条目时返回 `X-Planet-Incomplete: 1`，清理或恢复时不得将这种列表视为完整清单；
    - `GET /__planet_data__/location` 返回当前与默认存档路径、是否自定义/锁定及受管文件与世界体积统计；
    - `POST /__planet_data__/location/pick` 调用系统原生文件夹选择器（Windows/macOS/Linux）；
    - `POST /__planet_data__/location/open` 在系统文件管理器中打开当前存档目录；
    - `POST /__planet_data__/location/inspect` 预检目标目录（绝对路径、非盘符/系统根目录、非父子嵌套、可写权限与现存存档统计）；
    - `POST /__planet_data__/location/set` 执行安全迁移（`mode="migrate"`，逐文件流式复制 + 双端 SHA-256 校验，默认保留旧目录副本，可选 `cleanupOld` 仅删受管文件不碰无关文件，拒绝覆盖非空目标仓）或直接切库（`mode="switch"`）及恢复默认（`reset: true`），全量通过后原子写入 `storage-config.json` 并热切换活跃目录。
- **并发存档保护**。使用同一存档目录时，请在同一个 Go 启动器里打开多个页面。新启动器在打开页面前独占目录中的 `.planet-save.lock`，第二个独立服务会拒绝使用已占用的目录。迁移或直接切换也会先锁定新目录，完成后再释放原目录。进程退出会释放锁，零字节锁文件可留在原处，请勿手动删除。旧版本启动器及不遵守文件锁的外部程序不受此保护。
- **Android WebView 桥（`window.AndroidWorldData`）**：与桌面 Go 接口采用同一数据协议与存储结构，提供同步 `@JavascriptInterface` 方法 `ping()`、`putBlob(hash, base64)`、`getBlob(hash)`、`deleteBlob(hash)`、`putKV(store, key, valueJson)`、`getKV(store, key)`、`deleteKV(store, key)`、`listKV(store)`（所有方法吞异常返回安全失败值，不向页面抛 Java 异常；写入同样校验 64 位小写 hex 摘要并采用同目录临时文件原子改名，KV 信封 JSON 与 Go 版同构）。
  - 落盘根目录：应用私有目录 `getFilesDir()/world-data`，与 `AndroidDownload` 导出使用的系统文档/下载目录完全隔离。
  - **数据生命周期（重要）**：安卓应用私有目录内的数据在覆盖安装升级时保留，但**随卸载应用或系统“清除存储空间”一并永久删除**，不会自动随系统备份或跨设备同步（`AndroidManifest.xml` 中 `android:allowBackup="false"`）。正式的跨设备迁移与长期备份方式仍是导出 `.planet.zip`。
- **真源切换与浏览器 IndexedDB 语义**：
  - **探测顺序**：页面侧（`WorldRepository`）优先探测 `window.AndroidWorldData`，其次探测 `/__planet_data__/ping`，失败一律静默回退浏览器库不抛错。
  - **原生真源（`detectNative() === true`）**：原生接口就绪时，世界列表、实体/版本账本、删除计划与快照清单走原生 KV（`world-store`、`entities`、`versions`、`deletions`、`city-layouts`、`photos`、`snapshots`、`meta`），原图、草稿、个人地球档案与完整世界快照分块走原生 Blob。桌面端换端口重启或升级换 exe 后，即使新端口的浏览器 IndexedDB 为空，页面仍直接从原生真源完整读回全部世界与原图。
  - **首次切换与并发防冲突**：首次探测到原生接口时，页面以单飞锁执行浏览器库到原生存储的增量搬运，只补原生缺失项（绝不用空浏览器库覆盖原生已有数据），并逐项校验数量与 SHA-256 摘要；**校验全部通过前不删除、不清空浏览器库**，校验通过后在原生 `kv/meta/native-source-v1` 落盘完成标记。
  - **浏览器 IndexedDB 角色**：在原生真源模式下，浏览器 IndexedDB 仅作只读历史备份与本地回退兜底（不再作为权威真源）；删除世界时仍执行统一仓库、原生存储、旧浏览器库三边清理以防回退复活，共享块按引用保留。
  - **静默回退（`detectNative() === false`）**：Python 开发入口（`windows/server.py`）、静态托管或原生数据目录不可用时，探活失败自动静默回退浏览器 IndexedDB，不向用户报错，行为与原有浏览器版完全一致。

## 7. WebView2 实验渠道规则（冻结扩散）

- `windows/desktop/` 保持实验定位：不进发布工作流、不出现在正式下载推荐位，README 的正式下载区不链接它。
- 转化条件（二选一才进正式发布）：(a) 改为启动同一 Go 后端（自解压 payload 或本地服务），只替换窗口形态，来源与数据仓库同浏览器版；(b) 维持虚拟主机形态但接入同一 payload/manifest/版本校验，并补齐自动构建产物与更新说明。
- 在转化完成前，WebView2 的改动只做原型范围内的修复，不为其新增第二套 payload 或第二套版本体系。

## 8. Python 服务规则（冻结为开发入口）

- 保留 `windows/server.py` 作为无 Go 环境时的源码运行与调试入口，参数与行为契约按 §6；发布流程的验证步骤可用它辅助，但任何发布包不包含 Python 服务。
- Go 与 Python 的行为差异以 Go 版为准；发现差异时改 Python 对齐（开发级对齐：端口、复用、参数），不反向改 Go 迁就历史行为。

## 9. 版本发布与校验（统一流程）

1. 同步版本单一来源（§4），跑全量构建与测试（`AGENTS.md` §5 的提交前检查在发版时全量执行）。
2. 构建 payload 一次，记录其哈希（§3 计算口径）。
3. 各渠道从同一 payload 打包并生成各自 manifest，文件名按 §3。
4. 对每个包跑统一校验（`scripts/verify-package.cjs`，本地与 CI 共用），包含：manifest 字段完整（含 `os` 枚举）且版本与单一来源一致；7 个关键文件齐全非空（`site/index.html`、`site/engine/index.html`、`engine/core/worker.js`、`engine/core/history/polity.js`、`engine/globe/globe-bundle.js`、`engine/app/world-package.js`、`engine/app/terrain-analysis.wasm`）；全部 5 个 HTML 入口与 `worker.js`/`town-worker.js` 依赖齐全；全链路缓存戳同步（含页面与 Worker 全部交集及 4 处 WASM 戳）；payload 哈希与记录一致；以及单文件本地服务启动冒烟。
5. 发布工作流在推送版本 tag 时执行 2–4 并上传附件（桌面单文件自解压版 `planet-server-*`、桌面完整 ZIP 与 `sha256sums.txt`）；正式发布前应先以 `workflow_dispatch` 试打包一次。Android APK 按同一清单手工校验后上传。
6. 纯删除类渠道调整（如下线手工 Windows ZIP）只改文档与工作流，不动 payload 内容。

## 10. 实施状态台账

| 项 | 状态 |
| --- | --- |
| 本规范（渠道结构、包格式、版本单一来源、服务契约） | 已落盘（本文件） |
| manifest 生成（`scripts/write-manifest.cjs`） | 已实现（`--channel/--os/--arch`，payload 口径由 `scripts/payload-info.cjs` 唯一定义） |
| 统一校验脚本（§9 第 4 项，`scripts/verify-package.cjs`） | 已实现（7 关键文件、全位点版本一致、5 HTML + 2 Worker 依赖、全链路缓存戳、manifest 与 payload 哈希、三表与 ABI 守门） |
| Go 单文件自解压（§5；`-tags payload` 构建，`server-go/selfextract.go`） | 已实现并配单元测试（按版本哈希专属目录共存、25 端口探测复用同版/更新版、SemVer 预发布比较、提取锁退避、开发模式旁路） |
| 发布工作流产出单文件渠道、取消手工 Windows ZIP | 已实现（`release.yml` 双渠道打包 + linux/amd64 单文件冒烟步骤）；手工 Windows ZIP 仅文档口径取消，工作流从未产出过 |
| WebView2 转化（§7 条件） | 冻结，待原型维护者决定 |

## 模组加载资源

在仓库根目录依次执行 `npm ci`、`npm run build:all` 和 `npm run build:wasm`。构建会生成或刷新 `site/mod-catalog.json`。如果单独更新了网页文件，在发布前用 `node scripts/mod-catalog.cjs` 重新生成。不要手改索引。发布时保证源文件与索引一致，静态站点先部署资源，再部署索引。确认 `site/__mods/sw.js` 以 JavaScript 类型提供，保留挂载范围，未授权的挂载请求不得回退为原版首页。

Android Gradle 的 `copySite` 先复制实际发布资源，再调用 `android/prepare-mod-assets.cjs`。其中五个下载页面保留原始 HTML，原版副本注入一次下载桥，再计算平台构建身份。共同源摘要用于作者比对，不能替换成加工后 HTML 的摘要。生成的目录和模板不进 Git，不打包开发 CLI、测试或作者源目录。详见[模组加载架构](模组加载架构.md)。
