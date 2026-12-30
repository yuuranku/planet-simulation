'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-architecture.js'), 'utf8');
const context = vm.createContext({ Float32Array });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/core/noise-core.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/town/landmark-plan.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/town/landmark-sections.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/town/landmark-terrain.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-parts.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-relief.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-halls.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-docks.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-arcana.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-ruins.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-depths.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-underways.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-reefs.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-derelicts.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-sea-courts.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-buildings.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-districts.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/landmark-kits.js'), 'utf8'), context);
vm.runInContext(src + '\n;globalThis.kit = TerrainArchitecture;', context);
const { build, colors, iconRadius } = context.kit;
const traditions = Object.keys(colors);

// 只比较空间位置，不让同一个模型通过换色、调换绘制顺序或重复三角形冒充新样式。
function geometry(mesh) {
    const points = new Set();
    for (let i = 0; i < mesh.length; i += 6) {
        points.add([mesh[i], mesh[i + 1], mesh[i + 2]].join(','));
    }
    return [...points].sort().join('|');
}

function checkInstances(spec, fine, id) {
    const shapes = new Set();
    for (let i = 1; i <= 3; i++) {
        const formSeed = context.LandmarkKits.seed(362986652, 'w_' + i);
        shapes.add(geometry(build({ ...spec, formSeed }, fine)));
    }
    assert.equal(shapes.size, 3, id + ' 未根据个体改变模型');
}

test('世界地图上每种人文奇观都能生成独立几何，魔法奇观与遗址不缺模', () => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/data/wonders.js'), 'utf8'), context);
    const protos = context.DataWonders.PROTOS;
    for (const fine of [false, true]) {
        const seen = new Map();
        for (const { id } of protos) {
            const spec = { tradition: 'east', rank: 3, variant: 0, port: false, wonder: id };
            const mesh = build(spec, fine);
            if (!context.DataWonders.PROTO_BY_ID[id].kit) checkInstances(spec, fine, id);
            assert.ok(mesh.length > 0 && mesh.length % 18 === 0 && mesh.every(Number.isFinite), id);
            const key = geometry(mesh);
            assert.ok(!seen.has(key), id + ' 与 ' + seen.get(key) + ' 的几何重复');
            seen.set(key, id);
            const ruins = build({ ...spec, age: 'ruin' }, fine);
            const trace = build({ ...spec, age: 'lost' }, fine);
            assert.ok(ruins.length > 0 && ruins.every(Number.isFinite), id);
            assert.ok(trace.length > 0 && trace.every(Number.isFinite), id);
            assert.notDeepEqual(trace, ruins, id);
            assert.notDeepEqual(ruins, mesh, id);
        }
    }
});

test('远古地貌保留地图高程，只有世界树需要额外轮廓', () => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/data/naturals.js'), 'utf8'), context);
    const regions = context.DataNaturals.PROTOS.filter((n) => n.worldOnly || n.id === 'magic-worldtree');
    assert.equal(regions.length, 9);
    for (const { id } of regions) {
        const spec = { tradition: 'sylvan', rank: 2, variant: 0, port: false, landform: id };
        for (const fine of [true, false]) {
            const mesh = build(spec, fine);
            if (id !== 'magic-worldtree') {
                assert.equal(mesh.length, 0, id);
                continue;
            }
            checkInstances(spec, fine, id);
            assert.ok(mesh.length > 0 && mesh.length % 18 === 0 && mesh.every(Number.isFinite));
            const height = mesh.filter((_, i) => i % 6 === 2);
            assert.ok(Math.min(...height) <= 0.01 && Math.max(...height) >= 15);
            assert.ok(mesh.length / 18 < 8000);
        }
    }
});

