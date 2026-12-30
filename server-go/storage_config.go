package main

// 自定义存档位置管理（/__planet_data__/location*）：
//   GET  /__planet_data__/location          查询当前与默认存档目录、空间统计与运行状态
//   POST /__planet_data__/location/pick     呼出系统原生文件夹选择器（Windows/macOS/Linux）
//   POST /__planet_data__/location/open     在系统文件管理器中打开当前存档目录
//   POST /__planet_data__/location/inspect  切换前预检目标路径（绝对路径、非根目录、非嵌套、可写性、已有数据）
//   POST /__planet_data__/location/set      切换或迁移存档目录（支持 migrate / switch 与恢复默认，持久化到 state/storage-config.json）
//
// 安全与不丢档原则：
//   - 全部接口仅允许本机回环 Host；POST 额外校验同源 Origin 防跨站触发。
//   - 迁移逐文件流式复制并复核 SHA-256，全部校验通过并写盘配置后才切换活跃目录；任一步失败原目录毫发无损。
//   - 默认保留旧目录副本作为备份，仅当用户显式勾选 cleanupOld 且新目录全量校验通过后，才清理已搬走的受管文件（不触碰无关文件）。

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"time"
	"unicode/utf16"
)

const storageConfigFileName = "storage-config.json"

type storageConfigFile struct {
	DataDir string `json:"dataDir,omitempty"`
}

type storageStats struct {
	Files   int   `json:"files"`
	Bytes   int64 `json:"bytes"`
	Blobs   int   `json:"blobs"`
	Records int   `json:"records"`
	Worlds  int   `json:"worlds"`
}

type storageLocationResponse struct {
	CurrentDir    string       `json:"currentDir"`
	DefaultDir    string       `json:"defaultDir"`
	IsCustom      bool         `json:"isCustom"`
	Locked        bool         `json:"locked"`
	LockReason    string       `json:"lockReason"`
	Exists        bool         `json:"exists"`
	Stats         storageStats `json:"stats"`
	CanPickFolder bool         `json:"canPickFolder"`
	CanOpenFolder bool         `json:"canOpenFolder"`
	Platform      string       `json:"platform"`
}

type storageInspectRequest struct {
	Path string `json:"path"`
}

type storageInspectResponse struct {
	Valid           bool         `json:"valid"`
	Error           string       `json:"error,omitempty"`
	ResolvedPath    string       `json:"resolvedPath"`
	SameAsCurrent   bool         `json:"sameAsCurrent"`
	IsDefault       bool         `json:"isDefault"`
	NestedConflict  bool         `json:"nestedConflict"`
	Exists          bool         `json:"exists"`
	Writable        bool         `json:"writable"`
	HasExistingData bool         `json:"hasExistingData"`
	Stats           storageStats `json:"stats"`
}

type storageSetRequest struct {
	Path       string `json:"path"`
	Mode       string `json:"mode"` // "migrate" | "switch"
	Reset      bool   `json:"reset"`
	CleanupOld bool   `json:"cleanupOld"`
}

type storageSetResponse struct {
	OK           bool                    `json:"ok"`
	Mode         string                  `json:"mode"`
	OldDir       string                  `json:"oldDir"`
	NewDir       string                  `json:"newDir"`
	CopiedFiles  int                     `json:"copiedFiles"`
	SkippedFiles int                     `json:"skippedFiles"`
	CopiedBytes  int64                   `json:"copiedBytes"`
	CleanedOld   bool                    `json:"cleanedOld"`
	CleanupWarn  string                  `json:"cleanupWarn,omitempty"`
	KeptBackup   bool                    `json:"keptBackup"`
	Location     storageLocationResponse `json:"location"`
}

type worldDataResolution struct {
	dataDir    string
	defaultDir string
	configPath string
	lockReason string
}

func explicitSaveDirectory(flagDataDir string) (string, string) {
	if dir := cleanPathInput(flagDataDir); dir != "" {
		return dir, "命令行参数 -data-dir"
	}
	if dir := cleanPathInput(os.Getenv("PLANET_WORLD_DATA")); dir != "" {
		return dir, "环境变量 PLANET_WORLD_DATA"
	}
	return "", ""
}

// resolveWorldDataConfig 统一解析本机存档目录：
// 命令行 -data-dir > 环境变量 PLANET_WORLD_DATA > state/storage-config.json > 默认 appDir/world-data。
func resolveWorldDataConfig(flagDataDir string) (worldDataResolution, error) {
	var res worldDataResolution
	appDir, appErr := payloadAppDir()
	if appErr == nil && appDir != "" {
		res.defaultDir = filepath.Join(appDir, "world-data")
		res.configPath = filepath.Join(appDir, "state", storageConfigFileName)
	}
	if dir, reason := explicitSaveDirectory(flagDataDir); dir != "" {
		abs, err := filepath.Abs(dir)
		if err != nil {
			return res, err
		}
		res.dataDir = filepath.Clean(abs)
		res.lockReason = reason
		if res.defaultDir == "" {
			res.defaultDir = res.dataDir
		}
		return res, nil
	}
	if appErr != nil {
		return res, appErr
	}
	if customDir, ok := readStorageConfig(res.configPath); ok {
		res.dataDir = customDir
		return res, nil
	}
	for _, name := range []string{res.configPath, res.configPath + ".bak"} {
		if _, err := os.Lstat(name); !errors.Is(err, os.ErrNotExist) {
			return res, fmt.Errorf("存档位置设置无法读取：%s", name)
		}
	}
	res.dataDir = res.defaultDir
	return res, nil
}

