package main

// V2 单世界独立文件夹存储引擎（每个世界一个清晰文件夹 + 单包快照）：
//
// 磁盘布局（dataDir 下）：
//   _global/
//     layout.json                 格式版本标记 {"version": 2, ...}
//     world-store/                全局列表与个人地球种子/历史备份等 KV
//     meta/                       原生真源标记、导入恢复日志等元记录
//     entities/ / versions/       实体与版本账本（向后兼容仓库协议）
//     deletions/ / drafts/        删除续跑日志与未绑定世界的独立草稿
//     shared/                     多世界共享原图、地球实测底图与独立草稿内容块
//     city-layouts/ / photos/     未归属单个世界的共享/游离布局与照片
//   worlds/
//     <世界名>__<worldId>/
//       world.json                人类可读的本世界完整元数据记录（便于识别与备份）
//       snapshot.pack             本世界最新一份推演快照的单包二进制归档（支持 HTTP Range 分片读取）
//       snapshot.json             本世界最新一份推演快照清单（version: 2）
//       layouts/                  本世界专属城图布局
//       photos/                   本世界专属笔记照片
//       assets/                   本世界专属导入底图/创作底稿
//
// 关键不变量：
//   - 删一个世界时只清理本程序的文件和空目录，保留用户自放的截图、说明等。
//   - 每颗世界最多保留 1 份快照（snapshot.pack + snapshot.json），写新快照时通过 staging 两阶段原子替换，
//     彻底杜绝旧版本/旧种子快照无限堆积。
//   - 旧 V1 扁平目录在启动拿锁后自动无损迁移，逐块复核 SHA-256，全部校验落盘后再切换 _global/layout.json 并清理旧目录。

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

const (
	v2GlobalDirName      = "_global"
	v2WorldsDirName      = "worlds"
	v2LayoutFile         = "layout.json"
	maxSnapshotPackBytes = int64(4) << 30
)

var (
	worldIDRe = regexp.MustCompile(`^(?:earth-personal|w-[0-9a-z]{7}[0-9a-z-]{7}-[0-9a-z]{1,8})$`)
	// Windows 保留设备名，避免直接用作目录名导致创建或删除失败。
	winReservedNames = map[string]bool{
		"CON": true, "PRN": true, "AUX": true, "NUL": true,
		"COM1": true, "COM2": true, "COM3": true, "COM4": true, "COM5": true,
		"COM6": true, "COM7": true, "COM8": true, "COM9": true,
		"LPT1": true, "LPT2": true, "LPT3": true, "LPT4": true, "LPT5": true,
		"LPT6": true, "LPT7": true, "LPT8": true, "LPT9": true,
	}
	v1LegacyStores = []string{
		"world-store", "entities", "versions", "deletions",
		"city-layouts", "photos", "snapshots", "drafts", "meta",
	}
)

type v2LayoutMeta struct {
	Version             int   `json:"version"`
	MigratedAt          int64 `json:"migratedAt,omitempty"`
	MigratedWorlds      int   `json:"migratedWorlds,omitempty"`
	MigratedSnapshots   int   `json:"migratedSnapshots,omitempty"`
	DroppedOldSnapshots int   `json:"droppedOldSnapshots,omitempty"`
	DroppedLegacyBlobs  int   `json:"droppedLegacyBlobs,omitempty"`
	PreviousFileCount   int   `json:"previousFileCount,omitempty"`
	CurrentFileCount    int   `json:"currentFileCount,omitempty"`
}

type worldRecordLite struct {
	Key           string         `json:"key"`
	Name          string         `json:"name"`
	Builtin       bool           `json:"builtin"`
	EngineVersion string         `json:"engineVersion"`
	RulesVersion  string         `json:"rulesVersion"`
	Updated       float64        `json:"updated"`
	State         map[string]any `json:"state"`
	Evidence      any            `json:"evidence"`
}

type v1SnapshotPacked struct {
	Type string `json:"type"`
	Hash string `json:"hash"`
}

type v1SnapshotManifest struct {
	Version   int                 `json:"version"`
	Signature string              `json:"signature"`
	BodyHash  string              `json:"bodyHash"`
	Packed    []v1SnapshotPacked  `json:"packed"`
	Archives  map[string][]string `json:"archives"`
}

type v2ChunkRef struct {
	Offset int64  `json:"offset"`
	Length int64  `json:"length"`
	Hash   string `json:"hash"`
}

type v2PackedChunkRef struct {
	Type   string `json:"type"`
	Offset int64  `json:"offset"`
	Length int64  `json:"length"`
	Hash   string `json:"hash"`
}

type v2SnapshotManifest struct {
	Version    int                     `json:"version"`
	WorldID    string                  `json:"worldId"`
	Signature  string                  `json:"signature"`
	BundleSize int64                   `json:"bundleSize"`
	BundleHash string                  `json:"bundleHash"`
	Body       v2ChunkRef              `json:"body"`
	Packed     []v2PackedChunkRef      `json:"packed"`
	Archives   map[string][]v2ChunkRef `json:"archives"`
}

type worldFolderSummary struct {
	WorldID     string `json:"worldId"`
	DirName     string `json:"dirName"`
	Name        string `json:"name"`
	Files       int    `json:"files"`
	Bytes       int64  `json:"bytes"`
	HasSnapshot bool   `json:"hasSnapshot"`
}

// jsHashText 与 src/ui/world-repository.ts 的 hashText 保持逐位一致（按 UTF-16 码元计算）。
// 注意：JS 中 h2 ^= h2 >>> 13 的结果是带符号 int32，负数转 36 进制带 '-' 且 padStart(7, '0') 补在最前。
func jsHashText(text string) string {
	units := utf16.Encode([]rune(text))
	var h1 uint32 = 0x811c9dc5
	var h2 uint32 = 0x01000193
	for _, c := range units {
		u := uint32(c)
		h1 ^= u
		h1 = uint32(uint64(h1) * 0x01000193)
		h2 = uint32(uint64(h2^u) * 0x5bd1e995)
		h2 ^= h2 >> 13
	}
	s1 := strconv.FormatUint(uint64(h1), 36)
	for len(s1) < 7 {
		s1 = "0" + s1
	}
	s2 := strconv.FormatInt(int64(int32(h2)), 36)
	for len(s2) < 7 {
		s2 = "0" + s2
	}
	return s1 + s2
}

func worldIDForIdentity(identity string) string {
	unitsLen := len(utf16.Encode([]rune(identity)))
	return "w-" + jsHashText(identity) + "-" + strconv.FormatInt(int64(unitsLen), 36)
}

func worldIDForRecord(rec worldRecordLite) string {
	if rec.Builtin {
		return "earth-personal"
	}
	return worldIDForIdentity(rec.Key + "\x00" + rec.EngineVersion + "\x00" + rec.RulesVersion)
}

func worldIDFromSnapshotSignature(sig string) string {
	if sig == "" || strings.HasPrefix(sig, "1703r9:") {
		return ""
	}
	if sig == "earth-personal" || strings.HasPrefix(sig, "earth-personal|") {
		return "earth-personal"
	}
	head, _, _ := strings.Cut(sig, "|")
	if strings.Count(head, "\x00") == 2 {
		return worldIDForIdentity(head)
	}
	return ""
}

func isValidWorldID(id string) bool {
	return worldIDRe.MatchString(id)
}

