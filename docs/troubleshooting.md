# 故障排查

## 页面无法打开

1. 确认命令从仓库根目录执行。
2. 使用 `python windows/server.py --no-browser` 启动服务。
3. 确认访问 `http://127.0.0.1:18971/`。
4. 检查端口是否被其他程序占用。
5. 检查 `site/index.html` 是否存在。
6. 查看浏览器开发者工具中的网络和控制台错误。

## 页面空白或脚本加载失败

- 确认使用 HTTP 本地服务，没有直接双击 HTML 文件。
- 检查浏览器网络面板中是否有 404。
- 检查 `site/engine/` 下的脚本、样式和资源文件是否完整。
- 清理浏览器缓存后重新打开页面。
- 如果刚重新生成 bundle，确认输出路径是 `site/engine/globe/globe-bundle.js` 或 `site/engine/app/world-package.js`。

## Worker 或 WASM 加载失败

- 检查 Worker 文件路径和页面 URL 的相对关系。
- 检查 `site/engine/app/terrain-analysis.wasm` 是否存在且非空。
- 检查服务器是否将 `.wasm` 返回为 `application/wasm`。
- 检查浏览器控制台是否报告跨域、路径或 MIME 类型错误。
- Rust 源码变更后在仓库根目录执行 `npm run build:wasm` 重新生成并验证可加载（产物不入库，不要提交 `.wasm` 文件；发布包在打包时统一构建）。

## npm 构建失败

执行

```powershell
npm ci
npm run build:globe
npm run build:world-package
```

如果出现 `esbuild is not recognized`，说明依赖没有安装或 `node_modules` 不完整。删除本地 `node_modules` 后重新执行 `npm ci`。不要提交 `node_modules`。

## 测试失败

执行

```powershell
node --test tests/*.test.cjs
```

先记录完整错误和提交号，再与 [<code>docs/test-baseline.md</code>](test-baseline.md) 对照。基线中已经存在的失败应在 Pull Request 中明确说明。新增失败需要标记具体测试、复现条件和影响范围。

## 存档导入失败

- 确认文件是项目支持的 ZIP 存档。
- 确认文件没有被截断或二次压缩。
- 检查浏览器控制台中的导入错误。
- 记录存档规则版本和应用版本。
- 使用当前版本重新导出一份 ZIP，确认问题是否只存在于旧存档。
- 涉及用户重要数据时，保留原文件副本，不要在原文件上反复覆盖。

## WebGL 或三维地球失败

- 确认浏览器启用了硬件加速。
- 检查浏览器是否支持 WebGL。
- 检查 `site/engine/globe/celestial/` 下纹理和 `manifest.json` 是否完整。
- 检查浏览器控制台中的纹理加载、显存或 WebGL 错误。
- 在另一台支持 WebGL 的设备上复现，以区分设备问题和项目问题。

## Android 构建失败

- 确认 JDK 17、Android SDK Platform 35 和 Build Tools 35 已安装。
- 确认 Gradle 版本为项目要求的 8.9。
- 从 `android/` 目录执行 `gradle assembleDebug`。
- 检查 `site/index.html` 是否存在。
- 检查构建生成目录中的 `assets/site/` 是否包含网页文件。
- 不要把签名密钥、密码或本地 SDK 路径写入仓库。

## 报告问题时应提供的信息

- 项目版本和提交号
- 操作系统、浏览器或 Android 设备
- 完整复现步骤
- 预期结果和实际结果
- 控制台、终端或 Logcat 日志
- 相关截图或脱敏后的测试存档
- 是否能稳定复现
