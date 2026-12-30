'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const town = vm.createContext({});
for (const name of [
    'contract',
    'rng',
    'geom',
    'graph',
    'archipelago-shelf',
    'landform',
    'site',
    'shore-streets',
    'river-frontage',
    'building-traditions',
    'building-materials',
    'styles',
    'river-crossings',
    'wharf-roads',
    'detail',
    'bank-housing'
]) {
    const file = path.join(__dirname, '../site/engine/town', name + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), town, { filename: file });
}

// 用同一条弯岸检验河、海两种实测水面。河道中心线没有随格下河曲转弯。
function district(water) {
    const half = 200,
        cf = 2,
        nf = 201;
    const wd = new Float32Array(nf * nf),
        kind = new Uint8Array(wd.length);
    const coast = (y) => 10 * Math.sin(y / 39);
    for (let i = 0; i < wd.length; i++) {
        const x = (i % nf) * cf - half,
            y = Math.floor(i / nf) * cf - half;
        const left = coast(y) - x;
        wd[i] = water === 1 ? left : Math.max(left, -left - 38);
        if (wd[i] < 0) kind[i] = water;
    }
    const site = Object.assign(Object.create(town.Site.prototype), {
        input: { city: { population: 8400 } },
        half,
        fine: { cf, nf, wd, rd: wd, kind, dem: new Float32Array(wd.length) },
        rivers: water === 1 ? [] : [[19, -half, 38, 19, half, 38]],
        slopeAt: () => 0
    });
    const g = new town.RoadGraph();
    const spine = g.addNode(-54, -120);
    const end = g.addSegment(spine, -54, 120, 5, 1);
    const blocks = [
        { kind: town.BLOCK_KIND.res, suburb: true, village: true, poly: [-83, -127, -61, -127, -61, 127, -83, 127] }
    ];
    const docks = [{ kind: 'pier', poly: [-50, -14, 30, -14, 30, 14, -50, 14] }];
    const defenses = [[-48, 60, 0, 60, 3]];
    return { site, g, blocks, docks, defenses, coast, spine, end };
}

for (const [water, name] of [
    [1, '海湾'],
    [3, '河湾']
]) {
    test(name + '边的两条断头街顺弯岸相接，不跨水抄近路', () => {
        const { site, g, coast, spine, end } = district(water);
        const a = g.addSegment(spine, coast(-120) - 9, -120, 5, 1);
        const b = g.addSegment(end, coast(120) - 9, 120, 5, 1);
        const count = town.joinShoreStreets(g, site, 5, 100, (x, y, u, v, pad) => site.segDry(x, y, u, v, pad, 1));
        assert.equal(count, 1);
        assert.equal(g.degree(a), 2);
        assert.equal(g.degree(b), 2);
        assert.ok(g.nodeCount > 12);
        for (let i = 4; i < g.nodeCount; i++) assert.ok(Math.abs(coast(g.y[i]) - g.x[i] - 9) < 3);
        for (let e = 0; e < g.ea.length; e++)
            if (g.alive[e]) {
                const u = g.ea[e],
                    v = g.eb[e];
                assert.ok(site.segDry(g.x[u], g.y[u], g.x[v], g.y[v], g.ew[e] / 2, 1));
            }
    });
    test(name + '城郊按实测水岸排宅，避开城墙、码头和门前巷', () => {
        const { site, g, blocks, docks, defenses } = district(water);
        const count = town.addRiverFrontage({
            site,
            g,
            blocks,
            docks,
            defenses,
            seed: 7,
            maxSlope: 0.28,
            urbanAt: () => 0,
            clearOfMoat: () => true
        });
        assert.ok(count >= 6, '缺少连续的沿岸宅地');
        let left = false,
            right = false;
        for (const parcel of blocks.slice(1)) {
            const { roof, pathEnd, angle } = parcel.riverFrontage;
            left ||= angle > Math.PI / 2 + 0.08;
            right ||= angle < Math.PI / 2 - 0.08;
            assert.ok(site.polyDry(parcel.poly, 1, 1));
            assert.ok(!town.polysOverlap(parcel.poly, docks[0].poly));
            assert.ok(town.distPolySeg(parcel.poly, ...defenses[0].slice(0, 4)) >= 3);
            assert.ok(g.x.some((x, i) => x === pathEnd[0] && g.y[i] === pathEnd[1] && g.degree(i) > 0));
            for (let e = 0; e < g.ea.length; e++)
                if (g.alive[e]) {
                    const u = g.ea[e],
                        v = g.eb[e];
                    assert.ok(town.distPolySeg(roof, g.x[u], g.y[u], g.x[v], g.y[v]) >= g.ew[e] / 2);
                    assert.ok(town.distPolySeg(docks[0].poly, g.x[u], g.y[u], g.x[v], g.y[v]) >= g.ew[e] / 2);
                }
        }
        assert.ok(left && right, '房屋朝向没有随河湾转动');
    });
}