func sanitizeWorldFolderLabel(name string) string {
	name = strings.TrimSpace(name)
	var b strings.Builder
	lastSpace := false
	count := 0
	for _, r := range name {
		if r < 32 || r == 127 || strings.ContainsRune(`<>:"/\|?*`, r) {
			r = '-'
		}
		if r == '\t' || r == '\n' || r == '\r' || r == ' ' {
			if lastSpace {
				continue
			}
			lastSpace = true
			r = ' '
		} else {
			lastSpace = false
		}
		b.WriteRune(r)
		count++
		if count >= 32 {
			break
		}
	}
	clean := strings.TrimRight(strings.TrimSpace(b.String()), ". ")
	if clean == "" {
		clean = "未命名世界"
	}
	if winReservedNames[strings.ToUpper(clean)] {
		clean = "_" + clean
	}
	return clean
}

func worldFolderName(displayName, worldID string) string {
	return sanitizeWorldFolderLabel(displayName) + "__" + worldID
}

func isV2Layout(dataDir string) bool {
	if dataDir == "" {
		return false
	}
	raw, err := os.ReadFile(filepath.Join(dataDir, v2GlobalDirName, v2LayoutFile))
	if err != nil {
		return false
	}
	var m v2LayoutMeta
	return json.Unmarshal(raw, &m) == nil && m.Version == 2
}

func v2GlobalStoreDir(dataDir, store string) string {
	return filepath.Join(dataDir, v2GlobalDirName, store)
}

func v2SharedBlobsDir(dataDir string) string {
	return filepath.Join(dataDir, v2GlobalDirName, "shared")
}

func v2WorldsRoot(dataDir string) string {
	return filepath.Join(dataDir, v2WorldsDirName)
}

func extractWorldIDFromDirName(dirName string) string {
	if isValidWorldID(dirName) {
		return dirName
	}
	if idx := strings.LastIndex(dirName, "__"); idx >= 0 {
		id := dirName[idx+2:]
		if isValidWorldID(id) {
			return id
		}
	}
	return ""
}

func findWorldDir(dataDir, worldID string) (string, bool) {
	if !isValidWorldID(worldID) {
		return "", false
	}
	entries, err := os.ReadDir(v2WorldsRoot(dataDir))
	if err != nil {
		return "", false
	}
	suffix := "__" + worldID
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		name := e.Name()
		if name == worldID || strings.HasSuffix(name, suffix) {
			dir := filepath.Join(v2WorldsRoot(dataDir), name)
			if hasWorldFiles(dir) {
				return dir, true
			}
		}
	}
	return "", false
}

func isSnapshotStaging(name string) bool {
	const prefix = "snapshot.pack.staging"
	suffix, ok := strings.CutPrefix(name, prefix+".")
	return name == prefix || ok && blobNameRe.MatchString(suffix)
}

// 用户文件可能让已删除的目录保留原名，不能把它识别成可写的世界。
func hasWorldFiles(dir string) bool {
	if _, err := os.Lstat(filepath.Join(dir, "world.json")); err == nil {
		return true
	}
	files, _ := os.ReadDir(dir)
	for _, f := range files {
		if f.Name() == "snapshot.json" || f.Name() == "snapshot.pack" || isSnapshotStaging(f.Name()) {
			return true
		}
	}
	return false
}

func ensureWorldDir(dataDir, worldID, displayName string) (string, error) {
	existing, _ := findWorldDir(dataDir, worldID)
	return prepareWorldDir(dataDir, worldID, displayName, existing)
}

func prepareWorldDir(dataDir, worldID, displayName, existing string) (string, error) {
	if !isValidWorldID(worldID) {
		return "", errors.New("世界编号不合法")
	}
	wantName := worldFolderName(displayName, worldID)
	wantPath := filepath.Join(v2WorldsRoot(dataDir), wantName)
	if existing != "" {
		if displayName != "" && filepath.Base(existing) != wantName {
			// 世界改名时尽力同步重命名目录；若目录正在被资源管理器打开占锁，保留原目录名继续服务。
			if _, statErr := os.Stat(wantPath); errors.Is(statErr, os.ErrNotExist) {
				if os.Rename(existing, wantPath) == nil {
					return wantPath, nil
				}
			}
		}
		return existing, nil
	}
	if err := os.MkdirAll(wantPath, 0o755); err != nil {
		return "", err
	}
	return wantPath, nil
}

func writeWorldRecord(dir string, raw json.RawMessage) error {
	// 对原始 JSON 直接缩进，避免先解码成浮点数造成大整数精度丢失。
	formatted, err := json.MarshalIndent(raw, "", "  ")
	if err != nil {
		return err
	}
	formatted = append(formatted, '\n')
	if current, err := os.ReadFile(filepath.Join(dir, "world.json")); err == nil && bytes.Equal(formatted, current) {
		return nil
	}
	return writeFileAtomic(dir, "world.json", formatted, false)
}

// 仅在持有目录锁后整理，任何可疑目录或记录都不能被当成空仓。
func ensureV2Layout(dataDir string) error {
	if dataDir == "" {
		return errors.New("未指定存档目录")
	}
	if ready, err := inspectSaveLayout(dataDir); ready || err != nil {
		return err
	}
	old, err := inspectLegacyFiles(dataDir)
	if err != nil {
		return err
	}
	// 两个顶层目录必须由本次操作独占创建。回滚时只删除本次新建的文件及已变空的目录。
	global, worlds := filepath.Join(dataDir, v2GlobalDirName), v2WorldsRoot(dataDir)
	if err := os.Mkdir(global, 0755); err != nil {
		return err
	}
	if err := os.Mkdir(worlds, 0755); err != nil {
		_ = os.Remove(global)
		return err
	}
	if len(old.records) != 0 {
		err = migrateV1ToV2(dataDir, old)
	} else {
		meta := v2LayoutMeta{Version: 2, MigratedAt: time.Now().UnixMilli()}
		raw, _ := json.MarshalIndent(meta, "", "  ")
		err = writeFileAtomic(global, v2LayoutFile, append(raw, '\n'), false)
	}
	if err != nil {
		_ = os.Remove(worlds)
		_ = os.Remove(global)
	}
	return err
}

// 删除前必须能确认全部共享引用。任一受管记录无法读取时，保留世界供修复。
func readWorldReferences(dir string) (map[string][]byte, error) {
	out := map[string][]byte{}
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		name := strings.TrimSuffix(e.Name(), ".bak")
		if !strings.HasSuffix(name, ".json") || !blobNameRe.MatchString(strings.TrimSuffix(name, ".json")) {
			continue
		}
		key, value, err := readSaveRecord(filepath.Join(dir, e.Name()))
		if err != nil {
			return nil, err
		}
		if _, exists := out[key]; exists {
			return nil, fmt.Errorf("旧存档记录与备份同时存在，请先核对：%s", e.Name())
		}
		out[key] = value
	}
	return out, nil
}

func collectHashesFromAny(v any, out map[string]bool) {
	switch x := v.(type) {
	case string:
		if blobNameRe.MatchString(x) {
			out[x] = true
		}
	case []any:
		for _, item := range x {
			collectHashesFromAny(item, out)
		}
	case map[string]any:
		for _, item := range x {
			collectHashesFromAny(item, out)
		}
	}
}

func collectRecordAssetHashes(rec worldRecordLite) map[string]bool {
	out := map[string]bool{}
	for k, v := range rec.State {
		if k == "codeMount" {
			continue
		}
		collectHashesFromAny(v, out)
	}
	return out
}

func collectRecordPhotoIDs(rec worldRecordLite) map[string]bool {
	out := map[string]bool{}
	var visit func(any)
	visit = func(v any) {
		switch x := v.(type) {
		case []any:
			for _, item := range x {
				visit(item)
			}
		case map[string]any:
			if photo, ok := x["photo"].(map[string]any); ok {
				if id, ok := photo["id"].(string); ok && id != "" {
					out[id] = true
				}
			}
			if blocks, ok := x["blocks"].([]any); ok {
				for _, b := range blocks {
					if bm, ok := b.(map[string]any); ok {
						if id, ok := bm["photo"].(string); ok && id != "" {
							out[id] = true
						}
					}
				}
			}
			for _, item := range x {
				visit(item)
			}
		}
	}
	visit(rec.Evidence)
	return out
}

