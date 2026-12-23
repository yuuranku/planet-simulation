package main

import (
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestParseWindowFlags(t *testing.T) {
	cases := []struct {
		name     string
		args     []string
		wantSite string
		wantData string
	}{
		{
			name:     "empty",
			args:     nil,
			wantSite: "",
			wantData: "",
		},
		{
			name:     "standard flags with unknown os args",
			args:     []string{"-psn_0_12345", "-site", "/tmp/site", "--unknown=1", "--data-dir=/tmp/data"},
			wantSite: "/tmp/site",
			wantData: "/tmp/data",
		},
		{
			name:     "equals and double dash",
			args:     []string{"--site=/a/b", "-data-dir", "/c/d", "--", "-site", "/ignored"},
			wantSite: "/a/b",
			wantData: "/c/d",
		},
		{
			name:     "dangling flag without value",
			args:     []string{"-site"},
			wantSite: "",
			wantData: "",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gotSite, gotData := parseWindowFlags(tc.args)
			if gotSite != tc.wantSite || gotData != tc.wantData {
				t.Fatalf("parseWindowFlags(%v) = (%q, %q), want (%q, %q)", tc.args, gotSite, gotData, tc.wantSite, tc.wantData)
			}
		})
	}
}

func TestWindowSingleInstanceID(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"1.7.11", "cn.planet.world.planet-app-1.7.11"},
		{"1.7.12-rc.1", "cn.planet.world.planet-app-1.7.12-rc.1"},
		{"  ", "cn.planet.world.planet-app-dev"},
		{"v1.7/dev test", "cn.planet.world.planet-app-v1.7-dev-test"},
	}
	for _, tc := range cases {
		if got := windowSingleInstanceID(tc.in); got != tc.want {
			t.Errorf("windowSingleInstanceID(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestRenderWindowBootstrapHTML(t *testing.T) {
	errHTML := renderWindowBootstrapHTML("", errors.New(`目录无效: <script>alert("x")</script> & "bad"`))
	if strings.Contains(errHTML, "<script>alert") {
		t.Fatalf("error HTML must escape tags, got: %s", errHTML)
	}
	if !strings.Contains(errHTML, "&lt;script&gt;alert(&#34;x&#34;)&lt;/script&gt;") {
		t.Fatalf("expected escaped error text, got: %s", errHTML)
	}

	defaultErrHTML := renderWindowBootstrapHTML("", nil)
	if !strings.Contains(defaultErrHTML, "启动失败。") {
		t.Fatalf("expected fallback error text, got: %s", defaultErrHTML)
	}

	redirHTML := renderWindowBootstrapHTML("http://127.0.0.1:18971/?v=1.7.11&a=1", nil)
	if !strings.Contains(redirHTML, `content="0;url=http://127.0.0.1:18971/?v=1.7.11&amp;a=1"`) {
		t.Fatalf("expected escaped meta refresh url, got: %s", redirHTML)
	}
	if !strings.Contains(redirHTML, `location.replace("http://127.0.0.1:18971/?v=1.7.11\u0026a=1")`) {
		t.Fatalf("expected JSON-encoded JS url, got: %s", redirHTML)
	}
}

func TestStartServiceReuseAndClose(t *testing.T) {
	siteDir := t.TempDir()
	dataDir := t.TempDir()
	marker := "<!doctype html><title>test-start-service-" + time.Now().Format("150405.000000000") + "</title>"
	if err := os.WriteFile(filepath.Join(siteDir, "index.html"), []byte(marker), 0o644); err != nil {
		t.Fatalf("write index.html: %v", err)
	}

	svc, err := startService(siteDir, dataDir, true)
	if err != nil {
		t.Fatalf("startService failed: %v", err)
	}
	if svc.reused || svc.srv == nil || svc.listener == nil {
		t.Fatalf("expected fresh service instance, got %+v", svc)
	}
	defer svc.close()

	serveDone := make(chan error, 1)
	go func() {
		serveDone <- svc.srv.Serve(svc.listener)
	}()

	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(svc.url)
	if err != nil {
		t.Fatalf("GET %s failed: %v", svc.url, err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || string(body) != marker {
		t.Fatalf("unexpected index response: status=%d body=%q", resp.StatusCode, string(body))
	}

	// 同目录同版本二次调用 startService 应识别为同实例并复用，不另起服务。
	svc2, err := startService(siteDir, dataDir, true)
	if err != nil {
		t.Fatalf("second startService failed: %v", err)
	}
	if !svc2.reused || svc2.url != svc.url {
		t.Fatalf("expected reused service with url %q, got reused=%v url=%q", svc.url, svc2.reused, svc2.url)
	}
	// 复用实例 close 不得关闭主实例服务。
	svc2.close()
	resp2, err := client.Get(svc.url)
	if err != nil {
		t.Fatalf("closing reused service broke primary service: %v", err)
	}
	resp2.Body.Close()

	// 主实例 close 应停止服务并释放存档目录锁（幂等调用也应安全）。
	svc.close()
	svc.close()
	select {
	case <-serveDone:
	case <-time.After(3 * time.Second):
		t.Fatalf("expected server to stop after svc.close()")
	}

	// 锁已释放，应可立即重新占用同一存档目录。
	lock, err := claimSaveDirectory(dataDir)
	if err != nil {
		t.Fatalf("expected save directory lock released after close, got: %v", err)
	}
	_ = lock.Close()
}
