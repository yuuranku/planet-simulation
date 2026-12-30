'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({
    performance: { now: () => 0 },
    document: { getElementById: () => ({}) },
    requestAnimationFrame: (step) => step(600),
    TownView: { layoutBounds: () => ({ cx: 0, cy: 0, width: 2000, height: 1500 }) }
});
town.window = town.self = town;
for (const script of [
    'data/wonders',
    'town/rng',
    'town/geom',
    'town/archipelago-shelf',
    'town/landform',
    'town/river-crossings',
    'town/river-frontage',
    'town/seat-scale',
    'town/graph',
    'town/wharf-roads',
    'town/landmark-plan',
    'town/prefab-kit',
    'app/landmark-parts',
    'app/landmark-underways',
    'app/landmark-districts',
    'town/wonder-grounds',
    'town/skeleton',
    'town/capital-estate',
    'app/detail-inspector',
    'app/map-detail'
]) {
    const filename = path.join(__dirname, '../site/engine', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), town, { filename });
}

// The first port was clipped on the west side, the second on the south side.
// Keep both recorded footprints, even if a new survey would now pick another berth.
const surveys = [
    { id: 'w_57dd15', half: 2299, x: -2214.1497, y: 1410.7129, bw: 142.13, bd: 112.24, seed: 822507608 },
    { id: 'w_a54230', half: 4554, x: -1282.1978, y: 3947.573, bw: 214, bd: 147, seed: 194407881 }
];

function detailOf({ id, half, x, y, bw, bd }, terrain) {
    const proto = 'magic-whales';
    const item = { id, proto, base: town.DataWonders.PROTO_BY_ID[proto].base };
    const renderer = {
        sk: { half, wonderPrecincts: [{ wonderId: id, mode: 'harbor', x, y, bw, bd }] },
        wonderInput: { wonders: [item] },
        setRegion() {}
    };
    const map = {
        W: 1632,
        vw: 1042,
        vh: 872,
        dpr: 1,
        kmPerGrid: 20,
        view: { s: 20000 * 0.8 * Math.min(1042 / (bw * 1.8), 872 / (bd * 1.8)), x: 521, y: 436 },
        draw() {},
        drawDynamic() {},
        stopMotion() {},
        terrain3d: {
            openCity(_, bounds) {
                this.target = bounds;
            }
        }
    };
    const detail = Object.assign(Object.create(town.MapDetail.prototype), {
        map,
        site: { kind: 'city', id: 1 },
        selected: { kind: 'wonder', id, item },
        neighbours: [],
        entry: { base: 50, grid: [0, 0], phase: 0, returnView: terrain ? {} : null },
        async loadNeighbours() {}
    });
    detail.selectedLayer = detail;
    detail.inspector = Object.assign(Object.create(town.DetailInspector.prototype), { detail });
    detail.ready(renderer, { frame: { originX: 0, originY: 0, metresX: 16800, metresY: 20000, half } });
    detail.entry.start = -600;
    detail.regionReady({ half: 52000 });
    return detail;
}

for (const q of surveys) {
    test('鲸声引港台平面、三维都对准实际港址，种子 ' + q.seed, () => {
        const flat = detailOf(q, false),
            scene = detailOf(q, true);
        const check = ({ cx, cy }) => {
            assert.ok(Math.abs(cx - q.x) < 1e-6, 'x=' + cx);
            assert.ok(Math.abs(cy - q.y) < 1e-6, 'y=' + cy);
        };
        check(scene.map.terrain3d.target);
        flat.constrain();
        check(flat.camera);
        // Revisit from the city centre, where the projection pivot is no longer the selected port.
        flat.entry.pivotX = flat.entry.pivotY = 0;
        flat.camera.cx = flat.camera.cy = 0;
        flat.map.draw = () => flat.constrain();
        flat.focusLayer(flat, flat.inspector.bounds(flat));
        check(flat.camera);
        // A selected object without a real footprint must not relax the pan limit.
        flat.selected = { ...flat.selected, id: 'missing' };
        flat.constrain();
        assert.ok(Math.max(Math.abs(flat.camera.cx), Math.abs(flat.camera.cy)) <= q.half * 0.75);
        flat.selected = flat.site;
        flat.focusLayer(flat, { cx: q.x, cy: q.y, width: 200, height: 200 });
        assert.ok(Math.max(Math.abs(flat.camera.cx), Math.abs(flat.camera.cy)) <= q.half * 0.75);
    });
}

