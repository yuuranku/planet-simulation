'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const g = vm.createContext({});
g.window = g.self = g;
for (const script of [
    'data/wonders',
    'town/prefab-kit',
    'town/landmark-plan',
    'app/landmark-parts',
    'app/landmark-underways',
    'app/landmark-districts',
    'app/landmark-halls',
    'app/landmark-docks',
    'app/landmark-arcana',
    'app/landmark-ruins',
    'app/landmark-depths',
    'app/landmark-sea-courts',
    'app/landmark-buildings'
]) {
    const filename = path.join(__dirname, '../site/engine', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), g, { filename });
}
const districts = vm.runInContext('LandmarkDistricts', g);
const buildings = vm.runInContext('LandmarkBuildings', g);
const ports = g.DataWonders.PROTOS.filter((d) => d.waterfront && d.id !== 'magic-flightlocks');
function layout(id, form) {
    const { w, d, h, culture } = districts.draft(id, form);
    return districts.plan(id, form, w, d, h, culture, (lot) => {
        lot.quay = true;
        return true;
    });
}
function onDeck(q, x, y) {
    const c = Math.cos(q.angle),
        s = Math.sin(q.angle);
    return Math.abs((x - q.x) * c + (y - q.y) * s) < q.w / 2 && Math.abs((y - q.y) * c - (x - q.x) * s) < q.d / 2;
}

test('外港的栈桥、作业台、坞口和滑道都从岸台起步，壳塔、巨帆和弧堤保留通路', () => {
    assert.equal(ports.length, 6);
    for (const { id } of ports)
        for (let form = 1; form <= 48; form++) {
            const lots = layout(id, form);
            const apron = lots.find((q) => q.kind === 'quayside' && q.variant !== 2);
            const piers = lots.filter((q) => q.kind === 'jetty');
            const links = lots.filter((q) => q.kind === 'quayside' && q.variant === 2);
            assert.ok(apron && piers.length >= 2, id);
            for (const q of lots) {
                const tag = id + ' ' + q.kind + ' #' + form;
                if (['jetty', 'slip', 'haul', 'landing'].includes(q.kind)) {
                    const reach = q.kind === 'haul' ? 0.481 : q.kind === 'landing' ? 0.493 : 0.5;
                    assert.ok(onDeck(apron, q.x, q.y - q.d * reach), tag);
                }
                if (q.kind === 'conch') {
                    const foot = q.y - 0.429 * Math.min(q.w, q.d);
                    assert.ok(
                        links.some((a) => onDeck(a, q.x, foot) && onDeck(apron, a.x, a.y - a.d / 2)),
                        tag
                    );
                }
                if (q.kind === 'windsail' && q.role !== 'principal') {
                    assert.ok(
                        links.some(
                            (a) => onDeck(a, q.x, q.y - 0.474 * q.d) && piers.some((p) => onDeck(a, p.x, p.y + p.d / 2))
                        ),
                        tag
                    );
                }
            }
            // Check inside the lip so a timber cap can project past the stone footing.
            if (id === 'harbor-tidewheels')
                for (const p of piers)
                    assert.ok(
                        links.some((a) => onDeck(a, p.x, p.y + 0.49 * p.d)),
                        id + ' ' + form
                    );
        }
});

test('过岭船道缩至小港后，船道、侧台与两座岸塔仍能共用同一港址', () => {
    for (let form = 1; form <= 24; form++) {
        const occupied = new g.TownPrefabKit.OccupancyRegistry();
        const lots = districts.plan('harbor-haulway', form, 24, 26, 14, 'east', (q) => {
            if (q.role === 'foundation') return true;
            return occupied.tryAdd(
                {
                    kind: 'obb',
                    cx: q.x,
                    cy: q.y,
                    hx: q.w / 2,
                    hy: q.d / 2,
                    cos: Math.cos(q.angle),
                    sin: Math.sin(q.angle)
                },
                'building',
                0.08,
                true
            );
        });
        assert.equal(occupied.rejectedCount, 0, '造型 ' + form);
        assert.equal(lots.filter((lot) => lot.kind === 'keep').length, 2);
    }
});

test('盐田由提水轮向内结晶，风磨沿岸排在仓库前，窄场地仍留出街口', () => {
    for (const form of [1, 31, 672, 362986652]) {
        const plan = (id) => districts.plan(id, form, 44, 22, 14, 'east', () => true);
        const salt = plan('harbor-salt'),
            mills = plan('monument-mills');
        const pans = salt.filter((q) => q.kind === 'saltpan' && q.role !== 'foundation');
        const wheels = salt.filter((q) => q.kind === 'liftwheel');
        const intake = salt.find(
            (q) => q.kind === 'saltpan' && q.role === 'foundation' && !q.angle && Math.abs(q.y - q.d / 2 + 11) < 0.001
        );
        assert.ok(intake && wheels.length === 2);
        for (const q of wheels) assert.ok(q.y < pans.find((p) => p.variant === 4).y);
        assert.ok(pans.filter((q) => !q.variant).every((q) => q.y < 0));
        const dam = mills.find((q) => q.kind === 'quayside');
        assert.ok(dam && dam.y < 0);
        for (const q of mills.filter((q) => q.kind === 'mill')) assert.ok(q.y > dam.y && q.y < 0);
        for (const q of mills.filter((q) => q.kind === 'depot')) assert.ok(q.y > 0);
        for (const lots of [salt, mills]) {
            const gate = lots.find((q) => q.kind === 'gatehouse');
            assert.ok(gate.y > 0 && gate.y + gate.d / 2 + 0.08 < 11 - 2.6);
        }
    }
});