test('3D 城镇的 21 种建筑传统在五个规模档各有独立几何', () => {
    const expected = [
        'east',
        'jiangnan',
        'shancheng',
        'japanese',
        'korean',
        'west',
        'mediterranean',
        'slavic',
        'boreal',
        'celtic',
        'fjord',
        'arctic',
        'steppe',
        'mideast',
        'iranian',
        'southasian',
        'swahili',
        'archipelago',
        'sylvan',
        'astral',
        'dwarven'
    ];
    assert.deepEqual(new Set(traditions), new Set(expected));
    for (const rank of [0, 1, 2, 3, 4])
        for (const fine of [false, true]) {
            const seen = new Map();
            for (const tradition of traditions) {
                const key = geometry(build({ tradition, rank, variant: 0, port: false }, fine));
                assert.ok(!seen.has(key), tradition + ' 与 ' + seen.get(key) + ' 的几何重复 ' + rank + '/' + fine);
                seen.set(key, tradition);
            }
        }
});

test('3D 城镇的三种街区布局和港口码头改变建筑位置', () => {
    for (const tradition of traditions) {
        const layouts = new Set();
        for (const variant of [0, 1, 2]) {
            for (const port of [false, true]) {
                layouts.add(geometry(build({ tradition, rank: 2, variant, port }, false)));
            }
        }
        assert.equal(layouts.size, 6, tradition);
    }
});

test('所有城镇组合都输出稳定、有限的 XYZ/RGB 三角网，等级越高细节越多，远景降低面数', () => {
    for (const tradition of traditions) {
        for (const variant of [0, 1, 2]) {
            for (const port of [false, true]) {
                let lastCoarse = 0,
                    lastFine = 0;
                for (const rank of [0, 1, 2, 3, 4]) {
                    const spec = Object.freeze({ tradition, rank, variant, port });
                    const label = JSON.stringify(spec);
                    const coarse = build(spec, false);
                    const fine = build(spec, true);
                    for (const mesh of [coarse, fine]) {
                        assert.ok(mesh instanceof Float32Array, label);
                        assert.equal(mesh.length % 18, 0, label);
                        assert.ok(mesh.every(Number.isFinite), label);
                    }
                    assert.ok(coarse.length > lastCoarse && fine.length > lastFine, label);
                    assert.ok(coarse.length < fine.length, label);
                    assert.deepEqual(build(spec, false), coarse, label);
                    assert.deepEqual(build(spec, true), fine, label);
                    lastCoarse = coarse.length;
                    lastFine = fine.length;
                }
            }
        }
    }
});

test('全图的五级聚落按实际人口选择建筑，首都、省会和港口保留各自的规模', () => {
    const js = fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-settlements.js'), 'utf8');
    vm.runInContext(js + '\n;globalThis.plans = Object.create(TerrainSettlements.prototype);', context);
    const planner = context.plans;
    planner.traditions = new Map([['local', 'east']]);
    planner.cultures = [];
    const city = { x: 51, y: 25, lib: 'local', tier: 'town', civ: 0 };
    for (const [pop, rank] of [
        [500, 0],
        [999, 0],
        [1000, 1],
        [2999, 1],
        [3000, 2],
        [9999, 2],
        [10000, 3],
        [24999, 3],
        [25000, 4]
    ]) {
        const base = planner.plan({ ...city, pop }, false);
        const capital = planner.plan({ ...city, capital: 0, pop }, false);
        const seat = planner.plan({ ...city, seat: 0, pop }, false);
        const port = planner.plan({ ...city, pop }, true);
        for (const spec of [base, capital, seat, port]) {
            assert.equal(spec.rank, rank);
            assert.equal(spec.variant, base.variant);
        }
        assert.equal(capital.office, 'capital');
        assert.equal(seat.office, 'seat');
        assert.equal(new Set([base, capital, seat, port].map((d) => geometry(build(d, false)))).size, 4);
    }
    assert.equal(planner.plan({ ...city, pop: 12000, tier: 'metropolis' }, false).rank, 4);
    assert.equal(planner.plan({ ...city, pop: 700, capital: 0, tier: 'metropolis' }, false).rank, 0);
});

