"use strict";
// 回归：WASM 模块加载成功、但导出表缺当前内核所需函数（旧版缓存）时，
// bind 必须置空走 JS 兜底，而不是存下半截 exports 让后续调用报
// `xxx_prepare is not a function`。模拟旧模块：只有 memory、没有任何内核函数。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const eqArray = (a, b) => assert.deepEqual(Array.from(a), Array.from(b));
const staleInstance = () => ({ exports: { memory: new WebAssembly.Memory({ initial: 1 }) } });

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test("hydro flood: 缺 flood_* 导出时绑旧模块走 JS 兜底，结果与显式兜底一致", () => {
    const sandbox = {
        console,
        Noise: { mulberry32: seed => mulberry(seed), setCoastWarp() {}, bindTerrain() {}, coastSurface: () => 0, surface: () => 0 },
        Climate: { waterYear: () => 0 },
    };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/hydro.js"), "utf8"), sandbox);
    const Hydro = sandbox.Hydro;

    const W = 37, H = 23, N = W * H;
    const rand = mulberry(1234);
    const elevation = new Float32Array(N);
    const ocean = new Uint8Array(N);
    const levels = new Float32Array(N);
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        elevation[i] = rand() * 2 - 0.6;
        ocean[i] = elevation[i] <= 0.05 ? 1 : 0;
        if (ocean[i]) { mask[i] = 1; levels[i] = elevation[i]; }
    }
    function runMasked() {
        const filled = new Float32Array(N), from = new Int32Array(N), order = new Int32Array(N);
        const count = Hydro.floodToOutletsMasked(elevation, W, H, ocean, filled, levels, mask, from, order, true);
        return { filled, from, order: order.slice(0, count), count };
    }
    Hydro.bindPriorityFloodFallback();
    const js = runMasked();
    Hydro.bindPriorityFlood(staleInstance()); // 旧缓存模块：只有 memory
    const afterStale = runMasked();
    assert.equal(afterStale.count, js.count);
    eqArray(afterStale.filled, js.filled);
    eqArray(afterStale.from, js.from);
});

test("climate blur: 缺 blur_* 导出时绑旧模块走 JS 兜底，结果与显式兜底一致", () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/climate.js"), "utf8"), sandbox);
    const Climate = sandbox.Climate;
    const rand = mulberry(4242);
    const W = 53, H = 29;
    const a = new Float32Array(W * H);
    for (let i = 0; i < a.length; i++) a[i] = rand() * 4 - 1;
    Climate.bindBlurFallback();
    const js = Climate.blur(a, W, H, 2, 1);
    Climate.bindBlur(staleInstance());
    eqArray(Climate.blur(a, W, H, 2, 1), js);
});

// 只导出 memory 的最小模块（旧版导出表的替身）。
const STALE_WASM = Buffer.from("0061736d010000000503010001070a01066d656d6f72790200", "hex");

test("terrain-analysis 客户端: 模块缺 terrain_* 导出时 ready() 降级并走 JS analyze", async () => {
    const server = http.createServer((req, res) => {
        if (req.url.startsWith("/terrain-analysis.wasm")) {
            res.writeHead(200, { "Content-Type": "application/wasm" });
            res.end(STALE_WASM);
        } else { res.writeHead(404); res.end(); }
    });
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    try {
        const calls = {};
        class HTMLScriptElement { constructor(src) { this.src = src; } }
        const sandbox = {
            console, fetch, WebAssembly, URL, HTMLScriptElement,
            document: { currentScript: new HTMLScriptElement(`http://127.0.0.1:${server.address().port}/terrain-analysis.js?build=1704-wasm1`) },
            Hydro: {
                bindPriorityFlood() { calls.wasm = true; },
                bindPriorityFloodFallback() { calls.fallback = true; },
            },
            AtlasCoastField: {
                bind() { calls.wasm = true; },
                bindFallback() { calls.fallback = true; },
            },
        };
        sandbox.globalThis = sandbox;
        vm.createContext(sandbox);
        vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.js"), "utf8"), sandbox);
        await sandbox.TerrainAnalysis.ready();
        assert.equal(calls.fallback, true, "缺导出应走兜底绑定");
        assert.notEqual(calls.wasm, true, "缺导出时不应绑定旧模块");
        const out = sandbox.TerrainAnalysis.analyze({ W: 4, H: 2, terrain: new Float32Array([-1, 1, 2, -2, 3, -1, 0, 5]) });
        assert.equal(out.landN, 4);
    } finally {
        server.close();
    }
});

