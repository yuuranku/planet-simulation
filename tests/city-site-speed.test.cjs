'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../site/engine/core/city-input.js'), 'utf8');
const self = {
    Noise: { coastSurface: () => 1, surface: () => 1 },
    Climate: { KOPPEN: [['Cfa', '湿润亚热带']] },
    Society: { roadBridges: (P, Hy, roads) => roads.trunk[0], settlementClimateAt: (hist, x, y) => y < hist.maxY }
};
vm.runInNewContext(source, { self, performance });
const { projectSites } = self.CityInput;

// 赤道每格 20 km，小城距河心 250 m。
const W = 512,
    H = 256,
    radius = (20 * H) / Math.PI;
const margin = 0.25 / 20;
function channels(...lines) {
    const pts = [],
        offs = [0];
    for (const [ax, ay, bx, by, qa = 100, qb = qa] of lines) {
        pts.push(ax, ay, qa, 0, 0, 0, 0, bx, by, qb, 0, 0, 0, 0);
        offs.push(pts.length / 7);
    }
    return { pts: Float32Array.from(pts), offs: Int32Array.from(offs) };
}

function scene(xs, rivers) {
    const cities = xs.map((x) => ({ x, y: 128, pop: 1000, type: 'river-city' }));
    const line = Float32Array.from(cities.flatMap((c) => [c.x, c.y]));
    return {
        P: { W, H },
        cfg: { radius },
        Hy: { rivers },
        Cv: { cities, roads: { trunk: [line], regional: [line] }, era: 'preindustrial' }
    };
}

test('河城沿用原始河段次序、宽度评分与跨经线短弧，城址和共享道路节点同步', () => {
    const rivers = channels(
        [9.5, 128.25, 10.5, 128.25, 100, 25], // 只有一端够宽
        [9.5, 126.75, 10.5, 126.75], // 两岸同分，先出现的北岸优先
        [9.5, 129.25, 10.5, 129.25],
        [19.25, 126.25, 19.25, 129.75], // 端点均在搜索范围外
        [29.5, 128.5, 30.5, 128.5],
        [29.5, 127.4375, 30.5, 127.4375, 100000], // 稍远的宽河胜出
        [511.75, 127.25, 0.25, 127.25], // 经度接缝
        [49, 128, 50, 128],
        [52, 128, 53, 128] // 两条独立河流，不能跨河连接
    );
    const world = scene([10, 20, 30, 0, 51, 80], rivers);
    const before = structuredClone(world);
    const { Cv } = projectSites(world);
    const expected = Float32Array.from(
        [
            [10, 126.75 + margin],
            [19.25 + margin, 128],
            [30, 127.4375 + margin],
            [0, 127.25 + margin],
            [50 + margin, 128],
            [80, 128]
        ].flat()
    );
    assert.deepEqual(
        Cv.cities.flatMap((c) => [c.x, c.y]),
        Array.from(expected)
    );
    assert.deepEqual(Cv.roads.trunk[0], expected);
    assert.equal(Cv.roads.trunk[0], Cv.roads.regional[0]);
    assert.equal(Cv.bridges, Cv.roads.trunk[0]);
    assert.equal(Cv.cities.at(-1).type, 'market');
    assert.ok(Cv.cities.slice(0, -1).every(c => c.type === 'river-city'));
    assert.deepEqual(world, before);
});

test('投影优先显示河线，重绘、编辑与切换世界均不复用上一轮的河段索引', () => {
    const world = scene([10], channels([9, 129, 11, 129]));
    const y = (w) => projectSites(w).Cv.cities[0].y;
    const view = channels([9, 127, 11, 127]);
    world.Hy.riversView = view;
    assert.equal(y(world), Math.fround(127 + margin));
    view.pts[1] = view.pts[8] = 50;
    assert.equal(y(world), 128);
    assert.equal(y(scene([10], channels([9, 128.5, 11, 128.5]))), Math.fround(128.5 - margin));
    delete world.Hy.riversView;
    assert.equal(y(world), Math.fround(129 - margin));
    world.cfg.radius *= 2;
    assert.equal(y(world), 128);
});

