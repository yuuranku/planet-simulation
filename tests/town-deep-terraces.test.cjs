'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
for (const name of [
    'contract',
    'archipelago-shelf',
    'geom',
    'rng',
    'graph',
    'river-frontage',
    'landform',
    'detail',
    'validate',
    'rural',
    'capital-estate',
    'institution-kit',
    'deep-terraces',
    'reef-lanes',
    'valley-housing',
    'skeleton'
]) {
    const filename = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), town, { filename });
}

function terrain(cave = false, groundAt = () => -30) {
    return {
        groundAt,
        cell: 10,
        n: 73,
        X: (i) => (i - 36) * 10,
        Y: (j) => (j - 36) * 10,
        wet: () => false,
        segDry: () => true,
        fine: { deep: { cave, sealed: false, ridge: 92, glow: 153, cs: 1, sn: 0 } },
        fbil: (value) => value
    };
}
function district(seed = 41, site = terrain()) {
    const bed = town.erodeRockBed(site, seed, 0, 0, 0.35, 41, 19);
    const poly = town.insetEdges(bed.ring, Array(bed.ring.length / 2).fill(-9)).inner;
    const roads = [];
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2)
        roads.push({ pts: [poly[j], poly[j + 1], poly[i], poly[i + 1]], w: 4 });
    return { site, bed, city: { blocks: [], roads } };
}
function build({ site, bed, city }) {
    city.totals = town.planDeepTerraces(site, [bed], city.blocks, city.roads);
    return city.blocks.at(-1).terrace;
}

function checkRoutes({ links, homes, rocks }, { site, city }) {
    // Match exact shared landings, including their level. A projected crossing is not a junction.
    const key = ({ x, y, z }) => [x, y, z].join(',');
    const graph = new Map();
    const reached = new Set();
    for (const { a, b, kind, width, entry } of links) {
        assert.ok(width > 0 && Math.hypot(a.x - b.x, a.y - b.y) > 0);
        if (kind === 'walk') assert.equal(a.z, b.z);
        for (const [p, q] of [
            [a, b],
            [b, a]
        ]) {
            if (!graph.has(key(p))) graph.set(key(p), []);
            graph.get(key(p)).push(key(q));
        }
        if (!entry) continue;
        assert.equal(a.z, site.groundAt(a.x, a.y));
        assert.ok(city.roads.some(({ pts, bridge }) => !bridge && town.distPtSeg(a.x, a.y, ...pts) < 1e-6));
        reached.add(key(a));
    }
    assert.ok(reached.size > 0, '必须有落到街道的入口');
    for (const node of reached) for (const next of graph.get(node)) reached.add(next);
    assert.equal(reached.size, graph.size, '存在从街道不可达的桥头或平台');

    const caps = rocks.map(({ rings }) => {
        const top = rings.at(-1);
        const poly = top.flatMap(({ x, y }) => [x, y]);
        assert.ok(town.area(poly) > 0 && top.every((p) => Number.isFinite(p.z)));
        return { poly, z: top[0].z };
    });

    for (const { x, y, z, angle, depth } of homes) {
        assert.ok(
            caps.some((cap) => cap.z <= z && z - cap.z < 1 && town.pointInPoly(x, y, cap.poly)),
            '住宅悬空'
        );
        const doorX = x - (Math.sin(angle) * depth) / 2;
        const doorY = y + (Math.cos(angle) * depth) / 2;
        assert.ok(
            links.some(
                ({ a, b, width, kind }) =>
                    kind === 'walk' && a.z === z && town.distPtSeg(doorX, doorY, a.x, a.y, b.x, b.y) <= width / 2
            ),
            '门口没有接入同层栈道'
        );
    }
}

