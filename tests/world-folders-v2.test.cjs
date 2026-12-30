"use strict";
// V2 单世界独立文件夹 + 单包快照 + 整目录删除 端到端联调测试（真实 Go 服务 + 编译后前端运行脚本）。
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const repoSrc = fs.readFileSync(path.join(root, "site/engine/app/world-repository.js"), "utf8");
const snapshotSrc = fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8");

function sha256(buf) {
    return crypto.createHash("sha256").update(buf).digest("hex");
}

async function pickFreePortInRange(start, end) {
    for (let port = start; port <= end; port++) {
        const ok = await new Promise((resolve) => {
            const s = net.createServer();
            s.once("error", () => resolve(false));
            s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
        });
        if (ok) return port;
    }
    throw new Error("未找到可用测试端口");
}

function buildGoServerBin(dir) {
    const exe = path.join(dir, process.platform === "win32" ? "planet-test-v2.exe" : "planet-test-v2");
    execFileSync("go", ["build", "-o", exe, "."], {
        cwd: path.join(root, "server-go"),
        stdio: "pipe",
    });
    return exe;
}

async function startServer(exe, dataDir) {
    const port = await pickFreePortInRange(18971, 18995);
    fs.writeFileSync(path.join(path.dirname(exe), "本机端口.txt"), String(port), "utf8");
    const child = spawn(exe, ["-site", path.join(root, "site"), "-no-browser"], {
        env: { ...process.env, PLANET_WORLD_DATA: dataDir },
        stdio: ["ignore", "pipe", "pipe"],
    });
    const baseUrl = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
        try {
            const r = await fetch(baseUrl + "/__planet_data__/ping");
            if (r.ok && (await r.text()) === "ok") {
                return { child, baseUrl, layout: r.headers.get("X-Planet-Storage-Layout") };
            }
        } catch {
            // 等待服务就绪
        }
        await new Promise((r) => setTimeout(r, 80));
    }
    child.kill();
    throw new Error("Go 测试服务启动超时");
}

