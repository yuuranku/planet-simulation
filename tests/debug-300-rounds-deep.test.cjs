"use strict";
// 第 201–300 轮深度 Debug 回归测试套件：
// 覆盖前批 R2 联动闭环 + 战区 G（WASM/快照/世界包/模拟核心）+ 战区 H（3D地球/3D地形与城景/2D城图/2D渲染/触控）+ 战区 I（社会经济/历史/UI面板/跨端启动器）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function fakeIndexedDB() {
    const stores = new Map();
    function makeStore(name) {
        if (!stores.has(name)) stores.set(name, new Map());
        const data = stores.get(name);
        return {
            _tx: null,
            put(value, key) { this._run(() => { data.set(key, value); }); },
            get(key) {
                const req = { result: undefined, onsuccess: null, onerror: null };
                this._run(() => { req.result = structuredClone(data.get(key)); req.onsuccess?.(); });
                return req;
            },
            delete(key) { this._run(() => { data.delete(key); }); },
            _run(fn) {
                const tx = this._tx;
                tx._pending++;
                setTimeout(() => {
                    fn();
                    tx._pending--;
                    if (tx._pending === 0 && tx.oncomplete) tx.oncomplete();
                }, 0);
            }
        };
    }
    return {
        open() {
            const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
            const db = {
                objectStoreNames: { contains: (n) => stores.has(n) },
                createObjectStore: (n) => { makeStore(n); },
                transaction: (name) => {
                    const tx = { _pending: 0, oncomplete: null, onerror: null, onabort: null, error: null };
                    const store = makeStore(name);
                    store._tx = tx;
                    tx.objectStore = () => store;
                    return tx;
                },
                close() {}
            };
            req.result = db;
            setTimeout(() => { req.onupgradeneeded?.(); req.onsuccess?.(); }, 0);
            return req;
        }
    };
}

function loadScript(rel, extra = {}) {
    const code = read(rel);
    const sandbox = {
        console, setTimeout, clearTimeout, queueMicrotask, URL, Blob, Response, AbortController,
        TextEncoder, TextDecoder,
        crypto: globalThis.crypto, btoa: globalThis.btoa, atob: globalThis.atob,
        CompressionStream: globalThis.CompressionStream, DecompressionStream: globalThis.DecompressionStream,
        Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray,
        ArrayBuffer, DataView, Map, Set, WeakMap, WeakSet, Object, Array, JSON, Math, Number, String, Boolean, Promise, Error, TypeError, RangeError,
        ...extra
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { filename: path.basename(rel) });
    return sandbox;
}

// =========================================================================
// 1. 行为实测：战区 G —— 快照稀疏数组/附加属性保真、gzip 安全门禁、只读锁与目录锁
// =========================================================================

test("G-07: WorldSnapshot preserves sparse array holes and extra array properties", async () => {
    const sb = loadScript("site/engine/core/world-snapshot.js", { indexedDB: fakeIndexedDB() });
    const sparse = [];
    sparse[0] = "alpha";
    sparse[4] = "omega";
    sparse.tag = "custom-meta";
    sparse.count = 7;
    const big = new Float32Array(12000);
    big[500] = 3.25;
    const world = {
        K: { sparse, big, small: new Uint8Array([1, 2, 3]) },
        Hy: {}, Cl: {}, Cv: {}, Hc: {}, generationMs: 12
    };

    await sb.WorldSnapshot.save("sig-sparse", world);

    const loaded = await sb.WorldSnapshot.read("sig-sparse");
    assert.ok(loaded && loaded.K, "snapshot should restore via read()");
    assert.equal(loaded.K.sparse.length, 5);
    assert.equal(0 in loaded.K.sparse, true);
    assert.equal(1 in loaded.K.sparse, false, "sparse hole at index 1 must stay a hole");
    assert.equal(loaded.K.sparse[4], "omega");
    assert.equal(loaded.K.sparse.tag, "custom-meta");
    assert.equal(loaded.K.sparse.count, 7);
    assert.equal(loaded.K.big[500], 3.25);
});