func cleanPathInput(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) >= 2 && ((s[0] == '"' && s[len(s)-1] == '"') || (s[0] == '\'' && s[len(s)-1] == '\'')) {
		s = strings.TrimSpace(s[1 : len(s)-1])
	}
	return s
}

func readStorageConfig(configPath string) (string, bool) {
	if configPath == "" {
		return "", false
	}
	data, err := os.ReadFile(configPath)
	if err != nil {
		return "", false
	}
	var cfg storageConfigFile
	if json.Unmarshal(data, &cfg) != nil {
		return "", false
	}
	dir := cleanPathInput(cfg.DataDir)
	if dir == "" || !filepath.IsAbs(dir) || strings.ContainsRune(dir, '\x00') {
		return "", false
	}
	return filepath.Clean(dir), true
}

func writeStorageConfig(configPath, dataDir, defaultDir string) error {
	if configPath == "" {
		return errors.New("未配置存档设置文件路径")
	}
	if dataDir == "" || sameDirPath(dataDir, defaultDir) {
		if err := os.Remove(configPath); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		return nil
	}
	raw, err := json.MarshalIndent(storageConfigFile{DataDir: dataDir}, "", "  ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	return writeFileAtomic(filepath.Dir(configPath), filepath.Base(configPath), raw, false)
}

// canonicalForCompare 统一路径规范形式（尽量解析已存在祖先的符号链接，Windows 下大小写不敏感）。
func canonicalForCompare(p string) string {
	cleaned := filepath.Clean(p)
	if abs, err := filepath.Abs(cleaned); err == nil {
		cleaned = abs
	}
	resolved := resolveExistingPrefix(cleaned)
	if runtime.GOOS == "windows" {
		return strings.ToLower(resolved)
	}
	return resolved
}

const directoryIDHeader = "X-Planet-Directory-Id"

// 与 sameDirPath 采用相同的目录身份，探活响应和窗口锁都不公开本机路径。
func directoryFingerprint(path string) string {
	if path == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(canonicalForCompare(path)))
	return hex.EncodeToString(sum[:])
}

func resolveExistingPrefix(p string) string {
	cur := filepath.Clean(p)
	var suffix []string
	for {
		if eval, err := filepath.EvalSymlinks(cur); err == nil {
			for i := len(suffix) - 1; i >= 0; i-- {
				eval = filepath.Join(eval, suffix[i])
			}
			return filepath.Clean(eval)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return filepath.Clean(p)
		}
		suffix = append(suffix, filepath.Base(cur))
		cur = parent
	}
}

func sameDirPath(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	// 每个快照分段都带回服务端给出的原路径，完全相同时无需重复解析两遍符号链接。
	return a == b || canonicalForCompare(a) == canonicalForCompare(b)
}

