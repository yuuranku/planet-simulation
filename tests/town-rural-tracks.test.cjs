'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
for (const name of ['geom', 'rural']) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

const plot = (x) => ({ pq: [x, -5, x + 10, -5, x + 10, 5, x, 5] });

test('村心在宅地内，进村小路从外侧止于第一处院界并保留原道路接点', () => {
    const track = [0, 0, 10, 0, 24, 0, 36, 0, 48, 0];
    const plots = [plot(-5), plot(18)];
    const path = town.hamletApproach(track, plots);
    assert.ok(path[0] > 29.3 && path[0] < 29.32);
    assert.deepEqual(Array.from(path.slice(2)), [36, 0, 48, 0]);
    assert.equal(track.length, 10);
});

test('折线两端都在院外也不能横穿庭院，空旷的村道保持原样', () => {
    const track = [0, 0, 0, 10, 30, 10, 40, 20];
    assert.equal(town.hamletApproach(track, [plot(10)]), track);
    const path = town.hamletApproach(track, [{ pq: [10, 5, 18, 5, 18, 16, 10, 16] }]);
    assert.ok(path[0] > 19.3 && path[0] < 19.32);
    assert.deepEqual(Array.from(path.slice(1)), [10, 30, 10, 40, 20]);
});

test('农庄和后来生成的小聚落不能让新路穿过邻居院落', () => {
    const occupied = town.plotOccupancy([]);
    assert.equal(occupied.clearsTrack(0, 0, 60, 0), true);
    occupied.add({ poly: plot(10).pq, bbox: [10, -5, 20, 5] });
    assert.equal(occupied.clearsTrack(0, 0, 60, 0), false);
    assert.equal(occupied.clearsTrack(0, 6, 60, 6), false);
    assert.equal(occupied.clearsTrack(0, 7, 60, 7), true);
});

test('后生成的农庄不能压住先建的田间路，路边也要留出半个路宽', () => {
    const home = plot(10).pq;
    assert.equal(town.farmClearOfTracks(home, [[0,0,40,0]], 0), false);
    assert.equal(town.farmClearOfTracks(home, [[0,6,40,6]], 0), false);
    assert.equal(town.farmClearOfTracks(home, [[0,7,40,7]], 0), true);
    assert.equal(town.farmClearOfTracks(home, [[0,7,40,7],[0,0,40,0]], 1), false);
});
