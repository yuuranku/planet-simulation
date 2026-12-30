package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func dataTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	h := &handler{dataDir: t.TempDir(), handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func doReq(t *testing.T, method, url, body string) (int, string) {
	t.Helper()
	code, data, _ := doReqWithHeaders(t, method, url, body)
	return code, data
}

func doReqWithHeaders(t *testing.T, method, url, body string) (int, string, http.Header) {
	t.Helper()
	var rdr io.Reader
	if body != "" {
		rdr = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, url, rdr)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(data), resp.Header
}

func TestSimulationIsolationHeaders(t *testing.T) {
	static := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusOK) })
	srv := httptest.NewServer(&handler{handler: static})
	defer srv.Close()
	for _, path := range []string{"/", "/engine/", "/engine/core/worker.js?build=1", "/engine/core/market-workers.js?build=1"} {
		status, _, headers := doReqWithHeaders(t, http.MethodGet, srv.URL+path, "")
		if status != http.StatusOK {
			t.Fatalf("%s returned %d", path, status)
		}
		if headers.Get("Cross-Origin-Opener-Policy") != "same-origin" || headers.Get("Cross-Origin-Embedder-Policy") != "require-corp" {
			t.Fatalf("missing worker isolation on %s: %v", path, headers)
		}
	}
}

func TestImportLockWaitsForPreviousStreamToClose(t *testing.T) {
	current, target := t.TempDir(), t.TempDir()
	h := &handler{dataDir: current, defaultDataDir: current, configPath: filepath.Join(t.TempDir(), "settings.json")}
	defer h.releaseSaveDirectory()
	raw, _ := json.Marshal(storageSetRequest{Mode: "switch", Path: target})
	synctest.Test(t, func(t *testing.T) {
		const base = "http://127.0.0.1" + worldDataPrefix
		start := func() (*httptest.ResponseRecorder, context.CancelFunc) {
			ctx, cancel := context.WithCancel(context.Background())
			w := httptest.NewRecorder()
			go h.ServeHTTP(w, httptest.NewRequestWithContext(ctx, http.MethodPost, base+"import-lock", nil))
			synctest.Wait()
			return w, cancel
		}
		change := func() int {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, base+"location/set", strings.NewReader(string(raw))))
			return w.Code
		}
		first, cancelFirst := start()
		defer cancelFirst()
		if !first.Flushed || first.Code != 200 {
			t.Fatal("first stream failed to acquire import lock")
		}
		other, cancelOther := start()
		defer cancelOther()
		time.Sleep(200 * time.Millisecond)
		synctest.Wait()
		if other.Code != 409 || change() != 409 || h.currentDataDir() != current {
			t.Fatal("a competing window must not import or change directories")
		}

		// 在 Edge 中，body.cancel() 的 Promise 先于服务端收到断开通知完成。
		next, cancelNext := start()
		defer cancelNext()
		if next.Flushed {
			t.Fatal("second stream acquired while the first was still active")
		}
		time.AfterFunc(2*time.Millisecond, cancelFirst)
		time.Sleep(3 * time.Millisecond)
		synctest.Wait()
		if !next.Flushed || next.Code != 200 {
			t.Fatalf("immediate reimport was rejected: %d", next.Code)
		}
		time.AfterFunc(2*time.Millisecond, cancelNext)
		if status := change(); status != 200 || h.currentDataDir() != target {
			t.Fatalf("immediate directory switch failed: %d", status)
		}
	})
}

