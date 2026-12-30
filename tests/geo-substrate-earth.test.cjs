'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const earthFields = require('./helpers/geo-earth.cjs');

global.self = global.window = global;
const root = path.join(__dirname, '..', 'site', 'engine');
require(path.join(root, 'app/config.js'));
for (const key of [
    'noise-core',
    'noise',
    'military',
    'terrain-coast',
    'planet',
    'geology',
    'ocean',
    'hydro-regime',
    'hazards'
]) {
    require(path.join(root, 'core', key + '.js'));
}
const cfg = { seed: 6371, radius: 6371, geoV: 2, endYear: 2031 };

function climate(P, t = 22, rain = 1300) {
    const n = P.W * P.H;
    return {
        P,
        K: { cW: P.cW, cH: P.cH },
        Cl: { Tann: new Float32Array(n).fill(t), Pann: new Float32Array(n).fill(rain) },
        Hy: {}
    };
}
function fixture(W, H, elevation) {
    return climate({
        W,
        H,
        cW: W,
        cH: H,
        elev: Float32Array.from({ length: W * H }, (_, i) => elevation(i % W, Math.floor(i / W)))
    });
}
function assertOre(res) {
    let copper = 0,
        tin = 0,
        both = 0;
    for (let c = 0; c < res.copper.length; c++) {
        const cu = res.copper[c] >= 175,
            sn = res.tin[c] >= 175;
        copper += Number(cu);
        tin += Number(sn);
        both += Number(cu && sn);
    }
    assert.ok(copper > 0 && tin > 0, '富铜、富锡都需要有样本');
    assert.ok(both / Math.min(copper, tin) < 0.2, '富矿重叠率按较小集合归一');
}

test('内置地球实测板界、地形和湖泊掩膜，低洼内陆湖不产生渔场或珊瑚', () => {
    const world = earthFields();
    const {
        W,
        H,
        cW,
        cH,
        elev,
        terrainImport: { lakes }
    } = world.P;
    const geo = GeoSubstrate.buildWorldGeo(world, cfg);
    assert.equal(geo.identity.tectonicMode, 'surveyed');
    let wet = 0;
    for (let i = 0; i < lakes.length; i++) {
        if (!lakes[i] || elev[i] > 0) continue;
        wet++;
        assert.equal(geo.surface.marineClass[i], 0);
    }
    assert.equal(wet, 1947);
    assert.ok(
        geo.surface.marineClass.some((v) => (v & 15) === 3),
        '暖浅海阳性对照'
    );
    assertOre(geo.coarse.res);
    // 依据经纬度划定对照区，避免用受测模型自己的岩性分类反过来选择样本。
    const andes = [],
        shield = [],
        himalaya = [];
    for (let y = 0; y < cH; y++)
        for (let x = 0; x < cW; x++) {
            const i = Math.floor(((y + 0.5) * H) / cH) * W + Math.floor(((x + 0.5) * W) / cW);
            if (elev[i] <= 0 || lakes[i]) continue;
            const lon = ((x + 0.5) * 360) / cW - 180;
            const lat = 90 - ((y + 0.5) * 180) / cH;
            const cell = y * cW + x;
            if (lon >= -79 && lon <= -67 && lat >= -45 && lat <= -12) andes.push(cell);
            if (lon >= -110 && lon <= -88 && lat >= 50 && lat <= 60) shield.push(cell);
            if (lon >= 70 && lon <= 92 && lat >= 28 && lat <= 35) himalaya.push(cell);
        }
    assert.ok(andes.length > 100 && shield.length > 100 && himalaya.length > 100);
    const mean = (cells, field) => cells.reduce((sum, i) => sum + field[i], 0) / cells.length;
    for (const field of [geo.coarse.res.copper, geo.coarse.hazard.quake]) {
        assert.ok(mean(andes, field) > mean(shield, field) * 1.5);
    }
    assert.ok(mean(himalaya, geo.coarse.hazard.quake) > mean(shield, geo.coarse.hazard.quake) * 1.5);
    assert.ok(mean(himalaya, geo.coarse.res.copper) < mean(andes, geo.coarse.res.copper) * 0.5, '陆陆碰撞区非俯冲铜弧');
    assert.ok(mean(shield, geo.coarse.hazard.quake) > 0, '稳定陆块保留板内震动背景');
    for (const i of geo.deposits.headCell) assert.ok(elev[i] > 0 && !lakes[i]);
    assert.ok(geo.ports.count > 0);
    for (let k = 0; k < geo.ports.count; k++) {
        const { cell, waterCell, depthM, channelDepthM, iceMonthMask } = geo.ports;
        assert.ok(elev[cell[k]] > 0 && geo.surface.marineClass[waterCell[k]]);
        assert.ok(channelDepthM[k] >= 1 && channelDepthM[k] <= depthM[k] && iceMonthMask[k] !== 4095);
    }
});

