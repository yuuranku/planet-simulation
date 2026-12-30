'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ Math });
worker.self = worker;
for (const file of ['core/noise-core', 'town/landmark-plan', 'town/landmark-sections', 'town/landmark-terrain']) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}
const terrain = vm.runInContext('LandmarkTerrain', worker);
const plan = vm.runInContext('LandmarkPlan', worker);

// Use one sample per vertex of the full-size natural terrain mesh.
const nf = 385;
const half = 1680;
const cf = (2 * half) / (nf - 1);
const center = (nf * nf - 1) / 2;
function survey(form, id = 'magic-skysteps') {
    const grid = {
        nf,
        cf,
        dem: new Float32Array(nf * nf).fill(85),
        depth: new Float32Array(nf * nf).fill(-85),
        kind: new Uint8Array(nf * nf),
        wd: new Float32Array(nf * nf).fill(1000)
    };
    const lake = center + 77 + 37 * nf;
    grid.kind[lake] = 2;
    grid.depth[lake] = 6;
    grid.wd[lake] = -4;
    grid.wd[lake - 1] = 0;
    const { site, tint } = terrain.sculpt(grid, {
        id,
        form,
        half,
        siteHalf: 1120,
        heading: Math.PI / 2,
        seaHeading: 0
    });
    assert.equal(grid.dem[lake], 85);
    assert.equal(grid.depth[lake], 6);
    assert.equal(grid.kind[lake], 2);
    assert.equal(grid.dem[lake - 1], 85);
    assert.ok(grid.dem.every(Number.isFinite));
    assert.ok(tint.every((v) => v >= 0 && v <= 1));
    return { dem: grid.dem, site };
}

test('石林与烛林保留柱间碎石和矮灌丛，落点避开柱脚', () => {
    for (const [id, identity] of [
        ['nat-pinnacles', 'n_ed41ec'],
        ['magic-candles', 'n_218289']
    ]) {
        const { features } = survey(plan.seed(362986652, identity), id).site;
        const pillars = features.filter((q) => ['spire', 'splinter', 'chimney'].includes(q.type));
        const debris = features.filter((q) => q.type === 'talus' || q.type === 'scrub');
        assert.ok(pillars.length && debris.length);
        for (const q of debris) {
            for (const p of pillars) {
                const radius = p.size * (p.type === 'chimney' ? 0.21 : 0.16);
                assert.ok(Math.hypot(q.x - p.x, q.y - p.y) > radius);
            }
        }
    }
});

test('风蚀浮阶的两道崖肩夹着低谷，岩块集中在崖脚，同种子保留相同形态', () => {
    const form = plan.seed(362986652, 'n_acf645');
    const original = survey(form);
    assert.deepEqual(survey(form), original);
    const other = survey(212);
    assert.notDeepEqual(original.dem, other.dem);
    for (const { dem, site } of [original, other]) {
        const { fault } = plan.quarry(site.form);
        const debris = site.features.filter((q) => q.type === 'tumbled');
        assert.ok(debris.length > 0);
        assert.ok(debris.every((q) => fault(q.x / site.unit, q.y / site.unit) < 0));
        const scale = site.unit / cf;
        const extent = Math.floor(9 * scale);
        for (const side of [-1, 1]) {
            let peaks = 0;
            let points = 0;
            for (let j = -extent; j <= extent; j++) {
                const row = center + j * nf;
                let high = -Infinity;
                for (let i = Math.ceil(6 * scale); i <= 15 * scale; i++) {
                    const k = row + side * i;
                    const z = dem[k];
                    high = Math.max(high, z);
                    if (z > dem[k + 1] && z > dem[k - 1] && z > dem[k + nf] && z > dem[k - nf]) peaks++;
                    points++;
                }
                assert.ok(high - dem[row] > 2 * site.unit, `missing wall: ${site.form}, ${side}, ${j}`);
            }
            // A field of independent one-cell peaks is the sawtooth regression.
            assert.ok(peaks / points < 0.05, `noisy wall: ${site.form}, ${side}, ${peaks}/${points}`);
        }
    }
});

test('云上长河的每条瀑布都落进相通的水潭，山脊不刺穿悬河', () => {
    const unit = 1120 * 0.055;
    const at = (x, y) => center + Math.round((x * unit) / cf) + nf * Math.round((y * unit) / cf);
    const layouts = new Set();
    for (const form of [plan.seed(362986652, 'n_aeb0e5'), 87, 512]) {
        const { basins, flow } = plan.aerialRiver(form);
        const grid = {
            nf,
            cf,
            dem: Float32Array.from({ length: nf * nf }, (_, i) => 85 + 0.04 * ((i % nf) * cf - half)),
            depth: new Float32Array(nf * nf).fill(-85),
            kind: new Uint8Array(nf * nf),
            wd: new Float32Array(nf * nf).fill(1000)
        };
        terrain.sculpt(grid, {
            id: 'magic-skywater',
            form,
            half,
            siteHalf: 1120,
            heading: Math.PI / 2,
            seaHeading: 0
        });
        layouts.add(basins.length);
        // Follow connected water, even where the cut bends between plunge pools.
        const pools = basins.map(({ x, y }) => at(x, y));
        const wet = new Set([pools[0]]);
        for (const k of wet) {
            assert.ok(grid.depth[k] > 0);
            assert.ok(Math.abs(grid.dem[k] + grid.depth[k] - 85) < 0.001);
            for (const j of [k - nf, k + nf, k - 1, k + 1]) if (grid.kind[j]) wet.add(j);
        }
        assert.ok(pools.every((k) => wet.has(k)));
        for (let i = 0; i <= 100; i++) {
            for (const side of [-1, 0, 1]) {
                const [x, y, z] = flow(i / 100, side);
                assert.ok(grid.dem[at(x, y)] < 85 + unit * z);
            }
        }
    }
    assert.equal(layouts.size, 2);
});

test('负岳巨龟的林冠给溪床留出水道，溪岸仍有树林', () => {
    for (const form of [plan.seed(362986652, 'n_26619f'), 205, 1218]) {
        const { course, streamHalfWidth } = plan.carapace(form);
        const grid = {
            nf,
            cf,
            dem: new Float32Array(nf * nf).fill(-8),
            depth: new Float32Array(nf * nf).fill(8),
            kind: new Uint8Array(nf * nf).fill(1),
            wd: new Float32Array(nf * nf).fill(-1000)
        };
        const { site } = terrain.sculpt(grid, {
            id: 'magic-tortoise',
            form,
            half,
            siteHalf: 1120,
            heading: Math.PI / 2,
            seaHeading: 0
        });
        const groves = site.features.filter((q) => q.type === 'isletGrove');
        const water = Array.from({ length: 161 }, (_, i) => course(i / 160));
        let nearBank = 0;
        for (const grove of groves) {
            const u = grove.x / site.unit;
            const v = grove.y / site.unit;
            const distance = Math.min(...water.map(({ x, y }) => Math.hypot(x - u, y - v)));
            const margin = distance - streamHalfWidth - (0.72 * grove.size) / site.unit;
            assert.ok(margin > 0, `overgrown stream: ${form}, ${grove.key}`);
            if (margin < 1) nearBank++;
        }
        assert.ok(nearBank > 0, `barren shore: ${form}`);
    }
});
