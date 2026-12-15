//go:build !payload

package main

import "embed"

// 非单文件构建（开发 go run、ZIP 完整包）：无内嵌 payload，走旧的
// -site / exe 旁 site / 当前目录 site 查找逻辑。
var embeddedPayloadFS embed.FS

var embeddedManifest []byte

func hasEmbeddedPayload() bool { return false }
