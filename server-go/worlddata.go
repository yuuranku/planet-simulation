package main

// 本机数据接口（统一世界仓库的原生存储后端）：
//   GET                 /__planet_data__/ping                 探活（页面据此判断是否走原生存储）
//   GET                 /__planet_data__/blob                 列出全部内容块摘要（按字典序）
//   PUT/GET/HEAD/DELETE /__planet_data__/blob/<sha256>        内容寻址二进制块（原图、草稿、快照分块）
//   PUT/GET/DELETE      /__planet_data__/kv/<store>/<key>     结构化记录（实体/版本账本等 JSON）
//   GET                 /__planet_data__/kv/<store>           列出该仓全部原始键（?values=1 时批量返回键值与摘要）
//
// 数据落在 payloadAppDir() 下的 world-data/（可用 PLANET_WORLD_DATA 覆盖），
// 与版本 payload 目录、端口状态目录同级但独立：升级换 exe 不动它。
// 服务只监听 127.0.0.1；blob 名必须是 64 位小写十六进制摘要，校验不过返回 422。
// kv 文件名是键的 SHA-256（原键存在信封里），任意键都不会逃出仓目录。

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const worldDataPrefix = "/__planet_data__/"

var (
	blobNameRe   = regexp.MustCompile(`^[a-f0-9]{64}$`)
	saveTempName = regexp.MustCompile(`^\.(?:(?:blob|migrate|pack|snap-pack|xdev)-)?tmp-[0-9]{1,10}$`)
	kvStoreRe    = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
	maxBlobBytes = int64(1) << 30 // 1 GiB：底稿/原图远小于此，仅防误写
	maxKVBytes   = int64(64) << 20
)

func worldDataDir() (string, error) {
	cfg, err := resolveWorldDataConfig("")
	if err != nil {
		return "", err
	}
	return cfg.dataDir, nil
}

type kvEnvelope struct {
	Key   string `json:"k"`
	Value string `json:"v"` // base64
}

type kvEnvelopeRead struct {
	Key   string  `json:"k"`
	Value *string `json:"v"` // base64，nil 表示记录损坏缺字段
}

// 盘点键时仍校验整份 JSON 和 v 的类型，但不复制可能达数十 MB 的 base64 字符串。
type kvStringPresent bool

func (p *kvStringPresent) UnmarshalJSON(raw []byte) error {
	*p = len(raw) >= 2 && raw[0] == '"'
	return nil
}

func decodeKVListEntry(data []byte, includeValues bool) (key, value string, ok bool) {
	if includeValues {
		var env kvEnvelopeRead
		if json.Unmarshal(data, &env) != nil || env.Value == nil {
			return "", "", false
		}
		return env.Key, *env.Value, true
	}
	var head struct {
		Key   string          `json:"k"`
		Value kvStringPresent `json:"v"`
	}
	if json.Unmarshal(data, &head) != nil || !head.Value {
		return "", "", false
	}
	return head.Key, "", true
}

func (h *handler) checkDirectoryHeader(w http.ResponseWriter, r *http.Request) bool {
	if path := r.Header.Get("X-Planet-Directory"); path != "" {
		if expected, e := url.PathUnescape(path); e != nil || !sameDirPath(expected, h.dataDir) {
			w.Header().Set("X-Planet-Conflict", "directory")
			http.Error(w, "存档目录已切换", http.StatusConflict)
			return false
		}
	}
	return true
}

func isValidKVKey(key string) bool {
	// KV 底层采用 SHA-256 命名并以 JSON 落盘，snapshots/versions 复合键合法使用 '\x00' 分隔；
	// 仅拒绝空键、超长键以及非法 UTF-8 字节序列（防损坏 JSON 毒化整仓）。
	return key != "" && len(key) <= 4096 && utf8.ValidString(key)
}

type kvListItem struct {
	Key    string `json:"key"`
	Value  string `json:"value"`
	SHA256 string `json:"sha256"`
}

func kvFileName(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:]) + ".json"
}

