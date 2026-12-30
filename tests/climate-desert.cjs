'use strict';
// Run with node tests/climate-desert.cjs from the repository root.
const assert = require('node:assert/strict');
global.self = global.window = global;
require('../site/engine/app/config.js');
for (const name of ['noise-core', 'noise', 'military', 'terrain-coast', 'planet', 'climate-normals', 'climate'])
    require('../site/engine/core/' + name + '.js');

function measure(cfg, planet = Planet.build(cfg, () => {})) {
    const weather = Climate.simulate(planet, cfg, () => {});
    const { koppen, biome, Pann } = Climate.derive(planet, weather, cfg, () => {});
    let area = 0, desert = 0, barren = 0;
    for (let y = 0; y < cfg.H; y++) {
        const weight = Math.sin(Math.PI * (y + 0.5) / cfg.H);
        for (let x = 0; x < cfg.W; x++) {
            const i = y * cfg.W + x;
            if (koppen[i] === 255) continue;
            assert.ok(Number.isFinite(Pann[i]) && Pann[i] >= 0);
            area += weight;
            if (koppen[i] === 3 || koppen[i] === 4) desert += weight;
            if (biome[i] === 7 || biome[i] === 8) barren += weight;
        }
    }
    assert.ok(Math.abs(desert - barren) / area < 0.01);
    return desert / area;
}

const state = Config.defaults();
state.seed = 602423356;
state.res = 1088;
const reference = measure(Config.toCfg(state));
Object.assign(state.a, {
    north: 'ocean', south: 'ocean', structure: 'A', land: '0.35', coast: 'A',
    spin: 'retro', orbit: 'A', star: '1460', climate: 'C'
});
const cfg = Config.toCfg(state);
const planet = Planet.build(cfg, () => {});
const dry = measure({ ...cfg, moisture: 1 }, planet);
const wet = measure(cfg, planet);
state.a.structure = 'C';
const split = measure(Config.toCfg(state));
state.a.structure = 'A';
state.a.land = '0.45';
const wide = measure(Config.toCfg(state));
console.table({ reference, dry, wet, split, wide });
assert.ok(reference > 0.15 && reference < 0.30);
assert.ok(wet < 0.20 && wet < reference && wet < dry);
assert.ok(0 < split && split < wet && wet < wide);
