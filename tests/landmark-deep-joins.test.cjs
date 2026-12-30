'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({});
context.self = context.window = context;
for (const name of [
    'data/wonders',
    'core/noise-core',
    'town/landmark-plan',
    'town/landmark-sections',
    'town/landmark-terrain',
    'app/landmark-parts',
    'app/landmark-relief',
    'app/landmark-halls',
    'app/landmark-docks',
    'app/landmark-arcana',
    'app/landmark-ruins',
    'app/landmark-depths',
    'app/landmark-underways',
    'app/landmark-reefs',
    'app/landmark-derelicts',
    'app/landmark-sea-courts',
    'app/landmark-buildings',
    'app/landmark-districts',
    'app/landmark-kits'
]) {
    const filename = path.join(__dirname, '../site/engine', name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { terrain, plan, sea, districts, buildings } = vm.runInContext(
    '({terrain:LandmarkTerrain,plan:LandmarkPlan,sea:SeafloorPlan,districts:LandmarkDistricts,buildings:LandmarkBuildings})',
    context
);
const { abs, sin, cos } = Math;

function ground(id, form, heading) {
    const half = 1100,
        nf = 201,
        cf = (2 * half) / (nf - 1);
    const dem = new Float32Array(nf * nf);
    const grid = {
        nf,
        cf,
        dem,
        depth: new Float32Array(nf * nf),
        kind: new Uint8Array(nf * nf),
        wd: new Float32Array(nf * nf).fill(half)
    };
    const { site } = terrain.sculpt(grid, { id, form, half, siteHalf: half, heading, seaHeading: 0 });
    const { unit, heading: angle } = site;
    return (x, y) => {
        const u = (half + unit * (cos(angle) * x - sin(angle) * y)) / cf;
        const v = (half + unit * (sin(angle) * x + cos(angle) * y)) / cf;
        const a = u % 1,
            b = v % 1;
        const i = Math.floor(u) + nf * Math.floor(v);
        const row = (j) => dem[j] * (1 - a) + dem[j + 1] * a;
        return (row(i) * (1 - b) + row(i + nf) * b) / unit;
    };
}

test('万足眠桥的两岸坡道都在最后一对桥柱处落地，岩台不截断坡面', () => {
    for (const [form, heading] of [
        [583383857, 0.03032],
        [207, 2.87],
        [13, 1.1],
        [561, -0.73]
    ]) {
        const bed = ground('cave-sleeper', form, heading);
        const { deck, run, drop, halfDeck } = plan.sleeper(form);
        const datum = bed(7.8, 0);
        const faces = context.LandmarkKits.model('cave-sleeper', true, form, true);
        const vertices = faces.flatMap((f) => f.slice(1));
        for (const side of [-1, 1]) {
            const [x, y, z] = deck(side < 0 ? 0 : 1);
            for (const v of [y - halfDeck, y, y + halfDeck]) {
                for (let j = 0; j <= 28; j++) {
                    const t = j / 28;
                    const clearance = datum + z - drop * t - bed(x + side * run * t, v);
                    if (j === 28) assert.ok(abs(clearance) < 1e-4, form + ' 端部悬空');
                    else assert.ok(clearance > 0, form + ' 岩台穿过桥面');
                }
                if (v !== y)
                    assert.ok(
                        vertices.some(
                            ([u, p, h]) =>
                                abs(u - x - side * run) < 1e-5 && abs(v - p) < 1e-5 && abs(h - z + drop) < 1e-5
                        )
                    );
            }
        }
        assert.ok(datum - bed(0, 0) > 1);
    }
});

test('海沟巨琴的两根琴梁沿全长接上礁岩，两侧边弦也保持净空', () => {
    for (const [form, heading] of [
        [2583555394, 0.41],
        [1, 1.7],
        [207, -0.81]
    ]) {
        const bed = ground('sea-harp', form, heading);
        const { seat } = sea.sound(form);
        const datum = bed(0, 0);
        const faces = context.LandmarkKits.model('sea-harp', true, form, true);
        // A string is a continuous strip of one base material across the channel.
        const crossing = new Set(
            faces
                .filter(
                    ([, a, b, c]) =>
                        a.alpha === undefined && Math.min(a[0], b[0], c[0]) < 0 && Math.max(a[0], b[0], c[0]) > 0
                )
                .map(([ink]) => ink)
        );
        assert.ok(crossing.size > 10);
        const foundations = [];
        for (const [ink, a, b, c] of faces)
            for (const [x, y, z] of [a, b, c]) {
                const gap = datum + z - bed(x, y);
                if (crossing.has(ink)) assert.ok(gap > 0.04, form + ' 岩层穿过琴弦');
                if (gap < 0) foundations.push([x, y]);
            }
        for (const side of [-1, 1])
            for (let i = 0; i <= 20; i++) {
                const [x, y] = seat(side, i / 20);
                assert.ok(
                    foundations.some(([u, v]) => abs(y - v) < 0.13 && (u - x) * side > 0 && (u - x) * side < 1.6),
                    form + ' 琴梁离开岩座'
                );
            }
    }
});

function intersects(a, b) {
    const reach = (q, angle) => (q.w * abs(cos(q.angle - angle)) + q.d * abs(sin(q.angle - angle))) / 2;
    return [a.angle, b.angle].every((rotation) =>
        [rotation, rotation + Math.PI / 2].every((angle) => {
            const d = abs((a.x - b.x) * cos(angle) + (a.y - b.y) * sin(angle));
            return d < reach(a, angle) + reach(b, angle) - 1e-6;
        })
    );
}

function parcels(id, seed, w, d) {
    const proto = context.DataWonders.PRECINCT_BY_ID[id];
    return districts.plan(id, seed, w, d, 54, proto.tradition, () => true);
}

test('镜阶、采光廊和书库拱顶收在各自地块内，完整光路不留在废墟中', () => {
    const colors = (mesh, ink) => mesh.filter(([color]) => color === ink);
    const variants = new Set();
    for (const [w, d] of [[259, 259], [304, 315], [303, 245]]) {
        for (const seed of [19, 31, 573, 4218]) {
            const lots = [...parcels('cave-sunshaft', seed, w, d), ...parcels('cave-archive', seed, w, d)];
            for (const kind of ['mirrorStair', 'prismHall', 'archivePool', 'basaltStacks']) {
                const lot = lots.find((q) => q.kind === kind);
                assert.ok(lot);
                for (const fine of [true, false]) {
                    const mesh = buildings.mesh(lot, fine);
                    for (const [, ...points] of mesh) {
                        for (const [x, y, z] of points)
                            assert.ok(Math.abs(x) <= lot.w / 2 + 1e-6 && Math.abs(y) <= lot.d / 2 + 1e-6 && Number.isFinite(z), kind);
                    }
                    if (kind !== 'mirrorStair') continue;
                    const beams = colors(mesh, 0xffda76);
                    assert.ok(beams.length > 0);
                    variants.add(beams.length);
                    for (const age of ['ruin', 'lost']) {
                        assert.equal(colors(buildings.mesh(lot, fine, age), 0xffda76).length, 0);
                    }
                }
            }
        }
    }
    assert.ok(variants.size > 1);
});

test('地下和海底的内廊经空隙连到入口，不从库房、炉房、斜放的王座或水庭下穿过', () => {
    for (const id of [
        'cave-lifts',
        'cave-quay',
        'cave-sunshaft',
        'cave-archive',
        'sea-hatchery',
        'sea-smelter',
        'sea-weavers',
        'sea-throne'
    ]) {
        for (const [w, d] of [
            [82, 151],
            [179, 121],
            [201, 206]
        ])
            for (let seed = 0; seed < 25; seed++) {
                const lots = parcels(id, seed, w, d);
                const roads = lots.filter((q) => q.role === 'walk');
                const blocks = lots.filter((q) => q.role !== 'walk' && q.role !== 'foundation');
                const gate = (id === 'cave-quay' ? -1 : 1) * d * 0.5;
                const reached = roads.filter((q) => abs(q.x) < q.w / 2 && abs(q.y - gate) <= q.d / 2 + 1e-5);
                assert.ok(reached.length > 0, id + ' 入口与内廊之间有缺口');
                for (const way of reached) {
                    for (const lot of blocks) assert.ok(!intersects(way, lot), [id, seed, w, d, lot.kind].join('/'));
                    for (const branch of roads)
                        if (!reached.includes(branch) && intersects(way, branch)) reached.push(branch);
                }
                assert.equal(reached.length, roads.length, id + ' 内廊断开');
            }
    }
});

test('环礁育珠宫内外圈同时避让珠宫甬道和较宽的城市街口', () => {
    // 179 × 121 m parcel used by the town survey. The last shell rack used
    // to disappear where its inner corner hit the 14.52 m wide street mouth.
    const portal = { x: 0, y: 54.2685, w: 14.52, d: 12.463, angle: 0 };
    for (const seed of [2559183439, 501894948]) {
        const lots = parcels('sea-hatchery', seed, 179, 121);
        const racks = lots.filter((lot) => lot.kind === 'shellRack' || lot.kind === 'pearlGallery');
        assert.ok(racks.length >= 21);
        for (const rack of racks) assert.ok(!intersects(portal, rack));
    }
});

test('忘川书库退水后留存池岸，井天镜阶的残石保留两翼间的光井', () => {
    for (const [id, kind] of [
        ['cave-archive', 'archivePool'],
        ['cave-sunshaft', 'mirrorStair']
    ]) {
        const lot = parcels(id, 573, 259, 267).find((q) => q.kind === kind);
        assert.ok(lot);
        for (const age of ['ruin', 'lost']) {
            const mesh = buildings.mesh(lot, true, age);
            assert.deepEqual(mesh, buildings.mesh(lot, true, age));
            const edges = mesh.map(([, a, b, c]) => Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]));
            if (kind === 'mirrorStair') assert.ok(Math.max(...edges) < 0.25 * lot.w);
            else {
                const stones = mesh.flatMap((q) => q.slice(1)).filter((p) => p[2] < 0);
                for (const side of [-1, 1]) assert.ok(stones.some((p) => p[0] * side > 0.421 * lot.w));
            }
        }
    }
});

