package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func sha256HexBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func TestWorldIDMatchesJS(t *testing.T) {
	// 与 src/ui/world-repository.ts 的 WorldRepository.worldIdFor 逐位对拍（含负数 int32、中文与 UTF-16 代理对）。
	cases := []struct {
		rec  worldRecordLite
		want string
	}{
		{worldRecordLite{Key: "earth", Builtin: true}, "earth-personal"},
		{worldRecordLite{Key: "k1", EngineVersion: "1.7.4.0", RulesVersion: "hv1"}, "w-1oerq3w-mfmj21-e"},
		{worldRecordLite{Key: "苍梧大陆-123", EngineVersion: "1.7.4.0", RulesVersion: "r4"}, "w-0zvobyd0mqbnss-j"},
		{worldRecordLite{Key: "星海🌍测试", EngineVersion: "1.7.4.0", RulesVersion: "hv2"}, "w-1lh64lk0fp9out-i"},
		{worldRecordLite{Key: "", EngineVersion: "", RulesVersion: ""}, "w-04ufoi5084t0vb-2"},
	}
	for _, tc := range cases {
		got := worldIDForRecord(tc.rec)
		if got != tc.want {
			t.Fatalf("worldIDForRecord(%+v) = %q, want %q", tc.rec, got, tc.want)
		}
		if !isValidWorldID(got) {
			t.Fatalf("worldID %q should be valid", got)
		}
	}

	// 验证快照签名反向解析 worldId
	sigOrdinary := "k1\x001.7.4.0\x00hv1|2|1|3|2|{}|gv=2&gs=4"
	if got := worldIDFromSnapshotSignature(sigOrdinary); got != "w-1oerq3w-mfmj21-e" {
		t.Fatalf("ordinary sig worldId = %q", got)
	}
	if got := worldIDFromSnapshotSignature("earth-personal|gv=2&gs=4:cfg"); got != "earth-personal" {
		t.Fatalf("earth sig worldId = %q", got)
	}
	if got := worldIDFromSnapshotSignature("1703r9:legacy"); got != "" {
		t.Fatalf("legacy earth sig worldId = %q", got)
	}
}

func TestWorldListSyncSkipsUnchangedRecords(t *testing.T) {
	root := t.TempDir()
	if err := ensureV2Layout(root); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(&handler{dataDir: root})
	defer srv.Close()
	put := func(value string) {
		t.Helper()
		if code, body := doReq(t, http.MethodPut, srv.URL+worldDataPrefix+"kv/world-store/worlds", value); code != 201 {
			t.Fatalf("write worlds: %d %s", code, body)
		}
	}
	const first = `{"name":"甲","key":"a","state":{"seed":9007199254740993}}`
	put("[" + first + `,{"key":"b","name":"乙","updated":1}]`)
	worldFile := func(key string) string {
		t.Helper()
		dir, ok := findWorldDir(root, worldIDForRecord(worldRecordLite{Key: key}))
		if !ok {
			t.Fatal("missing world", key)
		}
		return filepath.Join(dir, "world.json")
	}
	a := worldFile("a")
	stamp := time.Unix(1700000000, 0)
	if err := os.Chtimes(a, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	put("[" + first + `,{"key":"b","name":"乙","updated":2}]`)
	if info, err := os.Stat(a); err != nil || !info.ModTime().Equal(stamp) {
		t.Errorf("unchanged world was overwritten: %v %v", info, err)
	}
	if raw, err := os.ReadFile(a); err != nil || !bytes.Contains(raw, []byte("9007199254740993")) {
		t.Errorf("world.json lost integer precision: %s %v", raw, err)
	}
	b := worldFile("b")
	if raw, err := os.ReadFile(b); err != nil || !bytes.Contains(raw, []byte(`"updated": 2`)) {
		t.Errorf("same-length update was skipped: %s %v", raw, err)
	}
}

func TestRecoverInterruptedSnapshotCommit(t *testing.T) {
	for _, tc := range []struct {
		name, current, previous, manifest, want string
		backupManifest, retainPrevious          bool
	}{
		{"before swap", "", "old", "old", "old", false, false},
		{"after swap", "new", "old", "old", "old", false, false},
		{"during manifest replace", "new", "old", "old", "old", true, false},
		{"after manifest commit", "new", "old", "new", "new", false, false},
		{"neither matches", "new", "old", "bad", "new", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			if err := ensureV2Layout(root); err != nil {
				t.Fatal(err)
			}
			const id = "earth-personal"
			dir, err := ensureWorldDir(root, id, "地球")
			if err != nil {
				t.Fatal(err)
			}
			write := func(name, value string) {
				t.Helper()
				if err := os.WriteFile(filepath.Join(dir, name), []byte(value), 0644); err != nil {
					t.Fatal(err)
				}
			}
			if tc.current != "" {
				write("snapshot.pack", tc.current)
			}
			write("snapshot.pack.prev", tc.previous)
			manifest, err := json.Marshal(v2SnapshotManifest{
				Version: 2, WorldID: id, Signature: id, BundleSize: int64(len(tc.manifest)), BundleHash: sha256HexBytes([]byte(tc.manifest)),
			})
			if err != nil {
				t.Fatal(err)
			}
			if tc.backupManifest {
				write("snapshot.json.bak", string(manifest))
			} else {
				write("snapshot.json", string(manifest))
			}
			recoverAndCleanupDataDir(root)
			if raw, err := os.ReadFile(filepath.Join(dir, "snapshot.pack")); err != nil || string(raw) != tc.want {
				t.Errorf("recovered pack = %q, err = %v, want %q", raw, err, tc.want)
			}
			if raw, err := os.ReadFile(filepath.Join(dir, "snapshot.json")); err != nil || !bytes.Equal(raw, manifest) {
				t.Errorf("recovered manifest = %q, err = %v", raw, err)
			}
			if raw, err := os.ReadFile(filepath.Join(dir, "snapshot.pack.prev")); tc.retainPrevious {
				if err != nil || string(raw) != tc.previous {
					t.Errorf("lost unverified backup: %v %q", err, raw)
				}
			} else if !os.IsNotExist(err) {
				t.Errorf("unexpected leftover pack: %v %q", err, raw)
			}
		})
	}
}