func collectRecordDraftIDs(rec worldRecordLite) map[string]bool {
	out := map[string]bool{}
	for _, slot := range []string{"creation", "humanEdit"} {
		if m, ok := rec.State[slot].(map[string]any); ok {
			if d, ok := m["draft"].(string); ok && d != "" {
				out[d] = true
			}
		}
	}
	return out
}

func cityWorldIDForKey(key string) string {
	if key == "" {
		return ""
	}
	var b strings.Builder
	b.WriteString("planet-")
	for _, r := range key {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	return b.String()
}

func parseCityLayoutWorldIDFromKey(key string) string {
	var tuple []any
	if json.Unmarshal([]byte(key), &tuple) != nil || len(tuple) == 0 {
		return ""
	}
	if s, ok := tuple[0].(string); ok {
		return s
	}
	return ""
}

// V1 快照合并后可回收已识别的旧分块。其余内容块即使未出现在世界列表中也要保留。
func markSnapshotChunks(blobs map[string]bool, m v1SnapshotManifest) bool {
	if m.Packed == nil || m.Archives == nil {
		return false
	}
	mark := func(hash string) bool {
		if _, ok := blobs[hash]; !ok {
			return false
		}
		blobs[hash] = true
		return true
	}
	for _, p := range m.Packed {
		if p.Type == "" || !mark(p.Hash) {
			return false
		}
	}
	for _, list := range m.Archives {
		if list == nil {
			return false
		}
		for _, hash := range list {
			if !mark(hash) {
				return false
			}
		}
	}
	return mark(m.BodyHash)
}

func appendBlobToBundle(w io.Writer, bundleHasher io.Writer, srcPath, expectedHash string, offset *int64) (v2ChunkRef, error) {
	f, err := os.Open(srcPath)
	if err != nil {
		return v2ChunkRef{}, err
	}
	defer f.Close()
	chunkHasher := sha256.New()
	start := *offset
	buf := make([]byte, 64*1024)
	n, err := io.CopyBuffer(io.MultiWriter(w, bundleHasher, chunkHasher), f, buf)
	if err != nil {
		return v2ChunkRef{}, err
	}
	actual := hex.EncodeToString(chunkHasher.Sum(nil))
	if actual != expectedHash {
		return v2ChunkRef{}, fmt.Errorf("块摘要不匹配：%s", expectedHash)
	}
	*offset += n
	return v2ChunkRef{Offset: start, Length: n, Hash: expectedHash}, nil
}

func bundleV1SnapshotToWorldDir(contentsDir, worldDir, worldID string, m v1SnapshotManifest) error {
	tmp, err := os.CreateTemp(worldDir, ".snap-pack-tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	cleaned := false
	defer func() {
		if !cleaned {
			_ = os.Remove(tmpName)
		}
	}()

	bundleHasher := sha256.New()
	var offset int64
	bodyRef, err := appendBlobToBundle(tmp, bundleHasher, filepath.Join(contentsDir, m.BodyHash), m.BodyHash, &offset)
	if err != nil {
		_ = tmp.Close()
		return err
	}
	packedRefs := make([]v2PackedChunkRef, 0, len(m.Packed))
	for _, p := range m.Packed {
		ref, aerr := appendBlobToBundle(tmp, bundleHasher, filepath.Join(contentsDir, p.Hash), p.Hash, &offset)
		if aerr != nil {
			_ = tmp.Close()
			return aerr
		}
		packedRefs = append(packedRefs, v2PackedChunkRef{
			Type:   p.Type,
			Offset: ref.Offset,
			Length: ref.Length,
			Hash:   ref.Hash,
		})
	}
	archiveKeys := make([]string, 0, len(m.Archives))
	for k := range m.Archives {
		archiveKeys = append(archiveKeys, k)
	}
	sort.Strings(archiveKeys)
	archiveRefs := make(map[string][]v2ChunkRef, len(archiveKeys))
	for _, k := range archiveKeys {
		list := m.Archives[k]
		outList := make([]v2ChunkRef, 0, len(list))
		for _, h := range list {
			ref, aerr := appendBlobToBundle(tmp, bundleHasher, filepath.Join(contentsDir, h), h, &offset)
			if aerr != nil {
				_ = tmp.Close()
				return aerr
			}
			outList = append(outList, ref)
		}
		archiveRefs[k] = outList
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}

	packPath := filepath.Join(worldDir, "snapshot.pack")
	if err := replaceFileAtomic(tmpName, packPath); err != nil {
		return err
	}
	cleaned = true

	v2Manifest := v2SnapshotManifest{
		Version:    2,
		WorldID:    worldID,
		Signature:  m.Signature,
		BundleSize: offset,
		BundleHash: hex.EncodeToString(bundleHasher.Sum(nil)),
		Body:       bodyRef,
		Packed:     packedRefs,
		Archives:   archiveRefs,
	}
	raw, err := json.Marshal(v2Manifest)
	if err == nil {
		err = writeFileAtomic(worldDir, "snapshot.json", raw, false)
	}
	if err != nil {
		_ = os.Remove(packPath)
	}
	return err
}

func migrateV1ToV2(dataDir string, old legacyInventory) error {
	contentsDir := filepath.Join(dataDir, "contents")
	wsKV := old.records["world-store"]
	committed := false
	var created []string
	defer func() {
		if !committed {
			for i := len(created) - 1; i >= 0; i-- {
				_ = os.Remove(created[i])
			}
		}
	}()
	dirs := make(map[string]bool)
	copyManaged := func(src, dst, hash string) error {
		dir := filepath.Dir(dst)
		if !dirs[dir] {
			if err := os.Mkdir(dir, 0755); err != nil {
				return err
			}
			dirs[dir] = true
			created = append(created, dir)
		}
		if _, err := os.Lstat(dst); !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("目标文件已存在或不可访问：%s", dst)
		}
		copied, _, err := copyFileVerified(src, dst, hash)
		if copied {
			created = append(created, dst)
		}
		return err
	}

	// 1. 解析全部存活世界（worlds 列表 + earth-world）
	type liveWorld struct {
		worldID  string
		rec      worldRecordLite
		raw      json.RawMessage
		dir      string
		assets   map[string]bool
		photos   map[string]bool
		drafts   map[string]bool
		cityKeys map[string]bool
	}
	liveByID := map[string]*liveWorld{}
	addLive := func(rawItem json.RawMessage, forceBuiltin bool) error {
		var rec worldRecordLite
		if json.Unmarshal(rawItem, &rec) != nil || rec.Key == "" {
			return errors.New("旧存档中有无法识别的世界记录")
		}
		if forceBuiltin {
			rec.Builtin = true
		}
		wid := worldIDForRecord(rec)
		if _, exists := liveByID[wid]; exists {
			return fmt.Errorf("旧存档中有重复的世界编号：%s", wid)
		}
		lw := &liveWorld{
			worldID:  wid,
			rec:      rec,
			raw:      rawItem,
			assets:   collectRecordAssetHashes(rec),
			photos:   collectRecordPhotoIDs(rec),
			drafts:   collectRecordDraftIDs(rec),
			cityKeys: map[string]bool{wid: true},
		}
		if cwid := cityWorldIDForKey(rec.Key); cwid != "" {
			lw.cityKeys[cwid] = true
		}
		liveByID[wid] = lw
		return nil
	}
	if rawEarth, ok := wsKV["earth-world"]; ok {
		if err := addLive(rawEarth.value, true); err != nil {
			return err
		}
	}
	if rawWorlds, ok := wsKV["worlds"]; ok {
		var arr []json.RawMessage
		if json.Unmarshal(rawWorlds.value, &arr) != nil || arr == nil {
			return errors.New("旧存档的世界列表无法解析")
		}
		for _, item := range arr {
			if err := addLive(item, false); err != nil {
				return err
			}
		}
	}

	// 建立资产/照片/草稿/城图的归属反查表，区分单世界专属与跨世界共享。
	assetOwners := map[string]map[string]bool{}
	photoOwners := map[string]map[string]bool{}
	draftOwners := map[string]map[string]bool{}
	cityOwners := map[string]map[string]bool{}
	for wid, lw := range liveByID {
		for h := range lw.assets {
			if assetOwners[h] == nil {
				assetOwners[h] = map[string]bool{}
			}
			assetOwners[h][wid] = true
		}
		for p := range lw.photos {
			if photoOwners[p] == nil {
				photoOwners[p] = map[string]bool{}
			}
			photoOwners[p][wid] = true
		}
		for d := range lw.drafts {
			if draftOwners[d] == nil {
				draftOwners[d] = map[string]bool{}
			}
			draftOwners[d][wid] = true
		}
		for ck := range lw.cityKeys {
			if cityOwners[ck] == nil {
				cityOwners[ck] = map[string]bool{}
			}
			cityOwners[ck][wid] = true
		}
	}

	// 额外保护：地球参考底图、重演前地球原档、全部现有草稿内容块。
	sharedBlobs := map[string]bool{}
	if refRaw, ok := wsKV["earth-reference-hash"]; ok {
		ref := string(refRaw.value)
		if _, err := os.Stat(filepath.Join(contentsDir, ref)); err != nil {
			return fmt.Errorf("旧存档缺少地球参考底图：%w", err)
		}
		sharedBlobs[ref] = true
	}
	if prevRaw, ok := wsKV["earth-previous"]; ok {
		var prevRec worldRecordLite
		if json.Unmarshal(prevRaw.value, &prevRec) != nil || prevRec.Key == "" {
			return errors.New("旧存档的地球备份无法解析")
		}
		for h := range collectRecordAssetHashes(prevRec) {
			sharedBlobs[h] = true
		}
	}
	for dKey, dVal := range old.records["drafts"] {
		var draft struct{ ID, Hash string }
		if json.Unmarshal(dVal.value, &draft) != nil || draft.ID != dKey || !blobNameRe.MatchString(draft.Hash) {
			return fmt.Errorf("旧存档的草稿记录无效：%s", dVal.name)
		}
		h := draft.Hash
		if _, err := os.Stat(filepath.Join(contentsDir, h)); err != nil {
			return fmt.Errorf("旧存档缺少草稿内容：%w", err)
		}
		if owners := draftOwners[dKey]; len(owners) == 1 {
			for wid := range owners {
				if assetOwners[h] == nil {
					assetOwners[h] = map[string]bool{}
				}
				assetOwners[h][wid] = true
			}
		} else {
			sharedBlobs[h] = true
		}
	}

	// 2. 为每颗存活世界创建清晰独立目录并写入易读 world.json
	for _, lw := range liveByID {
		name := lw.rec.Name
		if name == "" && lw.rec.Builtin {
			name = "地球"
		}
		dir := filepath.Join(v2WorldsRoot(dataDir), worldFolderName(name, lw.worldID))
		if err := os.Mkdir(dir, 0755); err != nil {
			return err
		}
		lw.dir = dir
		created = append(created, dir)
		if err := writeWorldRecord(dir, lw.raw); err != nil {
			return err
		}
		created = append(created, filepath.Join(dir, "world.json"))
	}

	// 3. 精选每颗存活世界的最新有效快照并打包为单文件 snapshot.pack + snapshot.json
	type snapCandidate struct {
		manifest v1SnapshotManifest
		modTime  time.Time
		isGS4    bool
	}
	bestSnap := map[string]snapCandidate{}
	totalV1Snaps := len(old.records["snapshots"])
	for key, rec := range old.records["snapshots"] {
		var sm v1SnapshotManifest
		if json.Unmarshal(rec.value, &sm) != nil || sm.Version != 1 || sm.Signature != key ||
			!markSnapshotChunks(old.blobs, sm) {
			return fmt.Errorf("旧快照清单或分块不完整：%s", rec.name)
		}
		wid := worldIDFromSnapshotSignature(sm.Signature)
		if wid == "" {
			return fmt.Errorf("无法识别旧快照所属的世界：%s", rec.name)
		}
		if liveByID[wid] == nil {
			continue // 已删除世界的快照。
		}
		isGS4 := strings.Contains(sm.Signature, "gs=4")
		prev, has := bestSnap[wid]
		if !has || (isGS4 && !prev.isGS4) || (isGS4 == prev.isGS4 && rec.modified.After(prev.modTime)) {
			bestSnap[wid] = snapCandidate{manifest: sm, modTime: rec.modified, isGS4: isGS4}
		}
	}
	migratedSnaps := 0
	for wid, cand := range bestSnap {
		lw := liveByID[wid]
		if lw == nil || lw.dir == "" {
			continue
		}
		if err := bundleV1SnapshotToWorldDir(contentsDir, lw.dir, wid, cand.manifest); err != nil {
			return fmt.Errorf("合并世界快照失败（%s）：%w", wid, err)
		}
		created = append(created, filepath.Join(lw.dir, "snapshot.pack"), filepath.Join(lw.dir, "snapshot.json"))
		migratedSnaps++
	}

	// 4. 搬运世界专属资产与全局共享资产（逐块校验 SHA-256）
	for hash, snapshot := range old.blobs {
		if !snapshot && len(assetOwners[hash]) == 0 {
			sharedBlobs[hash] = true
		}
	}
	for h, owners := range assetOwners {
		if sharedBlobs[h] || len(owners) > 1 {
			sharedBlobs[h] = true
			continue
		}
		if _, exists := old.blobs[h]; !exists {
			continue // 世界状态中的 64 位哈希不一定指向内容仓。
		}
		src := filepath.Join(contentsDir, h)
		for wid := range owners {
			lw := liveByID[wid]
			if lw == nil || lw.dir == "" {
				continue
			}
			dst := filepath.Join(lw.dir, "assets", h)
			if err := copyManaged(src, dst, h); err != nil {
				return fmt.Errorf("迁移世界资产失败（%s）：%w", h, err)
			}
		}
	}
	for h := range sharedBlobs {
		if _, exists := old.blobs[h]; !exists {
			continue
		}
		src := filepath.Join(contentsDir, h)
		dst := filepath.Join(v2SharedBlobsDir(dataDir), h)
		if err := copyManaged(src, dst, h); err != nil {
			return fmt.Errorf("迁移共享资产失败（%s）：%w", h, err)
		}
	}

	// 5. 只复制预检通过的记录。独占的城图、照片归所在世界，其他记录归全局仓。
	for store, rows := range old.records {
		if store == "snapshots" {
			continue
		}
		for key, rec := range rows {
			dstDir := v2GlobalStoreDir(dataDir, store)
			var owners map[string]bool
			var subDir string
			switch store {
			case "city-layouts":
				owners, subDir = cityOwners[parseCityLayoutWorldIDFromKey(key)], "layouts"
			case "photos":
				owners, subDir = photoOwners[key], "photos"
			}
			if len(owners) == 1 {
				for wid := range owners {
					dstDir = filepath.Join(liveByID[wid].dir, subDir)
				}
			}
			src := filepath.Join(dataDir, store, rec.name)
			if err := copyManaged(src, filepath.Join(dstDir, kvFileName(key)), ""); err != nil {
				return fmt.Errorf("整理旧仓 %s 失败：%w", store, err)
			}
		}
	}
	// 6. 全部新文件已落盘且校验完毕：提交布局标记后只清理已核对的旧文件和空目录。
	layoutMeta := v2LayoutMeta{
		Version:             2,
		MigratedAt:          time.Now().UnixMilli(),
		MigratedWorlds:      len(liveByID),
		MigratedSnapshots:   migratedSnaps,
		DroppedOldSnapshots: totalV1Snaps - migratedSnaps,
		PreviousFileCount:   len(old.files),
	}
	rawMeta, _ := json.MarshalIndent(layoutMeta, "", "  ")
	rawMeta = append(rawMeta, '\n')
	if err := writeFileAtomic(filepath.Join(dataDir, v2GlobalDirName), v2LayoutFile, rawMeta, false); err != nil {
		return err
	}
	committed = true
	if err := cleanupMigratedManagedFiles(dataDir, old.files); err != nil {
		return fmt.Errorf("新版存档已写入，部分旧文件未能清理：%w", err)
	}
	_, afterStats, _ := listManagedFiles(dataDir)
	layoutMeta.CurrentFileCount = afterStats.Files
	layoutMeta.DroppedLegacyBlobs = len(old.blobs) - afterStats.Blobs
	if layoutMeta.DroppedLegacyBlobs < 0 {
		layoutMeta.DroppedLegacyBlobs = 0
	}
	rawMeta, _ = json.MarshalIndent(layoutMeta, "", "  ")
	rawMeta = append(rawMeta, '\n')
	_ = writeFileAtomic(filepath.Join(dataDir, v2GlobalDirName), v2LayoutFile, rawMeta, false)
	fmt.Printf("存档目录已整理为单世界文件夹结构：%d 颗世界，文件数 %d → %d（已清理 %d 份过期快照）\n",
		len(liveByID), len(old.files), afterStats.Files, layoutMeta.DroppedOldSnapshots)
	return nil
}

// syncWorldFoldersFromStore 在 V2 模式下同步 world-store/worlds 或 earth-world 到 worlds/<名>__<id>/world.json。
func syncWorldFoldersFromStore(dataDir, key string, data []byte) {
	// 调用方持有写锁。一次列表更新只枚举一次目录，改名或新建后同步更新索引。
	root := v2WorldsRoot(dataDir)
	entries, err := os.ReadDir(root)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return
	}
	dirs := make(map[string]string, len(entries))
	for _, e := range entries {
		if e.IsDir() {
			if id := extractWorldIDFromDirName(e.Name()); id != "" && dirs[id] == "" {
				dirs[id] = filepath.Join(root, e.Name())
			}
		}
	}
	writeOne := func(rawItem json.RawMessage, forceBuiltin bool) {
		var rec worldRecordLite
		if json.Unmarshal(rawItem, &rec) != nil {
			return
		}
		if forceBuiltin {
			rec.Builtin = true
		}
		if rec.Key == "" && !rec.Builtin {
			return
		}
		wid := worldIDForRecord(rec)
		name := rec.Name
		if name == "" && rec.Builtin {
			name = "地球"
		}
		dir, err := prepareWorldDir(dataDir, wid, name, dirs[wid])
		if err != nil {
			return
		}
		dirs[wid] = dir
		_ = writeWorldRecord(dir, rawItem)
	}
	if key == "earth-world" {
		writeOne(json.RawMessage(data), true)
		return
	}
	if key == "worlds" {
		var arr []json.RawMessage
		if json.Unmarshal(data, &arr) == nil {
			for _, item := range arr {
				writeOne(item, false)
			}
		}
	}
}