test("G-02: WorldSnapshot rejects gzip payload when DecompressionStream is unavailable instead of returning garbage", async () => {
    const idb = fakeIndexedDB();
    const sbWrite = loadScript("site/engine/core/world-snapshot.js", { indexedDB: idb });
    const big = new Float32Array(12000);
    big[10] = 9.5;
    await sbWrite.WorldSnapshot.save("sig-gz", { K: { hello: "world", big }, Hy: {}, Cl: {}, Cv: {}, Hc: {}, generationMs: 1 });

    // 无 DecompressionStream 环境下读回已被 gzip 压缩的快照必须显式拒绝而非透传乱码
    const sbNoDecomp = loadScript("site/engine/core/world-snapshot.js", {
        indexedDB: idb,
        DecompressionStream: undefined
    });
    await assert.rejects(
        () => sbNoDecomp.WorldSnapshot.read("sig-gz"),
        /不支持\s*gzip\s*解压/
    );
});

test("R2-03 & R2-02: WorldSnapshot setReadOnly blocks save and setDirectory locks directory header", async () => {
    const seenHeaders = [];
    const fakeFetch = async (url, init = {}) => {
        seenHeaders.push({ url: String(url), method: init.method || "GET", headers: init.headers || {} });
        if (String(url).includes("/ping")) return new Response("ok", { status: 200, headers: { "X-Planet-Storage-Layout": "v2" } });
        if (String(url).includes("/location")) return new Response(JSON.stringify({ currentDir: "C:\\AutoDir" }), { status: 200 });
        if (String(url).includes("/snapshot/pack")) return new Response("conflict", { status: 409, headers: { "X-Planet-Conflict": "world-deleted" } });
        return new Response("", { status: 404 });
    };
    const sb = loadScript("site/engine/core/world-snapshot.js", {
        indexedDB: fakeIndexedDB(),
        fetch: fakeFetch
    });
    sb.WorldSnapshot.setDirectory("D:\\LockedDir");
    await assert.rejects(
        () => sb.WorldSnapshot.save("k1\x001.7.4.0\x00r4|x", { K: { a: 1 }, Hy: {}, Cl: {}, Cv: {}, Hc: {}, generationMs: 1 }, undefined, { creating: true }),
        /世界已被删除/
    );
    const packCall = seenHeaders.find((c) => c.url.includes("/snapshot/pack"));
    assert.ok(packCall, "should call V2 snapshot pack endpoint");
    assert.equal(decodeURIComponent(packCall.headers["X-Planet-Directory"]), "D:\\LockedDir");
    assert.equal(packCall.headers["X-Planet-World-Create"], "1");

    // 切只读后禁止继续发起写入请求并显式抛错
    const beforeCount = seenHeaders.filter((c) => c.method === "PUT").length;
    sb.WorldSnapshot.setReadOnly(true);
    await assert.rejects(
        () => sb.WorldSnapshot.save("k2\x001.7.4.0\x00r4|x", { K: { a: 2 }, Hy: {}, Cl: {}, Cv: {}, Hc: {}, generationMs: 1 }),
        /停止写入/
    );
    const afterCount = seenHeaders.filter((c) => c.method === "PUT").length;
    assert.equal(afterCount, beforeCount, "setReadOnly(true) must prevent any further PUT requests");
});

// =========================================================================
// 2. 行为实测：战区 G —— 世界包校验（损坏 CRC32 / 非法 evidencePhotos）
// =========================================================================

