package main

// 单文件自解压（docs/packaging.md §5）：按版本隔离已释放资源，启动时先探测
// 同版或更新版本的运行实例（命中则不解压），再按版本/哈希释放自己的资源。
// 不同版本的资源目录互不替换：旧版服务在跑时启动新版，新版解压到自己的目录、
// 在新端口服务，旧服务读到的文件不受影响；反之新版在跑时启动旧版，旧版只打开
// 新版的页面并退出。并发启动用进程内 PID 临时目录 + 提取锁，避免共用同一临时目录。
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
	siteDir      string
	stateDir     string
	runningPort  int    // >0：已有同版或更新版实例在跑，端口为该实例端口（不解压直接复用）
	runningBuild string // 运行中实例的构建号（数字串）
}

// 释放完整性检查的关键文件（与 scripts/verify-package.cjs 同一张表）。
var payloadKeyFiles = []string{
	"index.html",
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

// probeRunningBuild 探身份端点：返回运行实例的构建号（纯数字才算本程序实例）。
func probeRunningBuild(client *http.Client, port int) (string, bool) {
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	resp, err := client.Get(base + IdentityPath)
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	got, err := io.ReadAll(io.LimitReader(resp.Body, 64))
	if err != nil {
		return "", false
	}
	b := strings.TrimSpace(string(got))
	if b == "" {
		return "", false
	}
	for _, r := range b {
		if r < '0' || r > '9' {
			return "", false
		}
	}
	return b, true
}

func buildNumber(s string) (int, bool) {
	n, err := strconv.Atoi(s)
	return n, err == nil
}

// acquireExtractLock 提取互斥：O_EXCL 锁文件，等待至多 15 秒，过期的锁（30 秒）可接管。
// 返回的 release 必须在提取/校验完成后调用；失败退避不阻塞启动路径本身（拿不到锁的
// 调用方仍有 PID 隔离的临时目录与版本专属目标目录兜底）。
func acquireExtractLock(appDir string) func() {
	lockPath := filepath.Join(appDir, ".extract.lock")
	deadline := time.Now().Add(15 * time.Second)
	for {
		f, err := os.OpenFile(lockPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			_, _ = fmt.Fprintf(f, "%d %d\n", os.Getpid(), time.Now().Unix())
			f.Close()
			return func() { _ = os.Remove(lockPath) }
		}
		if st, serr := os.Stat(lockPath); serr == nil && time.Since(st.ModTime()) > 30*time.Second {
			_ = os.Remove(lockPath)
			continue
		}
		if time.Now().After(deadline) {
			return func() {}
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// resolveEmbedded 是 §5 的步骤 2–3：先探测同版或更新版实例（命中则不解压、不覆盖），
// 再在提取锁内按版本专属目录释放或复用已释放资源。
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

	// 步骤 2：探测已运行实例（上次端口优先，其次默认端口）。
	// 同版或更新版在跑 → 打开其页面退出；只有旧版在跑 → 不抢占它，
	// 继续走自己的版本目录并在新端口服务（旧实例在其目录里不受影响）。
	entry, entryErr := embeddedIndexBytes()
	client := &http.Client{
		Timeout:   350 * time.Millisecond,
		Transport: &http.Transport{Proxy: nil},
	}
	probePorts := []int{}
	if data, err := os.ReadFile(filepath.Join(stateDir, PortFileName)); err == nil {
		if v, err := strconv.Atoi(strings.TrimSpace(string(data))); err == nil {
			probePorts = append(probePorts, v)
		}
	}
	if len(probePorts) == 0 || probePorts[0] != DefaultPort {
		probePorts = append(probePorts, DefaultPort)
	}
	mine, mineOK := buildNumber(Build)
	for _, p := range probePorts {
		running, ok := probeRunningBuild(client, p)
		if !ok {
			continue
		}
		runningNum, _ := buildNumber(running)
		if mineOK {
			if runningNum > mine {
				return embeddedResolution{stateDir: stateDir, runningPort: p, runningBuild: running}, nil
			}
			if runningNum == mine && entryErr == nil && sameInstance(client, p, []byte(Build), entry) {
				return embeddedResolution{stateDir: stateDir, runningPort: p, runningBuild: running}, nil
			}
			continue // 旧版在跑：不复用，走自己的目录
		}
		// 非数字构建（本地开发构建）：退回同版严格比对。
		if running == Build && entryErr == nil && sameInstance(client, p, []byte(Build), entry) {
			return embeddedResolution{stateDir: stateDir, runningPort: p, runningBuild: running}, nil
		}
	}

	// 步骤 3：提取锁内校验或释放本版本资源。
	release := acquireExtractLock(appDir)
	defer release()
	if payloadComplete(payloadDir, embedded) {
		return embeddedResolution{siteDir: payloadDir, stateDir: stateDir}, nil
	}
	if err := extractPayload(appDir, payloadDir); err != nil {
		return embeddedResolution{}, err
	}
	if !payloadComplete(payloadDir, embedded) {
		return embeddedResolution{}, errors.New("释放后的资源不完整")
	}
	return embeddedResolution{siteDir: payloadDir, stateDir: stateDir}, nil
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
	if _, err := os.Stat(payloadDir); err == nil {
		staleDir := fmt.Sprintf("%s.stale-%d", payloadDir, time.Now().Unix())
		if err := os.Rename(payloadDir, staleDir); err != nil {
			return fmt.Errorf("移开不完整旧资源失败: %w", err)
		}
		if err := os.Rename(tmpDir, payloadDir); err != nil {
			_ = os.Rename(staleDir, payloadDir)
			return fmt.Errorf("payload 就位失败: %w", err)
		}
		cleanupTmp = false
		return nil
	}
	if err := os.Rename(tmpDir, payloadDir); err != nil {
		return fmt.Errorf("payload 就位失败: %w", err)
	}
	cleanupTmp = false
	return nil
}
