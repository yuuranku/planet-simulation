'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

const W = 256,
    H = W / 2,
    radius = 1000;
const cell = (x, y) => y * W + ((x + W) % W);

function landscape() {
    const grid = (v = 0) => new Float32Array(W * H).fill(v);
    const P = { W, H, elev: grid(200) };
    const Cl = { Tann: grid(15), Pann: grid(720), snow: grid(), frost: grid() };
    const Hy = { lake: grid(), q: grid(), qth: 1 };
    const geo = {
        geoV: 2,
        identity: { cW: W, cH: H },
        surface: { rockDisplay: grid(), regolithAndConfidence: grid() },
        coarse: { hazard: { volcano: grid(), quake: grid() }, res: { salt: grid() }, gwRecharge: grid() },
        springs: { count: 0 }
    };
    const M = {
        f: 1,
        cW: W,
        mana: grid(48),
        U: grid(),
        V: grid(),
        seed: 441,
        sites: [],
        settings: { terrain: true, ancient: 'none' },
        surface: { zone: new Uint8Array(W * H) }
    };
    // 一段跨经度接缝的火山带，东端有灼原、冰原、湖水和海峡组成的屏障。
    for (let y = 50; y < 78; y++) {
        for (let x = -18; x <= 18; x++) {
            const i = cell(x, y);
            geo.surface.rockDisplay[i] = 4;
            geo.coarse.hazard.volcano[i] = x === 0 && y === 64 ? 90 : 15;
        }
        const barrier = cell(3, y);
        if (y < 62) M.surface.zone[barrier] = 2;
        else if (y < 65) M.surface.zone[barrier] = 3;
        else if (y < 68) Hy.lake[barrier] = 1;
        else P.elev[barrier] = -500;
        for (let x = 0; x < 24; x++) {
            const salt = cell(32 + x, y),
                snow = cell(72 + x, y),
                coast = cell(112 + x, y);
            const mist = cell(152 + x, y),
                wind = cell(192 + x, y);
            geo.surface.rockDisplay[salt] = 7;
            Cl.Pann[salt] = 270;
            P.elev[snow] = 680;
            Cl.Tann[snow] = 1;
            P.elev[coast] = y < 62 ? -500 : 30;
            Hy.q[coast] = 0.35;
            P.elev[mist] = P.elev[wind] = 200 + x * 60;
            Cl.Pann[mist] = 600 + x * 70;
            M.U[wind] = 2;
        }
    }
    // 这五格的火山活动更强，但不足以形成大范围地貌。
    for (let x = 5; x < 10; x++) {
        geo.surface.rockDisplay[cell(x, 100)] = 4;
        geo.coarse.hazard.volcano[cell(x, 100)] = 180;
    }
    const survey = () => NaturalWonders.survey(P, Cl, Hy, { radius }, [], geo, M).filter((s) => s.metrics.cells);
    return { P, Hy, M, survey };
}

test('地表魔法带选择连片生境，跨接缝且不穿过水体和已有魔法地貌', () => {
    const { P, Hy, M, survey } = landscape();
    const sites = survey();
    assert.deepEqual(sites.map((s) => s.proto).sort(), [
        'magic-candles',
        'magic-mistflowers',
        'magic-risesnow',
        'magic-saltglass',
        'magic-skysteps',
        'magic-tidemeadow'
    ]);
    const occupied = new Set();
    for (const site of sites) {
        const { cells, areaKm2, spanKm } = site.metrics;
        assert.equal(cells[0], cell(Math.floor(site.x), Math.floor(site.y)));
        assert.ok(cells.length > 10 && cells.length <= 420);
        const seen = new Set();
        let area = 0;
        for (const i of cells) {
            const x = i % W,
                y = Math.floor(i / W);
            assert.ok(P.elev[i] > 0 && !Hy.lake[i] && !M.surface.zone[i] && !occupied.has(i));
            assert.ok(!seen.size || [i - W, i + W, cell(x - 1, y), cell(x + 1, y)].some((j) => seen.has(j)));
            seen.add(i);
            occupied.add(i);
            area += Math.sin((Math.PI * (y + 0.5)) / H) * ((Math.PI * radius) / H) ** 2;
        }
        assert.equal(areaKm2, Math.round(area));
        assert.ok(spanKm > 0 && spanKm <= 510);
    }
    const lava = sites.find((s) => s.proto === 'magic-candles').metrics.cells;
    assert.equal(lava[0], cell(0, 64));
    assert.ok(lava.includes(cell(-1, 64)));
    assert.ok(lava.every((i) => i % W < 3 || i % W > W - 18));
});

test('魔法带随种子变化，关闭地貌或手动布置时不额外生成', () => {
    const { M, survey } = landscape();
    const first = survey();
    assert.deepEqual(survey(), first);
    M.seed++;
    assert.notDeepEqual(
        survey().map((s) => s.metrics.cells),
        first.map((s) => s.metrics.cells)
    );
    M.settings.terrain = false;
    assert.deepEqual(survey(), []);
    M.settings.terrain = true;
    M.settings.places = [];
    assert.deepEqual(survey(), []);
});
