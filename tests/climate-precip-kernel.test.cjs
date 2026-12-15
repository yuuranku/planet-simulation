"use strict";
// 降水终算段 Rust 内核：pr/passing/weightsByCell 与 JS 原实现一致——
// 有限值 maxDiff < 1e-9（实测 0），NaN 出现位置逐格相同（合成输入含负 fetch 海温，
// sqrt/log 产生 NaN，两侧语义须一致，含 mm 钳位处的 Math.max NaN 传导）。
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
        G.Climate.bindPrecip(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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
    const fill = (lo, hi) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = lo + rnd() * (hi - lo); return a; };
    const eC = fill(-1000, 3000);
    const isLand = new Uint8Array(N), coastLand = new Int32Array(N);
    const distOcean = new Float32Array(N), distLand = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        isLand[i] = eC[i] > 0 ? 1 : 0;
        distOcean[i] = rnd() * 4000;
        distLand[i] = rnd() * 4000;
        coastLand[i] = rnd() > 0.2 ? (rnd() * N) | 0 : -1;
    }
    const lat = new Float32Array(H), itczMix = new Float32Array(H);
    for (let y = 0; y < H; y++) {
        lat[y] = -80 + 160 * (y / (H - 1));
        itczMix[y] = rnd();
    }
    const itczArr = new Float32Array(W);
    for (let x = 0; x < W; x++) itczArr[x] = rnd() * 20 - 10;
    const normalBands = [];
    for (let y = 0; y < H; y++) {
        const a = Math.abs(lat[y]);
        normalBands.push([
            Math.exp(-Math.pow(a / 18, 2)),
            Math.exp(-Math.pow((a - 27) / 14, 2)),
            Math.exp(-Math.pow((a - 47) / 15, 2)),
            Math.max(0, Math.min(1, (a - 55) / 25)),
        ]);
    }
    const influence = Array.from({ length: 7 }, () => fill(-2, 4));
    const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const transient = { dirs, fields: dirs.map(() => fill(0, 5)) };
    return {
        rain: fill(0, 2), background: fill(0, 300), isLand, coastLand, distLand, distOcean, eC,
        regionalLand: fill(0, 1), coastalAnomaly: fill(-8, 8), seaBreeze: fill(-7, 7), windSea: fill(0, 3),
        T: fill(-20, 38), Pp: fill(980, 1040), u: fill(-18, 18), v: fill(-18, 18), contin: fill(0, 1),
        fetchEastSea: fill(-3, 9), fetchWestSea: fill(-3, 9), fetchEquatorSea: fill(-3, 9),
        fetchEastLee: fill(0, 2500), fetchWestLee: fill(0, 2500),
        influence, transient, lat, itczArr, itczMix, normalBands,
    };
}

// 与 simulate 闭包同法拼装的 normAt（用真实的 normalTerms 与 RAIN_NORMAL 常量值）
const RAIN_NORMAL = [-0.16547, 0.26871, -0.66478, -0.23472, -1.00595, -0.1766, 0.80939, 0.43093, 0.08285, 0.04262, -0.25073, 0.43209, -0.35087, 0.93216, -0.85989, -0.94953, 0.17622, 0.49151, -0.02408, 0.57904, 0.67678, 0.26607, 0.72825, -0.83165, -0.07864, 0.05588, -0.28211, -0.16778, -0.87519, 0.46747, 0.09575, 0.10174];
function makeNormAt(G, inp, s, tilt, cellKm) {
    const vals = new Float64Array(32);
    return (y, i, base) => {
        const j = inp.coastLand[i];
        if (j < 0) return 0;
        const b = inp.normalBands[y], hemisphere = Math.tanh(inp.lat[y] / 9), tiltRatio = Math.min(1.55, tilt / 23.44);
        const warm = (s === 1 ? 1 : s === 3 ? -1 : 0) * hemisphere * tiltRatio;
        const spring = (s === 0 ? 1 : s === 2 ? -1 : 0) * hemisphere * tiltRatio;
        G.Climate.normalTerms(vals, b[0], b[1], b[2], b[3], inp.fetchEastSea[j], inp.fetchWestSea[j], inp.fetchEquatorSea[j], inp.fetchEastLee[j], inp.fetchWestLee[j], Math.min(1, inp.distOcean[j] / 1400), inp.regionalLand[j], Math.max(0, inp.eC[j]) / 2500, inp.coastalAnomaly[j] / 4, warm, spring, base);
        let sum = 0;
        for (let k = 0; k < 32; k++) sum += RAIN_NORMAL[k] * vals[k];
        return sum * (inp.isLand[i] ? 1 : Math.max(0, 1 - inp.distLand[i] / (3 * cellKm)));
    };
}

function assertCloseWithNaN(a, b, tol, label) {
    let maxD = 0;
    for (let i = 0; i < a.length; i++) {
        const na = Number.isNaN(a[i]), nb = Number.isNaN(b[i]);
        assert.equal(na, nb, `${label}[${i}] NaN 不一致`);
        if (!na) maxD = Math.max(maxD, Math.abs(a[i] - b[i]));
    }
    assert.ok(maxD < tol, `${label} maxDiff=${maxD}`);
}