func TestWorldDataPingAndBlob(t *testing.T) {
	srv := dataTestServer(t)
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/ping", ""); code != 200 || body != "ok" {
		t.Fatalf("ping = %d %q", code, body)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/blob", ""); code != 200 || body != "[]" {
		t.Fatalf("空 blob 列表 = %d %q", code, body)
	}
	payload := "hello world-data"
	sum := sha256.Sum256([]byte(payload))
	name := hex.EncodeToString(sum[:])
	blobURL := srv.URL + "/__planet_data__/blob/" + name

	if code, _ := doReq(t, "PUT", blobURL, "tampered"); code != 422 {
		t.Fatalf("摘要不符应 422，got %d", code)
	}
	if code, _ := doReq(t, "PUT", blobURL, payload); code != 201 {
		t.Fatalf("写入应 201，got %d", code)
	}
	if code, body := doReq(t, "GET", blobURL, ""); code != 200 || body != payload {
		t.Fatalf("读回 = %d %q", code, body)
	}
	if code, _, hdr := doReqWithHeaders(t, "HEAD", blobURL, ""); code != 200 || hdr.Get("Content-Length") != strconv.Itoa(len(payload)) {
		t.Fatalf("HEAD 应 200 且带正确长度，got %d len=%q", code, hdr.Get("Content-Length"))
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/blob", ""); code != 200 || !strings.Contains(body, name) {
		t.Fatalf("blob 列表应包含已写入摘要，got %d %q", code, body)
	}
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/blob/not-a-hash", payload); code != 400 {
		t.Fatalf("非法块名应 400，got %d", code)
	}
	if code, _ := doReq(t, "DELETE", blobURL, ""); code != 200 {
		t.Fatalf("删除应 200，got %d", code)
	}
	if code, _ := doReq(t, "GET", blobURL, ""); code != 404 {
		t.Fatalf("删除后应 404，got %d", code)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/blob", ""); code != 200 || body != "[]" {
		t.Fatalf("删除后 blob 列表应为空，got %d %q", code, body)
	}
}

