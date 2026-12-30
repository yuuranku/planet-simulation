'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

// 同一片高地分成四带，南北半球冷暖季相反。两侧保留海岸与普通陆地对照。
const W = 32,
    H = 16,
    N = W * H;
const field = (v = 0) => new Float32Array(N).fill(v);
const cfg = { seed: 123, radius: 640, flux: 1361 };
const progress = () => {};

function highland() {
    const elev = field(475),
        zone = new Uint8Array(N),
        strength = new Uint8Array(N);
    const T0 = [18, 30, 18, 6].map(field);
    T0[1].fill(6, N / 2);
    T0[3].fill(30, N / 2);
    for (let i = 0; i < N; i++) {
        const x = i % W;
        if (x === 0 || x === W - 1) elev[i] = -40;
        if (x >= 4 && x < 28) {
            zone[i] = 9 + Math.floor((x - 4) / 6);
            strength[i] = 255;
        }
    }
    const dimensions = { W, H, cW: W, cH: H, f: 1 };
    const F = { cosLat: Float32Array.from({ length: H }, (_, y) => Math.sin((Math.PI * (y + 0.5)) / H)) };
    return {
        P: { ...dimensions, elev, F, upsample: (grid) => grid.slice() },
        M: { ...dimensions, seed: cfg.seed, surface: { zone, strength }, sites: [] },
        K: {
            ...dimensions,
            T0,
            T0ann: field(18),
            Ps: [250, 250, 250, 250].map(field),
            monsoon: [0, 0, 0, 0].map(field),
            decl: [0, 23, 0, -23]
        }
    };
}

test('四种地貌按种子塑形，保留原有海岸、普通陆地和固定地形', () => {
    const { P, M } = highland();
    const repeat = highland().P,
        other = highland().P,
        fixed = highland().P;
    MagicRelief.sculpt(fixed, { ...M, fixedTerrain: true });
    assert.deepEqual(fixed.elev, P.elev);
    MagicRelief.sculpt(P, M);
    MagicRelief.sculpt(repeat, M);
    MagicRelief.sculpt(other, { ...M, seed: cfg.seed + 1 });
    assert.deepEqual(P.elev, repeat.elev);
    const band = (planet, id) => planet.elev.filter((_, i) => M.surface.zone[i] === id);
    assert.deepEqual(band(P, 0), band(fixed, 0));
    assert.equal(P.minE, Math.min(...P.elev));
    assert.equal(P.maxE, Math.max(...P.elev));
    for (const id of [9, 10, 11, 12]) {
        const z = band(P, id);
        assert.notDeepEqual(z, band(other, id));
        assert.ok(Math.min(...z) > 0);
        if (id === 11) assert.ok(Math.max(...z) < 475);
        else if (id === 10) assert.ok(Math.min(...z) < 475 && Math.max(...z) > 475);
        else assert.ok(Math.min(...z) > 475);
    }
});

test('暖冬与雷暴跟随本地季节、季风和实际覆盖，年均温与四季一致', () => {
    const { M, K } = highland();
    K.monsoon[0][24] = 2;
    K.monsoon[0][25] = -2;
    MagicRelief.climate(M, K);
    assert.ok(K.Ps[0][24] > K.Ps[0][25]);
    for (const [row, summer, winter] of [
        [0, 1, 3],
        [N / 2, 3, 1]
    ]) {
        const valley = row + 18,
            plateau = row + 24;
        assert.ok(K.T0[winter][valley] > 6 && K.T0[summer][valley] < 30);
        assert.ok(K.Ps[summer][plateau] > 250 && K.Ps[winter][plateau] < 250);
    }
    K.T0ann.forEach((v, i) => assert.ok(Math.abs(K.T0.reduce((total, q) => total + q[i] / 4, 0) - v) < 1e-5));
    const partial = highland();
    partial.M.surface.strength.fill(0);
    partial.M.surface.strength[4] = 255;
    MagicRelief.climate({ ...partial.M, cW: W / 2, cH: H / 2, f: 2 }, partial.K);
    assert.ok(Math.abs((18 - partial.K.T0ann[2]) * 4 - (18 - K.T0ann[4])) < 1e-5);
    assert.equal(partial.K.Ps[0][3], 250);
});

test('云岭、沙海、春谷、雷原的水热差异传至群系与水系，冰盖和海面不生林', () => {
    const { P, M, K } = highland();
    const initial = Climate.derive(P, K, cfg, progress);
    const natural = Hydro.simulate(P, initial, cfg, progress);
    MagicRelief.sculpt(P, M);
    MagicRelief.climate(M, K);
    const Cl = Climate.derive(P, K, cfg, progress);
    const hydro = Hydro.simulate(P, Cl, cfg, progress);
    assert.notDeepEqual(hydro.down, natural.down);
    assert.notDeepEqual(hydro.q, natural.q);
    Cl.snow[4] = 2;
    Cl.biome[5] = 255;
    Cl.veg[4] = Cl.veg[5] = 0;
    MagicRelief.vegetation(M, Cl);
    assert.equal(Cl.veg[4] + Cl.veg[5], 0);
    const cloud = 6,
        desert = 12,
        valley = 18,
        plateau = 24;
    assert.ok(Cl.Pann[cloud] > 1000 && Cl.Tann[cloud] < initial.Tann[cloud]);
    assert.equal(Cl.biome[cloud], 13);
    assert.ok(Cl.Pann[desert] < 250 && Cl.Tann[desert] > initial.Tann[desert]);
    assert.ok(Cl.veg[desert] < initial.veg[desert] && [7, 8].includes(Cl.biome[desert]));
    assert.ok(Cl.Tann[valley] > initial.Tann[valley] && Cl.veg[valley] > initial.veg[valley]);
    const growingMonths = (cover, height) =>
        Climate.temperatureMonths(...cover.Ts.map((quarter) => quarter[valley] - height * 0.0065)).warmMonths;
    assert.ok(growingMonths(Cl, P.elev[valley]) > growingMonths(initial, 475));
    assert.equal(Cl.biome[plateau], 14);
    assert.ok(Cl.veg[desert] < Cl.veg[plateau] && Cl.veg[plateau] < Cl.veg[cloud]);
});
