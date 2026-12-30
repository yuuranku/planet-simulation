package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestEmbeddedInstanceRequiresVersionAndContent(t *testing.T) {
	wanted := payloadManifest{Version: "1.7.4.0", PayloadSha256: "current"}
	dirID := directoryFingerprint(t.TempDir())
	for _, tc := range []struct {
		version, sha string
		want         bool
	}{
		{"", "", false},
		{"", "current", false},
		{"1.7.30", "current", false},
		{"1.7.4.0", "", false},
		{"1.7.4.0", "stale", false},
		{"1.7.4.0", "current", true},
		{"1.7.4.1", "newer", true},
	} {
		info := runningInfo{version: tc.version, sha: tc.sha, hasManifest: tc.sha != "", directoryID: dirID}
		if info.reusableFor(wanted, dirID) != tc.want {
			t.Errorf("unexpected reuse decision for %+v", info)
		}
		if info.reusableFor(wanted, directoryFingerprint(t.TempDir())) {
			t.Fatal("instance serving another directory was accepted")
		}
		info.directoryID = ""
		if info.reusableFor(wanted, dirID) {
			t.Fatal("instance without native storage was accepted")
		}
	}
}

func TestParseAndCompareVersions(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"1.7.4.0", "1.7.30", 1},
		{"1.7.30", "1.7.4.0", -1},
		{"1.7.4.0-rc.1", "1.7.4.0", -1},
		{"1.7.4.1", "1.7.4.0", 1},
		{"1.7.5.0", "1.7.4.1", 1},
		{"1.8.0", "1.7.4.0", 1},
		{"1.7.0.5", "1.7.0.5", 0},
		{"v1.7.0.5", "1.7.0.5", 0},
		{"1.7.0.10", "1.7.1.0", -1},
		{"1.7.1.0", "1.7.0.10", 1},
		{"1.7.0.5", "1.7.0.4", 1},
		{"1.7.0", "1.7.0.0", 0},
		// SemVer 预发布版必须小于正式版，绝不能因为多了 .1 段反超正式版
		{"1.7.0.5-rc.1", "1.7.0.5", -1},
		{"1.7.0.5", "1.7.0.5-rc.1", 1},
		{"1.7.0.5-rc.1", "1.7.0.5-rc.2", -1},
		{"1.7.0.5-beta.2", "1.7.0.5-rc.1", -1},
		{"1.7.0.5rc1", "1.7.0.5", -1},
		{"1.7.0.5+build123", "1.7.0.5", 0},
	}
	for _, tc := range cases {
		got := compareVersions(parseVersion(tc.a), parseVersion(tc.b))
		if got != tc.want {
			t.Errorf("compareVersions(%q, %q) = %d, want %d", tc.a, tc.b, got, tc.want)
		}
	}
}

func TestAcquireExtractLockBasicAndStaleTakeover(t *testing.T) {
	dir := t.TempDir()
	release, ok := acquireExtractLock(dir)
	if !ok {
		t.Fatalf("expected to acquire lock in empty dir")
	}
	lockPath := filepath.Join(dir, ".extract.lock")
	if _, err := os.Stat(lockPath); err != nil {
		t.Fatalf("expected lock file to exist: %v", err)
	}
	release()
	if _, err := os.Stat(lockPath); !os.IsNotExist(err) {
		t.Fatalf("expected lock file removed after release, err=%v", err)
	}

	// 写入一个滞留 5 分钟的过期锁，验证可被接管且不会留下 .stale-* 垃圾文件
	if err := os.WriteFile(lockPath, []byte("999999 1\n"), 0o644); err != nil {
		t.Fatalf("write stale lock: %v", err)
	}
	old := time.Now().Add(-5 * time.Minute)
	if err := os.Chtimes(lockPath, old, old); err != nil {
		t.Fatalf("chtimes stale lock: %v", err)
	}
	release2, ok2 := acquireExtractLock(dir)
	if !ok2 {
		t.Fatalf("expected stale lock takeover to succeed")
	}
	release2()
	matches, _ := filepath.Glob(filepath.Join(dir, ".extract.lock*"))
	if len(matches) != 0 {
		t.Fatalf("expected no leftover lock/stale files, got %v", matches)
	}
}

