package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	cloneIdentity = "\x001.4.11\x00anchors-1.5.0-species"
	cloneStages   = "|2|1|9|4|{}|polity=11|gv=2&gs=4|creation=first"
	cloneMark     = "|pre-edit=1"
)

func TestSnapshotCloneSignatures(t *testing.T) {
	source := "before" + cloneIdentity + cloneStages
	target := "after" + cloneIdentity + cloneStages + cloneMark
	for _, from := range []string{source, source + cloneMark} {
		if got := cloneSnapshotSource(from, target, worldIDFromSnapshotSignature(target), false); got != worldIDFromSnapshotSignature(source) {
			t.Fatalf("valid source %q rejected", from)
		}
	}
	for _, pair := range [][2]string{
		{source, source + cloneMark},
		{source, strings.TrimSuffix(target, cloneMark)},
		{source, target + cloneMark},
		{source, strings.Replace(target, "1.4.11", "1.5.0", 1)},
		{source, strings.Replace(target, "species", "changed", 1)},
		{source, strings.Replace(target, "gv=2", "gv=1", 1)},
		{source, strings.Replace(target, "first", "other", 1)},
		{source, "earth-personal" + cloneStages + cloneMark},
		{"1703r9:" + source, target},
		{"before" + cloneIdentity, "after" + cloneIdentity + cloneMark},
		{"before\x00\x00rules|1", "after\x00\x00rules|1" + cloneMark},
		{source + cloneMark + cloneMark, target + cloneMark},
	} {
		if cloneSnapshotSource(pair[0], pair[1], worldIDFromSnapshotSignature(pair[1]), false) != "" {
			t.Errorf("unexpected reuse from %q to %q", pair[0], pair[1])
		}
	}
}

func TestSoloSnapshotCloneSignatures(t *testing.T) {
	const base = "w=123&s=731993&r=1088&x=g1-2-0-0%7Ew1-2-3-4&h=8130dcffddd9e495"
	rolled := strings.Replace(base, "%7Ew", "%7Emkoppen%3A1%2Cpoi%3A1%7Ew", 1)
	for _, mark := range []string{"", cloneMark} {
		from := base + cloneIdentity + cloneStages + mark
		to := rolled + cloneIdentity + cloneStages + mark
		for _, pair := range [][2]string{{from, to}, {to, from}} {
			if got := cloneSnapshotSource(pair[0], pair[1], worldIDFromSnapshotSignature(pair[1]), true); got != worldIDFromSnapshotSignature(pair[0]) {
				t.Fatalf("same history rejected: %q", pair)
			}
		}
		for _, bad := range []string{
			strings.Replace(to, "731993", "73", 1), strings.Replace(to, "g1-", "g2-", 1),
			strings.Replace(to, "w1-2", "w3-2", 1), strings.Replace(to, "dd9e", "dd9f", 1),
			strings.Replace(to, "poi%3A1", "poi%3A10000", 1), strings.Replace(to, "x=", "x=s&x=", 1),
			strings.Replace(to, "polity=11", "polity=12", 1), strings.Replace(to, "species", "other", 1),
			strings.Replace(to, "1.4.11", "1.8.0", 1), strings.Replace(to, "creation=first", "creation=next", 1),
			to + cloneMark, strings.Replace(to, "w=123", "earth=1&w=123", 1),
		} {
			if cloneSnapshotSource(from, bad, worldIDFromSnapshotSignature(bad), true) != "" {
				t.Fatalf("different history accepted: %q", bad)
			}
		}
	}
}