test("planet resample & erode: 缺导出旧模块走 JS 兜底，结果与显式兜底一致", () => {
    const sandbox = {
        console,
        Noise: { mulberry32: seed => mulberry(seed), makeNoise: () => () => 0 },
    };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/planet.js"), "utf8"), sandbox);
    const Planet = sandbox.Planet;
    const src = new Float32Array(16 * 8);
    const rand = mulberry(777);
    for (let i = 0; i < src.length; i++) src[i] = rand() * 10 - 3;

    Planet.bindResampleFallback();
    const jsDown = Planet.downsample(src, 16, 8, 8, 4);
    const jsUp = Planet.upsample(jsDown, 8, 4, 16, 8);
    Planet.bindResample(staleInstance());
    eqArray(Planet.downsample(src, 16, 8, 8, 4), jsDown);
    eqArray(Planet.upsample(jsDown, 8, 4, 16, 8), jsUp);

    Planet.bindErodeFallback();
    const a1 = Float32Array.from(src), a2 = Float32Array.from(src);
    Planet.erodeConstrained(a1, 16, 8, 200, mulberry(99), null, null);
    Planet.bindErode(staleInstance());
    Planet.erodeConstrained(a2, 16, 8, 200, mulberry(99), null, null);
    eqArray(a2, a1);
});

test("coast-field: 缺导出旧模块只降级本内核，不抛错连坐其余内核", () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/coast-field.js"), "utf8"), sandbox);
    const CF = sandbox.AtlasCoastField;
    const terrain = new Float32Array([-2, -1, 1, 2, -1, 1, 2, 3, -2, -1, 0.5, 1, -3, -2, -1, 1]);
    CF.bindFallback();
    const js = CF.compute({ W: 4, H: 4, terrain });
    assert.doesNotThrow(() => CF.bind(staleInstance()));
    const afterStale = CF.compute({ W: 4, H: 4, terrain });
    eqArray(afterStale.sdf, js.sdf);
    eqArray(afterStale.hard, js.hard);
});

test("town path/cost/terrainPrep: 缺导出旧模块均安全回退 JS 兜底", () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/skeleton.js"), "utf8"), sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/site.js"), "utf8"), sandbox);
    assert.doesNotThrow(() => sandbox.bindTownPaths(staleInstance()));
    assert.doesNotThrow(() => sandbox.bindCostKernel(staleInstance()));
    assert.doesNotThrow(() => sandbox.bindTerrainPrep(staleInstance()));
    // 验证 bindCostKernel 降级后可正常计算浮点 land 代价场
    const n = 4, N = n * n;
    const site = {
        n, half: 100, cell: 50,
        land: new Float32Array(N).fill(0.5),
        kind: new Uint8Array(N),
        slope: new Float32Array(N).fill(0.01),
        riverD: new Float32Array(N).fill(100),
        shoreD: new Float32Array(N).fill(100),
    };
    const cost = sandbox.buildCost(site, { slopeCost: 1, waterAttract: 0 }, false, null, null, null, null, null, null);
    assert.equal(cost.length, N);
    assert.ok(Number.isFinite(cost[0]), "缺导出降级后 (0,1) 浮点陆地应算出有限代价");
});

test("timeline gradient: 缺导出旧模块走 JS 兜底不抛错", () => {
    const stubEl = {
        style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, dataset: {},
        addEventListener() {}, appendChild() {}, querySelector() { return stubEl; }, querySelectorAll() { return []; },
        getContext() { return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }; },
    };
    const sandbox = {
        console,
        document: {
            body: stubEl, documentElement: stubEl,
            getElementById: () => stubEl, querySelector: () => stubEl, querySelectorAll: () => [],
            createElement: () => stubEl, addEventListener() {},
        },
        window: null,
        requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/timeline.js"), "utf8"), sandbox);
    assert.doesNotThrow(() => sandbox.Timeline.bindGradient(staleInstance()));
});
