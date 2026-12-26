// 星球推演桌面服务器：windows/server.py 的跨平台等价实现。
//
// 与 Python 版逐项对齐的行为:
//   - 只监听 127.0.0.1，默认端口 18971，被占用时按顺序尝试后续 24 个端口，
//     优先使用「本机端口.txt」里记录的上次端口（浏览器按端口分开保存世界与资料库）；
//   - 端口被占时先探身份接口与首页内容，确认是同版本实例才复用并退出（防重复启动）；
//   - 带版本查询参数（?v= / ?build=）的非 HTML 资源长期强缓存，其余每次校验；
//   - .wasm 等类型按与 Python 版一致的映射返回。
//
// 构建产物是一个独立可执行文件，三种形态：
//   - 完整包/开发：exe 放在 site/ 文件夹旁（或以 -site 指定、或在仓库根目录运行）；
//   - 单文件（-tags payload 构建，docs/packaging.md §5）：payload 内嵌进 exe，
//     启动时按版本比对自解压到用户目录后服务，免手动解压；
//   - 窗口版（再加 -tags window production，Linux 加 webkit2_41，§7.1）：同一进程内
//     起上述服务并开系统 WebView 窗口跳到服务地址，不再拉系统浏览器。
//
// 均无需预装 Python/Node。
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// 发布工作流通过 -X main.AppVersion / -X main.Build 注入。
var (
	AppVersion = "dev"
	Build      = "dev"
)

const (
	DefaultPort  = 18971
	PortRange    = 25
	PortFileName = "本机端口.txt"
	IdentityPath = "/__planet_atlas_build__"
)

var mimeOverrides = map[string]string{
	".js":   "text/javascript",
	".mjs":  "text/javascript",
	".css":  "text/css",
	".webp": "image/webp",
	".wasm": "application/wasm",
}

func exeDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return filepath.Dir(exe)
}

func findSite(flagSite string) (string, error) {
	candidates := []string{}
	if flagSite != "" {
		candidates = append(candidates, flagSite)
	}
	if env := os.Getenv("PLANET_SITE"); env != "" {
		candidates = append(candidates, env)
	}
	ed := exeDir()
	cwd, _ := os.Getwd()
	candidates = append(candidates,
		filepath.Join(ed, "site"),
		filepath.Join(cwd, "site"),
		filepath.Join(ed, "..", "site"),
		filepath.Join(cwd, "..", "site"),
	)
	for _, c := range candidates {
		if st, err := os.Stat(filepath.Join(c, "index.html")); err == nil && !st.IsDir() {
			abs, err := filepath.Abs(c)
			if err == nil {
				return abs, nil
			}
			return c, nil
		}
	}
	return "", errors.New("未找到网页文件。请完整解压压缩包，不要移动或删除其中的文件。")
}

type handler struct {
	site           string
	build          []byte
	handler        http.Handler
	dataDir        string
	defaultDataDir string
	configPath     string
	lockReason     string
	dataMu         sync.RWMutex
	importMu       sync.Mutex
	saveLock       *os.File
}

func claimSaveDirectory(dir string) (*os.File, error) {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}
	return openSaveLock(filepath.Join(dir, ".planet-save.lock"))
}

func (h *handler) releaseSaveDirectory() {
	h.dataMu.Lock()
	defer h.dataMu.Unlock()
	if h.saveLock != nil {
		h.saveLock.Close()
		h.saveLock = nil
	}
}

type cacheControlWriter struct {
	http.ResponseWriter
	allowImmutable bool
	mimeOverride   string
	wroteHeader    bool
}

func (w *cacheControlWriter) WriteHeader(code int) {
	if !w.wroteHeader {
		w.wroteHeader = true
		if w.allowImmutable && (code == http.StatusOK || code == http.StatusNotModified) {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if w.mimeOverride != "" && (code == http.StatusOK || (code == http.StatusPartialContent && !strings.HasPrefix(strings.ToLower(w.Header().Get("Content-Type")), "multipart/"))) {
			w.Header().Set("Content-Type", w.mimeOverride)
		}
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *cacheControlWriter) Write(p []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(p)
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, worldDataPrefix) {
		h.serveWorldData(w, r)
		return
	}
	if r.URL.Path == IdentityPath {
		w.Header().Set("Content-Type", "text/plain")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Content-Length", strconv.Itoa(len(h.build)))
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write(h.build)
		}
		return
	}
	allowImmutable := false
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		qv := r.URL.Query()
		lowerPath := strings.ToLower(r.URL.Path)
		if (qv.Has("v") || qv.Has("build")) && !strings.HasSuffix(lowerPath, ".html") && !strings.HasSuffix(lowerPath, "/") {
			allowImmutable = true
		}
	}
	ct := mimeOverrides[strings.ToLower(filepath.Ext(r.URL.Path))]
	cw := &cacheControlWriter{ResponseWriter: w, allowImmutable: allowImmutable, mimeOverride: ct}
	h.handler.ServeHTTP(cw, r)
}

