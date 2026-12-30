'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
for (const name of [
    'contract', 'rng', 'geom', 'graph', 'archipelago-shelf', 'landform', 'landscape-art',
    'rural', 'wharf-roads', 'skeleton', 'detail', 'civic', 'bank-housing',
    'civic-prefabs', 'building-traditions', 'building-materials', 'styles', 'government', 'fortify'
]) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

// 集市在滨水道路中点，只有道路南侧有可用宅地。
function camp(regime, population, dry = true) {
    const input = {
        key: { worldSeed: 1804, gridW: 180, cityIndex: 0, year: 'present' },
        city: { population, tier: 'town', lib: { id: 'camp' }, realm: { form: regime === 'nomad' ? 'nomadic' : regime } }
    };
    const site = {
        input,
        half: 300,
        landscape: { cover: 'tundra' },
        slopeAt: () => 0,
        wet: (x, y) => !dry || y < 0,
        polyDry: (q) => dry && q.every((v, i) => i % 2 === 0 || v >= 0)
    };
    const g = new town.RoadGraph();
    const center = g.addNode(0, 0);
    for (const x of [-240, 240]) g.link(center, g.addNode(x, 0), 6, 0, false);
    const axes = { culture: 'west', material: 'wood', terrain: 'plain' };
    const p = town.resolveParams(axes, input, 0);
    const CP = town.resolveCity(input, {}, axes, p, site, town.rng(p.seed));
    p.regime = CP.regime;
    p.smallScale = CP.smallScale;
    const blocks = [];
    town.ribbonSuburbs({
        site, input, p, g, blocks, CP,
        docks: [], quays: [], M: [0, 0], builtR: 46, edgeS: 280, marketNode: center
    });
    const skeleton = { sitePlan: { kind: 'city' }, blocks, stats: {} };
    const details = town.prepareOverview({ skeleton, site, params: p, graph: g });
    return { blocks, details, housing: skeleton.stats.housing };
}

for (const [regime, population] of [['primitive', 42], ['tribal', 78], ['nomad', 41]]) {
    test(`百人以下营地按住户补足单侧沿岸用地（${regime}）`, () => {
        const { blocks, details, housing } = camp(regime, population);
        assert.ok(housing.capacity >= population, JSON.stringify(housing));
        assert.ok(blocks.every((b) => b.bbox[1] > 3));
        const roofs = [...details.values()].flatMap((d) => [...d.partRoof]);
        assert.ok(roofs.includes(regime === 'nomad' ? town.ROOF.ger : town.ROOF.hut));
        for (const d of details.values()) assert.ok(d.partH.every((h) => h === 1));
    });
}

test('营地无可用陆地时不在水面垫出住房容量', () => {
    const { blocks, housing } = camp('tribal', 78, false);
    assert.equal(blocks.length, 0);
    assert.equal(housing.capacity, 0);
});
