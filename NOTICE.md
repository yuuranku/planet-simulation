# 项目署名要求

本项目名称为“星球推演 · 世界生成器”。源码地址为：

https://github.com/yuuranku/planet-simulation

本项目源码使用 [PolyForm Noncommercial License 1.0.0](LICENSE)。项目允许协议范围内的非商业使用、研究、修改和分发。商业用途需要获得版权所有者的单独书面授权。

任何基于本项目源码制作并公开发布的软件、网站、视频、文章、教程、演示或其他宣传材料，应在明显位置注明项目名称和源码地址，例如：

```text
本项目基于“星球推演 · 世界生成器”开发。
源码地址：https://github.com/yuuranku/planet-simulation
```

公开分发源码或衍生版本时，必须保留 `LICENSE`、本文件、原有版权声明和第三方资源许可证。第三方字体、纹理、图片、代码和依赖仍然受各自许可证约束。

## 第三方代码与依赖说明

- **桌面窗口版（`planet-app`，使用 `-tags window` 构建）**：使用 [Wails v2](https://github.com/wailsapp/wails)（MIT License）封装系统原生 WebView（Windows WebView2 / macOS WKWebView / Linux WebKitGTK），并经由 `go.mod` 引入其配套第三方 Go 依赖（包括 `github.com/wailsapp/go-webview2`、`github.com/go-ole/go-ole`、`github.com/godbus/dbus/v5`、`golang.org/x/*` 等，均受各自开源许可证约束，完整清单见根目录 `go.mod`）。
- **默认无窗口版（`planet-server`，无 `window` 标签构建）**：仅编译 Go 标准库代码，不链接上述窗口运行时库。
