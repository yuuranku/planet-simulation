"use strict";
// 第 301–400 轮超深水区 Debug 回归测试套件：
// 覆盖战区 R3（前批 201–300 轮全链路反查联动 Bug）+ 战区 J（城镇实景/3D城景/2D城图）+ 战区 K（地理模拟/渲染/导出/首页与资料库）+ 战区 L（外壳/模组/社会经济/历史/人物/军事/跨端启动器）。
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
            getAllKeys() {
                const req = { result: [], onsuccess: null, onerror: null };
                this._run(() => { req.result = [...data.keys()]; req.onsuccess?.(); });
                return req;
            },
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
        _stores: stores,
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
        TextEncoder, TextDecoder, WebAssembly,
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
// 1. 行为实测：R3-02 & R3-15 —— WorldSnapshot 无 AB-BA 死锁、remove 受只读锁拦截、'as' 跳过 length
// =========================================================================

test("R3-02 / R3-15: WorldSnapshot remove enforces assertWritable and save avoids lock deadlock", async () => {
    let writable = true;
    const idb = fakeIndexedDB();
    const repo = {
        isNative: () => true,
        isV2Layout: () => false,
        assertWritable: async () => {
            if (!writable) throw new Error("storage migrating (503)");
        },
        getKV: async () => ({ found: false, value: null }),
        putKV: async () => {},
        deleteKV: async () => {},
        listKV: async () => [],
        getBlob: async () => null,
        putBlob: async () => {},
        deleteBlob: async () => {}
    };
    const sb = loadScript("site/engine/core/world-snapshot.js", {
        indexedDB: idb,
        WorldRepository: repo
    });
    const WS = sb.WorldSnapshot;
    assert.ok(WS, "WorldSnapshot should load");

    // 1. 并发连续两次 save（带自定义大数组 + 稀疏数组附加属性）应在超时前顺利完成且无 AB-BA 死锁
    const makePayload = (seed) => {
        const arr = [];
        arr[0] = "first";
        arr[3] = "fourth";
        arr.meta = "ok-" + seed;
        return {
            cfg: { seed },
            elev: new Float32Array(256).fill(seed),
            sparse: arr
        };
    };
    const key = "w-deadlock-test\x001.7.4.0\x00r4|1";
    const p1 = WS.save(key, makePayload(1), null, null);
    const p2 = WS.save(key, makePayload(2), null, null);
    await Promise.race([
        Promise.all([p1, p2]),
        new Promise((_, rej) => setTimeout(() => rej(new Error("WorldSnapshot.save AB-BA deadlock detected")), 3000))
    ]);

    // 2. 切只读迁移状态时 remove() 必须立即抛错拒绝，不静默越权删除
    WS.setReadOnly(true);
    await assert.rejects(
        () => WS.remove(key),
        /存档目录已切换|停止写入/,
        "WorldSnapshot.remove must reject when read-only migration lock is active"
    );
    WS.setReadOnly(false);
});

// =========================================================================
// 2. 行为实测：K-01 —— WorldAssets 原生真源写入失败必须抛错，绝不静默降级写 IDB
// =========================================================================

test("K-01: WorldAssets.put rejects when native storage fails and never silently falls back to IDB", async () => {
    const idb = fakeIndexedDB();
    let writable = true;
    let nativeFail = true;
    const repo = {
        isNative: () => true,
        detectNative: async () => true,
        assertWritable: async () => {
            if (!writable) throw new Error("read-only migrating");
        },
        nativePutBlob: async () => {
            if (nativeFail) throw new Error("503 native write failed");
            return true;
        },
        nativeGetBlob: async () => null,
        nativeDeleteBlob: async () => true
    };
    const sb = loadScript("site/engine/app/world-assets.js", {
        indexedDB: idb,
        WorldRepository: repo
    });
    const WA = sb.WorldAssets;
    assert.ok(WA, "WorldAssets should load");

    const sampleBlob = new Blob(["terrain-payload"], { type: "application/octet-stream" });
    await assert.rejects(
        () => WA.put(sampleBlob),
        /503 native write failed/,
        "WorldAssets.put must propagate native write failure"
    );
    const assetsStore = idb._stores.get("assets");
    assert.equal(assetsStore ? assetsStore.size : 0, 0, "IDB must not receive orphaned copy after native write failure");

    writable = false;
    nativeFail = false;
    await assert.rejects(
        () => WA.del("a".repeat(64)),
        /read-only migrating/,
        "WorldAssets.del must respect assertWritable"
    );
});

