'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();

test('物种与富集标记锚在实际命中地区，服从当前子图、筛选及交集', () => {
    const world = generate(419, 3, {
        speciesLibraries: HumanRules.SPECIES.filter((s, i) => i === 0 || !s.intelligent),
        resourceLibraries: ResourceRules.defaults()
    });
    const { W } = world.P;
    function labels(view) {
        let reply;
        TerrainWorkerShim.handle({ type: 'distributionLabels', id: 47, ...view }, (m) => {
            reply = m;
        });
        assert.equal(reply?.type, 'distributionLabels', reply?.message);
        assert.equal(reply.id, 47);
        return reply.zones;
    }
    const species = { topic: 'species', distributionLayer: 'biodiversity' };
    const resources = { topic: 'resources' };
    assert.deepEqual(labels(species), []);
    assert.deepEqual(labels({ ...resources, balanceLayer: 'goods' }), []);
    assert.deepEqual(labels({ ...species, distributionIds: ['absent'] }), []);
    const animal = world.cfg.speciesLibraries.find(
        (s) =>
            !s.intelligent &&
            world.Hc.R.center.some((_, r) => DistributionAtlas.query(world, 'biodiversity', r, [s.id]).length)
    );
    assert.ok(animal);
    const chosen = { ...species, distributionIds: [animal.id] };
    assert.deepEqual(labels({ ...chosen, distributionLayer: 'civilizations' }), []);
    assert.deepEqual(labels({ ...chosen, distributionIds: [animal.id, 'absent'], distributionMatch: 'all' }), []);
    const civil = {
        ...species,
        distributionLayer: 'civilizations',
        distributionIds: [world.cfg.speciesLibraries[0].id]
    };
    const goods = labels(resources);
    assert.ok(goods.length > 1);
    const anchor = goods[0];
    const r = world.Hc.regionF[Math.floor(anchor.y) * W + Math.floor(anchor.x)];
    const economy = { foodProduction: { [r]: 4700 }, farmGain: { [r]: 0 }, farmWorks: {} };
    const local = { ...world, Hc: { ...world.Hc, Pol: { human: { economy } } } };
    const harvest = () => DistributionLabels.zones(local, { topic: 'agri' });
    assert.equal(harvest()[0].name, '高产粮区');
    economy.farmGain[r] = 700;
    economy.farmWorks[r] = ['万亩梯田'];
    const enhanced = harvest();
    assert.equal(enhanced.length, 1);
    assert.equal(enhanced[0].value, 700);
    assert.equal(enhanced[0].name, '万亩梯田');
    assert.deepEqual(
        DistributionLabels.zones(local, { ...resources, balanceLayer: 'needs', distributionIds: ['food'] }),
        enhanced
    );
    assert.deepEqual(
        DistributionLabels.zones(local, { ...resources, balanceLayer: 'needs', distributionIds: ['water'] }),
        []
    );
    for (const view of [chosen, civil, resources, { ...resources, distributionIds: [goods[0].itemId] }]) {
        const zones = labels(view);
        assert.ok(zones.length > 0 && zones.length <= 72);
        const catalog = view.topic === 'resources' ? world.cfg.resourceLibraries : world.cfg.speciesLibraries;
        const counts = new Map();
        for (const z of zones) {
            assert.equal(catalog[z.c].id, z.itemId);
            assert.equal(catalog[z.c].label, z.name);
            if (view.distributionIds) assert.ok(view.distributionIds.includes(z.itemId));
            const r = world.Hc.regionF[Math.floor(z.y) * W + Math.floor(z.x)];
            assert.ok(r > 0);
            const mark = DistributionAtlas.query(
                world,
                view.distributionLayer || 'resources',
                r,
                view.distributionIds
            ).find((m) => m.id === z.itemId);
            assert.equal(mark?.value, z.value);
            counts.set(z.itemId, 1 + (counts.get(z.itemId) || 0));
            assert.ok(counts.get(z.itemId) <= (view.distributionIds ? 6 : 2));
        }
    }
});
