"use strict";
// 回归与端到端实测 (#33)：
// 1) 真实 Go 服务在不同端口重启：首次浏览器库搬运 + 逐项校验（不删浏览器库）-> 存新世界与原图与快照 -> 停服务 -> 换端口重启（空浏览器库）-> 世界、原图与快照完整保留 -> 三边删除与共享块保留；
// 2) 首次切换校验失败时：不写完成标记、不删浏览器库、自动静默回退浏览器库；
// 3) 无原生服务（404 / 网络失败 / Python 入口）时：自动静默回退浏览器库，不报错；
// 4) 并发首次切换单飞锁防冲突。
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
const storeSrc = fs.readFileSync(path.join(root, "site/engine/app/world-store.js"), "utf8");
const assetsSrc = fs.readFileSync(path.join(root, "site/engine/app/world-assets.js"), "utf8");
const snapshotSrc = fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8");

function sha256(buf) {
    return crypto.createHash("sha256").update(buf).digest("hex");
}

function createFakeIndexedDB(seedDbs = {}) {
    const dbs = new Map();
    for (const [dbName, storesObj] of Object.entries(seedDbs)) {
        const dbMap = new Map();
        for (const [storeName, entries] of Object.entries(storesObj)) {
            dbMap.set(storeName, new Map(entries));
        }
        dbs.set(dbName, dbMap);
    }

    function open(name) {
        const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => {
            const existed = dbs.has(name);
            if (!existed) dbs.set(name, new Map());
            const dbMap = dbs.get(name);
            const db = {
                name,
                closed: false,
                onversionchange: null,
                onclose: null,
                objectStoreNames: {
                    contains: (s) => dbMap.has(s),
                },
                createObjectStore(s) {
                    if (!dbMap.has(s)) dbMap.set(s, new Map());
                    return { name: s };
                },
                close() {
                    this.closed = true;
                },
                transaction(storeName) {
                    if (!dbMap.has(storeName)) dbMap.set(storeName, new Map());
                    const storeMap = dbMap.get(storeName);
                    const tx = {
                        oncomplete: null,
                        onerror: null,
                        onabort: null,
                        error: null,
                        _ops: 0,
                        _scheduled: false,
                        _scheduleComplete() {
                            if (this._scheduled) return;
                            this._scheduled = true;
                            queueMicrotask(() => {
                                if (this._ops === 0 && tx.oncomplete) tx.oncomplete();
                            });
                        },
                        objectStore() {
                            return {
                                put(val, key) {
                                    const r = { result: key, onsuccess: null, onerror: null };
                                    storeMap.set(key, val);
                                    tx._scheduleComplete();
                                    return r;
                                },
                                add(val, key) {
                                    const r = { result: key, onsuccess: null, onerror: null };
                                    if (!storeMap.has(key)) storeMap.set(key, val);
                                    tx._scheduleComplete();
                                    return r;
                                },
                                delete(key) {
                                    const r = { result: undefined, onsuccess: null, onerror: null };
                                    storeMap.delete(key);
                                    tx._scheduleComplete();
                                    return r;
                                },
                                get(key) {
                                    const r = { result: undefined, onsuccess: null, onerror: null };
                                    tx._ops++;
                                    queueMicrotask(() => {
                                        r.result = storeMap.get(key);
                                        if (r.onsuccess) r.onsuccess();
                                        tx._ops--;
                                        if (tx._ops === 0 && tx.oncomplete) tx.oncomplete();
                                    });
                                    return r;
                                },
                                getAllKeys() {
                                    const r = { result: [], onsuccess: null, onerror: null };
                                    tx._ops++;
                                    queueMicrotask(() => {
                                        r.result = Array.from(storeMap.keys());
                                        if (r.onsuccess) r.onsuccess();
                                        tx._ops--;
                                        if (tx._ops === 0 && tx.oncomplete) tx.oncomplete();
                                    });
                                    return r;
                                },
                                getAll() {
                                    const r = { result: [], onsuccess: null, onerror: null };
                                    tx._ops++;
                                    queueMicrotask(() => {
                                        r.result = Array.from(storeMap.values());
                                        if (r.onsuccess) r.onsuccess();
                                        tx._ops--;
                                        if (tx._ops === 0 && tx.oncomplete) tx.oncomplete();
                                    });
                                    return r;
                                },
                            };
                        },
                    };
                    return tx;
                },
            };
            req.result = db;
            if (!existed && req.onupgradeneeded) req.onupgradeneeded();
            if (!db.closed && req.onsuccess) req.onsuccess();
        });
        return req;
    }

    return { dbs, open };
}

