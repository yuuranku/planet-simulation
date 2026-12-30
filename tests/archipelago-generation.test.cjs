'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

function terrain(seed, coast, structure = 'C') {
    const st = { ...Config.defaults(), seed, tv: 2 };
    Object.assign(st.a, {
        coast,
        structure,
        north: 'land',
        south: 'ocean',
        newWorld: 'no',
        land: '0.29',
        interior: 'C',
        radius: '5200',
        plates: 'earth'
    });
    // 测到大陆地壳的原生采样分辨率即可，避免为回归测试生成完整世界。
    const cfg = { ...Config.toCfg(st), W: 544, H: 272 };
    return { cfg, elev: Planet.build(cfg, () => {}).elev };
}

// 经度环绕、按实际球面面积统计四连通陆块，避免把曲折海岸和一格礁石算成大片群岛。
function landmasses({ cfg: { W, H, radius }, elev }) {
    const seen = new Uint8Array(elev.length);
    const queue = new Int32Array(elev.length);
    const rowArea = Array.from(
        { length: H },
        (_, y) => ((2 * Math.PI * radius ** 2) / W) * (Math.cos((y * Math.PI) / H) - Math.cos(((y + 1) * Math.PI) / H))
    );
    const island = (area) => area >= 20000 && area < 1000000;
    const areas = [];
    let lowLatitude = 0;
    for (let i = 0; i < elev.length; i++) {
        if (seen[i] || elev[i] <= 0) continue;
        let area = 0;
        let latitudeMoment = 0;
        let n = 1;
        seen[i] = 1;
        queue[0] = i;
        for (let head = 0; head < n; head++) {
            const j = queue[head];
            const x = j % W;
            const y = Math.floor(j / W);
            area += rowArea[y];
            latitudeMoment += rowArea[y] * (90 - ((y + 0.5) * 180) / H);
            for (const k of [x ? j - 1 : j + W - 1, x === W - 1 ? j - W + 1 : j + 1, j - W, j + W]) {
                if (k >= 0 && k < elev.length && !seen[k] && elev[k] > 0) {
                    seen[k] = 1;
                    queue[n++] = k;
                }
            }
        }
        areas.push(area);
        if (island(area) && Math.abs(latitudeMoment / area) <= 30) lowLatitude++;
    }
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const total = sum(areas);
    const islands = areas.filter(island);
    return {
        land: total / (4 * Math.PI * radius ** 2),
        main: Math.max(...areas) / total,
        count: islands.length,
        lowLatitude,
        share: sum(islands) / total
    };
}

test('裂解附属陆块配合破碎陆缘，增加有面积的岛群，保留大陆和设定海陆比', () => {
    for (const seed of [857575817, 716441607]) {
        const balanced = landmasses(terrain(seed, 'B'));
        const world = terrain(seed, 'C');
        const broken = landmasses(world);
        assert.ok(Math.abs(broken.land - world.cfg.land) < 0.015);
        assert.ok(broken.main > 0.1);
        assert.ok(broken.count > 2 * balanced.count);
        assert.ok(broken.lowLatitude >= 20 && broken.lowLatitude > balanced.lowLatitude);
        assert.ok(broken.share > 0.1 && broken.share > 2 * balanced.share);
    }
});

test('高裂解强度保留种子可复现性，偏聚合时仍以大陆为主', () => {
    const seed = 857575817;
    const world = terrain(seed, 'C');
    assert.deepEqual(terrain(seed, 'C').elev, world.elev);
    assert.ok(landmasses(world).share > 2 * landmasses(terrain(seed, 'C', 'A')).share);
});
