'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
for (const name of ['geom', 'graph', 'pass-layout', 'fort-courts', 'fortify']) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

function garrison(halfWidth) {
    const p = { wStreet: 6, wArterial: 10, wLane: 3, garrison: 1800 };
    const fort = {
        wallW: 7.5,
        poly: [-70, -halfWidth, 70, -halfWidth, 70, halfWidth, -70, halfWidth],
        gates: [{ x: -70, y: 0 }],
        inside: (x, y) => Math.abs(x) < 70 && Math.abs(y) < halfWidth
    };
    const g = new town.RoadGraph();
    const [outer, gate, first, last] = [-90, -70, -54, 54].map((x) => g.addNode(x, 0));
    g.link(outer, gate, 10, 0, false);
    g.link(gate, first, 10, 0, false);
    g.link(first, last, 10, 0, false);
    return { fort, g, p, last };
}

test('窄关在已有主街两侧排营房，保留门外引道、桥宽和道路连接', () => {
    const { fort, g, p, last } = garrison(16);
    g.link(last, g.addNode(61, 0), 8, 0, true);
    const narrowPass = town.fitPassLanes(fort, g, p);
    assert.equal(narrowPass, true);
    assert.equal(g.degree(last), 2);
    assert.deepEqual(Array.from(g.ew), [10, 6, 6, 8]);
    const plots = [];
    const clear = (q) => q.every((v, i) => Math.abs(v) <= (i % 2 ? 16 - 5.15 : 70 - 5.15));
    const insert = (q, role) => plots.push({ q, role });
    town.TownFortCourts.frontage({ fort, g, p, narrowPass, clear, insert });
    assert.equal(plots.filter((b) => b.role === 'yamen').length, 1);
    for (const side of [-1, 1]) {
        assert.ok(plots.some((b) => b.role === 'barracks' && b.q[1] * side > 0));
    }
    for (const { q } of plots) assert.ok(Math.abs(q[1]) >= 4);
});

test('开阔关城仍保留宽街', () => {
    const { fort, g, p } = garrison(70);
    assert.equal(town.fitPassLanes(fort, g, p), false);
    assert.deepEqual(Array.from(g.ew), [10, 10, 10]);
});

function ridgeSite(height, slope) {
    return {
        half: 1600,
        groundAt: height,
        slopeAt: slope,
        segDry: () => true,
        wet: () => false,
        polyDry: () => true
    };
}

test('翼墙不能因途中经过低丘就继续伸到平地，遇水也不能跨过去找山', () => {
    const plateau = ridgeSite(
        (x) => 8 * Math.exp(-(((x - 90) / 48) ** 2)),
        () => 0.1
    );
    assert.equal(town.ridgeWing(plateau, 0, 0, 0, 420, 6), null);
    const hill = ridgeSite(
        (x) => x * 0.43,
        () => 0.43
    );
    hill.segDry = (x, y, nx) => nx < 46;
    assert.equal(town.ridgeWing(hill, 0, 0, 0, 420, 6), null);
    hill.segDry = () => true;
    hill.fine = { cd: [] };
    hill.fbil = (cd, x) => Math.abs(x - 39);
    assert.equal(town.ridgeWing(hill, 0, 0, 0, 420, 6), null);
});

test('翼墙接至坡肩即收束，不越过山脊再下坡', () => {
    const hill = ridgeSite(
        (x) => 60 - Math.abs(x - 150) * 0.4,
        () => 0.4
    );
    const wall = town.ridgeWing(hill, 0, 0, 0, 420, 6);
    assert.ok(wall && wall.at(-2) >= 115 && wall.at(-2) <= 155);
    assert.ok(hill.groundAt(wall.at(-2)) - hill.groundAt(0) > 40);
    for (let i = 2; i < wall.length; i += 2) assert.ok(wall[i] > wall[i - 2]);
});

test('两侧宽窄不一的山口仍由两门控制通道，平地路关不外接翼墙', () => {
    const site = ridgeSite(
        (x, y) => Math.max(0, y - 29, -y - 115) * 0.6,
        (x, y) => (y > 29 || y < -115 ? 0.6 : 0)
    );
    const axis = { x: 0, y: 0, ux: 1, uy: 0, points: [-700, 0, 700, 0] };
    const p = { builtArea: 16000, wStreet: 5, wArterial: 7, capacity: 800 };
    for (const routeGate of [false, true]) {
        site.input = { city: { fort: { siteType: routeGate ? 'route-gate' : 'mountain-pass' } } };
        const plan = town.fitPass(site, axis, { ...p, routeGate, maxSlope: 0.24 }, 6);
        assert.equal(plan.gates.length, 2);
        assert.ok(plan.gates[0].x < 0 && plan.gates[1].x > 0);
        assert.equal(plan.wings.length, routeGate ? 0 : 2);
        for (const gate of plan.gates) assert.equal(gate.y, 0);
    }
});
