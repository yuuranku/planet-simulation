package main

import (
	"encoding/json"
	"fmt"
	"html"
	"path/filepath"
	"strings"
)

// parseWindowFlags 容错解析窗口版命令行参数（仅识别 -site / -data-dir，
// 兼容单/双短横线与 = 赋值，安全忽略操作系统注入的未知参数如 macOS -psn_*）。
func parseWindowFlags(args []string) (siteDir string, dataDir string) {
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--" {
			break
		}
		if !strings.HasPrefix(a, "-") || a == "-" {
			continue
		}
		name := strings.TrimPrefix(strings.TrimPrefix(a, "-"), "-")
		val := ""
		hasEq := false
		if eq := strings.IndexByte(name, '='); eq >= 0 {
			val = name[eq+1:]
			name = name[:eq]
			hasEq = true
		}
		switch name {
		case "site":
			if hasEq {
				siteDir = val
			} else if i+1 < len(args) {
				i++
				siteDir = args[i]
			}
		case "data-dir":
			if hasEq {
				dataDir = val
			} else if i+1 < len(args) {
				i++
				dataDir = args[i]
			}
		}
	}
	return siteDir, dataDir
}

// windowSingleInstanceID 生成跨平台单实例锁标识（Windows Mutex / macOS lockfile / Linux D-Bus）。
// 按版本号区分，确保同版本双击复用并唤起既有窗口，同时避免旧版窗口拦截新版本的启动提示。
func windowSingleInstanceID(version string) string {
	clean := strings.Map(func(r rune) rune {
		if (r >= '0' && r <= '9') || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || r == '.' || r == '-' {
			return r
		}
		return '-'
	}, strings.TrimSpace(version))
	clean = strings.Trim(clean, ".-")
	if clean == "" {
		clean = "dev"
	}
	return "cn.planet.world.planet-app-" + clean
}

// 默认窗口保留原锁和固定 WebView2 数据目录。明确指定存档时按目录隔离，
// 避免同版本的另一个窗口吞掉启动参数或共用模组库和本地设置。
func windowIdentity(version, dataDirFlag string) (lockID, webviewDir string) {
	suffix := ""
	if dir, _ := explicitSaveDirectory(dataDirFlag); dir != "" {
		suffix = "-" + directoryFingerprint(dir)
	}
	lockID = windowSingleInstanceID(version) + suffix
	appDir, err := payloadAppDir()
	if err != nil || appDir == "" {
		return lockID, ""
	}
	return lockID, filepath.Join(appDir, "webview2"+suffix)
}

// renderWindowBootstrapHTML 渲染窗口引导跳转页或启动失败提示页，所有动态内容均做安全转义。
func renderWindowBootstrapHTML(targetURL string, startErr error) string {
	if targetURL == "" {
		text := "启动失败。"
		if startErr != nil && strings.TrimSpace(startErr.Error()) != "" {
			text = startErr.Error()
		}
		return fmt.Sprintf(
			"<!doctype html><html><head><meta charset=\"utf-8\"><title>星球推演启动失败</title></head>"+
				"<body style=\"font-family:sans-serif;padding:24px;line-height:1.6\">"+
				"<h2>星球推演启动失败</h2><p>%s</p></body></html>",
			html.EscapeString(text),
		)
	}
	jsURL, err := json.Marshal(targetURL)
	if err != nil {
		jsURL = []byte(`""`)
	}
	return fmt.Sprintf(
		"<!doctype html><html><head><meta charset=\"utf-8\">"+
			"<meta http-equiv=\"refresh\" content=\"0;url=%s\">"+
			"<script>location.replace(%s)</script></head>"+
			"<body style=\"font-family:sans-serif;padding:24px\">正在打开星球推演…</body></html>",
		html.EscapeString(targetURL),
		string(jsURL),
	)
}