function loadPageRuntime({ indexedDB, fetchImpl }) {
    const G = {
        indexedDB,
        fetch: fetchImpl,
        crypto: globalThis.crypto,
        BuiltinEarth: {
            record: { key: "builtin-earth", name: "地球", builtin: true, engineVersion: "1.4.11", rulesVersion: "hv1" },
            matches: (k) => k === "builtin-earth",
            newSeed: () => 2026,
            state: (seed) => ({ seed }),
        },
    };
    const sandbox = {
        window: G,
        self: G,
        globalThis: G,
        console,
        crypto: globalThis.crypto,
        Blob: globalThis.Blob,
        Response: globalThis.Response,
        AbortController: globalThis.AbortController,
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        TextEncoder: globalThis.TextEncoder,
        TextDecoder: globalThis.TextDecoder,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
        Float32Array,
        Uint8Array,
        ArrayBuffer,
        Map,
        Set,
        WeakMap,
        WeakSet,
        Promise,
        Object,
        JSON,
        Error,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        queueMicrotask,
    };
    vm.createContext(sandbox);
    vm.runInContext(assetsSrc, sandbox, { filename: "world-assets.js" });
    vm.runInContext(storeSrc, sandbox, { filename: "world-store.js" });
    vm.runInContext(repoSrc, sandbox, { filename: "world-repository.js" });
    vm.runInContext(snapshotSrc, sandbox, { filename: "world-snapshot.js" });
    return G;
}

function findGoExe() {
    const candidates = ["go", "C:\\Program Files\\Go\\bin\\go.exe"];
    for (const cmd of candidates) {
        try {
            execFileSync(cmd, ["version"], { stdio: "ignore" });
            return cmd;
        } catch { /* next */ }
    }
    return null;
}

function checkPortFree(port) {
    return new Promise((resolve) => {
        const srv = net.createServer();
        srv.once("error", () => resolve(false));
        srv.listen(port, "127.0.0.1", () => {
            srv.close(() => resolve(true));
        });
    });
}

async function pickFreePortsInRange(start, end, count) {
    const found = [];
    for (let p = end; p >= start && found.length < count; p--) {
        if (await checkPortFree(p)) found.push(p);
    }
    if (found.length < count) throw new Error(`范围 ${start}-${end} 内空闲端口不足 ${count} 个`);
    return found;
}

async function waitForPing(baseUrl, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const resp = await fetch(baseUrl + "/__planet_data__/ping", { cache: "no-store" });
            if (resp.ok && (await resp.text()) === "ok") return;
        } catch { /* retry */ }
        await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error("Go 服务未在超时内就绪: " + baseUrl);
}

function createBaseFetch(baseUrl) {
    return (input, init) => {
        const url = typeof input === "string" && input.startsWith("/") ? baseUrl + input : input;
        return globalThis.fetch(url, init);
    };
}

function stopProcess(proc) {
    return new Promise((resolve) => {
        if (!proc || proc.exitCode !== null) { resolve(); return; }
        proc.once("exit", () => resolve());
        proc.kill();
        setTimeout(() => {
            try { proc.kill("SIGKILL"); } catch { /* ignore */ }
            resolve();
        }, 2000);
    });
}

