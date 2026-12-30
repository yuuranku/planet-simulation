'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global;
for (const name of ['noise-core', 'noise', 'navigation-overland']) require('../site/engine/core/' + name + '.js');

function map() {
    const W = 24,
        H = 10;
    const elev = Float32Array.from({ length: W * H }, (_, i) => (i % W < 10 || i % W === W - 1 ? 50 : -50));
    return { P: { W, H, elev }, Hy: { lake: new Uint8Array(W * H) } };
}

test('同步推演复用同一地表，文化限制、其它水系和异常离开的调用不共享通行记录', (t) => {
    const { P, Hy } = map();
    const nav = NavigationOverland;
    const spy = t.mock.method(Noise, 'coastClearance', () => 1);
    let original;
    assert.equal(
        nav.withTerrain(P, Hy, () => {
            original = nav.surface(P, Hy);
            assert.equal(original.segment(9.5, 4.5, 9.5, 5.5, 0), true);
            const checked = spy.mock.callCount();
            assert.ok(checked > 0);
            const army = nav.create({ P, Hy, Cl: { biome: new Uint8Array(P.W * P.H) }, cfg: { radius: 6200 } });
            assert.equal(army.dryLine({ x: 9.5, y: 4.5 }, { x: 9.5, y: 5.5 }), true);
            assert.equal(spy.mock.callCount(), checked);
            assert.equal(nav.surface(P, Hy, () => false).medium(9.5, 4.5), 3);
            assert.notEqual(nav.surface(P, { ...Hy }), original);
            assert.notEqual(nav.surface({ ...P }, Hy), original);
            assert.throws(
                () =>
                    nav.withTerrain(P, Hy, () => {
                        assert.notEqual(nav.surface(P, Hy), original);
                        throw new Error('中止内层推演');
                    }),
                /中止内层推演/
            );
            assert.equal(nav.surface(P, Hy), original);
            return 42;
        }),
        42
    );
    assert.notEqual(nav.surface(P, Hy), original);
    spy.mock.mockImplementation(() => -1);
    assert.throws(
        () =>
            nav.withTerrain(P, Hy, () => {
                assert.equal(nav.surface(P, Hy).segment(9.5, 4.5, 9.5, 5.5, 0), false);
                throw new Error('中止外层推演');
            }),
        /中止外层推演/
    );
    assert.notEqual(nav.surface(P, Hy), nav.surface(P, Hy));
});

test('散列相同的相邻取样不能合并，跨日界线的实际端点须分别验证', (t) => {
    const { P, Hy } = map();
    t.mock.method(Noise, 'coastClearance', (_field, _w, _h, x) => (x === P.W + 0.5 || x === 9.5001 ? -1 : 1));
    NavigationOverland.withTerrain(P, Hy, () => {
        const terrain = NavigationOverland.surface(P, Hy);
        assert.equal(terrain.medium(9.5, 4.5), 0);
        assert.equal(terrain.medium(9.5001, 4.5), -1);
        assert.equal(terrain.medium(9.5, 4.5), 0);
        assert.equal(terrain.segment(23.5, 4.5, 0.5, 4.5, 0), false);
        assert.equal(terrain.segment(0.5, 4.5, 23.5, 4.5, 0), true);
    });
});

test('道路、行军与航道的两向采样逐条等于独立地表', () => {
    const { P, Hy } = map();
    Hy.lake[4 * P.W + 7] = 1;
    Hy.lakeRel = Float32Array.from(Hy.lake, (v) => (v ? -20 : 80));
    Noise.withCoastContext(Noise.createCoastContext(), () => {
        Noise.setCoastWarp(Hy.lakeRel, 0.75, 0.4);
        for (const version of [1, 2]) {
            Noise.setCoastVersion(version);
            const fresh = NavigationOverland.surface(P, Hy);
            NavigationOverland.withTerrain(P, Hy, () => {
                const shared = NavigationOverland.surface(P, Hy);
                for (let x = 0.5; x < P.W; x++) {
                    for (const y of [0.5, 4.5, 9.5]) {
                        for (let dx = -1; dx <= 1; dx++) {
                            for (let dy = -1; dy <= 1; dy++) {
                                const bx = (x + dx + P.W) % P.W;
                                for (const m of [0, 1, 2]) {
                                    for (const segment of [
                                        [x, y, bx, y + dy, m],
                                        [bx, y + dy, x, y, m]
                                    ]) {
                                        assert.equal(shared.segment(...segment), fresh.segment(...segment));
                                    }
                                }
                            }
                        }
                    }
                }
            });
        }
    });
});
