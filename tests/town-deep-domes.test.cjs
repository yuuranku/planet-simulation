'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
for (const name of [
    'rng',
    'geom',
    'archipelago-shelf',
    'river-frontage',
    'landform',
    'capital-estate',
    'rural',
    'skeleton'
]) {
    const filename = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), town, { filename });
}

const sealed = {
    cave: false,
    sealed: true,
    shells: [
        { x: -130, y: 0 },
        { x: 130, y: 0 }
    ]
};
const lot = (x, y, w, d, a = 0) => Float32Array.from(town.box(x, y, Math.cos(a), Math.sin(a), w, d));
const blocks = [-205, -20, 20, 205].map((x) => ({ poly: lot(x, 0, 24, 32) }));
const roads = [{ pts: Float32Array.of(-550, 0, 550, 0), w: 7 }];

function clearance(rooms, poly) {
    return Math.max(
        ...rooms.map(({ x, y, r }) => {
            let d = 0;
            for (let i = 0; i < poly.length; i += 2) d = Math.max(d, Math.hypot(poly[i] - x, poly[i + 1] - y));
            return r - d;
        })
    );
}

test('密闭海城按整座旋转庭院封顶，邻舱仍容纳原街坊，只有航路穿出外壁处开闸', () => {
    for (const angle of [0, 0.57, -0.92, 2.8]) {
        const ring = lot(-30, 180, 220, 120, angle);
        const original = town.cityBubbles(sealed, blocks, roads, []);
        assert.ok(clearance(original, ring) < 0);
        const rooms = town.cityBubbles(sealed, blocks, roads, [{ ring }]);
        assert.equal(rooms.length, 2);
        assert.ok(clearance(rooms, ring) >= 16 - 1e-6);
        for (const { poly } of blocks) assert.ok(clearance(rooms, poly) >= 16 - 1e-6);
        assert.deepEqual(rooms[1], original[1]);
        assert.ok(Math.hypot(rooms[0].x - rooms[1].x, rooms[0].y - rooms[1].y) < rooms[0].r + rooms[1].r);
        assert.equal(rooms[0].gates.length + rooms[1].gates.length, 2);
        for (const q of rooms)
            for (const a of q.gates) {
                const x = q.x + q.r * Math.cos(a),
                    y = q.y + q.r * Math.sin(a);
                assert.ok(Math.abs(y) < 1e-6 && Math.abs(x) <= 550);
                for (const other of rooms) {
                    if (q !== other) assert.ok(Math.hypot(x - other.x, y - other.y) >= other.r - 1e-6);
                }
            }
    }
});

test('共弦端点附近的外路只在出入穹室并集处开一次闸', () => {
    const shells = [
        { x: -95, y: 0 },
        { x: 95, y: 0 }
    ];
    const townBlocks = shells.map(({ x, y }) => ({ poly: lot(x, y, 140, 140) }));
    for (const x of [0, 0.5, 1, 2, 4, -4]) {
        const path = [{ pts: Float32Array.of(x, -450, x, 450), w: 7 }];
        const rooms = town.cityBubbles({ ...sealed, shells }, townBlocks, path, []);
        const hits = rooms.flatMap((q) => q.gates.map((a) => [q.x + q.r * Math.cos(a), q.y + q.r * Math.sin(a)]));
        assert.equal(hits.length, 2);
        assert.ok(hits[0][1] * hits[1][1] < 0);
        for (const [u, v] of hits) {
            assert.ok(Math.abs(x - u) < 1e-6);
            assert.ok(rooms.every((q) => Math.hypot(u - q.x, v - q.y) >= q.r - 1e-6));
        }
    }
});

test('只有奇观地块的密闭城仍按穹基封顶，开放礁城与地下城不生成护泡', () => {
    const ring = lot(-30, 38, 260, 155, 0.61);
    const rooms = town.cityBubbles(sealed, [], [], [{ ring }]);
    assert.equal(rooms.length, 1);
    assert.ok(clearance(rooms, ring) >= 16 - 1e-6);
    for (const cave of [true, false]) {
        const deep = { cave, sealed: false, shells: [], ridge: 61, food: 245, glow: 220 };
        const site = { half: 422, fine: { deep }, wet: () => false, fbil: (v) => v };
        const plot = { ring, mode: 'suburban', bounds: town.bbox(ring) };
        const scene = town.deepLandscape(site, blocks, roads, { tone: [] }, 362986652, [plot]);
        assert.equal(scene.shells.length, 0);
        assert.ok(!scene.shield);
        assert.ok(scene.colonies.length > 0);
        for (let j = 0; j < scene.colonies.length; j += 4) {
            const [x, y, r] = scene.colonies.subarray(j, j + 3);
            assert.ok(town.wonderClear([plot], x, y, x, y, r - 1e-4));
        }
    }
});

