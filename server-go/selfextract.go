package main

// 单文件自解压（docs/packaging.md §5）：按版本隔离已释放资源，启动时先探测
// 同版或更新版本的运行实例（命中则不解压），再按版本/哈希释放自己的资源。
// 不同版本的资源目录互不替换：旧版服务在跑时启动新版，新版解压到自己的目录、
// 在新端口服务，旧服务读到的文件不受影响；反之新版在跑时启动旧版，旧版只打开
// 新版的页面并退出。并发启动用 PID 临时目录 + 提取锁，未持锁者不得替换正式目录。
// 无内嵌 payload（开发构建 / ZIP 完整包）时整条路径不走，行为与旧版一致。

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

type payloadManifest struct {
	Version       string `json:"version"`
	PayloadSha256 string `json:"payloadSha256"`
}

type embeddedResolution struct {
	siteDir        string
	stateDir       string
	runningPort    int    // >0：已有同版或更新版实例在跑，端口为该实例端口（不解压直接复用）
	runningBuild   string // 运行中实例的构建号（数字串）
	runningVersion string // 运行中实例的版本号（manifest 或引擎页标题）
	payloadSha256  string // 本进程内嵌 payload 的哈希（供端口复用入口二次校验）
}

// 释放完整性检查的关键文件，与 scripts/verify-package.cjs 的 KEY_FILES 同一张表
// （含地图入口 engine/index.html：首页能开不等于地图能加载）。
var payloadKeyFiles = []string{
	"index.html",
	"engine/index.html",
	"engine/core/worker.js",
	"engine/core/history/polity.js",
	"engine/globe/globe-bundle.js",
	"engine/app/world-package.js",
	"engine/app/terrain-analysis.wasm",
}

func payloadAppDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	switch runtime.GOOS {
	case "windows":
		base := os.Getenv("LOCALAPPDATA")
		if base == "" {
			base = filepath.Join(home, "AppData", "Local")
		}
		return filepath.Join(base, "PlanetSimulation"), nil
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "PlanetSimulation"), nil
	default:
		base := os.Getenv("XDG_DATA_HOME")
		if base == "" {
			base = filepath.Join(home, ".local", "share")
		}
		return filepath.Join(base, "planetsimulation"), nil
	}
}

func parseManifest(data []byte) (payloadManifest, error) {
	var m payloadManifest
	err := json.Unmarshal(data, &m)
	return m, err
}

func embeddedIndexBytes() ([]byte, error) {
	return fs.ReadFile(embeddedPayloadFS, "payload/index.html")
}

// payloadDirName 本版本专属目录：版本 + 内容哈希前 8 位。不同版本天然隔离，
// 同版本重打（哈希变）也自成一目录，不覆盖在跑实例的资源。
func payloadDirName(m payloadManifest) string {
	ver := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r == '.' || r == '-' {
			return r
		}
		return '-'
	}, m.Version)
	sha := m.PayloadSha256
	if len(sha) > 8 {
		sha = sha[:8]
	}
	if sha == "" {
		return "payload-" + ver
	}
	return "payload-" + ver + "-" + sha
}

// payloadComplete 已释放目录是否完整：manifest 版本/哈希与内嵌一致且关键文件齐全非空。
func payloadComplete(dir string, embedded payloadManifest) bool {
	data, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return false
	}
	existing, err := parseManifest(data)
	if err != nil || existing.Version != embedded.Version || existing.PayloadSha256 != embedded.PayloadSha256 {
		return false
	}
	for _, rel := range payloadKeyFiles {
		st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(rel)))
		if err != nil || st.Size() == 0 {
			return false
		}
	}
	return true
}

// parsedVersion 支持多段主版本号与 SemVer 预发布后缀（如 1.7.0.5-rc.1 < 1.7.0.5）。
type parsedVersion struct {
	nums []int
	pre  string
}

func parseVersion(s string) parsedVersion {
	s = strings.TrimSpace(strings.TrimPrefix(s, "v"))
	if plus := strings.IndexByte(s, '+'); plus >= 0 {
		s = s[:plus]
	}
	mainPart, prePart := s, ""
	if dash := strings.IndexByte(s, '-'); dash >= 0 {
		mainPart = s[:dash]
		prePart = s[dash+1:]
	}
	parts := strings.Split(mainPart, ".")
	nums := make([]int, len(parts))
	for i, p := range parts {
		end := 0
		for end < len(p) && p[end] >= '0' && p[end] <= '9' {
			end++
		}
		if end > 0 {
			nums[i], _ = strconv.Atoi(p[:end])
		}
		if end < len(p) && prePart == "" {
			// 兼容无短横线预发布写法（如 1.7.0.5rc1 < 1.7.0.5）。
			prePart = p[end:]
		}
	}
	return parsedVersion{nums: nums, pre: prePart}
}