// =========================================================================
// 3. 行为实测：K-11 —— TerrainAnalysis fineLakes 含非 0/1 字节时 WASM 与 JS 兜底结果 100% 一致
// =========================================================================

test("K-11: TerrainAnalysis normalizes non-binary fineLakes bytes so WASM matches JS fallback", async () => {
    const wasmBytes = fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm"));
    class FakeHTMLScriptElement {
        constructor(src) { this.src = src; }
    }
    const scriptEl = new FakeHTMLScriptElement("http://127.0.0.1/engine/app/terrain-analysis.js?build=180010");
    const sb = loadScript("site/engine/app/terrain-analysis.js", {
        HTMLScriptElement: FakeHTMLScriptElement,
        document: { currentScript: scriptEl },
        fetch: async () => ({
            ok: true,
            status: 200,
            clone() { return this; },
            async arrayBuffer() { return wasmBytes.buffer.slice(wasmBytes.byteOffset, wasmBytes.byteOffset + wasmBytes.byteLength); }
        })
    });
    await sb.TerrainAnalysis.ready();

    // 构造 4x4 陆地网格，仅 (1,1) 对应的 2x2 细湖子格中放 1 个值为 255（或 2）的字节，其余 3 格为 0。
    // 修复前 Rust 直接把 u16::from(255) 相加 >= 2 错判成湖；修复后规范化为 0/1，计数为 1 < 2，应与 JS 一致判非湖。
    // 同时在 (2,2) 放 2 个值为 5 的子格，应正确判为湖。
    const W = 4, H = 4;
    const terrain = new Float32Array(W * H).fill(100);
    const fineLakes = new Uint8Array(W * H * 4);
    const stride = W * 2;
    fineLakes[1 * 2 * stride + 1 * 2] = 255; // 单子格非零 -> 不应成湖
    fineLakes[2 * 2 * stride + 2 * 2] = 5;
    fineLakes[2 * 2 * stride + 2 * 2 + 1] = 7; // 双子格非零 -> 应成湖

    const res = sb.TerrainAnalysis.analyze({ W, H, terrain, fineLakes });
    assert.equal(res.lake[1 * W + 1], 0, "single fineLake byte=255 must not form a lake");
    assert.equal(res.lake[2 * W + 2], 1, "two non-zero fineLake bytes must form a lake");
    assert.equal(res.lakeN, 1, "exact lake cell count should be 1");
});

// =========================================================================
// 4. 行为实测：K-07 —— ExportWorker SVG 注入转义与 hydro.regime 越界安全回退
// =========================================================================

