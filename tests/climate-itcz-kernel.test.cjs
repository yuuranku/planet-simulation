"use strict";
// ITCZ 加权核 Rust 内核 + JS 尾段：完整 itczOf 输出与 JS 全函数 maxDiff < 1e-9（实测 0）。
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
        G.Climate.bindItcz(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

test("itcz: Rust 核+JS 尾段与全函数输出一致", () => {
    const W = 48, H = 24, N = W * H;
    const rnd = mulberry(5);
    const T = new Float32Array(N), isLand = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        T[i] = rnd() * 50 - 10;
        isLand[i] = T[i] > 2 ? 1 : 0;
    }
    const lat = new Float32Array(H), cosLat = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        cosLat[y] = Math.max(0.05, Math.cos(lat[y] * Math.PI / 180));
    }
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const s of [0, 1, 3]) {
        const declSeason = [0, 23.44, 0, -23.44][s];
        const base = 0.45 * declSeason, lim = Math.abs(declSeason) * 1.05 + 4;
        const aJ = GJ.Climate.itczOfJs(T, s, isLand, cosLat, lat, declSeason, GJ.Noise.simplex2(999 + s), 0.7, W, H);
        const out = new Float32Array(W);
        assert.equal(GR.Climate.itczCore(out, T, isLand, cosLat, lat, base, W, H), true);
        const aR = GR.Climate.itczTailJs(out, s, base, lim, GR.Noise.simplex2(999 + s), 0.7, W);
        assert.equal(aR.base, aJ.base);
        let maxD = 0;
        for (let i = 0; i < W; i++) maxD = Math.max(maxD, Math.abs(aJ[i] - aR[i]));
        assert.ok(maxD < 1e-9, "s=" + s + " maxDiff=" + maxD);
    }
});