func writeFileAtomic(dir, name string, data []byte, skipIfSameSize bool) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if skipIfSameSize {
		if st, err := os.Stat(filepath.Join(dir, name)); err == nil && st.Size() == int64(len(data)) {
			return nil // 内容寻址：同名同长即同内容（摘要已在写入前校验）
		}
	}
	return writeFileInExistingDirAtomic(dir, name, data, replaceFileAtomic)
}

func writeFileInExistingDirAtomic(dir, name string, data []byte, commit func(string, string) error) error {
	tmp, err := os.CreateTemp(dir, ".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return commit(tmpName, filepath.Join(dir, name))
}

func readKVFileWithBackup(final string) ([]byte, error) {
	data, err := os.ReadFile(final)
	if err == nil || !errors.Is(err, os.ErrNotExist) {
		return data, err
	}
	// 由读/CAS 调用方统一校验信封和键。备份损坏时不能当作主文件不存在。
	return os.ReadFile(final + ".bak")
}

// recoverAndCleanupDataDir 在独占目录锁就绪后恢复崩溃残留的孤儿 .json.bak，并清理遗留临时文件。
func recoverAndCleanupDataDir(dataDir string) {
	if dataDir == "" {
		return
	}
	cleanSubDir := func(subDir string, checkBak bool) {
		files, rerr := os.ReadDir(subDir)
		if rerr != nil {
			return
		}
		recoverSnapshot := false
		for _, f := range files {
			if f.IsDir() {
				continue
			}
			fn := f.Name()
			if saveTempName.MatchString(fn) || (filepath.Dir(subDir) == v2WorldsRoot(dataDir) && isSnapshotStaging(fn)) {
				_ = os.Remove(filepath.Join(subDir, fn))
				continue
			}
			if fn == "snapshot.pack.prev" {
				recoverSnapshot = true
				continue
			}
			if fn == "snapshot.json.bak" {
				if _, err := os.Stat(filepath.Join(subDir, "snapshot.json")); errors.Is(err, os.ErrNotExist) {
					recoverSnapshot = true
				}
				continue
			}
			if checkBak && strings.HasSuffix(fn, ".json.bak") {
				full := filepath.Join(subDir, fn)
				orig := strings.TrimSuffix(full, ".bak")
				if _, serr := os.Stat(orig); errors.Is(serr, os.ErrNotExist) {
					if raw, rferr := os.ReadFile(full); rferr == nil {
						var env kvEnvelopeRead
						if json.Unmarshal(raw, &env) == nil && env.Key != "" && env.Value != nil && kvFileName(env.Key) == filepath.Base(orig) {
							_ = os.Rename(full, orig)
						}
					}
				}
			}
		}
		if recoverSnapshot && filepath.Dir(subDir) == v2WorldsRoot(dataDir) {
			recoverInterruptedSnapshot(subDir)
		}
	}
	entries, err := os.ReadDir(dataDir)
	if err != nil {
		return
	}
	for _, sub := range entries {
		if !sub.IsDir() {
			continue
		}
		name := sub.Name()
		subDir := filepath.Join(dataDir, name)
		if name == v2GlobalDirName {
			cleanSubDir(subDir, false)
			if subs, serr := os.ReadDir(subDir); serr == nil {
				for _, g := range subs {
					if g.IsDir() && (knownManagedStores[g.Name()] || g.Name() == "shared") {
						cleanSubDir(filepath.Join(subDir, g.Name()), g.Name() != "shared")
					}
				}
			}
			continue
		}
		if name == v2WorldsDirName {
			if worlds, werr := os.ReadDir(subDir); werr == nil {
				for _, w := range worlds {
					if !w.IsDir() || extractWorldIDFromDirName(w.Name()) == "" {
						continue
					}
					wDir := filepath.Join(subDir, w.Name())
					cleanSubDir(wDir, false)
					cleanSubDir(filepath.Join(wDir, "layouts"), true)
					cleanSubDir(filepath.Join(wDir, "photos"), true)
					cleanSubDir(filepath.Join(wDir, "assets"), false)
				}
			}
			continue
		}
	}
}

func isLocalLoopbackHost(host string) bool {
	if host == "" {
		return true
	}
	h := host
	if parsed, _, err := net.SplitHostPort(host); err == nil {
		h = parsed
	}
	h = strings.ToLower(strings.Trim(h, "[]"))
	return h == "127.0.0.1" || h == "localhost" || h == "::1"
}

// 浏览器的 body.cancel() 可能先于服务端收到断开通知完成。导入和切目录
// 共用一个位置，短暂等待上次请求真正退出，超时只拒绝新请求，不抢占旧锁。
func (h *handler) enterImport(r *http.Request) bool {
	h.importOnce.Do(func() { h.importSlot = make(chan struct{}, 1) })
	select {
	case h.importSlot <- struct{}{}:
		if r.Context().Err() == nil {
			return true
		}
		h.leaveImport()
	case <-r.Context().Done():
	case <-time.After(50 * time.Millisecond):
	}
	return false
}

func (h *handler) leaveImport() { <-h.importSlot }

func (h *handler) serveWorldData(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-cache")
	if !isLocalLoopbackHost(r.Host) {
		if r.Body != nil {
			_, _ = io.Copy(io.Discard, io.LimitReader(r.Body, 4<<20))
		}
		http.Error(w, "仅允许本机回环访问", http.StatusForbidden)
		return
	}
	// 用转义路径切分：键里编码的 %2F 不会被解码成路径分隔符。
	rest := strings.TrimPrefix(r.URL.EscapedPath(), worldDataPrefix)
	if rest == "location" || strings.HasPrefix(rest, "location/") {
		h.serveDataLocation(w, r, strings.TrimPrefix(rest, "location"))
		return
	}
	if rest == "ping" {
		if r.Method != http.MethodGet {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		dir := h.currentDataDir()
		if dir == "" {
			http.Error(w, "本机数据目录不可用", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set(directoryIDHeader, directoryFingerprint(dir))
		if isV2Layout(dir) {
			w.Header().Set("X-Planet-Storage-Layout", "v2")
		}
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte("ok"))
		return
	}
	if h.migrating.Load() {
		http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
		return
	}
	if h.currentDataDir() == "" {
		http.Error(w, "本机数据目录不可用", http.StatusServiceUnavailable)
		return
	}
	switch {
	case rest == "import-lock":
		// 各浏览器不共享 Web Locks。响应存续期间独占导入日志，页面关闭也会释放。
		if r.Method != http.MethodPost || !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机导入", http.StatusForbidden)
			return
		}
		if !h.enterImport(r) {
			http.Error(w, "正在处理其他导入", http.StatusConflict)
			return
		}
		defer h.leaveImport()
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		rc := http.NewResponseController(w)
		if _, err := io.WriteString(w, "1"); err != nil {
			return
		}
		if rc.Flush() == nil {
			const maxImportLock = 10 * time.Minute
			timer := time.NewTimer(maxImportLock)
			defer timer.Stop()
			ticker := time.NewTicker(15 * time.Second)
			defer ticker.Stop()
			for {
				select {
				case <-r.Context().Done():
					return
				case <-timer.C:
					return
				case <-ticker.C:
					if _, err := io.WriteString(w, "\n"); err != nil || rc.Flush() != nil {
						return
					}
				}
			}
		}
	case rest == "worlds" || strings.HasPrefix(rest, "worlds/"):
		h.serveDataWorlds(w, r, strings.TrimPrefix(rest, "worlds"))
	case rest == "blob" || rest == "blob/":
		h.serveDataBlobList(w, r)
	case strings.HasPrefix(rest, "blob/"):
		h.serveDataBlob(w, r, strings.TrimPrefix(rest, "blob/"))
	case strings.HasPrefix(rest, "kv/"):
		h.serveDataKV(w, r, strings.TrimPrefix(rest, "kv/"))
	default:
		http.NotFound(w, r)
	}
}

func (h *handler) serveDataBlobList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
		return
	}
	h.dataMu.RLock()
	if !h.checkDirectoryHeader(w, r) {
		h.dataMu.RUnlock()
		return
	}
	if isV2Layout(h.dataDir) {
		hashes := v2ListBlobHashes(h.dataDir)
		h.dataMu.RUnlock()
		out, _ := json.Marshal(hashes)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(out)
		return
	}
	dir := filepath.Join(h.dataDir, "contents")
	entries, err := os.ReadDir(dir)
	h.dataMu.RUnlock()
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte("[]"))
			return
		}
		http.Error(w, "读取失败", http.StatusInternalServerError)
		return
	}
	hashes := []string{}
	for _, e := range entries {
		if e.IsDir() || !blobNameRe.MatchString(e.Name()) {
			continue
		}
		hashes = append(hashes, e.Name())
	}
	sort.Strings(hashes)
	out, _ := json.Marshal(hashes)
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(out)
}