func isSubDir(parent, child string) bool {
	if parent == "" || child == "" {
		return false
	}
	cp := canonicalForCompare(parent)
	cc := canonicalForCompare(child)
	if cp == cc {
		return false
	}
	rel, err := filepath.Rel(cp, cc)
	if err != nil {
		return false
	}
	return rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func isRootPath(p string) bool {
	cleaned := filepath.Clean(p)
	if filepath.Dir(cleaned) == cleaned {
		return true
	}
	if runtime.GOOS == "windows" {
		vol := filepath.VolumeName(cleaned)
		if vol != "" && (cleaned == vol || cleaned == vol+string(filepath.Separator)) {
			return true
		}
	}
	return false
}

func probeDirWritable(target string) error {
	cur := filepath.Clean(target)
	for {
		st, err := os.Stat(cur)
		if err == nil {
			if !st.IsDir() {
				return errors.New("路径上级不是文件夹")
			}
			f, cerr := os.CreateTemp(cur, ".planet-write-probe-*")
			if cerr != nil {
				return fmt.Errorf("目录不可写：%v", cerr)
			}
			name := f.Name()
			_, werr := f.WriteString("ok")
			_ = f.Close()
			_ = os.Remove(name)
			if werr != nil {
				return fmt.Errorf("目录写入测试失败：%v", werr)
			}
			return nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("无法访问目标路径：%v", err)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return errors.New("目标磁盘或根目录不可访问")
		}
		cur = parent
	}
}

// managedFile 表示一个属于星球推演统一世界仓库的文件。
type managedFile struct {
	relPath string // 如 contents/<sha256> 或 world-store/<sha256>.json
	isBlob  bool
	blobSum string
	size    int64
}

var knownManagedStores = map[string]bool{
	"world-store":  true,
	"entities":     true,
	"versions":     true,
	"deletions":    true,
	"city-layouts": true,
	"photos":       true,
	"snapshots":    true,
	"drafts":       true,
	"meta":         true,
}

func isManagedKVFile(store string, name string, fullPath string) bool {
	if !strings.HasSuffix(name, ".json") {
		return false
	}
	stem := strings.TrimSuffix(name, ".json")
	if !blobNameRe.MatchString(stem) {
		return false
	}
	if knownManagedStores[store] {
		return true
	}
	// 对其他合法仓名，抽检是否为本程序 kvEnvelope 格式，避免误碰用户自放文件。
	data, err := os.ReadFile(fullPath)
	if err != nil {
		return false
	}
	var env kvEnvelope
	return json.Unmarshal(data, &env) == nil && env.Key != ""
}

func isManagedV2RelPath(relSlash, fullPath string) bool {
	parts := strings.Split(relSlash, "/")
	if len(parts) < 2 {
		return false
	}
	if parts[0] == v2GlobalDirName {
		if len(parts) == 2 {
			return parts[1] == v2LayoutFile
		}
		if len(parts) == 3 {
			if parts[1] == "shared" {
				return blobNameRe.MatchString(parts[2])
			}
			if kvStoreRe.MatchString(parts[1]) && parts[1] != "contents" && parts[1] != v2GlobalDirName && parts[1] != v2WorldsDirName {
				return isManagedKVFile(parts[1], parts[2], fullPath)
			}
		}
		return false
	}
	if parts[0] == v2WorldsDirName {
		if len(parts) < 3 || extractWorldIDFromDirName(parts[1]) == "" {
			return false
		}
		if len(parts) == 3 {
			return parts[2] == "world.json" || parts[2] == "snapshot.json" || parts[2] == "snapshot.pack"
		}
		if len(parts) == 4 {
			if parts[2] == "assets" {
				return blobNameRe.MatchString(parts[3])
			}
			if parts[2] == "photos" {
				return isManagedKVFile("photos", parts[3], fullPath)
			}
			if parts[2] == "layouts" {
				return isManagedKVFile("city-layouts", parts[3], fullPath)
			}
		}
		return false
	}
	return false
}

func listManagedFiles(root string) ([]managedFile, storageStats, error) {
	var files []managedFile
	var stats storageStats
	if root == "" {
		return files, stats, nil
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return files, stats, nil
		}
		return nil, stats, err
	}
	v2 := isV2Layout(root)
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		sub := entry.Name()
		subPath := filepath.Join(root, sub)
		if sub == v2GlobalDirName || sub == v2WorldsDirName {
			if !v2 {
				continue
			}
			werr := filepath.WalkDir(subPath, func(p string, d os.DirEntry, err error) error {
				if err != nil {
					if errors.Is(err, os.ErrNotExist) {
						return nil
					}
					return err
				}
				if d.IsDir() {
					if sub == v2WorldsDirName && filepath.Dir(p) == subPath && extractWorldIDFromDirName(d.Name()) != "" && hasWorldFiles(p) {
						stats.Worlds++
					}
					return nil
				}
				fn := d.Name()
				if strings.HasPrefix(fn, ".") || strings.HasSuffix(fn, ".staging") || strings.HasSuffix(fn, ".bak") {
					return nil
				}
				rel, rerr := filepath.Rel(root, p)
				if rerr != nil {
					return nil
				}
				// 仅纳入受白名单保护的 V2 托管路径，绝不搬运或清理用户自行存放在 worlds/ 或 _global/ 内的截图、笔记等文件。
				if !isManagedV2RelPath(filepath.ToSlash(rel), p) {
					return nil
				}
				info, ierr := d.Info()
				if ierr != nil {
					if errors.Is(ierr, os.ErrNotExist) {
						return nil
					}
					return ierr
				}
				parentBase := filepath.Base(filepath.Dir(p))
				isBlob := (parentBase == "assets" || parentBase == "shared") && blobNameRe.MatchString(fn)
				mf := managedFile{
					relPath: rel,
					isBlob:  isBlob,
					size:    info.Size(),
				}
				if isBlob {
					mf.blobSum = fn
				}
				files = append(files, mf)
				stats.Files++
				stats.Bytes += info.Size()
				if isBlob || fn == "snapshot.pack" {
					stats.Blobs++
				} else {
					stats.Records++
				}
				return nil
			})
			if werr != nil {
				return nil, stats, fmt.Errorf("无法读取目录（%s）：%w", sub, werr)
			}
			continue
		}
		if v2 {
			continue
		}
		if sub == "contents" {
			blobs, berr := os.ReadDir(subPath)
			if berr != nil {
				if errors.Is(berr, os.ErrNotExist) {
					continue
				}
				return nil, stats, fmt.Errorf("无法读取 contents 目录：%w", berr)
			}
			for _, b := range blobs {
				if b.IsDir() || !blobNameRe.MatchString(b.Name()) {
					continue
				}
				info, ierr := b.Info()
				if ierr != nil {
					if errors.Is(ierr, os.ErrNotExist) {
						continue
					}
					return nil, stats, fmt.Errorf("无法读取内容块信息（%s）：%w", b.Name(), ierr)
				}
				files = append(files, managedFile{
					relPath: filepath.Join("contents", b.Name()),
					isBlob:  true,
					blobSum: b.Name(),
					size:    info.Size(),
				})
				stats.Files++
				stats.Blobs++
				stats.Bytes += info.Size()
			}
			continue
		}
		if !kvStoreRe.MatchString(sub) {
			continue
		}
		recs, rerr := os.ReadDir(subPath)
		if rerr != nil {
			if errors.Is(rerr, os.ErrNotExist) {
				continue
			}
			return nil, stats, fmt.Errorf("无法读取仓目录（%s）：%w", sub, rerr)
		}
		for _, rec := range recs {
			if rec.IsDir() {
				continue
			}
			full := filepath.Join(subPath, rec.Name())
			if !isManagedKVFile(sub, rec.Name(), full) {
				continue
			}
			info, ierr := rec.Info()
			if ierr != nil {
				if errors.Is(ierr, os.ErrNotExist) {
					continue
				}
				return nil, stats, fmt.Errorf("无法读取记录信息（%s/%s）：%w", sub, rec.Name(), ierr)
			}
			files = append(files, managedFile{
				relPath: filepath.Join(sub, rec.Name()),
				size:    info.Size(),
			})
			stats.Files++
			stats.Records++
			stats.Bytes += info.Size()
			if sub == "world-store" {
				stats.Worlds += countWorldsInRecordFile(full)
			}
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].relPath < files[j].relPath })
	return files, stats, nil
}

func countWorldsInRecordFile(path string) int {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	var env kvEnvelope
	if json.Unmarshal(data, &env) != nil || env.Key != "worlds" {
		return 0
	}
	raw, err := base64.StdEncoding.DecodeString(env.Value)
	if err != nil {
		return 0
	}
	var arr []json.RawMessage
	if json.Unmarshal(raw, &arr) != nil {
		return 0
	}
	return len(arr)
}

