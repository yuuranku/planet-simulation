"use strict";
// transientFetch 八向海洋暴露 Rust 内核：decay 由 JS 预算，逐行偏移按 JS Math.round 规则，逐位一致。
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
        G.Climate.bindTransientFetch(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

test("transientFetch: 八向场逐位一致", () => {
    const W = 48, H = 24, N = W * H;
    const rnd = mulberry(9);
    const land = new Float32Array(N), height = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        land[i] = rnd();
        height[i] = rnd() * 3000 - 500;
    }
    const cosLat = new Float32Array(H);
    for (let y = 0; y < H; y++) cosLat[y] = Math.max(0.05, Math.cos((-80 + 160 * (y / (H - 1))) * Math.PI / 180));
    const C = { W, H, cosLat };
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const km of [120, 95]) {
        const aJ = GJ.Climate.transientFetchJs(C, land, height, km, 2400);
        const aR = GR.Climate.transientFetch(C, land, height, km, 2400);
        assert.equal(JSON.stringify(aR.dirs), JSON.stringify(aJ.dirs));
        for (let d = 0; d < 8; d++)
            assert.deepEqual(Array.from(aR.fields[d]), Array.from(aJ.fields[d]), "dir " + d + " km=" + km);
    }
});