func TestPayloadComplete(t *testing.T) {
	dir := t.TempDir()
	embedded := payloadManifest{Version: "1.7.0.5", PayloadSha256: "abc123"}
	if payloadComplete(dir, embedded) {
		t.Fatalf("empty dir must fail payloadComplete")
	}
	for _, rel := range payloadKeyFiles {
		full := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", full, err)
		}
		if err := os.WriteFile(full, []byte("ok"), 0o644); err != nil {
			t.Fatalf("write %s: %v", full, err)
		}
	}
	// 缺 manifest.json 必须判失败
	if payloadComplete(dir, embedded) {
		t.Fatalf("dir without manifest.json must fail payloadComplete")
	}
	// manifest 哈希不一致必须判失败
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(`{"version":"1.7.0.5","payloadSha256":"other"}`), 0o644); err != nil {
		t.Fatalf("write mismatch manifest: %v", err)
	}
	if payloadComplete(dir, embedded) {
		t.Fatalf("mismatched sha256 must fail payloadComplete")
	}
	// manifest 匹配且关键文件齐全非空应通过
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(`{"version":"1.7.0.5","payloadSha256":"abc123"}`), 0o644); err != nil {
		t.Fatalf("write matching manifest: %v", err)
	}
	if !payloadComplete(dir, embedded) {
		t.Fatalf("complete dir must pass payloadComplete")
	}
	// 删掉 engine/index.html 必须判失败
	_ = os.Remove(filepath.Join(dir, "engine", "index.html"))
	if payloadComplete(dir, embedded) {
		t.Fatalf("missing engine/index.html must fail payloadComplete")
	}
}

func TestAcquireExtractLockWithErrFailsFastOnMissingDir(t *testing.T) {
	missingDir := filepath.Join(t.TempDir(), "non-existent", "deep", "dir")
	start := time.Now()
	release, ok, err := acquireExtractLockWithErr(missingDir)
	elapsed := time.Since(start)
	if release != nil {
		release()
	}
	if ok || err == nil {
		t.Fatalf("expected ok=false and error for missing directory, got ok=%v err=%v", ok, err)
	}
	if elapsed > 2*time.Second {
		t.Fatalf("acquireExtractLockWithErr waited too long (%v) on non-ErrExist error: %v", elapsed, err)
	}
}

func TestProbeInstanceRequiresDataPing(t *testing.T) {
	client := &http.Client{Timeout: time.Second}
	parsePort := func(rawURL string) int {
		u, err := url.Parse(rawURL)
		if err != nil {
			t.Fatal(err)
		}
		port := 0
		for _, ch := range u.Port() {
			port = port*10 + int(ch-'0')
		}
		return port
	}

	fakeSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case IdentityPath:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("1740"))
		case "/version.json":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"version":"1.7.4.0","build":"1740"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer fakeSrv.Close()
	fakeInfo, ok := probeInstance(client, parsePort(fakeSrv.URL))
	if !ok {
		t.Fatalf("expected probeInstance to detect fake static server")
	}
	if fakeInfo.directoryID != "" {
		t.Fatal("static server without /__planet_data__/ping reported a directory")
	}

	dirID := directoryFingerprint(t.TempDir())
	realSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case IdentityPath:
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("1740"))
		case "/version.json":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"version":"1.7.4.0","build":"1740"}`))
		case "/__planet_data__/ping":
			w.Header().Set(directoryIDHeader, dirID)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"ok":true,"layoutVersion":2}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer realSrv.Close()
	realInfo, ok := probeInstance(client, parsePort(realSrv.URL))
	if !ok {
		t.Fatalf("expected probeInstance to detect real server")
	}
	if realInfo.directoryID != dirID {
		t.Fatal("real server did not report the expected directory")
	}
}
