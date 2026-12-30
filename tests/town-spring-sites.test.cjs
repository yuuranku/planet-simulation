'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ Math });
for (const file of ['core/noise-core', 'town/landmark-plan', 'town/landmark-sections', 'town/landmark-terrain']) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}
const { plan, terrain } = vm.runInContext('({plan:LandmarkPlan,terrain:LandmarkTerrain})', worker);
function survey(id, form, nf = 373) {
    const half = 1680,
        cf = (2 * half) / (nf - 1);
    const dem = new Float32Array(nf * nf),
        depth = new Float32Array(nf * nf);
    const wd = new Float32Array(nf * nf).fill(half),
        kind = new Uint8Array(nf * nf);
    const { site, tint } = terrain.sculpt(
        { nf, cf, dem, depth, kind, wd },
        { half, id, form, siteHalf: 1120, heading: Math.PI / 2, seaHeading: 0 }
    );
    const at = (x, y) => (nf * nf - 1) / 2 + Math.round(x / cf) + nf * Math.round(y / cf);
    const level = (k) => dem[k] + depth[k];
    return { nf, cf, kind, dem, at, level, site, tint };
}

test('五彩泉阶的阶沿间距有变化，主水路逐级下泄且没有断流', () => {
    for (const form of [plan.seed(362986652, 'n_b9f221'), 25, 923, 14413]) {
        const id = 'nat-travertine';
        const { lobes } = plan.field(id, form);
        assert.ok(new Set(lobes.map((q) => q.ry.toFixed(2))).size > 2);
        const {
            nf,
            cf,
            kind,
            dem,
            level,
            site: { unit }
        } = survey(id, form);
        let previous = Infinity,
            drops = 0;
        for (let y = 0; y < nf; y++) {
            const v = ((y - (nf - 1) / 2) * cf) / unit;
            if (v < -8.6 || v > 11.9) continue;
            let current = -Infinity,
                joined = !Number.isFinite(previous);
            for (let k = y * nf; k < (y + 1) * nf; k++) {
                if (kind[k] !== 3) continue;
                current = Math.max(current, level(k));
                if (kind[k - nf] === 3 || kind[k - nf - 1] === 3 || kind[k - nf + 1] === 3) joined = true;
            }
            assert.ok(joined);
            assert.ok(Number.isFinite(current));
            assert.ok(current <= previous + 0.001);
            if (Number.isFinite(previous) && current < previous - 0.1) drops++;
            previous = current;
        }
        assert.ok(drops >= lobes.length - 1);
        assert.ok(previous < 0);
        for (let k = 0; k < kind.length; k++) {
            if (!kind[k]) continue;
            for (const i of [k - nf, k + nf, k - 1, k + 1]) {
                if (!kind[i]) assert.ok(dem[i] >= level(k), '池沿低于水面');
            }
        }
    }
});

test('伏河穿过各天窗的岩桥，拱脚落在河岸，洞口水位一致', () => {
    for (const form of [plan.seed(362986652, 'n_9df4f4'), 1, 923, 14413]) {
        const id = 'nat-sinkholes';
        const {
            kind,
            level,
            at,
            site: { features, unit }
        } = survey(id, form);
        const { lobes, meander } = plan.field(id, form);
        const spans = features.filter((f) => f.type === 'karstArch');
        assert.equal(spans.length, lobes.length - 1);
        for (const { x, y, size, angle } of spans) {
            const dx = size * Math.cos(angle) * 0.95,
                dy = size * Math.sin(angle) * 0.95;
            assert.equal(kind[at(x, y)], 3);
            assert.equal(kind[at(x + dx, y + dy)], 0);
            assert.equal(kind[at(x - dx, y - dy)], 0);
        }
        const water = level(at(meander(0) * unit, 0));
        for (let v = -9.5; v < 9.5; v += 0.1) {
            const k = at(meander(v) * unit, v * unit);
            assert.equal(kind[k], 3);
            assert.ok(Math.abs(level(k) - water) < 0.001);
        }
    }
});

test('伏河实景网格在水面与陡壁间留出低岸，灌木扎在岸上', () => {
    const { nf, cf, kind, dem, level, site, at } = survey('nat-sinkholes', plan.seed(362986652, 'n_9df4f4'), 1121);
    const water = level(kind.findIndex(Boolean));
    for (let k = 0; k < kind.length; k++) {
        if (!kind[k]) continue;
        for (const i of [k - nf, k + nf, k - 1, k + 1]) {
            if (!kind[i]) assert.ok(dem[i] >= water - 0.001 && dem[i] <= water + cf);
        }
    }
    const shrubs = site.features.filter((f) => f.type === 'scrub');
    assert.ok(shrubs.length > 0);
    for (const f of shrubs) assert.ok(dem[at(f.x, f.y)] > water + cf);
});

test('镜盐荒台相通的盐池共享水位，晶片只从干盐壳上长出', () => {
    for (const form of [plan.seed(362986652, 'n_f20964'), 1, 923, 14413]) {
        const {
            kind,
            at,
            level,
            tint,
            site: { features }
        } = survey('magic-saltglass', form);
        const water = level(kind.findIndex(Boolean));
        assert.ok(features.some((f) => f.type === 'halite'));
        for (const f of features) assert.equal(kind[at(f.x, f.y)], 0);
        let low = 1,
            high = 0;
        for (let i = 0; i < kind.length; i++)
            if (kind[i]) {
                assert.ok(Math.abs(level(i) - water) < 0.001);
                low = Math.min(low, tint[i]);
                high = Math.max(high, tint[i]);
            }
        assert.ok(high - low > 0.2);
    }
});