test('建筑统一归一化宽度后仍有五种空间布局，住宅、集市、门楼、城墙和外坊逐级可见', () => {
    for (const tradition of traditions) {
        const profiles = new Set();
        for (let rank = 0; rank < 5; rank++) {
            const data = build({ tradition, rank, port: false, variant: 0 }, true);
            const points = [];
            for (let k = 0; k < data.length; k += 6) points.push([data[k], data[k + 1], data[k + 2]]);
            const width = Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0]));
            const outline = new Set(points.map((p) => p.map((v) => Math.round((v / width) * 40)).join(',')));
            profiles.add([...outline].sort().join('|'));
            if (tradition === 'east') {
                const xy = points.map(([x, y, z]) => [
                    x * Math.cos(0.29) + y * Math.sin(0.29),
                    y * Math.cos(0.29) - x * Math.sin(0.29),
                    z
                ]);
                assert.equal(
                    xy.some(([x, y, z]) => Math.abs(x) > 10 && z > 0),
                    rank === 4
                );
                assert.equal(
                    xy.some(([x, y, z]) => Math.abs(x) > 7.6 && y < -7.6 && z > 0),
                    rank >= 3
                );
                assert.equal(
                    xy.some(([x, y, z]) => Math.abs(x) < 3 && y > 6.25 && z > 2.5),
                    rank >= 2
                );
                assert.equal(
                    xy.some(([x, y, z]) => x > 1 && y > 3 && y < 4.7 && z > 1.4),
                    rank >= 1
                );
            }
        }
        assert.equal(profiles.size, 5, tradition);
    }
});

test('立体图标按等级分档，近景尺寸封顶，关隘与城镇轮廓可区分', () => {
    const city = { tradition: 'east', rank: 0, variant: 0, port: false };
    const pass = { ...city, fort: 'pass' };
    const ruin = { ...city, fort: 'ruin' };
    const symbols = [0, 1, 2, 3, 4].map((rank) => ({ ...city, rank })).concat([pass, ruin]);
    assert.deepEqual(
        symbols.map((s) => 2 * iconRadius(s, 24)),
        [11, 14, 18, 22, 25, 18, 12]
    );
    for (const s of symbols) {
        assert.ok(iconRadius(s, 1) < iconRadius(s, 16));
        assert.ok(iconRadius(s, 25) < iconRadius(s, 144));
        assert.equal(iconRadius(s, 144), iconRadius(s, 300));
        assert.ok(iconRadius(s, 144) <= 20);
    }
    assert.equal(new Set(symbols.map((s) => geometry(build(s, false)))).size, symbols.length);
});

test('母树根脊沿地面分叉，两档网格都保留图上每处根梢落点', () => {
    for (const formSeed of [0, 913, 3868150742, 362986652, 822507608]) {
        const { ridges, grove } = context.LandmarkKits.treeRoots(formSeed);
        assert.deepEqual(context.LandmarkKits.treeRoots(formSeed).ridges, ridges);
        assert.ok(ridges.length >= 14 && grove.length >= 7);
        for (const fine of [false, true]) {
            const mesh = build({ tradition: 'sylvan', rank: 2, variant: 0, port: false, landform: 'magic-worldtree', formSeed }, fine);
            const bases = [];
            for (let i = 0; i < mesh.length; i += 6) {
                if (mesh[i + 2] < 0) bases.push(Math.hypot(mesh[i], mesh[i + 1]));
            }
            for (const ridge of ridges) {
                const [x, y, h] = ridge.at(-1);
                assert.equal(h, 0);
                assert.ok(ridge.every((p, i) => !i || p[2] < ridge[i - 1][2]));
                assert.ok(bases.some((r) => Math.abs(r - Math.hypot(x, y)) < 1e-5));
            }
            assert.ok(mesh.length / 18 < 8000);
        }
    }
});
