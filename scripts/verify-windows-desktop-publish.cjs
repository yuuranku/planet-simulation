"use strict";
// Windows WebView2 实验渠道发布目录校验（不使用 play：发布目录与统一 payload 对齐）。
// 用法: node scripts/verify-windows-desktop-publish.cjs <发布目录> [--json]
// 校验：可执行文件/运行库/许可、manifest 字段、site 资源与统一 payload 哈希、无测试/用户数据夹带。
const fs = require("node:fs");
const path = require("node:path");
const { readVersion, versionBuild, computePayloadInfo, listPayloadFiles, isPayloadExcluded } = require("./payload-info.cjs");

const root = path.resolve(__dirname, "..");
const CHANNEL = "webview2-lab";
const EXPECTED_RUNTIME_FILES = [
    "PlanetSimulation.exe",
    "PlanetSimulation.dll",
    "WebView2Loader.dll",
    "LICENSE",
    "NOTICE.md",
    "licenses/Microsoft.Web.WebView2-LICENSE.txt",
    "manifest.json",
    "site/manifest.json",
];
const REQUIRED_SITE_FILES = [
    "index.html",
    "engine/index.html",
    "engine/core/worker.js",
    "engine/core/history/polity.js",
    "engine/globe/globe-bundle.js",
    "engine/app/world-package.js",
    "engine/app/terrain-analysis.wasm",
    "engine/data/earth/earth.planet.zip",
    "engine/licenses",
];
const FORBIDDEN_FILE_PATTERNS = [
    /(^|[\\/])DesktopChecks(\.|$)/i,
    /(^|[\\/])CheckDialogs(\.|$)/i,
    /(^|[\\/])checks\.js$/i,
    /(^|[\\/])desktop-tests([\\/]|$)/i,
    /\.log$/i,
    /desktop-window\.json$/i,
    /(^|[\\/])EBWebView([\\/]|$)/i,
    /(^|[\\/])window\.json$/i,
];

function walk(dir, rel = "", out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const childRel = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path.join(dir, entry.name), childRel, out);
        else if (entry.isFile()) out.push(childRel);
    }
    return out;
}

