"use strict";
// 海岸距离场三内核（coastSD 倒角 EDT、buildCoastDT 分块 EDT、coastProx/shoreGrade）：
// 同一种子下经 coastSurface/coastElev 密集采样逐点精确一致，JS 路径为兜底。
// coastT 的 tanh 表刻意留 JS（跨语言 tanh 可能差 1 ulp）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const CORE = path.join(__dirname, "../site/engine/core");

function loadNoise(withWasm) {
    const G = {};
    const ctx = { console };
    ctx.self = G;
    ctx.globalThis = G;
    vm.createContext(ctx);
    for (const f of ["noise-core.js", "noise.js"])
        vm.runInContext(fs.readFileSync(path.join(CORE, f), "utf8"), ctx);
    if (withWasm) {
        const bytes = fs.readFileSync(path.join(__dirname, "../site/engine/app/terrain-analysis.wasm"));
        const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
        G.Noise.bindCoastSD(instance);
        G.Noise.bindCoastDt(instance);
        G.Noise.bindCoastProx(instance);
    }
    return G;
}

function makeElev(W, H, seed) {
    let a = seed;
    const rnd = () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const e = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
        e[y * W + x] = Math.sin(x * 0.3) * 800 + Math.cos(y * 0.45) * 1000 + rnd() * 300 - 600;
    return e;
}

function sampleSurface(G, A, W, H) {
    const out = [];
    for (let y = 0.5; y < H; y += 0.61)
        for (let x = 0.3; x < W; x += 0.47)
            out.push(G.Noise.coastSurface(A, W, H, x, y, true), G.Noise.coastSurface(A, W, H, x, y, false), G.Noise.coastElev(50, 50, A, W, H, x, y));
    return out;
}

for (const [W, H, seed] of [[64, 32, 1], [37, 19, 2], [128, 64, 3]]) {
    test(`coastSD+DT ${W}x${H}: Rust 与 JS 采样逐点精确一致`, () => {
        const GJ = loadNoise(false), GR = loadNoise(true);
        const sj = sampleSurface(GJ, makeElev(W, H, seed), W, H);
        const sr = sampleSurface(GR, makeElev(W, H, seed), W, H);
        assert.deepEqual(sr, sj);
        // 近岸采样点必须有足够多个，否则分块精确距离路径根本没被走过（断言等于没测）
        assert.ok(sj.filter(v => Math.abs(v) < 2).length > 10, "近岸采样覆盖不足");
    });
}
