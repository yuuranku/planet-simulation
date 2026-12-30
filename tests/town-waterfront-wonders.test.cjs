'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
town.self = town;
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
    'app/landmark-parts',
    'app/landmark-underways',
    'app/landmark-districts',
    'town/skeleton',
    'town/capital-estate'
]) {
    const filename = path.join(__dirname, '../site/engine', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), town, { filename });
}
const designs = town.DataWonders.PROTOS.filter((d) => d.waterfront);

// Rotate a coast, the town road, and the inland market together. The same
// survey also describes a river if its opposite bank is within the map.
function siteFor(
    design,
    heading,
    { water = 1, width = Infinity, shoal, slope = 0.01, deadEnd = false, wall = false, quayStreet = false } = {}
) {
    const u = Math.cos(heading),
        v = Math.sin(heading);
    const road = new town.RoadGraph();
    const position = (x, y) => [x * u - y * v, x * v + y * u];
    const along = (x, y) => y * u - x * v;
    const distance = (x, y) => {
        const across = along(x, y);
        return Math.max(-across, across - width, shoal ? shoal(x * u + y * v, across) : -Infinity);
    };
    const site = {
        half: 650,
        cell: 20,
        fine: {
            nf: 131,
            cf: 10,
            wd: Float32Array.from({ length: 131 * 131 }, (_, i) =>
                distance((i % 131) * 10 - 650, Math.floor(i / 131) * 10 - 650)
            )
        },
        fbil: (_, x, y) => distance(x, y),
        polyDry: (ring, pad) => ring.every((x, i) => i % 2 === 1 || distance(x, ring[i + 1]) >= pad),
        wet: (x, y, margin = 0) => distance(x, y) <= margin,
        waterKindAt: (x, y) => (distance(x, y) <= 0 ? water : 0),
        slopeAt: () => slope,
        snowAt: () => false,
        segDry: (ax, ay, bx, by) => Math.min(distance(ax, ay), distance(bx, by)) > 0
    };
    const extent = quayStreet ? 650 : 172;
    const start = road.addNode(...position(-extent, -62));
    road.addSegment(start, ...position(extent, -62), 7, 0);
    if (quayStreet) road.addSegment(road.addNode(...position(-650, -10)), ...position(650, -10), 7, 1);
    const marketNode = deadEnd ? road.addNode(...position(-98, -251)) : start;
    const wonder = { id: 'w_1', base: design.base, proto: design.id, prestige: 81, size: { w: 112, d: 116 } };
    const city = { wonders: [wonder], population: 27500 };
    const c = {
        marketNode,
        input: { city },
        site,
        M: position(0, -98),
        CP: { wallW: 0 },
        builtR: 245,
        p: { wStreet: 6, maxSlope: 0.35, builtArea: 120000 },
        axisAng: heading
    };
    const lots = town.reserveWonderPrecincts(c, road, null, wall ? { crosses: () => true } : null, null);
    return { lots, road, site, marketNode };
}

test('盐田只取海岸，风磨也能沿河，旋转后场地仍在陆侧且正门通向市场', () => {
    for (const id of ['harbor-salt', 'monument-mills']) {
        const design = town.DataWonders.PROTO_BY_ID[id];
        for (const angle of [0, 0.84, Math.PI, -1.4])
            for (const water of [1, 3]) {
                const { lots, road, site, marketNode } = siteFor(design, angle, { water });
                if (water === 3 && id === 'harbor-salt') {
                    assert.equal(lots.length, 0);
                    continue;
                }
                assert.equal(lots.length, 1, id);
                const [lot] = lots,
                    [nx, ny] = lot.front;
                assert.ok(site.polyDry(lot.ring, 1));
                assert.equal(site.waterKindAt(lot.x - nx * (lot.bd / 2 + 6), lot.y - ny * (lot.bd / 2 + 6)), water);
                if (id === 'harbor-salt') {
                    const { length, width } = lot.intake;
                    assert.ok(length > 0 && width > 0);
                    const reach = lot.bd / 2 + length;
                    assert.ok(!site.wet(lot.x - nx * reach, lot.y - ny * reach));
                    assert.ok(site.wet(lot.x - nx * (reach + 0.75), lot.y - ny * (reach + 0.75)));
                } else assert.equal(lot.intake, undefined);
                assert.ok(nx * Math.sin(angle) - ny * Math.cos(angle) > 0.99);
                assert.ok(town.connectedNodes(road, marketNode).has(road.nearestNode(...lot.portal, 0.1)));
            }
        for (const condition of [{ water: 2 }, { water: 4 }, { slope: 0.62 }, { wall: true }, { deadEnd: true }])
            assert.equal(siteFor(design, 0.61, condition).lots.length, 0, id + JSON.stringify(condition));
        const [behindStreet] = siteFor(design, 0, { quayStreet: true }).lots;
        assert.ok(behindStreet && behindStreet.y + behindStreet.bd / 2 < -13.5, id);
        assert.ok(behindStreet.y - behindStreet.bd / 2 > -58.5);
        if (id === 'harbor-salt') assert.ok(behindStreet.intake.length > 13.5 && behindStreet.intake.length <= 17);
    }
});

