'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');
loadEngine();

for (const endYear of [1803, 3550]) {
    test(endYear + ' 年供水以最终住户为准，农田实灌等于划拨，重复分水不动地下水存量', (t) => {
        const create = HistoryClimate.create;
        let refreshed = false;
        t.mock.method(HistoryClimate, 'create', (...args) => {
            const climate = create(...args);
            const refresh = climate.refreshWater;
            climate.refreshWater = (...request) => {
                const storage = climate.budget.storage.slice();
                refresh(...request);
                const stress = climate.waterStress.slice();
                refresh(...request);
                assert.deepEqual(climate.budget.storage, storage);
                assert.deepEqual(climate.waterStress, stress);
                refreshed = true;
            };
            return climate;
        });
        const world = generate(822507608, 2, {
            endYear,
            era: endYear === 1803 ? 1 : 2,
            resourceLibraries: ResourceRules.defaults().filter((item) => !item.magical),
            speciesLibraries: HumanRules.SPECIES.filter((item) => !item.magical)
        });
        assert.ok(refreshed);
        const human = world.Hc.Pol.human;
        const { water, land, supply } = human.economy;
        const census = human.snapshots.at(-1);
        assert.equal(census.year, endYear);
        let fields = 0;
        for (let r = 1; r < water.drinkingFlow.length; r++) {
            let people = 0;
            for (let i = census.offsets[r]; i < census.offsets[r + 1]; i++) people += census.population[i];
            // 生活水量的可取上限为每人每天 45 升。
            assert.ok(
                ResourceRules.dailyWater(water.drinkingFlow[r]) <= people * 0.045 * 1.000001,
                '地区 ' + r + ' 多留生活水'
            );
            const assigned = water.irrigationFlow[r];
            if (assigned > 0) fields++;
            assert.ok(
                Math.abs(assigned - land.irrigationUsed[r]) <= 1e-6 * Math.max(1, assigned),
                '地区 ' + r + ' 实灌不符'
            );
            if (!people) continue;
            const need = ResourceBalance.detail(world, r, 'needs', 'water');
            assert.ok(need?.demand > 0);
            assert.ok(Math.abs(need.met / need.demand + supply.waterGap[r] - 1) < 1e-6, '地区 ' + r + ' 地图水量不符');
        }
        assert.ok(fields > 0);
    });
}
