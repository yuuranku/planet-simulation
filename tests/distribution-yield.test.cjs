'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

function verifyMines(world) {
    const items = world.cfg.resourceLibraries,
        d = world.Geo.deposits;
    for (const ore of Geology.resources)
        assert.ok(items.some((item) => item.id === ore && item.sources.some((s) => s.mineral === ore)));
    const mines = DistributionAtlas.mines(world);
    assert.equal(mines.products.filter(Boolean).length, d.count);
    assert.equal(mines.belts.length, world.Geo.belts.length);
    const k = d.regionId.findIndex((r) => !r);
    assert.ok(k >= 0);
    const probe = (w, topic, id) =>
        GeoSubstrate.probe(w, d.headCell[k], topic, 1, 0, true, false, { distributionIds: [id] }).resources;
    const id = mines.products[k][0];
    assert.ok(probe(world, 'resources', id).some((ore) => ore.unassigned && ore.grade === d.grade[k]));
    assert.deepEqual(probe(world, 'geology', id), []);
    const custom = { ...items.find((x) => x.id === id), id: 'customore', label: '新矿物' };
    const withItem = (item) => ({ ...world, cfg: { ...world.cfg, resourceLibraries: [item] } });
    assert.deepEqual(probe(withItem(custom), 'resources', id), []);
    assert.ok(probe(withItem(custom), 'resources', custom.id).length);
    assert.deepEqual(probe(withItem({ ...custom, rarity: 100 }), 'resources', custom.id), []);
    // 地质储量独立于本期开工状态。停产仍能勘查，矿点规模沿用原始地质等级。
    const stopped = withItem({ ...custom, yieldRate: 0 });
    assert.ok(probe(stopped, 'resources', custom.id).some((ore) => ore.reserveClass === d.reserveClass[k]));
    const idle = { ...custom, sources: custom.sources.map((s) => ({ ...s, share: 0, depth: 0 })) };
    assert.ok(probe(withItem(idle), 'resources', custom.id).length);
    assert.ok(ResourceRules.miningPlan(world.Geo, [idle]).shares.every((v) => v === 0));
    const reserve = (item) => DistributionAtlas.reserves(withItem(item)).get(custom.id);
    assert.deepEqual(reserve(idle), reserve(custom));
    assert.deepEqual(reserve({ ...custom, yieldRate: 0 }), reserve(custom));
    assert.deepEqual(reserve({ ...custom, sources: custom.sources.concat(custom.sources) }), reserve(custom));
    const belt = mines.belts[0],
        j = belt.deposit;
    assert.equal(belt.cell, d.headCell[j]);
    assert.ok(DistributionAtlas.hasDeposit(mines, j, { distributionIds: [mines.products[j][0]] }));
    assert.equal(DistributionAtlas.hasDeposit(mines, j, { balanceLayer: 'needs' }), false);
    assert.equal(
        DistributionAtlas.hasDeposit(mines, j, {
            distributionIds: [mines.products[j][0], 'absent'],
            distributionMatch: 'all'
        }),
        false
    );
    assert.deepEqual(DistributionLabels.zones(world, { topic: 'resources', distributionIds: ['iron'] }), []);
}

test('资源高产区颜色在 100 饱和，富集图标和悬停保留读数，稀有度能排除整片产地', (t) => {
    loadEngine();
    const resourceLibraries = ResourceRules.defaults();
    const water = resourceLibraries.find((item) => item.id === 'freshwater');
    water.yieldRate = 500;
    const rare = ResourceRules.validate({ ...water, id: 'spring', label: '灵泉', rarity: 100 });
    const world = generate(
        419,
        3,
        {
            speciesLibraries: HumanRules.SPECIES.filter((s, i) => i === 0 || !s.intelligent),
            resourceLibraries: [...resourceLibraries, rare]
        },
        false,
        true
    );
    verifyMines(world);
    const { W, elev } = world.P;
    const regions = world.Hc.regionF;
    const ids = [water.id];
    const cell = regions.findIndex(
        (r, i) =>
            r > 0 &&
            elev[i] > 300 &&
            !world.Hy.lake[i] &&
            DistributionAtlas.query(world, 'resources', r, ids)[0]?.value > 110
    );
    assert.ok(cell >= 0);
    const r = regions[cell],
        gx = cell % W,
        gy = Math.floor(cell / W);
    const probe = (id) => {
        let reply;
        TerrainWorkerShim.handle(
            {
                type: 'probe',
                id: 3,
                gx,
                gy,
                topic: 'resources',
                distributionIds: [id],
                wantResources: true,
                focusResource: water.id
            },
            (m) => {
                if (m.type === 'error') throw Error(m.stack);
                if (m.type === 'probe') reply = m.data;
            }
        );
        return reply;
    };
    const current = probe(water.id);
    assert.equal(current.selectedResource.yieldRate, 500);
    assert.ok(current.selectedResource.output > 100);
    assert.equal(current.selectedResource.output, current.resources.rows[0].output);
    assert.equal(current.selectedResource.potential, current.resources.rows[0].potential);
    // 地图读数只显示一位小数，水量账保留精度，避免人口换算突破取水上限。
    assert.equal(current.distribution[0].value, Math.round(current.resources.rows[0].output * 10) / 10);
    assert.ok(current.distribution[0].value > 100);
    const blocked = probe(rare.id);
    assert.equal(blocked.selectedResource.rarity, 100);
    assert.equal(blocked.selectedResource.output, 0);
    assert.match(blocked.selectedResource.reason, /稀有度/);
    assert.deepEqual(blocked.distribution, []);
    assert.deepEqual(blocked.resources, current.resources);
    const peaks = (id) => DistributionLabels.zones(world, { topic: 'resources', distributionIds: [id] });
    assert.ok(peaks(water.id).some((zone) => zone.value > 100));
    assert.deepEqual(peaks(rare.id), []);
    const heat = DistributionAtlas.heat(world, 'resources', ids);
    assert.deepEqual(
        [...heat.palette.slice(r * 3, r * 3 + 3)],
        DistributionAtlas.ramp('resources', water.color).at(-1)
    );
    const renderer = Render.create(world);
    const draw = () =>
        renderer.render({
            topic: 'resources',
            distributionIds: [water.id, rare.id],
            x0: gx + 0.25,
            y0: gy + 0.25,
            w: 16,
            h: 16,
            s: 1 / 64,
            aux: { elev: false, coast: false, landform: false }
        });
    const high = draw();
    const original = DistributionAtlas.query;
    t.mock.method(DistributionAtlas, 'query', (...args) =>
        original(...args).map((mark) => ({ ...mark, value: Math.min(mark.value, 100) }))
    );
    assert.deepEqual(draw(), high);
});
