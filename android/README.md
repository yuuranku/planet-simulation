# 安卓构建

安卓应用使用仓库根目录的 `site/` 作为共享网页源码。构建时 Gradle 将其复制到 APK 的 `assets/site/`，并在应用入口插入系统下载桥接脚本。

应用**固定默认双向感应横屏**（`AndroidManifest.xml` 声明 `android:screenOrientation="sensorLandscape"`，并在 `MainActivity.onCreate` 中同步请求 `SCREEN_ORIENTATION_SENSOR_LANDSCAPE`，`npm run verify:package` 自动守门校验），启动即进入横屏并随设备左右翻转无缝切换正反横屏，不回退竖屏。旋转时通过 `configChanges` 保留当前 WebView 页面不重建，系统返回键先关闭网页内的面板。Android 15 的系统栏、刘海与输入法安全区由外层原生容器处理，导入与导出沿用系统文件选择器。

需要 JDK 17、Android SDK Platform 35、Android SDK Build Tools，以及 Gradle 8.9。Windows 下请将项目和 Android SDK 放在不含中文等非 ASCII 字符的路径中。首次构建需要联网下载 Android Gradle Plugin 8.7.3 和 AndroidX 依赖。可在 Android Studio 中打开本目录，安装提示的 SDK 组件并同步项目；也可以使用已安装的 Gradle。在仓库根目录先完整构建网页运行产物（生成产物不入库，干净检出直接打 APK 会缺核心 JS 与 WASM）：

```powershell
npm ci
npm run build:all
npm run build:wasm
```

其中 `build:wasm` 需要 Rust 的 `wasm32-unknown-unknown` 目标（`rustup target add wasm32-unknown-unknown`）。然后在本目录运行：

```powershell
gradle assembleDebug
```

`copySite` 任务打包前会检查 `site/` 关键文件（首页、worker、polity、globe bundle、world-package、WASM）齐全且非空，缺失直接失败。世界导出走源码统一的下载桥接（`download()` 建 blob 链接 → `/native-download.js` 拦截 → `AndroidDownload` → 系统保存选择器）：保存完成弹「文件已保存」，在选择器取消弹「已取消保存文件」。

调试 APK 位于 `build/outputs/apk/debug/`。项目的包名为 `cn.planet.world.offline`，最低支持 Android 8.0（API 26）。本版为 1.7.11，versionCode 为 1071100，首页右上角的「摄像头条」开关可在挖孔一侧留出黑边。默认关闭，应用会记住上次的选择。调试构建使用本机调试密钥签名。覆盖安装需要与现有应用使用相同的包名和签名。

正式发布需要使用原发布密钥签名。密钥和密码必须保存在仓库外，切勿提交；必须先妥善备份原密钥，否则新的 APK 无法覆盖此前发布的版本。此项目没有内置发布签名配置；未签名的 release APK 可通过 `gradle assembleRelease` 构建，再使用 Android SDK 的 `zipalign` 和 `apksigner` 签名及验证。更新已有安装时还需提高 `versionCode`。
