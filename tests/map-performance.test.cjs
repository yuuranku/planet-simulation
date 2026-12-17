const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function load(script) {
    const G = { Noise: {}, MapIcons: {}, AtlasViewport: { android: true } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine', script), 'utf8'),
        { window: G, self: G });
    return G;
}

test('visible tiles switch resolution together and retain pinned fallback', () => {
    const map = Object.create(load('app/map.js').MapView.prototype);
    map.visibleTiles = () => [{ txm: 0, ty: 0 }, { txm: 1, ty: 0 }];
    map.tileKey = (z, x) => z + '/' + x;
    map.tiles = new Map(['1/0', '1/1', '2/0'].map(k => [k, { img: { width: 32 } }]));
    assert.equal(map.completeLevel(2), 1);
    map.tilePins = new Set(map.tiles.keys());
    map.tileLimit = 2;
    map.trimTiles();
    assert.equal(map.tiles.size, 3);
    map.tiles.set('2/1', {});
    assert.equal(map.completeLevel(2), 2);
    map.tilePins = new Set(['2/0', '2/1']);
    map.trimTiles();
    assert.equal(map.tiles.size, 2);
    const cancelled = [];
    map.app = { cancelRender: id => cancelled.push(id) };
    const canvas = { width: 256 };
    map.inflight = new Map([['disk', { img: canvas }], ['worker', { id: 7 }]]);
    map.cancelTiles();
    assert.deepEqual(cancelled, [7]);
    assert.equal(canvas.width, 0);
    assert.equal(map.inflight.size, 0);
    map.deferRaster = true;
    map.d = {};
    map.refreshRaster();
    map.updateTiles();
});

test('quadtree tile fallback draws ready exact tiles, ancestor crops on zoom-in/pan, and child quadrants on zoom-out', () => {
    const G = {
        Noise: {},
        MapIcons: {},
        AtlasViewport: { android: false },
        matchMedia: () => ({ matches: false }),
        performance: { now: () => 1000 }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/map.js'), 'utf8'),
        { window: G, self: G, matchMedia: G.matchMedia, performance: G.performance });
    const map = Object.create(G.MapView.prototype);
    map.d = { W: 2048, H: 1024 };
    map.W = 2048;
    map.H = 1024;
    map.vw = 512;
    map.vh = 256;
    map.dpr = 1;
    map.texKey = 'terrain';
    map.texDataKey = 'terrain';
    map.tex = { width: 2048, height: 1024 };
    map.detail = { active: false, opaque: false };
    // z = 2: g = 0.25, span = 64, screenWorldPx = 2048 * 4 = 8192 -> view.s = 4
    map.view = { s: 4, x: 0, y: 0 };
    assert.equal(map.tileZoom(), 2);

    // 放入 1 块 z=2 精确瓦片 (0,0)、1 块 z=1 祖先瓦片 (0,0) 覆盖 (1,0)，以及 (1,0) 下的 1 块更高清 z=3 子瓦片 (2,0)
    const exactImg = { tag: 'z2-0-0', width: 256, height: 256 };
    const ancImg = { tag: 'z1-0-0', width: 256, height: 256 };
    const childImg = { tag: 'z3-2-0', width: 256, height: 256 };
    map.tiles = new Map([
        [map.tileKey(2, 0, 0), { img: exactImg }],
        [map.tileKey(1, 0, 0), { img: ancImg }],
        [map.tileKey(3, 2, 0), { img: childImg }]
    ]);

    const calls = [];
    const ctx = {
        setTransform() {},
        clearRect() {},
        drawImage(...args) { calls.push(args); }
    };
    map.drawTiles(ctx, [0], false);

    // (2,0,0) 精确命中 1:1 绘制
    assert.ok(calls.some(a => a[0] === exactImg && a.length === 5 && a[1] === 0 && a[2] === 0 && a[3] === 256 && a[4] === 256),
        '已就绪的当前层级高清瓦片应立即上屏，无需等待整屏其余瓦片全部完成');
    // (2,1,0) 缺失时先由祖先 (1,0,0) 右上子块 [128,0,128,128] 裁剪兜底，再叠加更高清子瓦片 (3,2,0) 到其左上象限 [256,0,128,128]
    assert.ok(calls.some(a => a[0] === ancImg && a.length === 9 && a[1] === 128 && a[2] === 0 && a[3] === 128 && a[4] === 128 && a[5] === 256 && a[6] === 0),
        '缺失瓦片应向上回退裁剪最近祖先瓦片，避免平移或放大时退回 z=0 模糊底图');
    assert.ok(calls.some(a => a[0] === childImg && a.length === 5 && a[1] === 256 && a[2] === 0 && a[3] === 128 && a[4] === 128),
        '缩小时应向下采样复用已缓存的更高清子瓦片');

    // Pin 保护：正在充当回退的祖先与子孙瓦片不得在 trimTiles 时被淘汰
    const missing = map.visibleTiles(2, false).filter(t => !map.tiles.has(map.tileKey(2, t.txm, t.ty)));
    const pins = new Set([map.tileKey(2, 0, 0)]);
    map.collectFallbackPins(2, missing, pins);
    assert.ok(pins.has(map.tileKey(1, 0, 0)));
    assert.ok(pins.has(map.tileKey(3, 2, 0)));
});

test('tileZoom uses actual ready preview resolution before full overview arrives', () => {
    const map = Object.create(load('app/map.js').MapView.prototype);
    map.d = { W: 2048, H: 1024 };
    map.W = 2048;
    map.H = 1024;
    map.dpr = 1;
    map.detail = { active: false };
    map.fullOverviewWidth = 3072;
    map.texKey = 'k1';
    map.texDataKey = '';
    map.overviewPreviews = new Map([['k1', { width: 768, height: 384 }]]);
    // screenWorldPx = 1.4 * 2048 = 2867 < 3072，但当前实际就绪底图仅有 768px 预览帧，必须激活 z=1 瓦片而非返回 0
    map.view = { s: 1.4, x: 0, y: 0 };
    assert.equal(map.tileZoom(), 1);
    // 完整 3072 overview 就绪后，同一视口不再需要额外瓦片
    map.tex = { width: 3072, height: 1536 };
    map.texDataKey = 'k1';
    assert.equal(map.tileZoom(), 0);
});

test('bridge deduplication across row boundaries preserves road priority', () => {
    const { Society } = load('core/society.js');
    const rivers = { offs: [0, 2], pts: [2, 0, 4, 0, 0, 0, 0, 2, 3, 4, 0, 0, 0, 0] };
    const bridges = Society.roadBridges({ W: 16 }, { qth: 1, rivers }, {
        trunk: [[1, .9, 3, .9]], regional: [[1, 1.1, 3, 1.1]], local: [[1, 1.8, 3, 1.8]]
    });
    assert.deepEqual(Array.from(bridges, b => b[3]), [0, 2]);
});