test('相邻穹室按同一条交弦相接，平面与三维都略过完全内含或重合的罩面', () => {
    const ctx = vm.createContext({ cityProjectionGLSL: '' });
    ctx.self = ctx;
    const read = (file) => fs.readFileSync(path.join(__dirname, '../site/engine', file), 'utf8');
    vm.runInContext(
        read('town/town-view.js').replace('self.TownView = TownView;', 'self.drawDeepDomes = drawDeepDomes;'),
        ctx
    );
    const Domes = vm.runInContext(read('app/city-domes.js') + '\nCityDomes', ctx);
    const shells = [
        { x: 0, y: 0, r: 150, gates: [] },
        { x: 0, y: 0, r: 150, gates: [] },
        { x: 20, y: 5, r: 30, gates: [] },
        { x: 200, y: 0, r: 125, gates: [] }
    ];
    const roofs = new Domes({ getUniformLocation: () => null }, () => ({}), shells).roofs;
    const radii = [],
        chords = [];
    const canvas = new Proxy(
        {
            rect: (x, y, w) => chords.push(x + w),
            createRadialGradient: (x, y, r, u, v, radius) => {
                radii.push(radius);
                return { addColorStop() {} };
            }
        },
        { get: (obj, key) => obj[key] ?? (() => {}) }
    );
    ctx.drawDeepDomes(canvas, shells, 1);
    assert.deepEqual(radii, [150, 125]);
    assert.equal(new Set(chords).size, 2);
    assert.equal(roofs.length, radii.length);
    const projected = [];
    for (const [i, roof] of roofs.entries()) {
        assert.equal(roof.r, radii[i]);
        for (let j = 2; j < roof.cuts.length; j += 3) projected.push(roof.cuts[j] * roof.r);
    }
    assert.equal(projected.length, chords.length);
    assert.ok(projected.every((x, i) => Math.abs(x - chords[i]) < 1e-4));
});

test('扩入庭院只清走罩内礁群，不重排远处的同种子珊瑚', () => {
    const deep = { ...sealed, ridge: 61, food: 245, glow: 220 };
    const site = { half: 520, fine: { deep }, wet: () => false, fbil: (v) => v };
    const ring = lot(-30, 185, 220, 120, 0.53);
    const sample = (plots) => town.deepLandscape(site, blocks, roads, { tone: [] }, 362986652, plots);
    const old = sample([]),
        now = sample([{ ring, mode: 'suburban', bounds: town.bbox(ring) }]);
    const away = ({ colonies }) => {
        const result = [];
        for (let j = 0; j < colonies.length; j += 4) {
            const [x, y, r, k] = colonies.subarray(j, j + 4);
            if ([...old.shells, ...now.shells].every((s) => Math.hypot(s.x - x, s.y - y) > s.r + r + 6))
                result.push(x, y, r, k);
        }
        return result;
    };
    assert.ok(away(now).length > 0);
    assert.deepEqual(away(now), away(old));
    assert.ok(now.colonies.length < old.colonies.length);
});

test('穹基随坡选址且逐舱连通，同种子可复现', () => {
    const plain = () => 0;
    const cliff = (x) => x > 30 ? 100 : 0;
    const rooms = (seed, bed) => town.domeFootings(9, 440, 0.7, seed, bed);
    const a = rooms(41, plain);
    assert.deepEqual(a, rooms(41, plain));
    assert.notDeepEqual(a, rooms(273, plain));
    assert.notDeepEqual(a, rooms(41, cliff));
    for (const bed of [plain, cliff]) {
        for (const seed of [14, 41, 173, 284]) {
            const sites = rooms(seed, bed);
            assert.equal(sites.length, 9);
            for (let i = 1; i < sites.length; i++) {
                const q = sites[i];
                const gaps = sites.slice(0, i).map((p) => Math.hypot(p.x - q.x, p.y - q.y) / (p.r + q.r));
                assert.ok(Math.min(...gaps) > 0.45 && Math.min(...gaps) < 1);
            }
        }
    }
});