test("K-07: ExportWorker escapes dynamic attributes and guards out-of-range hydro regimes", async () => {
    let posted = null;
    const sb = loadScript("site/engine/app/export-worker.js", {
        postMessage(msg) {
            if (msg && (msg.type === "done" || msg.type === "error")) posted = msg;
        }
    });
    const w = 8, h = 4;
    const field = new Float32Array(w * h);
    for (let i = 0; i < field.length; i++) field[i] = (i % w) < 4 ? -20 : 120;
    const lake = new Uint8Array(w * h);
    lake[5] = 1;
    const pts = new Float32Array([
        5, 1, 50, 0, 0, 0, 0,
        6, 2, 60, 0, 0, 0, 0
    ]);
    const offs = new Int32Array([0, 2]);
    const tiers = new Uint8Array([0]);
    sb.onmessage({
        data: {
            w, h, field, lake,
            levels: [
                { v: 0, label: '海<陆>"0"', short: '0', color: '#112233" onclick="alert(1)' },
                { v: 50, label: '高地', short: '50', color: '#445566' }
            ],
            opts: {
                scale: 1, tol: 0.2, minArea: 0.1, smooth: false, lines: true, lineW: 0.5,
                coast: true, legend: true, graticule: 0, shift: 0,
                baseColor: '#000"><script>bad</script>', baseLabel: '基准',
                lakeColor: '#abc" onload="x',
                title: '测试<图>', desc: '描述', scaleNote: '比例',
                smallLakes: null,
                riverW: 0.5,
                rivers: { pts, offs, tiers, qth: 10, maxTier: 2, widths: null, measuredStrokes: {} },
                hydro: {
                    regime: new Uint8Array([99]),
                    colors: ['#123456'],
                    labels: ['常年河'],
                    springs: { count: 0, cell: new Int32Array(0), flow: new Uint8Array(0), kind: new Uint8Array(0) }
                },
                belts: [{
                    id: 'b1"x',
                    name: '矿带',
                    resource: 'gold"><evil',
                    ink: '#ff0" onerror="1',
                    cell: 5,
                    side: 2,
                    scores: new Float32Array([200, 200, 200, 200])
                }]
            }
        }
    });
    assert.ok(posted && posted.type === "done" && posted.blob, "SVG build should succeed");
    const svgText = await posted.blob.text();
    assert.ok(!svgText.includes("<script>"), "raw <script> must be escaped");
    assert.ok(!svgText.includes('onclick="alert(1)"'), "raw onclick attribute breakout must be escaped");
    assert.ok(!svgText.includes('onload="x"'), "lakeColor attribute breakout must be escaped");
    assert.ok(!svgText.includes('onerror="1"'), "belt.ink attribute breakout must be escaped");
    assert.ok(!svgText.includes('stroke="undefined"'), "out-of-range regime color must fall back safely");
    assert.ok(!svgText.includes('inkscape:label="undefined"'), "out-of-range regime label must fall back safely");
    assert.ok(svgText.includes('inkscape:label="其他流域"'), "out-of-range regime should use fallback label");
});

// =========================================================================
// 5. 行为实测：L-06 —— wonderHarvest 必须把完好改宗奇观 (now === 'convert') 纳入农业增益
// =========================================================================

test("L-06: wonderHarvest applies full agricultural bonus for converted intact wonders via rebuildWondersOnly", () => {
    const ledger = {
        foodProduction: new Float64Array([0, 100]),
        foodAvailable: new Float64Array([0, 100]),
        foodAfterFort: new Float64Array([0, 100]),
        foodDemand: new Float64Array([0, 80]),
        unitCost: new Float64Array([0, 1]),
        cropFood: new Float64Array([0, 100]),
        farmGain: new Float64Array([0, 0]),
        farmBonus: new Float64Array([0, 0]),
        farmWorks: {},
        summary: { unmet: 0 }
    };
    const sb = loadScript("site/engine/core/history/apply.js", {
        HistoryWonders: {
            build: () => ({
                wonders: [{ id: "w1", proto: "garden-floating", name: "改宗悬园", r: 1, done: 4100, now: "convert" }],
                lists: [],
                events: []
            })
        },
        HumanEconomy: {
            snapshotFood: (_y, eco) => ({ totalProduction: eco.foodProduction[1] })
        }
    });
    const applyMod = sb.HistoryApply;
    assert.ok(applyMod && typeof applyMod.rebuildWondersOnly === "function", "HistoryApply.rebuildWondersOnly should exist");

    const Cv = { wonders: [], works: [] };
    const world = { P: {}, Cl: {}, Hy: {}, Cv, cfg: { seed: 42 } };
    const Hc = { D: { E: 4500 }, R: { nR: 1 }, Pol: { human: { economy: ledger, snapshots: [] } } };
    applyMod.rebuildWondersOnly(world, Hc, 42);
    const nextEco = Hc.Pol.human.economy;
    assert.ok(nextEco.farmBonus[1] > 0.1, `expected converted wonder farmBonus > 0.1, got ${nextEco.farmBonus[1]}`);
    assert.ok(nextEco.farmGain[1] > 10, `expected converted wonder farmGain > 10, got ${nextEco.farmGain[1]}`);
});

// =========================================================================
// 6. 源码与构建产物防线守门：R3 / J / K / L 全战区 53 项核心回归断言
// =========================================================================

