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
)

const worldDataPrefix = "/__planet_data__/"

var (
	blobNameRe   = regexp.MustCompile(`^[a-f0-9]{64}$`)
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
	final := filepath.Join(dir, name)
	if skipIfSameSize {
		if st, err := os.Stat(final); err == nil && st.Size() == int64(len(data)) {
			return nil // 内容寻址：同名同长即同内容（摘要已在写入前校验）
		}
	}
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
	if err := os.Rename(tmpName, final); err == nil {
		return nil
	}
	// Windows 下目标已存在时直接 Rename 可能失败：先改名备份，新文件就位失败时回滚，避免先删后丢原文件。
	bak := final + ".bak"
	_ = os.Remove(bak)
	hadBak := false
	if err := os.Rename(final, bak); err == nil {
		hadBak = true
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err := os.Rename(tmpName, final); err != nil {
		if hadBak {
			if rbErr := os.Rename(bak, final); rbErr != nil {
				return errors.Join(err, rbErr)
			}
		}
		return err
	}
	if hadBak {
		_ = os.Remove(bak)
	}
	return nil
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
		if !h.importMu.TryLock() {
			http.Error(w, "正在处理其他导入", http.StatusConflict)
			return
		}
		defer h.importMu.Unlock()
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		_, _ = io.WriteString(w, "1")
		if http.NewResponseController(w).Flush() == nil {
			<-r.Context().Done()
		}
	case rest == "ping":
		if r.Method != http.MethodGet {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte("ok"))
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
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBlobBytes))
		if err != nil {
			var maxErr *http.MaxBytesError
			if errors.As(err, &maxErr) {
				http.Error(w, "块体超出大小上限", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "读取请求体失败", http.StatusBadRequest)
			return
		}
		sum := sha256.Sum256(data)
		if hex.EncodeToString(sum[:]) != name {
			http.Error(w, "内容摘要与块名不一致", http.StatusUnprocessableEntity)
			return
		}
		h.dataMu.Lock()
		final := filepath.Join(h.dataDir, "contents", name)
		err = writeFileAtomic(filepath.Dir(final), name, data, true)
		h.dataMu.Unlock()
		if err != nil {
			http.Error(w, "写入失败", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusCreated)
	case http.MethodGet:
		h.dataMu.RLock()
		final := filepath.Join(h.dataDir, "contents", name)
		f, err := os.Open(final)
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
		final := filepath.Join(h.dataDir, "contents", name)
		st, err := os.Stat(final)
		h.dataMu.RUnlock()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Length", strconv.FormatInt(st.Size(), 10))
		w.WriteHeader(http.StatusOK)
	case http.MethodDelete:
		h.dataMu.Lock()
		final := filepath.Join(h.dataDir, "contents", name)
		err := os.Remove(final)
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
	if !kvStoreRe.MatchString(store) {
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
		dir := filepath.Join(h.dataDir, store)
		entries, err := os.ReadDir(dir)
		if err != nil {
			h.dataMu.RUnlock()
			if errors.Is(err, os.ErrNotExist) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte("[]"))
				return
			}
			http.Error(w, "读取失败", http.StatusInternalServerError)
			return
		}
		var keys []string
		var items []kvListItem
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				continue
			}
			// Keep healthy records visible, but never let cleanup mistake a partial inventory for a complete one.
			data, err := os.ReadFile(filepath.Join(dir, e.Name()))
			var env struct {
				Key   string  `json:"k"`
				Value *string `json:"v"`
			}
			if err != nil || json.Unmarshal(data, &env) != nil || env.Key == "" || env.Value == nil || kvFileName(env.Key) != e.Name() {
				w.Header().Set("X-Planet-Incomplete", "1")
				continue
			}
			if includeValues {
				raw, err := base64.StdEncoding.DecodeString(*env.Value)
				if err != nil {
					w.Header().Set("X-Planet-Incomplete", "1")
					continue
				}
				sum := sha256.Sum256(raw)
				items = append(items, kvListItem{
					Key:    env.Key,
					Value:  string(raw),
					SHA256: hex.EncodeToString(sum[:]),
				})
			} else {
				keys = append(keys, env.Key)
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
	if err != nil || key == "" || len(key) > 4096 {
		http.Error(w, "键不合法", http.StatusBadRequest)
		return
	}
	fileName := kvFileName(key)
	switch r.Method {
	case http.MethodPut:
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
		h.dataMu.Lock()
		dir := filepath.Join(h.dataDir, store)
		defer h.dataMu.Unlock()
		if path := r.Header.Get("X-Planet-Directory"); path != "" {
			if expected, e := url.PathUnescape(path); e != nil || expected != h.dataDir {
				http.Error(w, "存档目录已切换", http.StatusConflict)
				return
			}
		}
		if prior := r.Header.Get("X-Planet-Prior"); prior != "" {
			old, e := os.ReadFile(filepath.Join(dir, fileName))
			var saved kvEnvelope
			match := errors.Is(e, os.ErrNotExist) && prior == "-"
			if e == nil && json.Unmarshal(old, &saved) == nil && saved.Key == key {
				body, decodeErr := base64.StdEncoding.DecodeString(saved.Value)
				sum := sha256.Sum256(body)
				match = decodeErr == nil && hex.EncodeToString(sum[:]) == prior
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
		w.WriteHeader(http.StatusCreated)
	case http.MethodGet:
		h.dataMu.RLock()
		final := filepath.Join(h.dataDir, store, fileName)
		data, err := os.ReadFile(final)
		h.dataMu.RUnlock()
		if errors.Is(err, os.ErrNotExist) {
			http.NotFound(w, r)
			return
		}
		var env kvEnvelope
		if err != nil || json.Unmarshal(data, &env) != nil || env.Key != key {
			http.Error(w, "记录读取失败", http.StatusInternalServerError)
			return
		}
		raw, err := base64.StdEncoding.DecodeString(env.Value)
		if err != nil {
			http.Error(w, "记录损坏", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(raw)
	case http.MethodDelete:
		h.dataMu.Lock()
		final := filepath.Join(h.dataDir, store, fileName)
		err := os.Remove(final)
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