test('孤立港埠根据码头接入市区，外海防波堤和村野不能自行催生住宅', () => {
    function build(kind, blocked = false) {
        const { site, g, blocks, docks } = district(1);
        blocks[0].suburb = false;
        docks[0].kind = kind;
        return town.addRiverFrontage({
            site,
            g,
            blocks,
            docks,
            defenses: [],
            seed: 7,
            maxSlope: 0.28,
            urbanAt: () => 0,
            clearOfMoat: () => !blocked
        });
    }
    assert.equal(build('mole'), 0);
    assert.equal(build('pier', true), 0);
    assert.ok(build('pier') > 0);
});

test('方城码头沿用已连通的滨水街，不铺第二条平行驳街', () => {
    const g = new town.RoadGraph();
    const marketNode = g.addNode(-12, 0);
    g.addSegment(marketNode, -12, 100, 5, 1);
    const site = { segDry: () => true };
    const context = {
        g,
        marketNode,
        site,
        p: { wStreet: 5 },
        input: { city: {} },
        clearOfMoat: () => true
    };
    const shore = [],
        normals = [],
        built = new Uint8Array(10).fill(1);
    for (let i = 0; i <= 10; i++) {
        shore.push(0, i * 10);
        normals.push(1, 0);
    }
    const streets = town.connectWharves(context, shore, normals, built, true, 6, [2, 6]);
    assert.equal(streets.length, 0);
    assert.ok(built.every(Boolean));
    assert.ok(g.x.some((x, i) => x > -5 && g.degree(i) > 0));
});

test('已划街坊内的临海关厢也能排宅，村野边缘保留空地', () => {
    const { site, g } = district(1);
    const b = {
        village: true,
        suburb: true,
        openRiverbank: true,
        area: 9450,
        bbox: [-50, -105, -5, 105],
        poly: [-50, -105, -5, -105, -5, 105, -50, 105]
    };
    const ctx = {
        st: { site, graph: g },
        b,
        p: { seed: 7, maxSlope: 0.28 },
        o: { parts: [], lanes: [] },
        wallSegments: []
    };
    const houses = town.bankHousing(ctx, [], town.fits);
    assert.ok(houses.length > 3);
    for (const { poly, lane } of houses) {
        assert.ok(site.polyDry(poly, 1, 1));
        assert.ok(site.segDry(...lane.slice(0, 4), 1, 1));
    }
    b.suburb = false;
    assert.equal(town.bankHousing(ctx, [], town.fits).length, 0);
});

test('驳街避让平行街后顺势接回主街，不隔水或跨护城河补路', () => {
    function build(reverse, obstruction) {
        const g = new town.RoadGraph();
        const marketNode = g.addNode(-15, -40);
        const corner = g.addSegment(marketNode, -15, 6, 7, 1);
        g.addSegment(corner, -40, 6, 7, 1);
        const other = g.addSegment(marketNode, 70, -40, 7, 1);
        g.addSegment(other, 70, -5, 7, 1);
        const allowed = (x, y, u, v) => Math.min(x, u) >= -8 || Math.max(x, u) <= -8;
        const c = {
            g,
            marketNode,
            site: { segDry: obstruction === 'water' ? allowed : () => true },
            clearOfMoat: obstruction === 'moat' ? allowed : () => true,
            p: { wStreet: 7 },
            input: { city: {} }
        };
        // 驳街由岸线向内退 12 米。左端与平行街重叠，主街在它前方 15 米。
        const x = [-16, 0, 10, 20, 30, 40, 50, 60, 70];
        if (reverse) x.reverse();
        const built = new Uint8Array(x.length - 1).fill(1);
        town.connectWharves(
            c,
            x.flatMap((u) => [u, 12]),
            x.flatMap(() => [0, 1]),
            built,
            true,
            6,
            []
        );
        const node = g.nearestNode(0, 0, 0.01);
        assert.ok(node >= 0);
        const network = town.connectedNodes(g, marketNode);
        assert.ok(network.has(node));
        assert.equal(network.size, g.nodeCount);
        return g.degree(node);
    }
    for (const reverse of [true, false]) {
        assert.equal(build(reverse), 2);
        assert.equal(build(reverse, 'water'), 1);
        assert.equal(build(reverse, 'moat'), 1);
    }
});
