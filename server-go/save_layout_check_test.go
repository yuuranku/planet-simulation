package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func testSaveFile(t *testing.T, root, rel, data string) string {
	t.Helper()
	path := filepath.Join(root, rel)
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestUnsafeSaveLayout(t *testing.T) {
	for _, tc := range []struct{ name, file, content string }{
		{"unmarked worlds", "worlds/notes.txt", "mine"},
		{"unmarked global", "_global/my.json", "mine"},
		{"invalid marker", "_global/layout.json", "{"},
		{"unsupported layout", "_global/layout.json", `{"version":3}`},
		{"foreign file", "world-store/notes.txt", "mine"},
		{"foreign temp", "contents/.tmp-not-a-save", "mine"},
		{"foreign subdirectory", "photos/family/image.png", "mine"},
		{"bad blob digest", "contents/" + strings.Repeat("a", 64), "wrong"},
		{"bad envelope", "meta/" + kvFileName("k"), "{"},
		{"wrong envelope key", "meta/" + kvFileName("k"), `{"k":"wrong","v":"e30="}`},
		{"bad base64", "meta/" + kvFileName("k"), `{"k":"k","v":"!"}`},
		{"bad payload", "meta/" + kvFileName("k"), `{"k":"k","v":"ew=="}`},
		{"bad world list", "world-store/" + kvFileName("worlds"), `{"k":"worlds","v":"e30="}`},
		{"bad world", "world-store/" + kvFileName("worlds"), `{"k":"worlds","v":"W3t9XQ=="}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			writeV1KV(t, dir, "world-store", "earth-seed", []byte("123"))
			sentinel := testSaveFile(t, dir, tc.file, tc.content)
			if err := ensureV2Layout(dir); err == nil {
				t.Error("unsafe layout was accepted")
			}
			if got, err := os.ReadFile(sentinel); err != nil || string(got) != tc.content {
				t.Fatalf("input changed: %s, %v", got, err)
			}
			if _, err := os.Stat(filepath.Join(dir, "world-store", kvFileName("earth-seed"))); err != nil {
				t.Fatalf("intact input lost: %v", err)
			}
			if isV2Layout(dir) {
				t.Fatal("incomplete conversion published")
			}
		})
	}
}

func TestSaveLayoutRejectsLinks(t *testing.T) {
	external := t.TempDir()
	sentinel := testSaveFile(t, external, ".tmp-not-a-save", "original")
	fixture := filepath.Join(t.TempDir(), "link")
	if runtime.GOOS == "windows" {
		// 普通 Windows 用户没有创建符号链接的特权，目录联接同样属于重解析点。
		cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command",
			"New-Item -ItemType Junction -Path $env:SAVE_TEST_LINK -Target $env:SAVE_TEST_TARGET -ErrorAction Stop")
		cmd.Env = append(os.Environ(), "SAVE_TEST_LINK="+fixture, "SAVE_TEST_TARGET="+external)
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("create test junction: %v %s", err, out)
		}
	} else if err := os.Symlink(external, fixture); err != nil {
		t.Fatal(err)
	}
	if lock, err := claimSaveDirectory(filepath.Join(fixture, "new", "saves")); err == nil {
		lock.Close()
		t.Fatal("created a save directory through a link")
	}
	if _, err := os.Lstat(filepath.Join(external, "new")); !os.IsNotExist(err) {
		t.Fatal("created files outside the selected directory")
	}
	for _, rel := range []string{"worlds", "_global", "world-store", "contents", "_global/shared", "worlds/w-0123456789abcd-1/assets"} {
		t.Run(rel, func(t *testing.T) {
			dir := t.TempDir()
			if strings.Contains(rel, "/") {
				if err := ensureV2Layout(dir); err != nil {
					t.Fatal(err)
				}
			}
			link := filepath.Join(dir, rel)
			if err := os.MkdirAll(filepath.Dir(link), 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.Rename(fixture, link); err != nil {
				t.Fatal(err)
			}
			if err := ensureV2Layout(dir); err == nil {
				t.Errorf("accepted linked %s", rel)
			}
			if got, err := os.ReadFile(sentinel); err != nil || string(got) != "original" {
				t.Fatalf("linked file changed: %s, %v", got, err)
			}
			if err := os.Rename(link, fixture); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestUnsafeSaveDirectoryRefusesStartAndSwitch(t *testing.T) {
	dir, current, site := t.TempDir(), t.TempDir(), t.TempDir()
	testSaveFile(t, site, "index.html", "demo")
	old := testSaveFile(t, dir, "_global/layout.json", "broken")
	if svc, err := serveSite(site, testDataConfig(t, dir), true, "", filepath.Join(site, "port"), []int{0}); err == nil {
		svc.close()
		t.Error("startup silently opened a damaged directory")
	}
	if got, err := os.ReadFile(old); err != nil || string(got) != "broken" {
		t.Fatalf("startup overwrote existing marker: %q, %v", got, err)
	}
	if err := ensureV2Layout(current); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: current, defaultDataDir: current, configPath: filepath.Join(site, "settings.json"), handler: http.NotFoundHandler()}
	defer h.releaseSaveDirectory()
	for _, mode := range []string{"switch", "migrate"} {
		w := httptest.NewRecorder()
		h.handleLocationSet(w, storageSetRequest{Path: dir, Mode: mode})
		if w.Code < 400 || h.currentDataDir() != current || w.Body.Len() == 0 {
			t.Fatalf("%s should report an error and keep current location: %d %s", mode, w.Code, w.Body.String())
		}
		if _, err := os.Stat(h.configPath); !os.IsNotExist(err) {
			t.Fatal("failed switch persisted configuration")
		}
		if f, err := claimSaveDirectory(dir); err != nil {
			t.Fatal("failed open leaked a lock", err)
		} else {
			f.Close()
		}
	}
}

func TestInvalidSaveConfigCannotSelectDefault(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"USERPROFILE", "HOME", "LOCALAPPDATA", "XDG_DATA_HOME"} {
		t.Setenv(name, root)
	}
	t.Setenv("PLANET_WORLD_DATA", "")
	app, err := payloadAppDir()
	if err != nil {
		t.Fatal(err)
	}
	path := testSaveFile(t, app, filepath.Join("state", storageConfigFileName), "{")
	for _, file := range []string{path, path + ".bak"} {
		if file != path {
			if err := os.Rename(path, file); err != nil {
				t.Fatal(err)
			}
		}
		if config, err := resolveWorldDataConfig(""); err == nil || config.dataDir != "" {
			t.Fatalf("broken config selected %q, %v", config.dataDir, err)
		}
		if config, err := resolveWorldDataConfig(root); err != nil || config.dataDir != root {
			t.Fatalf("explicit folder not accepted: %q, %v", config.dataDir, err)
		}
	}
}

func TestOpenV2WithoutReadingSnapshotPack(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	syncWorldFoldersFromStore(root, "worlds", []byte(`[{"key":"live"}]`))
	dir, ok := findWorldDir(root, worldIDForRecord(worldRecordLite{Key: "live"}))
	if !ok {
		t.Fatal("missing world")
	}
	path := testSaveFile(t, dir, "snapshot.pack", "placeholder")
	lock, err := openSaveLock(path)
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Close()
	if runtime.GOOS == "windows" {
		if _, err := os.ReadFile(path); err == nil {
			t.Fatal("test file should be locked for reading")
		}
	}
	if err := prepareSaveDirectory(root); err != nil {
		t.Fatal(err)
	}
}

func TestIncompleteV1SnapshotIsNotDiscarded(t *testing.T) {
	root := t.TempDir()
	writeV1KV(t, root, "world-store", "worlds", []byte(`[{"key":"live","engineVersion":"v","rulesVersion":"r"}]`))
	sig := "live\x00v\x00r|1"
	raw, _ := json.Marshal(v1SnapshotManifest{Version: 1, Signature: sig, BodyHash: strings.Repeat("1", 64), Packed: []v1SnapshotPacked{}, Archives: map[string][]string{}})
	writeV1KV(t, root, "snapshots", sig, raw)
	if err := ensureV2Layout(root); err == nil {
		t.Fatal("failed to stop on missing chunks")
	}
	if _, err := os.Stat(filepath.Join(root, "snapshots", kvFileName(sig))); err != nil {
		t.Fatal("source snapshot lost", err)
	}
	for _, name := range []string{v2GlobalDirName, v2WorldsDirName} {
		if _, err := os.Stat(filepath.Join(root, name)); !os.IsNotExist(err) {
			t.Fatalf("left a partial directory %s: %v", name, err)
		}
	}
}

func TestSaveLayoutPreservesVerifiedBackupAndOtherFiles(t *testing.T) {
	root := t.TempDir()
	writeV1KV(t, root, "world-store", "worlds", []byte(`[{"key":"live"}]`))
	name := kvFileName("worlds")
	file := filepath.Join(root, "world-store", name)
	if err := os.Rename(file, file+".bak"); err != nil {
		t.Fatal(err)
	}
	marker := testSaveFile(t, root, "personal/.tmp-123", "user")
	if err := prepareSaveDirectory(root); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(v2GlobalStoreDir(root, "world-store"), name)); err != nil {
		t.Fatal("orphaned backup was not preserved", err)
	}
	if got, err := os.ReadFile(marker); err != nil || string(got) != "user" {
		t.Fatalf("unrelated folder was cleaned: %s, %v", got, err)
	}
}

func TestDeleteWorldKeepsUserFilesWithoutRevivingWorld(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	syncWorldFoldersFromStore(root, "worlds", []byte(`[{"key":"live"}]`))
	id := worldIDForRecord(worldRecordLite{Key: "live"})
	dir, ok := findWorldDir(root, id)
	if !ok {
		t.Fatal("missing world")
	}
	var keep []string
	for _, rel := range []string{"my.png", "my-notes/.tmp-45", "photos/family.png", "layouts/notes.txt", "assets/readme", "snapshot.pack.staging.my-notes", ".tmp-personal"} {
		keep = append(keep, testSaveFile(t, dir, rel, "personal"))
	}
	empty := filepath.Join(dir, "photos", "my-empty-folder")
	if err := os.Mkdir(empty, 0755); err != nil {
		t.Fatal(err)
	}
	if err := prepareSaveDirectory(root); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: root, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()
	world := srv.URL + worldDataPrefix + "worlds/" + id
	if code, body := doReq(t, "DELETE", world, ""); code != 200 {
		t.Fatalf("delete: %d %s", code, body)
	}
	if code, _ := doReq(t, "PUT", world+"/snapshot/pack", "stale"); code != http.StatusConflict {
		t.Fatalf("late upload revived deleted world: %d", code)
	}
	if err := prepareSaveDirectory(root); err != nil {
		t.Fatal(err)
	}
	for _, file := range keep {
		if got, err := os.ReadFile(file); err != nil || string(got) != "personal" {
			t.Errorf("user file changed: %s (%s, %v)", file, got, err)
		}
	}
	if info, err := os.Stat(empty); err != nil || !info.IsDir() {
		t.Fatal("empty personal folder removed", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "world.json")); !os.IsNotExist(err) {
		t.Fatal("world record remains")
	}
	_, stats, err := listManagedFiles(root)
	if _, ok := findWorldDir(root, id); ok || len(listWorldFolders(root)) > 0 || stats.Worlds != 0 || err != nil {
		t.Fatalf("user files counted as a world: %+v, %v", stats, err)
	}
}

func TestDeleteWorldAfterResourcesAlreadyRemoved(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	syncWorldFoldersFromStore(root, "worlds", []byte(`[{"key":"live"}]`))
	id := worldIDForRecord(worldRecordLite{Key: "live"})
	dir, ok := findWorldDir(root, id)
	if !ok {
		t.Fatal("missing world")
	}
	// 前端可在请求删除整个世界前，先逐个删除专属资产、照片和城图。
	for _, name := range []string{"assets", "photos", "layouts"} {
		if err := os.Mkdir(filepath.Join(dir, name), 0755); err != nil {
			t.Fatal(err)
		}
	}
	if err := deleteWorldFiles(root, id, dir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("world with empty managed folders left behind: %v", err)
	}
}

func TestDeleteWorldCannotOverwriteSharedFiles(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	asset := "shared asset"
	hash := sha256HexBytes([]byte(asset))
	syncWorldFoldersFromStore(root, "worlds", []byte(`[{"key":"live"},{"key":"other","state":{"map":"`+hash+`"},"evidence":{"notes":[{"photo":{"id":"shared"}}]}}]`))
	id := worldIDForRecord(worldRecordLite{Key: "live"})
	dir, ok := findWorldDir(root, id)
	if !ok {
		t.Fatal("missing world")
	}
	source := testSaveFile(t, dir, "assets/"+hash, asset)
	target := testSaveFile(t, v2SharedBlobsDir(root), hash, "unexpected")
	writeV1KV(t, dir, "photos", "shared", []byte(`"image"`))
	if err := deleteWorldFiles(root, id, dir); err == nil {
		t.Fatal("accepted conflicting shared asset")
	}
	for file, expected := range map[string]string{source: asset, target: "unexpected"} {
		if got, err := os.ReadFile(file); err != nil || string(got) != expected {
			t.Fatalf("changed %s: %s, %v", file, got, err)
		}
	}
	testSaveFile(t, v2SharedBlobsDir(root), hash, asset)
	if err := deleteWorldFiles(root, id, dir); err != nil {
		t.Fatal(err)
	}
	photo := filepath.Join(v2GlobalStoreDir(root, "photos"), kvFileName("shared"))
	if _, raw, err := readSaveRecord(photo); err != nil || string(raw) != `"image"` {
		t.Fatalf("shared photo lost: %s %v", raw, err)
	}
}
