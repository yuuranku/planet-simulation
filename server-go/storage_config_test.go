package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func putTestBlob(t *testing.T, srvURL string, payload []byte) string {
	t.Helper()
	sum := sha256.Sum256(payload)
	name := hex.EncodeToString(sum[:])
	req, err := http.NewRequest(http.MethodPut, srvURL+"/__planet_data__/blob/"+name, bytes.NewReader(payload))
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("PUT blob status=%d, want 201", resp.StatusCode)
	}
	return name
}

func putTestKV(t *testing.T, srvURL, store, key, value string) {
	t.Helper()
	req, err := http.NewRequest(http.MethodPut, srvURL+"/__planet_data__/kv/"+store+"/"+key, strings.NewReader(value))
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("PUT kv %s/%s status=%d, want 201", store, key, resp.StatusCode)
	}
}

func postJSON(t *testing.T, url string, body any, origin string) (int, []byte) {
	t.Helper()
	raw, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var buf bytes.Buffer
	_, _ = buf.ReadFrom(resp.Body)
	return resp.StatusCode, buf.Bytes()
}

func TestStorageLocationInspectAndValidation(t *testing.T) {
	root := t.TempDir()
	defDir := filepath.Join(root, "world-data")
	cfgPath := filepath.Join(root, "state", storageConfigFileName)
	h := &handler{
		dataDir:        defDir,
		defaultDataDir: defDir,
		configPath:     cfgPath,
		handler:        http.NotFoundHandler(),
	}
	srv := httptest.NewServer(h)
	defer h.releaseSaveDirectory()
	defer srv.Close()

	// 1. 相对路径拒绝
	code, raw := postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: "relative/saves"}, srv.URL)
	if code != http.StatusOK {
		t.Fatalf("inspect relative status=%d", code)
	}
	var resp storageInspectResponse
	if err := json.Unmarshal(raw, &resp); err != nil || resp.Valid {
		t.Fatalf("相对路径应拒绝: %s", string(raw))
	}

	// 2. 根目录拒绝
	rootPath := "/"
	if runtime.GOOS == "windows" {
		rootPath = filepath.VolumeName(root) + `\`
	}
	_, raw = postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: rootPath}, srv.URL)
	resp = storageInspectResponse{}
	_ = json.Unmarshal(raw, &resp)
	if resp.Valid {
		t.Fatalf("系统根目录应拒绝: %s", string(raw))
	}

	// 3. 子目录与父目录嵌套冲突拒绝
	_, raw = postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: filepath.Join(defDir, "nested")}, srv.URL)
	resp = storageInspectResponse{}
	_ = json.Unmarshal(raw, &resp)
	if resp.Valid || !resp.NestedConflict {
		t.Fatalf("子目录嵌套应拒绝: %s", string(raw))
	}
	_, raw = postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: root}, srv.URL)
	resp = storageInspectResponse{}
	_ = json.Unmarshal(raw, &resp)
	if resp.Valid || !resp.NestedConflict {
		t.Fatalf("父目录包含当前目录应拒绝: %s", string(raw))
	}

	// 4. 普通文件作为路径拒绝
	plainFile := filepath.Join(root, "not-a-dir.txt")
	if err := os.WriteFile(plainFile, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, raw = postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: plainFile}, srv.URL)
	resp = storageInspectResponse{}
	_ = json.Unmarshal(raw, &resp)
	if resp.Valid {
		t.Fatalf("普通文件路径应拒绝: %s", string(raw))
	}

	// 5. 合法尚未创建的空子目录应通过且可写
	okTarget := filepath.Join(root, "custom-saves")
	_, raw = postJSON(t, srv.URL+"/__planet_data__/location/inspect", storageInspectRequest{Path: okTarget}, srv.URL)
	resp = storageInspectResponse{}
	_ = json.Unmarshal(raw, &resp)
	if !resp.Valid || !resp.Writable || resp.HasExistingData {
		t.Fatalf("合法新目录应通过: %s", string(raw))
	}
}

func TestStorageLocationMigrateKeepBackupAndCleanup(t *testing.T) {
	root := t.TempDir()
	defDir := filepath.Join(root, "world-data")
	cfgPath := filepath.Join(root, "state", storageConfigFileName)
	h := &handler{
		dataDir:        defDir,
		defaultDataDir: defDir,
		configPath:     cfgPath,
		handler:        http.NotFoundHandler(),
	}
	srv := httptest.NewServer(h)
	defer h.releaseSaveDirectory()
	defer srv.Close()

	blobA := putTestBlob(t, srv.URL, []byte("planet-terrain-chunk-A"))
	putTestKV(t, srv.URL, "world-store", "worlds", `[{"key":"w1","name":"沧溟"},{"key":"w2","name":"玄洲"}]`)
	putTestKV(t, srv.URL, "city-layouts", "c1", `{"note":"主城"}`)
	// 放一个用户无关文件，确保迁移与清理绝不触碰它
	userNote := filepath.Join(defDir, "user-note.txt")
	if err := os.WriteFile(userNote, []byte("keep-me"), 0o644); err != nil {
		t.Fatal(err)
	}

	// 查询当前状态与统计
	locResp, err := http.Get(srv.URL + "/__planet_data__/location")
	if err != nil {
		t.Fatal(err)
	}
	var loc storageLocationResponse
	if err := json.NewDecoder(locResp.Body).Decode(&loc); err != nil {
		t.Fatal(err)
	}
	locResp.Body.Close()
	if loc.IsCustom || loc.Stats.Blobs != 1 || loc.Stats.Records != 2 || loc.Stats.Worlds != 2 {
		t.Fatalf("location 初始统计不符: %+v", loc)
	}

	// 迁移到新目录 B（默认保留旧目录备份）
	dirB := filepath.Join(root, "saves-B")
	code, raw := postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Path: dirB,
		Mode: "migrate",
	}, srv.URL)
	if code != http.StatusOK {
		t.Fatalf("migrate to B status=%d body=%s", code, string(raw))
	}
	var setRes storageSetResponse
	if err := json.Unmarshal(raw, &setRes); err != nil {
		t.Fatal(err)
	}
	if !setRes.OK || setRes.CopiedFiles != 3 || !setRes.KeptBackup || setRes.CleanedOld || !setRes.Location.IsCustom {
		t.Fatalf("migrate 响应异常: %+v", setRes)
	}

	// 核查配置持久化
	savedDir, ok := readStorageConfig(cfgPath)
	if !ok || !sameDirPath(savedDir, dirB) {
		t.Fatalf("storage-config.json 未写入新目录: ok=%v dir=%q", ok, savedDir)
	}

	// 核查通过服务直接从新目录读出原数据
	getBlob, err := http.Get(srv.URL + "/__planet_data__/blob/" + blobA)
	if err != nil || getBlob.StatusCode != http.StatusOK {
		t.Fatalf("迁移后读取 blob 失败: err=%v status=%v", err, getBlob)
	}
	getBlob.Body.Close()

	// 旧目录默认保留备份
	if _, err := os.Stat(filepath.Join(defDir, "contents", blobA)); err != nil {
		t.Fatalf("默认迁移后旧目录应保留备份: %v", err)
	}

	// 尝试往已有数据的旧目录再次 migrate 应被 409 拒装（防覆盖）
	code, _ = postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Path: defDir,
		Mode: "migrate",
	}, srv.URL)
	if code != http.StatusConflict {
		t.Fatalf("向非空存档目录 migrate 应返回 409，实际 %d", code)
	}

	// 在 B 放一个用户无关文件，再迁移到 C 且勾选 cleanupOld=true
	userNoteB := filepath.Join(dirB, "my-readme.txt")
	if err := os.WriteFile(userNoteB, []byte("do-not-delete"), 0o644); err != nil {
		t.Fatal(err)
	}
	dirC := filepath.Join(root, "saves-C")
	code, raw = postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Path:       dirC,
		Mode:       "migrate",
		CleanupOld: true,
	}, srv.URL)
	if code != http.StatusOK {
		t.Fatalf("migrate to C with cleanup status=%d body=%s", code, string(raw))
	}
	setRes = storageSetResponse{}
	_ = json.Unmarshal(raw, &setRes)
	if !setRes.CleanedOld || setRes.KeptBackup {
		t.Fatalf("cleanupOld 生效状态不符: %+v", setRes)
	}
	if _, err := os.Stat(filepath.Join(v2SharedBlobsDir(dirB), blobA)); !os.IsNotExist(err) {
		t.Fatalf("cleanupOld 后旧受管 blob 应已移除")
	}
	if data, err := os.ReadFile(userNoteB); err != nil || string(data) != "do-not-delete" {
		t.Fatalf("cleanupOld 不得删除用户无关文件: err=%v data=%q", err, string(data))
	}
	if _, err := os.Stat(filepath.Join(v2SharedBlobsDir(dirC), blobA)); err != nil {
		t.Fatalf("新目录 C 应包含完整迁移后的 blob: %v", err)
	}
}

func TestStorageLocationSwitchResetAndGuards(t *testing.T) {
	root := t.TempDir()
	defDir := filepath.Join(root, "world-data")
	otherDir := filepath.Join(root, "existing-saves")
	cfgPath := filepath.Join(root, "state", storageConfigFileName)

	// 先往 otherDir 预放一个世界记录
	hSeed := &handler{dataDir: otherDir, defaultDataDir: defDir, handler: http.NotFoundHandler()}
	srvSeed := httptest.NewServer(hSeed)
	putTestKV(t, srvSeed.URL, "world-store", "worlds", `[{"key":"w-other","name":"他乡星"}]`)
	srvSeed.Close()

	h := &handler{
		dataDir:        defDir,
		defaultDataDir: defDir,
		configPath:     cfgPath,
		handler:        http.NotFoundHandler(),
	}
	srv := httptest.NewServer(h)
	defer h.releaseSaveDirectory()
	defer srv.Close()

	// 1. 跨源 Origin 应被 403 拦截
	code, _ := postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{Path: otherDir, Mode: "switch"}, "http://evil.example")
	if code != http.StatusForbidden {
		t.Fatalf("跨源 POST 应返回 403，实际 %d", code)
	}

	// 2. switch 直接切换至 existing-saves，立刻能读到他乡星
	code, raw := postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Path: otherDir,
		Mode: "switch",
	}, srv.URL)
	if code != http.StatusOK {
		t.Fatalf("switch status=%d body=%s", code, string(raw))
	}
	resp, err := http.Get(srv.URL + "/__planet_data__/kv/world-store/worlds")
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("switch 后读取目标目录世界失败: err=%v", err)
	}
	var body bytes.Buffer
	_, _ = body.ReadFrom(resp.Body)
	resp.Body.Close()
	if !strings.Contains(body.String(), "他乡星") {
		t.Fatalf("switch 后未读到目标目录数据: %s", body.String())
	}

	// 3. 恢复默认目录应删除 storage-config.json
	code, raw = postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Reset: true,
		Mode:  "switch",
	}, srv.URL)
	if code != http.StatusOK {
		t.Fatalf("reset status=%d body=%s", code, string(raw))
	}
	if _, err := os.Stat(cfgPath); !os.IsNotExist(err) {
		t.Fatalf("恢复默认位置后应移除 storage-config.json")
	}

	// 4. 环境变量/命令行锁定时拒绝在界面中修改
	h.lockReason = "环境变量 PLANET_WORLD_DATA"
	code, _ = postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{
		Path: otherDir,
		Mode: "switch",
	}, srv.URL)
	if code != http.StatusConflict {
		t.Fatalf("锁定状态下 set 应返回 409，实际 %d", code)
	}
}

func TestDirectoryClaimsAcrossSwitch(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	first, err := claimSaveDirectory(a)
	if err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: a, saveLock: first, defaultDataDir: a, configPath: filepath.Join(t.TempDir(), "settings.json")}
	defer h.releaseSaveDirectory()
	second, err := claimSaveDirectory(b)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	attempt := func(mode string, status int) {
		w := httptest.NewRecorder()
		h.handleLocationSet(w, storageSetRequest{Path: b, Mode: mode})
		if w.Code != status {
			t.Fatalf("%s: %d %s", mode, w.Code, w.Body.String())
		}
	}
	attempt("migrate", 409)
	attempt("switch", 409)
	if h.dataDir != a {
		t.Fatal("changed despite busy target")
	}
	if f, e := claimSaveDirectory(a); e == nil {
		f.Close()
		t.Fatal("lost original lock")
	}
	second.Close()
	attempt("migrate", 200)
	if f, e := claimSaveDirectory(b); e == nil {
		f.Close()
		t.Fatal("target not locked")
	}
	old, err := claimSaveDirectory(a)
	if err != nil {
		t.Fatal(err)
	}
	old.Close()
	h.releaseSaveDirectory()
	reopened, err := claimSaveDirectory(b)
	if err != nil {
		t.Fatal(err)
	}
	reopened.Close()
}

func TestStorageLocationRejectEmptyPathAndRollbackFailedMigrate(t *testing.T) {
	root := t.TempDir()
	defDir := filepath.Join(root, "world-data")
	customDir := filepath.Join(root, "custom-A")
	cfgPath := filepath.Join(root, "state", storageConfigFileName)
	h := &handler{
		dataDir:        customDir,
		defaultDataDir: defDir,
		configPath:     cfgPath,
		handler:        http.NotFoundHandler(),
	}
	srv := httptest.NewServer(h)
	defer h.releaseSaveDirectory()
	defer srv.Close()

	blobA := putTestBlob(t, srv.URL, []byte("rollback-blob-a"))
	putTestKV(t, srv.URL, "world-store", "worlds", `[{"key":"w1","name":"测试星"}]`)

	// R2-04: 未设置 reset=true 且 path 为空，必须返回 400 而不能静默回迁默认目录。
	code, _ := postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{Mode: "migrate"}, srv.URL)
	if code != http.StatusBadRequest {
		t.Fatalf("empty path without reset should 400, got %d", code)
	}
	if !sameDirPath(h.currentDataDir(), customDir) {
		t.Fatalf("dataDir should remain customDir, got %s", h.currentDataDir())
	}

	// R2-02: 构造一个损坏的 blob 让第二次复制触发校验失败，验证第一次成功复制的文件已被回滚清理。
	badSum := sha256.Sum256([]byte("other"))
	badName := hex.EncodeToString(badSum[:])
	if err := os.WriteFile(filepath.Join(customDir, "contents", badName), []byte("corrupted-content"), 0o644); err != nil {
		t.Fatal(err)
	}
	targetDir := filepath.Join(root, "failed-target")
	code, _ = postJSON(t, srv.URL+"/__planet_data__/location/set", storageSetRequest{Path: targetDir, Mode: "migrate"}, srv.URL)
	if code != http.StatusInternalServerError {
		t.Fatalf("migrate with corrupted blob should fail 500, got %d", code)
	}
	if _, err := os.Stat(filepath.Join(targetDir, "contents", blobA)); !os.IsNotExist(err) {
		t.Fatalf("failed migrate must roll back already copied blob %s", blobA)
	}
	files, _, err := listManagedFiles(targetDir)
	if err != nil || len(files) != 0 {
		t.Fatalf("failed migrate targetDir must have 0 managed files, got %d err=%v", len(files), err)
	}
}
