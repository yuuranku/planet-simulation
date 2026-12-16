"use strict";
// Windows WebView2 独立客户端（实验渠道 webview2-lab）统一构建入口。
// 用法: node scripts/build-windows-desktop.cjs [--out <目录>] [--skip-web] [--skip-wasm] [--configuration Release]
// 流程：环境检查 → 网页构建（build:all）→ Rust/WASM（build:wasm）→ 统一校验（verify:package）
//       → .NET 锁定还原 → Release 构建（warnaserror）→ 自包含发布 → 统一 manifest（webview2-lab）→ 发布目录校验。
// 复用仓库既有一份 payload 与 manifest 口径（scripts/payload-info.cjs、write-manifest.cjs、verify-package.cjs），
// 不另起资源生成或第二套版本体系。产物默认落在 dry-run 安全的独立目录，绝不覆盖旧的有效发布成果。
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { readVersion, versionBuild } = require("./payload-info.cjs");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
function arg(name, def) {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const configuration = arg("--configuration", "Release");
const outDir = path.resolve(root, arg("--out", "dist/windows-desktop-publish"));
const skipWeb = args.includes("--skip-web");
const skipWasm = args.includes("--skip-wasm");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const env = { ...process.env };

function step(title, command, commandArgs, opts = {}) {
    console.log(`\n[build-windows-desktop] ${title}`);
    console.log(`  $ ${command} ${commandArgs.join(" ")}`);
    const r = spawnSync(command, commandArgs, { cwd: opts.cwd || root, env, stdio: opts.capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8", shell: opts.shell });
    if (r.error) {
        console.error(`  执行失败: ${r.error.message}`);
        process.exit(1);
    }
    if (r.status !== 0) {
        console.error(`  ${title} 失败，退出码 ${r.status}`);
        process.exit(r.status ?? 1);
    }
    return r.stdout || "";
}
function findDotnet() {
    const local = path.join(root, ".local/windows-tools/dotnet-10.0.405/dotnet.exe");
    if (fs.existsSync(local)) return local;
    const probe = spawnSync("dotnet", ["--version"], { encoding: "utf8", env, shell: true });
    if (probe.status === 0) return "dotnet";
    console.error("未找到 .NET SDK。请安装 .NET 10 SDK（global.json 固定 10.0.405），或将其放到 .local/windows-tools/dotnet-10.0.405/。");
    process.exit(1);
}

// 1) 环境检查
const version = readVersion(root);
const major = Number(version.split(".")[0]);
console.log(`[build-windows-desktop] APP_VERSION=${version}（唯一来源 src/ui/config.ts） build=${versionBuild(version)}`);
if (process.platform !== "win32" || process.arch !== "x64") {
    console.error("该入口只支持 Windows x64（win-x64 自包含目录发布）。");
    process.exit(1);
}
const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 20) {
    console.error(`需要 Node.js 20+，当前 ${process.version}`);
    process.exit(1);
}
const nodeModulesOk = fs.existsSync(path.join(root, "node_modules/esbuild")) && fs.existsSync(path.join(root, "node_modules/typescript"));
if (!nodeModulesOk) {
    console.error("node_modules 缺少构建依赖。请先在仓库根目录执行 npm ci。");
    process.exit(1);
}

// 2) 网页资源 / 3) WASM
if (skipWeb) console.log("\n[build-windows-desktop] --skip-web：复用现有 site/ 网页产物（仍需通过 verify:package）。");
else step("网页构建 npm run build:all", npm, ["run", "build:all"], { shell: true });

if (skipWasm) console.log("[build-windows-desktop] --skip-wasm：复用现有 site/engine/app/terrain-analysis.wasm（仍需通过 verify:package）。");
else step("Rust/WASM 构建 npm run build:wasm", npm, ["run", "build:wasm"], { shell: true });

// 4) 统一校验
step("统一资源/版本/缓存戳校验 npm run verify:package", npm, ["run", "verify:package"], { shell: true });
step("类型安全棘轮 npm run check:type-safety", npm, ["run", "check:type-safety"], { shell: true });

// 5) dotnet 还原/构建/发布
const dotnet = findDotnet();
const desktopDir = path.join(root, "windows/desktop");
const project = path.join(desktopDir, "PlanetSimulation.Desktop.csproj");
step("环境检查 dotnet --version", dotnet, ["--version"]);
step("锁定还原 dotnet restore --locked-mode", dotnet, ["restore", project, "--locked-mode"], { cwd: desktopDir });
step(`构建 dotnet build -c ${configuration} --no-restore -warnaserror`, dotnet, ["build", project, "-c", configuration, "--no-restore", "-warnaserror"], { cwd: desktopDir });

const existing = fs.existsSync(outDir) ? fs.readdirSync(outDir) : [];
if (existing.length > 0 && !args.includes("--overwrite")) {
    console.error(`发布目录非空：${path.relative(root, outDir)}。为避免覆盖已有有效构建，请指定新的 --out <目录>，或先确认后可加 --overwrite。`);
    process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
step("自包含发布 dotnet publish", dotnet, ["publish", project, "-c", configuration, "-r", "win-x64", "--self-contained", "true", "--no-restore", "-o", outDir], { cwd: desktopDir });

// 6) 统一 manifest：复用 write-manifest.cjs（webview2-lab / windows / amd64），根与 site 各一份
step("生成统一 manifest.json（webview2-lab）", process.execPath, ["scripts/write-manifest.cjs", "--channel", "webview2-lab", "--os", "windows", "--arch", "amd64", "--site", path.relative(root, path.join(outDir, "site")), "--out", path.join(outDir, "manifest.json")]);
fs.copyFileSync(path.join(outDir, "manifest.json"), path.join(outDir, "site/manifest.json"));

// 7) 发布目录校验：复用 verify-package（--manifest）与桌面专用校验
step("发布资源校验 scripts/verify-package.cjs --site --manifest", process.execPath, ["scripts/verify-package.cjs", "--site", path.relative(root, path.join(outDir, "site")), "--manifest", path.relative(root, path.join(outDir, "manifest.json"))]);
step("发布目录桌面校验 scripts/verify-windows-desktop-publish.cjs", process.execPath, ["scripts/verify-windows-desktop-publish.cjs", path.relative(root, outDir)]);

console.log(`\n[build-windows-desktop] 完成：${path.relative(root, outDir)}（版本 ${version}，渠道 webview2-lab，${configuration}）`);
console.log(`启动：& '${path.join(outDir, "PlanetSimulation.exe")}'`);
