'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({ URL, performance, WebAssembly });
town.self = town;
town.location = { href: 'http://localhost/engine/town/town-worker.js' };
town.importScripts = (...files) => {
    for (const file of files) {
        const name = path.join(__dirname, '../site/engine/town', file.split('?')[0]);
        vm.runInContext(fs.readFileSync(name, 'utf8'), town);
    }
};
town.importScripts('town-worker.js');

function palace(width, depth, road) {
    const graph = new town.RoadGraph();
    if (road) graph.addSegment(graph.addNode(road[0], width / 2), road[1], width / 2, 12, 1);
    const polygon = [0, 0, depth, 0, depth, width, 0, width];
    const plan = town.planCapitalCourts(polygon, [1, 0], 0, false, 'east', 0, [depth, width / 2]);
    const state = {
        graph,
        params: { seed: 57, maxSlope: 0.4, axes: { culture: 'east', terrain: 'plain', material: 'stone' } },
        skeleton: { fort: { walls: plan.innerWalls, features: [{ kind: 'estatePaving', paths: plan.paving }] } },
        site: {
            landscape: {},
            input: { climate: { snowLineM: 3000 } },
            groundAt: () => 0,
            wet: () => false,
            polyDry: () => true,
            segDry: () => true,
            slopeAt: () => 0
        }
    };
    town.assembleInstitutions(state, plan.parts, [], { city: {} });
    const roofs = [];
    for (const part of plan.parts) {
        const { parts } = town.blockDetail(state, part);
        for (let i = 0; i < parts.length; i += 8) {
            const poly = Array.from(parts.subarray(i, i + 8));
            assert.ok(!plan.paving.some((lane) => town.polysOverlap(poly, lane)), '房屋不可压住宫道');
            roofs.push({ block: part.id, poly, center: town.centroid(poly) });
        }
    }
    return { roofs, blocks: plan.parts };
}

test('沿主轴的长街分开前庭、正殿、寝院和后苑，路两侧仍各有建筑，正殿唯一', () => {
    const { roofs, blocks } = palace(400, 375, [-10, 385]);
    const audience = blocks.flatMap((b) => b.assembly.roofs.filter((r) => r.use === 'audience'));
    assert.equal(audience.length, 1);
    for (const { poly } of roofs) assert.ok(town.distPolySeg(poly, -10, 200, 385, 200) >= 6.3);
    for (const part of blocks.slice(0, 4)) {
        const [left, , right] = part.bbox;
        const strip = roofs.filter(({ center: [x, y] }) => x > left && x < right && y > 100 && y < 300);
        for (const sign of [-1, 1]) {
            assert.ok(
                strip.some(({ center: [, y] }) => sign * (y - 200) > 0),
                part.estateUse || part.role
            );
        }
    }
});

test('街巷在院内终止时，配院的门仍需通到实际路段', () => {
    const { blocks } = palace(400, 375, [160, 195]);
    const extra = blocks.find((part) => part.estateUse === 'office' && part.bbox[1] > 100 && part.bbox[3] < 200);
    assert.ok(extra);
    const [x, y] = extra.estateEntry;
    assert.ok(x >= 160 && x <= 195);
    assert.ok(Math.abs(y - 193.7) < 0.01);
});

test('浅前庭保留正中仪道，值房与后苑廊亭分列两侧', () => {
    const { roofs, blocks } = palace(232, 205);
    const front = blocks.find((part) => part.estateUse === 'forecourt');
    const garden = blocks.find((part) => part.estateUse === 'garden');
    assert.equal(front.assembly.roofs.filter((roof) => roof.use === 'guardhouse').length, 2);
    assert.equal(garden.assembly.roofs.filter((roof) => roof.use === 'gallery').length, 2);
    const court = roofs.filter((roof) => roof.block === front.id);
    assert.ok(court.length >= 4);
    for (const { poly } of court) assert.ok(town.distPolySeg(poly, 0, 116, 205, 116) > 4);
    assert.ok(roofs.filter((roof) => roof.block === garden.id).length >= 3);
});
