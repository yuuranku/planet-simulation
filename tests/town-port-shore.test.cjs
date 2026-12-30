'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const worker = vm.createContext({ self: {} });
for (const file of ['rng', 'geom', 'graph', 'landform', 'fortify', 'skeleton', 'berth-clearance',
    'wharf-layout', 'wharf-roads', 'harbor-access', 'harbor-basin', 'harbor-fleet', 'harbor']) {
    const filename = path.join(__dirname, '../site/engine/town', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), worker, { filename });
}
worker.connectWharves = () => [];

// One continuous contour: the river is 400 m east, the receiving water 500 m south.
function confluence(type, shore, clearOfMoat) {
    const half = 1200, cf = 10, nf = half * 2 / cf + 1;
    const kind = new Uint8Array(nf * nf), depth = new Float32Array(nf * nf);
    const waterKindAt = (x, y) => y >= 500 ? shore : x >= 400 && x < 500 ? 3 : 0;
    for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
        const k = j * nf + i;
        kind[k] = waterKindAt(i * cf - half, j * cf - half);
        depth[k] = kind[k] ? 1 : -1;
    }
    const input = { city: { type, population: 5000 } };
    const site = { half, input, fine: { nf, cf, kind, depth }, waterKindAt,
        wet: (x, y) => !!waterKindAt(x, y) };
    return worker.buildHarbor({
        input, site, M: [0, 0], builtR: 800, bridges: [], clearOfMoat,
        p: { wStreet: 5, quayKind: 'quay', seed: 10 }, g: { edgesNear: () => [] }
    });
}

test('coastal and lake ports retain their shore when the same contour turns upstream', () => {
    for (const [type, kind] of [['port', 1], ['island-port', 1], ['lake-port', 2]]) {
        const harbor = confluence(type, kind, () => true);
        assert.equal(harbor.waterKind, kind);
        assert.ok(harbor.docks.length);
        assert.ok(harbor.label[1] >= 500);
    }
});

test('avoiding a moat relocates the quay along the same coast when possible', () => {
    const harbor = confluence('port', 1, (x, y) => y < 400 || Math.abs(x) > 60);
    assert.equal(harbor.waterKind, 1);
    assert.ok(Math.abs(harbor.label[0]) > 60);
});

test('a small port can reach a distant coast from a connected road without using isolated roads', () => {
    const g = new worker.RoadGraph();
    const market = g.addNode(0, 0), street = g.addNode(100, 0);
    g.pushEdge(market, street, 6, 1, false);
    g.pushEdge(g.addNode(490, 0), g.addNode(490, 50), 6, 1, false);
    const site = { half: 1300, cell: 25, bil: (field, x) => 500 - x };
    const approaches = worker.portLandingCandidates(site, g, market, [0, 0], 420);
    assert.ok(approaches.length);
    assert.ok(approaches.every(p => p.nd === street));
    assert.ok(approaches.some(p => -Math.cos(p.angle) > 0.99));
    assert.equal(worker.portLandingCandidates(site, g, market, [0, 0], 300).length, 0);
});

test('a harbor road can reach the nearby shore without using an outlying highway junction', () => {
    const g = new worker.RoadGraph();
    const market = g.addNode(0, 0), town = g.addNode(25, 0), remote = g.addNode(1800, 710);
    g.pushEdge(market, town, 5, 1, false);
    g.pushEdge(town, remote, 6, 0, false);
    const site = { half: 2600, cell: 25, bil: (field, x, y) => 730 - y };
    const candidates = worker.portLandingCandidates(site, g, market, [0, 0], 800);
    assert.ok(candidates.some(p => p.nd === town));
    assert.ok(candidates.every(p => p.nd !== remote));
});