// preserveSharedWorldFilesBeforeDelete 在整目录删除某世界前，把本世界 assets/ 或 photos/ 中
// 仍被其他存活世界、历史地球备份或草稿引用的文件先提升到 _global/，避免跨世界复用同一底图时误删。
func preserveSharedWorldFilesBeforeDelete(dataDir, deletingWorldID string, files []managedFile) error {
	keepAssets := map[string]bool{}
	keepPhotos := map[string]bool{}

	if entries, err := os.ReadDir(v2WorldsRoot(dataDir)); err != nil {
		return err
	} else {
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			otherID := extractWorldIDFromDirName(e.Name())
			if otherID == "" || otherID == deletingWorldID {
				continue
			}
			raw, rerr := os.ReadFile(filepath.Join(v2WorldsRoot(dataDir), e.Name(), "world.json"))
			if errors.Is(rerr, os.ErrNotExist) {
				continue
			}
			var rec worldRecordLite
			if rerr != nil || json.Unmarshal(raw, &rec) != nil || rec.Key == "" {
				return fmt.Errorf("无法核对其他世界的共享资源：%s", e.Name())
			}
			for h := range collectRecordAssetHashes(rec) {
				keepAssets[h] = true
			}
			for p := range collectRecordPhotoIDs(rec) {
				keepPhotos[kvFileName(p)] = true
			}
		}
	}
	wsKV, err := readWorldReferences(v2GlobalStoreDir(dataDir, "world-store"))
	if err != nil {
		return err
	}
	if refRaw, ok := wsKV["earth-reference-hash"]; ok {
		ref := strings.TrimSpace(string(refRaw))
		if blobNameRe.MatchString(ref) {
			keepAssets[ref] = true
		}
	}
	if prevRaw, ok := wsKV["earth-previous"]; ok {
		var prevRec worldRecordLite
		if json.Unmarshal(prevRaw, &prevRec) != nil || prevRec.Key == "" {
			return errors.New("无法核对地球备份中的共享资源")
		}
		for h := range collectRecordAssetHashes(prevRec) {
			keepAssets[h] = true
		}
		for p := range collectRecordPhotoIDs(prevRec) {
			keepPhotos[kvFileName(p)] = true
		}
	}
	drafts, err := readWorldReferences(v2GlobalStoreDir(dataDir, "drafts"))
	if err != nil {
		return err
	}
	for _, dVal := range drafts {
		var draft struct{ Hash string }
		if json.Unmarshal(dVal, &draft) != nil || !blobNameRe.MatchString(draft.Hash) {
			return errors.New("无法核对草稿中的共享资源")
		}
		keepAssets[draft.Hash] = true
	}

	for _, file := range files {
		src := filepath.Join(v2WorldsRoot(dataDir), file.relPath)
		name := strings.TrimSuffix(filepath.Base(src), ".bak")
		store := filepath.Base(filepath.Dir(src))
		if store == "assets" && keepAssets[name] {
			dst := filepath.Join(v2SharedBlobsDir(dataDir), name)
			if _, _, cerr := copyFileVerified(src, dst, name); cerr != nil {
				return fmt.Errorf("提升共享资产失败（%s）：%w", name, cerr)
			}
		}
		if store == "photos" && keepPhotos[name] {
			dst := filepath.Join(v2GlobalStoreDir(dataDir, "photos"), name)
			if _, _, cerr := copyFileVerified(src, dst, ""); cerr != nil {
				return fmt.Errorf("提升共享照片失败（%s）：%w", name, cerr)
			}
		}
	}
	return nil
}

