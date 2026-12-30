'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

test('物种和资源在同一区块用独立色带，平移、分条和三维底图共用筛选结果', (t) => {
    const world = generate(
        419,
        3,
        {
            speciesLibraries: HumanRules.SPECIES.filter((s, i) => i === 0 || !s.intelligent),
            resourceLibraries: ResourceRules.defaults()
        },
        false,
        true
    );
    const renderer = Render.create(world);
    const { W, elev } = world.P;
    const regions = world.Hc.regionF;
    for (const topic of ['resources', 'biodiversity']) {
        const view = topic === 'resources' ? { topic } : { topic: 'species', distributionLayer: topic };
        // 在真实内陆区块选取至少两项重叠的像素，细看同一地格的渲染。
        const i = regions.findIndex(
            (r, i) =>
                r > 0 && elev[i] > 300 && !world.Hy.lake[i] && DistributionAtlas.query(world, topic, r).length >= 2
        );
        assert.ok(i >= 0, topic);
        const [a, b] = DistributionAtlas.query(world, topic, regions[i]);
        const x0 = (i % W) + 0.25,
            y0 = Math.floor(i / W) + 0.25;
        const draw = (distributionIds, extra = {}) =>
            renderer.render({
                ...view,
                x0,
                y0,
                w: 32,
                h: 32,
                s: 1 / 64,
                distributionIds,
                aux: { elev: false, coast: false, landform: false },
                ...extra
            });
        const ids = [a.id, b.id];
        const first = draw([a.id, 'not-in-library']),
            second = draw([b.id, 'not-in-library']);
        assert.notDeepEqual(draw([a.id]), draw([b.id]));
        const overview = draw([]);
        assert.deepEqual(overview, draw([], { x0: x0 + W }));
        const field = DistributionAtlas.heat(world, topic, []);
        const level =
            topic === 'resources'
                ? DistributionAtlas.query(world, topic, regions[i]).reduce((sum, x) => sum + x.value, 0) /
                  world.cfg.resourceLibraries.length
                : (DistributionAtlas.query(world, topic, regions[i]).length * 100) / world.cfg.speciesLibraries.length;
        const stop = Math.min(4, Math.floor(level / 20)),
            palette = DistributionAtlas.ramp(topic);
        for (let k = 0; k < 3; k++) {
            const sample = palette[stop][k] + (palette[stop + 1][k] - palette[stop][k]) * (level / 20 - stop);
            assert.ok(Math.abs(field.palette[regions[i] * 3 + k] - sample) < 0.001);
        }
        assert.notDeepEqual(first, second);
        const query = t.mock.method(DistributionAtlas, 'query');
        const both = draw(ids);
        assert.equal(query.mock.callCount(), 1);
        assert.equal(query.mock.calls[0].arguments[1], topic);
        if (topic === 'biodiversity') {
            draw([], { distributionLayer: 'civilizations' });
            assert.equal(query.mock.calls[1].arguments[1], 'civilizations');
            draw([], { distributionLayer: undefined });
            assert.equal(query.mock.callCount(), 2);
        }
        query.mock.restore();
        const pixel = (buf, j) => buf.slice(j, j + 4).join(',');
        const colors = new Set();
        for (let j = 0; j < both.length; j += 4) colors.add(pixel(both, j));
        assert.deepEqual(colors, new Set([pixel(first, 0), pixel(second, 0)]));
        assert.deepEqual(both, draw(ids, { distributionMatch: 'all' }));
        assert.deepEqual(both, draw(ids, { x0: x0 - W }));
        assert.deepEqual(both.slice(16 * 32 * 4), draw(ids, { h: 16, y0: y0 + 0.25 }));
        const surface = draw(ids, { surfaceMask: true });
        assert.deepEqual(surface.slice(), both);
        assert.ok(surface.surfaceMask);
        assert.deepEqual(draw([a.id, 'not-in-library']), first);
        assert.notDeepEqual(draw([a.id, 'not-in-library'], { distributionMatch: 'all' }), first);
    }
});
