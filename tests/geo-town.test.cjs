'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = path.resolve(__dirname, '../site/engine/town');
const source = (name) => fs.readFileSync(path.join(root, name), 'utf8');
function townWorker() {
    const messages = [];
    const g = vm.createContext({ console, performance, URL, setTimeout, clearTimeout, URLSearchParams });
    g.self = g;
    g.location = { href: 'http://127.0.0.1:18971/engine/town/town-worker.js' };
    g.postMessage = (message) => messages.push(message);
    g.importScripts = (...urls) => {
        for (const url of urls) vm.runInContext(source(url.split('?')[0]), g, { filename: url });
    };
    g.importScripts('town-worker.js', '../core/noise-core.js', 'natural-grounds.js', 'work-grounds.js');
    return { g, messages };
}
const local = {
    geoEditRev: 7,
    rock: 6,
    stone: '白灰石',
    loess: false,
    minerals: ['iron', 'salt', 'mana'],
    supply: null,
    levee: true,
    port: 'deep',
    iceMonthMask: 2048,
    fishery: 11
};
function scene() {
    const g = vm.createContext({ performance, console });
    g.self = g;
    for (const name of [
        '../core/noise-core.js',
        '../core/noise.js',
        '../core/geology.js',
        '../data/works.js',
        '../core/city-input.js'
    ]) {
        vm.runInContext(source(name), g);
    }
    g.Climate = { KOPPEN: [['BWh', '热沙漠气候']] };
    const W = 32,
        H = 16,
        fi = 8 * W,
        N = W * H;
    const field = (v) => new Float32Array(N).fill(v);
    const P = { W, H, elev: field(50) };
    const Cl = {
        Tann: field(23),
        Pann: field(110),
        snowLine: field(3000),
        veg: field(24),
        snow: field(0),
        biome: field(7),
        koppen: field(0)
    };
    const resource = ['salt', 'iron', 'coal', 'mana', 'stone', 'copper', 'tin', 'nitrate', 'precious'];
    const deposits = {
        count: resource.length,
        headCell: Int32Array.from(resource, () => fi),
        resource: Uint8Array.from(resource, (k) => g.Geology.resources.indexOf(k)),
        grade: Uint8Array.from(resource, () => 228),
        depthClass: Uint8Array.from([0, 1, 2, 1, 0, 1, 1, 0, 2]),
        materialKind: Uint8Array.from([0, 0, 0, 4, 2, 0, 0, 0, 0]),
        reserveClass: Uint8Array.from(resource, () => 2)
    };
    deposits.headCell[5] = fi + W - 1;
    deposits.headCell[6] = fi + 2;
    P.elev[fi + 1] = -90; // 锡隔着一道海峡，铜在经度接缝另一侧。
    const Geo = {
        geoV: 2,
        rev: 17,
        identity: { W, H, cW: 16, cH: 8, magicEnabled: true },
        deposits,
        surface: { rockDisplay: field(6), regolithAndConfidence: field(0), marineClass: field(0) },
        ports: {
            count: 1,
            cell: [fi],
            waterCell: [fi + 1],
            score: [222],
            channelDepthM: [15],
            shelter: [180],
            iceMonthMask: [2048]
        },
        springs: { count: 1, cell: [fi], kind: [2], flow: [164] },
        rivers: { regime: [3] }
    };
    Geo.surface.marineClass[fi + 1] = (11 << 4) | 2;
    const D = {
        NN: 2,
        E: 5000,
        IDEAS: ['iron', 'gunpowder', 'academy', 'manufactory'].map((id) => ({ id })),
        ideaA: [0, 1250, 0, 4030, 0, 3050, 0, 4700],
        Y: [0, 0, 0, 100, 0, 500, 0, 900, 0, 1400, 0, 2300, 0, 3100, 0, 3950, 0, 4680]
    };
    const c = { name: '接缝城', x: 0.5, y: 8.5, type: 'oasis', tier: 'city', pop: 6500 };
    const world = {
        P,
        Cl,
        Hy: { lake: field(0), rivers: { offs: [0, 2], pts: [0.5, 8.4, 460, 0, 0, 0, 0, 0.5, 8.6, 460, 0, 0, 0, 0] } },
        Geo,
        Hc: { D, C: { cities: [{ r: 1 }] } },
        Cv: { W: 16, H: 8, era: 'industrial', roads: {}, cities: [c] },
        surveyedSites: true,
        cfg: { seed: 602423356, radius: 1600, endYear: 5000 }
    };
    return { g, world, city: c, read: (year) => g.CityInput.build(world, null, 0, 'world', year) };
}
test('城市与外围共用实测湖岸，粗格湖面不覆盖陆地，海湖重叠处保留湖泊', () => {
    const { g, world, city, read } = scene();
    const { P, Hy } = world;
    // 同一世界格内，西侧为湖、南侧为海。西南角两套岸线重叠，城心仍是陆地。
    P.surveyedLake = (x) => (x < city.x - 0.001 ? 100 : -100);
    P.surveyedShore = (x, y) => (y > city.y + 0.001 ? -100 : 100);
    g.Noise.bindSurveyedShore(P.elev, P.surveyedShore);
    for (const coarse of [0, 1]) {
        Hy.lakeView = new Float32Array(P.W * P.H).fill(coarse);
        for (const input of [read(), g.CityInput.buildRegion(world, null, city.x, city.y, 52000)]) {
            const { n, cell, half } = input.frame;
            const index = (m) => Math.round((half + m) / cell);
            for (const [x, y, kind] of [
                [0, 0, 0],
                [-800, 0, 2],
                [0, 800, 1],
                [-800, 800, 2]
            ]) {
                const k = index(y) * n + index(x);
                const label = `半径 ${half} m，粗格 ${coarse}，采样点 (${x}, ${y})`;
                assert.equal(input.waterKind[k], kind, label);
                assert.equal(input.land[k] > 0, kind === 0, label);
            }
        }
    }
});
test('城图按本地科技、矿层埋深和可达性筛选。早期农业城无煤井，gv=1 不注入', () => {
    const { read, world, city } = scene();
    const old = read(250);
    assert.deepEqual(Array.from(old.geo.minerals), ['salt', 'stone']);
    assert.equal(old.geo.stone, '白灰石');
    assert.equal(old.geo.supply, 'spring');
    assert.equal(old.key.geoEditRev, 17);
    const middle = read(1550);
    assert.deepEqual(Array.from(middle.geo.minerals), ['salt', 'iron', 'stone', 'copper']);
    assert.equal(middle.geo.supply, 'qanat');
    assert.ok(middle.geo.levee);
    assert.ok(!read(4699).geo.minerals.includes('coal'));
    const present = read();
    assert.ok(present.geo.minerals.includes('coal'));
    assert.ok(present.geo.minerals.includes('precious'));
    assert.ok(present.geo.minerals.includes('mana'));
    assert.ok(!present.geo.minerals.includes('tin'));
    assert.ok(JSON.stringify(present.geo).length < 350);
    assert.ok(Object.values(present.geo).every((v) => !ArrayBuffer.isView(v)));
    world.Geo.identity.magicEnabled = false;
    assert.ok(!read().geo.minerals.includes('mana'));
    city.type = 'port';
    const port = read().geo;
    assert.deepEqual([port.port, port.iceMonthMask, port.fishery], ['deep', 2048, 11]);
    world.Geo.geoV = 1;
    assert.equal(read().geo, undefined);
});
test('相同人文气候下，基岩改变建材分布。主页面与城图 Worker 的九套色板及渲染调用同步', () => {
    const { g } = townWorker();
    const view = source('town-view.js');
    const snapshot = vm.runInNewContext('(' + view.match(/function townRockPalette\([\s\S]*?\n  \}/)[0] + ')');
    const colors = ['#606060', '#777777', '#888888', '#999999', '#aaaaaa', '#bbbbbb'];
    assert.equal(Object.keys(g.MATERIALS).length, 9);
    for (const material of Object.keys(g.MATERIALS)) {
        const codes = new Set();
        for (const rock of [3, 4, 5, 6]) {
            const geo = { ...local, rock };
            const expected = g.townRockPalette(geo, material, colors);
            assert.deepEqual(snapshot(geo, material, colors), expected);
            assert.ok(expected.every((v) => /^#[0-9a-f]{6}$/.test(v)));
            codes.add(expected.join(','));
        }
        assert.equal(codes.size, 4);
    }
    for (const name of [
        'townRockPalette',
        'TownNaturalGrounds.drawCityTerrain',
        'TownWorkGrounds.drawCityWorks',
        'TownWorkGrounds.drawFishingDecks'
    ]) {
        const invocation = (text) =>
            text
                .split(/\r?\n/)
                .find((line) => line.includes(name + '(') && !line.includes('function '))
                ?.trim();
        assert.ok(invocation(view));
        assert.equal(invocation(view), invocation(source('lab/render.js')));
    }
    for (const [rock, loess, favored] of [
        [3, false, ['stone']],
        [4, false, ['stone']],
        [5, false, ['brick', 'brickTimber']],
        [6, false, ['rubble']],
        [5, true, ['earth', 'brickTimber']]
    ]) {
        let count = 0;
        for (let i = 0; i < 256; i++) {
            const input = { key: { cityIndex: i, worldSeed: 123, gridW: 128 }, geo: { rock, loess } };
            if (favored.includes(g.chooseMaterial(input, g.TRADITIONS.west))) count++;
        }
        assert.ok(count > 128);
    }
});
function canvas() {
    const colors = new Set();
    const gradient = () => ({ addColorStop() {} });
    const ctx = new Proxy(
        {
            canvas: { width: 2400, height: 2400 },
            getTransform() {
                return { a: 1, b: 0, c: 0, d: 1, e: 1200, f: 1200 };
            },
            createRadialGradient: gradient,
            createLinearGradient: gradient,
            fill() {
                colors.add(this.fillStyle);
            },
            stroke() {
                colors.add(this.strokeStyle);
            },
            fillRect() {
                colors.add(this.fillStyle);
            }
        },
        {
            get(obj, key) {
                return (
                    obj[key] ??
                    ((...args) => assert.ok(args.filter((x) => typeof x === 'number').every(Number.isFinite)))
                );
            }
        }
    );
    return { ctx, colors };
}
test(
    '真实城图 Worker 不再叠加矿坑，保留盐畦、晶簇，并沿实河岸和绿洲泉池绘制高堤、井链与果林',
    { timeout: 180000 },
    async () => {
        const { g, messages } = townWorker();
        const input = scene().read(3100);
        input.city.population = 1700;
        input.frame.half = 900;
        input.frame.cell = 1800 / (input.frame.n - 1);
        await g.onmessage({ data: { type: 'skeleton', job: 1, input, axes: {}, variant: 0 } });
        const message = messages.at(-1);
        assert.equal(message.type, 'skeleton', message.message);
        const sk = message.skeleton,
            grounds = sk.geoGrounds;
        assert.match(sk.key, /\|g17\|3100$/);
        assert.deepEqual(
            Array.from(grounds.plots, (p) => p.kind),
            ['salt', 'mana']
        );
        assert.ok(grounds.levees.length >= 1);
        assert.ok(sk.spring && grounds.shafts.length >= 8 && grounds.orchard.length >= 8);
        const { ctx, colors } = canvas();
        g.TownNaturalGrounds.drawCityTerrain(ctx, grounds, 1);
        g.TownWorkGrounds.drawCityWorks(ctx, grounds, 1);
        assert.ok(!colors.has('#664e40') && !colors.has('#725740'));
        for (const color of ['#fff6e4', '#819445', '#362d24', '#d6c5a0'])
            assert.ok(colors.has(color), color);
        assert.ok(
            [...colors].some((v) => typeof v === 'object'),
            '魔晶应有光晕'
        );
    }
);
test('防波堤、栈桥与晒网按渔业和冻期显示，封冻时改画浮冰', () => {
    const { g } = townWorker();
    const docks = ['pier', 'mole'].map((kind, i) => ({
        kind,
        poly: [0, i * 20, 24, i * 20, 24, i * 20 + 7, 0, i * 20 + 7]
    }));
    const paint = (month, fishery) => {
        const { ctx, colors } = canvas();
        g.TownWorkGrounds.drawFishingDecks(ctx, docks, { ...local, fishery }, month, {}, 1);
        return colors;
    };
    assert.ok(paint(6, 12).has('#cfb67e'));
    assert.ok(paint(6, 12).has('#d5cbbb'));
    assert.ok(!paint(6, 0).has('#cfb67e'));
    assert.ok(!paint(12, 12).has('#cfb67e'));
    assert.ok(paint(12, 12).has('rgba(226,241,240,.86)'));
});