test('岩脊按地形和种子预先生成，街道只改变可达的住宅', () => {
    const site = terrain();
    const field = (seed) =>
        town.reserveRockBeds(
            site,
            seed,
            [0, 0],
            330,
            () => 1,
            () => Infinity
        );
    const beds = field(71);
    assert.ok(beds.length > 1);
    assert.ok(beds.some(({ bounds: [l, t, r, b] }) => Math.hypot(r - l, b - t) > 240));
    assert.deepEqual(field(71), beds);
    assert.notDeepEqual(field(72)[0].ring, beds[0].ring);
    const sample = district(),
        isolated = district();
    isolated.city.roads = [];
    const live = build(sample),
        bare = build(isolated);
    assert.ok(live.homes.length > 2);
    assert.equal(bare.homes.length, 0);
    assert.equal(bare.links.length, 0);
    assert.deepEqual(bare.rocks, live.rocks);
    assert.deepEqual(isolated.bed.ring, sample.bed.ring);
    assert.deepEqual(build(district()), live);
    assert.notDeepEqual(build(district(68)).homes, live.homes);
});
test('礁台与洞壁可从多个方向错层居住，每户门前的栈道连通真实道路', () => {
    for (const cave of [false, true]) {
        let directions = 0,
            bridges = 0,
            homes = 0;
        for (let i = 0; i < 24; i++) {
            const sample = district(
                i,
                terrain(cave, (x, y) => 13 + x * 0.03 + y * 0.045)
            );
            const ward = build(sample);
            assert.equal(ward.cave, cave);
            checkRoutes(ward, sample);
            const n = new Set(ward.homes.map((h) => Math.floor((h.angle * 4) / Math.PI))).size;
            if (n >= 4 && new Set(ward.homes.map((h) => h.z)).size >= 4) directions++;
            bridges += sample.city.totals.bridges;
            homes += sample.city.totals.homes;
            assert.equal(sample.city.totals.homes, ward.homes.length);
            assert.ok(ward.homes.every((h) => town.pointInPoly(h.x, h.y, sample.bed.ring)));
            for (const rock of ward.rocks)
                for (const { x, y } of rock.rings.flat()) assert.ok(town.pointInPoly(x, y, sample.bed.ring));
        }
        assert.ok(directions >= 12);
        assert.ok(bridges > 0 && homes > 100);
    }
});
test('水面、城墙和城外不划为岩居地，高架路不充当地面入口', () => {
    const site = terrain();
    const field = (urban, wall) =>
        town.reserveRockBeds(
            site,
            91,
            [0, 0],
            271,
            () => urban,
            () => wall
        );
    assert.equal(field(0, Infinity).length, 0);
    assert.equal(field(1, 0).length, 0);
    site.wet = () => true;
    assert.equal(field(1, Infinity).length, 0);
    const overhead = district();
    for (const road of overhead.city.roads) road.bridge = true;
    const flooded = district();
    flooded.site.segDry = () => false;
    for (const sample of [overhead, flooded]) {
        assert.equal(build(sample).homes.length, 0);
        assert.deepEqual({ ...sample.city.totals }, { wards: 0, homes: 0, bridges: 0 });
    }
});
test('密闭海城按实际岩体和住宅高度封顶，留足最大起伏净空', () => {
    const sample = district();
    const deep = sample.site.fine.deep;
    deep.sealed = true;
    deep.shells = [{ x: 0, y: 0 }];
    const ward = build(sample);
    assert.ok(ward.sealed && ward.homes.length);
    const [room] = town.cityBubbles(deep, sample.city.blocks, sample.city.roads, []);
    for (const h of ward.homes) {
        const span = Math.hypot(h.width, h.depth) / 2;
        const d = Math.hypot(room.x - h.x, room.y - h.y) + span;
        assert.ok(0.56 * Math.sqrt(room.r ** 2 - d ** 2) > 2 * (h.z - sample.site.groundAt(h.x, h.y)) + 18);
    }
});

test('对街栈道直接复用两端平台，净空或坡度不足时保留各自的楼梯', () => {
    function crossing({ height = 0, rightZ = 13, obstructed = false } = {}) {
        const left = { x: -12, y: 0, z: 11 };
        const right = { x: 12, y: 0, z: rightZ };
        function gallery(p, direction) {
            return {
                bbox: direction < 0 ? [-26, -10, -9, 5] : [9, -10, 26, 5],
                terrace: {
                    links: [
                        { a: p, b: { ...p, x: p.x + direction * 10 }, kind: 'walk', width: 3 },
                        { a: p, b: { ...p, y: -8, z: 0 }, kind: 'stair', width: 2.8 }
                    ],
                    homes: [],
                    rocks: []
                }
            };
        }
        const blocks = [gallery(left, -1), gallery(right, 1)];
        if (obstructed) blocks.push({ bbox: [1, -3, 7, 4], poly: [1, -3, 7, -3, 7, 4, 1, 4] });
        const roads = new town.Grid(60);
        roads.insertBox({ pts: [0, -20, 0, 20], w: 6 }, 0, -20, 0, 20);
        const count = town.bridgeGalleries({ groundAt: () => height }, blocks, roads);
        const spans = blocks.flatMap((b) => b.terrace?.links || []).filter((l) => l.kind === 'bridge');
        assert.equal(count, spans.length);
        if (count) {
            assert.equal(spans[0].a, right);
            assert.equal(spans[0].b, left);
        }
        return count;
    }
    assert.equal(crossing(), 1);
    assert.equal(crossing({ height: 8 }), 0);
    assert.equal(crossing({ rightZ: 21 }), 0);
    assert.equal(crossing({ obstructed: true }), 0);
});

