'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({});
for (const file of ['geom', 'berth-clearance', 'harbor-basin']) {
    const filename = path.join(__dirname, '../site/engine/town', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}

function frontage() {
    const points = Array.from({ length: 25 }, (_, i) => i * 10);
    return {
        site: { waterKindAt: () => 1, riverDist: () => 300, wet: (x, y) => y >= 0 },
        line: points.flatMap(x => [x, 0]),
        nrm: points.flatMap(() => [0, 1]),
        apronBuilt: new Uint8Array(24).fill(1, 2, 22),
        reaches: points.map(() => 100),
        alongBank: () => false,
        docks: [{ kind: 'quay', poly: [20, -1, 220, -1, 220, 7, 20, 7] }],
        bridges: [],
        bayDepth: 22
    };
}

test('breakwater starts at the remaining quay, avoiding bridges and keeping its entrance clear', () => {
    const h = frontage();
    h.bridges.push({ a: [15, -10], b: [15, 90], width: 6 });
    const basin = worker.planBreakwater(h);
    assert.ok(basin);
    assert.equal(basin.mole.length, 4);
    assert.equal(basin.light.length, 2);
    assert.ok(worker.satDepth(basin.mole[0].poly, h.docks[0].poly) > 0);
    assert.ok(worker.clearOfBridge(basin.fairway, h.bridges));
    for (const piece of basin.mole) assert.ok(worker.clearOfBridge(piece.poly, h.bridges));
    h.bridges.push({ a: [225, -10], b: [225, 90], width: 6 });
    assert.equal(worker.planBreakwater(h), null);
});

test('short quays on opposite sides of a creek cannot combine into a deepwater basin', () => {
    const h = frontage();
    h.apronBuilt.fill(1).fill(0, 11, 13);
    h.docks = [
        { kind: 'quay', poly: [0, -1, 110, -1, 110, 7, 0, 7] },
        { kind: 'quay', poly: [130, -1, 240, -1, 240, 7, 130, 7] }
    ];
    assert.equal(worker.planBreakwater(h), null);
});
