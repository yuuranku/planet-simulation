'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ Math });
worker.self = worker;
for (const file of [
    'core/noise-core',
    'town/landmark-plan',
    'town/landmark-sections',
    'town/landmark-terrain',
    'app/landmark-relief'
]) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}
const terrain = vm.runInContext('LandmarkTerrain', worker);
const plan = vm.runInContext('LandmarkPlan', worker);

function survey(id, form, seaHeading = Math.PI / 2) {
    const nf = 257,
        half = 1680,
        cf = (2 * half) / (nf - 1);
    const grid = {
        nf,
        cf,
        dem: new Float32Array(nf * nf).fill(137),
        depth: new Float32Array(nf * nf).fill(-137),
        kind: new Uint8Array(nf * nf),
        wd: new Float32Array(nf * nf).fill(1e4)
    };
    const { site } = terrain.sculpt(grid, { id, form, half, siteHalf: 1120, heading: 0, seaHeading });
    const index = (x, y) => Math.round((x + half) / cf) + nf * Math.round((y + half) / cf);
    const height = (u, v) => grid.dem[index(u * site.unit, v * site.unit)];
    return { ...grid, index, height, site, half };
}

test('外海主槽在正向及斜向测区均延伸到最后一个格点，背海侧仍有陆地', () => {
    for (const id of ['nat-arches', 'nat-icefjord', 'nat-mangrove', 'magic-tidemeadow']) {
        for (const angle of [0, 0.81, -1.31]) {
            const { index, half, kind, depth, dem } = survey(id, plan.seed(362986652, 'n_a2bbab'), angle);
            const x = Math.cos(angle),
                y = Math.sin(angle);
            const radius = half / Math.max(Math.abs(x), Math.abs(y));
            assert.equal(kind[index(-x * radius, -y * radius)], 0, id);
            for (let i = 60; i <= 100; i++) {
                const k = index((x * radius * i) / 100, (y * radius * i) / 100);
                assert.equal(kind[k], 1, id + ' ' + angle + ' ' + i);
                assert.ok(depth[k] > 0 && dem[k] + depth[k] === 0);
            }
        }
    }
});

test('连拱的岬根通向内陆，拱脚落岩，拱孔及统一海面锚点处通水', () => {
    for (const form of [plan.seed(362986652, 'n_a2bbab'), 1772415421, 2186232598, 863]) {
        const { height, site } = survey('nat-arches', form);
        const { lobes } = plan.field('nat-arches', form);
        for (let y = lobes[0].y; y > -16; y -= 0.2) assert.ok(height(lobes[0].x, y) > 0);
        for (const [j, q] of lobes.entries()) {
            assert.ok(height(q.x, q.y) > 0);
            if (!j) continue;
            const left = lobes[j - 1];
            assert.ok(height((left.x + q.x) / 2, (left.y + q.y) / 2) < 0);
        }
        // The broken stacks beyond the last arch stand in shallow water.
        const tip = lobes.at(-1);
        for (const x of [0.1, 1.3, 2.5]) {
            const shelf = height(tip.x + x, tip.y + 3.2);
            assert.ok(shelf < 0 && shelf > -0.04 * site.unit);
        }
        assert.ok(height(0, 8) < 0);
    }
});

test('冰壁基部以海面为基准，冰舌从岸壁上游持续抬升，浮冰散向外湾', () => {
    const form = plan.seed(822507608, 'n_ba46d5');
    const { index, kind, site, height } = survey('nat-icefjord', form);
    const walls = site.features.filter((o) => o.type === 'serac');
    const floes = site.features.filter((o) => o.type === 'floe');
    assert.ok(walls.length > 5 && floes.length > 20);
    for (const { x, y } of site.features) assert.equal(kind[index(x, y)], 1);
    for (const { x, y, size } of floes)
        for (const side of [-size, size]) {
            assert.equal(kind[index(x + side, y)], 1);
            assert.equal(kind[index(x, y + side)], 1);
        }
    for (const { x, y } of walls) assert.ok(height(x / site.unit, y / site.unit - 1) > 0);
    assert.ok(height(0, -16) > height(0, -6) && height(0, -6) > 0);
    const inner = floes.filter((o) => o.y < 0);
    const outer = floes.filter((o) => o.y > 10 * site.unit);
    assert.ok(inner.length && outer.length);
    assert.ok(Math.max(...inner.map((o) => o.size)) > Math.max(...outer.map((o) => o.size)));
});

test('崩冰长湾两岸都能沿横剖面辨认崖面与缓坡之间的坡折', () => {
    for (const form of [plan.seed(822507608, 'n_ba46d5'), 319221]) {
        const { index, cf, dem, kind, site } = survey('nat-icefjord', form);
        for (const side of [-1, 1]) {
            let sections = 0,
                broken = 0;
            for (let y = -11 * site.unit; y <= 11 * site.unit; y += cf) {
                sections++;
                for (let x = 6.5 * site.unit; x < 14 * site.unit; x += cf) {
                    const k = index(side * x, y);
                    if (kind[k - 1] || kind[k] || kind[k + 1]) continue;
                    const before = Math.atan2(dem[k] - dem[k - 1], cf);
                    const after = Math.atan2(dem[k + 1] - dem[k], cf);
                    if (Math.abs(after - before) > Math.PI / 4) {
                        broken++;
                        break;
                    }
                }
            }
            assert.ok(broken > sections / 2, `${form} / ${side}: ${broken} of ${sections}`);
        }
    }
});

test('潮树与银草都扎根于露滩，贴近水面的银草先倒伏', () => {
    for (const [id, identity] of [
        ['nat-mangrove', 'n_264dfc'],
        ['magic-tidemeadow', 'n_047ad0']
    ]) {
        const { index, dem, kind, site } = survey(id, plan.seed(362986652, identity));
        const flats = [],
            inland = [];
        for (const o of site.features) {
            const k = index(o.x, o.y);
            assert.equal(kind[k], 0);
            assert.ok(dem[k] > 0);
            if (dem[k] < site.unit * 0.035) flats.push(o.key % 6);
            if (dem[k] > site.unit * 0.14) inland.push(o.key % 6);
        }
        assert.ok(flats.length && inland.length);
        const mean = (a) => a.reduce((sum, n) => sum + n, 0) / a.length;
        if (id === 'magic-tidemeadow') assert.ok(mean(flats) > mean(inland));
    }
});

test('五彩泉阶的图册轮廓保留最下游的浅池', () => {
    const relief = vm.runInContext('LandmarkRelief', worker);
    for (const fine of [false, true]) {
        const mesh = [];
        relief.draw('nat-travertine', plan.seed(362986652, 'n_b9f221'), fine, mesh, () => []);
        const water = mesh.filter(([ink]) => (ink & 255) > (ink >> 16) + 45);
        assert.ok(water.some(([, ...points]) => points.some(([, y, z]) => y > 11.7 && z > 0)));
    }
});

test('图册简化按草丛取样，直立与倒伏的银草都能保留', () => {
    const relief = vm.runInContext('LandmarkRelief', worker);
    for (const fine of [false, true]) {
        const poses = new Set();
        relief.draw('magic-tidemeadow', plan.seed(362986652, 'n_047ad0'), fine, [], (o) => {
            if (o.type === 'sedge') poses.add(o.key % 6);
            return [];
        });
        assert.ok(poses.has(0) && poses.has(5));
    }
});