func TestPartialInventory(t *testing.T) {
	dir := t.TempDir()
	srv := httptest.NewServer(&handler{dataDir: dir, handler: http.NotFoundHandler()})
	defer srv.Close()
	url := srv.URL + "/__planet_data__/kv/snapshots"
	if code, _ := doReq(t, "PUT", url+"/healthy", "{}"); code != 201 {
		t.Fatal(code)
	}
	if err := os.WriteFile(filepath.Join(dir, "snapshots", kvFileName("broken")), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, query := range []string{"", "?values=1"} {
		code, body, header := doReqWithHeaders(t, "GET", url+query, "")
		if code != 200 || header.Get("X-Planet-Incomplete") != "1" || !strings.Contains(body, "healthy") {
			t.Fatalf("missing partial inventory warning or healthy entry: %d %v %s", code, header, body)
		}
	}
}

func TestWorldStoreListsRecoverableBackups(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(&handler{dataDir: root})
	defer srv.Close()
	url := srv.URL + worldDataPrefix + "kv/world-store"
	if code, _ := doReq(t, "PUT", url+"/worlds", "[]"); code != http.StatusCreated {
		t.Fatal(code)
	}
	primary := filepath.Join(v2GlobalStoreDir(root, "world-store"), kvFileName("worlds"))
	backup := primary + ".bak"
	checkList := func(wantKey bool) {
		t.Helper()
		for _, query := range []string{"", "?values=1"} {
			code, body, header := doReqWithHeaders(t, "GET", url+query, "")
			present := strings.Count(body, `"worlds"`) == 1
			complete := header.Get("X-Planet-Incomplete") != "1"
			if code != 200 || present != wantKey || complete != wantKey {
				t.Errorf("inventory %s: status %d, body %q, headers %v", query, code, body, header)
			}
		}
	}
	// 旧备份和无关文件不会遮住主记录，也不影响清单的完整性。
	if err := os.WriteFile(filepath.Join(filepath.Dir(primary), "notes.json.bak"), []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(backup, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	checkList(true)
	if err := os.Rename(primary, backup); err != nil {
		t.Fatal(err)
	}
	checkList(true)
	if code, body := doReq(t, "GET", url+"/worlds", ""); code != 200 || body != "[]" {
		t.Errorf("backup read: %d %q", code, body)
	}
	// 读坏备份时不得误判世界库为空，也不能通过条件写覆盖仅存的恢复点。
	for _, malformed := range []string{"{", `{"k":"worlds"}`, `{"k":"worlds","v":null}`, `{"k":"worlds","v":false}`} {
		if err := os.WriteFile(backup, []byte(malformed), 0600); err != nil {
			t.Fatal(err)
		}
		checkList(false)
		if code, _ := doReq(t, "GET", url+"/worlds", ""); code != http.StatusInternalServerError {
			t.Errorf("corrupt backup returned %d", code)
		}
	}
	req, err := http.NewRequest("PUT", url+"/worlds", strings.NewReader("[]"))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-Planet-Prior", "-")
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusPreconditionFailed {
		t.Errorf("conditional insert with corrupt backup returned %d", resp.StatusCode)
	}
}

func TestWorldDataKV(t *testing.T) {
	srv := dataTestServer(t)
	if code, body, hdr := doReqWithHeaders(t, "GET", srv.URL+"/__planet_data__/kv/entities", ""); code != 200 || body != "[]" || hdr.Get("Content-Type") != "application/json" {
		t.Fatalf("空 kv 列表 = %d %q ct=%q", code, body, hdr.Get("Content-Type"))
	}
	kvURL := srv.URL + "/__planet_data__/kv/entities/" + "w-abc%7C%E4%B8%AD%E6%96%87%2F%E9%94%AE"
	if code, _ := doReq(t, "PUT", kvURL, `{"v":1}`); code != 201 {
		t.Fatalf("kv 写入应 201，got %d", code)
	}
	if code, body := doReq(t, "GET", kvURL, ""); code != 200 || body != `{"v":1}` {
		t.Fatalf("kv 读回 = %d %q", code, body)
	}
	// 回归：同键覆盖写同长度不同内容不得被跳过。
	if code, _ := doReq(t, "PUT", kvURL, `{"v":2}`); code != 201 {
		t.Fatalf("kv 同长度覆盖写应 201，got %d", code)
	}
	if code, body := doReq(t, "GET", kvURL, ""); code != 200 || body != `{"v":2}` {
		t.Fatalf("kv 同长度覆盖写读回 = %d %q", code, body)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/entities", ""); code != 200 || !strings.Contains(body, "中文/键") {
		t.Fatalf("kv 列表 = %d %q", code, body)
	}
	// 批量读取 ?values=1 返回键值与 SHA-256 摘要
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/entities?values=1", ""); code != 200 {
		t.Fatalf("kv 批量读 = %d %q", code, body)
	} else {
		var items []kvListItem
		if err := json.Unmarshal([]byte(body), &items); err != nil {
			t.Fatalf("kv 批量读 JSON 解析失败: %v", err)
		}
		if len(items) != 1 || items[0].Key != "w-abc|中文/键" || items[0].Value != `{"v":2}` {
			t.Fatalf("kv 批量读内容异常: %+v", items)
		}
		wantSum := sha256.Sum256([]byte(`{"v":2}`))
		if items[0].SHA256 != hex.EncodeToString(wantSum[:]) {
			t.Fatalf("kv 批量读摘要异常: got %s want %s", items[0].SHA256, hex.EncodeToString(wantSum[:]))
		}
	}
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/"+strings.Repeat(".", 3)+"/x", "v"); code != 400 {
		t.Fatalf("非法仓名应 400，got %d", code)
	}
	if code, _ := doReq(t, "DELETE", kvURL, ""); code != 200 {
		t.Fatalf("kv 删除应 200，got %d", code)
	}
	if code, _ := doReq(t, "GET", kvURL, ""); code != 404 {
		t.Fatalf("kv 删除后应 404，got %d", code)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/photos/phmissing", ""); code != http.StatusNoContent || len(body) != 0 {
		t.Fatalf("首次照片查重应无内容，got %d %q", code, body)
	}
}

func TestWorldDataCrossServerPersistence(t *testing.T) {
	sharedDir := t.TempDir()
	h1 := &handler{dataDir: sharedDir, handler: http.NotFoundHandler()}
	srv1 := httptest.NewServer(h1)

	payload := "persisted-map-bytes"
	sum := sha256.Sum256([]byte(payload))
	hash := hex.EncodeToString(sum[:])

	if code, _ := doReq(t, "PUT", srv1.URL+"/__planet_data__/blob/"+hash, payload); code != 201 {
		t.Fatalf("srv1 blob PUT = %d", code)
	}
	if code, _ := doReq(t, "PUT", srv1.URL+"/__planet_data__/kv/world-store/worlds", `[{"key":"k1","name":"Test"}]`); code != 201 {
		t.Fatalf("srv1 kv PUT = %d", code)
	}
	srv1.Close()

	// 换新服务实例（不同监听端口）重启并指向同一 dataDir
	h2 := &handler{dataDir: sharedDir, handler: http.NotFoundHandler()}
	srv2 := httptest.NewServer(h2)
	defer srv2.Close()

	if code, body := doReq(t, "GET", srv2.URL+"/__planet_data__/blob/"+hash, ""); code != 200 || body != payload {
		t.Fatalf("srv2 blob GET = %d %q", code, body)
	}
	if code, body := doReq(t, "GET", srv2.URL+"/__planet_data__/kv/world-store/worlds", ""); code != 200 || body != `[{"key":"k1","name":"Test"}]` {
		t.Fatalf("srv2 kv GET = %d %q", code, body)
	}
}

func TestWorldDataDirectoryGuardAndCorruptKV(t *testing.T) {
	dir := t.TempDir()
	srv := httptest.NewServer(&handler{dataDir: dir, handler: http.NotFoundHandler()})
	defer srv.Close()

	doReqDir := func(method, targetURL, body, dirHeader string) int {
		var rdr io.Reader
		if body != "" {
			rdr = strings.NewReader(body)
		}
		req, err := http.NewRequest(method, targetURL, rdr)
		if err != nil {
			t.Fatal(err)
		}
		if dirHeader != "" {
			req.Header.Set("X-Planet-Directory", dirHeader)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		_, _ = io.ReadAll(resp.Body)
		return resp.StatusCode
	}

	payload := "guarded-blob"
	sum := sha256.Sum256([]byte(payload))
	hash := hex.EncodeToString(sum[:])
	blobURL := srv.URL + "/__planet_data__/blob/" + hash
	kvURL := srv.URL + "/__planet_data__/kv/entities/k1"

	// 写入不匹配 X-Planet-Directory 时必须 409 拒绝
	if code := doReqDir("PUT", blobURL, payload, "/wrong/dir"); code != http.StatusConflict {
		t.Fatalf("PUT blob with wrong dir should 409, got %d", code)
	}
	if code := doReqDir("PUT", blobURL, payload, dir); code != http.StatusCreated {
		t.Fatalf("PUT blob with matching dir should 201, got %d", code)
	}
	if code := doReqDir("DELETE", blobURL, "", "/wrong/dir"); code != http.StatusConflict {
		t.Fatalf("DELETE blob with wrong dir should 409, got %d", code)
	}
	if code, body := doReq(t, "GET", blobURL, ""); code != 200 || body != payload {
		t.Fatalf("blob should still exist after rejected delete: %d %q", code, body)
	}

	if code := doReqDir("PUT", kvURL, `{"ok":true}`, dir); code != http.StatusCreated {
		t.Fatalf("PUT kv with matching dir should 201, got %d", code)
	}
	if code := doReqDir("DELETE", kvURL, "", "/wrong/dir"); code != http.StatusConflict {
		t.Fatalf("DELETE kv with wrong dir should 409, got %d", code)
	}
	if code, body := doReq(t, "GET", kvURL, ""); code != 200 || body != `{"ok":true}` {
		t.Fatalf("kv should still exist after rejected delete: %d %q", code, body)
	}

	// 缺少 "v" 字段的损坏 KV 磁盘记录必须返回 500，不能静默回传空串
	corruptPath := filepath.Join(dir, "entities", kvFileName("corrupt"))
	if err := os.WriteFile(corruptPath, []byte(`{"k":"corrupt"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if code, _ := doReq(t, "GET", srv.URL+"/__planet_data__/kv/entities/corrupt", ""); code != http.StatusInternalServerError {
		t.Fatalf("GET corrupt kv without v field should 500, got %d", code)
	}
}

func TestWorldDataInvalidUTF8KeyAndReservedContentsStore(t *testing.T) {
	srv := dataTestServer(t)
	// R2-01: 非法 UTF-8 键名必须被 400 拒绝，不能落盘毒化整仓。
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/entities/bad%FFkey", `{"a":1}`); code != http.StatusBadRequest {
		t.Fatalf("PUT invalid UTF-8 key should 400, got %d", code)
	}
	if code, body, hdr := doReqWithHeaders(t, "GET", srv.URL+"/__planet_data__/kv/entities", ""); code != 200 || body != "[]" || hdr.Get("X-Planet-Incomplete") != "" {
		t.Fatalf("invalid key write must not poison store: %d %q hdr=%v", code, body, hdr)
	}
	// 合法的 snapshots/versions 复合键（含 \x00 分隔符）必须可正常读写。
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/versions/w1%001.4.11%00hv1", `{"ok":1}`); code != http.StatusCreated {
		t.Fatalf("PUT NUL-separated composite key should 201, got %d", code)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/versions/w1%001.4.11%00hv1", ""); code != 200 || body != `{"ok":1}` {
		t.Fatalf("GET NUL-separated composite key failed: %d %q", code, body)
	}
	// R2-03: 保留目录名 contents 禁止作为 KV 仓写入。
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/contents/foo", `{"a":1}`); code != http.StatusBadRequest {
		t.Fatalf("PUT reserved store contents should 400, got %d", code)
	}
}

func TestWorldDataDirectoryHeaderOnReadAndWindowsCase(t *testing.T) {
	dir := t.TempDir()
	srv := httptest.NewServer(&handler{dataDir: dir, handler: http.NotFoundHandler()})
	defer srv.Close()

	payload := "dir-read-guard"
	sum := sha256.Sum256([]byte(payload))
	hash := hex.EncodeToString(sum[:])
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/blob/"+hash, payload); code != http.StatusCreated {
		t.Fatalf("PUT blob=%d", code)
	}
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/entities/k1", `{"ok":1}`); code != http.StatusCreated {
		t.Fatalf("PUT kv=%d", code)
	}
	reqWrong, _ := http.NewRequest("GET", srv.URL+"/__planet_data__/kv/entities/k1", nil)
	reqWrong.Header.Set("X-Planet-Directory", "/wrong/dir")
	respWrong, err := http.DefaultClient.Do(reqWrong)
	if err != nil {
		t.Fatal(err)
	}
	respWrong.Body.Close()
	if respWrong.StatusCode != http.StatusConflict {
		t.Fatalf("GET kv with mismatched X-Planet-Directory should 409, got %d", respWrong.StatusCode)
	}
	reqBlobWrong, _ := http.NewRequest("GET", srv.URL+"/__planet_data__/blob/"+hash, nil)
	reqBlobWrong.Header.Set("X-Planet-Directory", "/wrong/dir")
	respBlobWrong, err := http.DefaultClient.Do(reqBlobWrong)
	if err != nil {
		t.Fatal(err)
	}
	respBlobWrong.Body.Close()
	if respBlobWrong.StatusCode != http.StatusConflict {
		t.Fatalf("GET blob with mismatched X-Planet-Directory should 409, got %d", respBlobWrong.StatusCode)
	}
}

func TestWorldDataBackupRecoveryAndCorruptBlobSelfHeal(t *testing.T) {
	dir := t.TempDir()
	if err := ensureV2Layout(dir); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(&handler{dataDir: dir, handler: http.NotFoundHandler()})
	defer srv.Close()

	// 1. A-21 & A-23: 模拟崩溃留下孤儿 .json.bak 和残留临时文件，读接口与启动恢复均应自动兜底。
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/world-store/worlds", `[{"key":"earth"}]`); code != http.StatusCreated {
		t.Fatalf("PUT worlds=%d", code)
	}
	orig := filepath.Join(v2GlobalStoreDir(dir, "world-store"), kvFileName("worlds"))
	bak := orig + ".bak"
	if err := os.Rename(orig, bak); err != nil {
		t.Fatal(err)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/world-store/worlds", ""); code != http.StatusOK || body != `[{"key":"earth"}]` {
		t.Fatalf("GET should recover from orphan .bak: code=%d body=%q", code, body)
	}
	staleTmp := filepath.Join(v2SharedBlobsDir(dir), ".blob-tmp-1234567890")
	_ = os.MkdirAll(filepath.Dir(staleTmp), 0o755)
	_ = os.WriteFile(staleTmp, []byte("junk"), 0o644)
	recoverAndCleanupDataDir(dir)
	if _, err := os.Stat(orig); err != nil {
		t.Fatalf("recoverAndCleanupDataDir should restore orig json: %v", err)
	}
	if _, err := os.Stat(staleTmp); !os.IsNotExist(err) {
		t.Fatalf("recoverAndCleanupDataDir should clean stale tmp file")
	}

	// 2. A-22: 磁盘 blob 发生同长位翻转损坏后，重新 PUT 合法副本必须覆写自愈。
	payload := "good-blob-content-123456"
	sum := sha256.Sum256([]byte(payload))
	hash := hex.EncodeToString(sum[:])
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/blob/"+hash, payload); code != http.StatusCreated {
		t.Fatalf("PUT blob=%d", code)
	}
	blobPath := filepath.Join(v2SharedBlobsDir(dir), hash)
	corrupt := "XXXX-blob-content-123456"
	if len(corrupt) != len(payload) {
		t.Fatal("test lengths must match")
	}
	if err := os.WriteFile(blobPath, []byte(corrupt), 0o644); err != nil {
		t.Fatal(err)
	}
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/blob/"+hash, payload); code != http.StatusCreated {
		t.Fatalf("re-PUT blob=%d", code)
	}
	if code, got := doReq(t, "GET", srv.URL+"/__planet_data__/blob/"+hash, ""); code != http.StatusOK || got != payload {
		t.Fatalf("corrupt same-size blob was not self-healed: code=%d got=%q", code, got)
	}
}

func TestWorldDataConditionalDeleteOriginAndMutableCache(t *testing.T) {
	dir := t.TempDir()
	staticHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})
	srv := httptest.NewServer(&handler{dataDir: dir, handler: staticHandler, build: []byte("1721pass14")})
	defer srv.Close()

	// 1. A-26: 条件 DELETE 支持 X-Planet-Prior 乐观锁，防止误删并发更新的新值。
	if code, _ := doReq(t, "PUT", srv.URL+"/__planet_data__/kv/entities/e1", `{"v":2}`); code != http.StatusCreated {
		t.Fatalf("PUT e1=%d", code)
	}
	reqBadPrior, _ := http.NewRequest("DELETE", srv.URL+"/__planet_data__/kv/entities/e1", nil)
	reqBadPrior.Header.Set("X-Planet-Prior", "0000000000000000000000000000000000000000000000000000000000000000")
	respBad, err := http.DefaultClient.Do(reqBadPrior)
	if err != nil {
		t.Fatal(err)
	}
	respBad.Body.Close()
	if respBad.StatusCode != http.StatusPreconditionFailed {
		t.Fatalf("DELETE with wrong X-Planet-Prior should 412, got %d", respBad.StatusCode)
	}
	v2Sum := sha256.Sum256([]byte(`{"v":2}`))
	reqGoodPrior, _ := http.NewRequest("DELETE", srv.URL+"/__planet_data__/kv/entities/e1", nil)
	reqGoodPrior.Header.Set("X-Planet-Prior", hex.EncodeToString(v2Sum[:]))
	respGood, err := http.DefaultClient.Do(reqGoodPrior)
	if err != nil {
		t.Fatal(err)
	}
	respGood.Body.Close()
	if respGood.StatusCode != http.StatusOK {
		t.Fatalf("DELETE with matching X-Planet-Prior should 200, got %d", respGood.StatusCode)
	}

	// 2. A-26: 跨站 Origin 写/删必须返回 403。
	reqEvil, _ := http.NewRequest("DELETE", srv.URL+"/__planet_data__/kv/entities/e1", nil)
	reqEvil.Header.Set("Origin", "https://evil.example")
	respEvil, err := http.DefaultClient.Do(reqEvil)
	if err != nil {
		t.Fatal(err)
	}
	respEvil.Body.Close()
	if respEvil.StatusCode != http.StatusForbidden {
		t.Fatalf("DELETE from non-loopback Origin should 403, got %d", respEvil.StatusCode)
	}

	// 3. A-26: 可变清单 /__mods/sw.js 与 /mod-catalog.json 即使带 ?v= 也绝不能标为 immutable。
	for _, p := range []string{"/__mods/sw.js?v=1", "/mod-catalog.json?v=1"} {
		resp, err := http.Get(srv.URL + p)
		if err != nil {
			t.Fatal(err)
		}
		cc := resp.Header.Get("Cache-Control")
		resp.Body.Close()
		if cc != "no-cache" {
			t.Fatalf("%s must use no-cache, got %q", p, cc)
		}
	}
}
