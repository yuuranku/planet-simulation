'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = vm.createContext({ cityProjectionGLSL: '', cityWaterGLSL: '', cityTurfGLSL: '' });
for (const file of [
    'core/noise-core','town/landmark-plan','town/landmark-sections', 'town/landmark-terrain', 'app/landmark-parts', 'app/landmark-relief', 'app/landmark-halls', 'app/landmark-docks', 'app/landmark-arcana', 'app/landmark-ruins', 'app/landmark-depths', 'app/landmark-underways', 'app/landmark-reefs', 'app/landmark-derelicts', 'app/landmark-sea-courts', 'app/landmark-buildings', 'app/landmark-districts', 'app/landmark-kits', 'app/terrain-architecture', 'app/terrain-settlements', 'app/city-wonder-structures', 'app/city-masonry',
    'app/city-ruins', 'app/city-wonders', 'town/prefab-kit', 'town/wonder-grounds'
]) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const scene = vm.runInContext('CityWonders', context);
const plan = (proto, type, args) => ({
    proto, culture: 'east', state: 'whole', seed: 721, frame: {x: 0, y: 0, angle: 0.27},
    plot: { x: 0, y: 0, angle: 0.27, bw: 180, bd: 180 },
    ops: [{id: 1, type, args, role: 'principal', zone: 'core'}]
});
test('peak and burial excavations never accumulate on the input grid', () => {
    const terrain = {half: 360, rim: 8, reach: 50, heights: new Float32Array(145 * 145)};
    const empty = {sk: {blocks: []}};
    for (const p of [
        plan('palace-peak', 'terraceStack', [0,0,98,82,4]),
        plan('tomb-terracotta', 'hall', [-20,-20,40,40])
    ]) {
        const once = scene.siteTerrain(empty, [p], terrain);
        assert.notEqual(once.heights, terrain.heights);
        assert.ok(terrain.heights.every(h => h === 0));
        const z = once.heights[72*145+72];
        assert.ok(p.proto === 'palace-peak' ? z > 50 : z < -4);
        assert.deepEqual(scene.siteTerrain(empty, [p], terrain).heights, once.heights);
        assert.equal(scene.siteTerrain({sk:{blocks:[{}]}}, [p], terrain), terrain);
    }
});
test('dedicated architectural models and all geoglyph variants produce solid finite surfaces', () => {
    for (const p of [
        ...[0,1,2].map(i => plan('monu-geoglyph','geoglyph',[180,i])),
        plan('magic-rainbow','bridgeSpan',[0,0,80,7,{apron:6}]),
        plan('magic-forge','bazaarGrid',[-65,-65,130,130]),
        plan('magic-guard','hall',[-35,-20,70,40]),
        plan('magic-garden','terraceStack',[0,0,68,82,4]),
        plan('sanc-cliff','cliffFacade',[0,-20,82,22]),
        plan('tomb-terracotta','hall',[-18,-20,36,40]),
        plan('sanc-sea','gardenPool',[-21,-21,42,21]),
        plan('garden-floating','gardenPool',[-50,-40,100,80])
    ]) {
        const { data } = scene.build(p, 'east');
        assert.ok(data.every(Number.isFinite),p.proto);
        assert.equal(data.length % 24,0);
        assert.ok(data.length/24 > 300,p.proto);
    }
});
