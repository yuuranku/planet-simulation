"use strict";
// 三个 WASM 内核的 JS 兜底与真身逐值等价测试：同一输入两条路径结果必须完全一致。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const wasmBytes = fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm"));
const wasmInstance = async () => (await WebAssembly.instantiate(wasmBytes, {})).instance;

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const eqArray = (a, b) => assert.deepEqual(Array.from(a), Array.from(b));

function loadHydro() {
    const sandbox = {
        console,
        Noise: { mulberry32: seed => mulberry(seed), setCoastWarp() {}, bindTerrain() {}, coastSurface: () => 0, surface: () => 0 },
        Climate: { waterYear: () => 0 },
    };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/hydro.js"), "utf8"), sandbox);
    return sandbox.Hydro;
}

test("flood masked + legacy: JS fallback matches wasm exactly", async () => {
    const Hydro = loadHydro();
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
        else if (rand() < 0.06) { mask[i] = 1; levels[i] = 0; }
    }
    async function runMasked() {
        const filled = new Float32Array(N), from = new Int32Array(N), order = new Int32Array(N);
        const count = Hydro.floodToOutletsMasked(elevation, W, H, ocean, filled, levels, mask, from, order, true);
        return { filled, from, order: order.slice(0, count), count };
    }
    Hydro.bindPriorityFlood(await wasmInstance());
    const wasmMasked = await runMasked();
    Hydro.bindPriorityFloodFallback();
    const jsMasked = await runMasked();
    assert.equal(jsMasked.count, wasmMasked.count);
    eqArray(jsMasked.filled, wasmMasked.filled);
    eqArray(jsMasked.from, wasmMasked.from);
    eqArray(jsMasked.order, wasmMasked.order);

    async function runLegacy() {
        const filled = new Float32Array(N), from = new Int32Array(N), order = new Int32Array(N);
        const count = Hydro.floodToOutlets(elevation, W, H, ocean, filled, i => mask[i] ? levels[i] : NaN, from, order, false);
        return { filled, from, order: order.slice(0, count), count };
    }
    Hydro.bindPriorityFlood(await wasmInstance());
    const wasmLegacy = await runLegacy();
    Hydro.bindPriorityFloodFallback();
    const jsLegacy = await runLegacy();
    assert.equal(jsLegacy.count, wasmLegacy.count);
    eqArray(jsLegacy.filled, wasmLegacy.filled);
    eqArray(jsLegacy.from, wasmLegacy.from);
    eqArray(jsLegacy.order, wasmLegacy.order);
});

test("runoff accumulate: JS fallback matches wasm exactly", async () => {
    const Hydro = loadHydro();
    const N = 500;
    const rand = mulberry(2024);
    const down = new Int32Array(N);
    const ocean = new Uint8Array(N);
    const cutMask = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        down[i] = rand() < 0.15 ? -1 : Math.floor(rand() * i);
        if (i === 0) down[i] = -1;
        ocean[i] = rand() < 0.2 ? 1 : 0;
        cutMask[i] = rand() < 0.08 ? 1 : 0;
    }
    async function run() {
        const q = new Float32Array(N);
        const qs = [0, 1, 2, 3].map(() => new Float32Array(N));
        for (let i = 0; i < N; i++) { q[i] = randBase[i]; qs.forEach((s, k) => { s[i] = randBase[i] * (k + 1); }); }
        const r = Hydro.accumulateRunoff(down, ocean, cutMask, q, qs);
        return { q, qs, order: r.order, nOrd: r.nOrd, basin: r.basin };
    }
    const randBase = new Float32Array(N);
    { const rr = mulberry(555); for (let i = 0; i < N; i++) randBase[i] = rr() * 100; }
    Hydro.bindRunoff(await wasmInstance());
    const wasmResult = await run();
    Hydro.bindRunoffFallback();
    const jsResult = await run();
    assert.equal(jsResult.nOrd, wasmResult.nOrd);
    eqArray(jsResult.order, wasmResult.order);
    eqArray(jsResult.basin, wasmResult.basin);
    eqArray(jsResult.q, wasmResult.q);
    jsResult.qs.forEach((s, k) => eqArray(s, wasmResult.qs[k]));
    // 空季节情形
    Hydro.bindRunoff(await wasmInstance());
    const q1 = Float32Array.from(randBase);
    const w1 = Hydro.accumulateRunoff(down, ocean, cutMask, q1, []);
    Hydro.bindRunoffFallback();
    const q2 = Float32Array.from(randBase);
    const j1 = Hydro.accumulateRunoff(down, ocean, cutMask, q2, []);
    eqArray(q2, q1);
    eqArray(j1.basin, w1.basin);
    eqArray(j1.order, w1.order);
});

test("coast sdf: JS fallback matches wasm exactly", async () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/coast-field.js"), "utf8"), sandbox);
    const field = sandbox.AtlasCoastField;
    const W = 41, H = 19, N = W * H;
    const rand = mulberry(77);
    const terrain = new Float32Array(N);
    const strength = new Uint8Array(N);
    const precise = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        const x = i % W, y = (i / W) | 0;
        terrain[i] = Math.sin(x * 0.35) + Math.cos(y * 0.5) + rand() * 0.4 - 0.5;
        strength[i] = rand() < 0.2 ? 0 : 1;
        precise[i] = rand() < 0.15 ? 1 : 0;
    }
    const draft = { W, H, terrain, coastStrength: strength, preciseOutline: precise };
    field.bind(await wasmInstance());
    const wasmResult = field.compute(draft);
    field.bindFallback();
    const jsResult = field.compute(draft);
    eqArray(jsResult.sdf, wasmResult.sdf);
    eqArray(jsResult.hard, wasmResult.hard);
});