func TestV2WorldFolderLifecycle(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatalf("ensureV2Layout: %v", err)
	}
	h := &handler{dataDir: dataDir}
	srv := httptest.NewServer(h)
	defer srv.Close()

	// 1. ping 必须携带 X-Planet-Storage-Layout: v2
	resp, err := http.Get(srv.URL + "/__planet_data__/ping")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if got := resp.Header.Get("X-Planet-Storage-Layout"); got != "v2" {
		t.Fatalf("ping layout header = %q, want v2", got)
	}

	// 2. 写入两颗世界，验证自动生成清晰文件夹与 world.json，并共享同一底图
	sharedAsset := []byte("shared-heightmap-bytes-for-two-worlds")
	sharedHash := sha256HexBytes(sharedAsset)
	onlyAsset := []byte("exclusive-world1-asset")
	onlyHash := sha256HexBytes(onlyAsset)

	w1Rec := map[string]any{
		"key":           "w-alpha",
		"name":          "青霄星",
		"engineVersion": "1.7.4.0",
		"rulesVersion":  "hv1",
		"state":         map[string]any{"img": sharedHash, "extra": onlyHash},
	}
	w2Rec := map[string]any{
		"key":           "w-beta",
		"name":          "玄冥星",
		"engineVersion": "1.7.4.0",
		"rulesVersion":  "hv1",
		"state":         map[string]any{"img": sharedHash},
	}
	w1ID := worldIDForRecord(worldRecordLite{Key: "w-alpha", EngineVersion: "1.7.4.0", RulesVersion: "hv1"})
	w2ID := worldIDForRecord(worldRecordLite{Key: "w-beta", EngineVersion: "1.7.4.0", RulesVersion: "hv1"})

	worldsPayload, _ := json.Marshal([]any{w1Rec, w2Rec})
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(worldsPayload))
	r, err := http.DefaultClient.Do(req)
	if err != nil || r.StatusCode != http.StatusCreated {
		t.Fatalf("put worlds failed: %v %v", err, r)
	}
	r.Body.Close()

	w1Dir, ok := findWorldDir(dataDir, w1ID)
	if !ok || !strings.HasPrefix(filepath.Base(w1Dir), "青霄星__") {
		t.Fatalf("expected w1 dir named 青霄星__*, got %q (ok=%v)", w1Dir, ok)
	}
	if _, err := os.Stat(filepath.Join(w1Dir, "world.json")); err != nil {
		t.Fatalf("missing world.json: %v", err)
	}

	// 3. 把两个资产都先存进世界 1 的 assets/ 目录，验证跨世界共享删除保护
	for _, item := range []struct {
		hash string
		data []byte
	}{
		{sharedHash, sharedAsset},
		{onlyHash, onlyAsset},
	} {
		putReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/blob/"+item.hash, bytes.NewReader(item.data))
		putReq.Header.Set("X-Planet-World-Id", w1ID)
		putResp, perr := http.DefaultClient.Do(putReq)
		if perr != nil || putResp.StatusCode != http.StatusCreated {
			t.Fatalf("put blob %s failed: %v %v", item.hash, perr, putResp)
		}
		putResp.Body.Close()
	}

	// 4. 改名：青霄星 -> 沧澜星，文件夹自动同步重命名
	w1Rec["name"] = "沧澜星"
	worldsPayload, _ = json.Marshal([]any{w1Rec, w2Rec})
	req, _ = http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(worldsPayload))
	r, err = http.DefaultClient.Do(req)
	if err != nil || r.StatusCode != http.StatusCreated {
		t.Fatalf("rename worlds failed: %v", err)
	}
	r.Body.Close()
	w1Dir, ok = findWorldDir(dataDir, w1ID)
	if !ok || !strings.HasPrefix(filepath.Base(w1Dir), "沧澜星__") {
		t.Fatalf("expected renamed dir 沧澜星__*, got %q", w1Dir)
	}

	// 首次生成没有快照。正常未命中与读盘错误需要明确区分。
	manifestURL := srv.URL + "/__planet_data__/worlds/" + w1ID + "/snapshot/manifest"
	if code, body := doReq(t, "GET", manifestURL, ""); code != http.StatusNoContent || len(body) != 0 {
		t.Fatalf("新世界应无快照，got %d %q", code, body)
	}
	unreadable := filepath.Join(w1Dir, "snapshot.json")
	if err := os.Mkdir(unreadable, 0700); err != nil {
		t.Fatal(err)
	}
	if code, _ := doReq(t, "GET", manifestURL, ""); code != http.StatusInternalServerError {
		t.Fatalf("损坏的清单路径应报读盘错误，got %d", code)
	}
	if err := os.Remove(unreadable); err != nil {
		t.Fatal(err)
	}

	// 5. 上传单包快照 snapshot.pack + snapshot.json 并测试 Range 分片读取与覆写替换
	partBody := []byte("gzip-body-chunk-v1")
	partArr := []byte("gzip-array-chunk-v1-0123456789")
	partLog := []byte("gzip-log-chunk-v1")
	bundle1 := append(append(append([]byte{}, partBody...), partArr...), partLog...)
	packReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+w1ID+"/snapshot/pack", bytes.NewReader(bundle1))
	packResp, err := http.DefaultClient.Do(packReq)
	if err != nil || packResp.StatusCode != http.StatusCreated {
		t.Fatalf("put snapshot pack failed: %v %v", err, packResp)
	}
	var packInfo struct {
		Size   int64  `json:"size"`
		SHA256 string `json:"sha256"`
	}
	_ = json.NewDecoder(packResp.Body).Decode(&packInfo)
	packResp.Body.Close()
	if packInfo.Size != int64(len(bundle1)) || packInfo.SHA256 != sha256HexBytes(bundle1) {
		t.Fatalf("unexpected packInfo: %+v", packInfo)
	}

	sig1 := "w-alpha\x001.7.4.0\x00hv1|gv=2&gs=4"
	m1 := v2SnapshotManifest{
		Version:    2,
		WorldID:    w1ID,
		Signature:  sig1,
		BundleSize: packInfo.Size,
		BundleHash: packInfo.SHA256,
		Body:       v2ChunkRef{Offset: 0, Length: int64(len(partBody)), Hash: sha256HexBytes(partBody)},
		Packed:     []v2PackedChunkRef{{Type: "Float32Array", Offset: int64(len(partBody)), Length: int64(len(partArr)), Hash: sha256HexBytes(partArr)}},
		Archives:   map[string][]v2ChunkRef{"campaigns": {{Offset: int64(len(partBody) + len(partArr)), Length: int64(len(partLog)), Hash: sha256HexBytes(partLog)}}},
	}
	m1Raw, _ := json.Marshal(m1)
	mReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+w1ID+"/snapshot/manifest", bytes.NewReader(m1Raw))
	mResp, err := http.DefaultClient.Do(mReq)
	if err != nil || mResp.StatusCode != http.StatusCreated {
		t.Fatalf("put manifest failed: %v %v", err, mResp)
	}
	mResp.Body.Close()

	// staging 已被原子提交为 snapshot.pack，不存在残留
	if _, err := os.Stat(filepath.Join(w1Dir, "snapshot.pack.staging")); !os.IsNotExist(err) {
		t.Fatalf("staging file should be removed after commit")
	}

	// Range 读取中间的数组分块
	rangeReq, _ := http.NewRequest(http.MethodGet, srv.URL+"/__planet_data__/worlds/"+w1ID+"/snapshot/pack", nil)
	start := len(partBody)
	end := start + len(partArr) - 1
	rangeReq.Header.Set("Range", "bytes="+stringInt(start)+"-"+stringInt(end))
	rangeResp, err := http.DefaultClient.Do(rangeReq)
	if err != nil {
		t.Fatal(err)
	}
	gotSlice, _ := io.ReadAll(rangeResp.Body)
	rangeResp.Body.Close()
	if rangeResp.StatusCode != http.StatusPartialContent || !bytes.Equal(gotSlice, partArr) {
		t.Fatalf("Range read failed: status=%d got=%q want=%q", rangeResp.StatusCode, string(gotSlice), string(partArr))
	}

	// 带不匹配 signature 的 DELETE 不能误删
	delWrong, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+w1ID+"/snapshot/manifest?signature=other", nil)
	dwResp, _ := http.DefaultClient.Do(delWrong)
	dwResp.Body.Close()
	if _, err := os.Stat(filepath.Join(w1Dir, "snapshot.json")); err != nil {
		t.Fatalf("wrong signature delete should not remove snapshot.json")
	}

	// 6. 删除世界 1：整目录删除，但共享资产 sharedHash 必须自动提升到 _global/shared/ 供世界 2 继续读取！
	delWorld, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+w1ID, nil)
	delResp, err := http.DefaultClient.Do(delWorld)
	if err != nil || delResp.StatusCode != http.StatusOK {
		t.Fatalf("delete world 1 failed: %v %v", err, delResp)
	}
	delResp.Body.Close()

	if _, ok := findWorldDir(dataDir, w1ID); ok {
		t.Fatalf("world 1 folder should be completely removed")
	}
	if _, ok := findWorldDir(dataDir, w2ID); !ok {
		t.Fatalf("world 2 folder should remain intact")
	}
	// 独享资产随世界目录消失
	headOnly, _ := http.Head(srv.URL + "/__planet_data__/blob/" + onlyHash)
	headOnly.Body.Close()
	if headOnly.StatusCode != http.StatusNotFound {
		t.Fatalf("exclusive asset should be gone after world folder delete, got %d", headOnly.StatusCode)
	}
	// 共享资产依然可读（已提升至 _global/shared/）
	getShared, err := http.Get(srv.URL + "/__planet_data__/blob/" + sharedHash)
	if err != nil {
		t.Fatal(err)
	}
	sharedBack, _ := io.ReadAll(getShared.Body)
	getShared.Body.Close()
	if getShared.StatusCode != http.StatusOK || !bytes.Equal(sharedBack, sharedAsset) {
		t.Fatalf("shared asset lost after deleting world 1: status=%d", getShared.StatusCode)
	}
}