test("真实 Go 服务跨端口实测：首次搬运+逐项校验 -> 存世界/原图/快照 -> 停服务换端口重启完整保留 -> 三边删除与共享块保留", async (t) => {
    const goExe = findGoExe();
    if (!goExe) {
        t.skip("本机未检测到 Go 工具链，跳过真实 Go 进程端到端测试");
        return;
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "planet-native-e2e-"));
    const dataDir = path.join(tmpRoot, "world-data");
    const binPath = path.join(tmpRoot, process.platform === "win32" ? "planet-server.exe" : "planet-server");
    let procA = null;
    let procB = null;

    t.after(async () => {
        await stopProcess(procA);
        await stopProcess(procB);
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    });

    execFileSync(goExe, ["build", "-o", binPath, "./server-go"], { cwd: root, stdio: "pipe" });

    const portFile = path.join(tmpRoot, "本机端口.txt");
    const [portA, portB] = await pickFreePortsInRange(18971, 18995, 2);
    fs.writeFileSync(portFile, String(portA), "utf8");
    const urlA = `http://127.0.0.1:${portA}`;
    procA = spawn(binPath, ["-site", path.join(root, "site"), "-no-browser"], {
        env: { ...process.env, PLANET_WORLD_DATA: dataDir },
        stdio: "ignore",
    });
    await waitForPing(urlA);

    // A second process must not be able to commit stale data through another origin.
    fs.writeFileSync(portFile, String(portB), "utf8");
    const blocked = require("node:child_process").spawnSync(binPath, ["-site", path.join(root, "site"), "-no-browser"], {
        env: { ...process.env, PLANET_WORLD_DATA: dataDir }, encoding: "utf8", timeout: 8000
    });
    assert.equal(blocked.status, 1, String(blocked.error || blocked.stdout));
    assert.match(blocked.stdout, /存档目录正在使用或不可写/);
    assert.equal(fs.readFileSync(portFile, "utf8"), String(portB));

    // 预置端口 A 的浏览器旧库数据（世界 + 原图 + 城市布局）
    const sharedBytes = Buffer.from("shared-map-png-bytes-123456");
    const sharedHash = sha256(sharedBytes);
    const onlyBytes = Buffer.from("only-map-png-bytes-abcdef");
    const onlyHash = sha256(onlyBytes);
    const oldWorld = {
        key: "legacy-world-1",
        name: "旧港口世界",
        engineVersion: "1.4.11",
        rulesVersion: "hv1",
        created: 1000,
        state: { seed: 7, mapAsset: sharedHash, onlyAsset: onlyHash },
    };

    const idbA = createFakeIndexedDB({
        "planet-worlds-1.4.3": {
            state: [
                ["worlds", [oldWorld]],
                ["earth-seed", 9988],
            ],
        },
        "planet-world-assets-1.4.3": {
            assets: [
                [sharedHash, new Blob([sharedBytes], { type: "image/png" })],
                [onlyHash, new Blob([onlyBytes], { type: "image/png" })],
            ],
        },
        "world-atlas-city-layouts-v3": {
            layouts: [
                ['["w-1","c-1"]', { worldId: "w-1", cityId: "c-1", streets: 12 }],
            ],
        },
    });

    const pageA = loadPageRuntime({ indexedDB: idbA, fetchImpl: createBaseFetch(urlA) });
    await pageA.WorldStore.init();
    assert.equal(pageA.WorldStore.isNative(), true, "探测到真实 Go 服务后应切入原生真源");

    const other = loadPageRuntime({ indexedDB: createFakeIndexedDB({}), fetchImpl: createBaseFetch(urlA) });
    await other.WorldStore.init();
    const repo = pageA.WorldRepository;
    const dir = await fetch(urlA + "/__planet_data__/location", { headers: { "X-Planet-Directory-Only": "1" } });
    assert.deepEqual(Object.keys(await dir.json()), ["currentDir"]);
    await assert.rejects(repo.nativeGetKV("city-layouts", "x".repeat(4097)), /无法读取/);
    await repo.withPackImport("pending", async () => {
        const id = await repo.stagePackImport("pending", false, [{cityId:"a",record:{v:1}}]);
        const prefix = "pack-import/" + id + "/";
        await assert.rejects(other.WorldRepository.resumePackImports(), /其他窗口/);
        assert.ok(await repo.nativeGetKV("meta", prefix+"manifest"));
        const change = await fetch(urlA+"/__planet_data__/location/set",{method:"POST",body:"{}"});
        assert.match(await change.text(),/导入或恢复/);
        await repo.nativeDeleteKV("meta", prefix+"manifest");
        await assert.rejects(other.WorldRepository.resumePackImports(), /其他窗口/);
        assert.ok(await repo.nativeGetKV("meta", prefix+"0"));
    });
    await other.WorldRepository.resumePackImports();
    assert.ok(!(await repo.nativeListKV("meta")).some(k => k.startsWith("pack-import/")));

    // 校验通过后原生落盘完成标记，且浏览器旧库保留（绝不删除）
    const markerRaw = await pageA.WorldRepository.nativeGetKV("meta", "native-source-v1");
    assert.ok(markerRaw, "首次切换校验通过后应写入 native-source-v1 标记");
    assert.equal(JSON.parse(markerRaw).verified, true);
    assert.equal(idbA.dbs.get("planet-worlds-1.4.3").get("state").get("worlds").length, 1, "校验通过前及通过后均不删浏览器库");
    assert.equal(idbA.dbs.get("planet-world-assets-1.4.3").get("assets").size, 2, "浏览器原图旧库保持只读备份");

    // 在端口 A 新增一颗新世界（共享 sharedHash + 新原图 newHash）并保存快照
    const newImgBytes = Buffer.from("new-port-a-map-image-bytes-999");
    const putMeta = await pageA.WorldAssets.put(new Blob([newImgBytes], { type: "image/png" }));
    assert.equal(putMeta.hash, sha256(newImgBytes));

    const newWorld = {
        key: "native-world-2",
        name: "原生新大陆",
        engineVersion: "1.4.11",
        rulesVersion: "hv1",
        created: 2000,
        state: { seed: 88, mapAsset: sharedHash, extraAsset: putMeta.hash },
    };
    // 两个浏览器都已读完旧列表，另一端在普通保存的 PUT 前插入新世界。
    const put = repo.nativePutKV;
    const peer = {key:'peer',name:'独立窗口'};
    repo.nativePutKV = async (...args) => {
        repo.nativePutKV = put;
        await other.WorldRepository.withPackImport(peer.key,()=>other.WorldStore.save([peer,...other.WorldStore.list()]));
        return put(...args);
    };
    await pageA.WorldStore.save([newWorld, ...pageA.WorldStore.list()]);
    assert.ok(pageA.WorldStore.list().some(w=>w.key===peer.key));
    await pageA.WorldStore.save(pageA.WorldStore.list().filter(w=>w.key!==peer.key));
    await assert.rejects(other.WorldStore.save(other.WorldStore.list().map(w=>w.key===peer.key?{...w,name:'旧页改名'}:w)),/其他窗口/);
    await pageA.WorldRepository.mirrorRecords(pageA.WorldStore.list(), "save");

    const bigArr = new Float32Array(20000);
    bigArr[77] = 3.25;
    const sharedNode = { tag: "continent", big: bigArr };
    await pageA.WorldSnapshot.save("native-world-2\x001.4.11\x00hv1|fp1", {
        K: sharedNode,
        Hy: sharedNode,
        Hc: { Pol: { military: { campaigns: [{ id: "camp-1" }], effects: [], armies: [] } } },
        generationMs: 123,
    });

    // 停止端口 A 服务，换全新端口 B 重启（同一 world-data 目录）
    await stopProcess(procA);
    procA = null;

    assert.notEqual(portB, portA, "重启必须使用不同端口");
    fs.writeFileSync(portFile, String(portB), "utf8");
    const urlB = `http://127.0.0.1:${portB}`;
    procB = spawn(binPath, ["-site", path.join(root, "site"), "-no-browser"], {
        env: { ...process.env, PLANET_WORLD_DATA: dataDir },
        stdio: "ignore",
    });
    await waitForPing(urlB);

    // 端口 B 下浏览器 IndexedDB 完全空白
    const idbB = createFakeIndexedDB({});
    const pageB = loadPageRuntime({ indexedDB: idbB, fetchImpl: createBaseFetch(urlB) });
    await pageB.WorldStore.init();
    assert.equal(pageB.WorldStore.isNative(), true, "换端口重启后应继续使用原生真源");

    const listB = pageB.WorldStore.list();
    const userKeysB = listB.filter((w) => !w.builtin).map((w) => w.key).sort();
    assert.deepEqual(userKeysB, ["legacy-world-1", "native-world-2"], "换端口后全部世界记录应完整保留");

    // 全部原图在空浏览器库下均从原生完整读回并校验通过
    const gotNewImg = await pageB.WorldAssets.get(putMeta.hash);
    assert.deepEqual(Buffer.from(await gotNewImg.arrayBuffer()), newImgBytes);
    const gotSharedImg = await pageB.WorldAssets.get(sharedHash);
    assert.deepEqual(Buffer.from(await gotSharedImg.arrayBuffer()), sharedBytes);

    // 完整快照在空浏览器库下从原生完整还原
    const snapBack = await pageB.WorldSnapshot.read("native-world-2\x001.4.11\x00hv1|fp1");
    assert.ok(snapBack, "换端口后快照应从原生完整命中");
    assert.equal(snapBack.K, snapBack.Hy, "快照对象同一性应保持");
    assert.equal(snapBack.K.big[77], 3.25);
    await pageB.WorldSnapshot.history(snapBack.Hc.Pol.military);
    assert.equal(snapBack.Hc.Pol.military.campaigns[0].id, "camp-1");

    // 删除旧世界：专属原图 onlyHash 应从原生清理，共享原图 sharedHash 必须保留
    const allBeforeDel = pageB.WorldStore.list();
    const target = allBeforeDel.find((w) => w.key === "legacy-world-1");
    const plan = pageB.WorldRepository.planDeletion(allBeforeDel, target, {});
    assert.deepEqual(JSON.parse(JSON.stringify(plan.assetHashes)), [onlyHash]);
    assert.deepEqual(JSON.parse(JSON.stringify(plan.sharedAssetHashes)), [sharedHash]);
    await pageB.WorldStore.save(allBeforeDel.filter((w) => w.key !== "legacy-world-1"));
    await pageB.WorldRepository.executeDeletion(plan);

    assert.equal(await pageB.WorldRepository.nativeHeadBlob(onlyHash), false, "专属原图应从原生删除");
    assert.equal(await pageB.WorldRepository.nativeHeadBlob(sharedHash), true, "共享原图应按引用保留");
    assert.equal(await pageB.WorldRepository.nativeGetKV("entities", plan.worldId), null, "被删世界实体应从原生删除");
});

