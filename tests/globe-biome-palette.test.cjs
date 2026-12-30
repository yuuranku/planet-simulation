'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');

const workerPath = path.join(__dirname, '../site/engine/core/worker.js');
const climatePath = path.join(__dirname, '../site/engine/core/climate.js');

function climateBiomes() {
    const context = { self: {} };
    vm.runInNewContext(fs.readFileSync(climatePath, 'utf8'), context, { filename: 'climate.js' });
    return Array.from(context.self.Climate.BIOMES, ([name, color]) => [name, color]);
}

function globePalette() {
    const source = fs.readFileSync(workerPath, 'utf8');
    const match = source.match(/function globeBiomeColors\(biomes\) \{[\s\S]*?\n\}/);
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

test('球体插值与模糊复用缓冲后，跨经线、极区、湖泊和两种冰雪输入的三个 RGBA 帧保持逐字节一致', () => {
    const W = 37, H = 21;
    const grid = (sample) => Float32Array.from({ length: W * H }, (_, i) => sample(i, i % W, Math.floor(i / W)));
    const world = {
        cfg: { seed: 731, radius: 6371 },
        P: { W, H, elev: grid((_, x, y) => ((x * 1433 + y * 931) % 9700) - 4150) },
        Hy: { lake: Uint8Array.from(grid((_, x, y) => Number(x >= 12 && x <= 15 && y >= 3 && y <= 8))) },
        Cl: {
            snow: grid((i) => i % 5),
            biome: grid((i) => i % 13),
            Tann: grid((i) => (i % 51) - 20),
            Pann: grid((i) => i % 235),
            snowLine: grid((i) => (i % 100) * 47)
        }
    };
    const core = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine/core/noise-core.js'), 'utf8'), { self: core });
    const src = fs.readFileSync(workerPath, 'utf8');
    const body = src.slice(src.indexOf('function globeBiomeColors('), src.indexOf('function basinOutlet('));
    const render = vm.runInNewContext(body + '\nglobeAssets', {
        world, GWor: { Noise: core.NoiseCore, Climate: { BIOMES: climateBiomes() } }
    });
    const digest = (frame) => createHash('sha256').update(frame).digest('hex');
    // 来自优化前同一输入的逐字节摘要。非整倍缩放可检测采样偏移或中间精度改变。
    for (const albedoHash of [
        'c6f691b43c70f9ed765440173a13763ef39c7c46afd20d286bbc6f934537cf56',
        'c55183b00aeb76aa878fcd5c9d6c45457b2dd76c32433aac9a14953df40b80a2'
    ]) {
        const original = structuredClone(world);
        const { albedo, water, relief } = render(113, 71);
        assert.equal(digest(albedo), albedoHash);
        assert.equal(digest(water), '6dbea12381fefffdf8aca6de6bb061e433546ab570ddc48e36e2ba8d5a91e569');
        assert.equal(digest(relief), '70d4d2564b1c4e669041a71470bcf30bf3a4dd4f5b577fe5d56b3d5e8dce4af9');
        assert.deepEqual(world, original);
        world.Cl.snowLine = null;
    }
});
