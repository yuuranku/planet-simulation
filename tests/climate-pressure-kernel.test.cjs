"use strict";
// 气压场 Pp Rust 内核（exp 直算）：合成输入下与 JS 原实现容差内一致
// （实测最大差 0，断言放宽到 1e-6 hPa 以吸收跨平台 exp 的 1 ulp 差异）。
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
        G.Climate.bindPressure(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

for (const [W, H] of [[48, 24], [37, 91]]) {
    test(`pressure ${W}x${H}: maxDiff < 1e-6`, () => {
        const rnd = mulberry(W * 100 + H);
        const N = W * H;
        const thB = new Float32Array(N), lat = new Float32Array(H), itczArr = new Float32Array(W), itczMix = new Float32Array(H);
        for (let i = 0; i < N; i++) thB[i] = rnd() * 10 - 5;
        for (let y = 0; y < H; y++) {
            lat[y] = -80 + 160 * (y / (H - 1));
            itczMix[y] = rnd();
        }
        for (let x = 0; x < W; x++) itczArr[x] = rnd() * 20 - 10;
        const GJ = loadClimate(false), GR = loadClimate(true);
        const PJ = new Float32Array(N), PR = new Float32Array(N);
        GJ.Climate.pressureFieldsJs(PJ, thB, lat, itczArr, 3.7, itczMix, 30, 60, W, H);
        assert.equal(GR.Climate.pressureFields(PR, thB, lat, itczArr, 3.7, itczMix, 30, 60, W, H), true);
        let maxD = 0;
        for (let i = 0; i < N; i++) maxD = Math.max(maxD, Math.abs(PJ[i] - PR[i]));
        assert.ok(maxD < 1e-6, "maxDiff=" + maxD);
    });
}
