'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = vm.createContext({
    cityProjectionGLSL: '', cityWaterGLSL: '', cityTurfGLSL: '',
    TownWonderGrounds: { scenePlans: () => [] }
});
for (const file of [
    'app/terrain-architecture', 'app/terrain-settlements', 'app/city-wonder-structures', 'app/city-masonry',
    'app/city-ruins', 'app/city-wonders', 'town/prefab-kit', 'town/civic-prefabs'
]) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const scene = vm.runInContext('CityWonders', context);
const kit = context.TownCivicPrefabs;
const frame = { x: 110, y: -44, angle: Math.PI / 2, w: 35, d: 31, entry: 34 };
function block(kind) {
    const b = {
        id: 17, courtFrame: frame, wonderQuarter: kind, windColor: '#2c9ea2',
        poly: [-80, -80, 80, -80, 80, 80, -80, 80]
    };
    b.civicAssembly = kit.assemble(b, () => false, 'astral', 25);
    return b;
}
function plans(...blocks) {
    return scene.plans({ sk: { blocks } });
}
function checkMesh(plan, name) {
    const mesh = scene.build(plan, 'astral');
    assert.ok(mesh.data.length && mesh.data.length % 24 === 0 && mesh.data.every(Number.isFinite), name);
    assert.ok(mesh.right > mesh.left && mesh.bottom > mesh.top, name);
    return mesh;
}
test('all civic modules produce finite geometry in the rotated court frame', () => {
    const b = block('magic-college');
    for (const name of Object.keys(kit.modules)) {
        b.civicAssembly.ops = kit.recipe(name, 15, -6).map(([type, ...args]) => ({ type, args }));
        const [plan] = plans(b);
        const mesh = checkMesh(plan, name);
        assert.ok(mesh.left > frame.x - 40 && mesh.right < frame.x + 40, name);
        assert.ok(mesh.top > frame.y - 40 && mesh.bottom < frame.y + 40, name);
    }
});
test('special courts keep roads on the ground and draw their own towers, dials and mine', () => {
    const tower = block('magic-tower'), mine = block('magic-mine');
    const [a, b] = plans(tower, mine);
    assert.ok(tower.civicAssembly.ops.some(scene.paving));
    assert.ok(!a.ops.some(scene.paving));
    assert.ok(a.ops.some(op => op.type === 'tower' && op.args[3].tiers === 7));
    for (const [plan, name] of [[a, 'windDial'], [b, 'crystalPit']]) {
        checkMesh({ ...plan, ops: plan.ops.filter(op => op.type === name) }, name);
    }
});
test('intact rooms in a derelict court keep their state and dedicated layers are not duplicated', () => {
    const old = block('magic-ward');
    old.remains = { state: 'ruin' };
    old.civicAssembly.kept = [{ type: 'hall', args: [0, 0, 8, 6, { h: 7 }] }];
    const list = plans(old, { ...old, wonderQuarter: 'rail-station' }, { ...old, wonderQuarter: 'deep-vault' });
    assert.deepEqual(Array.from(list, p => p.state), ['ruin', 'whole']);
    for (const plan of list) checkMesh(plan, plan.state);
});