func TestSnapshotCloneManifestPublish(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "missing")
	const name = "snapshot.json"
	if err := writeFileInExistingDirAtomic(dir, name, []byte("new"), os.Link); err == nil {
		t.Fatal("published to missing world")
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatal("publishing created a world folder")
	}
	if err := os.WriteFile(filepath.Join(root, name), []byte("existing"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := writeFileInExistingDirAtomic(root, name, []byte("new"), os.Link); !os.IsExist(err) {
		t.Fatalf("expected exclusive publication failure, got %v", err)
	}
	if got, err := os.ReadFile(filepath.Join(root, name)); err != nil || string(got) != "existing" {
		t.Fatalf("existing manifest was changed: %s, %v", got, err)
	}
	if files, err := os.ReadDir(root); err != nil || len(files) != 1 {
		t.Fatalf("temporary file left behind: %v, %v", files, err)
	}
}

func TestSnapshotCloneLifecycle(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	h := &handler{handler: http.NotFoundHandler(), dataDir: root, defaultDataDir: root}
	server := httptest.NewServer(h)
	defer server.Close()
	call := func(method, path string, data []byte, want int, headers ...string) []byte {
		t.Helper()
		req, err := http.NewRequest(method, server.URL+worldDataPrefix+path, bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("X-Planet-Directory", url.PathEscape(root))
		for i := 0; i < len(headers); i += 2 {
			req.Header.Set(headers[i], headers[i+1])
		}
		resp, err := server.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		body, err := io.ReadAll(resp.Body)
		if err != nil || resp.StatusCode != want {
			t.Fatalf("%s %s = %d want %d (%s), err %v", method, path, resp.StatusCode, want, body, err)
		}
		return body
	}
	marshal := func(v any) []byte {
		t.Helper()
		raw, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	var worlds []worldRecordLite
	for _, key := range []string{"before", "after", "again"} {
		worlds = append(worlds, worldRecordLite{Key: key, EngineVersion: "1.4.11", RulesVersion: "anchors-1.5.0-species"})
	}
	call("PUT", "kv/world-store/worlds", marshal(worlds), 201)
	from := "before" + cloneIdentity + cloneStages
	to := "after" + cloneIdentity + cloneStages + cloneMark
	again := "again" + cloneIdentity + cloneStages + cloneMark
	sourceID, targetID := worldIDFromSnapshotSignature(from), worldIDFromSnapshotSignature(to)
	sourceDir, _ := findWorldDir(root, sourceID)
	targetDir, _ := findWorldDir(root, targetID)
	if sourceDir == "" || targetDir == "" {
		t.Fatal("missing saved worlds")
	}
	path := func(sig string) string { return "worlds/" + worldIDFromSnapshotSignature(sig) + "/snapshot/" }
	clone := func(src, dst string, want int, headers ...string) {
		t.Helper()
		call("POST", path(dst)+"manifest", marshal(map[string]string{"fromSignature": src, "signature": dst}), want, headers...)
	}
	upload := func(sig string, data []byte) v2SnapshotManifest {
		t.Helper()
		call("PUT", path(sig)+"pack", data, 201)
		return v2SnapshotManifest{
			Version: 2, WorldID: worldIDFromSnapshotSignature(sig), Signature: sig,
			BundleSize: int64(len(data)), BundleHash: sha256HexBytes(data),
			Body:     v2ChunkRef{Offset: 0, Length: 4, Hash: sha256HexBytes(data[:4])},
			Packed:   []v2PackedChunkRef{{Type: "Uint8Array", Offset: 4, Length: 2, Hash: sha256HexBytes(data[4:6])}},
			Archives: map[string][]v2ChunkRef{"history": {{Offset: 6, Length: int64(len(data) - 6), Hash: sha256HexBytes(data[6:])}}},
		}
	}
	pack := []byte("body++campaigns")
	t.Run("solo roll keeps original history", func(t *testing.T) {
		base := "w=123&s=731993&h=8130dcffddd9e495"
		rolled := strings.Replace(base, "&h=", "&x=mpoi%3A1&h=", 1)
		records := append([]worldRecordLite{}, worlds...)
		for _, key := range []string{base, rolled} {
			records = append(records, worldRecordLite{Key: key, EngineVersion: "1.4.11", RulesVersion: "anchors-1.5.0-species"})
		}
		call("PUT", "kv/world-store/worlds", marshal(records), 201)
		source, target := base+cloneIdentity+cloneStages, rolled+cloneIdentity+cloneStages
		call("PUT", path(source)+"manifest", marshal(upload(source, pack)), 201)
		clone(source, target, 412) // 未明确请求单图复用时，保留编辑快照原有约束。
		body := marshal(map[string]any{"fromSignature": source, "signature": target, "solo": true})
		call("POST", path(target)+"manifest", body, 204)
		for _, key := range []string{source, target} {
			if b := call("GET", path(key)+"pack", nil, 206, "Range", "bytes=6-"); !bytes.Equal(b, pack[6:]) {
				t.Fatalf("unexpected shared history: %q", b)
			}
		}
	})
	m := upload(from, pack)
	clone(from, to, 412) // 仅上传暂存包，清单尚未提交
	invalid := m
	invalid.Body.Length = m.BundleSize + 1
	call("PUT", path(from)+"manifest", marshal(invalid), 201)
	clone(from, to, 412)
	invalid = m
	invalid.Body.Hash = m.BundleHash // 包的摘要正确，但清单引用了错误的内容
	call("PUT", path(from)+"manifest", marshal(invalid), 201)
	clone(from, to, 412)
	call("PUT", path(from)+"manifest", marshal(m), 201)
	// 编辑完成后，新记录先替换全局列表里的旧记录。旧快照归原世界目录所有。
	call("PUT", "kv/world-store/worlds", marshal(worlds[1:]), 201)
	call("POST", path(again)+"manifest", marshal(map[string]string{"fromSignature": from, "signature": to}), 412)
	call("POST", path(to)+"manifest", []byte("{"), 400)
	clone(from+cloneMark, to, 412) // 阶段相同但源清单签名不同
	clone(from, to, 409, "X-Planet-Directory", url.PathEscape(t.TempDir()))
	clone(from, to, 403, "Origin", "https://example.invalid")
	h.migrating.Store(true)
	clone(from, to, 503)
	h.migrating.Store(false)
	for _, id := range []string{sourceID, targetID} {
		h.dataMu.Lock()
		h.markWorldDeletedLocked(id)
		h.dataMu.Unlock()
		clone(from, to, 409, "X-Planet-World-Create", "1")
		h.dataMu.Lock()
		retained := h.isWorldDeletedLocked(id)
		delete(h.deletedWorlds, id)
		h.dataMu.Unlock()
		if !retained {
			t.Fatal("clone cleared a deletion marker")
		}
	}
	srcPack, dstPack := filepath.Join(sourceDir, "snapshot.pack"), filepath.Join(targetDir, "snapshot.pack")
	if err := os.WriteFile(srcPack, bytes.Repeat([]byte{'x'}, len(pack)), 0644); err != nil {
		t.Fatal(err)
	}
	clone(from, to, 412) // 等长损坏
	call("PUT", path(from)+"manifest", marshal(upload(from, pack)), 201)
	if _, err := os.Stat(dstPack); !os.IsNotExist(err) {
		t.Fatal("rejected clone created a target pack")
	}
	for _, name := range []string{"snapshot.pack", "snapshot.pack.prev", "snapshot.json", "snapshot.json.bak"} {
		file := filepath.Join(targetDir, name)
		if err := os.WriteFile(file, []byte("other"), 0644); err != nil {
			t.Fatal(err)
		}
		clone(from, to, 412)
		if data, err := os.ReadFile(file); err != nil || string(data) != "other" {
			t.Fatalf("existing %s was replaced: %s, %v", name, data, err)
		}
		if err := os.Remove(file); err != nil {
			t.Fatal(err)
		}
	}
	if err := writeWorldRecord(targetDir, marshal(worlds[2])); err != nil {
		t.Fatal(err)
	}
	clone(from, to, 404) // 目录名相符，但实际存档不符
	if err := writeWorldRecord(targetDir, marshal(worlds[1])); err != nil {
		t.Fatal(err)
	}
	clone(from, to, 204)
	clone(from, to, 204)
	clone(to, again, 204)
	srcInfo, err1 := os.Stat(srcPack)
	dstInfo, err2 := os.Stat(dstPack)
	if err1 != nil || err2 != nil || !os.SameFile(srcInfo, dstInfo) {
		t.Fatalf("snapshot bytes were not linked: %v, %v", err1, err2)
	}
	assertClone := func(sig string) {
		t.Helper()
		want := m
		want.WorldID, want.Signature = worldIDFromSnapshotSignature(sig), sig
		if got := call("GET", path(sig)+"manifest", nil, 200); !bytes.Equal(got, marshal(want)) {
			t.Fatalf("unexpected manifest: %s", got)
		}
		if got := call("GET", path(sig)+"pack", nil, 206, "Range", "bytes=6-"); !bytes.Equal(got, pack[6:]) {
			t.Fatalf("unexpected history: %q", got)
		}
	}
	assertClone(from)
	assertClone(to)
	call("PUT", path(from)+"manifest", marshal(upload(from, []byte("new-history"))), 201)
	clone(from, to, 412) // 不覆盖目标
	assertClone(to)
	call("DELETE", "worlds/"+sourceID, nil, 200)
	assertClone(to)
	clone(from, to, 409, "X-Planet-World-Create", "1")
	call("DELETE", "worlds/"+targetID, nil, 200)
	assertClone(again)
	clone(again, to, 409, "X-Planet-World-Create", "1")
	for _, id := range []string{sourceID, targetID} {
		if _, ok := findWorldDir(root, id); ok {
			t.Errorf("clone revived deleted world %q", id)
		}
	}
}
