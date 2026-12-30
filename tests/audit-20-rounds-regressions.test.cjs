'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

// 加载 image-heightmap.js 以便单测自动居中海平面逻辑
(() => {
    const src = fs.readFileSync(path.resolve(__dirname, '../site/engine/core/image-heightmap.js'), 'utf8');
    vm.runInThisContext(src, { filename: 'image-heightmap.js' });
})();

test('ImageHeightmap 暗部与亮部灰度高度图自动推算中间海平面，纯单色图仍准确拦截', () => {
    const W = 64, H = 32;
    const makeGray = (lo, hi) => {
        const data = new Uint16Array(W * H * 4);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const land = Math.hypot((x / W - 0.5) / 0.25, (y / H - 0.5) / 0.28) < 1;
                const v = Math.round((land ? hi : lo) * 257);
                const k = (y * W + x) * 4;
                data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 65535;
            }
        }
        return { width: W, height: H, bitDepth: 16, data };
    };

    const darkRes = ImageHeightmap.convert(makeGray(10, 90), { W: 64, H: 32 }, 'grayscale');
    assert.equal(darkRes.method, 'grayscale');
    assert.ok(darkRes.seaGray > 10 * 257 && darkRes.seaGray < 90 * 257, `暗部海平面应居中于实际灰度区间，实际 ${darkRes.seaGray}`);
    assert.ok(darkRes.landFraction > 0.1 && darkRes.landFraction < 0.6, `暗部陆地占比应合理，实际 ${darkRes.landFraction}`);

    const brightRes = ImageHeightmap.convert(makeGray(170, 245), { W: 64, H: 32 }, 'grayscale');
    assert.equal(brightRes.method, 'grayscale');
    assert.ok(brightRes.seaGray > 170 * 257 && brightRes.seaGray < 245 * 257, `亮部海平面应居中于实际灰度区间，实际 ${brightRes.seaGray}`);
    assert.ok(brightRes.landFraction > 0.1 && brightRes.landFraction < 0.6, `亮部陆地占比应合理，实际 ${brightRes.landFraction}`);

    assert.throws(
        () => ImageHeightmap.convert(makeGray(100, 100), { W: 64, H: 32 }, 'grayscale'),
        /没有可辨认的海陆或高低变化|未能从图片中区分海陆/
    );
});

test('手绘文明显式指定合法 libraryId 时在填充细节推演中豁免地理起源过滤', () => {
    // 先生成一个基础地形以取得合法的陆地发源格
    const base = generate(42071, 2, { radius: 2400, countries: 6 }, false, false);
    const W = base.P.W, H = base.P.H;
    const elev = base.P.elev, lake = base.H?.lake || new Uint8Array(W * H);
    let seedCell = -1;
    for (let i = 0; i < W * H; i++) {
        if (elev[i] > 120 && !lake[i]) {
            seedCell = i;
            break;
        }
    }
    assert.ok(seedCell >= 0, '应存在可用陆地格');
    const sx = seedCell % W, sy = Math.floor(seedCell / W);
    // 任选一个已启用的游牧或高地文化库（即使发源格不是草原/山地，显式指定的 libraryId 也必须被接受）
    const pastoralLib = CULTURE_LIBRARIES.find((l) => l.cat === 'pastoral') || CULTURE_LIBRARIES[0];
    assert.ok(pastoralLib, '应存在内置游牧文化库');

    const cultureLayer = new Int16Array(W * H).fill(-1);
    for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
            const x = ((sx + dx) % W + W) % W;
            const y = Math.max(0, Math.min(H - 1, sy + dy));
            const idx = y * W + x;
            if (elev[idx] > 0 && !lake[idx]) cultureLayer[idx] = 1;
        }
    }
    const creation = {
        W,
        H,
        layers: { culture: cultureLayer },
        cultures: [{
            id: 1,
            name: '手绘测试文明',
            color: [200, 120, 60],
            species: HumanRules.SPECIES[0].id,
            libraryId: pastoralLib.id,
            origin: [sx, sy],
            src: 'manual'
        }],
        modes: { culture: 'manual' }
    };

    const world = generate(42071, 2, { radius: 2400, countries: 6 }, false, true, { creation });
    assert.ok(world.Cv.cultures.some((c) => c.name === '手绘测试文明' || c.libraryId === pastoralLib.id), '手绘文明应成功保留并完成历史推演');
});

test('WorldPackage.encode 兼容桌面原生存储返回的 application/octet-stream 二进制块且仍拦截真实错误 MIME', async () => {
    const wpSrc = fs.readFileSync(path.resolve(__dirname, '../site/engine/app/world-package.js'), 'utf8');
    vm.runInThisContext(wpSrc, { filename: 'world-package.js' });
    const crypto = require('node:crypto');
    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3, 4]);
    const hash = crypto.createHash('sha256').update(pngBytes).digest('hex');
    const digest = async (blob) => crypto.createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');
    const record = {
        engineVersion: Config.VERSION,
        rulesVersion: HumanRules.VERSION,
        name: '桌面导出星',
        state: {
            ...Config.defaults(),
            terrainInput: {
                version: 1,
                kind: 'heightmap-png',
                width: 64,
                height: 32,
                bitDepth: 16,
                seaGray: 32768,
                minElevation: -6000,
                maxElevation: 6000,
                intervention: 50,
                asset: { hash, name: '地形.png', mime: 'image/png', byteLength: pngBytes.length }
            }
        },
        people: [],
        markers: [],
        names: {}
    };

    // 模拟桌面 Go 原生存储返回泛型 application/octet-stream：应顺利打包成功
    const zipBlob = await WorldPackage.encode(record, {
        get: async () => new Blob([pngBytes], { type: 'application/octet-stream' }),
        digest
    });
    assert.ok(zipBlob.size > 100, '应成功打包 .planet.zip');

    // 若明确返回与清单冲突的 image/jpeg：仍应严格拦截
    await assert.rejects(
        () => WorldPackage.encode(record, {
            get: async () => new Blob([pngBytes], { type: 'image/jpeg' }),
            digest
        }),
        /图纸资源大小或格式与设置不一致/
    );
});