test("无原生服务（404 / Python 入口 / 网络异常）时自动静默回退浏览器库，不向用户报错", async () => {
    const imgBytes = Buffer.from("fallback-browser-img");
    const imgHash = sha256(imgBytes);
    const idb = createFakeIndexedDB({
        "planet-worlds-1.4.3": {
            state: [["worlds", [{ key: "browser-only", name: "浏览器世界", engineVersion: "1.4.11", rulesVersion: "hv1" }]]],
        },
        "planet-world-assets-1.4.3": {
            assets: [[imgHash, new Blob([imgBytes], { type: "image/png" })]],
        },
    });
    const failingFetch = async () => new Response("not found", { status: 404 });
    const page = loadPageRuntime({ indexedDB: idb, fetchImpl: failingFetch });

    await page.WorldStore.init();
    assert.equal(page.WorldStore.isNative(), false, "原生不可用时应静默回退浏览器库");
    const keys = page.WorldStore.list().filter((w) => !w.builtin).map((w) => w.key);
    assert.deepEqual(keys, ["browser-only"]);

    const got = await page.WorldAssets.get(imgHash);
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), imgBytes);

    await page.WorldStore.save([
        { key: "browser-new", name: "新浏览器世界", engineVersion: "1.4.11", rulesVersion: "hv1" },
        ...page.WorldStore.list(),
    ]);
    assert.equal(idb.dbs.get("planet-worlds-1.4.3").get("state").get("worlds").length, 2);
});

