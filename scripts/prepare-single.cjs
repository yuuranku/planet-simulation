"use strict";
// 单文件渠道准备：把构建好的 site/ 复制到 server-go/payload/ 供 go:embed，
// 并生成 server-go/payload-info.json（文件数与哈希）。产物不入库（.gitignore）。
// 前提：先执行 npm run build:all（发布工作流已保证顺序）。
const fs = require("node:fs");
const path = require("node:path");
const { computePayloadInfo, isPayloadExcluded, readVersion } = require("./payload-info.cjs");

const root = path.resolve(__dirname, "..");
const siteDir = path.join(root, "site");
const destDir = path.join(root, "server-go", "payload");

if (!fs.existsSync(path.join(siteDir, "index.html"))) {
  console.error("prepare:single: site/index.html 不存在，请先 npm run build:all");
  process.exit(1);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.cpSync(siteDir, destDir, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(siteDir, src).replace(/\\/g, "/");
    return !isPayloadExcluded(rel);
  },
});

const info = computePayloadInfo(destDir);
const out = {
  version: readVersion(root),
  payloadFiles: info.payloadFiles,
  payloadSha256: info.payloadSha256,
};
fs.writeFileSync(path.join(root, "server-go", "payload-info.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`prepare:single done: ${info.payloadFiles} files sha256=${info.payloadSha256.slice(0, 16)}...`);
