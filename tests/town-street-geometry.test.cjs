'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
for (const name of ['geom', 'graph', 'skeleton']) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

test('街段沿地形逐步转向，两个垂直方向同样合适时不会突然拐折', () => {
    const incoming = 0.4;
    const turn = (offset) => town.streetHeading(incoming, incoming + offset, 1.15) - incoming;
    const slope = Math.PI / 6;
    assert.ok(turn(slope) > 0 && turn(slope) < slope);
    assert.ok(Math.abs(turn(slope + Math.PI / 2) - turn(slope)) < 1e-8);
    const diagonal = Math.PI / 4;
    assert.ok(Math.abs(turn(diagonal - 1e-4) - turn(diagonal + 1e-4)) < 0.01);
});

test('支路可接入普通丁字口，避免在连线两端形成锐角、五岔或过短街段', () => {
    const g = new town.RoadGraph();
    const a = g.addNode(0, 0);
    const b = g.addNode(40, 0);
    const branch = (from, x, y) => g.link(from, g.addNode(x, y), 4, 1, false);
    branch(b, 40, 30);
    branch(b, 40, -30);
    assert.ok(town.canMeetStreet(g, a, b));
    assert.equal(town.canMeetStreet(g, g.addNode(32, 0), b), false);
    const atStart = branch(a, 25, 6);
    assert.equal(town.canMeetStreet(g, a, b), false);
    g.removeEdge(atStart);
    const atEnd = branch(b, 12, 8);
    assert.equal(town.canMeetStreet(g, a, b), false);
    g.removeEdge(atEnd);
    branch(b, 55, 15);
    assert.ok(town.canMeetStreet(g, a, b));
    branch(b, 55, -15);
    assert.equal(town.canMeetStreet(g, a, b), false);
});

test('支路可接桥头，不能吸附在桥面中间或跳过中间街道', () => {
    const g = new town.RoadGraph();
    const a = g.addNode(0, 0);
    const b = g.addNode(40, 0);
    const bank = g.addNode(40, -30);
    g.link(b, g.addNode(40, 30), 4, 1, true);
    const bridge = g.link(b, bank, 4, 1, true);
    assert.equal(town.canMeetStreet(g, a, b), false);
    g.removeEdge(bridge);
    g.link(b, bank, 4, 1, false);
    assert.ok(town.canMeetStreet(g, a, b));
    g.link(g.addNode(20, -5), g.addNode(20, 5), 4, 1, false);
    assert.equal(town.canMeetStreet(g, a, b), false);
});