// 只删已知世界文件，不递归清空该目录。个人文件保留原位置，空的受管目录随后移除。
func deleteWorldFiles(root, worldID, dir string) error {
	if _, err := inspectSaveLayout(root); err != nil {
		return err
	}
	var files []managedFile
	var dirs []string
	err := filepath.WalkDir(dir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if isSaveLink(info) {
			return fmt.Errorf("世界目录包含链接或重解析点：%s", path)
		}
		if d.IsDir() {
			if path == dir || filepath.Dir(path) == dir && (d.Name() == "assets" || d.Name() == "photos" || d.Name() == "layouts") {
				// 独享资源可能已由前端先行删除，空的受管目录也应参与最后的清理。
				dirs = append(dirs, path)
				return nil
			}
			return filepath.SkipDir
		}
		rel, err := filepath.Rel(v2WorldsRoot(root), path)
		if err != nil {
			return err
		}
		name := d.Name()
		managed := isManagedV2RelPath(v2WorldsDirName+"/"+filepath.ToSlash(strings.TrimSuffix(rel, ".bak")), path)
		if filepath.Dir(path) == dir {
			managed = managed || name == "snapshot.pack.prev" || isSnapshotStaging(name)
			if name == "world.json" || name == "world.json.bak" {
				var rec worldRecordLite
				if !readSnapshotJSON(path, &rec) || rec.Key == "" || (worldID != "earth-personal" && worldIDForRecord(rec) != worldID) {
					return fmt.Errorf("世界记录与目录编号不符：%s", path)
				}
			}
		} else if managed && filepath.Base(filepath.Dir(path)) == "assets" {
			if actual, _, e := hashFileSHA256(path); e != nil || actual != strings.TrimSuffix(name, ".bak") {
				return fmt.Errorf("世界资产无法验证：%s", path)
			}
		} else if managed {
			if _, _, err := readSaveRecord(path); err != nil {
				return err
			}
		}
		if managed && info.Mode().IsRegular() {
			files = append(files, managedFile{relPath: rel})
		}
		return nil
	})
	if err != nil {
		return err
	}
	if err := preserveSharedWorldFilesBeforeDelete(root, worldID, files); err != nil {
		return err
	}
	return cleanupMigratedManagedFiles(v2WorldsRoot(root), files, dirs...)
}