test('先绕岩接街，再填谷地，栈道仍能到达住宅', () => {
    const { site, bed } = district();
    site.slopeAt = () => 0;
    site.polyDry = () => true;
    const g = new town.RoadGraph(1.5);
    const [west, north, east] = bed.bounds;
    const market = g.addNode(west - 60, north - 25);
    g.addSegment(market, east + 60, north - 25, 6, 0);
    g.roadClear = (x, y, u, v, r) => town.wonderClear([bed], x, y, u, v, r);
    town.joinRockLanes(g, [bed], 3.8, market, g.roadClear);
    const reached = new Set([market]);
    for (const node of reached) for (const e of g.adj[node]) if (g.alive[e]) reached.add(g.other(e, node));
    const roads = [];
    for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e]) continue;
        const a = g.ea[e],
            b = g.eb[e];
        assert.ok(reached.has(a) && reached.has(b));
        const pts = [g.x[a], g.y[a], g.x[b], g.y[b]];
        assert.ok(town.distPolySeg(bed.ring, ...pts) >= g.ew[e] / 2);
        roads.push({ pts, w: g.ew[e] });
    }
    assert.ok(roads.length > 1);
    const blocks = [];
    town.fillDeepValleys(
        site,
        g,
        blocks,
        [bed],
        91,
        () => 1,
        (poly) => !town.precinctOverlap([bed], poly)
    );
    assert.ok(blocks.length);
    const totals = town.planDeepTerraces(site, [bed], blocks, roads);
    assert.ok(totals.homes);
    checkRoutes(blocks.at(-1).terrace, { site, city: { roads } });
});

test('岩带实体连成一体，在河道两侧的狭长城域里均有延伸', () => {
    for (const cave of [true, false]) {
        const site = terrain(cave);
        site.n = 153;
        site.X = site.Y = (i) => (i - 76) * 10;
        site.wet = (x, y, pad) => Math.abs(y) < 24 + pad;
        site.segDry = (x, y, u, v, pad) => y * v > 0 && Math.min(Math.abs(y), Math.abs(v)) > 24 + pad;
        const beds = town.reserveRockBeds(
            site,
            72,
            [40, -410],
            365,
            (x, y) => (Math.abs(x) < 275 && Math.abs(y) < 705 ? 1 : 0),
            () => Infinity
        );
        for (const side of [-1, 1]) {
            assert.ok(
                beds.some(({ bounds: [l, t, r, b] }) => (side * (t + b)) / 2 > 230 && Math.hypot(r - l, b - t) > 200)
            );
        }
        for (const bed of beds) {
            const rings = bed.rocks
                .slice(0, bed.rocks.length - bed.ledges.length)
                .map((rock) => rock.rings[0].flatMap((p) => [p.x, p.y]));
            const connected = new Set([0]);
            for (const i of connected)
                for (let j = 0; j < rings.length; j++) {
                    if (!connected.has(j) && town.polysOverlap(rings[i], rings[j])) connected.add(j);
                }
            assert.equal(connected.size, rings.length, '同一岩带中的脊礁必须实际相接');
            for (const rock of bed.rocks)
                for (const { x, y } of rock.rings.flat()) {
                    assert.ok(town.pointInPoly(x, y, bed.ring));
                    assert.ok(!site.wet(x, y, 0));
                }
        }
    }
});
test('岩居验坡检查对应的承台，错层或缺失承台不能算平地', () => {
    const sample = district();
    const ward = build(sample);
    assert.ok(ward.homes.length);
    assert.equal(town.terraceSlope(ward, 0), 0);
    ward.homes[0].z += 30;
    assert.equal(town.terraceSlope(ward, 0), Infinity);
});
test('谷地房屋分组面向低处，入户小径和转向后的房屋留在自家地块', () => {
    const lots = [0, 10, 20].map((ox) => ({
        kind: 0,
        ox,
        oy: 0,
        ux: 1,
        uy: 0,
        vx: 0,
        vy: 1,
        fw: 10,
        poly: [ox, 0, ox + 10, 0, ox + 10, 16, ox, 16]
    }));
    for (const grade of [-0.1, 0, 0.1]) {
        town.groupValleyFronts(
            terrain(true, (x) => grade * x),
            lots
        );
        assert.equal(Math.sign(15 - lots[0].valleyEntry), Math.sign(grade));
        const angles = lots.map((lot) => {
            const house = town.valleyDwelling(lot, lot.valleyEntry, 8, 16, (q) => town.withinLot(lot.poly, q));
            assert.ok(house);
            const { roof, lane } = house;
            assert.ok(town.distPolySeg(roof, ...lane) >= lane[4] / 2);
            return Math.atan2(roof[3] - roof[1], roof[2] - roof[0]);
        });
        assert.ok(angles[0] > angles[2]);
    }
});