function port(proto, shore) {
    const road = new town.RoadGraph();
    const marketNode = road.addNode(-625, -165);
    road.addSegment(marketNode, shore === 'open' ? 400 : -534, -165, 7, 0);
    // A detached waterfront street occupies every point directly opposite
    // the market road. A clear section of coast lies farther down the bay.
    const quay = shore === 'quay' || shore === 'walled';
    if (quay) road.addSegment(road.addNode(-635, -7), -390, -7, 7, 1);
    const site = {
        half: 650,
        cell: 20,
        fine: {
            nf: 131,
            cf: 10,
            wd: Float32Array.from({ length: 131 * 131 }, (_, i) => 650 - Math.floor(i / 131) * 10)
        },
        fbil: (_, x, y) => -y,
        wet: (x, y, pad = 0) => y >= -pad,
        waterKindAt: (x, y) => Number(y >= 0),
        polyDry: (ring, pad) => ring.every((value, index) => !(index % 2) || value < -pad),
        segDry: (ax, ay, bx, by) => Math.max(ay, by) < 0,
        // A short street alone no longer limits which stretch of shore is reachable.
        slopeAt: (x) => (shore === 'edge' && x > -535 ? 0.7 : 0),
        snowAt: () => false
    };
    const wonder = { id: 'w1', proto, size: { w: 142, d: 112 } };
    const c = {
        marketNode,
        site,
        M: [-571, -165],
        CP: {},
        builtR: 245,
        axisAng: 0,
        input: { city: { population: 27500, wonders: [wonder] } },
        p: { wStreet: 6, maxSlope: 0.35, builtArea: 120000 }
    };
    const wall = shore === 'walled' ? { crosses: (x, y, u) => (x + 480) * (u + 480) <= 0 } : null;
    const [plot] = town.reserveWonderPrecincts(c, road, null, wall, null);
    if (wall) return plot;
    assert.ok(plot && town.connectedNodes(road, marketNode).has(road.nearestNode(...plot.portal, 0.1)));
    assert.equal(plot.bw, wonder.size.w);
    assert.equal(plot.bd, wonder.size.d);
    assert.ok(!site.wet(...plot.portal));
    assert.equal(site.wet(plot.x, plot.y), !!town.DataWonders.PROTO_BY_ID[proto].waterfront);
    if (quay) {
        assert.ok(road.alive[1]);
        assert.ok(town.distPolySeg(plot.ring, -635, -7, -390, -7) >= 3.5);
        assert.ok(plot.portal[0] > -390);
    }
    return site.half - Math.max(Math.abs(plot.x), Math.abs(plot.y));
}

test('三维从临水奇观返回宿主城，再点奇观时恢复港址近景', () => {
    const q = surveys[0];
    const detail = detailOf(q, true);
    const { map, selected } = detail;
    map.d = { wonders: [selected.item] };
    map.app = { nameOf: (_, name) => name };
    detail.inspector.panel = { hidden: true };
    town.ZoomSites = { resolve: () => detail.site };
    detail.camera = { ...map.terrain3d.target, s: 1 };
    map.terrain3d.scene = { focus: (bounds) => (map.terrain3d.target = bounds) };
    assert.ok(detail.inspect(detail.site));
    assert.deepEqual({ ...map.terrain3d.target }, town.TownView.layoutBounds());
    assert.ok(detail.inspect(selected));
    assert.equal(map.terrain3d.target.cx, q.x);
    assert.equal(map.terrain3d.target.cy, q.y);
});

test('相同规格优先选择有完整海岸视野的真实岸段，只有边缘可泊时保留合法港址', () => {
    for (const proto of ['magic-whales', 'harbor-salt', 'monument-mills']) {
        assert.ok(port(proto, 'open') >= Math.hypot(142, 112), proto);
    }
    assert.ok(port('magic-whales', 'edge') < 120);
});

test('过岭船道沿岸避开既有滨水街，接回市场的路不能穿墙', () => {
    assert.ok(port('harbor-haulway', 'quay') > 260);
    assert.equal(port('harbor-haulway', 'walled'), undefined);
});
