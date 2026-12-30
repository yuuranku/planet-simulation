'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function flatCapital() {
    const town = vm.createContext({});
    const file = path.join(__dirname, '../site/engine/town/fortify.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
    // 锁定干燥平地与量好的城址，保留实际门位搜索和墙楼布置。
    Object.assign(town, {
        creekWater: () => null,
        fitWallRect: () => ({ cx: 0, cy: 0, ux: 1, uy: 0, a: 200, b: 180 }),
        ringOrient: (points) => points,
        closeRing: (points) => points.concat(points.slice(0, 2)),
        LfLine: class {},
        trimBankCorners: () => null,
        clearGateApproach: () => true,
        splitWallAtWater: (fort) => (fort.hasMainWall = () => true),
        centroidOf: () => [0, 0]
    });
    const city = {
        CP: { kind: 'capital', grade: 3, gates: 'many', wall: 'rect', plan: 'axial', wallW: 8, towerSp: 85 },
        site: { rivers: [], cell: 5, wet: () => false, segDry: () => true, slopeAt: () => 0 },
        p: { axes: { culture: 'east' }, wArterial: 14, maxSlope: 1, builtArea: 144000 },
        input: { city: { population: 120000 } }
    };
    const fort = town.buildFort(city);
    return { town, city, fort };
}

test('三级都城东西两面各开三门，短墙段不额外挤入敌楼', () => {
    const { fort, town, city } = flatCapital();
    town.finishFort(city, fort, {});
    const gates = Array.from(fort.gates);
    for (const x of [-200, 200]) {
        const positions = gates
            .filter((g) => g.x === x)
            .map((g) => g.y)
            .sort((a, b) => a - b);
        assert.deepEqual(positions, [-90, 0, 90]);
        for (let i = 0; i < fort.towers.length; i += 5) {
            if (fort.towers[i] === x) assert.equal(Math.abs(fort.towers[i + 1]), 180);
        }
    }
});

test('方城四角保留角楼，门间敌楼均分墙段并避开通道', () => {
    const { fort, town, city } = flatCapital();
    fort.gates = fort.gates.filter((g) => !g.secondary);
    town.finishFort(city, fort, {});
    const towers = [];
    for (let i = 0; i < fort.towers.length; i += 5) towers.push(fort.towers.slice(i, i + 3));
    for (const y of [-180, 180]) {
        const row = towers.filter((t) => t[1] === y).sort((a, b) => a[0] - b[0]);
        assert.deepEqual(
            row.map((t) => t[0]),
            [-200, -100, 100, 200]
        );
        assert.equal(row[0][2], 10);
        assert.equal(row[3][2], 10);
    }
    for (const [x, y] of towers) assert.ok(fort.gates.every((g) => Math.hypot(g.x - x, g.y - y) >= 26));
});

test('内城敌楼落在分段节点时保留，接入外城墙处不叠楼', () => {
    const { fort, town, city } = flatCapital();
    fort.towers = [191, 0, 6, 1, 0];
    const inner = { runs: [[0, 0, 63.75, 0, 200, 0]], wW: 4 };
    town.finishInner(city, fort, inner, { ea: [] }, []);
    assert.deepEqual(
        fort.towers.filter((_, i) => i % 5 === 0),
        [191, 63.75]
    );
});
