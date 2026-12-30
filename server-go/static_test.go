package main

import (
	"mime"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStaticFileHeaders(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"index.html", "app.js", "font.woff2", "kernel.wasm", "mod-catalog.json", "manifest.json"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("0123456789"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	h := &handler{handler: http.FileServer(http.Dir(root))}
	request := func(path, byteRange, modified string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "http://127.0.0.1"+path, nil)
		if byteRange != "" {
			req.Header.Set("Range", byteRange)
		}
		if modified != "" {
			req.Header.Set("If-Modified-Since", modified)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	for _, tc := range []struct {
		path, byteRange, contentType string
		code                         int
		immutable                    bool
	}{
		{"/?v=1", "", "text/html", 200, false},
		{"/app.js?v=", "", "text/javascript", 200, false},
		{"/app.js?build=42", "", "text/javascript", 200, true},
		{"/kernel.wasm?v=1", "bytes=1-4", "application/wasm", 206, false},
		{"/kernel.wasm?v=1", "bytes=0-1,5-7", "multipart/byteranges", 206, false},
		{"/font.woff2", "", "font/woff2", 200, false},
		{"/mod-catalog.json?build=1", "", "application/json", 200, false},
		{"/manifest.json?v=1", "", "application/json", 200, false},
		{"/absent.js?v=1", "", "text/plain", 404, false},
		{"/app.js?v=1", "bytes=100-101", "text/plain", 416, false},
	} {
		rec := request(tc.path, tc.byteRange, "")
		contentType, _, err := mime.ParseMediaType(rec.Header().Get("Content-Type"))
		cache := rec.Header().Get("Cache-Control")
		if rec.Code != tc.code || err != nil || contentType != tc.contentType ||
			strings.Contains(cache, "immutable") != tc.immutable || (!tc.immutable && cache != "no-cache") {
			t.Errorf("GET %s %s: status %d, content type %q, cache %q", tc.path, tc.byteRange, rec.Code, contentType, cache)
		}
	}
	first := request("/app.js?v=1", "", "")
	repeated := request("/app.js?v=1", "", first.Header().Get("Last-Modified"))
	if repeated.Code != http.StatusNotModified || !strings.Contains(repeated.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("versioned JS revalidation failed: %d %v", repeated.Code, repeated.Header())
	}
}