test('海息钟罩的气闸朝向街口，小钟各有廊桥，残肋与旧址仍落在原钟座内', () => {
    // Seed 362986652, seabed town 23. Four corner bells were rejected here.
    for (const form of [956296063, 1938, 789353, 123456]) {
        const lots = districts.plan('sea-bell', form, 364.08, 346.32, 128, 'astral', () => true);
        const main = lots.find((q) => q.role === 'principal');
        const approach = lots.find((q) => q.role === 'walk');
        const bells = lots.filter((q) => q.kind === 'bellDome' && q !== main);
        const spans = lots.filter((q) => q.kind === 'gallerySpan');
        assert.ok(main && approach && bells.length);
        assert.equal(main.angle, 0);
        assert.ok(abs(approach.y + approach.d / 2 - 173.16) < 1e-5);
        assert.ok(intersects(main, approach));
        for (const bell of bells) {
            assert.ok(!intersects(approach, bell));
            for (const other of [main, ...bells]) {
                if (other !== bell) assert.ok(!intersects(other, bell), '城镇登记会剔除与相邻钟座重叠的地块');
            }
            const span = spans.find((s) => intersects(s, bell) && intersects(s, main));
            assert.ok(span);
            const roof = buildings.mesh(span, true).flatMap((f) => f.slice(1));
            assert.ok(
                roof.every(([, , z]) => z < bell.h * 0.164),
                '廊桥顶穿入钟唇'
            );
            const direction = Math.atan2(main.y - bell.y, main.x - bell.x);
            assert.ok(cos(bell.angle + Math.PI / 2 - direction) > 0.999);
        }
        let previous = Infinity;
        for (const age of ['whole', 'ruin', 'lost']) {
            const points = buildings.mesh(main, true, age).flatMap((f) => f.slice(1));
            const top = Math.max(...points.map((p) => p[2]));
            assert.ok(top > 0 && top < previous);
            assert.ok(points.some(([, , z]) => z < 0));
            assert.ok(points.every(([x, y]) => abs(x) <= main.w / 2 && abs(y) <= main.d / 2));
            previous = top;
        }
        assert.ok(previous < 0.1 * main.h);
    }
});