func hashFileSHA256(path string) (string, int64, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return "", n, err
	}
	return hex.EncodeToString(h.Sum(nil)), n, nil
}

// copyFileVerified 流式复制文件并在落盘前后双端校验 SHA-256 与字节长度，再原子改名就位。
func copyFileVerified(srcPath, dstPath string, expectedBlobHash string) (copied bool, nBytes int64, err error) {
	if info, statErr := os.Lstat(dstPath); statErr == nil {
		if !info.Mode().IsRegular() || isSaveLink(info) {
			return false, 0, fmt.Errorf("目标不是普通文件：%s", dstPath)
		}
		if expectedBlobHash == "" {
			expectedBlobHash, _, err = hashFileSHA256(srcPath)
			if err != nil {
				return false, 0, err
			}
		}
		if existingSum, existingSize, herr := hashFileSHA256(dstPath); herr == nil && existingSum == expectedBlobHash {
			return false, existingSize, nil
		}
		return false, 0, fmt.Errorf("目标已有不同内容或无法校验：%s", dstPath)
	} else if !errors.Is(statErr, os.ErrNotExist) {
		return false, 0, statErr
	}
	src, err := os.Open(srcPath)
	if err != nil {
		return false, 0, err
	}
	defer src.Close()
	dstDir := filepath.Dir(dstPath)
	if err := os.MkdirAll(dstDir, 0o755); err != nil {
		return false, 0, err
	}
	tmp, err := os.CreateTemp(dstDir, ".migrate-tmp-*")
	if err != nil {
		return false, 0, err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	srcHasher := sha256.New()
	written, err := io.Copy(io.MultiWriter(tmp, srcHasher), src)
	if err != nil {
		_ = tmp.Close()
		return false, 0, err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return false, 0, err
	}
	if err := tmp.Close(); err != nil {
		return false, 0, err
	}
	srcSum := hex.EncodeToString(srcHasher.Sum(nil))
	if expectedBlobHash != "" && srcSum != expectedBlobHash {
		return false, 0, fmt.Errorf("源文件校验异常（%s）", filepath.Base(srcPath))
	}
	verifySum, verifySize, verr := hashFileSHA256(tmpName)
	if verr != nil || verifySize != written || verifySum != srcSum {
		return false, 0, fmt.Errorf("目标文件落盘校验不一致（%s）", filepath.Base(dstPath))
	}
	if err := replaceFileAtomic(tmpName, dstPath); err != nil {
		return false, 0, err
	}
	return true, written, nil
}

func isCrossDeviceErr(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, syscall.EXDEV) {
		return true
	}
	var errno syscall.Errno
	// Windows ERROR_NOT_SAME_DEVICE = 17（POSIX errno 17 为 EEXIST，必须限定 Windows）
	if runtime.GOOS == "windows" && errors.As(err, &errno) && errno == syscall.Errno(17) {
		return true
	}
	return false
}

func replaceFileAtomic(tmpName, final string) error {
	var lastErr error
	for attempt := 0; attempt < 4; attempt++ {
		if err := os.Rename(tmpName, final); err == nil {
			return nil
		} else {
			lastErr = err
			if isCrossDeviceErr(err) {
				break
			}
		}
		if attempt < 3 {
			time.Sleep(time.Duration(20*(attempt+1)) * time.Millisecond)
		}
	}
	// 仅在真实跨分区/跨挂载点触发 EXDEV / ERROR_NOT_SAME_DEVICE 时，退化为目标同目录落盘 + fsync + 原子替换，且绝不穿透至外层 .bak。
	if isCrossDeviceErr(lastErr) && !sameDirPath(filepath.Dir(tmpName), filepath.Dir(final)) {
		localTmp, cerr := os.CreateTemp(filepath.Dir(final), ".xdev-tmp-*")
		if cerr != nil {
			return cerr
		}
		localName := localTmp.Name()
		src, oerr := os.Open(tmpName)
		if oerr != nil {
			_ = localTmp.Close()
			_ = os.Remove(localName)
			return oerr
		}
		_, copyErr := io.Copy(localTmp, src)
		_ = src.Close()
		syncErr := localTmp.Sync()
		closeErr := localTmp.Close()
		if copyErr != nil || syncErr != nil || closeErr != nil {
			_ = os.Remove(localName)
			if copyErr != nil {
				return copyErr
			}
			if syncErr != nil {
				return syncErr
			}
			return closeErr
		}
		if rerr := replaceFileAtomic(localName, final); rerr != nil {
			_ = os.Remove(localName)
			return rerr
		}
		_ = os.Remove(tmpName)
		return nil
	}
	bak := final + ".bak"
	hadBak := false
	oldBakSaved := ""
	_, finalStatErr := os.Stat(final)
	if finalStatErr == nil {
		// 仅在 final 确实存在时才轮换旧 .bak；且旧 .bak 先暂存改名而非提前删除，防止中途失败永久销毁恢复备份。
		if _, bakErr := os.Stat(bak); bakErr == nil {
			oldBakSaved = fmt.Sprintf("%s.oldbak-%d-%d", final, os.Getpid(), time.Now().UnixNano())
			if rerr := os.Rename(bak, oldBakSaved); rerr != nil {
				oldBakSaved = ""
				_ = os.Remove(bak)
			}
		}
		if err := os.Rename(final, bak); err == nil {
			hadBak = true
		} else if !errors.Is(err, os.ErrNotExist) {
			if oldBakSaved != "" {
				_ = os.Rename(oldBakSaved, bak)
			}
			return err
		}
	} else if !errors.Is(finalStatErr, os.ErrNotExist) {
		return finalStatErr
	}
	if err := os.Rename(tmpName, final); err != nil {
		if hadBak {
			if rbErr := os.Rename(bak, final); rbErr != nil {
				return errors.Join(err, rbErr)
			}
			if oldBakSaved != "" {
				_ = os.Rename(oldBakSaved, bak)
			}
		}
		return err
	}
	if hadBak {
		_ = os.Remove(bak)
	}
	if oldBakSaved != "" {
		_ = os.Remove(oldBakSaved)
	}
	// final 已成功就位，若有历史遗留 .bak 也一并清理避免读回旧数据
	if !hadBak {
		_ = os.Remove(bak)
	}
	return nil
}

