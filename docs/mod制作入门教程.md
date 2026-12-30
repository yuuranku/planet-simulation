# Mod 制作教程 · 配色包与代码入口

[制作规范与发布手册](mod规范与发布手册.md) · 原生模组管理器 / Schema 1 与 3

准备一个文本编辑器，文件按 UTF-8 保存。先做单文件版本，再扩充为多文件 ZIP。

## 1. 创建 mod.json

以下示例适用于带有原生模组管理器的 1.8.0 版。

```json
{
  "schema": 1,
  "id": "demo.indigo",
  "name": "靛蓝地图",
  "description": "修改标题和统计文字配色。无前置。启用并保存组合后新建世界，在地图上查看标题与统计文字。",
  "version": "1.0.3",
  "gameVersions": ["1.8.0"],
  "rules": {
    "titleColor": "#95B5FF",
    "statsColor": "#C0D7F8"
  }
}
```

检查文件扩展名，避免保存成 mod.json.txt。按[玩家指南](mod管理器使用指南.md)导入并启用，用新世界确认标题色生效。若已启用青玉示例，先将其禁用，两个包都设置了标题色。

## 2. 增加地图资源

把 mod.json 的 version 改为 1.1.3。把 `description` 更新为「启用并保存组合后新建世界，向导预填 20 小时日长，地图标题、统计文字、道路和城镇采用新配色。无前置。」说明留在清单内，勿在 ZIP 中另放文本文件。在同一目录新建 map.json，内容直接写字段，无需再包一层 rules。

```json
{
  "roadColor": "#486890",
  "townTint": "#B6CDEF",
  "preset.day": "20"
}
```

在这两个文件所在的文件夹打开 PowerShell，运行以下命令。

```powershell
Compress-Archive -LiteralPath mod.json,map.json -DestinationPath indigo-1.1.3.zip
```

macOS / Linux 在同一目录运行 `zip -X indigo-1.1.3.zip mod.json map.json`。Windows 资源管理器中同时选中两个文件，右键压缩为 ZIP，避免选中外层目录。

打开 ZIP 检查第一层直接显示两个文件。也可以用普通 ZIP 工具选择“存储”或“Deflate”，不要加密、加注释或套文件夹。

## 3. 验收和分享

1. 导入 ZIP，禁用 1.0.3，再启用 1.1.3 并保存。
2. 新建世界，检查向导中的日长预设，仍可手动更改。打开陆路图层和城镇查看配色。
3. 关闭并重开世界，确认效果保留。另建原版世界确认没有串用。
4. 发布时使用自己的 ID，更新时保持 ID 不变并递增版本。只列入实际验证过的游戏版本。

扩展字段、包大小限制和依赖写法见 [Mod API 开发文档](mod接口与字段速查.md)。

## 4. 验证多文件示例

[绿洲扩展 1.0.4](examples/oasis/mod.json)依赖[青玉 1.0.4](examples/theme/mod.json)，覆盖强调色。道路、图标和城镇配色在 [map.json](examples/oasis/map.json)，日长在 [wizard.json](examples/oasis/wizard.json)。进入 docs/examples/oasis，选中三个 JSON 压缩为 oasis.zip，或运行 `zip -X oasis.zip mod.json map.json wizard.json`。

安装 Node.js 22 或更新版本。在仓库根目录运行以下命令，无需启动游戏。使用源码仓库时，先运行 `npm ci` 和 `npm run build:all`，将 `src/mod-manifest.ts` 与 `src/ui/mod-manager.ts` 等源码构建为网页脚本。

```sh
node docs/check-mod.cjs docs/examples/theme/mod.json docs/examples/oasis/oasis.zip
```

应显示两个包及 accent 覆盖关系。校验自己的单包可运行 `node docs/check-mod.cjs 路径/mod.json`，有前置包时一并传入。校验失败会显示原因并以非零状态退出。游戏中需分别导入青玉 JSON 和绿洲 ZIP，启用两者再保存。

### 同时验证地理与三维规则

把[沃野水乡](examples/riverlands/mod.json)、[地形景观 · 青岚](examples/scene-landscape/mod.json)和[奇观模型 · 日轮陵](examples/scene-wonders/mod.json)放在同一播放集。三包可直接导入各自的 JSON。也可先在仓库根目录核对组合。

