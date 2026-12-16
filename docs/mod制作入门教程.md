# Mod 制作教程 · 从零制作配色包

[制作规范与发布手册](mod规范与发布手册.md) · PR #11 / Schema 1

准备一个文本编辑器，文件按 UTF-8 保存。先做单文件版本，再扩充为多文件 ZIP。

## 1. 创建 mod.json

以下示例适用于带有原生模组管理器的 1.7.0.5 开发版。

```json
{
  "schema": 1,
  "id": "demo.indigo",
  "name": "靛蓝地图",
  "version": "1.0.0",
  "gameVersions": ["1.7.0.5"],
  "rules": {
    "titleColor": "#95B5FF",
    "statsColor": "#C0D7F8"
  }
}
```

检查文件扩展名，避免保存成 mod.json.txt。按[玩家指南](mod管理器使用指南.md)导入并启用，用新世界确认标题色生效。若已启用青玉示例，先将其禁用，两个包都设置了标题色。

## 2. 增加地图资源

把 mod.json 的 version 改为 1.1.0。在同一目录新建 map.json，内容直接写字段，无需再包一层 rules。

```json
{
  "roadColor": "#486890",
  "townTint": "#B6CDEF",
  "preset.day": "20"
}
```

在这两个文件所在的文件夹打开 PowerShell，运行以下命令。

```powershell
Compress-Archive -LiteralPath mod.json,map.json -DestinationPath indigo-1.1.0.zip
```

macOS / Linux 在同一目录运行 `zip -X indigo-1.1.0.zip mod.json map.json`。Windows 资源管理器中同时选中两个文件，右键压缩为 ZIP，避免选中外层目录。

打开 ZIP 检查第一层直接显示两个文件。也可以用普通 ZIP 工具选择“存储”或“Deflate”，不要加密、加注释或套文件夹。

## 3. 验收和分享

1. 导入 ZIP，禁用 1.0.0，再启用 1.1.0 并保存。
2. 新建世界，检查向导中的日长预设，仍可手动更改。打开陆路图层和城镇查看配色。
3. 关闭并重开世界，确认效果保留。另建原版世界确认没有串用。
4. 发布时使用自己的 ID，更新时保持 ID 不变并递增版本。只列入实际验证过的游戏版本。

扩展字段、包大小限制和依赖写法见 [Mod API 开发文档](mod接口与字段速查.md)。

## 4. 验证多文件示例

[绿洲扩展](examples/oasis/mod.json)依赖[青玉](examples/theme/mod.json)，覆盖强调色。道路、图标和城镇配色在 [map.json](examples/oasis/map.json)，日长在 [wizard.json](examples/oasis/wizard.json)。进入 docs/examples/oasis，选中三个 JSON 压缩为 oasis.zip，或运行 `zip -X oasis.zip mod.json map.json wizard.json`。

安装 Node.js 22 或更新版本。在仓库根目录运行以下命令，无需启动游戏。使用源码仓库时，先运行 `npm ci` 和 `npm run build:all`，将 `src/mod-manifest.ts` 与 `src/ui/mod-manager.ts` 等源码构建为网页脚本。

```sh
node docs/check-mod.cjs docs/examples/theme/mod.json docs/examples/oasis/oasis.zip
```

应显示两个包及 accent 覆盖关系。校验自己的单包可运行 `node docs/check-mod.cjs 路径/mod.json`，有前置包时一并传入。校验失败会显示原因并以非零状态退出。游戏中需分别导入青玉 JSON 和绿洲 ZIP，启用两者再保存。