func stringInt(n int) string {
	return json.Number(intToString(n)).String()
}

func intToString(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func writeV1KV(t *testing.T, dataDir, store, key string, value []byte) time.Time {
	t.Helper()
	env := kvEnvelope{Key: key, Value: base64.StdEncoding.EncodeToString(value)}
	raw, _ := json.Marshal(env)
	dir := filepath.Join(dataDir, store)
	if err := writeFileAtomic(dir, kvFileName(key), raw, false); err != nil {
		t.Fatalf("writeV1KV %s/%s: %v", store, key, err)
	}
	return time.Now()
}

func writeV1Blob(t *testing.T, dataDir string, data []byte) string {
	t.Helper()
	h := sha256HexBytes(data)
	if err := writeFileAtomic(filepath.Join(dataDir, "contents"), h, data, false); err != nil {
		t.Fatalf("writeV1Blob: %v", err)
	}
	return h
}

func TestMigrateV1ToV2CleansZombieSnapshotsAndBundles(t *testing.T) {
	dataDir := t.TempDir()

	// 放一个用户无关文件，确保迁移绝不触碰
	if err := os.WriteFile(filepath.Join(dataDir, "readme.txt"), []byte("keep-me"), 0o644); err != nil {
		t.Fatal(err)
	}

	// 构造 2 颗存活世界（个人地球 + 苍梧大陆）和 1 颗已删世界（只剩僵尸快照）
	sharedImg := writeV1Blob(t, dataDir, []byte("shared-bg"))
	exclusiveImg := writeV1Blob(t, dataDir, []byte("cangwu-only-bg"))
	earthRefBlob := writeV1Blob(t, dataDir, []byte("earth-reference-dem"))
	zombieBlob := writeV1Blob(t, dataDir, []byte("zombie-orphan-chunk"))

	wLive := map[string]any{
		"key":           "cangwu-1",
		"name":          "苍梧大陆",
		"engineVersion": "1.7.4.0",
		"rulesVersion":  "r4",
		"state":         map[string]any{"bg": sharedImg, "map": exclusiveImg},
		"evidence":      map[string]any{"notes": []any{map[string]any{"photo": map[string]any{"id": "p-live-1"}}}},
	}
	earthRec := map[string]any{
		"key":           "earth",
		"name":          "地球",
		"builtin":       true,
		"engineVersion": "1.7.4.0",
		"rulesVersion":  "r4",
		"state":         map[string]any{"bg": sharedImg},
	}
	worldsJSON, _ := json.Marshal([]any{wLive})
	earthJSON, _ := json.Marshal(earthRec)
	writeV1KV(t, dataDir, "world-store", "worlds", worldsJSON)
	writeV1KV(t, dataDir, "world-store", "earth-world", earthJSON)
	writeV1KV(t, dataDir, "world-store", "earth-reference-hash", []byte(earthRefBlob))
	writeV1KV(t, dataDir, "meta", "native-source-v1", []byte(`{"version":1,"verified":true}`))
	writeV1KV(t, dataDir, "photos", "p-live-1", []byte(`"data:image/png;base64,AAA"`))
	writeV1KV(t, dataDir, "city-layouts", `["planet-cangwu-1","city-01"]`, []byte(`{"worldId":"planet-cangwu-1","cityId":"city-01"}`))

	// 为苍梧大陆写 2 份快照：旧 gs=3（应淘汰）和新 gs=4（应保留并打包）
	oldBody := writeV1Blob(t, dataDir, []byte("old-gs3-body"))
	newBody := writeV1Blob(t, dataDir, []byte("new-gs4-body"))
	newArr := writeV1Blob(t, dataDir, []byte("new-gs4-array"))
	newLog := writeV1Blob(t, dataDir, []byte("new-gs4-log"))

	oldSig := "cangwu-1\x001.7.4.0\x00r4|gv=1&gs=3"
	newSig := "cangwu-1\x001.7.4.0\x00r4|gv=2&gs=4"
	deletedSig := "deleted-world\x001.7.3.0\x00r3|gv=2&gs=4"

	mOld, _ := json.Marshal(v1SnapshotManifest{Version: 1, Signature: oldSig, BodyHash: oldBody, Packed: []v1SnapshotPacked{}, Archives: map[string][]string{}})
	mNew, _ := json.Marshal(v1SnapshotManifest{Version: 1, Signature: newSig, BodyHash: newBody, Packed: []v1SnapshotPacked{{Type: "Uint16Array", Hash: newArr}}, Archives: map[string][]string{"campaigns": {newLog}}})
	mDead, _ := json.Marshal(v1SnapshotManifest{Version: 1, Signature: deletedSig, BodyHash: zombieBlob, Packed: []v1SnapshotPacked{}, Archives: map[string][]string{}})

	writeV1KV(t, dataDir, "snapshots", oldSig, mOld)
	writeV1KV(t, dataDir, "snapshots", newSig, mNew)
	writeV1KV(t, dataDir, "snapshots", deletedSig, mDead)

	// 执行自动无损迁移
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatalf("ensureV2Layout V1->V2: %v", err)
	}
	if !isV2Layout(dataDir) {
		t.Fatalf("expected V2 layout after migration")
	}

	// 旧顶层散碎目录必须已清理
	for _, legacy := range []string{"contents", "snapshots", "world-store", "photos", "city-layouts"} {
		if _, err := os.Stat(filepath.Join(dataDir, legacy)); !os.IsNotExist(err) {
			t.Fatalf("legacy dir %s should be removed", legacy)
		}
	}
	// 用户无关文件完好无损
	if raw, err := os.ReadFile(filepath.Join(dataDir, "readme.txt")); err != nil || string(raw) != "keep-me" {
		t.Fatalf("readme.txt should be untouched: %v", err)
	}

	// 核对苍梧大陆文件夹与打包后的单文件快照
	cwID := worldIDForRecord(worldRecordLite{Key: "cangwu-1", EngineVersion: "1.7.4.0", RulesVersion: "r4"})
	cwDir, ok := findWorldDir(dataDir, cwID)
	if !ok || !strings.HasPrefix(filepath.Base(cwDir), "苍梧大陆__") {
		t.Fatalf("expected 苍梧大陆 folder, got %q", cwDir)
	}
	snapRaw, err := os.ReadFile(filepath.Join(cwDir, "snapshot.json"))
	if err != nil {
		t.Fatalf("missing snapshot.json: %v", err)
	}
	var v2m v2SnapshotManifest
	if err := json.Unmarshal(snapRaw, &v2m); err != nil || v2m.Version != 2 || v2m.Signature != newSig {
		t.Fatalf("unexpected v2 snapshot manifest: %+v (%v)", v2m, err)
	}
	packBytes, err := os.ReadFile(filepath.Join(cwDir, "snapshot.pack"))
	if err != nil {
		t.Fatalf("missing snapshot.pack: %v", err)
	}
	if int64(len(packBytes)) != v2m.BundleSize || sha256HexBytes(packBytes) != v2m.BundleHash {
		t.Fatalf("snapshot.pack hash/size mismatch")
	}
	gotBody := packBytes[v2m.Body.Offset : v2m.Body.Offset+v2m.Body.Length]
	if string(gotBody) != "new-gs4-body" {
		t.Fatalf("packed body mismatch: %q", string(gotBody))
	}
	// 专属资产、专属照片、专属城图均归位到本世界文件夹下
	if _, err := os.Stat(filepath.Join(cwDir, "assets", exclusiveImg)); err != nil {
		t.Fatalf("exclusive asset missing from world dir: %v", err)
	}
	if _, err := os.Stat(filepath.Join(cwDir, "photos", kvFileName("p-live-1"))); err != nil {
		t.Fatalf("world photo missing from world dir: %v", err)
	}
	if _, err := os.Stat(filepath.Join(cwDir, "layouts", kvFileName(`["planet-cangwu-1","city-01"]`))); err != nil {
		t.Fatalf("world layout missing from world dir: %v", err)
	}
	// 共享资产和地球参考底图在 _global/shared/
	if _, err := os.Stat(filepath.Join(v2SharedBlobsDir(dataDir), sharedImg)); err != nil {
		t.Fatalf("shared asset missing from _global/shared: %v", err)
	}
	if _, err := os.Stat(filepath.Join(v2SharedBlobsDir(dataDir), earthRefBlob)); err != nil {
		t.Fatalf("earth ref blob missing from _global/shared: %v", err)
	}
	// 僵尸块与旧 gs=3 块彻底消失
	if _, found := v2FindBlobPath(dataDir, zombieBlob); found {
		t.Fatalf("zombie blob should have been dropped")
	}
	if _, found := v2FindBlobPath(dataDir, oldBody); found {
		t.Fatalf("old gs=3 snapshot chunk should have been dropped")
	}

	// 幂等重跑无副作用
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatalf("idempotent ensureV2Layout failed: %v", err)
	}
}