test('岸坡增强沿旋转港区退开，保留实测起伏、水面和远处原有的山坡', () => {
    for (const id of ['harbor-salt', 'monument-mills', 'market-barges']) {
        const { site, lots } = siteFor(town.DataWonders.PROTO_BY_ID[id], 0.71);
        const [q] = lots;
        assert.equal(q.mode, 'harbor');
        const { nf, cf, wd } = site.fine;
        const dem = Float32Array.from(wd, (d) => (d > 0 ? 1 + d / 40 : -3));
        const kind = Uint8Array.from(wd, (d) => Number(d <= 0));
        const far = new Float32Array(wd.length).fill(1000);
        const ordinary = { ...site.fine, dem, kind, rd: far, cd: far, lakeDistance: null };
        const port = { ...ordinary };
        const args = [town.townHills(718, 0.2, 0, 0, 160), 718, 0, 0, 160, []];
        town.raiseTownBanks(ordinary, ...args);
        town.raiseTownBanks(port, ...args, lots);
        let protectedCells = 0,
            transition = 0;
        const a = Math.cos(q.angle),
            b = Math.sin(q.angle);
        for (let k = 0; k < wd.length; k++) {
            const u = (k % nf) * cf - site.half - q.x,
                v = Math.floor(k / nf) * cf - site.half - q.y;
            // The floating market is mostly water. Include the dry approach to its quay.
            const gap = Math.hypot(
                Math.max(0, Math.abs(a * u + b * v) - q.bw / 2),
                Math.max(0, Math.abs(a * v - b * u) - q.bd / 2)
            );
            if (gap <= 2 * cf || kind[k]) assert.equal(port.dem[k], dem[k]);
            if (gap <= 2 * cf && ordinary.dem[k] > dem[k]) protectedCells++;
            if (port.dem[k] > dem[k] && port.dem[k] < ordinary.dem[k]) transition++;
            if (Math.hypot(u, v) > 320) assert.equal(port.dem[k], ordinary.dem[k]);
        }
        assert.ok(protectedCells && transition, id);
    }
});

test('临水奇观正门接回市场，船台朝水，旋转城市后仍落在同一岸边', () => {
    assert.equal(designs.length, 7);
    for (const design of designs)
        for (const angle of [0, 0.84, Math.PI, -1.4]) {
            const { lots, road, site, marketNode } = siteFor(design, angle);
            assert.equal(lots.length, 1, design.id);
            const [lot] = lots;
            assert.equal(lot.mode, 'harbor');
            assert.ok(!site.wet(...lot.portal), design.id);
            assert.ok(
                town
                    .connectedNodes(road, marketNode)
                    .has(road.x.findIndex((x, i) => Math.hypot(x - lot.portal[0], road.y[i] - lot.portal[1]) < 0.05))
            );
            for (const t of [-0.36, 0, 0.36]) {
                const x = lot.x + lot.bw * t * Math.cos(lot.angle),
                    y = lot.y + lot.bw * t * Math.sin(lot.angle);
                assert.ok(site.wet(x, y), design.id);
                assert.ok(
                    site.wet(x - 0.39 * lot.bd * Math.sin(lot.angle), y + 0.39 * lot.bd * Math.cos(lot.angle)),
                    design.id
                );
            }
        }
});
test('岸线受限时缩短泊位，狭沟、陡崖、隔墙与无路地段不摆船坞', () => {
    const docks = designs.find((d) => d.id === 'harbor-slips');
    const market = designs.find((d) => d.id === 'market-barges');
    for (const condition of [
        { water: 2 },
        { water: 4 },
        { slope: 0.62 },
        { wall: true },
        { deadEnd: true },
        { width: 9 }
    ]) {
        assert.equal(siteFor(docks, 0.61, condition).lots.length, 0, JSON.stringify(condition));
    }
    const {
        lots: [floating]
    } = siteFor(market, 0.72, { water: 2, width: 58 });
    assert.ok(floating.bw < 80 && floating.bw >= 22);
});

test('灯舟长市在窄河沿岸停船，弯岸、浅洲和两侧栈桥外都留出连续航道', () => {
    const market = town.DataWonders.PROTO_BY_ID['market-barges'];
    const districts = vm.runInContext('LandmarkDistricts', town);
    const form = vm.runInContext("LandmarkPlan.seed(822507608, 'w_cb8fdd')", town);
    const cases = [
        ...[22, 33, 43, 60, 80, 100, 200].map((width) => ({ width })),
        { width: 110, shoal: (s, t) => t - 58 + 8 * Math.sin(s / 14) },
        { width: 180, shoal: (_, t) => Math.min(t - 42, 51 - t) }
    ];
    for (const angle of [0, 0.72, -1.84112])
        for (const survey of cases) {
            const {
                lots: [p],
                site
            } = siteFor(market, angle, { water: 3, ...survey });
            const label = '河宽 ' + survey.width + ' 角度 ' + angle;
            assert.ok(p, label);
            const c = Math.cos(p.angle),
                s = Math.sin(p.angle);
            const wet = (x, y) => site.wet(p.x + c * x - s * y, p.y + s * x + c * y);
            const lots = districts.plan(market.id, form, p.bw, p.bd, 40, 'east', () => true);
            const boats = lots.filter((q) => q.kind === 'barge');
            const piers = lots.filter((q) => q.kind === 'jetty');
            assert.equal(piers.length, 2);
            assert.ok(boats.length >= 4);
            if (survey.width === 200) assert.deepEqual([p.bw, p.bd], [112, 116]);
            if (survey.width === 22) {
                assert.ok(p.bw > 2 * p.bd);
                assert.equal(new Set(boats.map((q) => q.y)).size, 1);
            }
            for (const q of boats)
                for (const x of [-0.5, 0.5])
                    for (const y of [-0.5, 0.5]) assert.ok(wet(q.x + x * q.w, q.y + y * q.d), label + ' 船角');
            const tip = Math.max(...piers.map((q) => q.y + q.d / 2));
            const half = Math.max(...boats.map((q) => Math.abs(q.x) + q.w / 2));
            for (let i = -16; i <= 16; i++)
                for (let j = 0; j <= 12; j++) assert.ok(wet((half * i) / 16, tip + j), label + ' 航道');
        }
    assert.equal(siteFor(market, 0.72, { water: 3, width: 9 }).lots.length, 0);
});
