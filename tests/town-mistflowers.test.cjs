'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scope = vm.createContext({ Math });
scope.self = scope.window = scope;
for (const file of ['core/noise-core', 'town/landmark-plan', 'town/landmark-sections', 'town/landmark-terrain']) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), scope, { filename });
}
const terrain = vm.runInContext('LandmarkTerrain', scope);
const siteForm = vm.runInContext('LandmarkPlan', scope).seed(362986652, 'n_aea19e');
const nf = 301,
    half = 1680,
    cf = (2 * half) / (nf - 1);
const at = (x, y) => Math.round((half + x) / cf) + nf * Math.round((half + y) / cf);

function meadow(form, angle, lake = false) {
    const dem = new Float32Array(nf * nf).fill(510),
        depth = new Float32Array(nf * nf).fill(-510),
        kind = new Uint8Array(nf * nf),
        wd = new Float32Array(nf * nf).fill(1000);
    if (lake) {
        for (let k = 0; k < dem.length; k++) {
            wd[k] = Math.hypot((k % nf) * cf - half, Math.floor(k / nf) * cf - half) - 160;
            if (wd[k] >= 0) continue;
            kind[k] = 2;
            dem[k] = 500;
            depth[k] = 10;
        }
    }
    const layer = terrain.sculpt(
        { nf, cf, dem, depth, kind, wd },
        { id: 'magic-mistflowers', form, half, siteHalf: 1120, heading: angle + Math.PI / 2, seaHeading: 0 }
    );
    return { ...layer, dem, kind };
}

test('雨影花坡沿坡向近处花色更相近，缓坡花色浓于陡坡', () => {
    for (const form of [siteForm, 13, 521]) {
        const { site, tint, dem } = meadow(form, 0);
        const reach = Math.round((site.unit * 0.43) / cf);
        const field = (x, y) => tint[at(x * site.unit, y * site.unit)];
        let near = 0,
            far = 0,
            gentle = 0,
            steep = 0,
            bench = 0,
            cliff = 0;
        for (let i = -60; i <= 60; i++)
            for (let j = -40; j <= 40; j++) {
                const x = i / 5,
                    y = j / 5,
                    k = at(x * site.unit, y * site.unit);
                // 旧花带每约四个局部单位重复一次，导致相隔整带的颜色比相隔半带更接近。
                near += Math.abs(field(x, y - 1) - field(x, y + 1));
                far += Math.abs(field(x, y - 2) - field(x, y + 2));
                const grade =
                    Math.hypot(dem[k + reach] - dem[k - reach], dem[k + nf * reach] - dem[k - nf * reach]) /
                    (2 * reach * cf);
                if (grade < 0.33) {
                    gentle++;
                    bench += tint[k];
                } else if (grade > 0.76) {
                    steep++;
                    cliff += tint[k];
                }
            }
        assert.ok(near < far, '沿坡的周期重复 ' + form);
        assert.ok(gentle && steep && bench / gentle > cliff / steep, '陡面应少于缓坡 ' + form);
    }
});

test('转向后花丛仍落在开花色块内，保留湖面及边缘地形', () => {
    const { site, weight, tint, kind, dem } = meadow(siteForm, -0.367, true);
    const lake = at(0, 0);
    assert.equal(dem[lake], 500);
    assert.equal(weight[lake], 0);
    assert.equal(dem[at(half, 0)], 510);
    assert.equal(weight[at(half, 0)], 0);
    const flowers = site.features.filter((f) => f.type === 'blooms');
    assert.ok(flowers.length);
    for (const f of flowers) {
        const k = at(f.x, f.y);
        assert.equal(kind[k], 0);
        assert.ok(weight[k] > 0 && tint[k] > 0.4);
    }
});
