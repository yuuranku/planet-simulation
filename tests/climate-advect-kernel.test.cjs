"use strict";
// 水汽输送两段（上游预计算 + 半拉格朗日迭代）Rust 内核：合成输入下 adv 八表、
// background、evap 与 IT 步后的 rain 与 JS 原实现逐位精确一致。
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
        G.Climate.bindAdvect(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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
    const fill = fn => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = fn(i); return a; };
    const eC = fill(i => Math.sin((i % W) * 0.3) * 900 + Math.cos(((i / W) | 0) * 0.45) * 1200 + rnd() * 400 - 700);
    const isLand = new Uint8Array(N);
    for (let i = 0; i < N; i++) isLand[i] = eC[i] > 0 ? 1 : 0;
    const cosLat = new Float64Array(H);
    for (let y = 0; y < H; y++) cosLat[y] = Math.max(0.08, Math.cos(((y - H / 2) / H) * Math.PI));
    return {
        u: fill(() => rnd() * 30 - 15),
        v: fill(() => rnd() * 20 - 10),
        eC, isLand, cosLat,
        T: fill(() => rnd() * 55 - 20),
        rateB: fill(() => rnd() * 0.8),
        background: fill(() => rnd() * 200),
        evap: fill(() => rnd() * 1.5),
    };
}

function makeAdv(N) {
    return {
        a: new Int32Array(N), b: new Int32Array(N), c: new Int32Array(N), d: new Int32Array(N),
        tx: new Float64Array(N), ty: new Float64Array(N), r: new Float64Array(N), rc: new Float64Array(N),
    };
}

for (const [W, H, seed, IT] of [[37, 19, 11, 44], [64, 32, 23, 80]]) {
    test(`advect ${W}x${H}: 上游八表与 ${IT} 步 rain 逐位一致`, () => {
        const N = W * H;
        const GJ = loadClimate(false), GR = loadClimate(true);
        const inJ = makeInputs(W, H, seed), inR = makeInputs(W, H, seed);
        const advJ = makeAdv(N), advR = makeAdv(N);
        const tau = 16000, cellKm = 98.5;
        GJ.Climate.advectUpstreamJs(advJ, inJ.u, inJ.v, inJ.eC, inJ.T, inJ.rateB, inJ.background, inJ.evap, inJ.isLand, inJ.cosLat, W, H, tau, cellKm);
        assert.equal(GR.Climate.advectUpstream(advR, inR.u, inR.v, inR.eC, inR.T, inR.rateB, inR.background, inR.evap, inR.isLand, inR.cosLat, W, H, tau, cellKm), true);
        for (const k of ["a", "b", "c", "d", "tx", "ty", "r", "rc"])
            assert.deepEqual(Array.from(advR[k]), Array.from(advJ[k]), "adv." + k);
        assert.deepEqual(Array.from(inR.background), Array.from(inJ.background));
        assert.deepEqual(Array.from(inR.evap), Array.from(inJ.evap));
        // M 以折减前 evap 初始化（两边同种子同素材）；迭代后 M 在季内不再被读，只比 rain
        const rawJ = makeInputs(W, H, seed), rawR = makeInputs(W, H, seed);
        const Mj = Float32Array.from(rawJ.evap), Mr = Float32Array.from(rawR.evap);
        const MnJ = new Float32Array(N);
        const rainJ = new Float32Array(N), rainR = new Float32Array(N);
        GJ.Climate.advectIterateJs(advJ, Mj, MnJ, inJ.evap, rainJ, IT, W, H);
        assert.equal(GR.Climate.advectIterate(Mr, rainR, IT), true);
        assert.deepEqual(Array.from(rainR), Array.from(rainJ));
    });
}

test("advectIterate: IT=0 时两路都不动 rain（不返回上次残留的雨量槽）", () => {
    const W = 8, H = 4, N = W * H;
    const GJ = loadClimate(false), GR = loadClimate(true);
    const inJ = makeInputs(W, H, 3), inR = makeInputs(W, H, 3);
    const advJ = makeAdv(N), advR = makeAdv(N);
    GJ.Climate.advectUpstreamJs(advJ, inJ.u, inJ.v, inJ.eC, inJ.T, inJ.rateB, inJ.background, inJ.evap, inJ.isLand, inJ.cosLat, W, H, 16000, 100);
    assert.equal(GR.Climate.advectUpstream(advR, inR.u, inR.v, inR.eC, inR.T, inR.rateB, inR.background, inR.evap, inR.isLand, inR.cosLat, W, H, 16000, 100), true);
    const rainJ = new Float32Array(N).fill(3.25), rainR = new Float32Array(N).fill(3.25);
    GJ.Climate.advectIterateJs(advJ, Float32Array.from(inJ.evap), new Float32Array(N), inJ.evap, rainJ, 0, W, H);
    assert.equal(GR.Climate.advectIterate(Float32Array.from(inR.evap), rainR, 0), true);
    assert.ok(rainJ.every(v => v === 3.25), "JS 兜底 0 步应不动 rain");
    assert.ok(rainR.every(v => v === 3.25), "WASM 路径 0 步应不动 rain（不得返回上次残留槽位值）");
});

test("advect: 未绑定时分发落回 false（simulate 走 JS 路）", () => {
    const G = loadClimate(false);
    const N = 8 * 4;
    const adv = makeAdv(N);
    const inp = makeInputs(8, 4, 3);
    assert.equal(G.Climate.advectUpstream(adv, inp.u, inp.v, inp.eC, inp.T, inp.rateB, inp.background, inp.evap, inp.isLand, inp.cosLat, 8, 4, 16000, 100), false);
    assert.equal(G.Climate.advectIterate(new Float32Array(N), new Float32Array(N), 10), false);
});
