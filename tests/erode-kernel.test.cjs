"use strict";
// Planet.erode Rust 内核黄金测试：同一种子下与 JS 原实现逐格精确一致（实测连 2 万滴
// 都是 100% 相等格），locked 掩码保真，随机流状态在分段推进后能完整写回。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadPlanet(withWasm) {
    const G = {};
    const ctx = { console };
    ctx.self = G;
    ctx.globalThis = G;
    vm.createContext(ctx);
    for (const f of ["noise-core.js", "noise.js", "planet.js"])
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core", f), "utf8"), ctx);
    if (withWasm) {
        const bytes = fs.readFileSync(path.join(__dirname, "../site/engine/app/terrain-analysis.wasm"));
        G.Planet.bindErode(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
    }
    return G;
}

function makeElev(W, H) {
    const e = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
        e[y * W + x] = Math.sin(x * 0.21) * 900 + Math.cos(y * 0.37) * 1200 + Math.sin((x + y) * 0.05) * 600 - 400;
    return e;
}

test("erode: Rust 与 JS 同种子逐格精确一致，随机状态同步", () => {
    const W = 96, H = 48, count = 20000, seed = 7;
    const GJ = loadPlanet(false), GR = loadPlanet(true);
    const eJ = makeElev(W, H), eR = makeElev(W, H);
    const rndJ = GJ.Noise.mulberry32(seed), rndR = GR.Noise.mulberry32(seed);
    for (let i = 0; i < 3; i++) { rndJ(); rndR(); } // 调用方共用流已消耗几发
    GJ.Planet.erodeConstrained(eJ, W, H, count, rndJ, null, null);
    GR.Planet.erodeConstrained(eR, W, H, count, rndR, null, null);
    assert.deepEqual(Array.from(eR), Array.from(eJ));
    assert.equal(rndR.getState(), rndJ.getState());
});

test("erode: locked 掩码格保持原高程，两侧一致", () => {
    const W = 64, H = 32, count = 3000, seed = 5;
    const GJ = loadPlanet(false), GR = loadPlanet(true);
    const eJ = makeElev(W, H), eR = makeElev(W, H);
    const keepJ = Float32Array.from(eJ), keepR = Float32Array.from(eR);
    const locked = new Uint8Array(W * H);
    for (let i = 0; i < locked.length; i++) locked[i] = i % 7 === 0 ? 1 : 0;
    GJ.Planet.erodeConstrained(eJ, W, H, count, GJ.Noise.mulberry32(seed), null, locked);
    GR.Planet.erodeConstrained(eR, W, H, count, GR.Noise.mulberry32(seed), null, locked);
    assert.deepEqual(Array.from(eR), Array.from(eJ));
    for (let i = 0; i < locked.length; i++) if (locked[i]) {
        assert.equal(eJ[i], keepJ[i]);
        assert.equal(eR[i], keepR[i]);
    }
});

test("erode: 进度分段回调（每 32768 滴）", () => {
    const GR = loadPlanet(true);
    const seen = [];
    GR.Planet.erodeConstrained(makeElev(16, 8), 16, 8, 40000, GR.Noise.mulberry32(3), f => seen.push(f), null);
    assert.deepEqual(seen, [0, 32768 / 40000]);
});