func isAllowedLoopbackOrigin(r *http.Request) bool {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	if !isLocalLoopbackHost(u.Host) {
		return false
	}
	if r.Host != "" && !strings.EqualFold(u.Host, r.Host) {
		return false
	}
	return true
}

func (h *handler) currentDataDir() string {
	h.dataMu.RLock()
	dir := h.dataDir
	h.dataMu.RUnlock()
	return dir
}

func (h *handler) buildLocationSnapshotLocked() storageLocationResponse {
	dir := h.dataDir
	def := h.defaultDataDir
	if def == "" {
		def = dir
	}
	exists := false
	if dir != "" {
		if st, err := os.Stat(dir); err == nil && st.IsDir() {
			exists = true
		}
	}
	_, stats, _ := listManagedFiles(dir)
	return storageLocationResponse{
		CurrentDir:    dir,
		DefaultDir:    def,
		IsCustom:      dir != "" && def != "" && !sameDirPath(dir, def),
		Locked:        h.lockReason != "",
		LockReason:    h.lockReason,
		Exists:        exists,
		Stats:         stats,
		CanPickFolder: runtime.GOOS == "windows" || runtime.GOOS == "darwin" || runtime.GOOS == "linux",
		CanOpenFolder: runtime.GOOS == "windows" || runtime.GOOS == "darwin" || runtime.GOOS == "linux",
		Platform:      runtime.GOOS,
	}
}

func (h *handler) inspectTargetDirLocked(rawPath string) storageInspectResponse {
	cleaned := cleanPathInput(rawPath)
	if cleaned == "" {
		return storageInspectResponse{Valid: false, Error: "请输入或选择一个存档文件夹路径"}
	}
	if strings.ContainsRune(cleaned, '\x00') {
		return storageInspectResponse{Valid: false, Error: "路径包含非法字符"}
	}
	if !filepath.IsAbs(cleaned) {
		return storageInspectResponse{Valid: false, Error: "请使用完整绝对路径（例如 D:\\PlanetSaves 或 /home/user/PlanetSaves）"}
	}
	resolved := filepath.Clean(cleaned)
	if isRootPath(resolved) {
		return storageInspectResponse{Valid: false, ResolvedPath: resolved, Error: "请指定具体子文件夹，不能直接选择磁盘根目录"}
	}
	same := sameDirPath(resolved, h.dataDir)
	isDef := h.defaultDataDir != "" && sameDirPath(resolved, h.defaultDataDir)
	nested := !same && (isSubDir(h.dataDir, resolved) || isSubDir(resolved, h.dataDir))
	if nested {
		return storageInspectResponse{
			Valid:          false,
			ResolvedPath:   resolved,
			SameAsCurrent:  same,
			IsDefault:      isDef,
			NestedConflict: true,
			Error:          "目标文件夹不能位于当前存档目录内部，也不能包含当前存档目录",
		}
	}
	exists, err := saveDirExists(resolved)
	if err != nil {
		return storageInspectResponse{Valid: false, ResolvedPath: resolved, Error: "无法访问该目录：" + err.Error()}
	}
	if _, err := inspectSaveLayout(resolved); err != nil {
		return storageInspectResponse{Valid: false, ResolvedPath: resolved, Error: err.Error()}
	}
	writable := probeDirWritable(resolved) == nil
	if !writable {
		return storageInspectResponse{
			Valid:         false,
			ResolvedPath:  resolved,
			SameAsCurrent: same,
			IsDefault:     isDef,
			Exists:        exists,
			Writable:      false,
			Error:         "没有该目录的写入权限，请换一个普通文件夹（避免系统保护目录或只读磁盘）",
		}
	}
	_, stats, lerr := listManagedFiles(resolved)
	if lerr != nil {
		return storageInspectResponse{
			Valid:         false,
			ResolvedPath:  resolved,
			SameAsCurrent: same,
			IsDefault:     isDef,
			Exists:        exists,
			Writable:      true,
			Error:         "无法读取目标目录内容：" + lerr.Error(),
		}
	}
	return storageInspectResponse{
		Valid:           true,
		ResolvedPath:    resolved,
		SameAsCurrent:   same,
		IsDefault:       isDef,
		NestedConflict:  false,
		Exists:          exists,
		Writable:        true,
		HasExistingData: stats.Files > 0,
		Stats:           stats,
	}
}