async function withTerrainServer(handler, fn) {
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    try {
        return await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.close();
    }
}

function loadTerrainAnalysis(scriptSrc, calls) {
    class HTMLScriptElement { constructor(src) { this.src = src; } }
    const sandbox = {
        console, fetch, WebAssembly, URL,
        HTMLScriptElement,
        document: { currentScript: new HTMLScriptElement(scriptSrc) },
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
    return sandbox.TerrainAnalysis;
}

test("climate blur: JS fallback matches wasm exactly", async () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/climate.js"), "utf8"), sandbox);
    const Climate = sandbox.Climate;
    const rand = mulberry(4242);
    for (const [W, H, r, passes] of [[53, 29, 2, 1], [64, 33, 5, 2], [31, 17, 1, 3], [40, 40, 0, 2], [7, 5, 3, 2]]) {
        const a = new Float32Array(W * H);
        for (let i = 0; i < a.length; i++) a[i] = rand() * 4 - 1;
        Climate.bindBlur(await wasmInstance());
        const wasmResult = Climate.blur(a, W, H, r, passes);
        Climate.bindBlurFallback();
        const jsResult = Climate.blur(a, W, H, r, passes);
        eqArray(jsResult, wasmResult);
    }
});

test("planet resample: JS fallback matches wasm exactly", async () => {
    const sandbox = {
        console,
        Noise: { mulberry32: () => () => 0.5, simplex3: () => () => 0, fbm3: () => 0, ridged3: () => 0 },
    };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/planet.js"), "utf8"), sandbox);
    const Planet = sandbox.Planet;
    const rand = mulberry(31337);
    const src = new Float32Array(48 * 24);
    for (let i = 0; i < src.length; i++) src[i] = rand() * 800 - 400;
    Planet.bindResample(await wasmInstance());
    const upWasm = Planet.upsample(src, 48, 24, 97, 49);
    const downWasm = [null, 'clamp', 'land'].map(m => Planet.downsample(src, 48, 24, 12, 6, m));
    const downWasmFn = Planet.downsample(src, 48, 24, 12, 6, v => Math.max(v, -200));
    Planet.bindResampleFallback();
    const upJs = Planet.upsample(src, 48, 24, 97, 49);
    const downJs = [null, 'clamp', 'land'].map(m => Planet.downsample(src, 48, 24, 12, 6, m));
    const downJsFn = Planet.downsample(src, 48, 24, 12, 6, v => Math.max(v, -200));
    eqArray(upJs, upWasm);
    downJs.forEach((r, i) => eqArray(r, downWasm[i]));
    eqArray(downJsFn, downWasmFn);
});

test("terrain analysis: JS fallback matches wasm exactly (with and without fineLakes)", async () => {
    const W = 31, H = 17, N = W * H;
    const rand = mulberry(99);
    const terrain = new Float32Array(N);
    for (let i = 0; i < N; i++) terrain[i] = Math.sin((i % W) * 0.4) * Math.cos(((i / W) | 0) * 0.6) + rand() * 0.5 - 0.3;
    const fineLakes = new Uint8Array(N * 4);
    for (let i = 0; i < fineLakes.length; i++) fineLakes[i] = rand() < 0.3 ? 1 : 0;

    const wasmCalls = {};
    const wasmResult = await withTerrainServer((req, res) => {
        if (req.url.startsWith("/terrain-analysis.wasm")) {
            res.writeHead(200, { "content-type": "application/wasm" });
            res.end(wasmBytes);
        } else { res.writeHead(404); res.end(); }
    }, async base => {
        const api = loadTerrainAnalysis(`${base}/terrain-analysis.js`, wasmCalls);
        await api.ready();
        return { plain: api.analyze({ W, H, terrain, fineLakes: null }), fine: api.analyze({ W, H, terrain, fineLakes }) };
    });

    const jsCalls = {};
    const jsResult = await withTerrainServer((req, res) => { res.writeHead(404); res.end(); }, async base => {
        const api = loadTerrainAnalysis(`${base}/terrain-analysis.js`, jsCalls);
        await api.ready();
        return { plain: api.analyze({ W, H, terrain, fineLakes: null }), fine: api.analyze({ W, H, terrain, fineLakes }) };
    });

    assert.equal(wasmCalls.wasm, true);
    assert.equal(jsCalls.fallback, true);
    for (const key of ["plain", "fine"]) {
        eqArray(jsResult[key].water, wasmResult[key].water);
        eqArray(jsResult[key].lake, wasmResult[key].lake);
        eqArray(jsResult[key].comp, wasmResult[key].comp);
        eqArray(jsResult[key].landComp, wasmResult[key].landComp);
        assert.equal(jsResult[key].ocean, wasmResult[key].ocean);
        assert.equal(jsResult[key].landN, wasmResult[key].landN);
        assert.equal(jsResult[key].lakeN, wasmResult[key].lakeN);
        assert.equal(jsResult[key].nLand, wasmResult[key].nLand);
        assert.equal(jsResult[key].landFrac, wasmResult[key].landFrac);
    }
});
