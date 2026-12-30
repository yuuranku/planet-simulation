'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const worker = fs.readFileSync(path.join(__dirname, '../site/engine/core/worker.js'), 'utf8');
const match = worker.match(/function compoFields\(fields\) \{[\s\S]*?\n\}/);
assert.ok(match);
const compoFields = vm.runInNewContext('(' + match[0] + ')');

// Direct 5 × 5 lookup and exhaustive eight-direction distances avoid depending
// on the implementation's rolling rows, scan direction or scratch buffers.
function verify(W, H, roads) {
    const size = W * H;
    const elev = Float32Array.from({ length: size }, (_, i) => 60 + ((i * 91) % 137));
    elev[W - 1] = -32;
    const dispElev = elev.slice();
    dispElev[size - 1] = 6420;
    const lake = new Uint8Array(size);
    lake[Math.floor(size / 2)] = 1;
    const grid = new Uint8Array(size);
    const fields = {
        P: { W, H, elev },
        Cl: { biome: grid, veg: grid, snow: grid },
        Hy: { lake, dispElev },
        Cv: { roads }
    };
    const { rg, sd, rd } = compoFields(fields);
    const water = [
        [W - 1, 0],
        [Math.floor(size / 2) % W, Math.floor(Math.floor(size / 2) / W)]
    ];
    const route = roads
        ? [
              [W - 1, 0],
              [0, 0],
              [3, 3],
              [7, 6]
          ]
        : [];
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const heights = [];
            for (let j = Math.max(0, y - 2); j <= Math.min(H - 1, y + 2); j++)
                for (let k = x - 2; k <= x + 2; k++) heights.push(Math.max(0, dispElev[j * W + (((k % W) + W) % W)]));
            const relief = Math.round((Math.max(...heights) - Math.min(...heights)) / 16);
            assert.equal(rg[i], Math.min(255, relief), 'relief at ' + i);
            function distance(points) {
                let best = 255;
                for (const [u, v] of points) {
                    const dx = Math.min(Math.abs(x - u), W - Math.abs(x - u)),
                        dy = Math.abs(y - v);
                    const d = Math.abs(dx - dy) + Math.min(dx, dy) * 1.4142;
                    best = Math.min(best, Math.round(d * 16));
                }
                return best;
            }
            assert.equal(sd[i], distance(water), 'shore at ' + i);
            assert.equal(rd[i], distance(route), 'road at ' + i);
        }
}

test('composite relief preserves coastline, lake and road distances across the longitude seam', () => {
    verify(43, 25, {
        trunk: [[42.5, 0.5, 0.5, 0.5]],
        regional: [[3.1, 3.1, 3.9, 3.8]],
        rail: [[7.1, 6.5, 7.6, 6.8]],
        local: [[14, 1, 16, 4]]
    });
});

test('composite relief clamps polar rows and clears water distances when roads are absent', () => {
    for (const [w, h] of [
        [1, 1],
        [2, 3],
        [5, 2],
        [14, 7],
        [30, 50]
    ])
        verify(w, h);
});
