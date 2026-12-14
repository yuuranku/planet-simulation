"use strict";
// chamfer 两遍倒角距离 + nearestCoastLand 最近海岸陆格 Rust 内核：双向源掩码下逐位一致。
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
        const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
        G.Climate.bindChamfer(instance);
        G.Climate.bindNearestCoastLand(instance);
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

for (const [W, H, seed] of [[48, 24, 2], [37, 61, 7]]) {
    test(`chamfer+coastLand ${W}x${H}: 逐位一致`, () => {
        const rnd = mulberry(seed);
        const N = W * H;
        const land = new Uint8Array(N);
        for (let i = 0; i < N; i++) land[i] = rnd() > 0.55 ? 1 : 0;
        const cosLat = new Float32Array(H);
        for (let y = 0; y < H; y++) cosLat[y] = Math.max(0.05, Math.cos((-80 + 160 * y / (H - 1)) * Math.PI / 180));
        const GJ = loadClimate(false), GR = loadClimate(true);
        const isSrcOcean = i => !land[i], isSrcLand = i => !!land[i];
        const dJO = GJ.Climate.chamferJs(W, H, isSrcOcean, 120, cosLat);
        assert.deepEqual(Array.from(GR.Climate.chamfer(W, H, isSrcOcean, 120, cosLat)), Array.from(dJO));
        assert.deepEqual(Array.from(GR.Climate.chamfer(W, H, isSrcLand, 120, cosLat)), Array.from(GJ.Climate.chamferJs(W, H, isSrcLand, 120, cosLat)));
        const Ctx = { W, H, cosLat };
        assert.deepEqual(Array.from(GR.Climate.nearestCoastLand(Ctx, land, dJO, 120)), Array.from(GJ.Climate.nearestCoastLandJs(Ctx, land, dJO, 120)));
    });
}