test("precipFinal: 有限值容差内一致且 NaN 位置相同", () => {
    const W = 48, H = 24, N = W * H, s = 1;
    const GJ = loadClimate(false), GR = loadClimate(true);
    const A = makeInputs(W, H, 6), B = makeInputs(W, H, 6);
    const declSeason = 23.44;
    const common = inp => [inp.rain, inp.background, inp.isLand, inp.coastLand, inp.distLand, inp.distOcean, inp.eC, inp.regionalLand, inp.coastalAnomaly, inp.seaBreeze, inp.windSea, inp.T, inp.Pp, inp.u, inp.v, inp.contin, inp.fetchEastSea, inp.fetchWestSea, inp.fetchEquatorSea, inp.fetchEastLee, inp.fetchWestLee, inp.influence, inp.transient, inp.lat, inp.itczArr, 2.5, inp.itczMix, inp.normalBands, declSeason, 23.44, 120, 1.0, 1.3, 0.4, 30, 60, W, H];
    const pJ = new Float32Array(N), pR = new Float32Array(N);
    const paJ = new Float32Array(N), paR = new Float32Array(N);
    const wJ = new Float32Array(N), wR = new Float32Array(N);
    GJ.Climate.precipFinalJs(pJ, paJ, wJ, makeNormAt(GJ, A, s, 23.44, 120), s, ...common(A));
    assert.equal(GR.Climate.precipFinal(pR, paR, wR, s, ...common(B)), true);
    assertCloseWithNaN(pR, pJ, 1e-9, "pr");
    assertCloseWithNaN(paR, paJ, 1e-9, "passing");
    assertCloseWithNaN(wR, wJ, 1e-9, "weights");
});

test("precipFinal: 高轴倾角（90°）时 WASM 与 JS 钳制口径一致", () => {
    // tilt/EARTH_TILT = 90/23.44 ≈ 3.84，超过 JS normalAdjustment 的 1.55 上限；
    // 未钳制时两路在经 Math.exp 放大后分叉。s=1 走 warm 行，s=0 走 spring 行，两条路径都验。
    const W = 48, H = 24, N = W * H;
    const GJ = loadClimate(false), GR = loadClimate(true);
    for (const [s, declSeason] of [[1, 90], [0, 0]]) {
        const A = makeInputs(W, H, 6), B = makeInputs(W, H, 6);
        const common = inp => [inp.rain, inp.background, inp.isLand, inp.coastLand, inp.distLand, inp.distOcean, inp.eC, inp.regionalLand, inp.coastalAnomaly, inp.seaBreeze, inp.windSea, inp.T, inp.Pp, inp.u, inp.v, inp.contin, inp.fetchEastSea, inp.fetchWestSea, inp.fetchEquatorSea, inp.fetchEastLee, inp.fetchWestLee, inp.influence, inp.transient, inp.lat, inp.itczArr, 2.5, inp.itczMix, inp.normalBands, declSeason, 90, 120, 1.0, 1.3, 0.4, 30, 60, W, H];
        const pJ = new Float32Array(N), pR = new Float32Array(N);
        const paJ = new Float32Array(N), paR = new Float32Array(N);
        const wJ = new Float32Array(N), wR = new Float32Array(N);
        GJ.Climate.precipFinalJs(pJ, paJ, wJ, makeNormAt(GJ, A, s, 90, 120), s, ...common(A));
        assert.equal(GR.Climate.precipFinal(pR, paR, wR, s, ...common(B)), true, `s=${s} WASM 路径应成功`);
        assertCloseWithNaN(pR, pJ, 1e-9, `pr(s=${s},tilt=90)`);
        assertCloseWithNaN(paR, paJ, 1e-9, `passing(s=${s},tilt=90)`);
        assertCloseWithNaN(wR, wJ, 1e-9, `weights(s=${s},tilt=90)`);
    }
});

test("precipFinal: 同一实例二次调用不残留上次 passing/weights（静态缓冲清零）", () => {
    const W = 48, H = 24, N = W * H, s = 1;
    const GR = loadClimate(true);
    const declSeason = 23.44;
    const common = inp => [inp.rain, inp.background, inp.isLand, inp.coastLand, inp.distLand, inp.distOcean, inp.eC, inp.regionalLand, inp.coastalAnomaly, inp.seaBreeze, inp.windSea, inp.T, inp.Pp, inp.u, inp.v, inp.contin, inp.fetchEastSea, inp.fetchWestSea, inp.fetchEquatorSea, inp.fetchEastLee, inp.fetchWestLee, inp.influence, inp.transient, inp.lat, inp.itczArr, 2.5, inp.itczMix, inp.normalBands, declSeason, 23.44, 120, 1.0, 1.3, 0.4, 30, 60, W, H];
    // 第一轮：全部近岸格（passing/weights 会被写入非零值）
    const A = makeInputs(W, H, 6);
    A.coastLand.fill(0);
    const p1 = new Float32Array(N), pa1 = new Float32Array(N), w1 = new Float32Array(N);
    assert.equal(GR.Climate.precipFinal(p1, pa1, w1, s, ...common(A)), true);
    assert.ok(pa1.some(v => v !== 0), "第一轮 passing 应有非零值（证明缓冲被写过）");
    // 第二轮：全部远海格（shore=-1，内核不再写 passing/weights，只应输出清零结果）
    const B = makeInputs(W, H, 6);
    B.coastLand.fill(-1);
    const p2 = new Float32Array(N), pa2 = new Float32Array(N), w2 = new Float32Array(N);
    assert.equal(GR.Climate.precipFinal(p2, pa2, w2, s, ...common(B)), true);
    assert.ok(pa2.every(v => v === 0), "第二轮 passing 不得残留第一轮数据");
    assert.ok(w2.every(v => v === 0), "第二轮 weights 不得残留第一轮数据");
});
