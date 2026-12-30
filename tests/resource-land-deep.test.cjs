'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');
loadEngine();

test('地表、洞穴与海床只分配一次矿床，自定义矿物与两层粮源遵循同一物资库', () => {
    const magic = { ...MagicSettings.defaults(), enabled: true, terrain: false, cave: true, seabed: true };
    const defaults = ResourceRules.defaults();
    const minerals = defaults
        .filter((item) => !ResourceRules.nonMining(item))
        .map((item) => ({
            ...item,
            id: 'local_' + item.id,
            anchorValue: 4,
            magicAffinity: 0
        }));
    function edible(id, label, template, species) {
        return {
            ...defaults.find((item) => item.id === id),
            id: 'local_' + id,
            label,
            anchorValue: 1.4,
            needs: { food: 100 },
            sources: [{ ...ResourceRules.source(template, species), chance: 100 }]
        };
    }
    const foods = [edible('mushrooms', '银耳', 'cavern', 'mushroom'), edible('seafish', '黄鱼', 'seafloor', 'seafish')];
    const registry = ResourceRules.validateAll([...minerals, ...foods]);
    const w = generate(602423356, 2, { magic, resourceLibraries: registry, speciesLibraries: HumanRules.SPECIES });
    const d = w.Geo.deposits,
        stocks = w.Hc.Pol.human.economy.resourceStocks;
    const cells = d.headCell.slice();
    const survey = ResourceRules.miningPlan(w.Geo, registry, 'survey');
    const fractions = DeepAtlas.reserved(w);
    assert.ok(fractions.some((a) => a > 0 && a < 1));
    const surface = {},
        amount = new Float64Array(d.count);
    survey.products.forEach((rows, i) => {
        if (!rows?.length || !d.regionId[i]) return;
        assert.ok(fractions[i] >= 0 && fractions[i] <= 1);
        if (!d.depthClass[i]) assert.equal(fractions[i], 0);
        for (const { id, initial } of ResourceRules.depositLots(d, i, rows)) {
            surface[id] = (surface[id] ?? 0) + initial * (1 - fractions[i]);
            amount[i] += initial;
        }
    });
    for (const [id, initial] of Object.entries(surface)) {
        const row = stocks[id];
        assert.ok(Math.abs(initial - row.initial.reduce((a, b) => a + b, 0)) < 1e-6, id);
        assert.ok(row.remaining.every((v, i) => v >= 0 && v <= row.initial[i]));
    }
    const parts = [];
    for (const kind of ['seabed', 'cave']) {
        const atlas = DeepAtlas.build(w, kind);
        assert.ok(atlas.cities.some((c) => c.source === (kind === 'cave' ? '银耳' : '黄鱼')));
        const repeat = DeepAtlas.build(w, kind);
        assert.deepEqual(
            repeat.cities.map((c) => [c.pop, c.output]),
            atlas.cities.map((c) => [c.pop, c.output])
        );
        const only = { ...w, cfg: { ...w.cfg, magic: { ...magic, cave: kind === 'cave', seabed: kind === 'seabed' } } };
        const rights = DeepAtlas.reserved(only);
        parts.push(rights);
        let mined = 0;
        for (const c of atlas.cities)
            c.timeline.forEach((entry, k) => {
                assert.ok(entry.output >= 0 && entry.oreExports <= entry.output + 1e-7);
                mined += entry.output * ((c.timeline[k + 1]?.year ?? atlas.year) - entry.year);
            });
        const reserves = amount.reduce((v, q, i) => v + rights[i] * q, 0);
        assert.ok(mined > 0 && mined <= reserves + 1e-6, kind);
        const shipments = atlas.roads.flatMap((r) => r.shipments);
        assert.ok(shipments.length > 0, kind);
        for (const { food, ore } of shipments)
            assert.ok(Math.abs(food * ResourceBalance.foodPerPerson * 1.4 - ore * 4) < 1e-4);
        // 同一批城址、同一矿权只调粮源的实物量和恢复率，既能耗尽，也能恢复。
        const trial = (stockDensity, regenRate) => {
            const items = ResourceRules.validateAll([
                ...minerals,
                ...foods.map((f) => ({ ...f, stockDensity, regenRate }))
            ]);
            const data = DeepAtlas.build({ ...w, cfg: { ...w.cfg, resourceLibraries: items } }, kind);
            return data.cities.reduce((n, c) => n + c.food, 0);
        };
        const exhausted = trial(0.1, 0);
        const recovering = trial(0.1, 5);
        const plentiful = trial(100, 100);
        assert.ok(exhausted < recovering && recovering < plentiful, kind);
        assert.equal(trial(0.1, 0), exhausted, '重复打开深域不能累计扣除存量');
        const barren = { ...w, cfg: { ...w.cfg, resourceLibraries: [] } };
        const empty = DeepAtlas.build(barren, kind);
        assert.ok(empty.cities.every((c) => !c.output && c.source === '零星采集'));
        assert.ok(empty.roads.every((r) => !r.shipments.length));
        assert.ok(empty.cities.reduce((n, c) => n + c.food, 0) < atlas.cities.reduce((n, c) => n + c.food, 0));
    }
    fractions.forEach((share, i) => assert.equal(share, parts[0][i] + parts[1][i]));
    assert.equal(DeepAtlas.reserved({ ...w, cfg: { ...w.cfg, magic: { ...magic, enabled: false } } }), undefined);
    assert.deepEqual(d.headCell, cells);
});
