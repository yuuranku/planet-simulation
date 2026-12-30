package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func testSiteCatalog(engine string) []byte {
	return []byte(fmt.Sprintf(`{"version":1,"build":"%x"}`, sha256.Sum256([]byte(engine))))
}

func TestExplicitSiteDoesNotSearchOtherDirectories(t *testing.T) {
	root := t.TempDir()
	t.Chdir(root)
	site := filepath.Join(root, "site")
	if err := os.Mkdir(site, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(site, "index.html"), []byte("old"), 0644); err != nil {
		t.Fatal(err)
	}
	missing := filepath.Join(root, "missing")
	t.Setenv("PLANET_SITE", site)
	if got, err := findSite(missing); err == nil || got != "" {
		t.Fatalf("invalid -site selected %q", got)
	}
	t.Setenv("PLANET_SITE", missing)
	if got, err := findSite(""); err == nil || got != "" {
		t.Fatalf("invalid PLANET_SITE selected %q", got)
	}
	if got, err := findSite(site); err != nil || got != site {
		t.Fatalf("explicit site did not override environment: %q, %v", got, err)
	}
}

func TestSameInstanceChecksResourceIdentity(t *testing.T) {
	local, remote := t.TempDir(), t.TempDir()
	entry, build := []byte("<!doctype html>"), []byte("1740")
	write := func(dir, name, body string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	for _, dir := range []string{local, remote} {
		write(dir, "index.html", string(entry))
		write(dir, "mod-catalog.json", string(testSiteCatalog("first")))
	}
	dir := t.TempDir()
	srv := httptest.NewServer(&handler{handler: http.FileServer(http.Dir(remote)), dataDir: dir, build: build})
	defer srv.Close()
	client := probeClient()
	defer client.CloseIdleConnections()
	port := srv.Listener.Addr().(*net.TCPAddr).Port
	dirID := directoryFingerprint(dir)
	matches := func(sha string) bool { return sameInstance(client, port, build, entry, local, sha, dirID) }
	if !matches("") {
		t.Fatal("identical catalog should reuse the instance")
	}
	write(local, "mod-catalog.json", string(testSiteCatalog("new engine")))
	if matches("") {
		t.Fatal("matching build and homepage hid an engine change")
	}
	for _, malformed := range []string{"", "{}", `{"build":"bad"}`, string(testSiteCatalog("first")) + "!"} {
		write(local, "mod-catalog.json", malformed)
		write(remote, "mod-catalog.json", malformed)
		if matches("") {
			t.Fatalf("unusable catalog matched: %q", malformed)
		}
	}
	sha := strings.Repeat("a", 64)
	write(remote, "manifest.json", fmt.Sprintf(`{"payloadSha256":%q}`, sha))
	if matches(sha) {
		t.Fatal("manifest without version must not match")
	}
	write(remote, "manifest.json", fmt.Sprintf(`{"version":"1.7.4.0","payloadSha256":%q}`, sha))
	if !matches(sha) || matches(strings.Repeat("b", 64)) {
		t.Fatal("single-file reuse must match the payload hash")
	}
}

func TestServiceReuseTracksCurrentDirectory(t *testing.T) {
	home, site, second := t.TempDir(), t.TempDir(), t.TempDir()
	for _, name := range []string{"LOCALAPPDATA", "XDG_DATA_HOME", "HOME", "USERPROFILE"} {
		t.Setenv(name, home)
	}
	t.Setenv("PLANET_WORLD_DATA", "")
	payload := payloadManifest{Version: "1.8.0", PayloadSha256: strings.Repeat("c", 64)}
	raw, _ := json.Marshal(payload)
	testSaveFile(t, site, "index.html", "same site")
	testSaveFile(t, site, "mod-catalog.json", string(testSiteCatalog("same engine")))
	testSaveFile(t, site, "manifest.json", string(raw))
	start := func(flag string, ports ...int) *service {
		t.Helper()
		svc, err := serveSite(site, testDataConfig(t, flag), true, "", filepath.Join(home, PortFileName), ports)
		if err != nil {
			t.Fatal(err)
		}
		if !svc.reused {
			go svc.srv.Serve(svc.listener)
		}
		t.Cleanup(svc.close)
		return svc
	}
	first := start("", 0)
	port := first.listener.Addr().(*net.TCPAddr).Port
	original := first.handler.currentDataDir()
	client := probeClient()
	defer client.CloseIdleConnections()
	checkEmbedded := func(dir, other string) {
		t.Helper()
		info, ok := probeInstance(client, port)
		if !ok || !info.reusableFor(payload, directoryFingerprint(dir)) || info.reusableFor(payload, directoryFingerprint(other)) {
			t.Fatalf("wrong embedded instance selection: %+v", info)
		}
		if !blobNameRe.MatchString(info.directoryID) || strings.Contains(info.directoryID, dir) {
			t.Fatal("directory identity must be a hash")
		}
	}
	checkEmbedded(original, second)
	if same := start(original+string(filepath.Separator)+".", port, 0); !same.reused || same.url != first.url {
		t.Fatal("equivalent directory was not reused")
	}
	// 界面切换会更新持久化设置；复用判断必须跟随当前目录，不能缓存启动时的路径。
	req, _ := json.Marshal(storageSetRequest{Mode: "switch", Path: second})
	base := "http://" + first.listener.Addr().String()
	if status, body := doReq(t, http.MethodPost, base+worldDataPrefix+"location/set", string(req)); status != 200 {
		t.Fatalf("switch: %d %s", status, body)
	}
	checkEmbedded(second, original)
	if same := start("", port, 0); !same.reused || same.url != first.url {
		t.Fatal("default launch did not reconnect to the switched directory")
	}
	t.Setenv("PLANET_WORLD_DATA", original)
	old := start("", port, 0)
	if old.reused || old.url == first.url || !sameDirPath(old.handler.currentDataDir(), original) {
		t.Fatal("environment directory was silently ignored")
	}
	otherPort := old.listener.Addr().(*net.TCPAddr).Port
	if same := start(second, otherPort, port, 0); !same.reused || same.url != first.url {
		t.Fatal("explicit flag did not override the environment")
	}
	if same := start("", port, otherPort, 0); !same.reused || same.url != old.url {
		t.Fatal("the original directory now has its own reusable service")
	}
}
