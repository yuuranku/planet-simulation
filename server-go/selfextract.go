package main

// 单文件自解压（docs/packaging.md §5）：内嵌 payload 与已释放版本比对，
// 需要时先解压到临时目录再原子替换，保留上一版目录作回滚。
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
	siteDir     string
	stateDir    string
	runningPort int // >0：已有同版本实例在跑，端口为该实例端口（不解压直接复用）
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

// resolveEmbedded 是 §5 的步骤 2–3：先探测已运行的同版本实例（命中则不解压），
// 再按版本/哈希决定是否释放或替换 payload。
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
	payloadDir := filepath.Join(appDir, "payload")
	if err := os.MkdirAll(stateDir, 0o755); err != nil {
		return embeddedResolution{}, err
	}

	// 步骤 2：探测已运行实例（上次端口优先，其次默认端口）。
	entry, err := embeddedIndexBytes()
	if err == nil {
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
		for _, p := range probePorts {
			if sameInstance(client, p, []byte(Build), entry) {
				return embeddedResolution{stateDir: stateDir, runningPort: p}, nil
			}
		}
	}

	// 步骤 3：已释放版本与内嵌一致则直接服务。
	if data, err := os.ReadFile(filepath.Join(payloadDir, "manifest.json")); err == nil {
		if existing, err := parseManifest(data); err == nil &&
			existing.Version == embedded.Version &&
			existing.PayloadSha256 == embedded.PayloadSha256 {
			return embeddedResolution{siteDir: payloadDir, stateDir: stateDir}, nil
		}
	}

	if err := extractPayload(appDir, payloadDir); err != nil {
		return embeddedResolution{}, err
	}
	return embeddedResolution{siteDir: payloadDir, stateDir: stateDir}, nil
}

func extractPayload(appDir, payloadDir string) error {
	tmpDir := payloadDir + ".tmp"
	prevDir := filepath.Join(appDir, "payload.prev")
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

	// 原子替换：旧目录改名保留为 payload.prev，临时目录改名就位；失败回滚。
	_ = os.RemoveAll(prevDir)
	hadOld := false
	if _, err := os.Stat(payloadDir); err == nil {
		hadOld = true
		if err := os.Rename(payloadDir, prevDir); err != nil {
			return fmt.Errorf("替换旧 payload 失败: %w", err)
		}
	}
	if err := os.Rename(tmpDir, payloadDir); err != nil {
		if hadOld {
			_ = os.Rename(prevDir, payloadDir)
		}
		return fmt.Errorf("payload 就位失败: %w", err)
	}
	cleanupTmp = false
	return nil
}