func comparePreRelease(a, b string) int {
	if a == b {
		return 0
	}
	if a == "" {
		return 1 // 正式版大于任意预发布版
	}
	if b == "" {
		return -1
	}
	ap, bp := strings.Split(a, "."), strings.Split(b, ".")
	n := len(ap)
	if len(bp) < n {
		n = len(bp)
	}
	for i := 0; i < n; i++ {
		if ap[i] == bp[i] {
			continue
		}
		ai, aErr := strconv.Atoi(ap[i])
		bi, bErr := strconv.Atoi(bp[i])
		if aErr == nil && bErr == nil {
			if ai > bi {
				return 1
			}
			return -1
		}
		if aErr == nil {
			return -1 // SemVer: 数字段小于非数字段
		}
		if bErr == nil {
			return 1
		}
		if ap[i] > bp[i] {
			return 1
		}
		return -1
	}
	if len(ap) > len(bp) {
		return 1
	}
	return -1
}

// compareVersions 逐段比较：返回 1(a>b)/-1(a<b)/0(相等)，缺段补 0；主版本相同再比较预发布段。
// 不能拿去点构建号当整数比：1.7.0.10→17010 会大于 1.7.1.0→1710，顺序反转。
func compareVersions(a, b parsedVersion) int {
	n := len(a.nums)
	if len(b.nums) > n {
		n = len(b.nums)
	}
	for i := 0; i < n; i++ {
		var av, bv int
		if i < len(a.nums) {
			av = a.nums[i]
		}
		if i < len(b.nums) {
			bv = b.nums[i]
		}
		if av != bv {
			if av > bv {
				return 1
			}
			return -1
		}
	}
	return comparePreRelease(a.pre, b.pre)
}

type runningInfo struct {
	build       string
	version     string
	sha         string
	hasManifest bool
}

// probeInstance 探运行中实例：身份端点确认是本程序，manifest.json 给出版本与
// 内容哈希；无 manifest 时从引擎页标题读版本（标题格式见包校验的版本一致性检查）。
func probeInstance(client *http.Client, port int) (runningInfo, bool) {
	var info runningInfo
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	resp, err := client.Get(base + IdentityPath)
	if err != nil {
		return info, false
	}
	got, err := io.ReadAll(io.LimitReader(resp.Body, 64))
	resp.Body.Close()
	if err != nil || resp.StatusCode != http.StatusOK {
		return info, false
	}
	b := strings.TrimSpace(string(got))
	if b == "" {
		return info, false
	}
	for _, r := range b {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || r == '-' || r == '_') {
			return info, false
		}
	}
	info.build = b

	if resp2, err := client.Get(base + "/manifest.json"); err == nil {
		data, rerr := io.ReadAll(io.LimitReader(resp2.Body, 8192))
		resp2.Body.Close()
		if rerr == nil && resp2.StatusCode == http.StatusOK {
			if m, perr := parseManifest(data); perr == nil && m.Version != "" {
				info.version = m.Version
				info.sha = m.PayloadSha256
				info.hasManifest = true
			}
		}
	}
	if info.version == "" {
		if resp3, err := client.Get(base + "/engine/index.html"); err == nil {
			data, rerr := io.ReadAll(io.LimitReader(resp3.Body, 16384))
			resp3.Body.Close()
			if rerr == nil && resp3.StatusCode == http.StatusOK {
				if i := strings.Index(string(data), "星球推演 "); i >= 0 {
					rest := string(data)[i+len("星球推演 "):]
					end := 0
					for end < len(rest) && ((rest[end] >= '0' && rest[end] <= '9') || (rest[end] >= 'a' && rest[end] <= 'z') || (rest[end] >= 'A' && rest[end] <= 'Z') || rest[end] == '.' || rest[end] == '-') {
						end++
					}
					info.version = strings.Trim(rest[:end], ".-")
				}
			}
		}
	}
	return info, true
}

