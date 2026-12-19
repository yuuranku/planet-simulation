"use strict";
// 打包脚本回归测试：验证 payload-info、write-manifest 与 verify-package 正常通过及篡改拦截。
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const { readVersion, versionBuild, versionCode, computePayloadInfo } = require("../scripts/payload-info.cjs");

function makeMinimalSite(dir, version) {
    const write = (rel, content) => {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, content, "utf8");
    };
    for (const name of ["mods.html", "__mods/sw.js", "app/mod-layer.js", "app/mod-launch.js", "app/mod-runtime.js", "app/mod-launch.css"]) write(name, "// stub");
    const stamp = "1705-fix7";
    const townStamp = "1705-town6";
    write("index.html", `<title>星球推演 ${version}</title>`);
    write("engine/index.html", [
        `<title>星球推演 ${version}</title>`,
        `<script src="app/config.js?build=${stamp}"></script>`,
        `<script src="app/main.js?build=${stamp}"></script>`,
        `<script src="app/terrain-analysis.js?build=${stamp}"></script>`,
        `<script src="app/creation-studio.js?build=${stamp}"></script>`,
        `<script src="app/export-studio.js?build=${stamp}"></script>`,
        `<script src="app/map-import.js?build=${stamp}"></script>`,
        `<script src="app/assets/png-decoder-libs.js?build=${stamp}"></script>`,
        `<script src="app/png-decoder.js?build=${stamp}"></script>`,
        `<script src="core/noise.js?build=${stamp}"></script>`,
        `<script src="town/institution-art.js?build=${townStamp}"></script>`,
        `<script src="town/town-view.js?build=${townStamp}"></script>`,
    ].join("\n"));
    write("engine/globe/globe.html", `<script type="module" src="globe-bundle.js?build=1705-globe5"></script>`);
    write("engine/globe/globe-bundle.js", "export {};");
    write("engine/town/lab.html", `<script src="institution-placement.js?build=${townStamp}"></script><script src="institution-grounds.js?build=${townStamp}"></script><script src="institution-art.js?build=${townStamp}"></script><script src="bridge-water.js?build=${townStamp}"></script><script src="town-lab.js?build=${townStamp}"></script>`);
    write("engine/town/town-lab.js", "// ok");
    write("engine/citygen/index.html", `<script src="assets/city-map.js?build=${stamp}"></script><script src="app.js?v=${stamp}"></script>`);
    write("engine/citygen/app.js", "// ok");
    write("engine/citygen/assets/city-map.js", `new Worker(new URL('assets/city-worker.js?build=${stamp}', document.baseURI));`);
    write("engine/citygen/assets/city-worker.js", "// ok");
    write("engine/app/config.js", "// ok");
    write("engine/app/main.js", `new Worker('core/worker.js?build=${stamp}');`);
    write("engine/app/world-package.js", "// ok");
    write("engine/app/terrain-analysis.js", `var workerUrl = new URL("creation-analysis-worker.js", scriptUrl); wasmUrl.search = workerUrl.search = scriptUrl.search;`);
    write("engine/app/terrain-analysis.wasm", "wasm-stub");
    write("engine/data/earth/earth.planet.zip", "earth-stub");
    write("engine/app/creation-studio.js", `new Worker('app/creation-coast-worker.js?build=${stamp}'); new Worker('app/creation-save-worker.js?build=${stamp}');`);
    write("engine/app/creation-coast-worker.js", `new URL('terrain-analysis.wasm?build=${stamp}', self.location.href);`);
    write("engine/app/creation-save-worker.js", "// ok");
    write("engine/app/creation-analysis-worker.js", "// ok");
    write("engine/app/export-studio.js", `new Worker('app/export-worker.js?build=${stamp}');`);
    write("engine/app/export-worker.js", "// ok");
    write("engine/app/map-import.js", `new Worker('app/image-import-worker.js?build=${stamp}');`);
    write("engine/app/image-import-worker.js", `importScripts('assets/png-decoder-libs.js?build=${stamp}', 'png-decoder.js?build=${stamp}');`);
    write("engine/app/assets/png-decoder-libs.js", "// ok");
    write("engine/app/png-decoder.js", "// ok");
    write("engine/core/noise.js", "// ok");
    write("engine/core/deep-atlas.js", "// ok");
    write("engine/core/history/polity.js", "// ok");
    write("engine/core/worker.js", `const RESOURCE_BUILD = "${stamp}"; importScripts(...['noise.js'].map(s => s)); importScripts('deep-atlas.js?build='+RESOURCE_BUILD);`);
    write("engine/town/town-view.js", `var BUILD = "${townStamp}";`);
    write("engine/town/town-worker.js", `importScripts("institution-placement.js?build=${townStamp}", "institution-grounds.js?build=${townStamp}", "bridge-water.js?build=${townStamp}");\nimportScripts("site.js?build=${townStamp}", "skeleton.js?build=${townStamp}", "landform.js?build=${townStamp}", "graph.js?build=${townStamp}", "worker-entry.js?build=${townStamp}");`);
    write("engine/town/institution-placement.js", "// ok");
    write("engine/town/institution-grounds.js", "// ok");
    write("engine/town/institution-art.js", "// ok");
    write("engine/town/bridge-water.js", "// ok");
    write("engine/town/site.js", `new URL('../app/terrain-analysis.wasm?build=${stamp}', self.location.href);`);
    write("engine/town/skeleton.js", "// ok");
    write("engine/town/landform.js", "// ok");
    write("engine/town/graph.js", "// ok");
    write("engine/town/worker-entry.js", "// ok");
    // 放入编译期分段碎片目录，确认 payload-info 自动排除它们
    write("engine/app/parts/main/01-body.js", "// fragment");
    write("engine/town/lab/lab.js", "// fragment");
    const files = require("../scripts/mod-catalog.cjs").catalogFiles(dir);
    write("mod-catalog.json", JSON.stringify({game:version,files}));
}

