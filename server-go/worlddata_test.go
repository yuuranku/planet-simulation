package main

import (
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
