'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = (name) => fs.readFileSync(path.join(__dirname, '../site/engine/town', name + '.js'), 'utf8');
const ctx = vm.createContext({ self: {} });
for (const name of ['contract', 'rng', 'geom', 'landform', 'worker-entry', 'region-naturals']) {
    vm.runInContext(town(name), ctx, { filename: name });
}
vm.runInContext(town('region-landscape').replace('return {paint};', 'return {deltaBay,shoreJoin,waterRings};'), ctx);
const { deltaBay, shoreJoin, waterRings } = ctx.self.RegionLandscape;
const flat = () => 0;

test('三角洲朝实测水域开口，转弯后没有横跨河口的直堤', () => {
    const H = 1250;
    for (const angle of [0, -0.203, 0.753, 2.08]) {
        const c = Math.cos(angle),
            s = Math.sin(angle);
        const land = (x, y) => Math.hypot(c * x + s * y - 5200, c * y - s * x - 1800) - 1500;
        const bay = deltaBay(H, 52000, 400, angle, land, flat);
        const level = (a, b) => {
            const x = a * c - b * s,
                y = a * s + b * c;
            return bay(x, y, land(x, y));
        };
        assert.ok(level(-H, 0) > 0);
        for (let a = H; a <= 5200; a += 50) assert.ok(level(a, (a - H) * 0.45) < 0, String(a));
        assert.ok(level(2000, 9000) > 0);
        assert.ok(level(2000, -9000) > 0);
    }
});

test('分汊向海一侧出图，内陆河与水塘不会在图外长出海湾', () => {
    const nf = 101,
        cf = 10,
        H = 500;
    const kind = new Uint8Array(nf * nf);
    const wd = new Float32Array(kind.length).fill(100);
    for (let j = 0; j < nf; j++)
        for (let i = 0; i < nf; i++) {
            if (Math.abs(j - 50) <= 3 || Math.abs(j - 80) <= 2) {
                kind[j * nf + i] = j < 60 ? 3 : 4;
                wd[j * nf + i] = -18;
            }
        }
    const join = shoreJoin({ kind, wd, nf, cf }, H, flat, ctx.lfDist, 0);
    assert.ok(join(H + 30, 0, -400) < 0);
    assert.ok(join(-H - 30, 0, 400) > 0);
    assert.ok(join(H + 30, 300, 400) > 0);
    assert.ok(join(H + 30, -180, 400) > 0);
});

test('岸线跨过精细地形两边时维持相同切向，外海闭环保留岛屿', () => {
    const res = 96,
        unit = 80,
        H = 500,
        R = (res * unit) / 2;
    const level = (x, y) => Math.max(y - 0.21 * x - 11, 250 - Math.hypot(x, y + 1800));
    const grid = Float32Array.from({ length: res * res }, (_, k) =>
        level(((k % res) + 0.5) * unit - R, (((k / res) | 0) + 0.5) * unit - R)
    );
    const rings = waterRings(grid, res, unit, H, level, ctx);
    assert.equal(rings.length, 2);
    const crossed = new Set();
    for (const line of rings) {
        assert.equal(line[0], line.at(-2));
        assert.equal(line[1], line.at(-1));
        for (let i = 0; i < line.length; i += 2) {
            const x = line[i],
                y = line[i + 1];
            if (Math.abs(Math.abs(x) - H) < 25 && Math.abs(y) < 300) {
                assert.ok(Math.abs(y - 0.21 * x - 11) < 0.01);
                crossed.add(Math.sign(x));
            }
        }
    }
    assert.equal(crossed.size, 2);
});

test('负海拔的干裂谷穿过两侧边界，外圈仍沿同一条断层下切', () => {
    const half = 1480,
        rim = 48,
        core = 128,
        n = core + 1 + 2 * rim,
        side = 128;
    const fine = {
        nf: core + 1,
        kind: new Uint8Array((core + 1) ** 2),
        wd: new Float32Array((core + 1) ** 2).fill(10000)
    };
    const sample = ctx.self.RegionNaturals.riftField(ctx.noise2(82), 0.12);
    const heights = new Float32Array(n * n);
    const mesh = { half, rim, reach: 8000, heights };
    for (let j = 0; j <= core; j++)
        for (let i = 0; i <= core; i++) {
            const x = ((2 * i) / core - 1) * half,
                y = ((2 * j) / core - 1) * half;
            heights[(rim + j) * n + rim + i] = 20 + (sample(x, y, 4)?.height ?? 0);
        }
    const mask = new Uint8Array(side * side).fill(255);
    ctx.cityHinterland(mesh, new Float32Array(mask.length).fill(20), new Uint8Array(mask.length), 12000, false, null, {
        fine,
        seed: 82,
        proto: 'magic-rift',
        meshFault: { mask, sample }
    });
    for (const sign of [-1, 1]) {
        const col = sign < 0 ? rim : rim + core;
        let bottom = Infinity,
            edge;
        for (let j = rim; j <= rim + core; j++) {
            const k = j * n + col;
            if (heights[k] < bottom) {
                bottom = heights[k];
                edge = k;
            }
        }
        assert.ok(bottom < -90);
        assert.ok(Math.abs(heights[edge + sign] - bottom) < 20);
        assert.ok(heights[edge + sign] < -70);
    }
});

test('实测负高程不经零米裁切，海湖只按水域标记定水位', () => {
    const n = 41,
        radius = 3000,
        side = 64;
    const mesh = { half: 1000, rim: 10, reach: 2000, heights: new Float32Array(n * n) };
    const open = new Uint8Array(side * side),
        levels = new Float32Array(open.length);
    const terrain = new Float32Array(open.length).fill(-173);
    for (let k = 0; k < open.length; k++) {
        const x = k % side;
        open[k] = x < 16 || x > 48 ? 1 : 0;
        if (x > 48) levels[k] = 390;
    }
    const fine = { nf: 21, kind: new Uint8Array(441), wd: new Float32Array(441).fill(1000) };
    ctx.cityHinterland(mesh, terrain, open, radius, false, levels, { fine, seed: 223, proto: 'magic-rift' });
    assert.equal(mesh.heights[0], 0);
    assert.equal(mesh.heights[20], -173);
    assert.equal(mesh.heights[40], 390);
});
