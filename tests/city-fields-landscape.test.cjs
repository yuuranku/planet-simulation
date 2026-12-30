'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ctx = vm.createContext({});
for (const name of ['city-fields', 'city-scenery']) {
    const filename = path.join(__dirname, '../site/engine/app', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const { CityFields, CityScenery } = vm.runInContext('({CityFields, CityScenery})', ctx);

test('田块保留当地气候色调，荒废、冰原和地下地块不套用成熟作物配色', () => {
    const local = ['#bccb7e', '#a4bd6e', '#cdd08c', '#9db56c', '#c9bf7e', 'rgb(163,189,108)', '#7f9450'];
    const city = { params: { fieldKind: 'paddy' }, landscape: { zone: 'monsoon' } };
    const wet = CityFields.palette(city, local);
    const dry = CityFields.palette({ ...city, landscape: { zone: 'desert' } }, local);
    assert.notEqual(wet[3], dry[3]);
    for (const color of [...wet, ...dry]) {
        const rgb = color.slice(4, -1).split(',').map(Number);
        assert.ok(Math.max(...rgb) - Math.min(...rgb) < 86, color);
    }
    for (const other of [
        { deep: { cave: true } },
        { deep: { cave: false } },
        { landscape: { zone: 'ice' } },
        { siteGeo: { fieldDistrict: { state: 'breach' } } }
    ])
        assert.equal(CityFields.palette({ ...city, ...other }, local), local);
});

test('顺着斜地块的长边排果树，首尾都留在田界以内', () => {
    const pts = new Float32Array([0, 0, 48, 36, 31.2, 58.4, -16.8, 22.4]);
    const rows = [];
    CityFields.orchard(pts, 0, pts.length, (x, y, u, v) => rows.push([x, y, u, v]));
    assert.ok(rows.length >= 3);
    for (const [x, y, u, v] of rows) {
        assert.ok(Math.abs(0.6 * (u - x) - 0.8 * (v - y)) < 0.001);
        for (const [a, b] of [
            [x, y],
            [u, v]
        ]) {
            const along = 0.8 * a + 0.6 * b;
            const across = 0.8 * b - 0.6 * a;
            assert.ok(along >= -0.001 && along <= 60.001 && across > 0 && across < 28);
        }
    }
});

test('树冠三档细节使用同一完整网格，远景每株最多四十二面', () => {
    for (const canopy of ['round', 'broad', 'needle', 'snowFir', 'palm', 'scrub', 'umbrella']) {
        const scenery = Object.create(CityScenery.prototype);
        const mesh = scenery.geometry('tree', canopy);
        const { treeOverview, treeMid } = scenery;
        const vertices = mesh.length / 7;
        assert.ok(mesh.every(Number.isFinite));
        assert.ok(treeOverview > 0 && treeOverview < treeMid && treeMid < vertices);
        assert.ok(treeOverview <= 42 * 3);
        for (const count of [treeOverview, treeMid, vertices]) assert.equal(count % 3, 0);
    }
});