func TestV2StorageMoveAndStats(t *testing.T) {
	stateDir := t.TempDir()
	srcDir := filepath.Join(t.TempDir(), "src-v2")
	dstDir := filepath.Join(t.TempDir(), "dst-v2")
	if err := os.MkdirAll(srcDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := ensureV2Layout(srcDir); err != nil {
		t.Fatal(err)
	}
	// 在旧目录放一个用户无关文件验证清理不误删
	if err := os.WriteFile(filepath.Join(srcDir, "notes.txt"), []byte("user-note"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := &handler{
		dataDir:        srcDir,
		defaultDataDir: srcDir,
		configPath:     filepath.Join(stateDir, storageConfigFileName),
		handler:        http.NotFoundHandler(),
	}
	defer h.releaseSaveDirectory()
	srv := httptest.NewServer(h)
	defer srv.Close()

	// 写入 1 颗世界 + 单包快照
	rec := map[string]any{"key": "move-1", "name": "迁移测试星", "engineVersion": "1.7.4.0", "rulesVersion": "r4"}
	wid := worldIDForRecord(worldRecordLite{Key: "move-1", EngineVersion: "1.7.4.0", RulesVersion: "r4"})
	wBytes, _ := json.Marshal([]any{rec})
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(wBytes))
	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusCreated {
		t.Fatalf("put worlds: %v", err)
	}
	resp.Body.Close()

	packBody := []byte("pack-payload-for-move-test")
	pReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader(packBody))
	pResp, _ := http.DefaultClient.Do(pReq)
	pResp.Body.Close()
	m := v2SnapshotManifest{
		Version:    2,
		WorldID:    wid,
		Signature:  "move-1\x001.7.4.0\x00r4|gv=2&gs=4",
		BundleSize: int64(len(packBody)),
		BundleHash: sha256HexBytes(packBody),
		Body:       v2ChunkRef{Offset: 0, Length: int64(len(packBody)), Hash: sha256HexBytes(packBody)},
		Packed:     []v2PackedChunkRef{},
		Archives:   map[string][]v2ChunkRef{},
	}
	mRaw, _ := json.Marshal(m)
	mReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", bytes.NewReader(mRaw))
	mResp, _ := http.DefaultClient.Do(mReq)
	mResp.Body.Close()

	// 检查 listManagedFiles 统计
	_, st, err := listManagedFiles(srcDir)
	if err != nil {
		t.Fatal(err)
	}
	if st.Worlds != 1 || st.Files < 4 {
		t.Fatalf("unexpected V2 stats: %+v", st)
	}

	// 执行迁移到新目录并清理旧目录
	body, _ := json.Marshal(map[string]any{
		"path":       dstDir,
		"mode":       "migrate",
		"cleanupOld": true,
	})
	setResp, err := http.Post(srv.URL+"/__planet_data__/location/set", "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer setResp.Body.Close()
	if setResp.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(setResp.Body)
		t.Fatalf("location/set failed (%d): %s", setResp.StatusCode, string(raw))
	}

	// 新目录应保持 V2 且快照完整
	if !isV2Layout(dstDir) {
		t.Fatalf("destination should keep V2 layout")
	}
	dstWorldDir, ok := findWorldDir(dstDir, wid)
	if !ok {
		t.Fatalf("world folder missing in dstDir")
	}
	if got, err := os.ReadFile(filepath.Join(dstWorldDir, "snapshot.pack")); err != nil || !bytes.Equal(got, packBody) {
		t.Fatalf("snapshot.pack mismatch after move: %v", err)
	}
	// 旧目录的托管子目录全部清理干净，用户无关文件保留
	if _, err := os.Stat(filepath.Join(srcDir, v2WorldsDirName)); !os.IsNotExist(err) {
		t.Fatalf("old worlds dir should be cleaned up")
	}
	if _, err := os.Stat(filepath.Join(srcDir, v2GlobalDirName)); !os.IsNotExist(err) {
		t.Fatalf("old _global dir should be cleaned up")
	}
	if raw, err := os.ReadFile(filepath.Join(srcDir, "notes.txt")); err != nil || string(raw) != "user-note" {
		t.Fatalf("user file notes.txt should remain untouched")
	}
}

func TestV2SnapshotConditionalDeletePriorOrder(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wRec := map[string]any{"key": "prior-test", "name": "苍穹", "engineVersion": "1.7.4.0", "rulesVersion": "r4"}
	worldsJSON, _ := json.Marshal([]any{wRec})
	putReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(worldsJSON))
	putResp, err := http.DefaultClient.Do(putReq)
	if err != nil || putResp.StatusCode != http.StatusCreated {
		t.Fatalf("put worlds failed: %v %v", err, putResp)
	}
	putResp.Body.Close()

	wid := worldIDForIdentity("prior-test\x001.7.4.0\x00r4")
	sig := "prior-test\x001.7.4.0\x00r4|1|1|1|1|{}|polity=11|gv=2&gs=4"
	packBody := []byte("snap-pack-payload-0123456789")
	packSum := sha256HexBytes(packBody)
	pReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader(packBody))
	pReq.Header.Set("X-Planet-Bundle-SHA256", packSum)
	pResp, err := http.DefaultClient.Do(pReq)
	if err != nil || pResp.StatusCode != http.StatusCreated {
		t.Fatalf("put pack failed: %v %v", err, pResp)
	}
	pResp.Body.Close()

	manifest := v2SnapshotManifest{
		Version:    2,
		WorldID:    wid,
		Signature:  sig,
		BundleSize: int64(len(packBody)),
		BundleHash: packSum,
		Body:       v2ChunkRef{Offset: 0, Length: int64(len(packBody)), Hash: packSum},
		Packed:     []v2PackedChunkRef{},
		Archives:   map[string][]v2ChunkRef{},
	}
	mRaw, _ := json.Marshal(manifest)
	mReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", bytes.NewReader(mRaw))
	mResp, err := http.DefaultClient.Do(mReq)
	if err != nil || mResp.StatusCode != http.StatusCreated {
		t.Fatalf("put manifest failed: %v %v", err, mResp)
	}
	mResp.Body.Close()

	wDir, ok := findWorldDir(dataDir, wid)
	if !ok {
		t.Fatalf("expected world dir")
	}

	// 1. 带错误 X-Planet-Prior 删除必须返回 412，且绝不能提前删除磁盘 snapshot.json / snapshot.pack！
	badDel, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/kv/snapshots/"+url.PathEscape(sig), nil)
	badDel.Header.Set("X-Planet-Prior", "0000000000000000000000000000000000000000000000000000000000000000")
	badResp, err := http.DefaultClient.Do(badDel)
	if err != nil {
		t.Fatal(err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusPreconditionFailed {
		t.Fatalf("wrong prior should return 412, got %d", badResp.StatusCode)
	}
	if _, err := os.Stat(filepath.Join(wDir, "snapshot.json")); err != nil {
		t.Fatalf("412 must not delete snapshot.json: %v", err)
	}
	if _, err := os.Stat(filepath.Join(wDir, "snapshot.pack")); err != nil {
		t.Fatalf("412 must not delete snapshot.pack: %v", err)
	}

	// 2. 带正确 SHA-256 X-Planet-Prior 删除应返回 200 且清理两个文件。
	goodDel, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/kv/snapshots/"+url.PathEscape(sig), nil)
	goodDel.Header.Set("X-Planet-Prior", sha256HexBytes(mRaw))
	goodResp, err := http.DefaultClient.Do(goodDel)
	if err != nil {
		t.Fatal(err)
	}
	goodResp.Body.Close()
	if goodResp.StatusCode != http.StatusOK {
		t.Fatalf("matching prior should return 200, got %d", goodResp.StatusCode)
	}
	if _, err := os.Stat(filepath.Join(wDir, "snapshot.json")); !os.IsNotExist(err) {
		t.Fatalf("snapshot.json should be removed")
	}
	if _, err := os.Stat(filepath.Join(wDir, "snapshot.pack")); !os.IsNotExist(err) {
		t.Fatalf("snapshot.pack should be removed")
	}
}

func TestV2CorruptSnapshotSetsIncompleteHeader(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	wid := worldIDForIdentity("corrupt-snap\x001.7.4.0\x00r4")
	wDir, err := ensureWorldDir(dataDir, wid, "坏档")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(wDir, "snapshot.json"), []byte("{not-json"), 0o644); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/__planet_data__/kv/snapshots")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.Header.Get("X-Planet-Incomplete") != "1" {
		t.Fatalf("corrupt V2 snapshot.json must set X-Planet-Incomplete: 1, got %q", resp.Header.Get("X-Planet-Incomplete"))
	}
}

