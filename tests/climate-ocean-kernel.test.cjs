"use strict";
// oceanTransport 风带表层输运 Rust 内核：exp/tanh/hypot 直算，容差验收
// （实测最大差：curU/curV 1.5e-8、anomaly 2.9e-6，约 Float32 1ulp 量级）。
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
        G.Climate.bindOceanTransport(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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

function maxDiff(a, b) {
    let m = 0;
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
    return m;
}

test("oceanTransport: 双 retro 三表容差内一致", () => {
    const W = 48, H = 25, N = W * H;
    const rnd = mulberry(8);
    const isLand = new Uint8Array(N), distLand = new Float32Array(N), westD = new Float32Array(N), eastD = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        isLand[i] = rnd() > 0.55 ? 1 : 0;
        distLand[i] = rnd() * 3000;
        westD[i] = rnd() > 0.9 ? 999 : 1 + ((rnd() * 40) | 0);
        eastD[i] = 1 + ((rnd() * 40) | 0);
    }
    const lat = new Float32Array(H), cosLat = new Float32Array(H), annualAir = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        cosLat[y] = Math.max(0.05, Math.cos(lat[y] * Math.PI / 180));
        annualAir[y] = rnd() * 20 - 5;
    }
    lat[(H - 1) / 2] = 0; // Math.sign(0)=0 分支
    const C = { W, H, lat, cosLat };
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const retro of [1, -1]) {
        const aJ = GJ.Climate.oceanTransportJs(C, isLand, distLand, westD, eastD, 120, 30, 60, retro, annualAir);
        const aR = GR.Climate.oceanTransport(C, isLand, distLand, westD, eastD, 120, 30, 60, retro, annualAir);
        assert.ok(maxDiff(aR.curU, aJ.curU) < 1e-6, "curU retro=" + retro);
        assert.ok(maxDiff(aR.curV, aJ.curV) < 1e-6, "curV retro=" + retro);
        assert.ok(maxDiff(aR.anomaly, aJ.anomaly) < 1e-4, "anomaly retro=" + retro);
    }
});