test('升降城两组绞盘的轮缘与吊索共线，卷扬口不被顶板封死，暗河石埠两头都落地', () => {
    const { parts, depth } = vm.runInContext('({parts:LandmarkParts, depth:LandmarkDepths})', context);
    for (const id of ['cave-lifts', 'cave-quay']) {
        for (const seed of [19, 342, 932]) {
            const lots = parcels(id, seed, 272, 213);
            for (const lot of lots.filter((q) => q.kind === 'liftFrame' || q.kind === 'tideStair')) {
                const { kind, form, variant: v, role } = lot;
                const kit = parts.components(kind, true, form);
                const unit = Math.min(lot.w, lot.d) / 4;
                const calls = { wheel: [], line: [], box: [] };
                for (const k of Object.keys(calls)) {
                    const draw = kit[k];
                    kit[k] = (...args) => {
                        calls[k].push(args);
                        draw(...args);
                    };
                }
                depth[kind](kit, { w: lot.w / unit, d: lot.d / unit, h: lot.h / unit, role, v });
                if (kind === 'tideStair') {
                    const steps = calls.box.filter((a) => a[0] === 0x554d51);
                    const top = steps.map((a) => a[3] + a[6]);
                    assert.ok(top.length && Math.max(top[0], top.at(-1)) < Math.max(...top) * 0.5);
                    continue;
                }
                assert.equal(calls.wheel.length, 2);
                for (const [x, y, z, r] of calls.wheel) {
                    for (const side of [-1, 1]) {
                        assert.ok(
                            calls.line.some(
                                ([, a, b]) =>
                                    abs(b[0] - x - r * side) < 1e-6 &&
                                    b[1] === y &&
                                    b[2] === z &&
                                    a[0] === b[0] &&
                                    a[1] === y &&
                                    a[2] < z - r
                            )
                        );
                    }
                    assert.ok(
                        !calls.box.some(
                            ([, u, v, t, w, d, h]) =>
                                abs(u - x) < w / 2 + r && abs(v - y) < d / 2 + r * 0.158 && t < z + r && t + h > z - r
                        )
                    );
                }
            }
        }
    }
});

