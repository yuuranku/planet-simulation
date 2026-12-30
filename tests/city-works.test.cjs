'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const context = vm.createContext({ cityProjectionGLSL: '', cityWaterGLSL: '', cityTurfGLSL: '' });
// Preserve page order. Work layout helpers are registered after the mesh code.
for (const file of [
    'app/terrain-architecture', 'app/terrain-settlements',
    'app/city-fields',
    'app/city-wonder-structures',
    'app/city-masonry',
    'app/city-ruins',
    'app/city-wonders',
    'app/city-works',
    'town/prefab-kit',
    'town/civic-prefabs',
    'town/work-grounds'
]) {
    const filename = path.join(__dirname, '../site/engine', file + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const model = vm.runInContext('CityWorks', context);
function build(proto, siteGeo, now = 'active') {
    const sk = {
        params: { architectureSeed: 725, tradition: 'east' },
        sitePlan: { cx: 7, cy: 4 },
        half: 900,
        terrainImage: { w: 512 },
        siteGeo,
        shoreLines: [{ d: 0, pts: [-180, 0, -100, 3, 0, 0, 65, 5, 110, 7] }]
    };
    const mesh = model.build({ sk, wonderInput: { workSite: { proto, id: 'test', now } } });
    const { data } = mesh;
    assert.ok(data.length > 0 && data.length % 24 === 0 && data.every(Number.isFinite), proto + ' ' + now);
    assert.ok(mesh.right > mesh.left && mesh.bottom > mesh.top, proto);
    return mesh;
}
test('a city station uses the rotated civic lot, both rails and the surveyed bridge without a work site', () => {
    const frame = { x: 100, y: 42, angle: Math.PI / 2, w: 56, d: 22, entry: 33 };
    const block = { id: 0, wonderQuarter: 'rail-station', courtFrame: frame };
    const station = {
        ...frame, lot: 0, through: false, access: [78, 42, 67, 42],
        tracks: [[[100, 124], [100, 180], [117, 212]], [[100, -34], [100, -16]],
            ...[-1, 1].map(side => [[100, -16], [100 + 4.1 * side, 12], [100 + 4.1 * side, 82], [100, 124]])],
        bridges: [[100, 136, 100, 158]]
    };
    const Fields = vm.runInContext('CityFields', context);
    const gl = { createBuffer() {}, bindBuffer() {}, bufferData() {} };
    const plots = new Fields(gl, () => ({}), {
        blocks: [block], station, params: {}, landscape: {}, fields: { pts: [], off: [], tone: [] },
        furrows: [81, 95, 90, 95], hedges: [], roads: []
    });
    assert.equal(plots.clear(81, 95, 1), false, 'corner of rotated yard');
    assert.equal(plots.clear(70, 42, 1), false, 'station access');
    assert.equal(plots.clear(101, 142, 1), false, 'track bed');
    assert.equal(plots.clear(109, 142, 1), true, 'nearby field');
    for (const tradition of ['east', 'west', 'mideast', 'mediterranean', 'boreal', 'jiangnan']) {
        block.civicAssembly = context.TownCivicPrefabs.assemble(block, () => true, tradition, 42);
        const sk = { station, params: { tradition }, blocks: [block] };
        const { data } = model.build({ sk });
        assert.ok(data.every(Number.isFinite));
        const vertex = test => {
            for (let i = 0; i < data.length; i += 8)
                if (test(data[i], data[i + 1], data[i + 2])) return true;
            return false;
        };
        assert.ok(vertex((x, y, z) => x < 91 && Math.abs(y - 42) < 16 && z > 4), 'station building');
        assert.ok(vertex((x, y, z) => x > 110 && Math.abs(y - 42) < 40 && z > 3), 'freight shed');
        assert.ok(vertex((x, y, z) => Math.abs(x - 100) < 2 && y > 70 && z > 1), 'island platform');
        for (const side of [-1, 1])
            assert.ok(vertex((x, y, z) => Math.abs(x - 100 - side * 0.87) < 0.13 && y > 125 && z > 0.6), 'rail');
        assert.ok(vertex((x, y, z) => y > 130 && z < -4), 'bridge abutment');
        assert.ok(vertex((x, y, z) => y < -33 && z > 1.5), 'terminal buffer stop');
        assert.ok(model.build({ sk: { ...sk, station: { ...station, through: true } } }).data.length < data.length);
    }
});
test('dam follows the measured heading, both abutments and the breach in the river channel', () => {
    const dam = { x: 46, y: -110, heading: Math.PI / 2, riverW: 126, span: 180 };
    const active = build('work-dam', { dam });
    const breached = build('work-dam', { dam }, 'breach');
    assert.ok(active.left <= dam.x - 90 && active.right >= dam.x + 90);
    function upperCenter(mesh) {
        for (let i = 0; i < mesh.data.length; i += 8)
            if (Math.abs(mesh.data[i] - dam.x) < 10 && mesh.data[i + 2] > 12) return true;
        return false;
    }
    assert.equal(upperCenter(active), true);
    assert.equal(upperCenter(breached), false);
    const rotated = build('work-dam', { dam: { ...dam, heading: 0 } });
    assert.ok(Math.abs(active.right - active.left - (rotated.bottom - rotated.top)) < 1e-6);
    assert.ok(Math.abs(active.bottom - active.top - (rotated.right - rotated.left)) < 1e-6);
    assert.deepEqual(active.data, build('work-dam', { dam }).data);
});
test('contour shelves have separate flat levels and grading is idempotent', () => {
    const fields = [0, 1].map(level => {
        const x = level * 50;
        return {level, tone: level, bounds: [x, 0, x+42, 22], holes: [],
            pts: [x,0,x+42,0,x+42,22,x,22]};
    });
    const siteGeo = {fieldDistrict: {terrace:true, interval:8, origin:[-30,10], angle:0,
        fields, yards:[], channels:[], shafts:[], bunds:[], furrows:[]}};
    const {data} = build('work-terraces', siteGeo);
    const levels = new Set();
    for (let i=0; i<data.length; i+=8) if(data[i+6]===1e9 && data[i+2]===0) levels.add(data[i+7]);
    assert.equal(levels.size,2);
    assert.equal(Math.max(...levels)-Math.min(...levels),8);
    const grid = {half:100,rim:0,heights:new Float32Array(21*21).fill(20)};
    const input = {sk:{siteGeo}};
    model.grade(input,grid);
    const before = grid.heights.slice();
    assert.ok(before[220]<6 && before[0]===20);
    model.grade(input,grid);
    assert.deepEqual(grid.heights,before);
});
test('canals and tunnels have below-grade inverts, and the plank road has braces and rails', () => {
    const district = {fields:[], yards:[], shafts:[[0,0],[120,0]], channels:[], origin:[0,0], angle:0};
    const {data} = build('work-qanat', {fieldDistrict:district});
    for(const x of [20,65,106]){
        assert.ok(data.some((u,i)=>i%8===0 && Math.abs(u-x)<5 && Math.abs(data[i+1])<2 && data[i+2]<-4));
    }
    const tunnel = build('work-tunnel',{tunnel:{p1:[-130,0],p2:[130,0],width:20}});
    assert.ok(tunnel.data.some((v,i)=>i%8===2 && v < -12 && Math.abs(tunnel.data[i-2])<5));
    const deck=build('work-plank-road',{corridorPts:[-60,0,10,0,65,50]});
    for(const h of [-8,4.2,6.48])assert.ok(deck.data.some((v,i)=>i%8===2 && v===h));
});
test('surveyed works keep finite solid geometry in service and after abandonment', () => {
    const ridgePts = Float32Array.from({ length: 82 }, (_, i) =>
        i % 2 === 0 ? (i - 40) * 19 : Math.sin(i * 0.2) * 17
    );
    const survey = {
        causeway: { heading: 0.31, ends: [-158, 186] },
        bridge: { x: 40, y: 38, heading: 0.72, span: 173 },
        tunnel: { p1: [-106, 11], p2: [99, 37], width: 24 },
        lock: { x: 23, y: -9, width: 86, angle: 0.8, lockHalf: 78 },
        ridgePts,
        corridorPts: ridgePts,
        passPos: [15, 9],
        coast: { x: 0, y: 0, heading: 0, seaSide: -1 },
        landward: { x: 52, y: 97, heading: 0.2, paths: [[-180, 0, 0, 0, 38, 100]] }
    };
    for (const state of ['active', 'ruin']) {
        for (const id of [
            'causeway',
            'aqueduct',
            'breakwater',
            'imperial-road',
            'bridge',
            'tunnel',
            'grand-canal',
            'isthmus-canal',
            'great-wall',
            'beacon-line',
            'seawall',
            'levee',
            'plank-road',
            'coast-defense'
        ])
            build('work-' + id, survey, state);
        for (const id of ['irrigation', 'polder', 'marsh-drain', 'qanat', 'tuntian', 'terraces'])
            build(
                'work-' + id,
                {
                    fieldDistrict: {
                        origin: [4, 7],
                        angle: 0.22,
                        fields: [],
                        interval: 8,
                        furrows: [],
                        bunds: [],
                        channels: [{pts:[1,10,34,10],width:5},{pts:[34,10,48,22],width:5}],
                        tracks: [],
                        shafts: [
                            [7, -9],
                            [30, -12]
                        ],
                        terrace: id === 'terraces',
                        yards: [{ cx: 82, cy: 20, w: 64, d: 42, angle: 0.43, service: 'village-cluster' }]
                    }
                },
                state
            );
    }
});
