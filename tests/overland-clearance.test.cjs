'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

global.self = global;
for (const file of ['noise-core', 'noise', 'navigation-overland']) require('../site/engine/core/' + file + '.js');

function terrain() {
    const W = 32,
        H = 12;
    const elev = Float32Array.from({ length: W * H }, (_, i) => ((i & 7) < 4 ? 40 : -40));
    const lake = new Uint8Array(W * H);
    const lakeRel = Float32Array.from(elev, (_, i) => (i % 5 ? 40 : 300));
    return { P: { W, H, elev }, Hy: { lake, lakeRel } };
}

// 四格宽的海陆交替，每个 5×5 邻域必有异类。直接采样两条岸线作为对照。
function reference({ W, H, elev }, { lake, lakeRel }, x, y) {
    const wrap = (u) => ((u % W) + W) % W;
    const i = Math.floor(y) * W + wrap(Math.floor(x));
    const m = lake[i] ? 2 : elev[i] > 0 ? 0 : 1;
    const linear = (a) => Noise.terrainSurface(a, W, H, x, y);
    const detailed = (a) => Noise.coastClearance(a, W, H, x, y);
    if ((linear(lakeRel) < 0 ? 2 : linear(elev) > 0 ? 0 : 1) !== m) return -1;
    if (detailed(lakeRel) < 0) return m === 2 ? 2 : -1;
    if (m === 2) return -1;
    return (detailed(elev) > 0 ? 0 : 1) === m ? m : -1;
}

test('道路净空判定与完整海岸和湖岸采样逐点相同，覆盖经度接缝、极区和浅滩', () => {
    Noise.withCoastContext(Noise.createCoastContext(), () => {
        const { P, Hy } = terrain();
        const { W, H, elev } = P;
        for (let i = 0; i < W * H; i++) {
            if (i % 31 === 7) elev[i] *= 0.001;
            if (i % 37 === 0) elev[i] *= 200;
        }
        for (const j of [W * 5, W * 5 + 1, W * 6]) {
            Hy.lake[j] = 1;
            Hy.lakeRel[j] = -8;
        }
        Hy.lakeRel[W * 4 + 1] = 0.5;
        Noise.setCoastWarp(Hy.lakeRel, 0.75, 0.4);
        const surface = NavigationOverland.surface(P, Hy);
        for (const version of [1, 2]) {
            Noise.setCoastVersion(version);
            for (let y = 0; y < H; y += 0.125) {
                for (let x = -2; x < W + 2; x += 0.125) {
                    assert.equal(surface.medium(x, y), reference(P, Hy, x, y), [version, x, y].join('/'));
                }
            }
        }
    });
});

test('只有扭曲范围内高程符号安全时才略过细岸采样，切换海岸上下文会重判', (t) => {
    const { P, Hy } = terrain();
    const surface = NavigationOverland.surface(P, Hy);
    const spy = t.mock.method(Noise, 'coastClearance');
    Noise.withCoastContext(Noise.createCoastContext(), () => {
        Noise.setCoastVersion(2);
        assert.equal(surface.medium(2.5, 5.5), 0);
        assert.equal(surface.medium(5.5, 5.5), 1);
        assert.equal(spy.mock.callCount(), 0);
        surface.medium(2.5, 0.5);
        assert.equal(spy.mock.callCount(), 1);
        Noise.setCoastWarp(P.elev, 2, 0.9);
        surface.medium(2.5, 5.5);
        assert.equal(spy.mock.callCount(), 2);
    });
    Noise.withCoastContext(Noise.createCoastContext(), () => {
        assert.equal(surface.medium(2.5, 5.5), 0);
        assert.equal(spy.mock.callCount(), 2);
    });
});
