'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

const progress = () => {};
function settings() {
    const state = { ...Config.defaults(), seed: 103015132, res: 272 };
    // 女士星的近似轮廓。低分辨率验证海洋通道、干燥腹地和季节雨量，不依赖单个海岸格。
    Object.assign(state.a, {
        north: 'ocean', south: 'land', plates: '8', structure: 'A', newWorld: 'no',
        land: '0.35', coast: 'A', interior: 'A', orbit: 'A', day: '20', radius: '6400'
    });
    return Config.toCfg(state);
}

function measure(planet, cfg) {
    const weather = Climate.simulate(planet, cfg, progress);
    for (const season of weather.Ps)
        assert.ok(season.every(mm => Number.isFinite(mm) && mm >= 0));
    const { Pann, koppen } = Climate.derive(planet, weather, cfg, progress);
    const { W, H, elev } = planet;
    return (west, east, south, north) => {
        let count = 0, rain = 0, desert = 0;
        for (let y = 0; y < H; y++) {
            const lat = 90 - (y + 0.5) * 180 / H;
            if (lat < south || lat > north) continue;
            for (let x = 0; x < W; x++) {
                const lon = (x + 0.5) * 360 / W - 180, i = y * W + x;
                if (lon < west || lon > east || elev[i] <= 0 || elev[i] >= 700) continue;
                count++;
                rain += Pann[i];
                if (koppen[i] === 3 || koppen[i] === 4) desert++;
            }
        }
        assert.ok(count > 40);
        return { rain: rain / count, desert: desert / count };
    };
}

test('女士星两条低地通道有季节降水，远离海洋的腹地保持干旱', () => {
    const cfg = settings(), planet = Planet.build(cfg, progress);
    const region = measure(planet, cfg);
    const north = region(104, 137, 19, 29);
    const south = region(79, 113, -34, -24);
    const interior = region(125, 145, -29, -20);
    assert.ok(interior.desert > 0.7);
    for (const plain of [north, south]) {
        assert.ok(plain.rain > 220 && plain.rain > interior.rain * 1.3);
        assert.ok(plain.desert < interior.desert - 0.15);
    }
});

test('同一海岸平原加设高山后，两半球的背风低地都应比开阔地干', () => {
    const cfg = settings(), planet = Planet.build(cfg, progress);
    const { W, H, elev } = planet;
    function continent(ridge) {
        for (let y = 0; y < H; y++) {
            const lat = 90 - (y + 0.5) * 180 / H;
            for (let x = 0; x < W; x++) {
                const lon = (x + 0.5) * 360 / W - 180;
                const ocean = Math.abs(lat) > 65 || Math.abs(lon) > 75;
                elev[y * W + x] = ocean ? -500 : lon > -66 && lon < -61 ? ridge : 80;
            }
        }
        return measure(planet, cfg);
    }
    const plain = continent(80), ridge = continent(4000);
    for (const [s, n] of [[33, 42], [-42, -33]]) {
        const open = plain(-58, -47, s, n), lee = ridge(-58, -47, s, n);
        assert.ok(lee.rain < 0.9 * open.rain);
    }
});