test("G-04 & G-06: WorldPackage rejects corrupted ZIP CRC32 and invalid evidencePhotos", async () => {
    const sb = loadScript("site/engine/app/world-package.js");
    const WP = sb.WorldPackage;
    assert.ok(WP && typeof WP.encode === "function" && typeof WP.decode === "function");

    const fileObj = {
        engineVersion: "1.7.4.0",
        rulesVersion: "r4",
        name: "测试星",
        state: { seed: 42 },
        people: [],
        markers: [],
        names: {},
        evidence: null,
        evidencePhotos: {}
    };
    const blob = await WP.encode(fileObj, { get: async () => null }, null);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    // 篡改 ZIP 数据区中的字节，触发 CRC32 校验失败
    const tampered = bytes.slice();
    tampered[Math.min(tampered.length - 1, 80)] ^= 0xff;
    await assert.rejects(
        () => WP.decode(new Blob([tampered]), { engineVersion: "1.7.4.0", rulesVersion: "r4" }),
        /损坏|校验|解压|CRC|无法/i
    );

    // 验证 evidencePhotos 非普通对象数组被拒绝
    const badFile = { ...fileObj, evidencePhotos: ["not-a-map"] };
    const badBlob = await WP.encode(badFile, { get: async () => null }, null);
    await assert.rejects(
        () => WP.decode(badBlob, { engineVersion: "1.7.4.0", rulesVersion: "r4" }),
        /照片|无效|格式/i
    );
});

// =========================================================================
// 3. 行为实测：战区 G —— Ocean.fishery 最小堆 Dijkstra 正常产出无 NaN
// =========================================================================

test("G-14: Ocean.fishery runs binary min-heap Dijkstra cleanly without NaN", () => {
    const sb = loadScript("site/engine/core/ocean.js");
    const W = 16, H = 8, N = W * H, cW = 8, cH = 4;
    const marineClass = new Uint8Array(N);
    const domain = new Uint8Array(cW * cH);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const isLand = y >= 3 && y <= 4 && x >= 6 && x <= 9;
        marineClass[y * W + x] = isLand ? 0 : ((10 << 4) | 2);
    }
    domain[1 * cW + 2] = 1;
    domain[2 * cW + 2] = 1;
    const geo = {
        geoV: 2,
        identity: { W, H, cW, cH, radius: 6371 },
        ports: {
            count: 2,
            cell: Uint32Array.from([2 * W + 4, 4 * W + 4]),
            waterCell: Uint32Array.from([2 * W + 3, 4 * W + 3]),
            channelDepthM: Float32Array.from([8, 8]),
            iceMonthMask: Uint16Array.from([0, 0]),
            score: Uint8Array.from([200, 160])
        },
        coarse: {
            iceMonthMask: new Uint16Array(cW * cH)
        },
        surface: {
            marineClass
        }
    };
    const supply = sb.Ocean.fishery(geo, domain, 2);
    assert.ok(supply instanceof Float64Array && supply.length === domain.length);
    for (let i = 0; i < supply.length; i++) {
        assert.ok(Number.isFinite(supply[i]) && supply[i] >= 0, `supply[${i}] must be finite non-negative`);
    }
    assert.ok(supply[1 * cW + 2] > 0, "coastal fishing port should harvest positive supply");
});

// =========================================================================
// 4. 行为实测：战区 H —— TerrainRoads.routes 端点不丢 + 零长退化段无 NaN
// =========================================================================

test("H-10: TerrainRoads.routes preserves endpoints and handles degenerate zero-length segments", () => {
    const sb = loadScript("site/engine/app/terrain-roads.js");
    const TR = vm.runInContext("TerrainRoads", sb);
    assert.ok(TR && typeof TR.routes === "function");
    const raw = Float32Array.from([0, 0, 0, 0, 5, 2, 10, 0, 10, 0, 15, 3]);
    const built = TR.routes({
        visible: { left: -10, right: 100, top: -10, bottom: 100 },
        lines: { trunk: [raw], regional: [], local: [] },
        rail: [],
        bridges: [],
        level: 2,
        zoom: 12
    }, 100);
    assert.ok(Array.isArray(built) && built.length === 1);
    const out = built[0].points;
    assert.ok(out.length >= 4);
    for (let i = 0; i < out.length; i++) {
        assert.ok(Number.isFinite(out[i]), `curve output[${i}] must be finite`);
    }
    assert.equal(out[0], 0);
    assert.equal(out[1], 0);
    assert.equal(out[out.length - 2], 15);
    assert.equal(out[out.length - 1], 3);
});