test('地火陶城独用陶窑，逆生根宫根柱绕开屋面，洞窟四处改建都收在原地块内', () => {
    const { parts, depth } = vm.runInContext('({parts:LandmarkParts, depth:LandmarkDepths})', context);
    const foundry = parcels('sea-smelter', 17, 208, 214);
    assert.ok(foundry.some((q) => q.kind === 'thermalKiln') && !foundry.some((q) => q.kind === 'potteryKiln'));
    for (const [id, kind] of [
        ['cave-lifts', 'liftFrame'],
        ['cave-quay', 'tideStair'],
        ['cave-pottery', 'potteryKiln'],
        ['cave-rootpalace', 'hungRoot']
    ]) {
        const tops = new Set();
        for (const form of [13, 17, 31]) {
            const { w, d, h, culture } = districts.draft(id, form);
            const plots = districts.plan(id, form, w, d, h, culture, () => true).filter((q) => q.kind === kind);
            assert.ok(plots.length);
            for (const q of [plots[0], plots.at(-1)]) {
                if (kind === 'hungRoot') {
                    const kit = parts.components(kind, true, q.form),
                        roofs = [];
                    kit.eaves = (...args) => roofs.push(args);
                    const u = Math.min(q.w, q.d) / 4;
                    depth.hungRoot(kit, { w: q.w / u, d: q.d / u, h: q.h / u, role: q.role });
                    assert.ok(roofs.length >= 2);
                    const roots = kit.mesh.filter(([ink]) =>
                        [0x4e332e, 0x785039, 0x926348, 0x5b3d2f, 0x6a452e].includes(ink)
                    );
                    assert.ok(roots.length);
                    for (const [a, b, z, w, d, h] of roofs)
                        for (const [, ...verts] of roots)
                            for (const [x, y, t] of verts)
                                assert.ok(
                                    abs(x - a) >= w / 2 || abs(y - b) >= d / 2 || t < z || t > z + h,
                                    '树根穿入屋顶'
                                );
                }
                let peak = Infinity;
                for (const age of ['whole', 'ruin', 'lost']) {
                    const model = buildings.mesh(q, true, age);
                    const p = model.flatMap((a) => a.slice(1));
                    assert.ok(
                        p.length &&
                            p.every(
                                ([x, y, z]) =>
                                    abs(x) <= q.w / 2 + 1e-6 && abs(y) <= q.d / 2 + 1e-6 && Number.isFinite(z)
                            ),
                        kind
                    );
                    assert.ok(p.some((v) => v[2] < 0));
                    const top = Math.max(...p.map((v) => v[2]));
                    assert.ok(top > 0 && top < peak, kind + ' ' + age);
                    peak = top;
                    if (kind === 'potteryKiln')
                        assert.equal(
                            model.some(([c]) => c === 0xff9e3c),
                            age === 'whole'
                        );
                    if (age === 'whole') {
                        tops.add(top / q.h);
                        assert.deepEqual(model.slice(0, 8), buildings.mesh(q, true).slice(0, 8));
                    }
                }
            }
        }
        assert.ok(tops.size > 1, kind);
    }
});

test('破损和失落场地的边缘碎石与海扇不伸入相邻地块', () => {
    for (const [kind, culture, form, w, d, h, variant] of [
        ['hungRoot', 'dwarven', 355721987, 21.0375, 24.48, 116, 3],
        ['chainHouse', 'dwarven', 1463139705, 16.116, 16.764, 20.303, 0],
        ['bellDome', 'astral', 494231104, 24.525, 24.525, 31.153, 1],
        ['coolingPit', 'astral', 1987889329, 36.96, 47.163, 28.88, 0]
    ]) {
        const lot = { kind, culture, form, w, d, h, variant, role: kind };
        for (const stage of ['ruin', 'lost']) {
            for (const [, ...verts] of buildings.mesh(lot, true, stage)) {
                for (const [x, y] of verts) assert.ok(abs(x) <= w / 2 + 1e-6 && abs(y) <= d / 2 + 1e-6, kind);
            }
        }
    }
});