test("R3 regression defenses: Go/Snapshot/Coast/Map/Evidence/TerrainAnalysis/Polity", () => {
    const wfGo = read("server-go/world_folders.go");
    const manifestIdx = wfGo.indexOf('case "snapshot/manifest":');
    assert.ok(manifestIdx > 0, 'V2 snapshot/manifest route should exist');
    const manifestBlock = wfGo.slice(manifestIdx, manifestIdx + 12000);
    assert.match(manifestBlock, /case http\.MethodDelete:[\s\S]*?if !h\.enterWrite\(w\)/, "R3-01: DELETE /snapshot/manifest must enterWrite");
    const scGo = read("server-go/storage_config.go");
    assert.match(scGo, /runtime\.GOOS == "windows" && errors\.As\(err, &errno\) && errno == syscall\.Errno\(17\)/, "R3-05: Windows errno 17 scoped to GOOS==windows");
    assert.ok(scGo.includes("if finalStatErr == nil") && scGo.includes("oldBakSaved"), "R3-06: replaceFileAtomic must preserve unique .bak when final is missing");
    const seGo = read("server-go/selfextract.go");
    assert.match(seGo, /info\.directoryID = probeDirectory\(client, base\)/, "R3-13: check the live data directory before reusing a server");
    assert.match(seGo, /directoryID == "" \|\| info\.directoryID != directoryID/, "R3-13: reject missing or mismatched storage");

    const snapJs = read("site/engine/core/world-snapshot.js");
    assert.ok(snapJs.includes("prop === 'length'") || snapJs.includes('prop === "length"'), "R3-15: decodeGraph skips length property");

    const csJs = read("site/engine/app/creation-studio.js");
    assert.ok(csJs.includes("coastPendingFull"), "R3-03: creation-studio preserves full-map coast refresh flag");

    const tvJs = read("site/engine/app/terrain-view.js");
    assert.ok(tvJs.includes("vectorCanvas: null"), "R3-04: planeMap owns isolated offscreen canvas fields");
    assert.ok(tvJs.includes("clearPendingReturnView"), "R3-10: TerrainView.stop clears pendingReturnView");

    const mapJs = read("site/engine/app/map.js");
    assert.ok(mapJs.includes("MP.clearWorld"), "R3-11: MapView exposes clearWorld");
    assert.ok(mapJs.includes("Object.hasOwn(this, 'vectorCanvas')") || mapJs.includes('Object.hasOwn(this, "vectorCanvas")'), "R3-04: render guards own vectorCanvas release");

    const evJs = read("site/engine/evidence/evidence.js");
    assert.ok(evJs.includes("rollbackCommit"), "R3-08: evidence uses token-verified rollbackCommit");
    assert.match(evJs, /function act\(a, t\)\s*\{\s*cancelActiveDrag\(\);/, "R3-08: evidence act cancels active drag first");

    const taJs = read("site/engine/app/terrain-analysis.js");
    assert.ok(taJs.includes("inFlightTimer"), "R3-09: TerrainAnalysis guards inFlightTask with watchdog timer");
    assert.ok(taJs.includes("normalizeFineLakes"), "K-11: TerrainAnalysis normalizes fineLakes before WASM");

    const repoJs = read("site/engine/app/world-repository.js");
    assert.ok(repoJs.includes("unbindSnapshotWorker"), "R3-07: WorldRepository exposes unbindSnapshotWorker");
    assert.ok(repoJs.includes("strictNativeKV('world-store', 'earth-previous')") || repoJs.includes('strictNativeKV("world-store", "earth-previous")'), "K-02: collectOrphans fail-closes on earth-previous");

    const polityJs = read("site/engine/core/history/polity.js");
    assert.ok(polityJs.includes("oldLooseUntil"), "R3-12: polity refines looseUntil inside govPeriods");
    assert.ok(polityJs.includes("handoverOwners"), "L-09: polity caps rollback for defeat handover/death parties");
});

test("J / K / L regression defenses: Town/Citygen/Render/Home/Export/Mods/Society/Launchers", () => {
    const skJs = read("site/engine/town/skeleton.js");
    assert.ok(skJs.includes("corridorPts.length >= 4"), "J-02: work-causeway validates corridorPts length and avoids in-place reverse");

    const tvTownJs = read("site/engine/town/town-view.js");
    assert.ok(tvTownJs.includes("var failedIds =") && tvTownJs.includes("!failedIds.has(id)"), "J-05: TownView tracks failedIds");
    assert.ok(tvTownJs.includes("clearOffscreen()") && tvTownJs.includes("bmp.close"), "J-06: TownView releases offscreen canvases and closes ImageBitmaps");

    const rnJs = read("site/engine/town/region-naturals.js");
    assert.ok(rnJs.includes("site?.metrics || {}"), "J-03: region-naturals guards missing metrics");
    const rlJs = read("site/engine/town/region-landscape.js");
    assert.ok(rlJs.includes("n?.metrics?.region===2"), "J-03: region-landscape guards missing metrics");

    const csSceneJs = read("site/engine/app/city-scene.js");
    assert.ok(csSceneJs.includes("gl.isContextLost()") && csSceneJs.includes("this.hydroTex"), "J-12: city-scene guards context loss and rebinds hydroTex");

    const homeJs = read("site/engine/app/home.js");
    assert.ok(homeJs.includes("worldCardKey") && homeJs.includes("planet-worlds-changed"), "K-05: home uses composite key and listens to cross-tab broadcasts");

    const deskJs = read("site/engine/app/library-desk.js");
    assert.ok(deskJs.includes("Promise.allSettled"), "K-15: library-desk uses Promise.allSettled");

    const xsJs = read("site/engine/app/export-studio.js");
    assert.ok(xsJs.includes("Math.ceil(36 * scaleMul)") && xsJs.includes("j.cancelPromise"), "K-06/K-12: export-studio scales POI clip margin and races cancelPromise");

    const modJs = read("site/engine/app/mod-manager.js");
    assert.ok(modJs.includes("hostConfirm") && modJs.includes("hostPrompt"), "L-04: mod-manager routes confirm/prompt through host window");

    const mainJs = read("site/engine/app/main.js");
    assert.ok(mainJs.includes("syncTradeDisplayNames"), "L-05: main syncs live country names into tradeDisplay");

    const lifeJs = read("site/engine/core/life.js");
    assert.ok(lifeJs.includes("allowDetour = true") && lifeJs.includes("const prevServing = serving"), "L-07/L-08: life.js clears serving on exile and disables detour for envoy");
    const milJs = read("site/engine/core/military.js");
    assert.ok(milJs.includes("event.type !== 'relief'") || milJs.includes('event.type !== "relief"'), "L-10: military.js dateRecord excludes relief from naval early shift");

    const pySrv = read("windows/server.py");
    assert.match(pySrv, /\btimeout\s*=\s*60\b/, "L-11: windows/server.py sets socket timeout");

    const javaMain = read("android/src/cn/planet/world/MainActivity.java");
    assert.ok(javaMain.includes("cleanupTempFilesOnce") && javaMain.includes(".bak"), "L-02: Android cleans .bak on deleteBlob and sweeps stale temp files");
    const javaMod = read("android/src/cn/planet/world/ModTransfer.java");
    assert.ok(javaMod.includes('API + " && " + API + ".cancel && " + API + ".cancel('), "L-03: Android ModTransfer cancels JS callback even when job==null");
});

test("Manual site/ source files maintain clean consistent line endings", () => {
    const lfOnly = [
        "site/engine/evidence/evidence.js",
        "site/app/site.js",
        "site/app/mod-navigation.js",
        "site/__mods/sw.js",
        "site/engine/app/world-assets.js"
    ];
    const crlfOnly = [
        "site/app/engine-bridge.js",
        "site/app/planet.js",
        "site/engine/globe/globe-magic.js",
        "site/engine/town/town-view.js",
        "site/engine/town/region-naturals.js",
        "site/engine/town/region-landscape.js"
    ];
    for (const rel of lfOnly) {
        const s = read(rel);
        assert.equal((s.match(/\r\n/g) || []).length, 0, `${rel} must remain pure LF`);
    }
    for (const rel of crlfOnly) {
        const s = read(rel);
        assert.equal((s.match(/(?<!\r)\n/g) || []).length, 0, `${rel} must remain pure CRLF`);
    }
});
