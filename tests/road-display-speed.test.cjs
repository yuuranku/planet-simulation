'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
for (const name of ['noise-core', 'noise', 'navigation-overland', 'road-display', 'society']) {
    require('../site/engine/core/' + name + '.js');
}

test('道路分级保留两端桥头和手工折点，分段前不反复采样桥前高程', (t) => {
    const W = 64,
        H = 32;
    const P = { W, H, elev: new Float32Array(W * H).fill(90) };
    const Hy = { lake: new Uint8Array(W * H) };
    const trunk = Float32Array.from({ length: 54 }, (_, i) => (i % 2 ? 8 : 3 + i / 2));
    const hand = Float32Array.of(29, 8, 30, 8, 31, 8, 32, 8);
    const bridges = [12, 24, 40].map((i) => [trunk[i] - 0.5, 8, 0, 0, 1, 1, 0, i]);
    const Cv = {
        cities: [3, 29, 32].map((x) => ({ x, y: 8, pop: 4200, tier: 'city' })),
        roads: { trunk: [trunk], regional: [], local: [hand] },
        roadSources: { local: [{ src: 'manual' }] },
        bridges
    };
    const spy = t.mock.method(Noise, 'surfaceRaw');
    const layers = roadDisplay({ P, Hy, Cv });
    assert.equal(layers.length, 6);
    assert.deepEqual(layers[0].trunk, [Float32Array.of(3, 8, 8, 8, 9, 8, 14, 8, 15, 8, 22, 8, 23, 8, 29, 8)]);
    assert.deepEqual(layers[0].bridges, bridges);
    assert.deepEqual(
        layers.flatMap((l) => l.local),
        [hand]
    );
    assert.ok(spy.mock.callCount() <= trunk.length, '不应在递归时反复扫描每座桥前的高程');
});

test('海岸反差缓存与 3×3 逐格求极值一致，包含经度接缝和两极', () => {
    const W = 15,
        H = 6;
    const e = Float32Array.from({ length: W * H }, (_, i) => (i % 3 === 0 ? -40 + i : 300));
    e[0] = 0;
    const context = Noise.createCoastContext();
    Noise.withCoastContext(context, () => Noise.coastClearance(e, W, H, 0.5, 0.5));
    const range = context.rgCache.get(e);
    const compressed = e.map((v) => Math.tanh(v / 25));
    assert.deepEqual(context.tCache.get(e), compressed);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            const values = [];
            for (let j = y - 1; j <= y + 1; j++)
                for (let i = x - 1; i <= x + 1; i++) {
                    values.push(compressed[Math.max(0, Math.min(H - 1, j)) * W + ((i + W) % W)]);
                }
            assert.equal(range[y * W + x], Math.fround(Math.max(...values) - Math.min(...values)));
        }
});

test('实测高程只采一次双线性值，切换上下文后仍使用程序世界的细岸线', (t) => {
    const W = 20,
        H = 10;
    const elev = Float32Array.from({ length: W * H }, (_, i) => (i % W < 10 ? 50 : -50));
    const ground = NavigationOverland.surface({ W, H, elev }, { lake: new Uint8Array(W * H) });
    const spy = t.mock.method(Noise, 'coastClearance');
    Noise.withCoastContext(Noise.createCoastContext(), () => {
        Noise.bindTerrain(elev, { source: 'import' });
        assert.equal(ground.medium(9.75, 4.3), 0);
        assert.equal(ground.medium(10.25, 4.3), 1);
        assert.equal(spy.mock.callCount(), 0);
    });
    ground.medium(9.75, 4.3);
    assert.equal(spy.mock.callCount(), 1);
});

test('选线复用端点的中心采样，端点两侧和跨经线实际落点仍要留出净空', (t) => {
    const W = 20,
        H = 10;
    const elev = Float32Array.from({ length: W * H }, (_, i) => (i % W < 10 || i % W === W - 1 ? 50 : -50));
    const surface = NavigationOverland.surface({ W, H, elev }, { lake: new Uint8Array(W * H) });
    let blocked = () => false;
    const spy = t.mock.method(Noise, 'coastClearance', (_field, _w, _h, x, y) => (blocked(x, y) ? -1 : 1));
    assert.ok(surface.segment(9.5, 4.5, 9.5, 5.5, 0));
    assert.equal(spy.mock.callCount(), 33 * 3, '每个断面的中心与两侧各查一次');
    blocked = (x, y) => x === 9.5 - 0.035 && y === 5.5;
    assert.equal(surface.segment(9.5, 4.5, 9.5, 5.5, 0), false);
    blocked = (x, y) => x === 20.5 && y === 4.5;
    assert.equal(surface.segment(19.5, 4.5, 0.5, 4.5, 0), false);
});

test('终局两次补路复用已查的有向边，反向跨经线仍单独取样', () => {
    const W = 12,
        H = 3;
    const P = { W, H, elev: new Float32Array(W * H).fill(-90) };
    for (const x of [11, 0, 1]) P.elev[W + x] = 80;
    const Hy = { qth: 1, q: new Float32Array(W * H), lake: new Uint8Array(W * H) };
    const cities = [11.5, 1.5].map((x) => ({ x, y: 1.5, tier: 'city' }));
    const edges = {};
    let east = 0,
        west = 0;
    const surface = {
        segment(x, _y, u) {
            if (x === 11.5 && u === 12.5) {
                east++;
                return false;
            }
            if (x === 0.5 && u === -0.5) west++;
            return true;
        }
    };
    const connect = (sites) => Society.connectRoads(P, Hy, sites, [], surface, undefined, edges);
    assert.deepEqual(connect(cities), []);
    assert.deepEqual(connect(cities), []);
    assert.equal(east, 1);
    assert.equal(connect(cities.slice().reverse()).length, 1);
    assert.ok(west > 0);
});
