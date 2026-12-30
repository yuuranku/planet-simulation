package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func prepareSaveDirectory(root string) error {
	if err := ensureV2Layout(root); err != nil {
		return fmt.Errorf("无法打开存档目录 %s：%w。请核对原目录或用 -data-dir 指定独立的存档目录", root, err)
	}
	recoverAndCleanupDataDir(root)
	return nil
}

func saveDirExists(path string) (bool, error) {
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		// 新路径会在最近的已有父目录下创建，不能经由目录联接写入别处。
		if parent := filepath.Dir(path); parent != path {
			_, err := saveDirExists(parent)
			return false, err
		}
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if !info.IsDir() || isSaveLink(info) {
		return false, fmt.Errorf("%s 不是普通文件夹，请选择不含链接或重解析点的存档目录", path)
	}
	return true, nil
}

// 检查布局时只读目录项和完成标记，不加载世界、快照包或资产。
func inspectSaveLayout(root string) (bool, error) {
	if exists, err := saveDirExists(root); !exists || err != nil {
		return false, err
	}
	global := filepath.Join(root, v2GlobalDirName)
	worlds := v2WorldsRoot(root)
	hasGlobal, err := saveDirExists(global)
	if err != nil {
		return false, err
	}
	hasWorlds, err := saveDirExists(worlds)
	if err != nil {
		return false, err
	}
	if !hasGlobal && !hasWorlds {
		return false, nil
	}
	marker := filepath.Join(global, v2LayoutFile)
	info, err := os.Lstat(marker)
	if err != nil || !info.Mode().IsRegular() || isSaveLink(info) || info.Size() > 64<<10 || !isV2Layout(root) {
		return false, fmt.Errorf("已有 _global 或 worlds，但 %s 缺失、损坏或版本不受支持，请核对存档目录", marker)
	}
	for _, dir := range []string{global, worlds} {
		if dir == worlds && !hasWorlds {
			continue // 空世界库迁移时可能只复制了完成标记。
		}
		if err := filepath.WalkDir(dir, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return err
			}
			info, err := d.Info()
			if err != nil {
				return err
			}
			if isSaveLink(info) || !(info.IsDir() || info.Mode().IsRegular()) {
				return fmt.Errorf("存档中包含链接、重解析点或特殊文件：%s", path)
			}
			return nil
		}); err != nil {
			return false, err
		}
	}
	return true, nil
}

type legacyRecord struct {
	name     string
	value    []byte
	modified time.Time
}

type legacyInventory struct {
	records map[string]map[string]legacyRecord
	files   []managedFile
	blobs   map[string]bool // true 表示是已识别的旧快照分块
}

func readSaveRecord(path string) (string, []byte, error) {
	primary := strings.TrimSuffix(filepath.Base(path), ".bak")
	info, err := os.Lstat(path)
	if err != nil {
		return "", nil, err
	}
	if !strings.HasSuffix(primary, ".json") || !blobNameRe.MatchString(strings.TrimSuffix(primary, ".json")) ||
		isSaveLink(info) || !info.Mode().IsRegular() || info.Size() > maxKVBytes*2 {
		return "", nil, fmt.Errorf("无法识别存档文件：%s", path)
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", nil, err
	}
	var env kvEnvelopeRead
	if json.Unmarshal(raw, &env) != nil || env.Value == nil || !isValidKVKey(env.Key) || kvFileName(env.Key) != primary {
		return "", nil, fmt.Errorf("存档记录损坏或文件名与记录键不符：%s", path)
	}
	value, err := base64.StdEncoding.DecodeString(*env.Value)
	valid := json.Valid(value)
	if filepath.Base(filepath.Dir(path)) == "world-store" && env.Key == "earth-reference-hash" {
		valid = blobNameRe.Match(value)
	}
	if err != nil || int64(len(value)) > maxKVBytes || !valid {
		return "", nil, fmt.Errorf("存档记录内容无效：%s", path)
	}
	return env.Key, value, nil
}

// 整理前逐项确认旧仓的文件归属。只保留整理所需的记录值，照片等大记录直接逐文件复制。
func inspectLegacyFiles(root string) (legacyInventory, error) {
	old := legacyInventory{records: make(map[string]map[string]legacyRecord), blobs: make(map[string]bool)}
	for _, store := range append([]string{"contents"}, v1LegacyStores...) {
		dir := filepath.Join(root, store)
		exists, err := saveDirExists(dir)
		if err != nil {
			return old, err
		}
		if !exists {
			continue
		}
		files, err := os.ReadDir(dir)
		if err != nil {
			return old, err
		}
		old.records[store] = make(map[string]legacyRecord)
		for _, f := range files {
			name := f.Name()
			path := filepath.Join(dir, name)
			info, err := f.Info()
			if err != nil {
				return old, err
			}
			if isSaveLink(info) || !info.Mode().IsRegular() {
				return old, fmt.Errorf("旧存档中包含非普通文件：%s", path)
			}
			mf := managedFile{relPath: filepath.Join(store, name), size: info.Size()}
			if store == "contents" {
				if !blobNameRe.MatchString(name) || info.Size() > maxBlobBytes {
					return old, fmt.Errorf("无法识别旧内容块：%s", path)
				}
				if sum, _, err := hashFileSHA256(path); err != nil || sum != name {
					return old, fmt.Errorf("旧内容块校验失败：%s", path)
				}
				old.blobs[name] = false
			} else {
				key, value, err := readSaveRecord(path)
				if err != nil {
					return old, err
				}
				if _, exists := old.records[store][key]; exists {
					return old, fmt.Errorf("旧存档记录与备份同时存在，请先核对：%s", path)
				}
				if store != "world-store" && store != "drafts" && store != "snapshots" {
					value = nil
				}
				old.records[store][key] = legacyRecord{name: name, value: value, modified: info.ModTime()}
			}
			old.files = append(old.files, mf)
		}
	}
	return old, nil
}