func (h *handler) serveDataLocation(w http.ResponseWriter, r *http.Request, sub string) {
	if r.Method == http.MethodPost && !isAllowedLoopbackOrigin(r) {
		http.Error(w, "拒绝跨源存储管理请求", http.StatusForbidden)
		return
	}
	switch sub {
	case "", "/":
		if r.Method != http.MethodGet {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		if r.Header.Get("X-Planet-Directory-Only") == "1" {
			writeJSON(w, http.StatusOK, map[string]string{"currentDir": h.currentDataDir()})
			return
		}
		h.dataMu.RLock()
		snap := h.buildLocationSnapshotLocked()
		h.dataMu.RUnlock()
		writeJSON(w, http.StatusOK, snap)
	case "/pick":
		if r.Method != http.MethodPost {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		if !h.pickMu.TryLock() {
			http.Error(w, "系统文件夹选择框已打开，请先完成或关闭当前窗口", http.StatusConflict)
			return
		}
		defer h.pickMu.Unlock()
		startDir := h.currentDataDir()
		picked, cancelled, supported, err := pickNativeFolder(r.Context(), startDir)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]any{"error": err.Error(), "supported": supported})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"supported": supported,
			"cancelled": cancelled,
			"path":      picked,
		})
	case "/open":
		if r.Method != http.MethodPost {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		dir := h.currentDataDir()
		if dir == "" {
			http.Error(w, "当前未配置本机存档目录", http.StatusServiceUnavailable)
			return
		}
		if err := os.MkdirAll(dir, 0o755); err != nil {
			http.Error(w, "无法准备存档目录："+err.Error(), http.StatusInternalServerError)
			return
		}
		if err := openFolderInExplorer(dir); err != nil {
			http.Error(w, "无法打开文件夹："+err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "path": dir})
	case "/inspect":
		if r.Method != http.MethodPost {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		var req storageInspectRequest
		if err := decodeSmallJSON(w, r, &req); err != nil {
			http.Error(w, "请求格式不正确", http.StatusBadRequest)
			return
		}
		h.dataMu.RLock()
		resp := h.inspectTargetDirLocked(req.Path)
		h.dataMu.RUnlock()
		writeJSON(w, http.StatusOK, resp)
	case "/set":
		if r.Method != http.MethodPost {
			http.Error(w, "方法不允许", http.StatusMethodNotAllowed)
			return
		}
		var req storageSetRequest
		if err := decodeSmallJSON(w, r, &req); err != nil {
			http.Error(w, "请求格式不正确", http.StatusBadRequest)
			return
		}
		if !h.enterImport(r) {
			http.Error(w, "请等待存档导入或恢复完成后再更换目录", http.StatusConflict)
			return
		}
		defer h.leaveImport()
		h.handleLocationSet(w, req)
	default:
		http.NotFound(w, r)
	}
}

