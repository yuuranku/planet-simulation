//go:build window

package main

// 桌面窗口形态（planet-app，docs/packaging.md §7.1）：同一二进制、同一进程里起服务并开窗口。
// 只在 -tags "window payload production"（Linux 再加 webkit2_41）构建时编译进来；
// 默认构建走 window_none.go 的占位，headless 交叉编译完全不受窗口库影响。
//
// 窗口先加载本文件给出的引导页，再立刻跳到真实的 127.0.0.1 服务地址：
// 页面来源与浏览器版一致（协议+主机+端口），存档仓库互通；关窗即收掉本进程的服务。

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

const windowBuild = true

func runWindow() int {
	svc, startErr := startService("", "", true)
	if startErr != nil {
		fmt.Println(startErr.Error())
	}
	if svc != nil && !svc.reused {
		go func() {
			if err := svc.srv.Serve(svc.listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
				fmt.Printf("本机服务启动失败，%v\n", err)
			}
		}()
	}

	bootstrap := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" && r.URL.Path != "/index.html" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if svc == nil {
			text := "启动失败。"
			if startErr != nil {
				text = startErr.Error()
			}
			fmt.Fprintf(w, "<html><body style='font-family:sans-serif;padding:24px'><h2>星球推演启动失败</h2><p>%s</p></body></html>", text)
			return
		}
		fmt.Fprintf(w, "<html><head><meta http-equiv=\"refresh\" content=\"0;url=%s\">"+
			"<script>location.replace(%q)</script></head><body>正在打开星球推演…</body></html>", svc.url, svc.url)
	})

	title := "星球推演"
	if AppVersion != "" && AppVersion != "dev" {
		title = fmt.Sprintf("星球推演 %s", AppVersion)
	}
	err := wails.Run(&options.App{
		Title:  title,
		Width:  1280,
		Height: 820,
		AssetServer: &assetserver.Options{
			Handler: bootstrap,
		},
		OnStartup: func(_ context.Context) {},
		OnShutdown: func(_ context.Context) {
			if svc != nil {
				svc.close()
			}
		},
		BackgroundColour: &options.RGBA{R: 255, G: 255, B: 255, A: 1},
	})
	if svc != nil {
		svc.close()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "window:", err)
		return 1
	}
	return 0
}