function verifyWindowsDesktopPublish(publishDir, options = {}) {
    const problems = [];
    const ok = [];
    const dir = path.resolve(publishDir);
    const fail = (m) => problems.push(m);
    if (!fs.existsSync(dir)) return { ok: false, problems: [`发布目录不存在: ${dir}`], okLines: [] };

    const files = walk(dir);
    for (const rel of EXPECTED_RUNTIME_FILES) {
        const p = path.join(dir, rel);
        if (!fs.existsSync(p) || fs.statSync(p).size === 0) fail(`缺少或为空: ${rel}`);
        else ok.push(`存在且非空: ${rel}`);
    }
    for (const rel of REQUIRED_SITE_FILES) {
        const p = path.join(dir, "site", rel);
        if (!fs.existsSync(p)) fail(`缺少站点资源: site/${rel}`);
        else if (fs.statSync(p).isFile() && fs.statSync(p).size === 0) fail(`站点资源为空: site/${rel}`);
    }
    for (const rel of files) {
        if (FORBIDDEN_FILE_PATTERNS.some((re) => re.test(rel))) fail(`发布目录夹带禁止项: ${rel}`);
    }
    if (files.some((rel) => rel === "site/manifest.json")) ok.push("site/manifest.json 存在");

    const siteDir = path.join(dir, "site");
    if (fs.existsSync(siteDir)) {
        const payload = computePayloadInfo(siteDir);
        let manifest = null;
        try {
            manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
        } catch (e) {
            fail(`manifest.json 无法解析: ${e.message}`);
        }
        if (manifest) {
            const version = readVersion(root);
            if (manifest.specVersion !== 1) fail(`manifest specVersion 应为 1，实际 ${manifest.specVersion}`);
            if (manifest.app !== "planet-simulation") fail(`manifest app 应为 planet-simulation，实际 ${manifest.app}`);
            if (manifest.channel !== CHANNEL) fail(`manifest channel 应为 ${CHANNEL}，实际 ${manifest.channel}`);
            if (manifest.os !== "windows") fail(`manifest os 应为 windows，实际 ${manifest.os}`);
            if (manifest.arch !== "amd64") fail(`manifest arch 应为 amd64，实际 ${manifest.arch}`);
            if (manifest.entry !== "index.html") fail(`manifest entry 应为 index.html，实际 ${manifest.entry}`);
            if (manifest.version !== version) fail(`manifest version ${manifest.version} != 唯一版本来源 ${version}`);
            if (manifest.build !== versionBuild(version)) fail(`manifest build ${manifest.build} != ${versionBuild(version)}`);
            if (manifest.payloadFiles !== payload.payloadFiles) fail(`manifest payloadFiles ${manifest.payloadFiles} != 实际 ${payload.payloadFiles}`);
            if (manifest.payloadSha256 !== payload.payloadSha256) fail("manifest payloadSha256 与发布目录 site/ 实际哈希不一致");
            else ok.push(`payload 一致: ${payload.payloadFiles} 个文件 sha256=${payload.payloadSha256.slice(0, 16)}…`);
            const siteManifestPath = path.join(siteDir, "manifest.json");
            if (fs.existsSync(siteManifestPath)) {
                try {
                    const siteManifest = JSON.parse(fs.readFileSync(siteManifestPath, "utf8"));
                    if (JSON.stringify(siteManifest) !== JSON.stringify(manifest)) fail("site/manifest.json 与根 manifest.json 不一致");
                    else ok.push("site/manifest.json 与根 manifest.json 内容一致");
                } catch (e) {
                    fail(`site/manifest.json 无法解析: ${e.message}`);
                }
            }
        }
        const listed = listPayloadFiles(siteDir).sort();
        if (listed.length !== payload.payloadFiles) fail(`payload 清单数量不一致: ${listed.length} vs ${payload.payloadFiles}`);
        if (!listed.includes("engine/app/terrain-analysis.wasm") || fs.statSync(path.join(siteDir, "engine/app/terrain-analysis.wasm")).size <= 0) {
            fail("terrain-analysis.wasm 缺失或为空");
        } else ok.push("WASM 产物存在且非空");
        // listed 已按同一规则跳过排除项，不能再用它查碎片；直接扫发布树，凡被统一规则排除又不是根部包 manifest 的条目都算泄漏。
        const siteFiles = walk(siteDir);
        const excludedLeaks = siteFiles
            .map((rel) => rel.replace(/\\/g, "/"))
            .filter((rel) => isPayloadExcluded(rel) && rel !== "manifest.json")
            .sort();
        if (excludedLeaks.length) fail(`发布目录含被统一 payload 规则排除的编译碎片: ${excludedLeaks.slice(0, 8).join(", ")}`);
        else ok.push("site 实际树无被排除的编译碎片（engine/app/parts、engine/core/parts、engine/core/history/parts、engine/town/lab）");
        const actualPayload = siteFiles.filter((rel) => !isPayloadExcluded(rel)).sort();
        if (JSON.stringify(actualPayload) !== JSON.stringify(listed)) fail("site 实际 payload 文件集合与统一清单不一致");
        else ok.push(`site 实际 payload 文件 ${actualPayload.length} 个，与统一清单一致（除 manifest 外无未计入文件）`);
        const emptyFiles = actualPayload.filter((rel) => fs.statSync(path.join(siteDir, rel)).size === 0);
        if (emptyFiles.length) fail(`site 含空文件: ${emptyFiles.slice(0, 5).join(", ")}`);
    }

    const result = { ok: problems.length === 0, problems, okLines: ok, manifest: null };
    if (!options.quiet) {
        for (const line of ok) console.log(`  ok: ${line}`);
        for (const line of problems) console.error(`  FAIL: ${line}`);
    }
    return result;
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const dir = args.find((a) => !a.startsWith("--"));
    if (!dir) {
        console.error("用法: node scripts/verify-windows-desktop-publish.cjs <发布目录>");
        process.exit(1);
    }
    console.log(`verify-windows-desktop-publish: ${path.relative(root, path.resolve(dir)) || "."}`);
    const r = verifyWindowsDesktopPublish(dir);
    if (!r.ok) {
        console.error(`verify-windows-desktop-publish: ${r.problems.length} 项失败`);
        process.exit(1);
    }
    console.log("verify-windows-desktop-publish: PASS");
}

module.exports = { verifyWindowsDesktopPublish, EXPECTED_RUNTIME_FILES, REQUIRED_SITE_FILES, FORBIDDEN_FILE_PATTERNS };