func TestV2SnapshotManifestDoesNotResurrectDeletedWorld(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wid := worldIDForIdentity("deleted-world\x001.7.4.0\x00r4")
	m := v2SnapshotManifest{
		Version:    2,
		WorldID:    wid,
		Signature:  "deleted-world\x001.7.4.0\x00r4|1",
		BundleSize: 16,
		BundleHash: sha256HexBytes([]byte("0123456789abcdef")),
	}
	raw, _ := json.Marshal(m)
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", bytes.NewReader(raw))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 for deleted world manifest commit, got %d", resp.StatusCode)
	}
	if _, ok := findWorldDir(dataDir, wid); ok {
		t.Fatalf("deleted world folder must not be resurrected by manifest PUT")
	}
}

func TestListManagedFilesIgnoresHalfBuiltV2WithoutLayout(t *testing.T) {
	root := t.TempDir()
	// 放 V1 数据 + 半成品 worlds/（没有合法 _global/layout.json）
	writeV1KV(t, root, "world-store", "worlds", []byte(`[{"key":"w1","name":"一"}]`))
	halfWorld := filepath.Join(root, v2WorldsDirName, "一__"+worldIDForIdentity("w1\x001.7.4.0\x00r4"))
	if err := os.MkdirAll(halfWorld, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(halfWorld, "world.json"), []byte(`{"key":"w1"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	files, stats, err := listManagedFiles(root)
	if err != nil {
		t.Fatal(err)
	}
	if stats.Worlds != 1 || len(files) != 1 {
		t.Fatalf("half-built worlds/ without V2 layout.json must be ignored: stats=%+v files=%d", stats, len(files))
	}
}

func TestV2SnapshotConcurrentStagingNoMutualDestruction(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wRec := map[string]any{"key": "conc-1", "name": "双发测试星", "engineVersion": "1.7.4.0", "rulesVersion": "r4"}
	wBytes, _ := json.Marshal([]any{wRec})
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(wBytes))
	resp, err := http.DefaultClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusCreated {
		t.Fatalf("put worlds failed: %v", err)
	}
	resp.Body.Close()

	wid := worldIDForIdentity("conc-1\x001.7.4.0\x00r4")
	sig := "conc-1\x001.7.4.0\x00r4|1|1|1|1|{}|polity=11|gv=2&gs=4"
	packA := []byte("snapshot-pack-version-A-content")
	packB := []byte("snapshot-pack-version-B-longer-content")
	sumA, sumB := sha256HexBytes(packA), sha256HexBytes(packB)

	// 连续上传 A 与 B 两个暂存包，按 hash 隔离互不覆盖
	for _, p := range [][]byte{packA, packB} {
		pr, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader(p))
		pResp, perr := http.DefaultClient.Do(pr)
		if perr != nil || pResp.StatusCode != http.StatusCreated {
			t.Fatalf("put pack failed: %v %v", perr, pResp)
		}
		pResp.Body.Close()
	}

	commitManifest := func(body []byte, sum string) {
		m := v2SnapshotManifest{
			Version:    2,
			WorldID:    wid,
			Signature:  sig,
			BundleSize: int64(len(body)),
			BundleHash: sum,
			Body:       v2ChunkRef{Offset: 0, Length: int64(len(body)), Hash: sum},
			Packed:     []v2PackedChunkRef{},
			Archives:   map[string][]v2ChunkRef{},
		}
		mRaw, _ := json.Marshal(m)
		mr, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", bytes.NewReader(mRaw))
		mResp, merr := http.DefaultClient.Do(mr)
		if merr != nil || mResp.StatusCode != http.StatusCreated {
			raw, _ := io.ReadAll(mResp.Body)
			t.Fatalf("commit manifest failed (%d): %s", mResp.StatusCode, string(raw))
		}
		mResp.Body.Close()
	}

	// 先提交 A，再提交 B：两者必须均成功，绝不互相误删对方暂存包
	commitManifest(packA, sumA)
	commitManifest(packB, sumB)

	wDir, ok := findWorldDir(dataDir, wid)
	if !ok {
		t.Fatalf("world dir missing")
	}
	gotPack, err := os.ReadFile(filepath.Join(wDir, "snapshot.pack"))
	if err != nil || !bytes.Equal(gotPack, packB) {
		t.Fatalf("final snapshot.pack should equal packB, err=%v", err)
	}
}

func TestV2DeletedWorldCannotBeResurrectedByPackOrKV(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wRec := map[string]any{"key": "del-guard", "name": "防复活星", "engineVersion": "1.7.4.0", "rulesVersion": "r4"}
	wBytes, _ := json.Marshal([]any{wRec})
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(wBytes))
	resp, _ := http.DefaultClient.Do(req)
	resp.Body.Close()

	wid := worldIDForIdentity("del-guard\x001.7.4.0\x00r4")
	// 删除世界
	delReq, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+wid, nil)
	delResp, err := http.DefaultClient.Do(delReq)
	if err != nil || delResp.StatusCode != http.StatusOK {
		t.Fatalf("delete world failed: %v", err)
	}
	delResp.Body.Close()

	// 1. 迟到的 PUT /snapshot/pack 必须返回 409 且不得复活目录
	pReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader([]byte("late-pack")))
	pResp, err := http.DefaultClient.Do(pReq)
	if err != nil {
		t.Fatal(err)
	}
	pResp.Body.Close()
	if pResp.StatusCode != http.StatusConflict {
		t.Fatalf("expected 409 for deleted world snapshot pack, got %d", pResp.StatusCode)
	}
	if _, ok := findWorldDir(dataDir, wid); ok {
		t.Fatalf("deleted world folder resurrected by snapshot pack PUT")
	}

	// 2. 带已删 X-Planet-World-Id 的 photos / city-layouts KV 写入不得创建僵尸目录
	for _, store := range []string{"photos", "city-layouts"} {
		kvReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/"+store+"/late-key", bytes.NewReader([]byte(`{"ok":true}`)))
		kvReq.Header.Set("X-Planet-World-Id", wid)
		kvResp, kerr := http.DefaultClient.Do(kvReq)
		if kerr != nil || kvResp.StatusCode != http.StatusCreated {
			t.Fatalf("put %s failed: %v %v", store, kerr, kvResp)
		}
		kvResp.Body.Close()
		if _, ok := findWorldDir(dataDir, wid); ok {
			t.Fatalf("deleted world folder resurrected by %s KV PUT", store)
		}
	}
}

func TestV2SnapshotsListPriorityAndUserFilesProtected(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wRec := map[string]any{"key": "prio-1", "name": "一致星", "engineVersion": "1.7.4.0", "rulesVersion": "r4"}
	wBytes, _ := json.Marshal([]any{wRec})
	req, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader(wBytes))
	resp, _ := http.DefaultClient.Do(req)
	resp.Body.Close()

	wid := worldIDForIdentity("prio-1\x001.7.4.0\x00r4")
	sig := "prio-1\x001.7.4.0\x00r4|1|1|1|1|{}|polity=11|gv=2&gs=4"
	wDir, ok := findWorldDir(dataDir, wid)
	if !ok {
		t.Fatal("missing world dir")
	}

	// 在世界目录放用户自存文件（非程序托管），验证 listManagedFiles 严格白名单不会误纳入
	userFile := filepath.Join(wDir, "my-screenshot.png")
	if err := os.WriteFile(userFile, []byte("png-data"), 0o644); err != nil {
		t.Fatal(err)
	}
	managed, _, err := listManagedFiles(dataDir)
	if err != nil {
		t.Fatal(err)
	}
	for _, mf := range managed {
		if strings.HasSuffix(filepath.ToSlash(mf.relPath), "my-screenshot.png") {
			t.Fatalf("user file %q must not be included in V2 managed files", mf.relPath)
		}
	}

	// 同时写入 _global/snapshots/（旧值）与 worlds/<dir>/snapshot.json（权威值），验证列表与单键读取一致返回权威值
	oldVal, err := json.Marshal(map[string]any{"signature": sig, "ver": "global-old"})
	if err != nil {
		t.Fatal(err)
	}
	newVal, err := json.Marshal(map[string]any{"signature": sig, "ver": "world-authoritative"})
	if err != nil {
		t.Fatal(err)
	}
	env := kvEnvelope{Key: sig, Value: base64.StdEncoding.EncodeToString(oldVal)}
	envRaw, _ := json.Marshal(env)
	if err := writeFileAtomic(v2GlobalStoreDir(dataDir, "snapshots"), kvFileName(sig), envRaw, false); err != nil {
		t.Fatal(err)
	}
	if err := writeFileAtomic(wDir, "snapshot.json", newVal, false); err != nil {
		t.Fatal(err)
	}

	listResp, err := http.Get(srv.URL + "/__planet_data__/kv/snapshots?values=1")
	if err != nil {
		t.Fatal(err)
	}
	var listItems []kvListItem
	_ = json.NewDecoder(listResp.Body).Decode(&listItems)
	listResp.Body.Close()

	getResp, err := http.Get(srv.URL + "/__planet_data__/kv/snapshots/" + url.PathEscape(sig))
	if err != nil {
		t.Fatal(err)
	}
	gotSingle, _ := io.ReadAll(getResp.Body)
	getResp.Body.Close()

	if len(listItems) != 1 || listItems[0].Value != string(newVal) || string(gotSingle) != string(newVal) {
		t.Fatalf("list and single GET disagree: list=%+v single=%q want=%q", listItems, string(gotSingle), string(newVal))
	}
}

func TestWriteGateBlocksNewWritesAndClearsTombstonesOnLocationSwitch(t *testing.T) {
	stateDir := t.TempDir()
	srcDir := filepath.Join(t.TempDir(), "src-gate")
	dstDir := filepath.Join(t.TempDir(), "dst-gate")
	if err := os.MkdirAll(srcDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dstDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := ensureV2Layout(srcDir); err != nil {
		t.Fatal(err)
	}
	if err := ensureV2Layout(dstDir); err != nil {
		t.Fatal(err)
	}

	h := &handler{
		dataDir:        srcDir,
		defaultDataDir: srcDir,
		configPath:     filepath.Join(stateDir, storageConfigFileName),
		handler:        http.NotFoundHandler(),
	}
	defer h.releaseSaveDirectory()
	srv := httptest.NewServer(h)
	defer srv.Close()

	// 删除一个世界记录墓碑
	wid := worldIDForIdentity("tomb-world\x001.7.4.0\x00r4")
	delReq, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+wid, nil)
	delResp, err := http.DefaultClient.Do(delReq)
	if err != nil {
		t.Fatal(err)
	}
	delResp.Body.Close()

	// 验证目录冲突携带 X-Planet-Conflict: directory
	badDirReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader([]byte("[]")))
	badDirReq.Header.Set("X-Planet-Directory", url.PathEscape(filepath.Join(t.TempDir(), "wrong-dir")))
	badDirResp, err := http.DefaultClient.Do(badDirReq)
	if err != nil {
		t.Fatal(err)
	}
	badDirResp.Body.Close()
	if badDirResp.StatusCode != http.StatusConflict || badDirResp.Header.Get("X-Planet-Conflict") != "directory" {
		t.Fatalf("expected 409 directory conflict header, got status=%d header=%q", badDirResp.StatusCode, badDirResp.Header.Get("X-Planet-Conflict"))
	}

	// 模拟正在迁移：migrating=true 时新写必须返回 503
	h.migrating.Store(true)
	busyReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/kv/world-store/worlds", bytes.NewReader([]byte("[]")))
	busyResp, err := http.DefaultClient.Do(busyReq)
	if err != nil {
		t.Fatal(err)
	}
	busyResp.Body.Close()
	h.migrating.Store(false)
	if busyResp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 during migration, got %d", busyResp.StatusCode)
	}

	// 通过 location/set API 切换到新目录，验证墓碑已清空，同 ID 世界可正常写入新目录
	body, _ := json.Marshal(map[string]any{"path": dstDir, "mode": "switch"})
	swResp, err := http.Post(srv.URL+"/__planet_data__/location/set", "application/json", bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	swResp.Body.Close()
	if swResp.StatusCode != http.StatusOK {
		t.Fatalf("location/set switch failed: status=%d", swResp.StatusCode)
	}
	packReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader([]byte("fresh-in-new-dir")))
	packResp, err := http.DefaultClient.Do(packReq)
	if err != nil {
		t.Fatal(err)
	}
	packResp.Body.Close()
	if packResp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 after switching directory (tombstone cleared), got %d", packResp.StatusCode)
	}
}

func TestSnapshotPackCreateHeaderAllowsRecreateAfterDelete(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wid := worldIDForIdentity("recreate-1\x001.7.4.0\x00r4")
	// 先删除该世界留下墓碑
	delReq, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+wid, nil)
	delResp, err := http.DefaultClient.Do(delReq)
	if err != nil {
		t.Fatal(err)
	}
	delResp.Body.Close()

	// 普通迟到写必须返回 409 + X-Planet-Conflict: world-deleted
	lateReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader([]byte("late")))
	lateResp, err := http.DefaultClient.Do(lateReq)
	if err != nil {
		t.Fatal(err)
	}
	lateResp.Body.Close()
	if lateResp.StatusCode != http.StatusConflict || lateResp.Header.Get("X-Planet-Conflict") != "world-deleted" {
		t.Fatalf("expected 409 world-deleted, got status=%d header=%q", lateResp.StatusCode, lateResp.Header.Get("X-Planet-Conflict"))
	}

	// 带 X-Planet-World-Create: 1 的新建允许立即同 ID 重建
	createReq, _ := http.NewRequest(http.MethodPut, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/pack", bytes.NewReader([]byte("recreated-pack")))
	createReq.Header.Set("X-Planet-World-Create", "1")
	createResp, err := http.DefaultClient.Do(createReq)
	if err != nil {
		t.Fatal(err)
	}
	createResp.Body.Close()
	if createResp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 for explicit recreate with X-Planet-World-Create: 1, got %d", createResp.StatusCode)
	}
}

func TestSameInstanceRejectsFakeStaticServerWithoutDataPing(t *testing.T) {
	wantBuild := []byte("1740")
	dirID := directoryFingerprint(t.TempDir())
	wantEntry := []byte("<!doctype html><title>星球推演</title>")
	client := &http.Client{Timeout: time.Second}
	site := t.TempDir()
	catalog := testSiteCatalog("static page")
	if err := os.WriteFile(filepath.Join(site, "mod-catalog.json"), catalog, 0644); err != nil {
		t.Fatal(err)
	}

	// 1. 仅返回身份标识与静态 HTML 但无 /__planet_data__/ping（如 windows/server.py）的假实例必须被拒绝
	fakeSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/mod-catalog.json" {
			_, _ = w.Write(catalog)
			return
		}
		if r.URL.Path == IdentityPath {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(wantBuild)
			return
		}
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(wantEntry)
			return
		}
		http.NotFound(w, r)
	}))
	defer fakeSrv.Close()
	fakeU, _ := url.Parse(fakeSrv.URL)
	fakePort := 0
	for _, ch := range fakeU.Port() {
		fakePort = fakePort*10 + int(ch-'0')
	}
	if sameInstance(client, fakePort, wantBuild, wantEntry, site, "", dirID) {
		t.Fatalf("sameInstance must reject static server without /__planet_data__/ping")
	}

	// 2. 同时提供身份标识、站点页和 /__planet_data__/ping 200 的真实例应当通过识别
	realSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/mod-catalog.json" {
			_, _ = w.Write(catalog)
			return
		}
		if r.URL.Path == IdentityPath {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(wantBuild)
			return
		}
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(wantEntry)
			return
		}
		if r.URL.Path == "/__planet_data__/ping" {
			w.Header().Set(directoryIDHeader, dirID)
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"ok":true,"layoutVersion":2}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer realSrv.Close()
	realU, _ := url.Parse(realSrv.URL)
	realPort := 0
	for _, ch := range realU.Port() {
		realPort = realPort*10 + int(ch-'0')
	}
	if !sameInstance(client, realPort, wantBuild, wantEntry, site, "", dirID) {
		t.Fatalf("sameInstance should accept server with valid /__planet_data__/ping")
	}
}

func TestV2DeleteSnapshotManifestBlockedDuringMigration(t *testing.T) {
	dataDir := t.TempDir()
	if err := ensureV2Layout(dataDir); err != nil {
		t.Fatal(err)
	}
	h := &handler{dataDir: dataDir, defaultDataDir: dataDir, handler: http.NotFoundHandler()}
	srv := httptest.NewServer(h)
	defer srv.Close()

	wid := worldIDForIdentity("mig-del-manifest\x001.7.4.0\x00r4")
	wDir, err := ensureWorldDir(dataDir, wid, "迁移锁测试")
	if err != nil {
		t.Fatal(err)
	}
	manifestPath := filepath.Join(wDir, "snapshot.json")
	packPath := filepath.Join(wDir, "snapshot.pack")
	if err := os.WriteFile(manifestPath, []byte(`{"version":2}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(packPath, []byte("pack"), 0o644); err != nil {
		t.Fatal(err)
	}

	h.migrating.Store(true)
	req, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", nil)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("DELETE /snapshot/manifest during migration must return 503, got %d", resp.StatusCode)
	}
	if _, err := os.Stat(manifestPath); err != nil {
		t.Fatalf("snapshot.json must survive rejected delete: %v", err)
	}
	if _, err := os.Stat(packPath); err != nil {
		t.Fatalf("snapshot.pack must survive rejected delete: %v", err)
	}

	h.migrating.Store(false)
	req2, _ := http.NewRequest(http.MethodDelete, srv.URL+"/__planet_data__/worlds/"+wid+"/snapshot/manifest", nil)
	resp2, err := http.DefaultClient.Do(req2)
	if err != nil {
		t.Fatal(err)
	}
	resp2.Body.Close()
	if resp2.StatusCode != http.StatusOK {
		t.Fatalf("DELETE /snapshot/manifest after migration should return 200, got %d", resp2.StatusCode)
	}
	if _, err := os.Stat(manifestPath); !os.IsNotExist(err) {
		t.Fatalf("snapshot.json should be deleted after migration ends")
	}
}

func TestReplaceFileAtomicPreservesBackupWhenFinalMissing(t *testing.T) {
	dir := t.TempDir()
	finalPath := filepath.Join(dir, "worlds.json")
	bakPath := finalPath + ".bak"
	missingTmp := filepath.Join(dir, "missing.tmp")

	if err := os.WriteFile(bakPath, []byte(`{"backup":true}`), 0o644); err != nil {
		t.Fatal(err)
	}
	// final 已缺失，仅剩 .bak 作为唯一恢复点；当新 tmp 替换失败时，绝不能先删掉 .bak！
	if err := replaceFileAtomic(missingTmp, finalPath); err == nil {
		t.Fatalf("expected error when tmp file does not exist")
	}
	raw, err := os.ReadFile(bakPath)
	if err != nil {
		t.Fatalf("unique recovery .bak must be preserved when final is missing and replace fails: %v", err)
	}
	if string(raw) != `{"backup":true}` {
		t.Fatalf("unexpected .bak content: %q", string(raw))
	}
}