func (h *handler) serveDataBlob(w http.ResponseWriter, r *http.Request, name string) {
	if !blobNameRe.MatchString(name) {
		http.Error(w, "块名必须是 64 位十六进制摘要", http.StatusBadRequest)
		return
	}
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
		// 无全局写锁下流式写入临时文件并增量校验 SHA-256 与体积上限，避免 1 GiB 堆内存 OOM 及阻塞全部并发读。
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		targetDataDir := h.dataDir
		v2 := isV2Layout(targetDataDir)
		headerWorldID := strings.TrimSpace(r.Header.Get("X-Planet-World-Id"))
		hadWorldDir := false
		if v2 && isValidWorldID(headerWorldID) {
			_, hadWorldDir = findWorldDir(targetDataDir, headerWorldID)
		}
		h.dataMu.RUnlock()
		var tmpDir string
		if v2 {
			tmpDir = v2SharedBlobsDir(targetDataDir)
		} else {
			tmpDir = filepath.Join(targetDataDir, "contents")
		}
		if err := os.MkdirAll(tmpDir, 0o755); err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		tmp, err := os.CreateTemp(tmpDir, ".blob-tmp-*")
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		tmpName := tmp.Name()
		cleaned := false
		cleanupTmp := func() {
			if !cleaned {
				cleaned = true
				_ = os.Remove(tmpName)
			}
		}
		defer cleanupTmp()

		hasher := sha256.New()
		limited := http.MaxBytesReader(w, r.Body, maxBlobBytes)
		_, err = io.Copy(io.MultiWriter(tmp, hasher), limited)
		if err != nil {
			_ = tmp.Close()
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				http.Error(w, "块体超出大小上限", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "读取请求体失败", http.StatusBadRequest)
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
		if hex.EncodeToString(hasher.Sum(nil)) != name {
			http.Error(w, "内容摘要与块名不一致", http.StatusUnprocessableEntity)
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
		var finalDir string
		if v2 {
			if isValidWorldID(headerWorldID) {
				if wDir, ok := findWorldDir(targetDataDir, headerWorldID); ok {
					finalDir = filepath.Join(wDir, "assets")
				} else if hadWorldDir {
					// 上传期间目标世界已被并发删除，绝不重建僵尸空目录。
					h.dataMu.Unlock()
					w.Header().Set("X-Planet-Conflict", "world-deleted")
					http.Error(w, "目标世界已删除", http.StatusConflict)
					return
				}
			}
			if finalDir == "" {
				finalDir = v2SharedBlobsDir(targetDataDir)
			}
		} else {
			finalDir = filepath.Join(targetDataDir, "contents")
		}
		if err := os.MkdirAll(finalDir, 0o755); err != nil {
			h.dataMu.Unlock()
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		final := filepath.Join(finalDir, name)
		// 始终用刚通过 SHA-256 校验的临时块原子替换目标，避免磁盘已有同长损坏块因仅检 Size 被永久跳过修复。
		err = replaceFileAtomic(tmpName, final)
		if err == nil {
			cleaned = true
		}
		h.dataMu.Unlock()
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusCreated)
	case http.MethodGet:
		// 仅在目录校验与打开文件句柄阶段持读锁，避免慢速网络传输期间阻塞写锁造成全站卡死。
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		var final string
		if isV2Layout(h.dataDir) {
			if p, ok := v2FindBlobPath(h.dataDir, name); ok {
				final = p
			}
		} else {
			final = filepath.Join(h.dataDir, "contents", name)
		}
		var f *os.File
		var err error
		if final != "" {
			f, err = os.Open(final)
		} else {
			err = os.ErrNotExist
		}
		h.dataMu.RUnlock()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Type", "application/octet-stream")
		http.ServeContent(w, r, name, time.Time{}, f)
	case http.MethodHead:
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		var final string
		if isV2Layout(h.dataDir) {
			if p, ok := v2FindBlobPath(h.dataDir, name); ok {
				final = p
			}
		} else {
			final = filepath.Join(h.dataDir, "contents", name)
		}
		var st os.FileInfo
		var err error
		if final != "" {
			st, err = os.Stat(final)
		} else {
			err = os.ErrNotExist
		}
		h.dataMu.RUnlock()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Length", strconv.FormatInt(st.Size(), 10))
		w.WriteHeader(http.StatusOK)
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
		if h.migrating.Load() {
			h.dataMu.Unlock()
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.Unlock()
			return
		}
		var err error
		if isV2Layout(h.dataDir) {
			shared := filepath.Join(v2SharedBlobsDir(h.dataDir), name)
			if rerr := os.Remove(shared); rerr != nil && !errors.Is(rerr, os.ErrNotExist) {
				err = rerr
			}
			if entries, derr := os.ReadDir(v2WorldsRoot(h.dataDir)); derr == nil {
				for _, e := range entries {
					if e.IsDir() && extractWorldIDFromDirName(e.Name()) != "" {
						p := filepath.Join(v2WorldsRoot(h.dataDir), e.Name(), "assets", name)
						if rerr := os.Remove(p); rerr != nil && !errors.Is(rerr, os.ErrNotExist) && err == nil {
							err = rerr
						}
					}
				}
			}
		} else {
			final := filepath.Join(h.dataDir, "contents", name)
			err = os.Remove(final)
		}
		h.dataMu.Unlock()
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			http.Error(w, "删除失败", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
	default:
		http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
	}
}

func (h *handler) serveDataKV(w http.ResponseWriter, r *http.Request, rest string) {
	store, rawKey, hasKey := strings.Cut(rest, "/")
	if !kvStoreRe.MatchString(store) || store == "contents" || store == v2GlobalDirName || store == v2WorldsDirName {
		http.Error(w, "仓名不合法", http.StatusBadRequest)
		return
	}
	if !hasKey || rawKey == "" {
		if r.Method != http.MethodGet {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		includeValues := r.URL.Query().Get("values") == "1"
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		v2 := isV2Layout(h.dataDir)
		var dirs []string
		if v2 {
			dirs = v2KVReadDirs(h.dataDir, store)
		} else {
			dirs = []string{filepath.Join(h.dataDir, store)}
		}
		var keys []string
		var items []kvListItem
		seenKeys := map[string]bool{}
		// V2 模式下 snapshots 仓与单键读/删/CAS 保持统一优先级：先读取各世界目录内权威 snapshot.json，再补扫 _global/snapshots/。
		if v2 && store == "snapshots" {
			if entries, derr := os.ReadDir(v2WorldsRoot(h.dataDir)); derr == nil {
				for _, e := range entries {
					if !e.IsDir() || extractWorldIDFromDirName(e.Name()) == "" {
						continue
					}
					raw, rerr := os.ReadFile(filepath.Join(v2WorldsRoot(h.dataDir), e.Name(), "snapshot.json"))
					if rerr != nil {
						if !errors.Is(rerr, os.ErrNotExist) {
							w.Header().Set("X-Planet-Incomplete", "1")
						}
						continue
					}
					var head struct {
						Signature string `json:"signature"`
					}
					if json.Unmarshal(raw, &head) != nil || head.Signature == "" {
						w.Header().Set("X-Planet-Incomplete", "1")
						continue
					}
					if seenKeys[head.Signature] {
						continue
					}
					seenKeys[head.Signature] = true
					if includeValues {
						sum := sha256.Sum256(raw)
						items = append(items, kvListItem{
							Key:    head.Signature,
							Value:  string(raw),
							SHA256: hex.EncodeToString(sum[:]),
						})
					} else {
						keys = append(keys, head.Signature)
					}
				}
			}
		}
		for _, dir := range dirs {
			entries, err := os.ReadDir(dir)
			if err != nil {
				if errors.Is(err, os.ErrNotExist) {
					continue
				}
				h.dataMu.RUnlock()
				http.Error(w, "读取失败", http.StatusInternalServerError)
				return
			}
			for _, e := range entries {
				if e.IsDir() {
					continue
				}
				name := e.Name()
				if strings.HasSuffix(name, ".json.bak") {
					if !blobNameRe.MatchString(strings.TrimSuffix(name, ".json.bak")) {
						continue
					}
					name = strings.TrimSuffix(name, ".bak")
					if _, err := os.Lstat(filepath.Join(dir, name)); err == nil {
						continue
					} else if !errors.Is(err, os.ErrNotExist) {
						w.Header().Set("X-Planet-Incomplete", "1")
						continue
					}
				} else if !strings.HasSuffix(name, ".json") {
					continue
				}
				// Keep healthy records visible, but never let cleanup mistake a partial inventory for a complete one.
				data, err := os.ReadFile(filepath.Join(dir, e.Name()))
				key, value, ok := decodeKVListEntry(data, includeValues)
				if err != nil || !ok || !isValidKVKey(key) || kvFileName(key) != name {
					w.Header().Set("X-Planet-Incomplete", "1")
					continue
				}
				if seenKeys[key] {
					continue
				}
				seenKeys[key] = true
				if includeValues {
					raw, err := base64.StdEncoding.DecodeString(value)
					if err != nil {
						w.Header().Set("X-Planet-Incomplete", "1")
						continue
					}
					sum := sha256.Sum256(raw)
					items = append(items, kvListItem{
						Key:    key,
						Value:  string(raw),
						SHA256: hex.EncodeToString(sum[:]),
					})
				} else {
					keys = append(keys, key)
				}
			}
		}
		h.dataMu.RUnlock()
		w.Header().Set("Content-Type", "application/json")
		if includeValues {
			if items == nil {
				items = []kvListItem{}
			}
			sort.Slice(items, func(i, j int) bool { return items[i].Key < items[j].Key })
			out, merr := json.Marshal(items)
			if merr != nil {
				http.Error(w, "序列化失败", http.StatusInternalServerError)
				return
			}
			_, _ = w.Write(out)
			return
		}
		if keys == nil {
			keys = []string{}
		}
		sort.Strings(keys)
		out, merr := json.Marshal(keys)
		if merr != nil {
			http.Error(w, "序列化失败", http.StatusInternalServerError)
			return
		}
		_, _ = w.Write(out)
		return
	}
	key, err := url.PathUnescape(rawKey)
	if err != nil || !isValidKVKey(key) {
		http.Error(w, "键不合法", http.StatusBadRequest)
		return
	}
	fileName := kvFileName(key)
	switch r.Method {
	case http.MethodPut:
		if !isAllowedLoopbackOrigin(r) {
			http.Error(w, "仅允许本机写入", http.StatusForbidden)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxKVBytes))
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				http.Error(w, "记录超出大小上限", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "读取请求体失败", http.StatusBadRequest)
			return
		}
		env := kvEnvelope{Key: key, Value: base64.StdEncoding.EncodeToString(data)}
		raw, _ := json.Marshal(env)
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
		v2 := isV2Layout(h.dataDir)
		var dir string
		if v2 {
			dir = v2KVWriteDir(h.dataDir, store, key, strings.TrimSpace(r.Header.Get("X-Planet-World-Id")))
		} else {
			dir = filepath.Join(h.dataDir, store)
		}
		if prior := r.Header.Get("X-Planet-Prior"); prior != "" {
			match := false
			checkedV2Snap := false
			if v2 && store == "snapshots" {
				if wid := worldIDFromSnapshotSignature(key); wid != "" {
					if wDir, ok := findWorldDir(h.dataDir, wid); ok {
						if rawSnap, rerr := os.ReadFile(filepath.Join(wDir, "snapshot.json")); rerr == nil {
							var head struct {
								Signature string `json:"signature"`
							}
							if json.Unmarshal(rawSnap, &head) == nil && head.Signature == key {
								checkedV2Snap = true
								sum := sha256.Sum256(rawSnap)
								match = hex.EncodeToString(sum[:]) == prior
							}
						}
					}
				}
			}
			if !checkedV2Snap {
				var old []byte
				e := os.ErrNotExist
				checkDirs := []string{dir}
				if v2 {
					checkDirs = v2KVReadDirs(h.dataDir, store)
				}
				for _, cd := range checkDirs {
					b, rerr := readKVFileWithBackup(filepath.Join(cd, fileName))
					if rerr == nil {
						old, e = b, nil
						break
					}
					if !errors.Is(rerr, os.ErrNotExist) {
						e = rerr
					}
				}
				var saved kvEnvelopeRead
				match = errors.Is(e, os.ErrNotExist) && prior == "-"
				if e == nil && json.Unmarshal(old, &saved) == nil && saved.Key == key && saved.Value != nil {
					body, decodeErr := base64.StdEncoding.DecodeString(*saved.Value)
					sum := sha256.Sum256(body)
					match = decodeErr == nil && hex.EncodeToString(sum[:]) == prior
				}
			}
			if !match {
				http.Error(w, "存档已更改", http.StatusPreconditionFailed)
				return
			}
		}
		err = writeFileAtomic(dir, fileName, raw, false)
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		if v2 {
			// 若同一键早先落在旧位置（如 _global/<store>），清理旧位置副本避免双副本分裂。
			for _, otherDir := range v2KVReadDirs(h.dataDir, store) {
				if sameDirPath(otherDir, dir) {
					continue
				}
				_ = os.Remove(filepath.Join(otherDir, fileName))
				_ = os.Remove(filepath.Join(otherDir, fileName+".bak"))
			}
			// 若通过 KV 接口覆写 snapshots，移除同签名的旧世界目录 snapshot.json 避免遮蔽新值。
			if store == "snapshots" {
				if wid := worldIDFromSnapshotSignature(key); wid != "" {
					if wDir, ok := findWorldDir(h.dataDir, wid); ok {
						if rawSnap, rerr := os.ReadFile(filepath.Join(wDir, "snapshot.json")); rerr == nil {
							var head struct {
								Signature string `json:"signature"`
							}
							if json.Unmarshal(rawSnap, &head) == nil && head.Signature == key {
								_ = os.Remove(filepath.Join(wDir, "snapshot.json"))
								_ = os.Remove(filepath.Join(wDir, "snapshot.pack"))
								_ = os.Remove(filepath.Join(wDir, "snapshot.pack.prev"))
								removeWorldSnapshotStagingFiles(wDir, "")
							}
						}
					}
				}
			}
		}
		if v2 && store == "world-store" && (key == "worlds" || key == "earth-world") {
			h.clearDeletedWorldsFromStoreLocked(key, data)
			syncWorldFoldersFromStore(h.dataDir, key, data)
		}
		w.WriteHeader(http.StatusCreated)
	case http.MethodGet:
		h.dataMu.RLock()
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.RUnlock()
			return
		}
		v2 := isV2Layout(h.dataDir)
		if v2 && store == "snapshots" {
			if wid := worldIDFromSnapshotSignature(key); wid != "" {
				if wDir, ok := findWorldDir(h.dataDir, wid); ok {
					if rawSnap, rerr := os.ReadFile(filepath.Join(wDir, "snapshot.json")); rerr == nil {
						var head struct {
							Signature string `json:"signature"`
						}
						if json.Unmarshal(rawSnap, &head) == nil && head.Signature == key {
							h.dataMu.RUnlock()
							w.Header().Set("Content-Type", "application/octet-stream")
							_, _ = w.Write(rawSnap)
							return
						}
					}
				}
			}
		}
		var data []byte
		var err error
		if v2 {
			err = os.ErrNotExist
			for _, d := range v2KVReadDirs(h.dataDir, store) {
				b, rerr := readKVFileWithBackup(filepath.Join(d, fileName))
				if rerr == nil {
					data, err = b, nil
					break
				}
				if !errors.Is(rerr, os.ErrNotExist) {
					err = rerr
				}
			}
		} else {
			final := filepath.Join(h.dataDir, store, fileName)
			data, err = readKVFileWithBackup(final)
		}
		h.dataMu.RUnlock()
		if errors.Is(err, os.ErrNotExist) {
			// 照片导入先检查同名内容，首次导入时没有现存照片。
			if store == "photos" {
				w.WriteHeader(http.StatusNoContent)
			} else {
				http.NotFound(w, r)
			}
			return
		}
		var env kvEnvelopeRead
		if err != nil || json.Unmarshal(data, &env) != nil || env.Key != key || env.Value == nil {
			http.Error(w, "记录读取失败", http.StatusInternalServerError)
			return
		}
		raw, err := base64.StdEncoding.DecodeString(*env.Value)
		if err != nil {
			http.Error(w, "记录损坏", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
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
		if h.migrating.Load() {
			h.dataMu.Unlock()
			http.Error(w, "正在迁移存档，请稍候重试", http.StatusServiceUnavailable)
			return
		}
		if !h.checkDirectoryHeader(w, r) {
			h.dataMu.Unlock()
			return
		}
		v2 := isV2Layout(h.dataDir)
		var v2SnapWorldDir string
		var v2SnapRaw []byte
		if v2 && store == "snapshots" {
			if wid := worldIDFromSnapshotSignature(key); wid != "" {
				if wDir, ok := findWorldDir(h.dataDir, wid); ok {
					if rawSnap, rerr := os.ReadFile(filepath.Join(wDir, "snapshot.json")); rerr == nil {
						var head struct {
							Signature string `json:"signature"`
						}
						if json.Unmarshal(rawSnap, &head) == nil && head.Signature == key {
							v2SnapWorldDir = wDir
							v2SnapRaw = rawSnap
						}
					}
				}
			}
		}
		var dirs []string
		if v2 {
			dirs = v2KVReadDirs(h.dataDir, store)
		} else {
			dirs = []string{filepath.Join(h.dataDir, store)}
		}
		var err error
		if prior := r.Header.Get("X-Planet-Prior"); prior != "" {
			match := false
			if v2SnapWorldDir != "" {
				sum := sha256.Sum256(v2SnapRaw)
				match = hex.EncodeToString(sum[:]) == prior
			} else {
				var old []byte
				e := os.ErrNotExist
				for _, d := range dirs {
					b, rerr := readKVFileWithBackup(filepath.Join(d, fileName))
					if rerr == nil {
						old, e = b, nil
						break
					}
					if !errors.Is(rerr, os.ErrNotExist) {
						e = rerr
					}
				}
				var saved kvEnvelopeRead
				match = errors.Is(e, os.ErrNotExist) && prior == "-"
				if e == nil && json.Unmarshal(old, &saved) == nil && saved.Key == key && saved.Value != nil {
					body, decodeErr := base64.StdEncoding.DecodeString(*saved.Value)
					sum := sha256.Sum256(body)
					match = decodeErr == nil && hex.EncodeToString(sum[:]) == prior
				}
			}
			if !match {
				h.dataMu.Unlock()
				http.Error(w, "存档已更改", http.StatusPreconditionFailed)
				return
			}
		}
		if v2SnapWorldDir != "" {
			_ = os.Remove(filepath.Join(v2SnapWorldDir, "snapshot.json"))
			_ = os.Remove(filepath.Join(v2SnapWorldDir, "snapshot.pack"))
			_ = os.Remove(filepath.Join(v2SnapWorldDir, "snapshot.pack.prev"))
			removeWorldSnapshotStagingFiles(v2SnapWorldDir, "")
		}
		for _, d := range dirs {
			final := filepath.Join(d, fileName)
			if rerr := os.Remove(final); rerr != nil && !errors.Is(rerr, os.ErrNotExist) && err == nil {
				err = rerr
			}
			_ = os.Remove(final + ".bak")
		}
		h.dataMu.Unlock()
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			http.Error(w, "删除失败", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
	default:
		http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
	}
}
