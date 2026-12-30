'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ Math });
worker.self = worker;
for (const file of [
    'rng',
    'geom',
    '../core/noise-core',
    'landmark-plan',
    'landmark-sections',
    'landmark-terrain',
    'archipelago-shelf',
    'landscape-art',
    'landform',
    'skeleton',
    'worker-entry'
]) {
    const filename = path.join(__dirname, '../site/engine/town', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}

function survey(proto, seaHeading) {
    const meta = {
        proto,
        worldSeed: 362986652,
        id: 'coast-8',
        siteMode: 'landmark-ground',
        siteHalf: 1120,
        geoMeta: { seaHeading },
        roadPolicy: 'none'
    };
    const nf = 97,
        half = 1.5 * meta.siteHalf,
        n = 17;
    const fine = {
        nf,
        cf: (2 * half) / (nf - 1),
        kind: new Uint8Array(nf * nf),
        dem: new Float32Array(nf * nf).fill(34),
        depth: new Float32Array(nf * nf).fill(-34),
        wd: new Float32Array(nf * nf).fill(1e5)
    };
    const input = {
        key: { worldSeed: 362986652, cityIndex: 8 },
        city: { naturalSite: meta },
        frame: { half, cell: (2 * half) / (n - 1), n },
        fine,
        rivers: [],
        elevation: new Float32Array(n * n),
        land: new Float32Array(n * n),
        waterKind: new Uint8Array(n * n),
        freshLake: new Uint8Array(n * n),
        wetland: new Float32Array(n * n)
    };
    worker.refineSiteTerrain(input, meta);
    const { plan, roads } = worker.planSiteAccess({ half, cell: fine.cf, fine }, {}, 'natural', meta, {});
    assert.equal(roads.length, 0);
    assert.ok(Math.abs(plan.heading + Math.PI / 2 - seaHeading) < 1e-9);
    assert.ok(fine.kind.some((t) => t === 0) && fine.kind.some((t) => t === 1));
    for (let i = 0; i < fine.kind.length; i++) {
        assert.ok(Number.isFinite(fine.dem[i] + fine.wd[i]));
        assert.equal(fine.kind[i], Number(fine.depth[i] > 0));
        assert.ok(Math.abs(fine.depth[i] + fine.dem[i]) < 0.001);
        assert.equal(fine.wd[i] < 0, !!fine.kind[i]);
    }
    return fine;
}

for (const proto of ['nat-mangrove', 'nat-arches', 'nat-icefjord']) {
    test(proto + ' 从陆地样点形成真实海湾，水面和模型一同随外海方向转动', () => {
        const east = survey(proto, 0),
            south = survey(proto, Math.PI / 2);
        const { nf } = east;
        for (let y = 0; y < nf; y++)
            for (let x = 0; x < nf; x++) {
                const k = y * nf + x,
                    turned = x * nf + nf - 1 - y;
                assert.equal(east.kind[k], south.kind[turned]);
                assert.ok(Math.abs(east.dem[k] - south.dem[turned]) < 0.01);
            }
        const center = (nf * nf - 1) / 2;
        assert.equal(east.kind[center + 30], 1);
        assert.equal(east.kind[center - 30], 0);
        if (proto === 'nat-icefjord') assert.ok(east.depth[center] > 50);
        if (proto === 'nat-mangrove') {
            let channels = 0;
            for (let i = 1; i < nf; i++)
                if (east.kind[i * nf + (nf - 1) / 2] && !east.kind[(i - 1) * nf + (nf - 1) / 2]) channels++;
            assert.ok(channels >= 2);
        }
    });
}

test('潮树迷湾的主水道沿河曲连通外海，树岛不截断上游', () => {
    const { terrain, plan } = vm.runInContext('({terrain:LandmarkTerrain,plan:LandmarkPlan})', worker);
    const id = 'nat-mangrove';
    const nf = 245,
        half = 1680,
        siteHalf = 1120;
    const cf = (2 * half) / (nf - 1);
    for (const seed of [362986652, 194407881, 822507608, 716441607, 18, 119]) {
        const form = plan.seed(seed, 'n_264dfc');
        const { meander } = plan.field(id, form);
        const grid = {
            nf,
            cf,
            kind: new Uint8Array(nf * nf),
            dem: new Float32Array(nf * nf).fill(34),
            depth: new Float32Array(nf * nf).fill(-34),
            wd: new Float32Array(nf * nf).fill(1e5)
        };
        const { site } = terrain.sculpt(grid, { id, half, form, siteHalf, seaHeading: Math.PI / 2, heading: 0 });
        // Only follow submerged edges in the main bend. An open shortcut
        // through an outer tidal pool must not hide a broken middle reach.
        const local = (i) => (i * cf - half) / site.unit;
        const row = (v) => Math.round((v * site.unit + half) / cf);
        const head = row(-10.5),
            mouth = row(12);
        const queue = [];
        for (let y = head; y <= mouth; y++) {
            const center = meander(local(y));
            for (let x = 0; x < nf; x++) {
                const k = y * nf + x;
                if (Math.abs(local(x) - center) > 1.24) grid.kind[k] = 0;
                if (y === mouth && grid.kind[k]) queue.push(k);
            }
        }
        let upstream = mouth;
        while (queue.length && upstream > head) {
            const k = queue.pop();
            upstream = Math.min(upstream, Math.floor(k / nf));
            for (const n of [k - 1, k + 1, k - nf, k + nf]) {
                if (n < head * nf || n >= (mouth + 1) * nf || !grid.kind[n]) continue;
                grid.kind[n] = 0;
                queue.push(n);
            }
        }
        assert.equal(upstream, head, String(seed));
    }
});
