"use strict";
// payload 信息的唯一计算方：write-manifest 与 verify-package 共用同一口径，
// 避免“生成方与校验方各算一套”导致哈希对不上。
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function readVersion(root = ".") {
  const cfg = fs.readFileSync(path.join(root, "src/ui/config.ts"), "utf8");
  const m = cfg.match(/APP_VERSION\s*=\s*'([^']+)'/);
  if (!m) throw new Error("src/ui/config.ts 中找不到 APP_VERSION");
  return m[1];
}

function versionBuild(version) {
  return version.replace(/[^0-9]/g, "");
}

function versionCode(version) {
  const parts = version.split(".").map((n) => parseInt(n, 10) || 0);
  const [major = 0, minor = 0, patch = 0, build = 0] = parts;
  return major * 1000000 + minor * 10000 + patch * 100 + build;
}

// 遍历 site 目录（跳过根部的 manifest.json，那是包级文件不是 payload）
function listPayloadFiles(siteDir) {
  const out = [];
  (function walk(dir, relBase) {
    const names = fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => !(relBase === "" && d.name === "manifest.json"))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const d of names) {
      const rel = relBase ? `${relBase}/${d.name}` : d.name;
      if (d.isDirectory()) walk(path.join(dir, d.name), rel);
      else if (d.isFile()) out.push(rel);
    }
  })(siteDir, "");
  return out;
}

// 口径：按相对路径排序，每行 = `<relpath>\0<单文件 sha256>\n`，整体再 sha256。
function computePayloadInfo(siteDir) {
  const files = listPayloadFiles(siteDir);
  const h = crypto.createHash("sha256");
  for (const rel of files) {
    const fh = crypto.createHash("sha256")
      .update(fs.readFileSync(path.join(siteDir, rel))).digest("hex");
    h.update(rel);
    h.update("\0");
    h.update(fh);
    h.update("\n");
  }
  return { payloadFiles: files.length, payloadSha256: h.digest("hex") };
}

module.exports = { readVersion, versionBuild, versionCode, listPayloadFiles, computePayloadInfo };
