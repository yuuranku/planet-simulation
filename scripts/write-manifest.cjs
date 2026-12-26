"use strict";
// 按 docs/packaging.md §3 生成 manifest.json。
// 用法: node scripts/write-manifest.cjs --channel desktop-zip|desktop-single|desktop-window|android|webview2-lab
//        --os windows|macos|linux|android --arch amd64|arm64|none --out <路径>
//        [--site <目录, 默认 site>] [--payload-info <json>] [--version <覆盖版本，仅测试>]
const fs = require("node:fs");
const path = require("node:path");
const { readVersion, versionBuild, computePayloadInfo } = require("./payload-info.cjs");

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const root = path.resolve(__dirname, "..");
const channel = arg("--channel");
const osName = arg("--os");
const arch = arg("--arch");
const out = arg("--out");
if (!channel || !osName || !arch || !out) {
  console.error("write-manifest: 缺少 --channel/--os/--arch/--out");
  process.exit(1);
}

const version = arg("--version") || readVersion(root);
let info;
const infoPath = arg("--payload-info");
if (infoPath) {
  const j = JSON.parse(fs.readFileSync(infoPath, "utf8"));
  info = { payloadFiles: j.payloadFiles, payloadSha256: j.payloadSha256 };
} else {
  info = computePayloadInfo(path.resolve(root, arg("--site", "site")));
}

const manifest = {
  specVersion: 1,
  app: "planet-simulation",
  version,
  build: versionBuild(version),
  channel,
  os: osName,
  arch,
  entry: "index.html",
  payloadFiles: info.payloadFiles,
  payloadSha256: info.payloadSha256,
};

fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
console.log(`manifest -> ${out} (${channel} ${osName}/${arch} v${version}, ${info.payloadFiles} files)`);
