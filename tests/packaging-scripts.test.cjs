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
    for(const script of ["__mods/sw.js","app/mod-navigation.js","app/mod-runtime.js","engine/core/mod-archive.js","engine/core/mod-manifest.js","engine/core/mod-overlay.js","engine/core/mod-compat-worker.js","engine/app/mod-library.js","engine/app/mod-launch.js","engine/app/mod-manager.js"]) write(script, "// ok");
    const stamp = "1705-fix7";
    const townStamp = stamp;
    const head = '<!doctype html><html lang="zh-CN"><head>';
    const entry = `<script src="entry-init.js?v=${stamp}"></script>`;
    write("entry-init.js", "// ok");
    write("engine/entry-init.js", "// ok");
    write("app/globe-shell.js", "// ok");
    write("index.html", head + `<title>星球推演 ${version}</title>` + entry);
    write("engine/index.html", [
        head + `<title>星球推演 ${version}</title>` + entry,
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
    write("engine/globe/globe.html", head + `<script src="../../app/globe-shell.js?v=${stamp}"></script><script type="module" src="globe-bundle.js?build=${stamp}"></script>`);
    write("engine/globe/globe-bundle.js", "export {};");
    write("engine/town/lab.html", `<script src="institution-placement.js?build=${townStamp}"></script><script src="institution-grounds.js?build=${townStamp}"></script><script src="institution-art.js?build=${townStamp}"></script><script src="bridge-water.js?build=${townStamp}"></script><script src="town-lab.js?build=${townStamp}"></script>`);
    write("engine/town/town-lab.js", "// ok");
    write("engine/citygen/index.html", `<script src="assets/city-map.js?build=${stamp}"></script><script src="app.js?v=${stamp}"></script>`);
    write("engine/citygen/app.js", "// ok");
    write("engine/citygen/assets/city-map.js", `new Worker(new URL('assets/city-worker.js?build=${stamp}', document.baseURI));`);
    write("engine/citygen/assets/city-worker.js", "'use strict'; // ok");
    write("engine/app/config.js", "// ok");
    const geoTopics = 'const topicGroups = [["basin","流域"],["ocean","海洋"],["geology","岩性"],["hazard","灾害"]]; const basinMode = "regime";';
    for (const entry of ["app/site.js", "app/engine-bridge.js", "engine/core/render.js"]) write(entry, geoTopics);
    write("engine/app/main.js", `
        const TOPICS = {geo:[["basin","流域"]]}, SEASON_MAPS = [["ocean","海洋"]];
        const PLATE_MAPS = [["geology","岩性"],["hazard","灾害"]];
        const globeList = [["regime","basin"],["basin","basin"],["ocean","ocean"],["geology","geology"],["hazard","hazard"]];
        const basinMode = "regime";
function earthSignatureFor(st, cfg, identity) {
    const owner = Config.isPersonalEarthSlot(st) ? "earth-personal" : Config.encode(st);
    return owner + "|gv=" + cfg.geoV + "&gs=4:" + identity;
}
function snapshotSignatureFor(st, cfg) {
    return Config.encode(st) + "|gv=" + cfg.geoV + "&gs=4";
}
        new Worker('core/worker.js?build=${stamp}');`);
    write("engine/app/world-package.js", "// ok");
    write("engine/app/terrain-analysis.js", `var workerUrl = new URL("creation-analysis-worker.js", scriptUrl); wasmUrl.search = workerUrl.search = scriptUrl.search;`);
    write("engine/app/terrain-analysis.wasm", "wasm-stub");
    write("engine/data/earth/earth.planet.zip", "earth-stub");
    write("engine/app/creation-studio.js", `new Worker('app/creation-coast-worker.js?build=${stamp}'); new Worker('app/creation-save-worker.js?build=${stamp}');`);
    write("engine/app/creation-coast-worker.js", `new URL('terrain-analysis.wasm?build=${stamp}', self.location.href);`);
    write("engine/app/creation-save-worker.js", "// ok");
    write("engine/app/creation-analysis-worker.js", "// ok");
    write("engine/app/export-studio.js", `const TOPICS = [["basin","流域"],["regime","节律"],...seasonalTopics("ocean","海洋"),["geology","岩性"],["hazard","灾害"]]; new Worker('app/export-worker.js?build=${stamp}');`);
    write("engine/app/export-worker.js", "'use strict'; // ok");
    write("engine/app/map-import.js", `new Worker('app/image-import-worker.js?build=${stamp}');`);
    write("engine/app/image-import-worker.js", `importScripts('assets/png-decoder-libs.js?build=${stamp}', 'png-decoder.js?build=${stamp}');`);
    write("engine/app/assets/png-decoder-libs.js", "// ok");
    write("engine/app/png-decoder.js", "// ok");
    write("engine/core/noise.js", "// ok");
    write("engine/core/deep-atlas.js", "// ok");
    write("engine/core/history/polity.js", "// ok");
    for (const module of ["hydro", "geology", "ocean", "hydro-regime"]) write("engine/core/" + module + ".js", "// ok");
    write("engine/core/hazards.js", "const Geo = {schemaVersion: 4};");
    write("engine/core/world-snapshot.js", 'root["Geo"] = world.Geo; root["geoSchema"] = world.Geo.schemaVersion; world.geoSchema === 4;');
    write("engine/core/creation.js", `const geoEditMeta = {version: 1};
        const geoColumnsSim = {
            geoRockIdx: Int32Array, geoRockVal: Uint8Array, geoOreIdx: Int32Array, geoOreKind: Uint8Array,
            geoOreGrade: Uint8Array, geoSpringIdx: Int32Array, geoSpringFlow: Uint16Array,
            geoWadiAnchors: Float32Array, geoWadiMode: Uint8Array
        };`);
    write("engine/core/worker.js", `/* world */ (function(){ "use strict"; const RESOURCE_BUILD = "${stamp}"; function store(m, world) {
            const { earthSignature, snapshotSignature } = m;
            if (m.earthSignature) EarthCache.save(earthSignature, world);
            if (m.snapshotSignature) WorldSnapshot.save(snapshotSignature, world);
        }
        importScripts(...['noise.js', 'hydro.js', 'geology.js', 'ocean.js', 'hydro-regime.js', 'hazards.js', 'deep-atlas.js'].map(s => s + '?build=' + RESOURCE_BUILD)); })();`);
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
    const catalog = require("../scripts/mod-catalog.cjs").buildCatalog(dir);
    assert.equal(catalog.files["engine/app/parts/main/01-body.js"], undefined);
    write("mod-catalog.json", JSON.stringify(catalog));
}

function runVerify(args) {
    return spawnSync(process.execPath, [path.join(root, "scripts/verify-package.cjs"), ...args], {
        cwd: root,
        encoding: "utf8",
    });
}

test("首页首条更新说明与发布版本一致", () => {
    const source = fs.readFileSync(path.join(root, "src/ui/home.ts"), "utf8");
    const first = source.match(/const NOTES[^=]*=\s*\[\s*\[\s*['"]([^'"]+)['"]/);
    const current = readVersion(root);
    assert.equal(first?.[1], current);
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const notes = "docs/release-" + current + ".md";
    assert.ok(readme.includes("(" + notes + ")"), "README 应指向当前版本更新说明");
    assert.ok(fs.readFileSync(path.join(root, notes), "utf8").startsWith("# 星球推演 " + current));
    const versions = Array.from(source.matchAll(/^\s*\[['"]([0-9.]+)['"],/gm), m => m[1]);
    const position = versions.indexOf("1.8.0");
    assert.ok(position >= 0);
    assert.equal(versions[position + 1], "1.7.11", "中间开发版内容已合并到 1.8.0");
});

test("payload-info: versionBuild 与 versionCode 派生正确", () => {
    assert.equal(versionBuild("1.8.0.1"), "1801");
    assert.equal(versionCode("1.8.0.1"), 1080001);
    assert.ok(versionCode("1.8.0.1") > versionCode("1.8.0"));
    assert.equal(versionBuild("1.8.0"), "180");
    assert.equal(versionCode("1.8.0"), 1080000);
    assert.ok(versionCode("1.8.0") > versionCode("1.7.4.0"));
    assert.equal(versionBuild("1.7.4.0"), "1740");
    assert.equal(versionCode("1.7.4.0"), 1074000);
    assert.ok(versionCode("1.7.30") < versionCode("1.7.4.0"));
    assert.ok(versionCode("1.7.4.0") < versionCode("1.7.4.1"));
    assert.ok(versionCode("1.7.4.1") < versionCode("1.7.5.0"));
    assert.equal(versionBuild("1.7.30"), "1730");
    assert.equal(versionCode("1.7.30"), 1073000);
    assert.equal(versionBuild("1.7.20"), "1720");
    assert.equal(versionCode("1.7.20"), 1072000);
    assert.equal(versionBuild("1.7.21"), "1721");
    assert.equal(versionCode("1.7.21"), 1072100);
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

        // 3b) desktop-window 渠道正常通过，非法 channel 必须被枚举拦截
        m.os = "macos";
        m.channel = "desktop-window";
        fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2), "utf8");
        const winChanOk = runVerify(["--site", siteDir, "--manifest", manifestPath]);
        assert.equal(winChanOk.status, 0, winChanOk.stdout + winChanOk.stderr);

        m.channel = "unknown-channel";
        fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2), "utf8");
        const chanBad = runVerify(["--site", siteDir, "--manifest", manifestPath]);
        assert.notEqual(chanBad.status, 0, "非法 manifest channel 必须被拦截");
        assert.match(chanBad.stdout, /channel 不在枚举内/);

        // 4) 共用文件戳不同步必须被自动交集守门拦截
        m.channel = "desktop-zip";
        fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2), "utf8");
        const idxPath = path.join(siteDir, "engine/index.html");
        const origIdx = fs.readFileSync(idxPath, "utf8");
        fs.writeFileSync(idxPath, origIdx.replace('core/noise.js?build=1705-fix7', 'core/noise.js?build=1703r1'), "utf8");
        const stampBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(stampBad.status, 0, "共用文件戳与 RESOURCE_BUILD 不一致必须被拦截");
        assert.match(stampBad.stdout, /core\/noise\.js/);

        // 仅在一个页面引用的脚本也不能漏戳或继续指向旧批次。
        for (const suffix of ["", "?v=old"]) {
            fs.writeFileSync(idxPath, origIdx.replace("entry-init.js?v=1705-fix7", "entry-init.js" + suffix), "utf8");
            const entryBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
            assert.notEqual(entryBad.status, 0);
            assert.match(entryBad.stdout, /entry-init\.js 缓存戳/);
        }

        // 5) 已转 TS 的 4 个城图模块漏抬戳必须被拦截（Bug #2 / #3）
        fs.writeFileSync(idxPath, origIdx.replace('town/institution-art.js?build=1705-fix7', 'town/institution-art.js?build=1703r1'), "utf8");
        const artBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(artBad.status, 0, "institution-art.js 漏抬戳必须被拦截");
        assert.match(artBad.stdout, /institution-art\.js/);
        fs.writeFileSync(idxPath, origIdx, "utf8");

        const twPath = path.join(siteDir, "engine/town/town-worker.js");
        const origTw = fs.readFileSync(twPath, "utf8");
        fs.writeFileSync(twPath, origTw.replace('institution-placement.js?build=1705-fix7', 'institution-placement.js?build=1703r1'), "utf8");
        const placeBad = runVerify(["--site", siteDir, "--skip-source-gates"]);
        assert.notEqual(placeBad.status, 0, "institution-placement.js 漏抬戳必须被拦截");
        assert.match(placeBad.stdout, /institution-placement\.js/);
        fs.writeFileSync(twPath, origTw, "utf8");

        // 7c 即使跳过仓库源守门，也应能抓住发布包内部的不一致。
        for (const [file, from, to, error] of [
            ["core/worker.js", "'ocean.js', ", "", /7c 地理模块/],
            ["app/main.js", '["regime","basin"]', '["regime","terrain"]', /7c Globe/],
            ["app/export-studio.js", 'seasonalTopics("ocean"', 'seasonalTopics("other"', /7c 导出台/],
            ["core/world-snapshot.js", 'root["geoSchema"]', 'root["schema"]', /7c Geo/],
            ["app/main.js", '"&gs=4:"', '"&gs=3:"', /7c Geo/],
            ["app/main.js", '"&gs=4"', '"&gs=3"', /7c Geo/],
            ["core/worker.js", "EarthCache.save(earthSignature,", "EarthCache.save(snapshotSignature,", /7c Geo/],
            ["core/creation.js", "geoRockIdx: Int32Array", "geoRockIdx: Uint32Array", /7c .*CreationGeoBlock/]
        ]) {
            const target = path.join(siteDir, "engine", file), original = fs.readFileSync(target, "utf8");
            fs.writeFileSync(target, original.replace(from, to), "utf8");
            const bad = runVerify(["--site", siteDir, "--skip-source-gates"]);
            assert.notEqual(bad.status, 0, file);
            assert.match(bad.stdout, error);
            fs.writeFileSync(target, original, "utf8");
        }
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