test('程序星球与假说构造两条实际 Planet 路径保留极性、隆升和稳定矿带键', () => {
    const settings = Config.toCfg({ ...Config.defaults(), seed: 602423356, res: 360 });
    const P = Planet.build(settings, () => {});
    const world = climate(P);
    const geo = Geology.build(world, settings);
    assert.equal(geo.tectonicMode, 'procedural');
    assert.ok(P.tectonic.some((v) => ((v >> 6) & 3) === 2) && P.uplift.some((v) => v > 0));
    assertOre(geo.res);
    assert.ok(geo.belts.length > 0 && geo.belts.length <= 30);
    assert.equal(new Set(geo.belts.map((b) => b.id)).size, geo.belts.length);
    assert.ok(geo.belts.every((b) => /^m_[a-z0-9]{6}$/.test(b.id) && P.elev[b.cell] > 0));
    assert.deepEqual(Geology.build(world, settings).belts, geo.belts);
    const next = Planet.hypotheticalTectonics({ ...settings, seed: 812 }, P.elev, () => {});
    assert.ok(next.tectonic.some(Boolean) && next.uplift.some(Boolean));
    assert.equal(Geology.build(climate({ ...P, ...next, cores: [] }), settings).tectonicMode, 'hypothetical');
});

test('手绘无板界与纯海/极平大陆分派，保底仅落在具备生境的连通陆块', () => {
    const world = fixture(64, 32, (x, y) =>
        x >= 12 && x <= 48 && y >= 5 && y <= 26 ? 10 + 2400 * Math.exp(-(((x - 23) / 2) ** 2)) : -40
    );
    const geo = Geology.build(world, cfg);
    assert.equal(geo.tectonicMode, 'geomorphic');
    assert.ok(geo.rockDisplay.includes(3));
    assert.ok(geo.rockDisplay.includes(5));
    const { deposits: d } = geo;
    for (const resource of ['salt', 'iron']) {
        assert.ok(
            d.origin.some(
                (v, k) =>
                    v === 2 &&
                    Geology.resources[d.resource[k]] === resource &&
                    d.grade[k] >= 89 &&
                    d.depthClass[k] === 0
            )
        );
    }
    world.Cl.Pann.fill(0);
    const dry = Geology.build(world, cfg);
    assert.ok(!dry.deposits.origin.includes(2));
    for (const z of [-3000, 75]) {
        const flat = fixture(32, 16, () => z);
        const geo = Geology.build(flat, cfg);
        assert.equal(geo.tectonicMode, 'minimal');
        assert.equal(geo.belts.length, 0);
        assert.ok(geo.rockDisplay.every((r) => r === (z < 0 ? 1 : 5)));
    }
});

test('跨经线砂矿守恒，落差相同的河段在弯道留存更多砂矿', () => {
    const settle = (source, middle, end) => {
        const n = 8 * 4;
        const down = new Int32Array(n).fill(-1);
        const elev = new Float32Array(n);
        const erosion = new Float32Array(n);
        const deposit = new Float64Array(n);
        erosion[source] = 8;
        elev[source] = 60;
        elev[middle] = 30;
        down[source] = middle;
        down[middle] = end;
        const { eroded, deposited, exported } = Geology.tracePlacer(down, elev, erosion, deposit, 8);
        assert.ok(Math.abs(eroded - exported - deposited) < 1e-12);
        return deposit[middle];
    };
    assert.equal(settle(15, 8, 9), settle(10, 11, 12));
    assert.ok(settle(15, 8, 16) > settle(15, 8, 9));
});

test('盐铁保底用球面面积，跨经线同一块陆地合并计数，高纬度小岛不作大洲处理', () => {
    // 这四格跨越经度接缝，赤道处约 15.4 万平方公里，高纬处只有约 2.3 万平方公里。
    const solve = (row) => {
        const world = fixture(64, 32, (x, y) => (y === row && (x < 2 || x >= 62) ? 4 : -50));
        return Geology.build(world, { ...cfg, radius: 2000 });
    };
    assert.deepEqual(Array.from(solve(15).deposits.resource), [0, 3]);
    assert.equal(solve(1).deposits.count, 0);
});

test('实测板界沿最短经差投影，极区按球面近邻传播', () => {
    const world = fixture(160, 80, (x, y) => (y < 38 ? 70 + x : -900));
    world.P.terrainImport = { geology: 'surveyed' };
    world.P.bSegs = [Float32Array.of(159, 38, 1, 38, 20, 0.5, 28, 0.5)];
    const { strength } = Geology.build(world, cfg).tectonics;
    assert.ok(strength[38 * 160] > 100 && strength[38 * 160 + 159] > 100);
    assert.equal(strength[38 * 160 + 80], 0);
    assert.ok(strength[104] > 0, '过极点的对侧经线仍在断层影响半径内');
});