// ---------- V2 专属世界文件夹路由处理器 ----------

func (h *handler) serveDataWorlds(w http.ResponseWriter, r *http.Request, rest string) {
	// GET /__planet_data__/worlds -> 列出全部世界文件夹摘要
	if rest == "" || rest == "/" {
		if r.Method != http.MethodGet {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		dataDir := h.dataDir
		h.dataMu.RUnlock()
		list := listWorldFolders(dataDir)
		writeJSON(w, http.StatusOK, list)
		return
	}

	rawID, sub, hasSub := strings.Cut(strings.TrimPrefix(rest, "/"), "/")
	worldID, err := url.PathUnescape(rawID)
	if err != nil || !isValidWorldID(worldID) {
		http.Error(w, "世界编号不合法", http.StatusBadRequest)
		return
	}

	// DELETE /__planet_data__/worlds/<worldId> -> 先保护共享资源，再删除本世界的受管文件。
	if !hasSub || sub == "" {
		if r.Method != http.MethodDelete {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机删除", http.StatusForbidden)
			return
		}
		if !h.enterWrite(w) {
			return
		}
		defer h.writeGate.RUnlock()
		h.dataMu.Lock()
		defer h.dataMu.Unlock()
		if h.migrating.Load() {
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			return
		}
		if dir, ok := findWorldDir(h.dataDir, worldID); ok {
			if err := deleteWorldFiles(h.dataDir, worldID, dir); err != nil {
				http.Error(w, "清理世界文件失败："+err.Error(), http.StatusInternalServerError)
				return
			}
		}
		h.markWorldDeletedLocked(worldID)
		w.WriteHeader(http.StatusOK)
		return
	}

	switch sub {
	case "snapshot/pack":
		h.serveWorldSnapshotPack(w, r, worldID)
	case "snapshot/manifest":
		h.serveWorldSnapshotManifest(w, r, worldID)
	default:
		http.NotFound(w, r)
	}
}

// 中断发生在换包和提交清单之间时，只有旧包符合已提交的清单。仅在发现
// .prev 或 .bak 时校验文件内容；两份均无法确认则保留原件，避免误删可恢复数据。
func recoverInterruptedSnapshot(worldDir string) {
	id := extractWorldIDFromDirName(filepath.Base(worldDir))
	if id == "" {
		return
	}
	manifest := filepath.Join(worldDir, "snapshot.json")
	raw, err := os.ReadFile(manifest)
	fromBackup := errors.Is(err, os.ErrNotExist)
	if fromBackup {
		raw, err = os.ReadFile(manifest + ".bak")
	}
	var m v2SnapshotManifest
	if err != nil || json.Unmarshal(raw, &m) != nil || m.Version != 2 || m.WorldID != id ||
		m.BundleSize <= 0 || !blobNameRe.MatchString(m.BundleHash) {
		return
	}
	pack := filepath.Join(worldDir, "snapshot.pack")
	prev := pack + ".prev"
	currentOK := m.matchesPack(pack)
	if !currentOK && !m.matchesPack(prev) {
		return
	}
	if fromBackup && os.Rename(manifest+".bak", manifest) != nil {
		return
	}
	if currentOK {
		_ = os.Remove(prev)
	} else {
		_ = os.Rename(prev, pack)
	}
}

func (m *v2SnapshotManifest) matchesPack(path string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != m.BundleSize {
		return false
	}
	sum, size, err := hashFileSHA256(path)
	return err == nil && size == m.BundleSize && sum == m.BundleHash
}

func removeWorldSnapshotStagingFiles(worldDir string, keepName string) {
	entries, err := os.ReadDir(worldDir)
	if err != nil {
		return
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		fn := e.Name()
		if fn == keepName {
			continue
		}
		if isSnapshotStaging(fn) {
			_ = os.Remove(filepath.Join(worldDir, fn))
		}
	}
}

func pruneStaleSnapshotStagingFiles(worldDir string, maxAge time.Duration) {
	entries, err := os.ReadDir(worldDir)
	if err != nil {
		return
	}
	now := time.Now()
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		fn := e.Name()
		if !isSnapshotStaging(fn) {
			continue
		}
		if info, ierr := e.Info(); ierr == nil && now.Sub(info.ModTime()) >= maxAge {
			_ = os.Remove(filepath.Join(worldDir, fn))
		}
	}
}

