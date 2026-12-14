"use strict";
// 风场 Rust 内核（sin/cos/tanh/exp 直算）：合成输入下 u/v/seaBreeze 与 JS 原实现
// 容差内一致（实测最大差 0，断言放 1e-9 吸收跨平台 1 ulp 差异）。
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
        G.Climate.bindWind(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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
    const lat = new Float32Array(H), cosLat = new Float32Array(H), rowP = new Float32Array(H), itczMix = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        cosLat[y] = Math.max(0.05, Math.cos(lat[y] * Math.PI / 180));
        rowP[y] = 1000 + rnd() * 20;
        itczMix[y] = rnd();
    }
    const itczArr = new Float32Array(W);
    for (let x = 0; x < W; x++) itczArr[x] = rnd() * 20 - 10;
    return {
        Pp: fill(980, 1040), seaBreeze: fill(-7, 7), regionalLand: fill(0, 1),
        fetchEqSea: fill(0, 9), fetchEqDeep: fill(0, 9), coastX: fill(-1, 1), coastY: fill(-1, 1),
        lat, cosLat, rowP, itczArr, itczMix,
    };
}

const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

for (const retro of [1, -1]) {
    test(`wind retro=${retro}: u/v/seaBreeze maxDiff < 1e-9`, () => {
        const W = 48, H = 24, N = W * H;
        const GJ = loadClimate(false), GR = loadClimate(true);
        const A = makeInputs(W, H, 200 + retro), B = makeInputs(W, H, 200 + retro);
        const uJ = new Float32Array(N), vJ = new Float32Array(N), uR = new Float32Array(N), vR = new Float32Array(N);
        const sbJ = Float32Array.from(A.seaBreeze), sbR = Float32Array.from(B.seaBreeze);
        GJ.Climate.windFieldsJs(uJ, vJ, sbJ, A.Pp, A.rowP, A.lat, A.cosLat, A.regionalLand, A.fetchEqSea, A.fetchEqDeep, A.coastX, A.coastY, A.itczArr, 2.5, A.itczMix, 23.44, 0, 120, 30, 60, retro, W, H);
        assert.equal(GR.Climate.windFields(uR, vR, sbR, B.Pp, B.rowP, B.lat, B.cosLat, B.regionalLand, B.fetchEqSea, B.fetchEqDeep, B.coastX, B.coastY, B.itczArr, 2.5, B.itczMix, 23.44, 0, 120, 30, 60, retro, W, H), true);
        assert.ok(maxDiff(uJ, uR) < 1e-9, "u maxDiff=" + maxDiff(uJ, uR));
        assert.ok(maxDiff(vJ, vR) < 1e-9, "v maxDiff=" + maxDiff(vJ, vR));
        assert.ok(maxDiff(sbJ, sbR) < 1e-9, "seaBreeze maxDiff=" + maxDiff(sbJ, sbR));
    });
}
