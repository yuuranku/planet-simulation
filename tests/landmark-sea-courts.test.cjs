'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scope = vm.createContext({});
scope.window = scope.self = scope;
for (const name of [
    'data/wonders',
    'town/landmark-plan',
    'app/landmark-parts',
    'app/landmark-underways',
    'app/landmark-districts',
    'app/landmark-ruins',
    'app/landmark-derelicts',
    'app/landmark-depths',
    'app/landmark-sea-courts',
    'app/landmark-halls',
    'app/landmark-docks',
    'app/landmark-arcana',
    'app/landmark-buildings'
]) {
    const filename = path.join(__dirname, '../site/engine', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), scope, { filename });
}
const districts = vm.runInContext('LandmarkDistricts', scope);
const buildings = vm.runInContext('LandmarkBuildings', scope);
const { abs, min } = Math;

function layout(id, seed, w, d, admit = () => true) {
    return districts.plan(id, seed, w, d, min(84, 0.69 * min(w, d)), 'astral', admit);
}

test('热泉铸庭的回水廊两端分别接到炉侧总管和已准入的冷却池岸', () => {
    for (const [w, d] of [
        [82, 151],
        [179, 121],
        [332, 351]
    ]) {
        for (let seed = 1; seed <= 24; seed++) {
            // Some surveys reject every pool to the west of the kiln.
            const blocked = seed % 3 === 0;
            const lots = layout('sea-smelter', seed, w, d, (p) => !blocked || p.x > 0 || p.kind !== 'coolingPit');
            const main = lots.find((p) => p.role === 'principal');
            const spans = lots.filter((p) => p.kind === 'gallerySpan');
            assert.ok(spans.length);
            assert.equal(
                spans.some((p) => p.x < 0),
                !blocked
            );
            for (const span of spans) {
                const basin = lots.find((p) => p.kind === 'coolingPit' && p.y === span.y && p.x * span.x > 0);
                assert.ok(basin, seed);
                const inner = abs(span.x) - span.w / 2;
                const outer = abs(basin.x) - abs(span.x) - span.w / 2;
                assert.ok(abs(main.y - span.y) + span.d / 2 <= main.d / 2);
                assert.ok(inner >= main.w * 0.335 && inner <= main.w * 0.429);
                assert.ok(outer > 0.342 * min(basin.w, basin.d) && outer < 0.404 * min(basin.w, basin.d));
                assert.ok(span.h > 0);
            }
        }
    }
});

test('育珠宫的双脚贝架和织城的四角吊索在遗迹与浅基阶段保留原锚点', () => {
    for (const [id, kind] of [
        ['sea-hatchery', 'shellRack'],
        ['sea-weavers', 'kelpLoom']
    ]) {
        const lot = layout(id, 2, 287, 235).find((p) => p.kind === kind);
        const loom = kind === 'kelpLoom';
        for (const stage of ['whole', 'ruin', 'lost']) {
            const mesh = buildings.mesh(lot, true, stage);
            const feet = mesh.flatMap((f) => f.slice(1)).filter((p) => p[2] < 0);
            for (const sign of [-1, 1]) {
                for (const side of loom ? [-1, 1] : [0]) {
                    const x = (loom ? 0.382 : 0.414) * sign * lot.w;
                    const y = side * lot.d * 0.334;
                    assert.ok(
                        feet.some(([u, v]) => Math.hypot(x - u, y - v) < 0.083 * min(lot.w, lot.d)),
                        kind + stage
                    );
                }
            }
        }
    }
});

test('珊瑚枝、炉脚和养殖设施的实际网格在平面及三维均留在测绘边界内', () => {
    for (const id of ['sea-hatchery', 'sea-weavers', 'sea-smelter', 'sea-throne']) {
        for (const [seed, w, d] of [
            [1, 82, 151],
            [2, 179, 121]
        ]) {
            const lots = layout(id, seed, w, d);
            const seen = new Set();
            for (const lot of lots) {
                if (lot.role === 'walk' || lot.role === 'foundation' || seen.has(lot.role)) continue;
                seen.add(lot.role);
                for (const fine of [false, true]) {
                    for (const age of ['whole', 'ruin', 'lost']) {
                        const mesh = buildings.mesh(lot, fine, age);
                        let edge = 0;
                        let low = Infinity;
                        for (const face of mesh) {
                            for (let i = 1; i <= 3; i++) {
                                const [x, y, z] = face[i];
                                edge = Math.max(edge, abs(x) / lot.w, abs(y) / lot.d);
                                low = min(low, z);
                            }
                        }
                        assert.ok(edge > 0 && edge <= 0.5 && low < 0, [lot.kind, seed, fine, age, edge].join('/'));
                    }
                }
            }
        }
    }
});