test('四种魔法开关下，禁用魔法时无魔矿，关闭塑形保留节点矿脉', () => {
    for (const enabled of [true, false])
        for (const terrain of [true, false]) {
            const world = fixture(48, 24, (x, y) => (x < 10 ? -50 : 90 + y * 20));
            const n = 48 * 24;
            world.M = {
                mana: new Float32Array(n).fill(81),
                nodes: [{ x: 18, y: 10, power: 82 }],
                sites: [{ x: 12, y: 10, proto: 'magic-crater' }]
            };
            if (terrain) world.M.surface = { zone: new Uint8Array(n).fill(8) };
            const geo = GeoSubstrate.buildWorldGeo(world, { ...cfg, magic: { enabled, terrain } });
            assert.equal(geo.coarse.res.mana.some(Boolean), enabled);
            assert.equal(
                geo.surface.rockDisplay.some((v) => v >> 4 > 0),
                enabled
            );
            if (!enabled) assert.ok(!geo.coarse.hazard.arcane.some(Boolean));
            assert.ok((geo.surface.rockDisplay[10 * 48 + 18] & 15) > 0);
        }
});

test('赤道辐散与南北反季海冰，用离岸法向检验风向和逆行自转', () => {
    const world = fixture(48, 24, (x) => (x >= 22 && x <= 25 ? 20 : -40));
    const n = 48 * 24;
    world.Cl.Ts = [2, 12, 2, -8].map((t) => Float32Array.from({ length: n }, (_, i) => (i < n / 2 ? t : 4 - t)));
    world.K.U = [0, 1, 2, 3].map(() => new Float32Array(n).fill(-5));
    world.K.V = [8, -8, 0, 0].map((v) => new Float32Array(n).fill(v));
    world.K.distOcean = Float32Array.from({ length: n }, (_, i) => (i % 48 >= 22 && i % 48 <= 25 ? 850 : 0));
    world.K.distLand = Float32Array.from({ length: n }, (_, i) => (i % 48 >= 22 && i % 48 <= 25 ? 0 : 95));
    const a = Ocean.build(world, cfg),
        b = Ocean.build(world, { ...cfg, retro: true });
    const north = 4 * 48 + 26,
        south = 19 * 48 + 26;
    const mask = a.iceMonthMask[north];
    assert.ok(mask > 0 && mask < 4095 && mask & 1);
    assert.equal(((mask << 6) | (mask >> 6)) & 4095, a.iceMonthMask[south]);
    assert.ok(a.upwSeason[north] > a.upwSeason[north + n]);
    assert.ok(b.upwSeason[north] < b.upwSeason[north + n]);
    assert.ok(a.upwSeason[11 * 48 + 2] > a.upwSeason[4 * 48 + 2]);
    assert.equal(a.marineClass[north - 1], 0);
    world.Hy.lake = new Uint8Array(n);
    world.Hy.lake[0] = 1;
    world.Cl.snow = new Uint8Array(n).fill(4);
    const frozen = Ocean.build(world, cfg);
    assert.equal(frozen.marineClass[0], 0);
    assert.equal(frozen.ports.count, 0);
});

test('俯冲带抬高低岸港址风险，深水航道遇拦门沙与常年海冰会收窄或封闭', () => {
    const world = fixture(64, 32, (x) => (x < 32 ? 4 : -40));
    const n = 64 * 32;
    const find = (ports) => ports.cell.indexOf(16 * 64 + 31);
    const regular = Ocean.build(world, cfg).ports;
    const i = find(regular);
    assert.ok(i >= 0 && regular.channelDepthM[i] === 40);
    const subduction = Ocean.build(world, cfg, {
        boundary: new Uint8Array(n).fill(1),
        polarity: new Uint8Array(n).fill(2),
        strength: new Uint8Array(n).fill(255)
    }).ports;
    assert.ok(subduction.risk[find(subduction)] > regular.risk[i]);
    // 限制为一条港湾水道，确保航道不能绕过沙坝。
    for (let y = 0; y < 32; y++) {
        if (y === 16) continue;
        for (let x = 32; x < 37; x++) world.P.elev[y * 64 + x] = 45;
    }
    const sand = 16 * 64 + 34;
    world.P.elev[sand] = -2;
    const shallow = Ocean.build(world, cfg).ports;
    assert.equal(shallow.channelDepthM[find(shallow)], 2);
    world.Cl.snow = new Uint8Array(n);
    world.Cl.snow[sand] = 4;
    assert.equal(find(Ocean.build(world, cfg).ports), -1);
});
