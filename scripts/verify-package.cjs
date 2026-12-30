"use strict";
// 统一包校验与架构守门（docs/packaging.md §9 第 4 项），本地与 CI 共用同一脚本。
// 用法: node scripts/verify-package.cjs [--site <目录, 默认 site>] [--manifest <路径>] [--skip-source-gates]
// 检查:
//   1. 关键文件齐全非空
//   2. 版本单一来源全位点一致（config / server.py / android gradle+Manifest / site 首页与引擎页标题）
//   3. 全部 5 个 HTML 入口与 worker.js / town-worker.js 依赖文件存在
//   4. manifest 字段（含 os 枚举）与 payload 哈希一致（如提供 --manifest）
//   5. 全链路缓存戳同步：config/main/worker、页面与 worker 全交集、4 处 WASM URL 戳、
//      town-view/town-worker(site+skeleton+landform)/town-lab、creation-studio/coast-worker、png-decoder 双文件
//   6. 仓库源守门（默认 site 模式）：src/**/*.ts ↔ scripts/build-ts.cjs ↔ .gitignore 三表一致性，
//      以及 src/terrain-analysis/src/*.rs 所有 pub extern "C" fn 与 JS 绑定/ABI 对齐检查。
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { readVersion, versionBuild, versionCode, computePayloadInfo } = require("./payload-info.cjs");

const root = path.resolve(__dirname, "..");
function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const siteDir = path.resolve(root, arg("--site", "site"));
const manifestPath = arg("--manifest");
const skipSourceGates = process.argv.includes("--skip-source-gates");

const fails = [];
const ok = (msg) => console.log(`  ok: ${msg}`);
const fail = (msg) => { fails.push(msg); console.log(`  FAIL: ${msg}`); };
const readIf = (rel) => {
  const fp = path.join(siteDir, rel);
  return fs.existsSync(fp) ? fs.readFileSync(fp, "utf8") : "";
};

console.log(`verify-package: site=${path.relative(root, siteDir) || "."}`);

// 1. 关键文件
const KEY_FILES = [
  "__mods/sw.js",
  "app/mod-navigation.js",
  "app/mod-runtime.js",
  "engine/core/mod-archive.js",
  "engine/core/mod-manifest.js",
  "engine/core/mod-overlay.js",
  "engine/core/mod-compat-worker.js",
  "engine/app/mod-library.js",
  "engine/app/mod-launch.js",
  "engine/app/mod-manager.js",
  "index.html",
  "engine/index.html",
  "engine/core/worker.js",
  "engine/core/history/polity.js",
  "engine/globe/globe-bundle.js",
  "engine/app/world-package.js",
  "engine/app/terrain-analysis.wasm",
  "engine/data/earth/earth.planet.zip",
];
for (const rel of KEY_FILES) {
  const p = path.join(siteDir, rel);
  if (fs.existsSync(p) && fs.statSync(p).size > 0) ok(`${rel} 存在且非空`);
  else fail(`${rel} 缺失或为空`);
}

// 2. 版本单一来源全位点一致性
const version = readVersion(root);
const expectBuild = versionBuild(version);
const pkg = require("../package.json");
const lock = require("../package-lock.json");
if ([pkg.version, lock.version, lock.packages?.[""]?.version].every(v => v === version)) ok(`npm 项目版本 ${version}`);
else fail("package.json 或 package-lock.json 的项目版本与 APP_VERSION 不一致");
const py = fs.readFileSync(path.join(root, "windows/server.py"), "utf8");
const pyVer = py.match(/APP_VERSION\s*=\s*'([^']+)'/);
const pyBuild = py.match(/BUILD\s*=\s*b'([^']+)'/);
if (pyVer && pyVer[1] === version) ok(`windows/server.py APP_VERSION=${version}`);
else fail(`windows/server.py APP_VERSION 与单一来源不一致 (${pyVer ? pyVer[1] : "未找到"} != ${version})`);
if (pyBuild && pyBuild[1] === expectBuild) ok(`windows/server.py BUILD=${expectBuild}`);
else fail(`windows/server.py BUILD 与版本派生不一致 (${pyBuild ? pyBuild[1] : "未找到"} != ${expectBuild})`);

const gradle = fs.readFileSync(path.join(root, "android/build.gradle"), "utf8");
const vn = gradle.match(/versionName\s+'([^']+)'/);
const vc = gradle.match(/versionCode\s+(\d+)/);
if (vn && vn[1] === version) ok(`android versionName=${version}`);
else fail(`android versionName 与单一来源不一致 (${vn ? vn[1] : "未找到"} != ${version})`);
const expectCode = String(versionCode(version));
if (vc && vc[1] === expectCode) ok(`android versionCode=${expectCode}`);
else fail(`android versionCode 应为 ${expectCode} (实际 ${vc ? vc[1] : "未找到"})`);

