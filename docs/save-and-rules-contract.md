# 存档格式与推演规则版本契约

本仓库存在**两套独立且容易混淆的版本体系**：对外发布版本号与内部存档/推演规则版本号。修改任一常量前请先核对下表，防止误破坏老存档兼容性。

---

## 1. 两套版本体系一览

| 维度 | 定义位置 | 当前值 | 职责与影响范围 |
| --- | --- | --- | --- |
| **应用发布版本** | `src/ui/config.ts` (`APP_VERSION`) | `1.7.0.5` | 对外展示、GitHub Release Tag、桌面/Android 安装包、manifest、页面标题、服务端启动标识（唯一来源，详见 [`docs/packaging.md`](packaging.md)） |
| **存档引擎版本** | `src/ui/config.ts` (`VERSION`) | `1.4.11` | 写入存档 `engineVersion`，决定同 `key` 存档记录区分、以及 `WorldPackage.decode` 是否判定为需要升级的旧档 |
| **人类规则版本** | `src/sim/human-rules.ts` (`VERSION`) | `anchors-1.4.3-three-systems` | 写入存档 `rulesVersion`，标记人口/生计/军事基础规则契约 |
| **世界包封装格式** | `src/world-package.ts` (`FORMAT`) | `5` | `.planet.zip` 内部 JSON 结构与资源清单格式版本 |
| **分域推演规则版本** | `src/ui/config.ts` (`TERRAIN_V=2`, `SOIL_V=1`, `CLIMATE_V=8`, `HISTORY_V=4`, `HISTORY_V_MIN=2`) | `tv/sv/cv/hv` | 写入世界 `state` 与分享链接 URL（`v/o/k/y` 参数），决定重放旧世界时启用哪一代物理或历史算法 |

---

## 2. 什么时候必须升级哪个版本？

1. **仅改 UI、性能、Bug 修复、打包方式，且同一设置+种子产出的世界数据完全等价**：
   - 只按发版节奏递增 `APP_VERSION`（及抬高改动脚本的 `?build=` 缓存戳）；**不要**动 `Config.VERSION`、`FORMAT` 或 `tv/sv/cv/hv`。
2. **修改地形/土壤/气候/历史算法，会导致同种子结果变化**：
   - 仅当需要让旧世界保持按旧算法复现时，才递增对应分域常量（如 `CLIMATE_V`），并保留旧版本分支；
   - 同时把旧版本号保留在 `src/ui/config.ts` 顶部的统一白名单数组（`TERRAIN_VERSIONS` / `SOIL_VERSIONS` / `CLIMATE_VERSIONS`）中（`validateState` 与 `decode` 共用同一份数组，禁止再手写两份）。
3. **升级 `Config.VERSION`（引擎版本）或 `HumanRules.VERSION`**：
   - 必须同步把被替换的旧版本号登记进 `src/world-package.ts` 的 `LEGACY_ENGINES`（或对应迁移列表），确保旧 `.planet.zip` 导入时走 `upgradedFrom` 升级路径而不是直接拒收。
4. **修改 `.planet.zip` 结构（如增删顶级字段、改变 `names`/`markers`/`evidence` 校验规则）**：
   - 向下兼容的新增可选字段保持 `FORMAT = 5`，并确保**导出与导入校验双向一致**（如 `town:*` 多冒号结构化布局键）；
   - 破坏性结构变化必须递增 `FORMAT` 并提供旧 `FORMAT` 读取分支。

---

## 3. 必做回归验证

修改上述任意版本常量或 `src/world-package.ts` 后，提交前必须执行：
1. `node --test tests/world-package-compat.test.cjs`（验证 1.4.x 历史存档与当前格式导入兼容、篡改/截断拒绝）；
2. 验证含城图布局（`town:*`）、自定义标注、笔记照片的世界「导出 → 重新导入 → 推演」全链路通过；
3. 若升级 `APP_VERSION`，同步运行 `npm run verify:package` 核对全仓 6 处版本号位点（`config.ts`、`windows/server.py`、`android/build.gradle`、`android/AndroidManifest.xml`、`site/index.html`、`site/engine/index.html`）。
