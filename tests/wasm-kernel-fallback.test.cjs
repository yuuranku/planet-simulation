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

test("runoff accumulate: kernel trap 时解绑并走 JS 重试", async () => {
    const Hydro = loadHydro();
    const N = 500;
    const down = new Int32Array(N);
    const ocean = new Uint8Array(N);
    const cutMask = new Uint8Array(N);
    for (let i = 0; i < N; i++) down[i] = i === 0 ? -1 : i - 1;
    const freshQ = () => { const q = new Float32Array(N); for (let i = 0; i < N; i++) q[i] = (i % 7) + 1; return q; };
    const freshQs = () => [0, 1].map(k => freshQ().map(v => v * (k + 1)));
    Hydro.bindRunoffFallback();
    const qRef = freshQ(), qsRef = freshQs();
    const ref = Hydro.accumulateRunoff(down, ocean, cutMask, qRef, qsRef);
    // 假内核：导出齐全能通过绑定校验，run 时抛错（模拟 WASM trap）
    Hydro.bindRunoff({ exports: {
        memory: { buffer: new ArrayBuffer(1 << 20) },
        accum_prepare: () => true,
        accum_buffer: () => 0,
        accum_run: () => { throw new Error('simulated trap'); },
    } });
    const q2 = freshQ(), qs2 = freshQs();
    const got = Hydro.accumulateRunoff(down, ocean, cutMask, q2, qs2);
    assert.equal(got.nOrd, ref.nOrd);
    eqArray(got.order, ref.order);
    eqArray(got.basin, ref.basin);
    eqArray(q2, qRef);
    qs2.forEach((s, k) => eqArray(s, qsRef[k]));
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
    for (const [W, H, r, passes] of [[53, 29, 2, 1], [64, 33, 5, 2], [31, 17, 1, 3], [40, 40, 0, 2], [7, 5, 3, 2], [2, 2, 3, 2], [3, 2, 5, 1]]) {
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

test("timeline gradient: wasm matches the original JS loops exactly", async () => {
    // 对照标准：timeline.js buildGradient 两段循环的原样复刻（own 已并入参数）。
    function gradientJs(W, Hh, reg, n, GB, CW, CH, gR, gG, gB, gA, crisp, cN, own) {
        const cR = new Float32Array(CW * CH), cG = new Float32Array(CW * CH), cB = new Float32Array(CW * CH), cAa = new Float32Array(CW * CH);
        const gbuf = new Float32Array(W * Hh * 4);
        for (let y = 0; y < Hh; y++) {
            const cy = ((y / GB) | 0) * CW;
            for (let x = 0; x < W; x++) {
                const r = reg[y * W + x];
                if (!r) continue;
                const a = gA[r];
                if (!a) continue;
                const k = cy + ((x / GB) | 0);
                cR[k] += gR[r] * a; cG[k] += gG[r] * a; cB[k] += gB[r] * a; cAa[k] += a;
            }
        }
        for (let k = 0; k < cN.length; k++)
            if (cN[k]) { cR[k] /= cN[k]; cG[k] /= cN[k]; cB[k] /= cN[k]; cAa[k] /= cN[k]; }
        for (let y = 0; y < Hh; y++) {
            const v = (y + 0.5) / GB - 0.5, y0 = Math.max(0, Math.min(CH - 1, Math.floor(v))), y1 = Math.min(CH - 1, y0 + 1), fy = Math.max(0, Math.min(1, v - y0));
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = reg[i];
                if (!r || crisp[r]) continue;
                const u = (x + 0.5) / GB - 0.5, xf = Math.floor(u), fx = u - xf, x0 = ((xf % CW) + CW) % CW, x1 = (x0 + 1) % CW;
                let sw = 0, R0 = 0, G0 = 0, B0 = 0, A0 = 0;
                const acc = (k, w) => { if (!cN[k] || !w) return; sw += w; R0 += cR[k] * w; G0 += cG[k] * w; B0 += cB[k] * w; A0 += cAa[k] * w; };
                acc(y0 * CW + x0, (1 - fx) * (1 - fy)); acc(y0 * CW + x1, fx * (1 - fy));
                acc(y1 * CW + x0, (1 - fx) * fy); acc(y1 * CW + x1, fx * fy);
                if (!sw || A0 <= 0) continue;
                const al = A0 / sw * (1 - own) + gA[r] * own, o = i * 4;
                gbuf[o] = R0 / A0 * (1 - own) + gR[r] * own;
                gbuf[o + 1] = G0 / A0 * (1 - own) + gG[r] * own;
                gbuf[o + 2] = B0 / A0 * (1 - own) + gB[r] * own;
                gbuf[o + 3] = al * 255;
            }
        }
        return gbuf;
    }
    const W = 61, Hh = 37, GB = 3;
    const CW = Math.ceil(W / GB), CH = Math.ceil(Hh / GB);
    const rand = mulberry(8080);
    const nR = 40, n = nR + 1;
    const reg = new Uint32Array(W * Hh);
    for (let i = 0; i < reg.length; i++) reg[i] = rand() < 0.15 ? 0 : 1 + Math.floor(rand() * nR);
    const mk = () => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rand(); return a; };
    const gR = mk(), gG = mk(), gB = mk(), gA = mk();
    gA[0] = 0;
    const crisp = new Uint8Array(n);
    for (let i = 0; i < n; i++) crisp[i] = rand() < 0.2 ? 1 : 0;
    const cN = new Float32Array(CW * CH);
    for (let i = 0; i < reg.length; i++)
        if (reg[i]) cN[(((i / W) | 0) / GB | 0) * CW + (((i % W) / GB) | 0)]++;
    const ex = (await wasmInstance()).exports;
    for (const own of [0, 0.74]) {
        const expected = gradientJs(W, Hh, reg, n, GB, CW, CH, gR, gG, gB, gA, crisp, cN, own);
        assert.equal(ex.gradient_prepare(W * Hh, n, CW * CH, W * Hh * 4), 1);
        const buf = () => ex.memory.buffer;
        new Uint32Array(buf(), ex.gradient_buffer(0), W * Hh).set(reg);
        new Float32Array(buf(), ex.gradient_buffer(1), n).set(gR);
        new Float32Array(buf(), ex.gradient_buffer(2), n).set(gG);
        new Float32Array(buf(), ex.gradient_buffer(3), n).set(gB);
        new Float32Array(buf(), ex.gradient_buffer(4), n).set(gA);
        new Uint8Array(buf(), ex.gradient_buffer(5), n).set(crisp);
        new Float32Array(buf(), ex.gradient_buffer(10), CW * CH).set(cN);
        ex.gradient_run(W, Hh, GB, CW, CH, own);
        const got = new Float32Array(ex.memory.buffer, ex.gradient_buffer(11), W * Hh * 4).slice();
        eqArray(got, expected);
    }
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