func (h *handler) serveWorldSnapshotPack(w http.ResponseWriter, r *http.Request, worldID string) {
	switch r.Method {
	case http.MethodPut:
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机写入", http.StatusForbidden)
			return
		}
		if !h.enterWrite(w) {
			return
		}
		defer h.writeGate.RUnlock()
		startedAt := time.Now()
		allowCreate := strings.TrimSpace(r.Header.Get("X-Planet-World-Create")) == "1"
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		targetDataDir := h.dataDir
		_, hadWorldDir := findWorldDir(targetDataDir, worldID)
		deletedBefore := !hadWorldDir && !allowCreate && h.isWorldDeletedLocked(worldID)
		h.dataMu.RUnlock()
		if deletedBefore {
			w.Header().Set("X-Planet-Conflict", "world-deleted")
			http.Error(w, "世界已删除，取消写入快照", http.StatusConflict)
			return
		}
		displayName := r.Header.Get("X-Planet-World-Name")
		if dec, uerr := url.PathUnescape(displayName); uerr == nil && dec != "" {
			displayName = dec
		}

		stagingDir := filepath.Join(targetDataDir, v2GlobalDirName)
		if err := os.MkdirAll(stagingDir, 0o755); err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		tmp, err := os.CreateTemp(stagingDir, ".pack-tmp-*")
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		tmpName := tmp.Name()
		cleaned := false
		defer func() {
			if !cleaned {
				_ = os.Remove(tmpName)
			}
		}()
		hasher := sha256.New()
		// 单世界整包上限 4 GiB（支持超大型历史世界快照）
		limited := http.MaxBytesReader(w, r.Body, maxSnapshotPackBytes)
		n, err := io.Copy(io.MultiWriter(tmp, hasher), limited)
		if err != nil {
			_ = tmp.Close()
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				http.Error(w, "快照包超出上限", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "读取快照包失败", http.StatusBadRequest)
			return
		}
		if err := tmp.Sync(); err != nil {
			_ = tmp.Close()
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		if err := tmp.Close(); err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		sum := hex.EncodeToString(hasher.Sum(nil))
		if expect := strings.TrimSpace(r.Header.Get("X-Planet-Bundle-SHA256")); expect != "" && expect != sum {
			http.Error(w, "快照包摘要不一致", http.StatusUnprocessableEntity)
			return
		}

		h.dataMu.Lock()
		if h.migrating.Load() {
			h.dataMu.Unlock()
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) || !sameDirPath(h.dataDir, targetDataDir) {
			h.dataMu.Unlock()
			if !sameDirPath(h.dataDir, targetDataDir) && r.Header.Get("X-Planet-Directory") == "" {
				w.Header().Set("X-Planet-Conflict", "directory")
				http.Error(w, "存档目录已切换", http.StatusConflict)
			}
			return
		}
		currentWorldDir, exists := findWorldDir(targetDataDir, worldID)
		if !exists {
			delAt, wasDel := h.worldDeletedAtLocked(worldID)
			deletedDuringUpload := wasDel && delAt.After(startedAt)
			if hadWorldDir || deletedDuringUpload || (!allowCreate && wasDel) {
				h.dataMu.Unlock()
				w.Header().Set("X-Planet-Conflict", "world-deleted")
				http.Error(w, "世界已删除，取消写入快照", http.StatusConflict)
				return
			}
			if allowCreate && wasDel {
				delete(h.deletedWorlds, worldID)
			}
			var werr error
			currentWorldDir, werr = ensureWorldDir(targetDataDir, worldID, displayName)
			if werr != nil {
				h.dataMu.Unlock()
				http.Error(w, "无法准备世界目录", http.StatusInternalServerError)
				return
			}
		}
		// 按内容摘要隔离暂存文件名，防止并发上传同一世界快照时互相覆盖或误删他人暂存包。
		stagingPath := filepath.Join(currentWorldDir, "snapshot.pack.staging."+sum)
		err = replaceFileAtomic(tmpName, stagingPath)
		if err == nil {
			cleaned = true
		}
		h.dataMu.Unlock()
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusCreated, map[string]any{"size": n, "sha256": sum})

	case http.MethodGet, http.MethodHead:
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		worldDir, ok := findWorldDir(h.dataDir, worldID)
		if !ok {
			h.dataMu.RUnlock()
			http.NotFound(w, r)
			return
		}
		f, err := os.Open(filepath.Join(worldDir, "snapshot.pack"))
		h.dataMu.RUnlock()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Type", "application/octet-stream")
		// http.ServeContent 原生支持 Range: bytes=offset-end 分片按需零拷贝读取。
		http.ServeContent(w, r, "snapshot.pack", time.Time{}, f)

	case http.MethodDelete:
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机删除", http.StatusForbidden)
			return
		}
		if !h.enterWrite(w) {
			return
		}
		defer h.writeGate.RUnlock()
		h.dataMu.Lock()
		defer h.dataMu.Unlock()
		if h.migrating.Load() {
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			return
		}
		if worldDir, ok := findWorldDir(h.dataDir, worldID); ok {
			_ = os.Remove(filepath.Join(worldDir, "snapshot.pack"))
			_ = os.Remove(filepath.Join(worldDir, "snapshot.pack.prev"))
			removeWorldSnapshotStagingFiles(worldDir, "")
			_ = os.Remove(filepath.Join(worldDir, "snapshot.json"))
		}
		w.WriteHeader(http.StatusOK)

	default:
		http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
	}
}

func (h *handler) serveWorldSnapshotManifest(w http.ResponseWriter, r *http.Request, worldID string) {
	switch r.Method {
	case http.MethodPut, http.MethodPost:
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机写入", http.StatusForbidden)
			return
		}
		if !h.enterWrite(w) {
			return
		}
		defer h.writeGate.RUnlock()
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxKVBytes))
		if err != nil {
			http.Error(w, "读取清单失败", http.StatusBadRequest)
			return
		}
		var m v2SnapshotManifest
		if r.Method == http.MethodPut && (json.Unmarshal(raw, &m) != nil || m.Version != 2 || m.WorldID != worldID || !blobNameRe.MatchString(m.BundleHash) || m.BundleSize <= 0) {
			http.Error(w, "快照清单格式无效", http.StatusBadRequest)
			return
		}
		h.dataMu.Lock()
		defer h.dataMu.Unlock()
		if h.migrating.Load() {
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			return
		}
		worldDir, exists := findWorldDir(h.dataDir, worldID)
		if !exists {
			w.Header().Set("X-Planet-Conflict", "world-deleted")
			http.Error(w, "世界已删除，无法提交快照", http.StatusConflict)
			return
		}
		if r.Method == http.MethodPost {
			h.cloneWorldSnapshotLocked(w, worldID, worldDir, raw)
			return
		}
		hashStagingPath := filepath.Join(worldDir, "snapshot.pack.staging."+m.BundleHash)
		legacyStagingPath := filepath.Join(worldDir, "snapshot.pack.staging")
		packPath := filepath.Join(worldDir, "snapshot.pack")
		packPrevPath := filepath.Join(worldDir, "snapshot.pack.prev")
		var commitSource string
		if sum, sz, serr := hashFileSHA256(hashStagingPath); serr == nil {
			if sum != m.BundleHash || sz != m.BundleSize {
				_ = os.Remove(hashStagingPath)
				http.Error(w, "快照清单与暂存包不一致", http.StatusUnprocessableEntity)
				return
			}
			commitSource = hashStagingPath
		} else if sum, sz, lerr := hashFileSHA256(legacyStagingPath); lerr == nil && sum == m.BundleHash && sz == m.BundleSize {
			commitSource = legacyStagingPath
		} else if sum, sz, perr := hashFileSHA256(packPath); perr != nil || sum != m.BundleHash || sz != m.BundleSize {
			http.Error(w, "缺少对应的快照包文件", http.StatusConflict)
			return
		}
		swappedPack := false
		hadPrevPack := false
		if commitSource != "" {
			_ = os.Remove(packPrevPath)
			if _, serr := os.Stat(packPath); serr == nil {
				if berr := os.Rename(packPath, packPrevPath); berr != nil {
					http.Error(w, "备份旧快照包失败", http.StatusInternalServerError)
					return
				}
				hadPrevPack = true
			}
			if rerr := replaceFileAtomic(commitSource, packPath); rerr != nil {
				if hadPrevPack {
					_ = os.Rename(packPrevPath, packPath)
				}
				http.Error(w, "提交快照包失败", http.StatusInternalServerError)
				return
			}
			swappedPack = true
		}
		if err := writeFileAtomic(worldDir, "snapshot.json", raw, false); err != nil {
			// 清单落盘失败时回滚 snapshot.pack，避免磁盘上留下新版包配旧版清单的撕裂态。
			if swappedPack {
				if hadPrevPack {
					_ = replaceFileAtomic(packPrevPath, packPath)
				} else {
					_ = os.Remove(packPath)
				}
			}
			http.Error(w, "写入快照清单失败", http.StatusInternalServerError)
			return
		}
		if hadPrevPack {
			_ = os.Remove(packPrevPath)
		}
		// 清理早于 10 分钟的孤立失败暂存包，释放大空间且不误删并发刚上传的新暂存包。
		pruneStaleSnapshotStagingFiles(worldDir, 10*time.Minute)
		w.WriteHeader(http.StatusCreated)

	case http.MethodGet:
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		worldDir, ok := findWorldDir(h.dataDir, worldID)
		if !ok {
			h.dataMu.RUnlock()
			w.WriteHeader(http.StatusNoContent)
			return
		}
		raw, err := os.ReadFile(filepath.Join(worldDir, "snapshot.json"))
		h.dataMu.RUnlock()
		if errors.Is(err, os.ErrNotExist) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if err != nil {
			http.Error(w, "快照清单读取失败", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(raw)

	case http.MethodDelete:
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机删除", http.StatusForbidden)
			return
		}
		if !h.enterWrite(w) {
			return
		}
		defer h.writeGate.RUnlock()
		h.dataMu.Lock()
		defer h.dataMu.Unlock()
		if h.migrating.Load() {
			http.Error(w, "数据目录正在切换，请稍候", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			return
		}
		if worldDir, ok := findWorldDir(h.dataDir, worldID); ok {
			wantSig := r.URL.Query().Get("signature")
			shouldDelete := wantSig == ""
			if !shouldDelete {
				if rawSnap, rerr := os.ReadFile(filepath.Join(worldDir, "snapshot.json")); rerr == nil {
					var head struct {
						Signature string `json:"signature"`
					}
					if json.Unmarshal(rawSnap, &head) == nil && head.Signature == wantSig {
						shouldDelete = true
					}
				}
			}
			if shouldDelete {
				_ = os.Remove(filepath.Join(worldDir, "snapshot.json"))
				_ = os.Remove(filepath.Join(worldDir, "snapshot.pack"))
				_ = os.Remove(filepath.Join(worldDir, "snapshot.pack.prev"))
				removeWorldSnapshotStagingFiles(worldDir, "")
			}
		}
		w.WriteHeader(http.StatusOK)

	default:
		http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
	}
}

