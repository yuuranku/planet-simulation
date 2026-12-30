package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
)

var soloVersions = regexp.MustCompile(`^m[a-z]+:[1-9][0-9]{0,3}(,[a-z]+:[1-9][0-9]{0,3})*$`)

// 与 Config.encode 一致，只剥离 x 中的单图版本，不忽略自定义参数、关联重摇、底稿摘要等输入。
func soloHistoryKey(key string) (base, rolls string) {
	q, err := url.ParseQuery(key)
	if err != nil || q.Get("w") == "" || q.Get("s") == "" || len(q.Get("h")) != 16 || q.Has("earth") || len(q["x"]) > 1 {
		return "", ""
	}
	if _, err := hex.DecodeString(q.Get("h")); err != nil || q.Get("h") != strings.ToLower(q.Get("h")) {
		return "", ""
	}
	if q.Has("x") {
		var keep []string
		for _, tag := range strings.Split(q.Get("x"), "~") {
			switch {
			case tag == "":
				return "", ""
			case !strings.HasPrefix(tag, "m"):
				keep = append(keep, tag)
			case rolls != "" || !soloVersions.MatchString(tag):
				return "", ""
			default:
				rolls = tag
			}
		}
		q.Del("x")
		if len(keep) != 0 {
			q.Set("x", strings.Join(keep, "~"))
		}
	}
	return q.Encode(), rolls
}

// 编辑后必须标为编辑前历史。单图重摇则必须保留旧底稿及其完整的编辑状态。
func cloneSnapshotSource(from, to, worldID string, solo bool) string {
	const marker = "|pre-edit=1"
	fromID := worldIDFromSnapshotSignature(from)
	if !strings.HasPrefix(fromID, "w-") || !strings.HasPrefix(worldID, "w-") ||
		fromID == worldID || worldIDFromSnapshotSignature(to) != worldID {
		return ""
	}
	fromKey, sourceTail, _ := strings.Cut(from, "\x00")
	tail := strings.TrimSuffix(sourceTail, marker)
	toKey, targetTail, _ := strings.Cut(to, "\x00")
	engine, rest, _ := strings.Cut(tail, "\x00")
	rules, stages, _ := strings.Cut(rest, "|")
	if fromKey == "" || toKey == "" || engine == "" || rules == "" || stages == "" ||
		strings.Contains(stages, "\x00") || strings.Contains(tail, "|pre-edit=") {
		return ""
	}
	if solo {
		source, prior := soloHistoryKey(fromKey)
		target, next := soloHistoryKey(toKey)
		if source == "" || source != target || prior == next || targetTail != sourceTail {
			return ""
		}
	} else if targetTail != tail+marker {
		return ""
	}
	return fromID
}

func readSnapshotJSON(path string, dst any) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxKVBytes {
		return false
	}
	raw, err := os.ReadFile(path)
	return err == nil && json.Unmarshal(raw, dst) == nil
}

func savedSnapshotWorld(dir, signature string) bool {
	var rec struct {
		Key, EngineVersion, RulesVersion string
		Builtin                          bool
	}
	identity, _, _ := strings.Cut(signature, "|")
	return readSnapshotJSON(filepath.Join(dir, "world.json"), &rec) && !rec.Builtin &&
		rec.Key+"\x00"+rec.EngineVersion+"\x00"+rec.RulesVersion == identity
}

func linkedSnapshotPacks(source, target string) bool {
	a, errA := os.Lstat(source)
	b, errB := os.Lstat(target)
	return errA == nil && errB == nil && a.Mode().IsRegular() && os.SameFile(a, b)
}

