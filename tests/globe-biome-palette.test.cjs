'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workerPath = path.join(__dirname, '../site/engine/core/worker.js');
const climatePath = path.join(__dirname, '../site/engine/core/climate.js');

function climateBiomes() {
    const context = { self: {} };
    vm.runInNewContext(fs.readFileSync(climatePath, 'utf8'), context, { filename: 'climate.js' });
    return Array.from(context.self.Climate.BIOMES, ([name, color]) => [name, color]);
}

function globePalette() {
    const source = fs.readFileSync(workerPath, 'utf8');
    const match = source.match(/    function globeBiomeColors\(biomes\) \{[\s\S]*?\n    \}/);
    assert.ok(match, 'worker must keep the globe biome palette helper');
    return vm.runInNewContext(`(${match[0].trim()})`, {}, { filename: 'globeBiomeColors.js' });
}

function rgb(hex) {
    const value = Number.parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

test('globe palette covers every climate biome while preserving existing colors', () => {
    const biomes = climateBiomes();
    const palette = globePalette()(biomes);
    const legacy = [
        [236, 240, 243], [138, 136, 112], [58, 86, 56], [146, 152, 92], [78, 118, 60],
        [44, 92, 52], [134, 132, 84], [184, 162, 122], [210, 180, 132], [162, 152, 92],
        [92, 124, 54], [40, 88, 40], [142, 130, 118]
    ];

    assert.equal(palette.length, biomes.length);
    assert.deepEqual(Array.from(palette.slice(0, 13), color => Array.from(color)), legacy);
    assert.deepEqual(Array.from(palette[13]), rgb(biomes[13][1]));
    assert.deepEqual(Array.from(palette[14]), rgb(biomes[14][1]));

    const worker = fs.readFileSync(workerPath, 'utf8');
    assert.match(worker, /const bi = Cl\.biome\[i\] === 255 \? 3 : Cl\.biome\[i\], c = BIO\[bi\] \|\| BIO\[3\];/);
});