const androidManifest = fs.readFileSync(path.join(root, "android/AndroidManifest.xml"), "utf8");
if (androidManifest.includes(`android:label="星球推演 ${version}"`)) ok(`android/AndroidManifest.xml label=${version}`);
else fail(`android/AndroidManifest.xml android:label 与版本 ${version} 不一致`);
if (androidManifest.includes('android:screenOrientation="sensorLandscape"')) ok("android/AndroidManifest.xml 默认横屏 (sensorLandscape)");
else fail('android/AndroidManifest.xml 必须保持默认横屏 android:screenOrientation="sensorLandscape"');

const portalIndexHtml = readIf("index.html");
if (portalIndexHtml) {
  if (portalIndexHtml.includes(`<title>星球推演 ${version}</title>`)) ok(`site/index.html 标题版本 ${version}`);
  else fail(`site/index.html 标题与版本 ${version} 不一致`);
}

const engineIndex = path.join(siteDir, "engine/index.html");
if (fs.existsSync(engineIndex)) {
  const html = fs.readFileSync(engineIndex, "utf8");
  if (html.includes(`<title>星球推演 ${version}</title>`)) ok(`engine/index.html 标题版本 ${version}`);
  else fail(`engine/index.html 标题与版本不一致`);
}

// 3. 全 5 个 HTML 入口引用的本地资源必须存在
const htmlAll = readIf("engine/index.html");
const stampInHtml = (rel) => {
  const m = htmlAll.match(new RegExp('src="' + rel.replace(/\//g, "\\/").replace(/\./g, "\\.") + '\\?build=([^"]+)"'));
  return m ? m[1] : null;
};

const cfgStamp = stampInHtml("app/config.js");
const globalStampMap = new Map(); // siteRelPath -> Map<sourceLabel, stamp>
const HTML_ENTRIES = [
  "index.html",
  "engine/index.html",
  "engine/globe/globe.html",
  "engine/town/lab.html",
  "engine/citygen/index.html",
];
for (const entryRel of HTML_ENTRIES) {
  const entryPath = path.join(siteDir, entryRel);
  if (!fs.existsSync(entryPath)) {
    fail(`HTML 入口缺失: ${entryRel}`);
    continue;
  }
  const html = fs.readFileSync(entryPath, "utf8");
  const entryDir = path.dirname(entryPath);
  const refs = html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+\.(?:js|css|wasm)(?:\?[^"']*)?)["']/gi);
  let checked = 0;
  let missing = 0;
  for (const [, rawRef] of refs) {
    if (/^(https?:|data:)/.test(rawRef)) continue;
    recordStamp(entryRel, entryDir, rawRef, null);
    const ref = rawRef.split("?")[0];
    const target = path.resolve(entryDir, ref);
    checked++;
    if (!fs.existsSync(target)) { fail(`${entryRel} 引用缺失: ${ref}`); missing++; }
  }
  if (checked > 0 && missing === 0) ok(`${entryRel} 引用的 ${checked} 个文件均存在`);
}

// 4. 全部 8 个 Worker 入口存在性与 importScripts 依赖校验
function recordStamp(sourceLabel, baseDir, rawRef, explicitStamp) {
  if (!rawRef || /^(https?:|data:)/.test(rawRef)) return;
  const [cleanRef, q] = rawRef.split("?");
  let st = explicitStamp || null;
  if (!st && q) {
    const m = q.match(/(?:^|&)(?:build|v)=([^&]+)/);
    if (m) st = m[1];
  }
  if (HTML_ENTRIES.includes(sourceLabel) && (!st || st !== cfgStamp)) {
    fail([sourceLabel, cleanRef, "缓存戳应为", cfgStamp, "实际为", st || "缺失"].join(" "));
  }
  if (!st) return;
  const abs = path.resolve(baseDir, cleanRef);
  const siteRel = path.relative(siteDir, abs).replace(/\\/g, "/");
  if (siteRel.startsWith("..")) return;
  if (!globalStampMap.has(siteRel)) globalStampMap.set(siteRel, new Map());
  globalStampMap.get(siteRel).set(sourceLabel, st);
}


const workerPath = path.join(siteDir, "engine/core/worker.js");
let workerDeps = [];
if (fs.existsSync(workerPath)) {
  const src = fs.readFileSync(workerPath, "utf8");
  const rbM0 = src.match(/RESOURCE_BUILD\s*=\s*["']([^"']+)["']/);
  const rb0 = rbM0 ? rbM0[1] : null;
  const seg = src.match(/importScripts\(\.\.\.\[([^\]]*)\]\.map\(\s*\(?(\w+)\)?\s*=>\s*\2\s*\+\s*['"]\?build=['"]\s*\+\s*RESOURCE_BUILD\s*\)\)/);
  if (seg) {
    workerDeps = [...seg[1].matchAll(/['"]([^'"]+\.js)['"]/g)].map((m) => m[1]);
    const coreDir = path.dirname(workerPath);
    let missing = 0;
    for (const dep of workerDeps) {
      if (!fs.existsSync(path.resolve(coreDir, dep))) { fail(`worker 依赖缺失: ${dep}`); missing++; }
      if (rb0) recordStamp("engine/core/worker.js", coreDir, dep, rb0);
    }
    if (missing === 0) ok(`worker importScripts 的 ${workerDeps.length} 个依赖均存在`);
  } else {
    fail("worker.js 中未找到统一使用 RESOURCE_BUILD 的 importScripts 清单");
  }
}

const SUB_WORKERS = [
  "engine/town/town-worker.js",
  "engine/app/creation-coast-worker.js",
  "engine/app/creation-save-worker.js",
  "engine/app/creation-analysis-worker.js",
  "engine/app/export-worker.js",
  "engine/app/image-import-worker.js",
  "engine/citygen/assets/city-worker.js",
];
for (const wRel of SUB_WORKERS) {
  const wp = path.join(siteDir, wRel);
  if (!fs.existsSync(wp) || fs.statSync(wp).size === 0) {
    fail(`子 Worker 缺失或为空: ${wRel}`);
    continue;
  }
  const src = fs.readFileSync(wp, "utf8");
  const wDir = path.dirname(wp);
  const calls = [...src.matchAll(/importScripts\(([^)]*)\)/g)];
  const deps = [];
  for (const c of calls) {
    for (const dm of c[1].matchAll(/["']([^"']+\.js(?:\?[^"']*)?)["']/g)) {
      deps.push(dm[1]);
    }
  }
  let missing = 0;
  for (const rawDep of deps) {
    const cleanDep = rawDep.split("?")[0];
    if (!fs.existsSync(path.resolve(wDir, cleanDep))) {
      fail(`${wRel} 依赖缺失: ${cleanDep}`);
      missing++;
    }
    recordStamp(wRel, wDir, rawDep, null);
  }
  if (missing === 0) ok(`${wRel} 存在且 ${deps.length} 个 importScripts 依赖齐全`);
}

// 5. manifest（如提供）
const ALLOWED_OS = new Set(["windows", "macos", "linux", "android"]);
const ALLOWED_CHANNELS = new Set(["desktop-single", "desktop-zip", "desktop-window", "android", "webview2-lab"]);
if (manifestPath) {
  const mp = path.resolve(root, manifestPath);
  let m = null;
  try { m = JSON.parse(fs.readFileSync(mp, "utf8")); } catch (e) { fail(`manifest 无法解析: ${e.message}`); }
  if (m) {
    if (m.specVersion === 1 && m.app === "planet-simulation") ok("manifest 头字段正确");
    else fail(`manifest specVersion/app 不正确: ${m.specVersion}/${m.app}`);
    if (m.version === version) ok(`manifest version=${version}`);
    else fail(`manifest version 与单一来源不一致 (${m.version} != ${version})`);
    if (m.build === expectBuild) ok(`manifest build=${expectBuild}`);
    else fail(`manifest build 不一致 (${m.build} != ${expectBuild})`);
    if (m.entry === "index.html" && ALLOWED_CHANNELS.has(m.channel) && ALLOWED_OS.has(m.os) && m.arch) {
      ok(`manifest channel/os/arch/entry 齐全 (${m.channel} ${m.os}/${m.arch})`);
    } else if (!ALLOWED_OS.has(m.os)) {
      fail(`manifest channel/os/arch/entry 无效或 os 不在枚举内 (${m.os})`);
    } else if (!ALLOWED_CHANNELS.has(m.channel)) {
      fail(`manifest channel 不在枚举内 (${m.channel})`);
    } else {
      fail(`manifest channel/os/arch/entry 无效 (channel=${m.channel}, os=${m.os}, arch=${m.arch}, entry=${m.entry})`);
    }
    const info = computePayloadInfo(siteDir);
    if (m.payloadFiles === info.payloadFiles) ok(`manifest payloadFiles=${info.payloadFiles}`);
    else fail(`manifest payloadFiles 不一致 (${m.payloadFiles} != ${info.payloadFiles})`);
    if (m.payloadSha256 === info.payloadSha256) ok("manifest payloadSha256 一致");
    else fail("manifest payloadSha256 与当前 payload 不一致");
  }
}

// 6. 全链路强缓存版本戳同步检查
{
  // 6a) config / main / worker 三处同批
  const mainStamp = stampInHtml("app/main.js");
  const mainSrc = readIf("engine/app/main.js");
  const workerStampM = mainSrc.match(/core\/worker\.js\?build=([^'"]+)/);
  const workerStamp = workerStampM ? workerStampM[1] : null;
  if (cfgStamp && mainStamp && workerStamp && cfgStamp === mainStamp && mainStamp === workerStamp)
    ok(`同批缓存戳同步 (${cfgStamp}: config/main/worker)`);
  else
    fail(`缓存戳未同步: config=${cfgStamp} main=${mainStamp} worker=${workerStamp}（三处必须同批抬戳）`);

  // 6b) 城市场景：index 的 town-view.js、town-view BUILD、town-worker 全部转换子模块、lab.html 的 town-lab.js 同批
  const townView = readIf("engine/town/town-view.js");
  const townBuildM = townView.match(/var BUILD = "([^"]+)"/);
  const townStamp = stampInHtml("town/town-view.js");
  const townWorkerSrc = readIf("engine/town/town-worker.js");
  const townLabHtml = readIf("engine/town/lab.html");
  const townLabM = townLabHtml.match(/town-lab\.js\?build=([^"]+)/);
  const twSubStamp = (name) => {
    const m = townWorkerSrc.match(new RegExp(`"${name.replace(".", "\\.")}\\?build=([^"]+)"`));
    return m ? m[1] : null;
  };
  const handWrittenTown = new Set([
    "civic-prefabs.js", "tree-ground.js", "fort-courts.js",
    "region-biomes.js", "region-naturals.js", "region-landscape.js", "region-texture.js",
  ]);
  const townWorkerConverted = [...townWorkerSrc.matchAll(/"([a-z0-9\-]+\.js)\?build=([^"]+)"/g)]
    .filter((m) => !handWrittenTown.has(m[1]));
  const townRequired = [
    "institution-placement.js", "institution-grounds.js", "bridge-water.js",
    "site.js", "skeleton.js", "landform.js", "graph.js", "worker-entry.js",
  ];
  const townArtStamp = stampInHtml("town/institution-art.js");
  const townSubBad = [
    ...townRequired.filter((n) => twSubStamp(n) !== townStamp),
    ...townWorkerConverted.filter((m) => m[2] !== townStamp).map((m) => `${m[1]}=${m[2]}`),
    ...(htmlAll.includes("town/institution-art.js") && townArtStamp !== townStamp ? [`institution-art.js=${townArtStamp}`] : []),
  ];
  if (townBuildM && townStamp && townBuildM[1] === townStamp && townSubBad.length === 0 && townLabM && townLabM[1] === townStamp)
    ok(`town 批缓存戳全同步 (${townStamp}: town-view/BUILD/town-worker全部${townWorkerConverted.length}个转换子模块/town-lab)`);
  else
    fail(`town 批缓存戳不同步: index=${townStamp} BUILD=${townBuildM?.[1]} lab=${townLabM?.[1]} subBad=${[...new Set(townSubBad)].join(",")}`);

  // 6c) 子 Worker 外层 new Worker 缓存戳（含 export/city/creation-analysis/deep-atlas）必须严格等于主 RESOURCE_BUILD
  const workerSrc = readIf("engine/core/worker.js");
  const rbM = workerSrc.match(/RESOURCE_BUILD\s*=\s*["']([^"']+)["']/);
  const rb = rbM ? rbM[1] : null;
  const studio = readIf("engine/app/creation-studio.js");
  const coastM = studio.match(/creation-coast-worker\.js\?build=([^'"]+)/);
  const saveM = studio.match(/creation-save-worker\.js\?build=([^'"]+)/);
  const mapImp = readIf("engine/app/map-import.js");
  const imgWorkerM = mapImp.match(/image-import-worker\.js\?build=([^'"]+)/);
  const exportStudio = readIf("engine/app/export-studio.js");
  const expWorkerM = exportStudio.match(/export-worker\.js\?build=([^'"]+)/);
  const cityMapSrc = readIf("engine/citygen/assets/city-map.js");
  const cityWorkerM = cityMapSrc.match(/city-worker\.js\?build=([^'"]+)/);
  const taSrc = readIf("engine/app/terrain-analysis.js");
  const taHtmlStamp6c = stampInHtml("app/terrain-analysis.js");
  const taWorkerOk = taHtmlStamp6c === rb && (
    /creation-analysis-worker\.js/.test(taSrc) && /workerUrl\.search\s*=\s*scriptUrl\.search/.test(taSrc)
    || new RegExp(`creation-analysis-worker\\.js\\?build=${rb}`).test(taSrc)
  );
  // 地表与深域在推演开始前共同分矿，和主计算依赖一起带戳载入。
  const deepAtlasStampOk = workerDeps.filter(dep => dep === "deep-atlas.js").length === 1;
  if (rb && coastM?.[1] === rb && saveM?.[1] === rb && imgWorkerM?.[1] === rb && expWorkerM?.[1] === rb && cityWorkerM?.[1] === rb && taWorkerOk && deepAtlasStampOk)
    ok(`子 Worker 外层加载戳与 RESOURCE_BUILD 同步 (${rb}: coast/save/image-import/export/city/analysis/deep-atlas)`);
  else
    fail(`子 Worker 外层加载戳未与 RESOURCE_BUILD(${rb}) 同步: coast=${coastM?.[1]} save=${saveM?.[1]} image-import=${imgWorkerM?.[1]} export=${expWorkerM?.[1]} city=${cityWorkerM?.[1]} analysis=${taWorkerOk} deep-atlas=${deepAtlasStampOk}`);

  const studioStamp = stampInHtml("app/creation-studio.js");
  if (rb && studioStamp === rb) ok(`creation-studio.js 戳与 RESOURCE_BUILD 同步 (${studioStamp})`);
  else fail(`creation-studio.js 戳未与 RESOURCE_BUILD(${rb}) 同步: ${studioStamp}`);

  // 6d) png-decoder 双文件戳与 RESOURCE_BUILD 同步
  const pngLibsStamp = stampInHtml("app/assets/png-decoder-libs.js");
  const pngDecStamp = stampInHtml("app/png-decoder.js");
  if (rb && pngLibsStamp === rb && pngDecStamp === rb) ok(`png-decoder 双文件戳同步 (${pngDecStamp})`);
  else fail(`png-decoder 戳未与 RESOURCE_BUILD(${rb}) 同步: libs=${pngLibsStamp} decoder=${pngDecStamp}`);

  // 6e) 全仓跨入口（全部 5 个 HTML + 全部 8 个 Worker）同物理文件同缓存戳守门
  const splitEntries = [];
  for (const [siteRel, bySource] of globalStampMap.entries()) {
    const distinct = new Set(bySource.values());
    if (distinct.size > 1) {
      const detail = [...bySource.entries()].map(([s, v]) => `${s}=${v}`).join(" vs ");
      splitEntries.push(`${siteRel} (${detail})`);
    }
  }
  if (splitEntries.length === 0) {
    ok(`全仓跨入口同文件缓存戳零分裂 (共核对 ${globalStampMap.size} 个带戳资源)`);
  } else {
    fail(`发现跨入口缓存戳分裂: ${splitEntries.join("; ")}`);
  }

  // 6f) 自动计算 engine/index.html 与 worker.js importScripts 的完整交集，全部须与 RESOURCE_BUILD 一致
  if (rb) {
    const htmlScriptMap = new Map();
    for (const m of htmlAll.matchAll(/<script[^>]+src="([^"?]+\.js)(?:\?build=([^"]+))?"/g)) {
      htmlScriptMap.set(m[1], m[2] || null);
    }
    const overlap = [];
    for (const dep of workerDeps) {
      const normalized = path.posix.normalize(path.posix.join("core", dep));
      if (htmlScriptMap.has(normalized)) overlap.push(normalized);
    }
    const bad = overlap.filter((rel) => htmlScriptMap.get(rel) !== rb);
    if (overlap.length > 0 && bad.length === 0) ok(`页面与 worker 全部 ${overlap.length} 个共用文件戳与 RESOURCE_BUILD(${rb}) 一致`);
    else fail(`共用文件戳与 RESOURCE_BUILD(${rb}) 不一致: ${bad.map((r) => `${r}=${htmlScriptMap.get(r)}`).join(", ")}`);

    // 6f) 4 处 terrain-analysis.wasm 加载戳一致性
    const taHtmlStamp = stampInHtml("app/terrain-analysis.js");
    const coastWorkerSrc = readIf("engine/app/creation-coast-worker.js");
    const cwWasmM = coastWorkerSrc.match(/terrain-analysis\.wasm\?build=([^'"]+)/);
    const townSiteSrc = readIf("engine/town/site.js");
    const tsWasmM = townSiteSrc.match(/terrain-analysis\.wasm\?build=([^'"]+)/);
    const wasmStamps = {
      worker: rb,
      "terrain-analysis.js": taHtmlStamp,
      "creation-coast-worker.js": cwWasmM ? cwWasmM[1] : null,
      "town/site.js": tsWasmM ? tsWasmM[1] : null,
    };
    const wasmBad = Object.entries(wasmStamps).filter(([, v]) => v !== rb);
    if (wasmBad.length === 0) ok(`全部 4 处 terrain-analysis.wasm 加载戳同步 (${rb})`);
    else fail(`WASM 缓存戳未全同步 (期望 ${rb}): ${wasmBad.map(([k, v]) => `${k}=${v}`).join(", ")}`);
  } else {
    fail("worker.js 中未找到 RESOURCE_BUILD");
  }
}

// 7. 仓库源守门（默认 site 目录且存在 src/ 时运行）：三表一致性 + Rust/ABI 导出对齐
const isDefaultRepoSite = !skipSourceGates && !manifestPath && siteDir === path.resolve(root, "site") && fs.existsSync(path.join(root, "src"));
const buildTsSrc = isDefaultRepoSite ? fs.readFileSync(path.join(root, "scripts/build-ts.cjs"), "utf8") : "";
const registeredPairs = [...buildTsSrc.matchAll(/\[\s*"([^"]+\.ts)"\s*,\s*"([^"]+\.js)"\s*\]/g)];
if (isDefaultRepoSite) {
  // 7a) src/**/*.ts ↔ scripts/build-ts.cjs ↔ .gitignore 三表守门
  const tsFiles = [];
  const walkTs = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkTs(full);
      else if (ent.isFile() && ent.name.endsWith(".ts") && !ent.name.endsWith(".d.ts")) {
        tsFiles.push(path.relative(root, full).replace(/\\/g, "/"));
      }
    }
  };
  walkTs(path.join(root, "src"));
  const registeredTs = new Set(registeredPairs.map((m) => m[1]));
  // Private imports of the registered compatibility worker are bundled, never loaded as classic scripts.
  const TS_WHITELIST = new Set(["src/world-package.ts", "src/rust-kernel/kernel-abi.ts", "src/mod-compat.ts", "src/mod-js-check.ts"]);
  const unregisteredTs = tsFiles.filter((f) => !registeredTs.has(f) && !TS_WHITELIST.has(f));
  if (unregisteredTs.length === 0) ok(`三表守门: 全部 ${tsFiles.length} 个 src/**/*.ts 均已登记构建`);
  else fail(`发现未登记进 scripts/build-ts.cjs 的 TS 文件: ${unregisteredTs.join(", ")}`);

  if (fs.existsSync(path.join(root, ".git"))) {
    const assembledGenerated = [
      "site/engine/app/world-package.js",
      "site/engine/globe/globe-bundle.js",
      "site/engine/app/terrain-analysis.wasm",
      "site/engine/town/town-worker.js",
      "site/engine/town/town-lab.js",
      "site/engine/core/worker.js",
      "site/engine/core/creation.js",
      "site/engine/core/noise.js",
      "site/engine/core/climate.js",
      "site/engine/core/hydro.js",
      "site/engine/core/planet.js",
      "site/engine/core/render.js",
      "site/engine/core/society.js",
      "site/engine/core/history/polity.js",
      "site/engine/app/main.js",
      "site/engine/app/timeline.js",
      "site/engine/app/creation-studio.js",
      "site/engine/app/map.js",
    ];
    const outFiles = [...new Set([
      ...registeredPairs.map((m) => m[2]).filter((o) => !o.startsWith("android/")),
      ...assembledGenerated,
    ])];
    // 使用单次 git check-ignore --stdin 校验，避免 Windows 命令行长度限制
    let ignored = new Set();
    try {
      const stdout = execFileSync("git", ["check-ignore", "--stdin"], {
        cwd: root,
        input: outFiles.join("\n") + "\n",
        encoding: "utf8",
      });
      ignored = new Set(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
    } catch (e) {
      if (e.stdout) {
        ignored = new Set(String(e.stdout).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      }
    }
    const unignored = outFiles.filter((o) => !ignored.has(o));
    if (unignored.length === 0) ok(`三表守门: 全部 ${outFiles.length} 个 site/ 构建/拼装/打包输出均被 .gitignore 覆盖`);
    else fail(`发现未被 .gitignore 覆盖的构建输出 (前 10 个): ${unignored.slice(0, 10).join(", ")}`);

    // 7a2) 已跟踪文件守门：生成产物被强制 add 入库（被忽略规则挡不住已跟踪文件）、
    // 或在 src/ 里直写 JS 而非 TS，都必须拦下——前者会在 CI 全量构建时被源码覆盖静默失效，
    // 后者根本不在 build-ts 清单里、永远不会被构建。名单复用上面的登记表 + 拼装/打包输出，不另维护一份。
    const tracked = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const generatedSet = new Set([
      ...registeredPairs.map((m) => m[2]),
      ...assembledGenerated,
    ]);
    const generatedPrefixes = ["site/engine/core/parts/", "site/engine/core/history/parts/", "site/engine/app/parts/"];
    const trackedGenerated = tracked.filter((f) => generatedSet.has(f) || generatedPrefixes.some((p) => f.startsWith(p)));
    if (trackedGenerated.length === 0) ok(`源守门: 无生成产物被跟踪（共 ${tracked.length} 个已跟踪文件）`);
    else fail(`发现被跟踪的构建生成产物（请 git rm --cached 并改为修改 src/ 源码）: ${trackedGenerated.join(", ")}`);
    const directJs = tracked.filter((f) => /^src\/(?!globe\/).+\.js$/.test(f) && !f.endsWith(".part.js"));
    if (directJs.length === 0) ok("源守门: src/ 下无 JS 直写文件（仅 src/globe 的 ES 模块与 .part.js 骨架除外）");
    else fail(`发现 src/ 下的 JS 直写文件（请改为 .ts 并登记 scripts/build-ts.cjs）: ${directJs.join(", ")}`);

    // 7a3) 类型安全棘轮：显式 any 与 @ts-* 抑制注释按「文件×类别」计数，只许 <= scripts/type-baseline.json。
    // strict 已拦隐式 any；这里拦显式 any 的新增/回升。存量两万余处 params:any 先登记基线，后续按域下调，禁止直接上调基线绕过（见 AGENTS.md §4）。
    const typeSafety = require(path.join(__dirname, "check-type-safety.cjs"));
    const typeBaseline = JSON.parse(fs.readFileSync(path.join(root, "scripts/type-baseline.json"), "utf8"));
    const typeCurrent = typeSafety.scanTree(root, path.join(root, "src"));
    const typeViolations = typeSafety.compareBaseline(typeCurrent, typeBaseline.files || {});
    if (typeViolations.length === 0) {
      const typeTotals = typeSafety.totalsByCategory(typeCurrent);
      const typeSummary = Object.entries(typeTotals).map(([k, v]) => `${k}=${v}`).join(", ");
      ok(`类型棘轮: ${Object.keys(typeCurrent).length} 个文件命中 (${typeSummary || "无命中"})，均不高于基线`);
    } else {
      for (const v of typeViolations.slice(0, 10)) fail(`类型棘轮: ${v}`);
      if (typeViolations.length > 10) fail(`类型棘轮: 另有 ${typeViolations.length - 10} 项超基线未列出`);
    }
  }

  // 7b) Rust pub extern "C" fn 导出 ↔ 真实运行时 TS 绑定对齐守门（排除声明文件 kernel-abi.ts 防止自引用假阳性）
  const rustSrcDir = path.join(root, "src/terrain-analysis/src");
  const rustExports = [];
  for (const ent of fs.readdirSync(rustSrcDir)) {
    if (!ent.endsWith(".rs")) continue;
    const text = fs.readFileSync(path.join(rustSrcDir, ent), "utf8");
    for (const m of text.matchAll(/pub\s+extern\s+"C"\s+fn\s+([a-zA-Z0-9_]+)/g)) {
      rustExports.push({ file: ent, name: m[1] });
    }
  }
  const jsCorpusParts = [];
  for (const tsFile of tsFiles) {
    if (tsFile === "src/rust-kernel/kernel-abi.ts") continue;
    jsCorpusParts.push(fs.readFileSync(path.join(root, tsFile), "utf8"));
  }
  const jsCorpus = jsCorpusParts.join("\n");
  const orphanExports = rustExports.filter(({ name }) => !jsCorpus.includes(name));
  if (rustExports.length > 0 && orphanExports.length === 0) {
    ok(`ABI 守门: 全部 ${rustExports.length} 个 Rust extern "C" 导出均已在运行时 TS 代码中绑定`);
  } else {
    fail(`发现未在运行时 TS 代码中绑定的 Rust 导出: ${orphanExports.map((e) => `${e.file}:${e.name}`).join(", ")}`);
  }
}

// 7c) 交付包和源码共用同一组地理契约。包内只读登记表，绝不执行待校验脚本。
{
  const before = fails.length;
  const modules = ["geology", "ocean", "hydro-regime", "hazards"];
  const ordered = ["hydro.js", ...modules.map(name => name + ".js")];
  for (const [index, name] of ordered.entries()) {
    const pos = workerDeps.indexOf(name);
    if (pos < 0 || pos !== workerDeps.lastIndexOf(name) || (index && pos <= workerDeps.indexOf(ordered[index - 1])))
      fail("7c 地理模块缺失、重复或加载顺序错误: " + name);
  }
  const core = readIf("engine/core/hazards.js");
  const schema = core.match(/schemaVersion\s*:\s*(\d+)/)?.[1];
  const main = readIf("engine/app/main.js");
  const worker = readIf("engine/core/worker.js");
  const snapshot = readIf("engine/core/world-snapshot.js");
  const stamp = worker.match(/RESOURCE_BUILD\s*=\s*["']([^"']+)["']/)?.[1];
  // 两种签名统一由主线程按存档身份生成，推演线程读取与导入回写必须使用同一份签名。
  const earthSignature = main.match(/function earthSignatureFor\([^)]*\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  const worldSignature = main.match(/function snapshotSignatureFor\([^)]*\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  if (schema !== "4" || !earthSignature.includes("&gs=" + schema + ":") || !worldSignature.includes("&gs=" + schema + '"') ||
      !earthSignature.includes("isPersonalEarthSlot(st)") || !earthSignature.includes("Config.encode(st)") ||
      !worker.includes("m.earthSignature") || !worker.includes("m.snapshotSignature") ||
      !worker.includes("EarthCache.save(earthSignature,") || !worker.includes("WorldSnapshot.save(snapshotSignature,") ||
      !/root\[['"]Geo['"]\]\s*=\s*world\.Geo\b/.test(snapshot) ||
      !/root\[['"]geoSchema['"]\]\s*=\s*world\.Geo\.schemaVersion\b/.test(snapshot) ||
      !/world\.geoSchema\s*===\s*4\b/.test(snapshot))
    fail("7c Geo、geoSchema 或普通世界与地球快照签名不一致");

  const table = (source, key) => source.match(new RegExp("\\b" + key + "\\s*=\\s*([^;]+);"))?.[1] || "";
  const shell = readIf("app/site.js");
  const bridge = readIf("app/engine-bridge.js");
  const render = readIf("engine/core/render.js");
  const studio = table(readIf("engine/app/export-studio.js"), "TOPICS");
  const globe = table(main, "globeList");
  for (const key of ["basin", "ocean", "geology", "hazard", "regime"]) {
    const item = new RegExp("\\[\\s*['\"]" + key + "['\"]\\s*,");
    const topic = key === "regime" ? "basin" : key;
    if (key === "regime") {
      for (const [label, source] of [["左栏", shell], ["引擎", main], ["渲染器", render]]) {
        if (!/\bbasinMode\b/.test(source) || !/\bregime\b/.test(source)) fail("7c " + label + " 缺少 A6 双模式");
      }
    } else {
      const group = key === "basin" ? "TOPICS" : key === "ocean" ? "SEASON_MAPS" : "PLATE_MAPS";
      if (!item.test(table(shell, "topicGroups"))) fail("7c 左栏未登记 " + key);
      if (!item.test(table(main, group))) fail("7c 引擎 " + group + " 未登记 " + key);
      if (!new RegExp("\\b" + key + "\\b").test(render)) fail("7c 渲染器未登记 " + key);
    }
    if (!new RegExp("\\b" + (key === "regime" ? "basinMode" : key) + "\\b").test(bridge))
      fail("7c 外壳桥接缺少 " + key);
    if (key === "ocean" ? !/seasonalTopics\(\s*["']ocean["']/.test(studio) : !item.test(studio))
      fail("7c 导出台未登记 " + key);
    if (!new RegExp("\\[\\s*['\"]" + key + "['\"]\\s*,\\s*['\"]" + topic + "['\"]").test(globe))
      fail("7c Globe 未登记 " + key + " → " + topic);
  }

  const columns = {
    geoRockIdx: "Int32Array", geoRockVal: "Uint8Array", geoOreIdx: "Int32Array",
    geoOreKind: "Uint8Array", geoOreGrade: "Uint8Array", geoSpringIdx: "Int32Array",
    geoSpringFlow: "Uint16Array", geoWadiAnchors: "Float32Array", geoWadiMode: "Uint8Array"
  };
  function checkColumns(source, label) {
    const fields = [...source.matchAll(/\b(geo\w+)\s*:\s*(\w+)/g)];
    if (fields.length !== Object.keys(columns).length ||
        new Set(fields.map(m => m[1])).size !== fields.length ||
        fields.some(([, key, type]) => columns[key] !== type))
      fail("7c " + label + " 的 CreationGeoBlock v1 列或构造器非法");
  }
  const creation = readIf("engine/core/creation.js");
  checkColumns(table(creation, "geoColumnsSim"), "creation.js");
  if (!/\bgeoEditMeta\b/.test(creation)) fail("7c 缺少 geoEditMeta");
  if (isDefaultRepoSite) {
    const source = file => fs.readFileSync(path.join(root, file), "utf8");
    for (const mod of modules) {
      if (registeredPairs.filter(m => m[1] === "src/sim/" + mod + ".ts" && m[2] === "site/engine/core/" + mod + ".js").length !== 1)
        fail("7c 地理模块构建路径不一致: " + mod);
    }
    const types = source("src/sim/geo-types.d.ts");
    checkColumns(types.match(/interface\s+CreationGeoBlock\s*\{([\s\S]*?)\n\}/)?.[1] || "", "geo-types.d.ts");
    checkColumns(table(source("src/sim/parts/creation/01-body.ts"), "geoColumnsSim"), "创作底稿源码");
    const rootType = source("src/sim/world-snapshot.ts").match(/interface SnapshotRoot\s*\{([\s\S]*?)\n\}/)?.[1] || "";
    if (!/\bGeo\??:\s*GeoWorldData/.test(rootType) || !/\bgeoSchema\??:/.test(rootType))
      fail("7c world-snapshot.ts 未声明 Geo 和 geoSchema");
    for (const [label, text, key] of [
      ["瓦片", source("src/ui/tile-store.ts"), "TILE_REV"],
      ["城图", readIf("engine/town/town-view.js"), "BUILD"],
      ["城图构建", source("scripts/build-town-worker.cjs"), "TOWN_STAMP"]
    ]) {
      if (!stamp || !new RegExp("\\b" + key + "\\s*=\\s*['\"]" + stamp + "['\"]").test(text))
        fail("7c " + label + " 与地理资源批次不同步");
    }
  }
  if (before === fails.length) ok("7c 地理模块、四端专题、Geo 快照与 CreationGeoBlock v1 同步 (schema=" + schema + ")");
}

if (!skipSourceGates) try {
  const expected = require("./mod-catalog.cjs").buildCatalog(siteDir);
  const actual = JSON.parse(readIf("mod-catalog.json") || "null");
  if (!require("node:util").isDeepStrictEqual(actual, JSON.parse(JSON.stringify(expected)))) fail("模组目录与发布资源不一致，请重建");
  else ok("模组目录与发布资源一致");
} catch (error) {
  fail(`模组目录无法验证：${error.message}`);
}
if (fails.length > 0) {
  console.error(`verify-package: ${fails.length} 项失败`);
  process.exit(1);
}
console.log("verify-package: PASS");