test('灯舟长市两排船的缆绳都够到本侧栈桥，船身不压上桥面', () => {
    for (const form of [1, 31, 672, 362986652]) {
        const lots = layout('market-barges', form);
        const piers = lots.filter((q) => q.kind === 'jetty');
        for (const q of lots.filter((lot) => lot.kind === 'barge')) {
            const jetty = piers.find((p) => p.x * q.x > 0);
            const sides = new Set();
            for (const [, ...points] of buildings.mesh(q, true))
                for (const [x, y, z] of points) {
                    if (!onDeck(jetty, q.x + Math.cos(q.angle) * x, q.y + Math.cos(q.angle) * y)) continue;
                    assert.ok(x < -q.w / 2);
                    if (z < (0.554 * Math.min(jetty.w, jetty.d)) / 4) sides.add(Math.sign(y));
                }
            assert.ok(sides.has(-1) && sides.has(1));
        }
    }
});

test('潮磨的屋檐、旗帜都在本跨内，桨叶可入水且不碰两侧石墙', () => {
    for (const form of [1, 31, 672, 362986652]) {
        for (const q of layout('harbor-tidewheels', form).filter((lot) => lot.kind === 'watermill')) {
            const innerWall = q.w * (0.417 - 0.091 / 2);
            let immersed = false;
            for (const [ink, ...points] of buildings.mesh(q, true))
                for (const [x, , z] of points) {
                    assert.ok(Math.abs(x) < q.w / 2, '越过相邻磨坊的分界');
                    if (ink !== 0xa25837) continue; // Paddle faces in LandmarkParts.wheel.
                    assert.ok(Math.abs(x) < innerWall);
                    if (z < 0) immersed = true;
                }
            assert.ok(immersed);
        }
    }
});

test('外港荒废后仍在原址留有入水的断桩、塔基和机械残件，湮没时仅余低矮痕迹', () => {
    const tracked = new Set(['jetty', 'landing', 'conch', 'windsail', 'haul', 'watermill', 'slip', 'barge']);
    for (const { id } of ports)
        for (const q of layout(id, 362986652)) {
            if (!tracked.has(q.kind) || (q.kind === 'slip' && q.variant === 3)) continue;
            const levels = (age) => buildings.mesh(q, true, age).flatMap(([, a, b, c]) => [a[2], b[2], c[2]]);
            const remains = levels('ruin');
            const traces = levels('lost');
            assert.ok(Math.min(...remains) < 0 && Math.max(...remains) > 0, q.kind);
            assert.ok(Math.max(0, ...traces) < Math.max(...remains), q.kind);
            tracked.delete(q.kind);
        }
    assert.equal(tracked.size, 0);
});

test('千绳长廊两端捻轮与绳束共轴，三股绳都接到轴头', () => {
    const parts = vm.runInContext('LandmarkParts', g);
    for (const fine of [false, true])
        for (const [w, d, h] of [
            [44, 4, 6],
            [12, 4, 3]
        ]) {
            const kit = parts.components('ropewalk', fine, 3029677931);
            const wheels = [],
                shafts = [],
                cables = [];
            buildings.catalogue.ropewalk(
                {
                    ...kit,
                    wheel(...args) {
                        const start = kit.mesh.length;
                        kit.wheel(...args);
                        wheels.push(kit.mesh.slice(start));
                    },
                    line(ink, a, b, r) {
                        if (!a[1] && !b[1] && a[0] !== b[0] && a[2] === b[2]) shafts.push([a, b, r]);
                    },
                    path(ink, r, n, point) {
                        cables.push([point(0), point(1)]);
                    }
                },
                { w, d, h, roof: parts.inks.teal, v: 1 }
            );
            assert.equal(wheels.length, 2);
            assert.equal(shafts.length, 2);
            assert.equal(cables.length, 3);
            for (const [a, b, r] of shafts) {
                assert.ok(wheels.some((mesh) => mesh.every(([, ...p]) => p.every(([x]) => x > a[0] && x < b[0]))));
                for (const ends of cables) {
                    const [x, y, z] = ends[a[0] > 0 ? 1 : 0];
                    assert.ok(a[0] <= x && x <= b[0] && Math.hypot(y - a[1], z - a[2]) < r);
                }
            }
        }
});
