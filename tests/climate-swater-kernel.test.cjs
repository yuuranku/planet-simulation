"use strict";
// seasonalWater 季降水回收（含 waterYear 土壤水迭代复刻）Rust 内核：原地改写 Ps，逐位一致。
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
        G.Climate.bindSeasonalWater(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

test("seasonalWater: 四季 Ps 逐位一致", () => {
    const N = 1152;
    const rnd = mulberry(6);
    const mk = () => Array.from({ length: 4 }, () => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = (rnd() - 0.3) * 1000; return a; });
    const mkT = () => Array.from({ length: 4 }, () => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = rnd() * 45 - 10; return a; });
    const mkW = () => Array.from({ length: 4 }, () => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = rnd(); return a; });
    const T0 = mkT(), fronts = mk(), weight = mkW();
    const land = new Float32Array(N), height = new Float32Array(N);
    for (let i = 0; i < N; i++) { land[i] = rnd(); height[i] = rnd() * 3500 - 500; }
    for (let i = 0; i < N; i += 7) land[i] = 0;
    const PsJ = mk(), PsR = PsJ.map(a => new Float32Array(a));
    const GJ = loadClimate(false), GR = loadClimate(true);
    GJ.Climate.seasonalWaterJs(T0, PsJ, land, height, fronts, weight);
    GR.Climate.seasonalWater(T0, PsR, land, height, fronts, weight);
    for (let s = 0; s < 4; s++)
        assert.deepEqual(Array.from(PsR[s]), Array.from(PsJ[s]), "season " + s);
});
