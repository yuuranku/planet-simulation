'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

// 两片隔海的狭长陆地均容不下标准半径。一片炎热干燥，一片温暖湿润。
function islands() {
    const W = 192, H = 96;
    const grid = (value = 0) => new Float32Array(W * H).fill(value);
    const P = { W, H, elev: grid(-100) };
    const K = {
        cW: W, cH: H, U: [grid(2)], V: [grid()], curU: grid(), curV: grid(),
        distLand: grid(), distOcean: grid(60)
    };
    const Cl = {
        Tann: grid(16), Pann: grid(900), snow: grid(), frost: grid(),
        biome: grid(10), wetStress: grid(), veg: grid(40)
    };
    const Hy = { lake: grid(), q: grid(), qth: 1 };
    for (let y = 44; y < 49; y++) {
        for (let x = 35; x < 38; x++) {
            const j = y * W + x;
            P.elev[j] = 300;
            Cl.Tann[j] = 30;
            Cl.Pann[j] = 70;
            P.elev[j + 78] = 150;
        }
    }
    return { P, K, Cl, Hy, cfg: { radius: 6400, tilt: 23, moons: 'one' } };
}
const settings = { ...MagicSettings.defaults(), source: 'scattered', ancient: 'none' };

test('火原和冰原可在连通适生带内收窄，重算水系后仍各自落在对应岛上', () => {
    for (const seed of [1, 4, 5]) {
        const world = islands();
        const M = MagicField.build(world, settings, seed);
        const repeat = MagicField.build(world, settings, seed);
        assert.deepEqual(M.surface, repeat.surface);
        MagicRelief.sculpt(world.P, M);
        MagicField.reconcile(M, world);
        for (const [id, proto] of [[2, 'magic-ember'], [3, 'magic-frost']]) {
            const sites = M.sites.filter((s) => s.proto === proto);
            assert.equal(sites.length, 1);
            const { x, y, metrics } = sites[0];
            assert.equal(M.regions[MagicField.cell(M, x, y)], id);
            assert.ok(metrics.areaKm2 > 0);
            assert.ok(M.surface.zone.filter((v) => v === id).length > 1);
        }
        M.surface.zone.forEach((id, j) => {
            assert.notEqual(id, 255);
            if (id === 2 || id === 3) {
                assert.ok(world.P.elev[j] > 0);
                assert.equal(world.Cl.Tann[j], id === 2 ? 30 : 16);
            }
        });
    }
});

test('不在雪原、湖泊或过小的孤岛上强制生成火原或冰原', () => {
    for (const field of ['snow', 'lake', 'islet']) {
        const world = islands();
        if (field === 'snow') world.Cl.snow.fill(2);
        if (field === 'lake') world.Hy.lake.fill(1);
        if (field === 'islet') {
            world.P.elev.fill(-100);
            world.P.elev[46 * world.P.W + 36] = 30;
        }
        const M = MagicField.build(world, settings, 1);
        assert.ok(!M.surface.zone.some((id) => id === 2 || id === 3 || id === 255));
    }
});

test('关闭特殊地貌和指定手绘范围时不自动补点，也不改变手绘半径', () => {
    const world = islands();
    for (const options of [{ terrain: false }, { places: [] }])
        assert.deepEqual(MagicField.build(world, { ...settings, ...options }, 1).sites, []);
    const places = [{ kind: 'ember', x: 36.5, y: 46.5, radius: 1.5 }];
    const M = MagicField.build(world, { ...settings, places }, 1);
    assert.deepEqual(M.sites.map((s) => [s.proto, s.metrics.radius]), [['magic-ember', 1.5]]);
});

test('大片魔法地貌按浓度和生境分配，缩小自动半径，手绘不受配额限制', () => {
    const world = islands();
    const { P, Cl } = world;
    // 连续陆地上的湿山、干盆地、冷谷、高原，避免由海岸裁剪主导测试结果。
    for (let i = 0; i < P.elev.length; i++) {
        const band = Math.floor(((i % P.W) * 4) / P.W);
        P.elev[i] = [820, 220, 125, 1700][band];
        Cl.Pann[i] = [1500, 370, 760, 520][band];
        Cl.Tann[i] = [18, 24, 5, 9][band];
    }
    const kinds = ['cloudridge', 'rainshadow', 'springvale', 'thunder'];
    for (const [intensity, limit] of [[0.55, 1], [1, 3], [1.55, 4]]) {
        const M = MagicField.build(world, { ...settings, intensity }, 476453455);
        const extra = M.sites.filter((s) => s.metrics.region >= 9);
        assert.equal(new Set(extra.map((s) => s.proto)).size, limit);
        assert.equal(extra.length, limit);
        for (const { x, y, proto, metrics } of M.sites) {
            const id = metrics.region;
            if (!id) continue;
            const cell = Math.floor(y) * P.W + Math.floor(x);
            assert.equal(DataNaturals.realmIds[M.surface.zone[cell]], proto);
            assert.equal(M.surface.strength[cell], 255);
            assert.ok(metrics.areaKm2 > 0);
            if (id === 2 || id === 3) {
                const max = (id === 2 ? 0.021 : 0.023) * P.W * (0.97 + 0.28 * metrics.score);
                assert.ok(metrics.radius <= 0.85 * max);
            }
        }
    }
    const places = kinds.map((kind, j) => ({ kind, x: 24.5 + j * 48, y: 48.5, radius: 7 }));
    const manual = MagicField.build(world, { ...settings, intensity: 0.55, places }, 1);
    assert.deepEqual(manual.sites.map((s) => s.metrics.region), [9, 10, 11, 12]);
    assert.ok(manual.sites.every((s) => s.metrics.radius === 7));
});
