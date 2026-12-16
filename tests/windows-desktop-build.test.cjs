"use strict";
// Windows WebView2 实验渠道桌面发布校验回归：构造最小发布目录，验证统一 manifest 校验通过/拒绝篡改/禁止夹带测试或日志文件。
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const { readVersion, versionBuild } = require("../scripts/payload-info.cjs");
const { verifyWindowsDesktopPublish, FORBIDDEN_FILE_PATTERNS } = require("../scripts/verify-windows-desktop-publish.cjs");

const version = readVersion(root);

function makeFakePublish() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "planet-desktop-publish-"));
    const write = (rel, content) => {
        const p = path.join(dir, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, content);
    };
    for (const rel of ["PlanetSimulation.exe", "PlanetSimulation.dll", "WebView2Loader.dll", "LICENSE", "NOTICE.md", "licenses/Microsoft.Web.WebView2-LICENSE.txt"]) {
        write(rel, "fixture " + rel);
    }
    write("site/index.html", `<title>星球推演 ${version}</title>`);
    write("site/engine/index.html", `<title>星球推演 ${version}</title>`);
    write("site/engine/core/worker.js", "// fixture worker");
    write("site/engine/core/history/polity.js", "// fixture polity");
    write("site/engine/globe/globe-bundle.js", "// fixture globe");
    write("site/engine/app/world-package.js", "// fixture world package");
    write("site/engine/app/terrain-analysis.wasm", "\0asm-fixture");
    write("site/engine/data/earth/earth.planet.zip", Buffer.from([0x50, 0x4b, 3, 4, 0x66, 0x69, 0x78]));
    write("site/engine/licenses/fast-png-MIT.txt", "MIT");
    return { dir, write };
}

function writeManifest(dir, overrides = {}) {
    const args = [
        path.join(root, "scripts/write-manifest.cjs"),
        "--channel", overrides.channel || "webview2-lab",
        "--os", overrides.os || "windows",
        "--arch", overrides.arch || "amd64",
        "--site", path.join(dir, "site"),
        "--out", path.join(dir, "manifest.json"),
    ];
    const r = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    fs.copyFileSync(path.join(dir, "manifest.json"), path.join(dir, "site/manifest.json"));
    return JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
}