// V2 各块连续写入。按文件偏移顺序读一遍，同时核对整个包和每个分块，避免传播损坏的清单。
func (m *v2SnapshotManifest) validClonePack(path string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != m.BundleSize ||
		m.BundleSize <= 0 || m.BundleSize > maxSnapshotPackBytes || m.Packed == nil || m.Archives == nil {
		return false
	}
	refs := []v2ChunkRef{m.Body}
	for _, p := range m.Packed {
		if p.Type == "" {
			return false
		}
		refs = append(refs, v2ChunkRef{Offset: p.Offset, Length: p.Length, Hash: p.Hash})
	}
	for _, list := range m.Archives {
		if list == nil {
			return false
		}
		refs = append(refs, list...)
	}
	sort.Slice(refs, func(i, j int) bool { return refs[i].Offset < refs[j].Offset })
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	bundle, chunk := sha256.New(), sha256.New()
	dst := io.MultiWriter(bundle, chunk)
	buf := make([]byte, 64<<10)
	var offset int64
	for _, ref := range refs {
		if ref.Offset != offset || ref.Length <= 0 || ref.Length > m.BundleSize-offset {
			return false
		}
		chunk.Reset()
		n, err := io.CopyBuffer(dst, io.LimitReader(f, ref.Length), buf)
		if err != nil || n != ref.Length || hex.EncodeToString(chunk.Sum(nil)) != ref.Hash {
			return false
		}
		offset += n
	}
	return offset == m.BundleSize && hex.EncodeToString(bundle.Sum(nil)) == m.BundleHash
}

// 调用方持有写入门锁和 dataMu。只承认已提交的清单与包，不创建世界，也不回收暂存文件。
func (h *handler) cloneWorldSnapshotLocked(w http.ResponseWriter, worldID, worldDir string, raw []byte) {
	var req struct {
		FromSignature string `json:"fromSignature"`
		Signature     string `json:"signature"`
		Solo          bool   `json:"solo"`
	}
	if json.Unmarshal(raw, &req) != nil {
		http.Error(w, "快照请求格式无效", http.StatusBadRequest)
		return
	}
	fromID := cloneSnapshotSource(req.FromSignature, req.Signature, worldID, req.Solo)
	if fromID == "" {
		http.Error(w, "历史快照签名不匹配", http.StatusPreconditionFailed)
		return
	}
	fromDir, ok := findWorldDir(h.dataDir, fromID)
	if !ok || h.isWorldDeletedLocked(fromID) || h.isWorldDeletedLocked(worldID) {
		w.Header().Set("X-Planet-Conflict", "world-deleted")
		http.Error(w, "世界已删除，无法复用历史快照", http.StatusConflict)
		return
	}
	if !isV2Layout(h.dataDir) || !savedSnapshotWorld(fromDir, req.FromSignature) || !savedSnapshotWorld(worldDir, req.Signature) {
		http.Error(w, "找不到对应的世界记录", http.StatusNotFound)
		return
	}
	fromPack := filepath.Join(fromDir, "snapshot.pack")
	var m v2SnapshotManifest
	if !readSnapshotJSON(filepath.Join(fromDir, "snapshot.json"), &m) || m.Version != 2 ||
		m.WorldID != fromID || m.Signature != req.FromSignature || !m.validClonePack(fromPack) {
		http.Error(w, "原世界没有可复用的完整历史快照", http.StatusPreconditionFailed)
		return
	}
	m.WorldID, m.Signature = worldID, req.Signature
	pack := filepath.Join(worldDir, "snapshot.pack")
	manifest := filepath.Join(worldDir, "snapshot.json")
	if _, err := os.Lstat(manifest); !errors.Is(err, os.ErrNotExist) {
		var existing v2SnapshotManifest
		if readSnapshotJSON(manifest, &existing) && reflect.DeepEqual(existing, m) &&
			(linkedSnapshotPacks(fromPack, pack) || m.matchesPack(pack)) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		http.Error(w, "目标世界已有其他快照", http.StatusPreconditionFailed)
		return
	}
	for _, backup := range []string{manifest + ".bak", pack + ".prev"} {
		if _, err := os.Lstat(backup); !errors.Is(err, os.ErrNotExist) {
			http.Error(w, "目标世界有待恢复的快照", http.StatusPreconditionFailed)
			return
		}
	}
	// Link 只会新建独立文件名，不覆盖已有包。后续 PUT 通过原子换包写入，不会修改共享字节。
	data, err := json.Marshal(m)
	if err != nil || int64(len(data)) > maxKVBytes || os.Link(fromPack, pack) != nil {
		http.Error(w, "无法为目标世界复用历史快照包", http.StatusPreconditionFailed)
		return
	}
	// 独立的临时清单也用 Link 排他发布。即使外部移走目录或写入清单，也不重建、不覆盖。
	if err := writeFileInExistingDirAtomic(worldDir, "snapshot.json", data, os.Link); err != nil {
		if linkedSnapshotPacks(fromPack, pack) {
			_ = os.Remove(pack)
		}
		http.Error(w, "写入历史快照清单失败", http.StatusPreconditionFailed)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
