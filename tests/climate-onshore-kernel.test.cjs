"use strict";
// seasonalOnshore 季风陆向投影 Rust 内核：中圈梯度投影逐位一致（前后 blur 走既有分发）。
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
        G.Climate.bindSeasonalOnshore(instance);
        G.Climate.bindBlur(instance);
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

test("seasonalOnshore: 四季场逐位一致", () => {
    const W = 48, H = 24, N = W * H;
    const rnd = mulberry(3);
    const landFraction = new Float32Array(N);
    for (let i = 0; i < N; i++) landFraction[i] = rnd();
    const U = Array.from({ length: 4 }, () => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = rnd() * 20 - 10; return a; });
    const V = Array.from({ length: 4 }, () => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = rnd() * 20 - 10; return a; });
    const cosLat = new Float32Array(H);
    for (let y = 0; y < H; y++) cosLat[y] = Math.max(0.05, Math.cos((-80 + 160 * (y / (H - 1))) * Math.PI / 180));
    const C = { W, H, cosLat };
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const km of [120, 200]) {
        const aJ = GJ.Climate.seasonalOnshoreJs(C, landFraction, U, V, km);
        const aR = GR.Climate.seasonalOnshore(C, landFraction, U, V, km);
        for (let s = 0; s < 4; s++)
            assert.deepEqual(Array.from(aR[s]), Array.from(aJ[s]), "season " + s + " km=" + km);
    }
});