test("首次切换校验失败（摘要不匹配）时不落完成标记、不删浏览器库、静默回退浏览器库", async () => {
    const idb = createFakeIndexedDB({
        "planet-worlds-1.4.3": {
            state: [["worlds", [{ key: "w-corrupt-check", name: "待搬运世界", engineVersion: "1.4.11", rulesVersion: "hv1" }]]],
        },
    });
    const kvs = new Map();
    const tamperedFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url === "/__planet_data__/blob") return new Response("[]", { status: 200 });
        if (url.startsWith("/__planet_data__/kv/")) {
            const rest = url.slice("/__planet_data__/kv/".length);
            const [pathPart, query] = rest.split("?");
            const slash = pathPart.indexOf("/");
            if (slash < 0) {
                const store = pathPart;
                const rows = [...kvs.entries()].filter(([k]) => k.startsWith(store + "/"));
                if (query === "values=1") {
                    // 故意返回篡改后的摘要，触发逐项校验失败
                    const list = rows.map(([k, v]) => ({ key: k.slice(store.length + 1), value: v, sha256: "0".repeat(64) }));
                    return new Response(JSON.stringify(list), { status: 200 });
                }
                return new Response(JSON.stringify(rows.map(([k]) => k.slice(store.length + 1))), { status: 200 });
            }
            const store = pathPart.slice(0, slash);
            const key = decodeURIComponent(pathPart.slice(slash + 1));
            if (method === "PUT") {
                kvs.set(store + "/" + key, String(init.body));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = kvs.get(store + "/" + key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        return new Response(null, { status: 404 });
    };

    const page = loadPageRuntime({ indexedDB: idb, fetchImpl: tamperedFetch });
    await page.WorldStore.init();
    assert.equal(page.WorldStore.isNative(), false, "校验不通过时必须回退浏览器库");
    const importId = await page.WorldRepository.stagePackImport("w-corrupt-check",false,[{cityId:"1",record:{title:"回退布局"}}]);
    await page.WorldStore.save(page.WorldStore.list().map(item => item.key === "w-corrupt-check" ? {...item,importId} : item));
    await page.WorldRepository.resumePackImports(importId);
    const layouts = idb.dbs.get("world-atlas-city-layouts-v3").get("layouts");
    assert.equal([...layouts.values()][0].title, "回退布局");
    assert.equal(kvs.has("meta/native-source-v1"), false, "校验不通过时绝不能写入完成标记");
    assert.equal(idb.dbs.get("planet-worlds-1.4.3").get("state").get("worlds").length, 1, "浏览器库数据必须完好保留");
});

test("并发调用 ensureNativePrimary 受单飞锁保护，不产生重复搬运或冲突", async () => {
    const idb = createFakeIndexedDB({});
    const kvs = new Map();
    let putCount = 0;
    const mockFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url === "/__planet_data__/blob") return new Response("[]", { status: 200 });
        if (url.startsWith("/__planet_data__/kv/")) {
            const rest = url.slice("/__planet_data__/kv/".length);
            const [pathPart, query] = rest.split("?");
            const slash = pathPart.indexOf("/");
            if (slash < 0) {
                const store = pathPart;
                const rows = [...kvs.entries()].filter(([k]) => k.startsWith(store + "/"));
                if (query === "values=1") {
                    const list = rows.map(([k, v]) => ({ key: k.slice(store.length + 1), value: v, sha256: sha256(Buffer.from(v, "utf8")) }));
                    return new Response(JSON.stringify(list), { status: 200 });
                }
                return new Response(JSON.stringify(rows.map(([k]) => k.slice(store.length + 1))), { status: 200 });
            }
            const store = pathPart.slice(0, slash);
            const key = decodeURIComponent(pathPart.slice(slash + 1));
            if (method === "PUT") {
                putCount++;
                kvs.set(store + "/" + key, String(init.body));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = kvs.get(store + "/" + key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        return new Response(null, { status: 404 });
    };

    const page = loadPageRuntime({ indexedDB: idb, fetchImpl: mockFetch });
    const sample = [{ key: "concurrent-1", name: "并发世界", engineVersion: "1.4.11", rulesVersion: "hv1" }];
    const [r1, r2, r3] = await Promise.all([
        page.WorldRepository.ensureNativePrimary({ worlds: sample }),
        page.WorldRepository.ensureNativePrimary({ worlds: sample }),
        page.WorldRepository.ensureNativePrimary({ worlds: sample }),
    ]);
    assert.equal(r1.active, true);
    assert.equal(r1.verified, true);
    assert.strictEqual(r1, r2, "并发调用应共享单飞结果");
    assert.strictEqual(r2, r3);
    assert.equal(putCount, 4, "仅写入 worlds + entity + version + meta 标记各一次，无重复并发写");
});

test("目录切换或租约被接替后旧窗口不可继续写入或释放新租约", async () => {
    const indexedDB = createFakeIndexedDB({});
    let currentDir = "first";
    const fetchImpl = async url => {
        if (url.endsWith("/ping")) return new Response("ok");
        if (url.endsWith("/location")) return Response.json({currentDir});
        return new Response(null, {status:404});
    };
    const repo = loadPageRuntime({indexedDB, fetchImpl}).WorldRepository;
    await repo.captureDirectory();
    await repo.assertWritable();
    currentDir = "second";
    await assert.rejects(repo.assertWritable(), /位置已改变/);
    currentDir = "first";
    const replacement = {owner:"other",expires:Date.now()+120000};
    const key = "lock/planet-storage";
    let meta;
    await assert.rejects(repo.withStorageLease(async () => {
        await repo.assertWritable();
        meta = indexedDB.dbs.get("planet-world-repository-v1").get("meta");
        meta.get(key).expires = 0;
        await assert.rejects(repo.withStorageLease(async () => {}), /其他窗口/);
        meta.set(key, replacement);
        await assert.rejects(repo.assertWritable(), /租约已失效/);
    }), /租约已失效/);
    assert.equal(meta.get(key), replacement);
});

test("首次迁移在盘点资源期间切换目录，不能将旧列表写入新目录", async () => {
    const indexedDB = createFakeIndexedDB({
        "planet-worlds-1.4.3": { state: [["worlds", [{ key: "browser-only" }]]] },
    });
    let currentDir = "A";
    const writes = [];
    const fetchImpl = async (url, init = {}) => {
        if (url.endsWith("/ping")) return new Response("ok");
        if (url.endsWith("/location")) return Response.json({ currentDir });
        if (init.method === "PUT") {
            writes.push([currentDir, url]);
            return new Response(null, { status: 201 });
        }
        if (url.endsWith("/world-store/worlds")) return Response.json([{ key: currentDir }]);
        if (url.endsWith("/blob")) {
            currentDir = "B";
            return Response.json([]);
        }
        if (/\/kv\/[^/]+$/.test(url)) return Response.json([]);
        return new Response(null, { status: 404 });
    };
    const page = loadPageRuntime({ indexedDB, fetchImpl });
    await assert.rejects(page.WorldStore.init(), /位置已改变/);
    assert.equal(currentDir, "B");
    assert.deepEqual(writes, []);
});

test("首次原生迁移区分缺失的旧库与打开、占用、读取故障", async () => {
    for (const fault of ["error", "blocked", "read", "missing"]) {
        let closed = false;
        const indexedDB = { open() {
            const request = { error: Error(fault), result: {
                close() { closed = true; },
                objectStoreNames: { contains: () => true },
                transaction() {
                    const tx = { error: Error("read"), objectStore: () => ({ get: () => ({}) }) };
                    queueMicrotask(() => tx.onerror());
                    return tx;
                }
            }};
            queueMicrotask(() => {
                if (fault === "missing") { request.onupgradeneeded(); request.onerror(); }
                else if (fault === "blocked") { request.onblocked(); request.onsuccess(); }
                else if (fault === "read") request.onsuccess();
                else request.onerror();
            });
            return request;
        }};
        const page = loadPageRuntime({ indexedDB });
        const attempts = [];
        page.WorldRepository = {
            detectNative: async () => true, withNativeInitLock: work => work(),
            async captureDirectory() {}, async assertWritable() {},
            async ensureNativePrimary(state) {
                attempts.push(state.unreadable);
                throw Error("migration checkpoint");
            }
        };
        await assert.rejects(page.WorldStore.init(), /migration checkpoint/);
        assert.deepEqual(attempts, [fault !== "missing"], fault);
        if (fault !== "error") assert.ok(closed, fault);
    }
});
