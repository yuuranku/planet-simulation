"use strict";
// marineExposure 四流场 Rust 内核：双 retro 下八张表逐位一致（逐行 exp 因子 JS 预算）。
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
        G.Climate.bindMarineExposure(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

test("marineExposure: 双 retro 八表逐位一致", () => {
    const W = 48, H = 24, N = W * H;
    const rnd = mulberry(4);
    const land = new Uint8Array(N), elevation = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        land[i] = rnd() > 0.5 ? 1 : 0;
        elevation[i] = rnd() * 3000;
    }
    const lat = new Float32Array(H), cosLat = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        cosLat[y] = Math.max(0.05, Math.cos(lat[y] * Math.PI / 180));
    }
    const C = { W, H, lat, cosLat };
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const retro of [1, -1]) {
        const aJ = GJ.Climate.marineExposureJs(C, land, elevation, 120, retro);
        const aR = GR.Climate.marineExposure(C, land, elevation, 120, retro);
        for (const f of ["east", "west", "equator", "equatorDeep"])
            for (const k of ["sea", "lee"])
                assert.deepEqual(Array.from(aR[f][k]), Array.from(aJ[f][k]), f + "." + k);
    }
});
