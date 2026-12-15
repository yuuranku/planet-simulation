"use strict";
// 降水蒸发预备段 Rust 内核：evap/rateB/background/M 与 JS 原实现 maxDiff < 1e-9（实测 0）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const CORE = path.join(__dirname, "../site/engine/core");

function loadClimate(withWasm) {
    const G = {};
    const ctx = { console };
    ctx.self = G;
    ctx.globalThis = G;
    vm.createContext(ctx);
    for (const f of ["noise-core.js", "noise.js", "climate.js"])
        vm.runInContext(fs.readFileSync(path.join(CORE, f), "utf8"), ctx);
    if (withWasm) {
        const bytes = fs.readFileSync(path.join(__dirname, "../site/engine/app/terrain-analysis.wasm"));
        G.Climate.bindPrecipEvap(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
    }
    return G;
}

function mulberry(a) {
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeInputs(W, H, seed) {
    const rnd = mulberry(seed);
    const N = W * H;
    const fill = (lo, hi) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = lo + rnd() * (hi - lo); return a; };
    const lat = new Float32Array(H), itczMix = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        itczMix[y] = rnd();
    }
    const itczArr = new Float32Array(W), itczWidth = new Float32Array(W);
    for (let x = 0; x < W; x++) {
        itczArr[x] = rnd() * 20 - 10;
        itczWidth[x] = 5 + rnd() * 5;
    }
    const isLand = new Uint8Array(N);
    for (let i = 0; i < N; i++) isLand[i] = rnd() > 0.5 ? 1 : 0;
    return {
        T: fill(-20, 38), u: fill(-18, 18), v: fill(-18, 18), Pp: fill(980, 1040),
        anomaly: fill(-8, 8), isLand, lakeCover: fill(0, 0.5), distOcean: fill(0, 4000),
        eC: fill(-1000, 3000), lat, itczArr, itczMix, itczWidth,
    };
}

const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test("precipEvap: 四张输出表 maxDiff < 1e-9", () => {
    const W = 48, H = 24, N = W * H;
    const GJ = loadClimate(false), GR = loadClimate(true);
    const A = makeInputs(W, H, 3), B = makeInputs(W, H, 3);
    const MJ = new Float32Array(N), MR = new Float32Array(N);
    const eJ = new Float32Array(N), eR = new Float32Array(N);
    const rJ = new Float32Array(N), rR = new Float32Array(N);
    const bJ = new Float32Array(N), bR = new Float32Array(N);
    const args = inp => [inp.T, inp.u, inp.v, inp.Pp, inp.anomaly, inp.isLand, inp.lakeCover, inp.distOcean, inp.eC, inp.lat, inp.itczArr, 2.5, inp.itczMix, inp.itczWidth];
    GJ.Climate.precipEvapJs(MJ, eJ, rJ, bJ, ...args(A), GJ.Noise.simplex2(707), 1.7, 30, 60, W, H);
    assert.equal(GR.Climate.precipEvap(MR, eR, rR, bR, ...args(B), GR.Noise.simplex2(707), 1.7, 30, 60, W, H), true);
    assert.ok(maxDiff(eJ, eR) < 1e-9, "evap " + maxDiff(eJ, eR));
    assert.ok(maxDiff(rJ, rR) < 1e-9, "rateB " + maxDiff(rJ, rR));
    assert.ok(maxDiff(bJ, bR) < 1e-9, "background " + maxDiff(bJ, bR));
    assert.ok(maxDiff(MJ, MR) < 1e-9, "M " + maxDiff(MJ, MR));
});
