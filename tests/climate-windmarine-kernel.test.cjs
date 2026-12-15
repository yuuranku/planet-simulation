"use strict";
// windMarine 风向海洋到达率 Rust 内核：逐格 hypot 风速与逐行 cos 由 JS 预算，逐位一致。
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
        G.Climate.bindWindMarine(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

test("windMarine: 逐位一致（含低风速跳过分支）", () => {
    const W = 48, H = 24, N = W * H;
    const rnd = mulberry(5);
    const isLand = new Uint8Array(N), height = new Float32Array(N), u = new Float32Array(N), v = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        isLand[i] = rnd() > 0.5 ? 1 : 0;
        height[i] = rnd() * 3000 - 500;
        u[i] = rnd() * 36 - 18;
        v[i] = rnd() * 36 - 18;
        if (i % 17 === 0) { u[i] = 0.01; v[i] = -0.02; }
    }
    const C = { W, H };
    const GJ = loadClimate(false), GR = loadClimate(true);
    const aJ = GJ.Climate.windMarineJs(C, isLand, height, 120, u, v, 3000);
    const aR = GR.Climate.windMarine(C, isLand, height, 120, u, v, 3000);
    assert.deepEqual(Array.from(aR), Array.from(aJ));
});
