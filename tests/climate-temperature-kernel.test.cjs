"use strict";
// 逐季温度场 Rust 内核：合成输入下 T/seaBreeze/T0ann 四季逐位一致。
// JS 路径的 normAt 回调在测试里按 simulate 闭包同法用真实 normalTerms 拼装。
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
        G.Climate.bindTemperature(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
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
    const eC = fill(() => rnd() * 5000 - 2000);
    const isLand = new Uint8Array(N), coastLand = new Int32Array(N);
    const distOcean = new Float32Array(N), distLand = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        isLand[i] = eC[i] > 0 ? 1 : 0;
        distOcean[i] = rnd() * 3000;
        distLand[i] = rnd() * 3000;
        coastLand[i] = rnd() > 0.15 ? (rnd() * N) | 0 : -1;
    }
    const lat = new Float32Array(H);
    for (let y = 0; y < H; y++) lat[y] = -75 + 150 * (y / (H - 1));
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
    return {
        isLand, coastLand, distOcean, distLand, eC, lat, normalBands,
        lakeCover: fill(() => rnd() * 0.4),
        continW: fill(() => rnd()), continS: fill(() => rnd()),
        coastalAnomaly: fill(() => rnd() * 16 - 8),
        anomaly: fill(() => rnd() * 16 - 8),
        coastReach: fill(() => rnd()),
        regionalLand: fill(() => rnd()),
        fetchEastSea: fill(() => rnd() * 9 - 3), fetchWestSea: fill(() => rnd() * 9 - 3),
        fetchEquatorSea: fill(() => rnd() * 9 - 3),
        fetchEastLee: fill(() => rnd() * 2000), fetchWestLee: fill(() => rnd() * 2000),
    };
}

function makeNormAt(G, inp, season, cellKm) {
    const normalValues = new Float64Array(32);
    const TN = G.Climate.TEMP_NORMAL;
    return (y, i, base) => {
        const j = inp.coastLand[i];
        if (j < 0) return 0;
        const b = inp.normalBands[y], hemisphere = Math.tanh(inp.lat[y] / 9), tiltRatio = Math.min(1.55, 23.44 / 23.44);
        const warm = (season === 1 ? 1 : season === 3 ? -1 : 0) * hemisphere * tiltRatio;
        const spring = (season === 0 ? 1 : season === 2 ? -1 : 0) * hemisphere * tiltRatio;
        G.Climate.normalTerms(normalValues, b[0], b[1], b[2], b[3], inp.fetchEastSea[j], inp.fetchWestSea[j],
            inp.fetchEquatorSea[j], inp.fetchEastLee[j], inp.fetchWestLee[j], Math.min(1, inp.distOcean[j] / 1400),
            inp.regionalLand[j], Math.max(0, inp.eC[j]) / 2500, inp.coastalAnomaly[j] / 4, warm, spring, base);
        let sum = 0;
        for (let k = 0; k < 32; k++) sum += TN[k] * normalValues[k];
        return sum * (inp.isLand[i] ? 1 : Math.max(0, 1 - inp.distLand[i] / (3 * cellKm)));
    };
}

for (const [W, H, seed, seasons] of [[48, 24, 4, [0, 1, 2, 3]], [31, 47, 9, [1]]]) {
    test(`temperature ${W}x${H}: T/breeze/T0ann 逐位一致`, () => {
        const GJ = loadClimate(false), GR = loadClimate(true);
        for (const season of seasons) {
            const inJ = makeInputs(W, H, seed), inR = makeInputs(W, H, seed);
            const N = W * H;
            const TJ = new Float32Array(N), TR = new Float32Array(N);
            const BJ = new Float32Array(N), BR = new Float32Array(N);
            const AJ = new Float32Array(N).fill(7.25), AR = new Float32Array(N).fill(7.25);
            const Qs = new Float32Array(H), Qprev = new Float32Array(H), Qann = new Float32Array(H), annualAir = new Float32Array(H);
            const rnd = mulberry(seed * 10 + season);
            for (let y = 0; y < H; y++) {
                Qs[y] = rnd() * 400; Qprev[y] = rnd() * 400; Qann[y] = rnd() * 400;
                annualAir[y] = 27 - Math.abs(inJ.lat[y]) * 0.5;
            }
            const declSeason = [0, 23.44, 0, -23.44][season];
            const first = season === 0;
            GJ.Climate.temperatureSeasonJs(TJ, BJ, AJ, first, makeNormAt(GJ, inJ, season, 120), inJ.isLand, inJ.lakeCover, inJ.continW, inJ.continS, inJ.coastalAnomaly, inJ.anomaly, inJ.fetchEastSea, inJ.fetchWestSea, inJ.coastLand, inJ.coastReach, annualAir, Qs, Qprev, Qann, inJ.lat, declSeason, 1.1, 30, 1.5, 0, W, H);
            assert.equal(GR.Climate.temperatureSeason(TR, BR, AR, first, season, 23.44, inR.isLand, inR.lakeCover, inR.continW, inR.continS, inR.coastalAnomaly, inR.anomaly, inR.coastLand, inR.coastReach, inR.distOcean, inR.distLand, inR.eC, inR.regionalLand, inR.fetchEastSea, inR.fetchWestSea, inR.fetchEquatorSea, inR.fetchEastLee, inR.fetchWestLee, inR.normalBands, annualAir, Qs, Qprev, Qann, inR.lat, declSeason, 1.1, 30, 120, 1.5, 0, W, H), true);
            assert.deepEqual(Array.from(TR), Array.from(TJ));
            assert.deepEqual(Array.from(BR), Array.from(BJ));
            assert.deepEqual(Array.from(AR), Array.from(AJ));
        }
    });
}