// Windows bind returns Winsock error numbers, not the POSIX aliases.
func isPortUnavailable(err error) bool {
	if errors.Is(err, syscall.EADDRINUSE) || errors.Is(err, syscall.EACCES) {
		return true
	}
	if runtime.GOOS == "windows" {
		const wsaAccessDenied = syscall.Errno(10013)
		const wsaAddrInUse = syscall.Errno(10048)
		return errors.Is(err, wsaAccessDenied) || errors.Is(err, wsaAddrInUse)
	}
	return false
}

// startLocal 按与 Python 版相同的顺序试端口；已在运行时返回 (port, nil, nil)。
func startLocal(site string, portFile string, build []byte, wantSha string) (int, net.Listener, error) {
	entry, err := os.ReadFile(filepath.Join(site, "index.html"))
	if err != nil {
		return 0, nil, err
	}
	preferred := DefaultPort
	if data, err := os.ReadFile(portFile); err == nil {
		if v, err := strconv.Atoi(strings.TrimSpace(string(data))); err == nil {
			preferred = v
		}
	}
	ports := make([]int, 0, PortRange)
	for p := DefaultPort; p < DefaultPort+PortRange; p++ {
		ports = append(ports, p)
	}
	for i, p := range ports {
		if p == preferred && i != 0 {
			copy(ports[1:i+1], ports[:i])
			ports[0] = p
			break
		}
	}

	client := &http.Client{
		Timeout:   350 * time.Millisecond,
		Transport: &http.Transport{Proxy: nil},
	}
	for _, port := range ports {
		addr := net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
		ln, err := net.Listen("tcp", addr)
		if err == nil {
			return port, ln, nil
		}
		if !isPortUnavailable(err) {
			return 0, nil, err
		}
		// 端口被占：探一下是不是同版本实例已经在跑。
		if sameInstance(client, port, build, entry, wantSha) {
			return port, nil, nil
		}
	}
	return 0, nil, errors.New("预留的本机端口都在使用中")
}

// wantSha 非空（单文件渠道）时，运行实例的 manifest 内容哈希必须与内嵌一致才算同版实例；
// 同版本重新打包只改了引擎资源时不会误开旧页面。开发/ZIP 模式 wantSha 为空，保持原行为。
func sameInstance(client *http.Client, port int, build, entry []byte, wantSha string) bool {
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	resp, err := client.Get(base + IdentityPath)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	got, err := io.ReadAll(io.LimitReader(resp.Body, int64(len(build))+1))
	if err != nil || string(got) != string(build) {
		return false
	}
	resp2, err := client.Get(base + "/index.html")
	if err != nil {
		return false
	}
	defer resp2.Body.Close()
	head, err := io.ReadAll(io.LimitReader(resp2.Body, int64(len(entry))+1))
	if err != nil || string(head) != string(entry) {
		return false
	}
	if wantSha != "" {
		resp3, err := client.Get(base + "/manifest.json")
		if err != nil {
			return false
		}
		data, rerr := io.ReadAll(io.LimitReader(resp3.Body, 8192))
		resp3.Body.Close()
		if rerr != nil || resp3.StatusCode != http.StatusOK {
			return false
		}
		m, perr := parseManifest(data)
		if perr != nil || m.PayloadSha256 != wantSha {
			return false
		}
	}
	return true
}

func openBrowser(url string) bool {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		return false
	}
	go func() { _ = cmd.Wait() }()
	return true
}

// service 是 startService 的产物：已选好端口、建好处理器的本机服务。
// reused 时 srv/handler 为 nil，url 指向已运行的同版本实例。
type service struct {
	url      string
	listener net.Listener
	srv      *http.Server
	handler  *handler
	reused   bool
}

func (s *service) close() {
	if s == nil {
		return
	}
	if s.srv != nil {
		_ = s.srv.Close()
	}
	if s.handler != nil {
		s.handler.releaseSaveDirectory()
	}
}

