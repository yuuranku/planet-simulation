"use strict";
// town buildCost：JS 原实现 vs Rust 内核，代价场逐值一致。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function loadTown() {
    const selfObj = {
        location: { href: "http://127.0.0.1/engine/town/town-worker.js" },
        postMessage() {},
    };
    const sandbox = {
        console, URL, performance, WebAssembly,
        self: selfObj,
        setTimeout, clearTimeout, queueMicrotask,
    };
    const townDir = path.join(root, "site/engine/town");
    sandbox.importScripts = (...urls) => {
        for (const u of urls) vm.runInContext(fs.readFileSync(path.join(townDir, u.split("?")[0]), "utf8"), sandbox);
    };
    selfObj.importScripts = sandbox.importScripts;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/town-worker.js"), "utf8"), sandbox);
    return selfObj.TownPathKernel;
}

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function fakeSite(opts) {
    const n = 13, nf = 26, N = n * n, FN = nf * nf;
    const rand = mulberry(60606);
    const u8 = len => { const a = new Uint8Array(len); for (let i = 0; i < len; i++) a[i] = Math.floor(rand() * 256); return a; };
    const f32 = len => { const a = new Float32Array(len); for (let i = 0; i < len; i++) a[i] = rand(); return a; };
    const land = new Int16Array(N);
    const kind = new Uint8Array(N);
    const slope = f32(N).map(v => v * 0.6);
    const riverD = f32(N).map(v => (v < 0.15 ? -1 : v * 900 - 100));
    const shoreD = f32(N).map(v => v * 800);
    for (let i = 0; i < N; i++) {
        land[i] = rand() < 0.25 ? 0 : 1;
        kind[i] = rand() < 0.1 ? 4 : Math.floor(rand() * 3);
    }
    const site = {
        n, cell: 50, half: 325, land, kind, slope, riverD, shoreD,
        hasSnow: !!opts.hasSnow,
        input: { hydro: opts.creek ? { creeks: [1] } : {} },
        fine: { nf, cf: 25, dem: f32(FN) },
        X(i) { return -this.half + i * this.cell; },
        Y(j) { return -this.half + j * this.cell; },
        snowAt(x, y) { return this.hasSnow && Math.sin(x * 0.01) + Math.cos(y * 0.013) > 0.9; },
        fbil(F, x, y) {
            const nf2 = this.fine.nf, c = this.fine.cf, h = this.half;
            let fx = (x + h) / c, fy = (y + h) / c;
            fx = fx < 0 ? 0 : fx > nf2 - 1.0001 ? nf2 - 1.0001 : fx;
            fy = fy < 0 ? 0 : fy > nf2 - 1.0001 ? nf2 - 1.0001 : fy;
            const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * nf2 + i;
            return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + nf2] * (1 - tx) + F[k + nf2 + 1] * tx) * ty;
        },
    };
    if (opts.deep) site.fine.deep = { ridge: u8(FN), reserve: u8(FN), sealed: !!opts.sealed };
    if (opts.ancient) site.fine.ancient = { ridge: u8(FN), ...(opts.forest ? { forest: u8(FN) } : {}) };
    if (opts.realm) site.fine.realm = { zone: u8(FN).map(v => v % 9), power: u8(FN), seam: u8(FN) };
    if (opts.creek) site.fine.cd = f32(FN).map(v => v * 120);
    return site;
}

const P = { slopeCost: 2.5, maxSlope: 0.4, floodBand: 120, waterAttract: 0.5, wArterial: 30 };

test("town buildCost: (0,1) 浮点陆地格不被整数截断误判水域", async () => {
    // site.land 是 Float32Array 连续海岸距离：0<land<1 的沿岸格是陆地。
    // 旧 WASM 路径按 Int32Array 写入会向零截断成 0，被误判不可通行。
    const town = loadTown();
    const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm")), {})).instance;
    const site = fakeSite({});
    const land = new Float32Array(site.n * site.n);
    for (let i = 0; i < land.length; i++)
        land[i] = [0.471, -0.188, 2.5, 0.001][i % 4];
    site.land = land;
    town.bindCostKernelFallback();
    const jsCost = town.buildCost(site, P, true);
    town.bindCostKernel(wasm);
    const wasmCost = town.buildCost(site, P, true);
    assert.deepEqual(Array.from(wasmCost), Array.from(jsCost));
    // 明确钉住语义：第 0 格 land=0.471 应是有限代价而非 Infinity
    assert.ok(Number.isFinite(wasmCost[0]), "沿岸 (0,1) 陆地格在 WASM 路径应为有限代价");
});

test("town buildCost: 字段类型不对时整路回退 JS，不静默丢惩罚（且 hydro 缺失不抛错）", async () => {
    // WASM 包装按类型挑字段（deep/ancient 须 Uint8、cd 须 Float32），JS 兜底不挑、直接采样。
    // 字段在但类型不对必须回退 JS，否则惩罚被丢、两路代价场分叉。
    const town = loadTown();
    const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm")), {})).instance;
    const runBoth = site => {
        town.bindCostKernelFallback();
        const jsCost = town.buildCost(site, P, false);
        town.bindCostKernel(wasm);
        const wasmCost = town.buildCost(site, P, false);
        assert.deepEqual(Array.from(wasmCost), Array.from(jsCost));
    };
    // deep.ridge 为普通数组（非 Uint8）
    const s1 = fakeSite({ deep: true });
    s1.fine.deep.ridge = Array.from(s1.fine.deep.ridge);
    runBoth(s1);
    // ancient.ridge 为普通数组
    const s2 = fakeSite({ ancient: true });
    s2.fine.ancient.ridge = Array.from(s2.fine.ancient.ridge);
    runBoth(s2);
    // creek 的 cd 为 Float64Array（非 Float32）
    const s3 = fakeSite({ creek: true });
    s3.fine.cd = Float64Array.from(s3.fine.cd);
    runBoth(s3);
    // hydro={} 且非建造模式：JS 侧不得抛错，两路一致
    runBoth(fakeSite({}));
});

test("town buildCost: wasm matches JS exactly", async () => {
    const town = loadTown();
    const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm")), {})).instance;
    const cases = [
        [{ hasSnow: true, deep: true, sealed: true, ancient: true, realm: true }, true],
        [{ hasSnow: false, deep: true, sealed: false, ancient: true, forest: true, realm: true, creek: true }, false],
        [{}, true],
        [{ creek: true }, false],
    ];
    for (const [opts, forBuild] of cases) {
        const site = fakeSite(opts);
        town.bindCostKernelFallback();
        const jsCost = town.buildCost(site, P, forBuild);
        town.bindCostKernel(wasm);
        const wasmCost = town.buildCost(site, P, forBuild);
        assert.deepEqual(Array.from(wasmCost), Array.from(jsCost));
    }
});
