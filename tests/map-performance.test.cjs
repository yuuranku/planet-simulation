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

test('bridge deduplication across row boundaries preserves road priority', () => {
    const { Society } = load('core/society.js');
    const rivers = { offs: [0, 2], pts: [2, 0, 4, 0, 0, 0, 0, 2, 3, 4, 0, 0, 0, 0] };
    const bridges = Society.roadBridges({ W: 16 }, { qth: 1, rivers }, {
        trunk: [[1, .9, 3, .9]], regional: [[1, 1.1, 3, 1.1]], local: [[1, 1.8, 3, 1.8]]
    });
    assert.deepEqual(Array.from(bridges, b => b[3]), [0, 2]);
});