// startService 解析站点与数据目录、选端口并建好服务（不阻塞、不调用 Serve）。
// 两种形态共用：无标签构建是 planet-server（main 里 Serve 并按 noBrowser 开浏览器）；
// window 标签构建是 planet-app（同一进程内Serve 并开窗口跳到这里，见 window_*.go）。
// 报错字符串与旧入口打印逐字一致，由调用方决定打印或呈现方式。
func startService(siteFlag string, dataDirFlag string, noBrowser bool) (*service, error) {
	// 单文件渠道（docs/packaging.md §5）：无显式 -site 时先走自解压；
	// 命中已运行的同版本实例直接复用；失败回退旧查找不阻断启动。
	explicitSite := siteFlag != "" || os.Getenv("PLANET_SITE") != ""
	site := ""
	payloadSha := ""
	portFile := filepath.Join(exeDir(), PortFileName)
	if !explicitSite && hasEmbeddedPayload() {
		res, rerr := resolveEmbedded()
		if rerr != nil {
			fmt.Printf("自解压 payload 失败，回退到旧查找：%v\n", rerr)
		} else if res.runningPort > 0 {
			ver := AppVersion
			if res.runningVersion != "" && res.runningVersion != AppVersion {
				ver = "更新版本 " + res.runningVersion
			} else if res.runningBuild != "" && res.runningBuild != Build {
				// 已有更新版本在运行：打开它的页面，本进程不解压、不覆盖、不另起服务。
				ver = "更新版本（构建 " + res.runningBuild + "）"
			}
			urlVer := AppVersion
			if res.runningVersion != "" {
				urlVer = res.runningVersion
			}
			url := fmt.Sprintf("http://127.0.0.1:%d/?v=%s", res.runningPort, urlVer)
			fmt.Printf("星球推演 %s 已启动。\n%s\n", ver, url)
			if !noBrowser && !openBrowser(url) {
				fmt.Println("请在浏览器中打开上面的地址。")
			}
			return &service{url: url, reused: true}, nil
		} else {
			site = res.siteDir
			payloadSha = res.payloadSha256
			portFile = filepath.Join(res.stateDir, PortFileName)
		}
	}
	if site == "" {
		var err error
		site, err = findSite(siteFlag)
		if err != nil {
			return nil, err
		}
	}
	build := []byte(Build)

	port, listener, err := startLocal(site, portFile, build, payloadSha)
	if err != nil {
		return nil, fmt.Errorf("本机服务启动失败，%v", err)
	}

	// One writer per directory across browser origins. Claim before recording a port or opening a page.
	var dataCfg worldDataResolution
	var saveLock *os.File
	if listener != nil {
		dataCfg, err = resolveWorldDataConfig(dataDirFlag)
		if err != nil {
			fmt.Printf("本机数据目录不可用（页面将回退浏览器存储）：%v\n", err)
			dataCfg.dataDir = ""
		} else if dataCfg.dataDir != "" {
			saveLock, err = claimSaveDirectory(dataCfg.dataDir)
			if err != nil {
				listener.Close()
				return nil, fmt.Errorf("存档目录正在使用或不可写，请使用已打开的启动器或选择其他目录：%s (%v)", dataCfg.dataDir, err)
			}
			fmt.Printf("存档目录：%s\n", dataCfg.dataDir)
		}
	}

	// 与 Python 版一致：端口不是默认端口、或端口记录文件已存在时回写。
	if _, serr := os.Stat(portFile); port != DefaultPort || serr == nil {
		if werr := os.WriteFile(portFile, []byte(strconv.Itoa(port)), 0o644); werr != nil {
			fmt.Println("本目录不可写，本次使用的端口无法保存。")
		}
	}

	url := fmt.Sprintf("http://127.0.0.1:%d/?v=%s", port, AppVersion)
	fmt.Printf("星球推演 %s 已启动。\n", AppVersion)
	fmt.Println(url)
	if port != DefaultPort {
		fmt.Printf("正在使用备用端口 %d。浏览器按端口分开保存世界和资料库。切回原端口的方法见使用说明。\n", port)
	}
	if !noBrowser {
		if !openBrowser(url) {
			fmt.Println("请在浏览器中打开上面的地址。")
		}
	}
	if listener == nil {
		// 已有同版本实例在运行，复用它（与 Python 版一致）。
		return &service{url: url, reused: true}, nil
	}

	h := &handler{
		saveLock:       saveLock,
		site:           site,
		build:          build,
		handler:        http.FileServer(http.Dir(site)),
		dataDir:        dataCfg.dataDir,
		defaultDataDir: dataCfg.defaultDir,
		configPath:     dataCfg.configPath,
		lockReason:     dataCfg.lockReason,
	}
	srv := &http.Server{
		Handler:           h,
		ReadHeaderTimeout: 10 * time.Second,
	}
	// 浏览器加载六十多个引擎脚本时复用长连接，Go 默认即支持 HTTP/1.1 keep-alive。
	return &service{url: url, listener: listener, srv: srv, handler: h}, nil
}

func main() {
	if windowBuild {
		os.Exit(runWindow())
	}
	siteFlag := flag.String("site", "", "site 目录路径（默认在 exe 旁或当前目录下查找）")
	dataDirFlag := flag.String("data-dir", "", "自定义本机存档目录路径（可选，优先于界面设置）")
	noBrowser := flag.Bool("no-browser", false, "不自动打开浏览器")
	flag.Parse()

	svc, err := startService(*siteFlag, *dataDirFlag, *noBrowser)
	if err != nil {
		fmt.Println(err.Error())
		os.Exit(1)
	}
	if svc.reused {
		// 已有同版本实例在运行，复用它并退出（与 Python 版一致）。
		return
	}
	defer svc.close()

	done := make(chan os.Signal, 1)
	signal.Notify(done, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-done
		_ = svc.srv.Close()
	}()
	fmt.Println("请保持此窗口打开，关闭窗口即可停止。")
	if err := svc.srv.Serve(svc.listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Printf("本机服务启动失败，%v\n", err)
		os.Exit(1)
	}
}
