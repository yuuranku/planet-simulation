"use strict";
// 统一包校验（docs/packaging.md §9 第 4 项），本地与 CI 共用同一脚本。
// 用法: node scripts/verify-package.cjs [--site <目录, 默认 site>] [--manifest <路径>]
// 检查: 关键文件齐全非空、版本号四处一致（config / server.py / android / 页面标题）、
//       index.html 引用的带戳脚本存在、worker importScripts 依赖存在、
//       manifest 字段与 payload 哈希一致。
const fs = require("node:fs");
const path = require("node:path");
const { readVersion, versionBuild, versionCode, computePayloadInfo } = require("./payload-info.cjs");

const root = path.resolve(__dirname, "..");
function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const siteDir = path.resolve(root, arg("--site", "site"));
const manifestPath = arg("--manifest");

const fails = [];
const ok = (msg) => console.log(`  ok: ${msg}`);
const fail = (msg) => { fails.push(msg); console.log(`  FAIL: ${msg}`); };

console.log(`verify-package: site=${path.relative(root, siteDir) || "."}`);

// 1. 关键文件
const KEY_FILES = [
  "index.html",
  "engine/index.html",
  "engine/core/worker.js",
  "engine/core/history/polity.js",
  "engine/globe/globe-bundle.js",
  "engine/app/world-package.js",
  "engine/app/terrain-analysis.wasm",
];
for (const rel of KEY_FILES) {
  const p = path.join(siteDir, rel);
  if (fs.existsSync(p) && fs.statSync(p).size > 0) ok(`${rel} 存在且非空`);
  else fail(`${rel} 缺失或为空`);
}

// 2. 版本单一来源一致性
const version = readVersion(root);
const expectBuild = versionBuild(version);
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

const engineIndex = path.join(siteDir, "engine/index.html");
if (fs.existsSync(engineIndex)) {
  const html = fs.readFileSync(engineIndex, "utf8");
  if (html.includes(`<title>星球推演 ${version}</title>`)) ok(`engine/index.html 标题版本 ${version}`);
  else fail(`engine/index.html 标题与版本不一致`);

  // 3. index.html 中带戳引用的文件必须存在
  const engineDir = path.dirname(engineIndex);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|wasm))[^"]*"/g)].map((m) => m[1]);
  let checked = 0;
  for (const ref of refs) {
    if (/^(https?:|data:)/.test(ref)) continue;
    const target = path.resolve(engineDir, ref);
    checked++;
    if (!fs.existsSync(target)) fail(`index.html 引用缺失: ${ref}`);
  }
  if (checked > 0) ok(`index.html 引用的 ${checked} 个文件均存在`);
}

// 4. worker importScripts 依赖存在（按 worker.js 所在目录解析）
const workerPath = path.join(siteDir, "engine/core/worker.js");
if (fs.existsSync(workerPath)) {
  const src = fs.readFileSync(workerPath, "utf8");
  const seg = src.match(/importScripts\(\.\.\.\[([\s\S]*?)\]\.map/);
  if (seg) {
    const deps = [...seg[1].matchAll(/['"]([^'"]+\.js)['"]/g)].map((m) => m[1]);
    const coreDir = path.dirname(workerPath);
    let missing = 0;
    for (const dep of deps) {
      if (!fs.existsSync(path.resolve(coreDir, dep))) { fail(`worker 依赖缺失: ${dep}`); missing++; }
    }
    if (missing === 0) ok(`worker importScripts 的 ${deps.length} 个依赖均存在`);
  } else {
    fail("worker.js 中未找到 importScripts 清单段");
  }
}

// 5. manifest（如提供）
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
    if (m.entry === "index.html" && m.channel && m.os && m.arch) ok(`manifest channel/os/arch/entry 齐全 (${m.channel} ${m.os}/${m.arch})`);
    else fail("manifest channel/os/arch/entry 不完整");
    const info = computePayloadInfo(siteDir);
    if (m.payloadFiles === info.payloadFiles) ok(`manifest payloadFiles=${info.payloadFiles}`);
    else fail(`manifest payloadFiles 不一致 (${m.payloadFiles} != ${info.payloadFiles})`);
    if (m.payloadSha256 === info.payloadSha256) ok("manifest payloadSha256 一致");
    else fail("manifest payloadSha256 与当前 payload 不一致");
  }
}

