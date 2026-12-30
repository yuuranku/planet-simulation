'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({ bridgeAvoidsOpenWater: () => true });
for (const name of ['geom', 'graph', 'creek-roads']) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

test('河港种子 141：从路口沿旧路走到半途，后接支路时只拆分一次', () => {
    const g = new town.RoadGraph(1.5);
    const bend = g.addNode(-341.40625, 1038.59375);
    const far = g.addNode(-549.84375, 830.15625);
    g.link(g.addNode(-185.078125, 1200.3125), bend, 5.93, 0, false);
    g.link(bend, far, 5.93, 0, false);
    const from = g.addNode(-323.4375, 1056.5625);
    const fork = g.addSegment(from, -539.0625, 840.9375, 5.04, 0);
    assert.equal(g.edgeBetween(bend, far), -1);
    assert.equal(g.ew[g.edgeBetween(bend, fork)], 5.93);
    assert.equal(g.ew[g.edgeBetween(fork, far)], 5.93);
    const side = g.addNode(-388.17952359572735, 979.5873951325609);
    const node = g.addSegment(side, -389.93548387096774, 990.0645161290323, 4, 1);
    assert.equal(g.degree(node), 3);
    assert.equal(g.edgeBetween(bend, fork), -1);
    assert.equal(g.alive.filter(Boolean).length, 6);
});

test('与原路成小角度分岔时不拖动已有道路', () => {
    const g = new town.RoadGraph();
    const start = g.addNode(0, 0);
    const end = g.addSegment(start, 120, 0, 6, 0);
    const fork = g.addSegment(start, 50, 0.015, 4, 1);
    assert.ok(g.edgeBetween(start, end) >= 0);
    assert.equal(g.degree(fork), 1);
});

test('宽溪两条支路在桥头汇合，不折返穿过另一条支路', () => {
    const g = new town.RoadGraph();
    const center = g.addNode(0, 0);
    const edge = g.link(center, g.addNode(0, -60), 6, 1, false);
    g.link(center, g.addNode(40, 80), 6, 1, false);
    g.link(center, g.addNode(1.2, 80), 6, 1, false);
    const creek = { at: (d) => [d, 0] };
    const site = { fine: {}, fbil: (_, x, y) => Math.abs(y) - 12 };
    town.arrangeCrossing(g, site, creek, [{ edge, distance: 0, angle: 1 }], 50, () => true);
    const junction = g.nearestNode(0, 21, 0.01);
    assert.equal(g.degree(junction), 3);
    assert.equal(g.ebridge.filter(Boolean).length, 1);
    const segment = (e) => [g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]];
    for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e]) continue;
        for (let f = 0; f < e; f++) {
            if (g.alive[f]) assert.equal(town.segX(...segment(e), ...segment(f), -1e-6), null);
        }
    }
});