// =========================================================================
// 5. 行为实测：战区 I —— HumanPopulation 极值防 NaN + CultureExt 空库安全与缓存刷新
// =========================================================================

test("I-10: HumanPopulation guards extreme stage and zero population against NaN", () => {
    const sb = loadScript("site/engine/core/human-population.js", {
        ResourceRules: {
            needs: [
                { id: "food", label: "口粮" },
                { id: "cloth", label: "布帛" },
                { id: "tools", label: "器物" }
            ],
            householdNeeds: Array.from({ length: 7 }, () => ({ food: 1, cloth: 1.2, tools: 0.9 }))
        }
    });
    const HP = sb.HumanPopulation;
    assert.ok(HP && typeof HP.strataNeeds === "function");

    const zeroNeeds = HP.strataNeeds({ population: 0, counts: [0, 0, 0, 0, 0, 0, 0] });
    for (const [k, v] of Object.entries(zeroNeeds)) {
        assert.ok(Number.isFinite(v), `strataNeeds(${k}) for pop=0 must be finite, got ${v}`);
    }
    const hpSrc = read("src/society/human-population.ts");
    assert.match(hpSrc, /Math\.max\(0,\s*Math\.min\(8,\s*sample\.stage\)\)/);
    assert.match(hpSrc, /if\s*\(pop\s*<=\s*0\)/);
});

test("I-19: CultureExt handles empty name pools without NaN and refreshes bareName cache on library update", () => {
    const sb = loadScript("site/engine/core/culture-ext.js", {
        CULTURE_LIBRARIES: [{ id: "libA", n: { states: ["秦"] } }]
    });
    const CE = sb.CultureExt;
    assert.equal(CE.bareName("东秦"), "秦");
    assert.equal(CE.bareName("东夏"), "东夏");

    // 动态添加自定义文化库国名后，缓存必须自动失效刷新
    sb.CULTURE_LIBRARIES.push({ id: "libCustom", n: { states: ["夏"] } });
    assert.equal(CE.bareName("东夏"), "夏");

    // 空数组库调用 personName 不得产生 NaN 或抛错
    const res = CE.personName({ id: "empty", x: { family: "sinitic", people: { given: [], surnames: [], twoChar: 0.5 } } }, () => 0.3, {});
    assert.equal(typeof res.given, "string");
    assert.equal(typeof res.surname, "string");
});

// =========================================================================
// 6. 全仓代码防线守门（201–300 轮 R2 / G / H / I 关键不变量）
// =========================================================================