// acquireExtractLock 提取互斥：O_EXCL 锁文件，等待至多 15 秒。返回值 ok=false
// 表示超时未获锁，调用方不得解压替换正式目录，只能复检资源后重试或提示重试。
// 滞留 120 秒的锁（持锁进程已不在）改名接管而非直删，原持有者按锁内容 PID 核对后释放，
// 不会误删新持有者的锁。
func acquireExtractLock(appDir string) (func(), bool) {
	lockPath := filepath.Join(appDir, ".extract.lock")
	myMark := fmt.Sprintf("%d %d\n", os.Getpid(), time.Now().Unix())
	release := func() {
		if data, err := os.ReadFile(lockPath); err == nil && strings.TrimSpace(string(data)) == strings.TrimSpace(myMark) {
			_ = os.Remove(lockPath)
		}
	}
	deadline := time.Now().Add(15 * time.Second)
	for {
		f, err := os.OpenFile(lockPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			_, _ = f.WriteString(myMark)
			f.Close()
			return release, true
		}
		if st, serr := os.Stat(lockPath); serr == nil && time.Since(st.ModTime()) > 120*time.Second {
			// 改名接管失败（Windows 文件被占）不能直接 continue：那会跳过 deadline 与 sleep 陷入忙等。失败落回下方等待。
			staleLock := fmt.Sprintf("%s.stale-%d-%d", lockPath, os.Getpid(), time.Now().UnixNano())
			if rerr := os.Rename(lockPath, staleLock); rerr == nil {
				_ = os.Remove(staleLock)
				continue
			}
		}
		if time.Now().After(deadline) {
			return func() {}, false
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// resolveEmbedded 是 §5 的步骤 2–3：先探测同版或更新版实例（同版还须内容哈希一致才复用），
// 命中则不解压、不覆盖；再在提取锁内按版本专属目录释放或复用已释放资源。
func resolveEmbedded() (embeddedResolution, error) {
	embedded, err := parseManifest(embeddedManifest)
	if err != nil || embedded.Version == "" {
		return embeddedResolution{}, errors.New("内嵌 manifest 无效")
	}
	appDir, err := payloadAppDir()
	if err != nil {
		return embeddedResolution{}, err
	}
	stateDir := filepath.Join(appDir, "state")
	payloadDir := filepath.Join(appDir, payloadDirName(embedded))
	if err := os.MkdirAll(stateDir, 0o755); err != nil {
		return embeddedResolution{}, err
	}
	if err := os.MkdirAll(appDir, 0o755); err != nil {
		return embeddedResolution{}, err
	}
	res := embeddedResolution{stateDir: stateDir, payloadSha256: embedded.PayloadSha256}

	// 步骤 2：探测已运行实例（上次端口优先，其次默认端口）。
	// 同版或更新版在跑 → 打开其页面退出；只有旧版在跑 → 不抢占它，
	// 继续走自己的版本目录并在新端口服务（旧实例在其目录里不受影响）。
	entry, entryErr := embeddedIndexBytes()
	client := &http.Client{
		Timeout:   350 * time.Millisecond,
		Transport: &http.Transport{Proxy: nil},
	}
	probePorts := []int{}
	seenPort := map[int]bool{}
	addPort := func(p int) {
		if p > 0 && !seenPort[p] {
			seenPort[p] = true
			probePorts = append(probePorts, p)
		}
	}
	if data, err := os.ReadFile(filepath.Join(stateDir, PortFileName)); err == nil {
		if v, err := strconv.Atoi(strings.TrimSpace(string(data))); err == nil {
			addPort(v)
		}
	}
	for p := DefaultPort; p < DefaultPort+25; p++ {
		addPort(p)
	}
	mineVer := parseVersion(embedded.Version)
	for _, p := range probePorts {
		info, ok := probeInstance(client, p)
		if !ok {
			continue
		}
		if info.version != "" {
			cmp := compareVersions(parseVersion(info.version), mineVer)
			if cmp > 0 {
				res.runningPort = p
				res.runningBuild = info.build
				res.runningVersion = info.version
				return res, nil
			}
			if cmp == 0 {
				if info.hasManifest {
					if info.sha == embedded.PayloadSha256 {
						res.runningPort = p
						res.runningBuild = info.build
						res.runningVersion = info.version
						return res, nil
					}
					continue // 同版本不同内容：不能打开旧页面，走自己的目录
				}
				// 无 manifest 的旧实例无法核对内容哈希；仅当本包无哈希时才退回首页比对。
				if embedded.PayloadSha256 == "" && entryErr == nil && sameInstance(client, p, []byte(Build), entry, "") {
					res.runningPort = p
					res.runningBuild = info.build
					res.runningVersion = info.version
					return res, nil
				}
			}
			continue // 旧版在跑：不复用，走自己的目录
		}
		// 版本读不到时退回构建号比较（旧实例无 manifest 的兼容路径）。
		if mine, err1 := strconv.Atoi(Build); err1 == nil {
			if running, err2 := strconv.Atoi(info.build); err2 == nil && running > mine {
				res.runningPort = p
				res.runningBuild = info.build
				return res, nil
			}
		}
		if entryErr == nil && sameInstance(client, p, []byte(Build), entry, "") {
			res.runningPort = p
			res.runningBuild = info.build
			return res, nil
		}
	}

	// 步骤 3：只有持锁者可以释放/替换正式目录；拿不到锁先复检资源（持有者可能刚完成），
	// 最多等三轮仍拿不到则明确报错，不越权替换。
	for attempt := 0; attempt < 3; attempt++ {
		if payloadComplete(payloadDir, embedded) {
			res.siteDir = payloadDir
			return res, nil
		}
		release, locked := acquireExtractLock(appDir)
		if !locked {
			continue
		}
		if payloadComplete(payloadDir, embedded) {
			release()
			res.siteDir = payloadDir
			return res, nil
		}
		err := extractPayload(appDir, payloadDir)
		release()
		if err != nil {
			return embeddedResolution{}, err
		}
		if !payloadComplete(payloadDir, embedded) {
			return embeddedResolution{}, errors.New("释放后的资源不完整")
		}
		res.siteDir = payloadDir
		return res, nil
	}
	return embeddedResolution{}, errors.New("另一进程仍在释放资源，且本版本资源不完整，请稍后再启动")
}

// renameRetry 带短暂退避重试地改名（Windows 下目标文件被占用时短暂失败是常态）。
func renameRetry(src, dst string) error {
	var err error
	for i := 0; i < 5; i++ {
		if err = os.Rename(src, dst); err == nil {
			return nil
		}
		time.Sleep(time.Duration(100*(i+1)) * time.Millisecond)
	}
	return err
}

func extractPayload(appDir, payloadDir string) error {
	tmpDir := fmt.Sprintf("%s.tmp-%d", payloadDir, os.Getpid())
	if err := os.RemoveAll(tmpDir); err != nil {
		return err
	}
	if err := os.MkdirAll(tmpDir, 0o755); err != nil {
		return err
	}
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.RemoveAll(tmpDir)
		}
	}()

	err := fs.WalkDir(embeddedPayloadFS, "payload", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == "payload" {
			return nil // 根目录本身不在临时目录里再建一层空 payload/
		}
		rel := strings.TrimPrefix(p, "payload/")
		if rel == "" {
			return nil
		}
		target := filepath.Join(tmpDir, filepath.FromSlash(rel))
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		src, err := embeddedPayloadFS.Open(p)
		if err != nil {
			return err
		}
		defer src.Close()
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		dst, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			return err
		}
		if _, err := io.Copy(dst, src); err != nil {
			dst.Close()
			return err
		}
		return dst.Close()
	})
	if err != nil {
		return fmt.Errorf("解压 payload 失败: %w", err)
	}
	// manifest 最后写：存在即表示这套文件完整。
	if err := os.WriteFile(filepath.Join(tmpDir, "manifest.json"), embeddedManifest, 0o644); err != nil {
		return err
	}

	// 目标是本版本专属目录：不存在直接改名就位；已存在但不完整时先改名留存再就位。
	// stale 名带纳秒后缀，避免同一秒内两次释放互相重名。
	if _, err := os.Stat(payloadDir); err == nil {
		staleDir := fmt.Sprintf("%s.stale-%d", payloadDir, time.Now().UnixNano())
		if err := renameRetry(payloadDir, staleDir); err != nil {
			return fmt.Errorf("移开不完整旧资源失败: %w", err)
		}
		if err := renameRetry(tmpDir, payloadDir); err != nil {
			_ = renameRetry(staleDir, payloadDir)
			return fmt.Errorf("payload 就位失败: %w", err)
		}
		cleanupTmp = false
		_ = os.RemoveAll(staleDir)
		return nil
	}
	if err := renameRetry(tmpDir, payloadDir); err != nil {
		return fmt.Errorf("payload 就位失败: %w", err)
	}
	cleanupTmp = false
	return nil
}
