"use strict";
// 海岸热异常平流（纬向+经向扫描）Rust 内核：合成输入下 coastalAnomaly 逐位一致（双方向）。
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
        G.Climate.bindCoastAdvect(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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
    const anomaly = new Float32Array(N), isLand = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        anomaly[i] = rnd() * 12 - 6;
        isLand[i] = rnd() > 0.45 ? 1 : 0;
    }
    const lat = new Float32Array(H), cosLat = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        cosLat[y] = Math.max(0.05, Math.cos(lat[y] * Math.PI / 180));
    }
    return { anomaly, isLand, lat, cosLat };
}

for (const [W, H, seed] of [[48, 24, 3], [19, 61, 8]]) {
    test(`coastAdv ${W}x${H}: 双 retro 逐位一致`, () => {
        const GJ = loadClimate(false), GR = loadClimate(true);
        for (const [retro, hE, fE, cellKm] of [[1, 30, 60, 120], [-1, 26, 55, 80]]) {
            const A = makeInputs(W, H, seed), B = makeInputs(W, H, seed);
            const cJ = Float32Array.from(A.anomaly), cR = Float32Array.from(B.anomaly);
            GJ.Climate.coastalAdvectJs(A.anomaly, cJ, A.isLand, A.lat, A.cosLat, hE, fE, retro, cellKm, W, H);
            assert.equal(GR.Climate.coastalAdvect(B.anomaly, cR, B.isLand, B.lat, B.cosLat, hE, fE, retro, cellKm, W, H), true);
            assert.deepEqual(Array.from(cR), Array.from(cJ));
        }
    });
}
