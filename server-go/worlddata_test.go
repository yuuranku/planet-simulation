package main

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/http/httptest"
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
	return resp.StatusCode, string(data)
}

func TestWorldDataPingAndBlob(t *testing.T) {
	srv := dataTestServer(t)
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/ping", ""); code != 200 || body != "ok" {
		t.Fatalf("ping = %d %q", code, body)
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
	if code, _ := doReq(t, "HEAD", blobURL, ""); code != 200 {
		t.Fatalf("HEAD 应 200，got %d", code)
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
}

func TestWorldDataKV(t *testing.T) {
	srv := dataTestServer(t)
	kvURL := srv.URL + "/__planet_data__/kv/entities/" + "w-abc%7C%E4%B8%AD%E6%96%87%2F%E9%94%AE"
	if code, _ := doReq(t, "PUT", kvURL, `{"v":1}`); code != 201 {
		t.Fatalf("kv 写入应 201，got %d", code)
	}
	if code, body := doReq(t, "GET", kvURL, ""); code != 200 || body != `{"v":1}` {
		t.Fatalf("kv 读回 = %d %q", code, body)
	}
	if code, body := doReq(t, "GET", srv.URL+"/__planet_data__/kv/entities", ""); code != 200 || !strings.Contains(body, "中文/键") {
		t.Fatalf("kv 列表 = %d %q", code, body)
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
