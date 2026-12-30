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
	"encoding/json"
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
	"sync/atomic"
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
	".html":  "text/html; charset=utf-8",
	".js":    "text/javascript",
	".mjs":   "text/javascript",
	".css":   "text/css",
	".json":  "application/json",
	".svg":   "image/svg+xml",
	".webp":  "image/webp",
	".jpg":   "image/jpeg",
	".png":   "image/png",
	".ttf":   "font/ttf",
	".woff2": "font/woff2",
	".wasm":  "application/wasm",
	".zip":   "application/zip",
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
	if flagSite == "" {
		flagSite = os.Getenv("PLANET_SITE")
	}
	candidates := []string{flagSite}
	if flagSite == "" {
		ed := exeDir()
		cwd, _ := os.Getwd()
		candidates = []string{
			filepath.Join(ed, "site"),
			filepath.Join(cwd, "site"),
			filepath.Join(ed, "..", "site"),
			filepath.Join(cwd, "..", "site"),
		}
	}
	for _, c := range candidates {
		if st, err := os.Stat(filepath.Join(c, "index.html")); err == nil && st.Mode().IsRegular() && st.Size() > 0 {
			return filepath.Abs(c)
		}
	}
	if flagSite != "" {
		return "", fmt.Errorf("指定的站点目录 %q 缺少可用的 index.html，请检查 -site 或 PLANET_SITE", flagSite)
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
	writeGate      sync.RWMutex
	importOnce     sync.Once
	importSlot     chan struct{}
	pickMu         sync.Mutex
	migrating      atomic.Bool
	deletedWorlds  map[string]time.Time
	saveLock       *os.File
}

// enterWrite 为所有写/删数据路由提供迁移屏障：迁移期间立即 503，非迁移期持有读门锁，
// 确保 handleLocationSet 获取 writeGate.Lock() 后所有在途流式写均已彻底结束，消除 TOCTOU 竞态。
func (h *handler) enterWrite(w http.ResponseWriter) bool {
	h.writeGate.RLock()
	if h.migrating.Load() {
		h.writeGate.RUnlock()
		http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
		return false
	}
	return true
}

func (h *handler) worldDeletedAtLocked(worldID string) (time.Time, bool) {
	if worldID == "" || len(h.deletedWorlds) == 0 {
		return time.Time{}, false
	}
	ts, ok := h.deletedWorlds[worldID]
	if !ok || time.Since(ts) > deletedWorldTombstoneTTL {
		return time.Time{}, false
	}
	return ts, true
}

const deletedWorldTombstoneTTL = 2 * time.Minute

func (h *handler) markWorldDeletedLocked(worldID string) {
	if worldID == "" {
		return
	}
	if h.deletedWorlds == nil {
		h.deletedWorlds = map[string]time.Time{}
	}
	now := time.Now()
	for id, ts := range h.deletedWorlds {
		if now.Sub(ts) > deletedWorldTombstoneTTL {
			delete(h.deletedWorlds, id)
		}
	}
	h.deletedWorlds[worldID] = now
}

func (h *handler) isWorldDeletedLocked(worldID string) bool {
	if worldID == "" || len(h.deletedWorlds) == 0 {
		return false
	}
	ts, ok := h.deletedWorlds[worldID]
	if !ok {
		return false
	}
	return time.Since(ts) <= deletedWorldTombstoneTTL
}

func (h *handler) clearDeletedWorldsFromStoreLocked(key string, raw []byte) {
	if len(h.deletedWorlds) == 0 {
		return
	}
	if key == "earth-world" {
		delete(h.deletedWorlds, "earth-personal")
		return
	}
	if key != "worlds" {
		return
	}
	var recs []worldRecordLite
	if err := json.Unmarshal(raw, &recs); err != nil {
		return
	}
	for _, rec := range recs {
		delete(h.deletedWorlds, worldIDForRecord(rec))
	}
}

