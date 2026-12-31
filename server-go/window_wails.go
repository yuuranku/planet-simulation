//go:build window

package main

// 桌面窗口形态（planet-app，docs/packaging.md §7.1）：同一二进制、同一进程里起服务并开窗口。
// 只在 -tags "window payload production"（Linux 再加 webkit2_41）构建时编译进来；
// 默认构建走 window_none.go 的占位，headless 交叉编译完全不受窗口库影响。
//
// 窗口先加载本文件给出的引导页，再立刻跳到真实的 127.0.0.1 服务地址：
// 世界存档通过本机原生接口（/__planet_data__/）与浏览器版互通，WebView 内的模组库与设置
// 由固定用户数据目录持久化；同版本重复双击通过单实例锁直接唤起已有窗口，关窗即收掉本进程的服务。

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"runtime"
	"sync"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

const windowBuild = true

func runWindow() int {
	siteFlag, dataDirFlag := parseWindowFlags(os.Args[1:])
	lockID, webviewDir := windowIdentity(AppVersion, dataDirFlag)

	var (
		svcMu     sync.Mutex
		svcInited bool
		svcClosed bool
		svc       *service
		startErr  error
	)

	// 延迟到通过 SingleInstanceLock 检查后、WebView 首次请求引导页时启动服务，
	// 避免第二实例重复探测端口、触发解压或短暂占用锁。
	ensureService := func() (*service, error) {
		svcMu.Lock()
		defer svcMu.Unlock()
		if svcClosed {
			return nil, errors.New("窗口正在关闭")
		}
		if svcInited {
			return svc, startErr
		}
		svcInited = true
		svc, startErr = startService(siteFlag, dataDirFlag, true)
		if startErr != nil {
			fmt.Println(startErr.Error())
			return nil, startErr
		}
		if svc != nil && !svc.reused {
			go func(s *service) {
				if err := s.srv.Serve(s.listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
					fmt.Fprintf(os.Stderr, "本机服务启动失败，%v\n", err)
				}
			}(svc)
		}
		return svc, nil
	}

	closeService := func() {
		svcMu.Lock()
		svcClosed = true
		s := svc
		svc = nil
		svcMu.Unlock()
		if s != nil {
			s.close()
		}
	}

	var (
		ctxMu  sync.Mutex
		appCtx context.Context
	)

	bootstrap := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" && r.URL.Path != "/index.html" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		curSvc, err := ensureService()
		targetURL := ""
		if curSvc != nil {
			targetURL = curSvc.url
		}
		_, _ = w.Write([]byte(renderWindowBootstrapHTML(targetURL, err)))
	})

	title := "星球推演"
	if AppVersion != "" && AppVersion != "dev" {
		title = fmt.Sprintf("星球推演 %s", AppVersion)
	}

	uninstallFocusGuard := installWindowFocusGuard()
	defer uninstallFocusGuard()

	err := wails.Run(&options.App{
		Title:  title,
		Width:  1280,
		Height: 820,
		AssetServer: &assetserver.Options{
			Handler: bootstrap,
		},
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId: lockID,
			OnSecondInstanceLaunch: func(_ options.SecondInstanceData) {
				ctxMu.Lock()
				ctx := appCtx
				ctxMu.Unlock()
				if ctx != nil {
					if runtime.GOOS == "linux" || wailsruntime.WindowIsMinimised(ctx) {
						wailsruntime.WindowUnminimise(ctx)
					}
					wailsruntime.WindowShow(ctx)
				}
			},
		},
		OnStartup: func(ctx context.Context) {
			ctxMu.Lock()
			appCtx = ctx
			ctxMu.Unlock()
		},
		OnShutdown: func(_ context.Context) {
			closeService()
		},
		BackgroundColour: &options.RGBA{R: 255, G: 255, B: 255, A: 255},
		Windows: &windows.Options{
			WebviewUserDataPath: webviewDir,
			Messages: &windows.Messages{
				InstallationRequired: "星球推演窗口版需要 Microsoft Edge WebView2 运行时。点击“确定”可联网下载并安装；若当前处于离线环境，请先手动安装 WebView2 Evergreen Runtime，或改用单文件浏览器版（planet-server）。",
				UpdateRequired:       "当前系统的 Microsoft Edge WebView2 运行时版本过低。点击“确定”可联网下载并更新，或改用单文件浏览器版（planet-server）。",
				MissingRequirements:  "缺少系统组件",
				Webview2NotInstalled: "未安装 Microsoft Edge WebView2 运行时",
				Error:                "星球推演窗口启动错误",
				FailedToInstall:      "WebView2 运行时未能完成安装。请在联网后重试、手动安装 WebView2 Evergreen Runtime，或改用单文件浏览器版（planet-server）。",
				DownloadPage:         "星球推演窗口版需要 Microsoft Edge WebView2 运行时。点击“确定”打开下载页面。最低版本要求：",
				PressOKToInstall:     "点击“确定”开始安装。",
				ContactAdmin:         "缺少运行所需的 Microsoft Edge WebView2 运行时组件，请联系管理员安装后重试。",
				InvalidFixedWebview2: "指定的 WebView2 运行时目录无效或版本过低，请检查后重试。",
				WebView2ProcessCrash: "WebView2 渲染进程意外退出，请重新启动星球推演。你的本机存档目录不受影响。",
			},
		},
		Linux: &linux.Options{
			WebviewGpuPolicy: linux.WebviewGpuPolicyOnDemand,
			ProgramName:      "planet-simulation",
			Messages: &linux.Messages{
				WebKit2GTKMinRequired: "星球推演窗口版需要至少安装 WebKit2GTK %s 运行时组件。",
			},
		},
	})
	closeService()
	if err != nil {
		fmt.Fprintln(os.Stderr, "window:", err)
		return 1
	}
	return 0
}
