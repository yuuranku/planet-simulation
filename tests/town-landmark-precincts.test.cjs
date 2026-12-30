'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
for (const name of ['rng', 'geom', 'archipelago-shelf', 'river-frontage', 'landform', 'capital-estate', 'skeleton']) {
    const filename = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), town, { filename });
}

test('人工水庭和书库的旋转用地同时避让菌群、珊瑚和晶簇，周围群落仍在原位', () => {
    const x = 31,
        y = -27,
        w = 204,
        d = 160;
    for (const cave of [true, false]) {
        // Deliberately omit regular blocks and natural water. These plots
        // already have a district outline, but their pools are drawn later.
        const site = {
            half: 422,
            fine: { deep: { cave, sealed: false, ridge: 61, food: 245, glow: 220 } },
            wet: () => false,
            fbil: (field) => field
        };
        const generate = (plots) =>
            Array.from(town.deepLandscape(site, [], [], { tone: [] }, 362986652, plots).colonies);
        const wild = generate([]);
        for (const a of [0, 0.27, -1.47, 2.84]) {
            const c = Math.cos(a),
                s = Math.sin(a);
            const ring = town.box(x, y, c, s, w, d);
            const expected = [];
            let edges = 0;
            for (let j = 0; j < wild.length; j += 4) {
                const dx = wild[j] - x,
                    dy = wild[j + 1] - y,
                    r = wild[j + 2];
                const u = Math.abs(c * dx + s * dy) - w / 2;
                const v = Math.abs(c * dy - s * dx) - d / 2;
                if (Math.hypot(Math.max(0, u), Math.max(0, v)) >= r) expected.push(...wild.slice(j, j + 4));
                else if (u > 0 || v > 0) edges++;
            }
            assert.ok(edges > 0 && expected.length > 0 && expected.length < wild.length);
            const result = generate([{ mode: 'urban', ring, bounds: town.bbox(ring) }]);
            assert.deepEqual(result, expected);
        }
    }
});
