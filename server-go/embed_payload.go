//go:build payload

package main

import "embed"

// 单文件渠道专用：payload 目录与 manifest 由发布脚本在构建前生成
// （scripts/prepare-single.cjs + scripts/write-manifest.cjs），不入库。
//
//go:embed all:payload
var embeddedPayloadFS embed.FS

//go:embed payload-manifest.json
var embeddedManifest []byte

func hasEmbeddedPayload() bool { return len(embeddedManifest) > 0 }
