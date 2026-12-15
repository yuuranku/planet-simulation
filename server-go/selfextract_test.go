package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestParseAndCompareVersions(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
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

func TestHasKeyFiles(t *testing.T) {
	dir := t.TempDir()
	if hasKeyFiles(dir) {
		t.Fatalf("empty dir must fail hasKeyFiles")
	}
	for _, rel := range keyFiles {
		full := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", full, err)
		}
		if err := os.WriteFile(full, []byte("ok"), 0o644); err != nil {
			t.Fatalf("write %s: %v", full, err)
		}
	}
	if !hasKeyFiles(dir) {
		t.Fatalf("complete dir must pass hasKeyFiles")
	}
	// 删掉 engine/index.html 必须判失败
	_ = os.Remove(filepath.Join(dir, "engine", "index.html"))
	if hasKeyFiles(dir) {
		t.Fatalf("missing engine/index.html must fail hasKeyFiles")
	}
}