```sh
node docs/check-mod.cjs docs/examples/riverlands/mod.json docs/examples/scene-landscape/mod.json docs/examples/scene-wonders/mod.json
```

1. 依次导入、加入播放集并保存组合。新建世界时确认应用，记录种子与向导选项。沃野水乡将地下水补给输入调到 160%，最终水量仍受地形等因素影响。
2. 进入地图后点「3D」。青岚将地表底色设为 `#B9C498`，起伏设为 116%。日轮陵只替换已有的 `tomb-pyramid`，世界没有对应奇观时看不到金顶和双碑。
3. 从地图进入「编辑世界」，切换步骤后返回地图。停用三包、保存组合，重新打开原世界检查三维效果仍在。再用相同种子和向导选项另建原版世界，比较地理和外观。

## 5. 制作第一个代码包（Schema 3）

这份练习只在外壳页面的根元素上写入测试标记，不修改世界。与前面独立进行。建议在专用浏览器配置中使用本地开发版。

在仓库根目录准备 `signal/mod.json`，内容如下。

```json
{
  "schema": 3,
  "apiVersion": "3.0.0",
  "id": "demo.signal",
  "name": "入口标记测试",
  "description": "给首页添加测试标记。启用并点「保存并启动」后，在浏览器控制台检查。详见包内 add/README.md。",
  "version": "1.0.3",
  "gameVersions": [
    "1.8.0"
  ],
  "add": [
    "signal.js",
    "README.md"
  ],
  "entries": [
    {
      "context": "shell",
      "path": "signal.js"
    }
  ]
}
```

创建 `signal/add/README.md`，写入以下内容。清单里只把它列入 `add`。

```text
# 入口标记测试 1.0.3
给首页添加一个测试标记，不改变世界。适用于 1.8.0 构建，无前置。
导入 ZIP，启用本包并点「保存并启动」。无需新建世界。
在浏览器顶层页面控制台输入 document.documentElement.dataset.planetSignal，应得到 "ready"。
保存进度并点「返回原版」，再次检查应得到 undefined。
```

创建 `signal/add/signal.js`。入口在页面早期加载，示例只访问已经存在的根元素。

```js
document.documentElement.dataset.planetSignal = 'ready';
```

在仓库根目录使用 Node.js 24，先执行 `npm ci` 和 `npm run build:all`。完整运行游戏时还应构建 WASM。打包和检查用以下命令。

```sh
node docs/check-mod.cjs pack signal signal-1.0.3.zip
node docs/check-mod.cjs validate signal-1.0.3.zip
node docs/check-mod.cjs conflicts signal-1.0.3.zip
```

1. 通过本机启动器或 HTTPS 从首页进入「模组管理」，点「导入 JSON / ZIP」选择 `signal-1.0.3.zip`。用「代码与资源」筛选找到「入口标记测试」，点「加入」将其加入当前播放集并启用。
2. 点「启动前检查」，核对加载顺序、包 ID、`shell` 入口和新增文件。如果只启用此包，可比较页面的组合摘要和 CLI 输出的 `codeKey`。检查过程不会执行示例脚本。
3. 先尝试「仅保存」。首次保存代码包时，如提示下载升级备份，请等待文件落盘，再次点击保存并确认。重新打开模组管理，选择「保存并启动」，核对本次运行的包身份和权限。
4. 在浏览器开发者工具选顶层页面，运行 `document.documentElement.dataset.planetSignal`，预期得到 `"ready"`。点「返回原版」后同一表达式应得到 `undefined`。请先保存游戏进度。
5. 回到管理器，禁用或卸载练习包并保存。卸载前核对受影响的组合和世界。若只想清空当前草稿，使用「清空」。

**反例练习**　在源目录额外加入未声明的 `add/spare.js`，打包到新的输出名，预期报告未声明文件。删除测试文件后再继续。打包器不会覆盖已有 ZIP。改变正式包内容后请提升版本号，并保留旧世界仍需要的包。更多恢复方法见[玩家指南](mod管理器使用指南.md)。