func claimSaveDirectory(dir string) (*os.File, error) {
	if _, err := saveDirExists(dir); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}
	lockPath := filepath.Join(dir, ".planet-save.lock")
	if info, err := os.Lstat(lockPath); err == nil {
		if !info.Mode().IsRegular() || isSaveLink(info) || info.Size() != 0 {
			return nil, fmt.Errorf("存档锁文件异常：%s", lockPath)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	return openSaveLock(lockPath)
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
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *cacheControlWriter) Write(p []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(p)
}

// 保留 net/http 对大文件的流式复制优化，避免包装器迫使每次响应新分配复制缓冲。
func (w *cacheControlWriter) ReadFrom(src io.Reader) (int64, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	return io.Copy(w.ResponseWriter, src)
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !isLocalLoopbackHost(r.Host) {
		http.Error(w, "仅允许本机回环访问", http.StatusForbidden)
		return
	}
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
	// Allow the simulation worker to share bounded market batches with its children.
	w.Header().Set("Cross-Origin-Opener-Policy", "same-origin")
	w.Header().Set("Cross-Origin-Embedder-Policy", "require-corp")
	lowerPath := strings.ToLower(r.URL.Path)
	ext := filepath.Ext(lowerPath)
	if strings.HasSuffix(lowerPath, "/") {
		ext = ".html"
	}
	// 在 FileServer 查系统 MIME 表前给出类型，避免 Windows 首次请求遍历注册表。
	// 后续由 FileServer 自己处理错误页、304 及 multipart/byteranges 的响应头。
	if ct := mimeOverrides[ext]; ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	allowImmutable := false
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		qv := r.URL.Query()
		isMutableManifest := lowerPath == "/__mods/sw.js" || lowerPath == "/mod-catalog.json" || lowerPath == "/manifest.json"
		if (qv.Get("v") != "" || qv.Get("build") != "") && ext != ".html" && !isMutableManifest {
			allowImmutable = true
		}
	}
	cw := &cacheControlWriter{ResponseWriter: w, allowImmutable: allowImmutable}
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

func probeClient() *http.Client {
	return &http.Client{
		Timeout:       350 * time.Millisecond,
		Transport:     &http.Transport{Proxy: nil},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

// 自解压前的探测和实际监听使用同一端口顺序。
func localPorts(portFile string) []int {
	preferred := DefaultPort
	if data, err := os.ReadFile(portFile); err == nil {
		if v, err := strconv.Atoi(strings.TrimSpace(string(data))); err == nil && v >= DefaultPort && v < DefaultPort+PortRange {
			preferred = v
		}
	}
	ports := make([]int, 0, PortRange)
	ports = append(ports, preferred)
	for p := DefaultPort; p < DefaultPort+PortRange; p++ {
		if p != preferred {
			ports = append(ports, p)
		}
	}
	return ports
}

// startLocal 按与 Python 版相同的顺序试端口；已在运行时返回 (port, nil, nil)。
func startLocal(site string, ports []int, build []byte, wantSha, directoryID string) (int, net.Listener, error) {
	entry, err := os.ReadFile(filepath.Join(site, "index.html"))
	if err != nil {
		return 0, nil, err
	}
	client := probeClient()
	defer client.CloseIdleConnections()
	for _, port := range ports {
		addr := net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
		ln, err := net.Listen("tcp", addr)
		if err == nil {
			return ln.Addr().(*net.TCPAddr).Port, ln, nil
		}
		if !isPortUnavailable(err) {
			return 0, nil, err
		}
		// 端口被占：探一下是不是同版本实例已经在跑。
		if sameInstance(client, port, build, entry, site, wantSha, directoryID) {
			return port, nil, nil
		}
	}
	return 0, nil, errors.New("预留的本机端口都在使用中")
}

// scripts/mod-catalog.cjs 的 build 由全部运行文件和入口信息计算，同版本重建也会变化。
func catalogBuild(r io.Reader) string {
	const maxSize = 2 << 20
	data, err := io.ReadAll(io.LimitReader(r, maxSize+1))
	var catalog struct {
		Build string `json:"build"`
	}
	if err != nil || len(data) > maxSize || json.Unmarshal(data, &catalog) != nil || !blobNameRe.MatchString(catalog.Build) {
		return ""
	}
	return catalog.Build
}

func probeDirectory(client *http.Client, base string) string {
	resp, err := client.Get(base + worldDataPrefix + "ping")
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 256))
	id := resp.Header.Get(directoryIDHeader)
	if resp.StatusCode != http.StatusOK || !blobNameRe.MatchString(id) {
		return ""
	}
	return id
}

func sameInstance(client *http.Client, port int, build, entry []byte, site, wantSha, directoryID string) bool {
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	resp, err := client.Get(base + IdentityPath)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	got, err := io.ReadAll(io.LimitReader(resp.Body, int64(len(build))+1))
	if err != nil || resp.StatusCode != http.StatusOK || string(got) != string(build) {
		return false
	}
	resp2, err := client.Get(base + "/")
	if err != nil {
		return false
	}
	defer resp2.Body.Close()
	head, err := io.ReadAll(io.LimitReader(resp2.Body, int64(len(entry))+1))
	if err != nil || resp2.StatusCode != http.StatusOK || string(head) != string(entry) {
		return false
	}
	// 同站点也可能服务于另一个存档目录。没有原生目录身份的实例不能复用。
	if directoryID == "" || probeDirectory(client, base) != directoryID {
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
		return perr == nil && m.Version != "" && m.PayloadSha256 == wantSha
	}
	// 仅在候选实例通过前面的检查后读取清单，首次启动不增加磁盘读取。
	local, err := os.Open(filepath.Join(site, "mod-catalog.json"))
	if err != nil {
		return false
	}
	want := catalogBuild(local)
	local.Close()
	if want == "" {
		return false
	}
	remote, err := client.Get(base + "/mod-catalog.json")
	if err != nil {
		return false
	}
	defer remote.Body.Close()
	return remote.StatusCode == http.StatusOK && catalogBuild(remote.Body) == want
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
	dataCfg, err := resolveWorldDataConfig(dataDirFlag)
	if err != nil {
		return nil, fmt.Errorf("无法确定存档目录，请检查存档设置或用 -data-dir 指定存档目录：%w", err)
	}
	// 单文件渠道（docs/packaging.md §5）：无显式 -site 时先走自解压；
	// 解压失败时不能改用当前目录中碰巧存在的另一版页面。
	explicitSite := siteFlag != "" || os.Getenv("PLANET_SITE") != ""
	site := ""
	payloadSha := ""
	portFile := filepath.Join(exeDir(), PortFileName)
	if !explicitSite && hasEmbeddedPayload() {
		res, rerr := resolveEmbedded(directoryFingerprint(dataCfg.dataDir))
		if rerr != nil {
			return nil, fmt.Errorf("自解压网页资源失败：%w", rerr)
		}
		if res.runningPort > 0 {
			ver := res.runningVersion
			if ver != AppVersion {
				ver = "更新版本 " + res.runningVersion
			}
			url := fmt.Sprintf("http://127.0.0.1:%d/?v=%s", res.runningPort, res.runningVersion)
			fmt.Printf("星球推演 %s 已启动。\n%s\n", ver, url)
			if !noBrowser && !openBrowser(url) {
				fmt.Println("请在浏览器中打开上面的地址。")
			}
			return &service{url: url, reused: true}, nil
		}
		site = res.siteDir
		payloadSha = res.payloadSha256
		portFile = filepath.Join(res.stateDir, PortFileName)
	} else {
		site, err = findSite(siteFlag)
		if err != nil {
			return nil, err
		}
	}
	return serveSite(site, dataCfg, noBrowser, payloadSha, portFile, localPorts(portFile))
}

func serveSite(site string, dataCfg worldDataResolution, noBrowser bool, payloadSha, portFile string, ports []int) (*service, error) {
	build := []byte(Build)
	port, listener, err := startLocal(site, ports, build, payloadSha, directoryFingerprint(dataCfg.dataDir))
	if err != nil {
		return nil, fmt.Errorf("本机服务启动失败，%v", err)
	}

	// One writer per directory across browser origins. Claim before recording a port or opening a page.
	var saveLock *os.File
	if listener != nil && dataCfg.dataDir != "" {
		saveLock, err = claimSaveDirectory(dataCfg.dataDir)
		if err != nil {
			listener.Close()
			if port != DefaultPort {
				return nil, fmt.Errorf("存档目录正在使用或不可写（检测到另一星球推演实例或不同版本正在占用此目录，请先关闭旧窗口，或通过 -data-dir 指定独立存档目录）：%s (%v)", dataCfg.dataDir, err)
			}
			return nil, fmt.Errorf("存档目录正在使用或不可写，请使用已打开的启动器或选择其他目录：%s (%v)", dataCfg.dataDir, err)
		}
		if err := prepareSaveDirectory(dataCfg.dataDir); err != nil {
			saveLock.Close()
			listener.Close()
			return nil, err
		}
		fmt.Printf("存档目录：%s\n", dataCfg.dataDir)
	}

	// 与 Python 版一致：端口不是默认端口、或端口记录文件已存在时回写。
	if _, serr := os.Stat(portFile); port != DefaultPort || serr == nil {
		if werr := writeFileAtomic(filepath.Dir(portFile), filepath.Base(portFile), []byte(strconv.Itoa(port)), false); werr != nil {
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
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
	// 浏览器加载六十多个引擎脚本时复用长连接，Go 默认即支持 HTTP/1.1 keep-alive。
	return &service{url: url, listener: listener, srv: srv, handler: h}, nil
}

func main() {
	if windowBuild {
		os.Exit(runWindow())
	}
	var siteFlag string
	flag.Func("site", "site 目录路径（默认在 exe 旁或当前目录下查找）", func(value string) error {
		if strings.TrimSpace(value) == "" {
			return errors.New("站点目录不能为空")
		}
		siteFlag = value
		return nil
	})
	dataDirFlag := flag.String("data-dir", "", "自定义本机存档目录路径（可选，优先于界面设置）")
	noBrowser := flag.Bool("no-browser", false, "不自动打开浏览器")
	flag.Parse()

	svc, err := startService(siteFlag, *dataDirFlag, *noBrowser)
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