test("桌面发布校验：最小完整发布目录通过，manifest 版本/build/payload 与单一来源一致", () => {
    const { dir } = makeFakePublish();
    try {
        const m = writeManifest(dir);
        assert.equal(m.version, version);
        assert.equal(m.build, versionBuild(version));
        assert.equal(m.channel, "webview2-lab");
        assert.equal(m.os, "windows");
        assert.equal(m.arch, "amd64");
        const r = verifyWindowsDesktopPublish(dir, { quiet: true });
        assert.deepEqual(r.problems, []);
        assert.equal(r.ok, true);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("桌面发布校验：缺失 WASM / 站点资源、错误渠道或 os、篡改 payload 均被拒绝", () => {
    {
        const { dir } = makeFakePublish();
        try {
            writeManifest(dir);
            fs.rmSync(path.join(dir, "site/engine/app/terrain-analysis.wasm"));
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false);
            assert.ok(r.problems.some((p) => p.includes("terrain-analysis.wasm") || p.includes("payload")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    {
        const { dir, write } = makeFakePublish();
        try {
            writeManifest(dir);
            write("site/engine/core/worker.js", "// tampered after manifest");
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false);
            assert.ok(r.problems.some((p) => p.includes("payloadSha256") || p.includes("payloadFiles")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    for (const override of [{ channel: "desktop-zip" }, { os: "linux" }, { arch: "arm64" }]) {
        const { dir } = makeFakePublish();
        try {
            writeManifest(dir, override);
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false, JSON.stringify(override));
            assert.ok(r.problems.some((p) => p.includes("manifest channel") || p.includes("manifest os") || p.includes("manifest arch")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
});

test("桌面发布校验：拒绝夹带测试程序、校验脚本、日志、WebView2 用户数据与窗口状态文件", () => {
    const samples = [
        "DesktopChecks.exe",
        "CheckDialogs.cs",
        "site/desktop-tests/checks.js",
        "logs/client.log",
        "desktop-window.json",
        "EBWebView/Local State",
        "site/checks.js",
    ];
    for (const sample of samples) {
        assert.ok(FORBIDDEN_FILE_PATTERNS.some((re) => re.test(sample)), "应拦截: " + sample);
    }
    const { dir, write } = makeFakePublish();
    try {
        writeManifest(dir);
        write("DesktopChecks.exe", "test harness");
        write("logs/client.log", "log");
        const r = verifyWindowsDesktopPublish(dir, { quiet: true });
        assert.equal(r.ok, false);
        assert.ok(r.problems.some((p) => p.includes("DesktopChecks.exe")));
        assert.ok(r.problems.some((p) => p.includes("logs/client.log")));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("桌面工程以 src/ui/config.ts 为唯一版本来源并检查 WASM 等前置资源", () => {
    const csproj = fs.readFileSync(path.join(root, "windows/desktop/PlanetSimulation.Desktop.csproj"), "utf8");
    assert.ok(csproj.includes("src\\ui\\config.ts") || csproj.includes("src/ui/config.ts"), "必须读取唯一版本源 src/ui/config.ts");
    assert.ok(!csproj.includes("site\\engine\\app\\config.js"), "不得依赖生成的 config.js 读取版本");
    assert.match(csproj, /terrain-analysis\.wasm/);
    assert.match(csproj, /npm run build:all/);
    assert.match(csproj, /npm run build:wasm/);
    const build = fs.readFileSync(path.join(root, "scripts/build-windows-desktop.cjs"), "utf8");
    assert.match(build, /--locked-mode/);
    assert.match(build, /-warnaserror/);
    assert.match(build, /webview2-lab/);
    assert.match(build, /write-manifest\.cjs/);
    assert.match(build, /verify-windows-desktop-publish\.cjs/);
});

test("被重定向到已有主实例的第二次启动不向默认客户端日志写入退出记录", () => {
    const app = fs.readFileSync(path.join(root, "windows/desktop/App.xaml.cs"), "utf8");
    assert.match(app, /delegatedToExistingInstance\s*=\s*true/, "委托给主实例的路径必须打标记");
    assert.match(app, /if\s*\(!delegatedToExistingInstance\)\s*\n\s*ClientLog\.Write\("app\.stopped"\)/, "仅主实例记录 app.stopped");
    assert.equal((app.match(/ClientLog\.Write\("app\.stopped"\)/g) || []).length, 1, "app.stopped 只应在受保护的一处写入");
});

test("P1-02 桌面发布校验：实际 site 树夹带任一被 payload 规则排除的 cmd 编译碎片/子目录都必须拒绝", () => {
    for (const rel of [
        "engine/app/parts/stray.js",
        "engine/core/parts/stray.js",
        "engine/core/history/parts/stray.js",
        "engine/town/lab/stray.js",
        "engine/core/parts/deep/nested/stray.js",
    ]) {
        const { dir, write } = makeFakePublish();
        try {
            writeManifest(dir);
            assert.equal(verifyWindowsDesktopPublish(dir, { quiet: true }).ok, true, "baseline fixture passes");
            write("site/" + rel, "// build fragment never shipped");
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false, rel + " 必须被拒绝");
            assert.ok(r.problems.some((p) => p.includes("编译碎片") && p.includes(rel)), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    const { isPayloadExcluded, listPayloadFiles } = require("../scripts/payload-info.cjs");
    for (const rel of ["engine/app/parts/stray.js", "engine\\core\\parts\\stray.js", "engine/core/history/parts/a.js", "engine/town/lab/a.js"]) {
        assert.equal(isPayloadExcluded(rel), true, rel);
    }
    const { dir, write } = makeFakePublish();
    try {
        writeManifest(dir);
        write("site/engine/core/parts/extra.js", "// stray");
        assert.equal(listPayloadFiles(path.join(dir, "site")).includes("engine/core/parts/extra.js"), false, "统一清单依旧排除碎片");
        assert.equal(verifyWindowsDesktopPublish(dir, { quiet: true }).ok, false, "但实际树校验必须拒绝它");
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("P1-02 桌面发布校验：实际树出现未登记的非排除文件/空文件、根与站点 manifest 不一致都拒绝", () => {
    {
        const { dir, write } = makeFakePublish();
        try {
            writeManifest(dir);
            write("site/engine/app/new-unlisted.js", "// not in manifest");
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false);
            assert.ok(r.problems.some((p) => p.includes("payloadFiles") || p.includes("payloadSha256")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    {
        const { dir, write } = makeFakePublish();
        try {
            writeManifest(dir);
            write("site/engine/app/empty.js", "");
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false);
            assert.ok(r.problems.some((p) => p.includes("空文件")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    {
        const { dir } = makeFakePublish();
        try {
            writeManifest(dir);
            const site = JSON.parse(fs.readFileSync(path.join(dir, "site/manifest.json"), "utf8"));
            site.channel = "tampered";
            fs.writeFileSync(path.join(dir, "site/manifest.json"), JSON.stringify(site));
            const r = verifyWindowsDesktopPublish(dir, { quiet: true });
            assert.equal(r.ok, false);
            assert.ok(r.problems.some((p) => p.includes("site/manifest.json") && p.includes("不一致")), r.problems.join("; "));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
});

test("P2-01 csproj 的恢复命令都指向真实存在的构建脚本", () => {
    const csproj = fs.readFileSync(path.join(root, "windows/desktop/PlanetSimulation.Desktop.csproj"), "utf8");
    const commands = [...csproj.matchAll(/node\s+(scripts\/[A-Za-z0-9_.-]+\.cjs)/g)].map((m) => m[1]);
    assert.ok(commands.length >= 2, "应找到至少两处恢复命令");
    for (const script of commands) {
        assert.ok(fs.existsSync(path.join(root, script)), "csproj 引用了不存在的脚本: " + script);
    }
    assert.ok(!csproj.includes("scripts/windows-desktop-build.cjs"), "不得保留错误文件名");
    assert.match(csproj, /scripts\/build-windows-desktop\.cjs/, "应指向实际的脚本");
});