function loadFrontendModules(baseUrl) {
    const wrappedFetch = (url, init) => {
        const full = typeof url === "string" && url.startsWith("/") ? baseUrl + url : url;
        return fetch(full, init);
    };
    const sandbox = {
        window: null,
        self: null,
        console,
        fetch: wrappedFetch,
        Blob,
        Response,
        Request,
        Headers,
        AbortController,
        ReadableStream,
        CompressionStream,
        DecompressionStream,
        TextEncoder,
        TextDecoder,
        URL,
        crypto: globalThis.crypto,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        atob,
        btoa,
        Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
        Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array,
        DataView, ArrayBuffer, Map, Set, WeakMap, WeakSet, Date, RegExp, Math, JSON, Object, Array,
        localStorage: {
            _m: new Map(),
            getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
            setItem(k, v) { this._m.set(k, String(v)); },
            removeItem(k) { this._m.delete(k); },
        },
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(repoSrc, sandbox, { filename: "world-repository.js" });
    vm.runInContext(snapshotSrc, sandbox, { filename: "world-snapshot.js" });
    return { repo: sandbox.WorldRepository, snap: sandbox.WorldSnapshot };
}

test("V2 单世界文件夹 + 单包快照 Range 读写 + 重演覆写 + 整目录删除（真实 Go 服务）", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "planet-v2-e2e-"));
    const dataDir = path.join(tmp, "saves");
    fs.mkdirSync(dataDir, { recursive: true });
    let srv = null;
    try {
        const exe = buildGoServerBin(tmp);
        srv = await startServer(exe, dataDir);
        assert.equal(srv.layout, "v2", "新目录启动后应自动进入 V2 布局");

        const { repo, snap } = loadFrontendModules(srv.baseUrl);
        assert.equal(await repo.isNativeV2Layout(), true);

        // 1. 写入两颗世界（共享 1 份底图，世界 1 另有 1 份独享底图）
        const sharedBuf = Buffer.from("shared-heightmap-v2-e2e");
        const sharedHash = sha256(sharedBuf);
        const onlyBuf = Buffer.from("world1-only-heightmap-v2-e2e");
        const onlyHash = sha256(onlyBuf);

        const rec1 = {
            key: "v2-alpha",
            name: "凌霄星",
            engineVersion: "1.7.4.0",
            rulesVersion: "hv1",
            state: { map: sharedHash, overlay: onlyHash },
        };
        const rec2 = {
            key: "v2-beta",
            name: "昆仑星",
            engineVersion: "1.7.4.0",
            rulesVersion: "hv1",
            state: { map: sharedHash },
        };
        const wid1 = repo.worldIdFor(rec1);
        const wid2 = repo.worldIdFor(rec2);

        assert.equal(await repo.nativePutKV("world-store", "worlds", JSON.stringify([rec1, rec2])), true);
        assert.equal(await repo.nativePutBlob(sharedHash, new Blob([sharedBuf])), true);
        // 把独享底图直接写入世界 1 的 assets/ 目录
        const putOnly = await fetch(srv.baseUrl + "/__planet_data__/blob/" + onlyHash, {
            method: "PUT",
            body: onlyBuf,
            headers: { "X-Planet-World-Id": wid1 },
        });
        assert.equal(putOnly.status, 201);

        const worldsDir = path.join(dataDir, "worlds");
        const dirNames = fs.readdirSync(worldsDir);
        const w1DirName = dirNames.find((d) => d.endsWith("__" + wid1));
        const w2DirName = dirNames.find((d) => d.endsWith("__" + wid2));
        assert.ok(w1DirName && w1DirName.startsWith("凌霄星__"), "应自动生成可读中文目录名");
        assert.ok(w2DirName && w2DirName.startsWith("昆仑星__"), "应自动生成世界 2 目录名");

        // 2. 用前端 WorldSnapshot.save 写带大数组、循环引用与军事日志的完整快照
        const sig1 = `${rec1.key}\0${rec1.engineVersion}\0${rec1.rulesVersion}|2|1|3|2|{}|gv=2&gs=4`;
        const bigElevation = new Float32Array(12000);
        for (let i = 0; i < bigElevation.length; i++) bigElevation[i] = Math.sin(i * 0.01);
        const cyclic = { label: "凌霄文明" };
        cyclic.self = cyclic;
        const sampleWorld = {
            K: { cyclic, elevation: bigElevation },
            Geo: { schemaVersion: 4, marker: 42 },
            Cl: { temp: 15 },
            Hy: { rivers: 9 },
            Hc: {
                Pol: {
                    military: {
                        campaigns: [{ year: 101, name: "北伐" }, { year: 205, name: "南征" }],
                        effects: [{ id: 1, kind: "siege" }],
                        armies: [{ id: 7, power: 99 }],
                    },
                },
            },
        };
        await snap.save(sig1, sampleWorld);

        // 校验：世界 1 文件夹下只落了 snapshot.pack + snapshot.json，全局 _global/shared/ 没有被快照散碎块污染！
        const w1FullDir = path.join(worldsDir, w1DirName);
        assert.ok(fs.existsSync(path.join(w1FullDir, "snapshot.pack")), "必须生成单包 snapshot.pack");
        assert.ok(fs.existsSync(path.join(w1FullDir, "snapshot.json")), "必须生成 V2 清单 snapshot.json");
        const sharedDir = path.join(dataDir, "_global", "shared");
        const sharedFiles = fs.existsSync(sharedDir) ? fs.readdirSync(sharedDir) : [];
        assert.deepEqual(sharedFiles, [sharedHash], "快照分块严禁污染全局 _global/shared");

        // 3. 重新读取快照（走 HTTP Range 分片读取）并验证循环引用、大数组、懒加载历史与导出序列化
        const restored = await snap.read(sig1);
        assert.ok(restored, "应成功从单包快照读出世界");
        assert.equal(restored.Geo.marker, 42);
        assert.equal(restored.K.cyclic.self, restored.K.cyclic, "循环引用同一性应保持");
        assert.equal(restored.K.elevation.length, bigElevation.length);
        assert.ok(Math.abs(restored.K.elevation[500] - bigElevation[500]) < 1e-6);

        const statsBefore = snap.archiveStats(restored.Hc.Pol.military);
        assert.ok(statsBefore && statsBefore.chunks === 3 && statsBefore.bytes > 0);

        // 未展开历史前直接 serialize（模拟导出 .planet-pack.zip），应能从单包按 Range 拉回历史压缩块
        const exported = await snap.serialize(restored);
        assert.equal(exported.archives.campaigns.length, 1);

        // 按需展开懒加载历史
        await snap.history(restored.Hc.Pol.military);
        assert.equal(restored.Hc.Pol.military.campaigns.length, 2);
        assert.equal(restored.Hc.Pol.military.campaigns[0].name, "北伐");
        assert.equal(restored.Hc.Pol.military.armies[0].power, 99);

        // 4. 模拟重演（换签名二次保存）：覆盖同一 snapshot.pack，文件数不增加！
        const sig1Next = `${rec1.key}\0${rec1.engineVersion}\0${rec1.rulesVersion}|9|9|9|9|{}|gv=2&gs=4`;
        await snap.save(sig1Next, { K: { rev: 2 }, Geo: { schemaVersion: 4, marker: 99 } });
        assert.equal(await snap.read(sig1), null, "旧签名快照已被原子替换，不再命中");
        const restoredNext = await snap.read(sig1Next);
        assert.equal(restoredNext.Geo.marker, 99);
        const w1RootFiles = fs.readdirSync(w1FullDir).filter((f) => f.startsWith("snapshot."));
        assert.deepEqual(w1RootFiles.sort(), ["snapshot.json", "snapshot.pack"], "每颗世界始终只有 2 个快照文件");

        // 5. 孤儿扫描必须原生兼容 V2 快照清单且零报错
        const orphanReport = await repo.scanOrphans([rec1, rec2], {});
        assert.equal(orphanReport.totalCount, 0, "全部被引用的资源不应误报为孤儿");

        // 6. 删除世界 1：整目录直接删除，且世界 2 共享底图毫发无损！
        await repo.mirrorRecords([rec1, rec2], "test");
        const plan = repo.planDeletion([rec1, rec2], rec1, {});
        assert.equal(await repo.nativePutKV("world-store", "worlds", JSON.stringify([rec2])), true);
        await repo.executeDeletion(plan);

        assert.equal(fs.existsSync(w1FullDir), false, "删除世界后，整个世界文件夹必须直接消失");
        assert.ok(fs.existsSync(path.join(worldsDir, w2DirName)), "世界 2 文件夹必须完好无损");
        assert.equal(await repo.nativeHeadBlob(onlyHash), false, "世界 1 独享底图随文件夹一并清除");
        const sharedBack = await repo.nativeGetBlob(sharedHash);
        assert.ok(sharedBack, "跨世界共享底图必须完好保留");
        assert.equal(Buffer.from(await sharedBack.arrayBuffer()).toString(), sharedBuf.toString());
    } finally {
        if (srv?.child) srv.child.kill();
        await new Promise((r) => setTimeout(r, 150));
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