// 同批缓存戳同步：config/main（index.html 引用）与 worker 入口（main.js 内创建）出现新旧混搭时，
// 新 main 调旧 config 的新函数（如 tileKey）会在 setData 前中断。历史先例已两次踩坑，
// 故强制三处同批：任一处漏抬戳都会在这里失败。内容哈希全自动戳留待后续统一改造。
{
  const stampOf = (html, file) => {
    const m = html.match(new RegExp(file.replace('.', '\\.') + '\\?build=([^"\']+)'));
    return m ? m[1] : null;
  };
  const html0 = fs.existsSync(path.join(siteDir, 'engine/index.html'))
    ? fs.readFileSync(path.join(siteDir, 'engine/index.html'), 'utf8') : '';
  const cfgStamp = stampOf(html0, 'config.js');
  const mainStamp = stampOf(html0, 'main.js');
  const mainSrc = fs.existsSync(path.join(siteDir, 'engine/app/main.js'))
    ? fs.readFileSync(path.join(siteDir, 'engine/app/main.js'), 'utf8') : '';
  const workerStampM = mainSrc.match(/core\/worker\.js\?build=([^'"]+)/);
  const workerStamp = workerStampM ? workerStampM[1] : null;
  if (cfgStamp && mainStamp && workerStamp && cfgStamp === mainStamp && mainStamp === workerStamp)
    ok(`同批缓存戳同步 (${cfgStamp}: config/main/worker)`);
  else
    fail(`缓存戳未同步: config=${cfgStamp} main=${mainStamp} worker=${workerStamp}（三处必须同批抬戳）`);
}

// 本轮新增戳同步面（同一文件被多入口以不同戳加载时，一处漏抬就会新旧混跑）：
// 1) 城市场景：index 的 town-view.js 戳必须与 town-view 内 town-worker 的 BUILD 一致；
// 2) creation-coast-worker 入口戳不得与上游 1.7.0.5 的 plain '1705' 碰撞；
// 3) 页面与 Worker 共用同一文件的戳必须与 worker 的 RESOURCE_BUILD 一致（历史文件层级戳已取消统一走 RESOURCE_BUILD）。
{
  const readIf = (rel) => {
    const fp = path.join(siteDir, rel);
    return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
  };
  const htmlAll = readIf('engine/index.html');
  const stampInHtml = (rel) => {
    const m = htmlAll.match(new RegExp('src="' + rel.replace(/\//g, '\\/').replace(/\./g, '\\.') + '\\?build=([^"]+)"'));
    return m ? m[1] : null;
  };
  const townView = readIf('engine/town/town-view.js');
  const townBuildM = townView.match(/var BUILD = "([^"]+)"/);
  const townStamp = stampInHtml('town/town-view.js');
  if (townBuildM && townStamp && townBuildM[1] === townStamp) ok(`town-worker 入口戳同步 (${townStamp})`);
  else fail(`town-worker 入口戳不同步: town-view.js 脚本戳=${townStamp} BUILD=${townBuildM ? townBuildM[1] : '未找到'}`);

  const studio = readIf('engine/app/creation-studio.js');
  const coastM = studio.match(/creation-coast-worker\.js\?build=([^'"]+)/);
  if (coastM && coastM[1] !== '1705') ok(`creation-coast-worker 戳独立 (${coastM[1]})`);
  else fail(`creation-coast-worker 戳与上游 1705 碰撞或缺失: ${coastM ? coastM[1] : '未找到'}`);

  // creation-studio.js 内容已改（内部 coast worker 戳为 1705-coast1），页面戳必须脱离上游 1705，
  // 否则强缓存用户永远拿不到新编辑器与 coast worker 修复（与上条同类事故）。
  const studioStamp = stampInHtml('app/creation-studio.js');
  if (studioStamp && studioStamp !== '1705') ok(`creation-studio.js 戳已脱离上游 1705 (${studioStamp})`);
  else fail(`creation-studio.js 戳仍与上游 1705 碰撞或缺失: ${studioStamp}`);

  // png-decoder 已拆为 libs + 自有段两文件，两条戳必须同步且脱离上游自包含单文件的 1703r1，
  // 否则新 decoder 可能配到旧/缺失 libs 而初始化即失败。
  const pngLibsStamp = stampInHtml('app/assets/png-decoder-libs.js');
  const pngDecStamp = stampInHtml('app/png-decoder.js');
  if (pngLibsStamp && pngLibsStamp === pngDecStamp && pngDecStamp !== '1703r1') ok(`png-decoder 双文件戳同步 (${pngDecStamp})`);
  else fail(`png-decoder 戳不同步或仍为上游 1703r1: libs=${pngLibsStamp} decoder=${pngDecStamp}`);

  const workerSrc = readIf('engine/core/worker.js');
  const rbM = workerSrc.match(/RESOURCE_BUILD = "([^"]+)"/);
  const rb = rbM ? rbM[1] : null;
  // 自动计算交集（旧硬编码名单漏了 render.js 等共用文件、还误填了 worker 里没有的 ruler-life.js）：
  // worker 以 RESOURCE_BUILD 加载的模块 ∩ 页面 index 带戳脚本，专戳三件套除外，其余页面戳必须 == RESOURCE_BUILD。
  const specials = new Set(['core/creation.js', 'core/city-input.js', 'core/society.js']);
  const workerListSrc = (workerSrc.match(/importScripts\(\.\.\.\[([\s\S]*?)\]\.map\(/) || [])[1] || '';
  const workerFiles = new Set([...workerListSrc.matchAll(/["']([^"']+\.js)["']/g)].map(m => m[1].startsWith('../') ? m[1].slice(3) : 'core/' + m[1]));
  const indexStamps = new Map([...htmlAll.matchAll(/src="([^"?]+)\?build=([^"]+)"/g)].map(m => [m[1], m[2]]));
  if (rb) {
    const shared = [...workerFiles].filter(f => !specials.has(f) && indexStamps.has(f));
    const bad = shared.filter(f => indexStamps.get(f) !== rb);
    if (bad.length === 0) ok(`共用文件戳与 worker RESOURCE_BUILD 一致 (${rb}，自动交集 ${shared.length} 个)`);
    else fail(`共用文件戳与 RESOURCE_BUILD(${rb}) 不一致: ${bad.map(f => `${f}=${indexStamps.get(f)}`).join(', ')}`);
  } else {
    fail('worker.js 中未找到 RESOURCE_BUILD');
  }

  // town-worker 头部清单里内容已改的 site.js/skeleton.js 戳必须与入口 BUILD 同批。
  const townWorker = readIf('engine/town/town-worker.js');
  for (const mod of ['site.js', 'skeleton.js']) {
    const m = townWorker.match(new RegExp(`"${mod.replace('.', '\\.')}\\?build=([^"]+)"`));
    if (m && townBuildM && m[1] === townBuildM[1]) ok(`town-worker 头部 ${mod} 戳与 BUILD 同步 (${m[1]})`);
    else fail(`town-worker 头部 ${mod} 戳不同步: ${m ? m[1] : '未找到'} vs BUILD=${townBuildM ? townBuildM[1] : '未找到'}`);
  }
}

if (fails.length > 0) {
  console.error(`verify-package: ${fails.length} 项失败`);
  process.exit(1);
}
console.log("verify-package: PASS");
