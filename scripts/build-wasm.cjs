"use strict";
// 构建地形分析 WASM 并放到站点运行时位置：
//   cargo build --release --target wasm32-unknown-unknown
//     --manifest-path src/terrain-analysis/Cargo.toml
//   src/terrain-analysis/target/wasm32-unknown-unknown/release/terrain_analysis.wasm
//     -> site/engine/app/terrain-analysis.wasm
// 只用 Node 标准库，Windows / macOS / Linux 一致；不需要先 npm install。
// 本脚本只保证构建成功并刷新运行时产物，不做字节级漂移校验（工具链版本差异会让字节不同）。
const { spawnSync } = require("node:child_process");
const { copyFileSync, existsSync, statSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const built = path.join(
  root,
  "src/terrain-analysis/target/wasm32-unknown-unknown/release/terrain_analysis.wasm",
);
const target = path.join(root, "site/engine/app/terrain-analysis.wasm");

const cargo = process.platform === "win32" ? "cargo.exe" : "cargo";
const result = spawnSync(
  cargo,
  [
    "build",
    "--release",
    "--target",
    "wasm32-unknown-unknown",
    "--manifest-path",
    "src/terrain-analysis/Cargo.toml",
  ],
  { cwd: root, stdio: "inherit" },
);
if (result.error) {
  console.error(`未找到 Rust 工具链（cargo）：${result.error.message}`);
  console.error("请先安装 rustup 并添加目标：rustup target add wasm32-unknown-unknown");
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status ?? 1);
if (!existsSync(built)) {
  console.error(`构建结束但未找到产物：${built}`);
  process.exit(1);
}
copyFileSync(built, target);
if (existsSync(path.join(root, ".local/diagnostics-stage/main.json"))) {
  require("./diagnostics-symbols.cjs").index();
}
if (existsSync(path.join(root, "site/mod-catalog.json"))) {
  require("node:child_process").execFileSync(process.execPath, [path.join(root,"scripts/mod-catalog.cjs")], {stdio:"inherit"});
}
const bytes = statSync(target).size;
const sha256 = createHash("sha256").update(require("node:fs").readFileSync(target)).digest("hex");
console.log(`terrain-analysis.wasm: ${bytes} bytes sha256=${sha256}`);
console.log(`已写入 ${path.relative(root, target)}`);