test('增加河城不再逐城扫描远处河段', () => {
    const rivers = channels(...Array.from({ length: 1000 }, (_, i) => [i % W, 20, i % W, 21]));
    let reads = 0;
    rivers.pts = new Proxy(Array.from(rivers.pts), {
        get(pts, k) {
            reads++;
            return pts[k];
        }
    });
    const world = scene(
        Array.from({ length: 120 }, (_, i) => i),
        rivers
    );
    const { Cv } = projectSites(world);
    assert.ok(Cv.cities.every((c, i) => c.type === 'market' && c.x === i && c.y === 128));
    assert.ok(world.Cv.cities.every(c => c.type === 'river-city'));
    assert.equal(Cv.roads.trunk[0], world.Cv.roads.trunk[0]);
    assert.ok(reads < 20000, '远处河段重复访问次数过高：' + reads);
});

test('无河时仅修正显示类型，重复投影和城图使用同一坐标与类型，原始城址与路网未改', () => {
    const world = scene([10, 80], channels([9, 129, 11, 129], [79, 129, 81, 129]));
    world.Hy.riversView = channels([9, 129, 11, 129]);
    const field = value => new Float32Array(W * H).fill(value);
    world.P.elev = field(50);
    world.Cl = { koppen: field(0), biome: field(7), Tann: field(20), Pann: field(900),
        snowLine: field(3200), snow: field(0), veg: field(150) };
    const before = structuredClone(world);
    const display = projectSites(world);
    const next = { ...world, Cv: { ...world.Cv, cities: world.Cv.cities.map(c => ({ ...c, name: '新名' })) } };
    const reused = projectSites(next, world, display);
    for (const atlas of [display, reused]) {
        for (const [i, type] of ['river-city', 'market'].entries()) {
            const city = atlas.Cv.cities[i];
            const input = self.CityInput.build(atlas, null, i, 'test');
            assert.equal(city.type, type);
            assert.equal(input.city.type, type);
            assert.equal(input.frame.originX, city.x);
            assert.equal(input.frame.originY, city.y);
            assert.equal(input.rivers.length, i === 0 ? 1 : 0);
        }
    }
    assert.equal(reused.Cv.cities[1].name, '新名');
    assert.deepEqual(world, before);
});

test('超过投影距离的宽河不能挤掉范围内的可用河段', () => {
    const world = scene([10], channels([9, 129.28, 11, 129.28], [9, 126.68, 11, 126.68, 100000]));
    const city = projectSites(world).Cv.cities[0];
    assert.equal(city.type, 'river-city');
    assert.ok(Math.abs(city.y - (129.28 - margin)) < 0.00002);
});

test('河岸因气候不宜定居时，按最终城址复核河港类型', () => {
    const world = scene([10], channels([9, 129, 11, 129]));
    world.Cv.hist = { maxY: 128.5 };
    const { Cv } = projectSites(world);
    assert.equal(Cv.cities[0].y, 128);
    assert.equal(Cv.cities[0].type, 'market');
    assert.equal(world.Cv.cities[0].type, 'river-city');
    assert.equal(Cv.roads.trunk[0], world.Cv.roads.trunk[0]);
});

test('港口先排除越岸候选，仍按原半径和方位选择第一个可用城址', t => {
    const world = scene([10], channels());
    world.Cv.cities[0].type = 'port';
    // 南岸仅距城心 200 米。390 米的陆地余量要等第二圈（312 米）向西北试探时才足够。
    const coast = t.mock.method(self.Noise, 'coastSurface', (_elev, _w, _h, _x, y) => 128.01 - y);
    const { Cv } = projectSites(world);
    const offset = 312 / Math.SQRT2 / 20000;
    const expected = Float32Array.of(10 - offset, 128 - offset);
    assert.deepEqual([Cv.cities[0].x, Cv.cities[0].y], Array.from(expected));
    assert.deepEqual(Cv.roads.trunk[0], expected);
    assert.ok(coast.mock.callCount() < 300, '越岸候选仍在逐行扫完整个城心网格');
});

test('四角干燥时仍检查内部狭窄汊口，不能将港口移到水面上', t => {
    const world = scene([10], channels());
    world.Cv.cities[0].type = 'port';
    t.mock.method(self.Noise, 'coastSurface', (_elev, _w, _h, x, y) => {
        const east = (x - 10) * 20000;
        // 第一圈正东方向可见水面，另一个狭窄汊口只穿过内层采样点。
        return y === 128 && (Math.abs(east - 250) < 1 || Math.abs(east - 97.5) < 1) ? -1 : 1;
    });
    const { Cv } = projectSites(world);
    assert.equal(Cv.cities[0].x, Math.fround(10 + 156 / 20000));
    assert.equal(Cv.cities[0].y, 128);
});