func listWorldFolders(dataDir string) []worldFolderSummary {
	out := []worldFolderSummary{}
	entries, err := os.ReadDir(v2WorldsRoot(dataDir))
	if err != nil {
		return out
	}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		wid := extractWorldIDFromDirName(e.Name())
		if wid == "" {
			continue
		}
		full := filepath.Join(v2WorldsRoot(dataDir), e.Name())
		if !hasWorldFiles(full) {
			continue
		}
		item := worldFolderSummary{WorldID: wid, DirName: e.Name(), Name: e.Name()}
		if raw, rerr := os.ReadFile(filepath.Join(full, "world.json")); rerr == nil {
			var rec worldRecordLite
			if json.Unmarshal(raw, &rec) == nil && rec.Name != "" {
				item.Name = rec.Name
			}
		}
		if _, serr := os.Stat(filepath.Join(full, "snapshot.json")); serr == nil {
			item.HasSnapshot = true
		}
		_ = filepath.WalkDir(full, func(_ string, d os.DirEntry, werr error) error {
			if werr != nil || d.IsDir() || strings.HasPrefix(d.Name(), ".") ||
				d.Name() == "snapshot.pack.staging" || strings.HasPrefix(d.Name(), "snapshot.pack.staging.") ||
				d.Name() == "snapshot.pack.prev" {
				return nil
			}
			if info, ierr := d.Info(); ierr == nil {
				item.Files++
				item.Bytes += info.Size()
			}
			return nil
		})
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].DirName < out[j].DirName })
	return out
}

// ---------- V2 模式下对既有 KV/Blob 路由的辅助函数 ----------

func v2KVReadDirs(dataDir, store string) []string {
	dirs := []string{}
	sub := ""
	switch store {
	case "city-layouts":
		sub = "layouts"
	case "photos":
		sub = "photos"
	}
	if sub != "" {
		if entries, err := os.ReadDir(v2WorldsRoot(dataDir)); err == nil {
			for _, e := range entries {
				if e.IsDir() && extractWorldIDFromDirName(e.Name()) != "" {
					dirs = append(dirs, filepath.Join(v2WorldsRoot(dataDir), e.Name(), sub))
				}
			}
		}
	}
	dirs = append(dirs, v2GlobalStoreDir(dataDir, store))
	return dirs
}

func v2KVWriteDir(dataDir, store, key, headerWorldID string) string {
	if isValidWorldID(headerWorldID) {
		// 仅写入已存在的世界目录；若目标世界已删除或尚未建目录，则回退到全局仓，绝不复活僵尸「未命名世界」目录。
		if store == "photos" {
			if dir, ok := findWorldDir(dataDir, headerWorldID); ok {
				return filepath.Join(dir, "photos")
			}
		}
		if store == "city-layouts" {
			if dir, ok := findWorldDir(dataDir, headerWorldID); ok {
				return filepath.Join(dir, "layouts")
			}
		}
	}
	if store == "city-layouts" {
		cwid := parseCityLayoutWorldIDFromKey(key)
		if isValidWorldID(cwid) {
			if dir, ok := findWorldDir(dataDir, cwid); ok {
				return filepath.Join(dir, "layouts")
			}
		}
		// 匹配 planet-<key> 格式到对应世界目录
		if strings.HasPrefix(cwid, "planet-") {
			if entries, err := os.ReadDir(v2WorldsRoot(dataDir)); err == nil {
				var matched string
				count := 0
				for _, e := range entries {
					if !e.IsDir() || extractWorldIDFromDirName(e.Name()) == "" {
						continue
					}
					full := filepath.Join(v2WorldsRoot(dataDir), e.Name())
					raw, rerr := os.ReadFile(filepath.Join(full, "world.json"))
					if rerr != nil {
						continue
					}
					var rec worldRecordLite
					if json.Unmarshal(raw, &rec) == nil && cityWorldIDForKey(rec.Key) == cwid {
						matched = filepath.Join(full, "layouts")
						count++
					}
				}
				if count == 1 {
					return matched
				}
			}
		}
	}
	return v2GlobalStoreDir(dataDir, store)
}

func v2FindBlobPath(dataDir, hash string) (string, bool) {
	shared := filepath.Join(v2SharedBlobsDir(dataDir), hash)
	if _, err := os.Stat(shared); err == nil {
		return shared, true
	}
	if entries, err := os.ReadDir(v2WorldsRoot(dataDir)); err == nil {
		for _, e := range entries {
			if !e.IsDir() || extractWorldIDFromDirName(e.Name()) == "" {
				continue
			}
			p := filepath.Join(v2WorldsRoot(dataDir), e.Name(), "assets", hash)
			if _, err := os.Stat(p); err == nil {
				return p, true
			}
		}
	}
	return "", false
}

func v2ListBlobHashes(dataDir string) []string {
	seen := map[string]bool{}
	scanDir := func(dir string) {
		entries, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		for _, e := range entries {
			if !e.IsDir() && blobNameRe.MatchString(e.Name()) {
				seen[e.Name()] = true
			}
		}
	}
	scanDir(v2SharedBlobsDir(dataDir))
	if entries, err := os.ReadDir(v2WorldsRoot(dataDir)); err == nil {
		for _, e := range entries {
			if e.IsDir() && extractWorldIDFromDirName(e.Name()) != "" {
				scanDir(filepath.Join(v2WorldsRoot(dataDir), e.Name(), "assets"))
			}
		}
	}
	hashes := make([]string, 0, len(seen))
	for h := range seen {
		hashes = append(hashes, h)
	}
	sort.Strings(hashes)
	return hashes
}