function runVerify(args) {
    return spawnSync(process.execPath, [path.join(root, "scripts/verify-package.cjs"), ...args], {
        cwd: root,
        encoding: "utf8",
    });
}

test("payload-info: versionBuild 与 versionCode 派生正确", () => {
    assert.equal(versionBuild("1.7.11"), "1711");
    assert.equal(versionCode("1.7.11"), 1071100);
    assert.equal(versionBuild("1.7.10"), "1710");
    assert.equal(versionCode("1.7.10"), 1071000);
    assert.equal(versionBuild("1.7.0.5"), "1705");
    assert.equal(versionCode("1.7.0.5"), 1070005);
    assert.equal(versionCode("1.7.0"), 1070000);
});

test("write-manifest + verify-package: 正常通过、篡改哈希/非法 os/漏抬戳均能拦截", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "planet-pkg-test-"));
    try {
        const version = readVersion(root);
        const siteDir = path.join(tmp, "site");
        const manifestPath = path.join(tmp, "manifest.json");
        makeMinimalSite(siteDir, version);

        const wres = spawnSync(process.execPath, [
            path.join(root, "scripts/write-manifest.cjs"),
            "--channel", "desktop-zip",
            "--os", "macos",
            "--arch", "arm64",
            "--site", siteDir,
            "--out", manifestPath,
        ], { cwd: root, encoding: "utf8" });
        assert.equal(wres.status, 0, wres.stderr || wres.stdout);

        // 1) 正常应 PASS
        const okRes = runVerify(["--site", siteDir, "--manifest", manifestPath]);
        assert.equal(okRes.status, 0, okRes.stdout + okRes.stderr);

        // 2) 篡改任意文件内容后 manifest 哈希必须失败
        fs.appendFileSync(path.join(siteDir, "engine/core/noise.js"), "\n// tampered");
        const hashBad = runVerify(["--site", siteDir, "--manifest", manifestPath]);
        assert.notEqual(hashBad.status, 0, "篡改文件后 verify-package 必须报错");
        assert.match(hashBad.stdout, /payloadSha256/);

        // 恢复文件并重写 manifest
        fs.writeFileSync(path.join(siteDir, "engine/core/noise.js"), "// ok", "utf8");
        const info = computePayloadInfo(siteDir);
        const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        m.payloadSha256 = info.payloadSha256;

        // 3) 非法 os="darwin" 必须被枚举拦截
        m.os = "darwin";
        fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2), "utf8");
        const osBad = runVerify(["--site", siteDir, "--manifest", manifestPath]);
        assert.notEqual(osBad.status, 0, "manifest os=darwin 必须被拦截");
        assert.match(osBad.stdout, /os 不在枚举内/);

        // 4) 共用文件戳不同步必须被自动交集守门拦截
        m.os = "macos";
        fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2), "utf8");
        const idxPath = path.join(siteDir, "engine/index.html");
        const origIdx = fs.readFileSync(idxPath, "utf8");
        fs.writeFileSync(idxPath, origIdx.replace('core/noise.js?build=1705-fix7', 'core/noise.js?build=1703r1'), "utf8");
        const stampBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(stampBad.status, 0, "共用文件戳与 RESOURCE_BUILD 不一致必须被拦截");
        assert.match(stampBad.stdout, /core\/noise\.js/);

        // 5) 已转 TS 的 4 个城图模块漏抬戳必须被拦截（Bug #2 / #3）
        fs.writeFileSync(idxPath, origIdx.replace('town/institution-art.js?build=1705-town6', 'town/institution-art.js?build=1703r1'), "utf8");
        const artBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(artBad.status, 0, "institution-art.js 漏抬戳必须被拦截");
        assert.match(artBad.stdout, /institution-art\.js/);
        fs.writeFileSync(idxPath, origIdx, "utf8");

        const twPath = path.join(siteDir, "engine/town/town-worker.js");
        const origTw = fs.readFileSync(twPath, "utf8");
        fs.writeFileSync(twPath, origTw.replace('institution-placement.js?build=1705-town6', 'institution-placement.js?build=1703r1'), "utf8");
        const placeBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(placeBad.status, 0, "institution-placement.js 漏抬戳必须被拦截");
        assert.match(placeBad.stdout, /institution-placement\.js/);
        fs.writeFileSync(twPath, origTw, "utf8");
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