func (h *handler) handleLocationSet(w http.ResponseWriter, req storageSetRequest) {
	if !h.migrating.CompareAndSwap(false, true) {
		http.Error(w, "已有存档迁移或切换任务正在进行，请稍候", http.StatusConflict)
		return
	}
	defer h.migrating.Store(false)

	// 等待所有已进入流式传输的在途写请求彻底结束（新到达的写请求已被 migrating=true 立即 503 拒掉），杜绝迁移窗口 TOCTOU。
	h.writeGate.Lock()
	defer h.writeGate.Unlock()

	h.dataMu.Lock()
	locked := true
	unlock := func() {
		if locked {
			locked = false
			h.dataMu.Unlock()
		}
	}
	relock := func() {
		if !locked {
			h.dataMu.Lock()
			locked = true
		}
	}
	defer unlock()

	if h.lockReason != "" {
		http.Error(w, "当前存档位置已由"+h.lockReason+"固定，无法在界面中修改", http.StatusConflict)
		return
	}
	targetInput := req.Path
	if req.Reset {
		if h.defaultDataDir == "" {
			http.Error(w, "未找到默认存档目录", http.StatusServiceUnavailable)
			return
		}
		targetInput = h.defaultDataDir
	} else if strings.TrimSpace(targetInput) == "" {
		http.Error(w, "请提供目标存档目录路径", http.StatusBadRequest)
		return
	}
	mode := strings.TrimSpace(req.Mode)
	if mode == "" {
		mode = "migrate"
	}
	if mode != "migrate" && mode != "switch" {
		http.Error(w, "未知切换模式，仅支持 migrate 或 switch", http.StatusBadRequest)
		return
	}
	check := h.inspectTargetDirLocked(targetInput)
	if !check.Valid {
		http.Error(w, check.Error, http.StatusBadRequest)
		return
	}
	oldDir := h.dataDir
	newDir := check.ResolvedPath
	if check.SameAsCurrent {
		if err := prepareSaveDirectory(newDir); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		if err := writeStorageConfig(h.configPath, newDir, h.defaultDataDir); err != nil {
			http.Error(w, "保存存档位置设置失败："+err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, storageSetResponse{
			OK:         true,
			Mode:       mode,
			OldDir:     oldDir,
			NewDir:     newDir,
			KeptBackup: false,
			Location:   h.buildLocationSnapshotLocked(),
		})
		return
	}
	if mode == "migrate" && check.HasExistingData {
		http.Error(w, "目标文件夹内已存在星球推演存档，为避免覆盖数据，请选择「直接切换」读取该目录，或另选一个空文件夹进行迁移", http.StatusConflict)
		return
	}
	if err := os.MkdirAll(newDir, 0o755); err != nil {
		http.Error(w, "无法创建目标文件夹："+err.Error(), http.StatusInternalServerError)
		return
	}

	// Hold both directories during transfer. Failed copies release only the target and roll back newly created files.
	nextLock, err := claimSaveDirectory(newDir)
	if err != nil {
		http.Error(w, "目标存档目录正在使用或不可写，请关闭占用它的启动器后重试", http.StatusConflict)
		return
	}
	var copiedPaths []string
	var rollbackNewDir = true
	defer func() {
		if rollbackNewDir && len(copiedPaths) > 0 {
			subDirs := map[string]bool{}
			cleanNew := filepath.Clean(newDir)
			for _, p := range copiedPaths {
				for d := filepath.Dir(p); d != cleanNew && d != filepath.Dir(d); d = filepath.Dir(d) {
					subDirs[d] = true
				}
				_ = os.Remove(p)
			}
			dirList := make([]string, 0, len(subDirs))
			for d := range subDirs {
				dirList = append(dirList, d)
			}
			sort.Slice(dirList, func(i, j int) bool { return len(dirList[i]) > len(dirList[j]) })
			for _, d := range dirList {
				if entries, rerr := os.ReadDir(d); rerr == nil && len(entries) == 0 {
					_ = os.Remove(d)
				}
			}
		}
		if nextLock != nil {
			nextLock.Close()
		}
	}()
	if mode == "migrate" {
		if ready, err := inspectSaveLayout(newDir); ready || err != nil {
			http.Error(w, "目标目录已有存档或结构异常，请改选空文件夹", http.StatusConflict)
			return
		}
		if old, err := inspectLegacyFiles(newDir); err != nil || len(old.records) != 0 {
			http.Error(w, "目标目录含有旧存档或无法识别的文件，请改选空文件夹", http.StatusConflict)
			return
		}
		if _, stats, lerr := listManagedFiles(newDir); lerr != nil {
			http.Error(w, "无法校验目标存档目录："+lerr.Error(), http.StatusInternalServerError)
			return
		} else if stats.Files > 0 {
			http.Error(w, "目标存档目录已变更，请重新检查后再迁移", http.StatusConflict)
			return
		}
	}
	copiedFiles := 0
	skippedFiles := 0
	var copiedBytes int64
	var migratedFiles []managedFile
	if mode == "migrate" && oldDir != "" {
		if _, err := inspectSaveLayout(oldDir); err != nil {
			http.Error(w, "原存档目录异常，未开始迁移："+err.Error(), http.StatusConflict)
			return
		}
		files, _, lerr := listManagedFiles(oldDir)
		if lerr != nil {
			http.Error(w, "无法读取当前存档清单（迁移未开始）："+lerr.Error(), http.StatusInternalServerError)
			return
		}
		// 将 _global/layout.json 排到最后写入，作为整批文件校验完成后的最终提交标记，防止强杀留下半成品 V2 目录。
		layoutRel := v2GlobalDirName + "/" + v2LayoutFile
		sort.SliceStable(files, func(i, j int) bool {
			iLayout := filepath.ToSlash(files[i].relPath) == layoutRel
			jLayout := filepath.ToSlash(files[j].relPath) == layoutRel
			return !iLayout && jLayout
		})
		// 长耗时大文件复制与双端校验在全局写锁外执行（h.migrating 已阻断并发数据写入且不阻塞 ping/location 查询）。
		unlock()
		for _, mf := range files {
			src := filepath.Join(oldDir, mf.relPath)
			dst := filepath.Join(newDir, mf.relPath)
			didCopy, n, err := copyFileVerified(src, dst, mf.blobSum)
			if err != nil {
				http.Error(w, "迁移中断（原存档未被修改，已清理半成品文件）："+err.Error(), http.StatusInternalServerError)
				return
			}
			if didCopy {
				copiedPaths = append(copiedPaths, dst)
				copiedFiles++
				copiedBytes += n
			} else {
				skippedFiles++
			}
			migratedFiles = append(migratedFiles, mf)
		}
		relock()
	}

	if err := prepareSaveDirectory(newDir); err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	if err := writeStorageConfig(h.configPath, newDir, h.defaultDataDir); err != nil {
		http.Error(w, "保存存档位置设置失败："+err.Error(), http.StatusInternalServerError)
		return
	}
	rollbackNewDir = false
	h.dataDir = newDir
	// 切换到新存档目录后清空旧目录的删世界墓碑，避免同 ID 世界（如 earth-personal）在新目录被误拦。
	h.deletedWorlds = nil
	if h.saveLock != nil {
		defer h.saveLock.Close()
	}
	h.saveLock, nextLock = nextLock, nil

	cleanedOld := false
	cleanupWarn := ""
	keptBackup := mode == "migrate" && len(migratedFiles) > 0
	if mode == "migrate" && req.CleanupOld && len(migratedFiles) > 0 && oldDir != "" {
		if cerr := cleanupMigratedManagedFiles(oldDir, migratedFiles); cerr != nil {
			cleanupWarn = "新位置已生效，但清理旧目录备份时部分文件未能删除：" + cerr.Error()
		} else {
			cleanedOld = true
			keptBackup = false
		}
	}

	writeJSON(w, http.StatusOK, storageSetResponse{
		OK:           true,
		Mode:         mode,
		OldDir:       oldDir,
		NewDir:       newDir,
		CopiedFiles:  copiedFiles,
		SkippedFiles: skippedFiles,
		CopiedBytes:  copiedBytes,
		CleanedOld:   cleanedOld,
		CleanupWarn:  cleanupWarn,
		KeptBackup:   keptBackup,
		Location:     h.buildLocationSnapshotLocked(),
	})
}

// cleanupMigratedManagedFiles 仅删除已成功迁移且校验通过的受管文件及随后变空的受管子目录，绝不触碰用户无关文件。
func cleanupMigratedManagedFiles(oldDir string, files []managedFile, managedDirs ...string) error {
	var firstErr error
	subDirs := map[string]bool{}
	for _, dir := range managedDirs {
		subDirs[dir] = true
	}
	cleanRoot := filepath.Clean(oldDir)
	for _, mf := range files {
		full := filepath.Join(oldDir, mf.relPath)
		for d := filepath.Dir(full); d != cleanRoot && d != filepath.Dir(d); d = filepath.Dir(d) {
			subDirs[d] = true
		}
		if err := os.Remove(full); err != nil && !errors.Is(err, os.ErrNotExist) && firstErr == nil {
			firstErr = err
		}
	}
	dirList := make([]string, 0, len(subDirs))
	for d := range subDirs {
		dirList = append(dirList, d)
	}
	// 从最深层子目录向上逐级移除变空的受管目录。
	sort.Slice(dirList, func(i, j int) bool { return len(dirList[i]) > len(dirList[j]) })
	for _, d := range dirList {
		entries, err := os.ReadDir(d)
		if err == nil && len(entries) == 0 {
			_ = os.Remove(d)
		}
	}
	return firstErr
}

func decodeSmallJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	if r.Body == nil {
		return nil
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if err != nil {
		return err
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil
	}
	return json.Unmarshal(raw, dst)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	raw, err := json.Marshal(v)
	if err != nil {
		http.Error(w, "序列化响应失败", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_, _ = w.Write(raw)
}

func openFolderInExplorer(dir string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer.exe", dir)
	case "darwin":
		cmd = exec.Command("open", dir)
	default:
		cmd = exec.Command("xdg-open", dir)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

func encodePowerShellUTF16(script string) string {
	u16 := utf16.Encode([]rune(script))
	buf := make([]byte, len(u16)*2)
	for i, v := range u16 {
		buf[i*2] = byte(v)
		buf[i*2+1] = byte(v >> 8)
	}
	return base64.StdEncoding.EncodeToString(buf)
}

func pickNativeFolder(ctx context.Context, initialDir string) (picked string, cancelled bool, supported bool, err error) {
	pickCtx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	switch runtime.GOOS {
	case "windows":
		// 使用 -EncodedCommand 传递 UTF-16LE 脚本，并通过环境变量传入初始路径，完全避免转义和注入风险；
		// 挂载隐藏的 TopMost 窗体作 owner，确保系统文件夹选择器浮在浏览器最前。
		script := strings.Join([]string{
			"[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
			"Add-Type -AssemblyName System.Windows.Forms",
			"$owner = New-Object System.Windows.Forms.Form",
			"$owner.TopMost = $true",
			"$owner.StartPosition = 'CenterScreen'",
			"$owner.ShowInTaskbar = $false",
			"$owner.Opacity = 0",
			"$dlg = New-Object System.Windows.Forms.FolderBrowserDialog",
			"$dlg.Description = '选择星球推演存档文件夹'",
			"$dlg.UseDescriptionForTitle = $true",
			"$dlg.ShowNewFolderButton = $true",
			"if ($env:PLANET_PICK_INIT -and (Test-Path -LiteralPath $env:PLANET_PICK_INIT -PathType Container)) { $dlg.SelectedPath = $env:PLANET_PICK_INIT }",
			"$res = $dlg.ShowDialog($owner)",
			"$owner.Dispose()",
			"if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.SelectedPath) }",
		}, "\n")
		cmd := exec.CommandContext(pickCtx, "powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-EncodedCommand", encodePowerShellUTF16(script))
		cmd.Env = append(os.Environ(), "PLANET_PICK_INIT="+initialDir)
		out, rerr := cmd.Output()
		if rerr != nil {
			return "", false, true, fmt.Errorf("无法打开系统文件夹选择窗口：%v", rerr)
		}
		sel := strings.TrimSpace(string(out))
		if sel == "" {
			return "", true, true, nil
		}
		return filepath.Clean(sel), false, true, nil
	case "darwin":
		cmd := exec.CommandContext(pickCtx, "osascript", "-e", `POSIX path of (choose folder with prompt "选择星球推演存档文件夹")`)
		out, rerr := cmd.Output()
		if rerr != nil {
			var exitErr *exec.ExitError
			if errors.As(rerr, &exitErr) && strings.Contains(string(exitErr.Stderr), "-128") {
				return "", true, true, nil
			}
			return "", false, true, fmt.Errorf("无法打开系统文件夹选择窗口：%v", rerr)
		}
		sel := strings.TrimSpace(string(out))
		if sel == "" {
			return "", true, true, nil
		}
		return filepath.Clean(sel), false, true, nil
	default:
		if _, err := exec.LookPath("zenity"); err == nil {
			args := []string{"--file-selection", "--directory", "--title=选择星球推演存档文件夹"}
			if initialDir != "" {
				args = append(args, "--filename="+initialDir+string(filepath.Separator))
			}
			out, rerr := exec.CommandContext(pickCtx, "zenity", args...).Output()
			if rerr != nil {
				var exitErr *exec.ExitError
				if errors.As(rerr, &exitErr) && exitErr.ExitCode() == 1 {
					return "", true, true, nil
				}
				return "", false, true, rerr
			}
			sel := strings.TrimSpace(string(out))
			if sel == "" {
				return "", true, true, nil
			}
			return filepath.Clean(sel), false, true, nil
		}
		if _, err := exec.LookPath("kdialog"); err == nil {
			start := initialDir
			if start == "" {
				start, _ = os.UserHomeDir()
			}
			out, rerr := exec.CommandContext(pickCtx, "kdialog", "--getexistingdirectory", start, "--title", "选择星球推演存档文件夹").Output()
			if rerr != nil {
				var exitErr *exec.ExitError
				if errors.As(rerr, &exitErr) && exitErr.ExitCode() == 1 {
					return "", true, true, nil
				}
				return "", false, true, rerr
			}
			sel := strings.TrimSpace(string(out))
			if sel == "" {
				return "", true, true, nil
			}
			return filepath.Clean(sel), false, true, nil
		}
		return "", false, false, nil
	}
}