test("G-08: Every WASM *_buffer(...) pointer extraction applies >>> 0 unsigned shift", () => {
    const files = [
        "src/coast-field.ts",
        "src/sim/parts/hydro/01-body.ts",
        "src/sim/parts/planet/14-body.ts",
        "src/sim/parts/noise/01-body.ts",
        "src/sim/parts/climate/01-body.ts",
        "src/sim/parts/climate/02-body.ts",
        "src/sim/parts/climate/03-body.ts",
    ];
    for (const rel of files) {
        const text = read(rel);
        const rawCalls = text.match(/\w+_buffer\([^)]*\)(?!\s*>>>\s*0)/g) || [];
        const unshifted = rawCalls.filter((m) => !/:\s*number/.test(m) && !/\(slot\b|\(kind\b|\(index\b|\(id\b/.test(m));
        assert.deepEqual(unshifted, [], `${rel} contains unshifted WASM *_buffer() calls: ${unshifted.join(", ")}`);
    }
});

test("R2 & G/H/I regression guards remain intact in source and built assets", () => {
    // R2-01/02/04/10/11
    assert.match(read("server-go/main.go"), /writeGate\s+sync\.RWMutex/);
    assert.match(read("server-go/main.go"), /worldDataPrefix\s*\+\s*"ping"/);
    assert.match(read("server-go/storage_config.go"), /h\.writeGate\.Lock\(\)/);
    assert.match(read("server-go/storage_config.go"), /h\.deletedWorlds\s*=\s*nil/);
    assert.match(read("server-go/world_folders.go"), /X-Planet-World-Create/);
    assert.match(read("server-go/world_folders.go"), /pruneStaleSnapshotStagingFiles/);
    assert.match(read("server-go/selfextract.go"), /acquireExtractLockWithErr/);
    assert.match(read("site/__mods/sw.js"), /204|304/);
    assert.match(read("android/src/cn/planet/world/MainActivity.java"), /DocumentsContract\.deleteDocument/);

    // R2-03/05/06/07/08/09/13
    assert.match(read("src/ui/world-repository.ts"), /snapshotReadOnly/);
    assert.match(read("src/ui/world-repository.ts"), /snapshotDirectory/);
    assert.match(read("site/engine/evidence/evidence.js"), /cancelActiveDrag/);
    assert.match(read("site/engine/evidence/evidence.js"), /definitiveMissing/);
    assert.match(read("src/ui/parts/main/03-body.ts"), /buildMemoryWorldRecord/);
    assert.match(read("src/ui/parts/main/01-body.ts"), /discardGlobeMain\(\)/);
    assert.match(read("src/ui/creation-coast-worker.ts"), /job,\s*mask,\s*field/);
    assert.match(read("src/ui/parts/creation-studio/04-body.ts"), /coastInFlight/);
    assert.match(read("src/ui/terrain-analysis.ts"), /consecutiveWorkerFailures/);
    assert.match(read("src/society/parts/polity/33-body.ts"), /'looseUntil'/);
    assert.match(read("src/society/parts/polity/25-body.ts"), /const bc = bigCity\(best, y\)/);

    // 战区 H
    assert.match(read("src/ui/parts/map/03-body.ts"), /this\.resetPointers\s*=\s*resetPointers/);
    assert.match(read("src/ui/parts/map/02-body.ts"), /guard\s*<\s*4096/);
    assert.match(read("src/citygen/app.ts"), /function safeUUID/);
    assert.match(read("src/citygen/city-map.ts"), /function safeUUID/);
    assert.match(read("src/globe/globe-celestial.js"), /setDayNightPreview/);
    assert.match(read("site/engine/globe/globe-magic.js"), /setDayNightPreview/);
    assert.match(read("src/ui/parts/main/02-body.ts"), /antipodal/);

    // 战区 I
    assert.match(read("src/ui/military-panel.ts"), /function hydrateReports/);
    assert.match(read("src/ui/military-map.ts"), /hydrateReports\?\.\(panel\)/);
    assert.doesNotMatch(read("src/society/history/dejure.ts"), /\*\s*65536|\/\s*65536|%\s*65536/);
    assert.doesNotMatch(read("src/society/history/regions.ts"), /\*\s*65536|\/\s*65536|%\s*65536/);
    assert.doesNotMatch(read("src/society/history/apply.ts"), /\*\s*65536/);
    assert.doesNotMatch(read("src/ui/parts/timeline/01-body.ts"), /\*\s*65536/);
    assert.match(read("src/ui/person.ts"), /app\.people\s*=\s*prevPeople/);
    assert.match(read("src/ui/mobile.ts"), /vis\('tlRel'\)/);
    assert.match(read("src/society/human-anchors.ts"), /if\s*\(ny\s*<\s*0\s*\|\|\s*ny\s*>=\s*H\)/);
});
