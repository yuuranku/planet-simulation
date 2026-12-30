'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ self: {}, Math });
for (const file of ['rng', 'geom', 'archipelago-shelf', 'landscape-art', 'landform', 'skeleton', 'worker-entry']) {
    const filename = path.join(__dirname, '../site/engine/town', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}

function mountain(proto, worldSeed) {
    const nf = 65,
        half = proto === 'nat-mesa' ? 1050 : 1150,
        n = 17;
    const cf = (2 * half) / (nf - 1);
    const fine = {
        nf,
        cf,
        kind: new Uint8Array(nf * nf),
        dem: new Float32Array(nf * nf).fill(2600),
        wd: new Float32Array(nf * nf).fill(1e5),
        depth: new Float32Array(nf * nf).fill(-1000)
    };
    const lake = nf * 32 + 13;
    fine.kind[lake] = 2;
    fine.wd[lake] = -5;
    fine.depth[lake] = 4;
    const meta = { proto, geoMeta: { heading: 0.3, reliefM: 310 } };
    const input = {
        key: { worldSeed, cityIndex: 7 },
        city: { naturalSite: meta },
        climate: { snowLineM: 2880, tempC: 2 },
        frame: { half, cell: (2 * half) / (n - 1), n },
        fine,
        elevation: new Float32Array(n * n),
        land: new Float32Array(n * n),
        waterKind: new Uint8Array(n * n),
        freshLake: new Uint8Array(n * n),
        wetland: new Float32Array(n * n),
        rivers: []
    };
    worker.refineSiteTerrain(input, meta);
    assert.equal(fine.dem[lake], 2600);
    assert.equal(fine.depth[lake], 4);
    for (let i = 0; i < nf; i++) {
        assert.equal(fine.dem[i], 2600);
        assert.equal(fine.dem[i * nf + nf - 1], 2600);
    }
    const site = { fine, half, landscape: { cover: 'alpine' }, fbil: worker.fineSampler(input) };
    const { px } = worker.terrainImageFine(site, { seed: worldSeed }, input, null);
    const { heights, rim } = worker.cityMeshHeights(fine, half, false);
    const side = Math.sqrt(heights.length);
    assert.ok(heights.every(Number.isFinite));
    const center = (nf * nf - 1) / 2;
    assert.equal(heights[(side * side - 1) / 2], fine.dem[center]);
    assert.equal(heights[rim * side + rim], 2600);
    const max = Math.max(...fine.dem);
    assert.ok(max > 2780 && max < 3800);
    if (proto === 'nat-volcano') {
        assert.ok(max - fine.dem[center] > 115);
        assert.ok(px[4 * center] > px[4 * center + 2] + 70);
    }
    if (proto === 'nat-mesa') assert.ok(fine.dem[center] > 2780);
    if (proto === 'nat-summit') assert.ok(px.some((red, i) => !(i % 4) && red > 193 && px[i + 2] > 215));
    return { px, dem: fine.dem };
}

test('山岳共用实景高程与三维网格，同种子稳定，换种子改变山脊轮廓', () => {
    for (const id of ['nat-summit', 'nat-volcano', 'nat-mesa']) {
        const first = mountain(id, 100);
        assert.deepEqual(mountain(id, 100), first);
        const other = mountain(id, 168);
        const changed = first.dem.filter((h, i) => Math.abs(h - other.dem[i]) > 45);
        assert.ok(changed.length > first.dem.length * 0.06, id + ' changed ' + changed.length);
    }
});

test('雪山的两侧都有独立次峰，鞍部与峰顶保持可见高差', () => {
    for (const seed of [100, 168, 932]) {
        const { dem } = mountain('nat-summit', seed);
        const n = Math.sqrt(dem.length),
            top = dem.indexOf(Math.max(...dem));
        const cx = top % n,
            cy = Math.floor(top / n);
        const peaks = [];
        for (let k = 0; k < dem.length; k++) {
            const x = k % n,
                y = Math.floor(k / n);
            if (dem[k] < 2860 || Math.hypot(x - cx, y - cy) < 8) continue;
            if ([-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1].some((d) => dem[k + d] >= dem[k])) continue;
            let saddle = dem[k];
            for (let i = 1; i < 20; i++) {
                const u = Math.round(x + ((cx - x) * i) / 20);
                const v = Math.round(y + ((cy - y) * i) / 20);
                saddle = Math.min(saddle, dem[u + n * v]);
            }
            if (dem[k] - saddle >= 78) peaks.push([x - cx, y - cy]);
        }
        assert.ok(
            peaks.some(([x, y]) => peaks.some(([u, v]) => x * u + y * v < 0)),
            'seed ' + seed
        );
    }
});

test('连续冰盖没有人为描边，仅受力裂带产生裂隙', () => {
    const nf = 65,
        count = nf * nf;
    const seam = new Uint8Array(count);
    const fine = {
        nf,
        dem: new Float32Array(count).fill(410),
        depth: new Float32Array(count),
        kind: new Uint8Array(count),
        wd: new Float32Array(count).fill(300),
        realm: { frost: { ice: new Uint8Array(count).fill(255) }, seam }
    };
    const edges = () => worker.naturalMesh(worker.cityMeshHeights(fine, 1480, true, true), fine, 'magic-frost', 17);
    assert.equal(edges().length, 0);
    for (let j = 12; j < 54; j++) seam[j * nf + 32] = 255;
    const cracks = edges();
    assert.ok(cracks.length > 0);
    for (const line of cracks) for (let i = 0; i < line.length; i += 2) assert.ok(Math.abs(line[i]) < 90);
});
