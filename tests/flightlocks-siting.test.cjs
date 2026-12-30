'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

const W = 32;
const H = 16;
const a = 7 * W + 14;
const b = a + W;
const seed = 362986652;
const proto = 'magic-flightlocks';

function townWorker() {
    const dir = path.resolve(__dirname, '../site/engine/town');
    const g = vm.createContext({ console, Math, performance, URL, setTimeout, clearTimeout });
    g.self = g;
    g.location = { href: 'http://127.0.0.1/engine/town/town-worker.js' };
    g.importScripts = (...urls) => {
        for (const url of urls) {
            const source = fs.readFileSync(path.join(dir, url.split('?')[0]), 'utf8');
            vm.runInContext(source, g, { filename: url });
        }
    };
    g.importScripts('town-worker.js');
    return g;
}

// 一格 20 km。两个制图顶点仅隔 5 km，却分别指向上、下游相邻水文格。
function valley() {
    const layer = (value) => new Float32Array(W * H).fill(value);
    const elev = layer(1200);
    elev[a] = 1400;
    elev[b] = 1000;
    const q = layer(0);
    q[a] = 400;
    q[b] = 900;
    const down = new Int32Array(W * H).fill(-1);
    down[a] = b;
    const riversView = {
        cells: Int32Array.of(a, b),
        offs: Int32Array.of(0, 2),
        pts: Float32Array.of(14.5, 7.875, 400, 0, 0, 0, 0, 14.5, 8.125, 900, 0, 0, 0, 0)
    };
    const regionOf = new Int32Array((W * H) / 4).fill(1);
    regionOf[4 * (W / 2) + 7] = 2;
    const events = Array.from({ length: 30 }, (_, i) => ({ year: 350 + 20 * i, kind: 'prosper', p: 0 }));
    return {
        P: { W, H, elev },
        Hy: { q, down, qth: 80, lake: layer(0), riversView },
        Cl: {
            biome: layer(4),
            Tann: layer(12),
            Pann: layer(610),
            koppen: layer(1),
            snowLine: layer(3000),
            snow: layer(0),
            veg: layer(110)
        },
        Cv: { W: W / 2, H: H / 2, cities: [], roads: {}, hist: { seed } },
        cfg: { seed, radius: (H * 20) / Math.PI, endYear: 1200, wonderDensity: 'rich' },
        M: {
            settings: MagicSettings.defaults(),
            cW: 1,
            cH: 1,
            f: W,
            mana: [65],
            regions: [0],
            wind8: [0],
            ley: [],
            nodes: [],
            sites: [],
            dom: [0],
            schools: [{}]
        },
        Hc: {
            R: { nR: 2, cx: [0, 6, 14], cy: [0, 5, 8], regionOf },
            C: { cities: [] },
            D: { E: 1200, Y: new Int32Array(27) },
            Pol: {
                events,
                polities: [{ born: 200, lin: 1, peakN: 8, civ: 0, caps: [[200, -1, 1]], short: '山国' }],
                own: { off: [0, 0, 1, 2], year: [200, 200], owner: [0, 0] }
            }
        }
    };
}

function build(world) {
    const catalog = global.DataWonders;
    try {
        // 只隔离候选原型，年代、领地、施法、落点和城图入口均使用正式逻辑。
        global.DataWonders = { ...catalog, PROTOS: [catalog.PROTO_BY_ID[proto]] };
        world.Cv.wonders = HistoryWonders.build(world, world.Hc, null, 0).wonders;
        return world.Cv.wonders[0];
    } finally {
        global.DataWonders = catalog;
    }
}

test('折帆水门按实际河段和开工时的领地选址，城图只取窗口内的高差', () => {
    const world = valley();
    const wonder = build(world);
    assert.equal(wonder.proto, proto);
    assert.deepEqual([wonder.city, wonder.host.kind, wonder.r, wonder.x, wonder.y], [-1, 'wild', 2, 14.5, 8]);
    const input = CityInput.buildWonder(world, null, wonder.id, undefined, 'valley');
    const site = input.city.wonderSite;
    assert.equal(site.roadPolicy, 'water');
    assert.equal(input.roads.length, 0);
    assert.equal(input.rivers.length, 1);
    assert.equal(site.entryHeading, Math.PI / 2);
    assert.deepEqual([site.upstreamWidth, site.downstreamWidth], [42, 63]);
    assert.ok(Math.abs(site.drop - (400 * 2 * input.frame.half) / 20000) < 1e-6);
    world.P.elev[a] = 1200;
    world.Hy.riversView.widths = Float32Array.of(34, 55);
    const changed = CityInput.buildWonder(world, null, wonder.id, undefined, 'valley');
    assert.equal(changed.city.wonderSite.drop, site.drop / 2);
    assert.deepEqual([changed.city.wonderSite.upstreamWidth, changed.city.wonderSite.downstreamWidth], [34, 55]);
    assert.notEqual(changed.city.wonderSig, input.city.wonderSig);
});

test('连续急流只建一闸，制图加点仍用原河段，下泄边消失后保留普通河岸圣域', () => {
    const world = valley();
    const { Hy, P, Cv } = world;
    const rv = Hy.riversView;
    const c = b + W;
    Hy.down[b] = c;
    P.elev[c] = 800;
    Hy.q[c] = 950;
    rv.cells = Int32Array.of(a, b, c);
    rv.offs = Int32Array.of(0, 3);
    rv.pts = Float32Array.of(...rv.pts, 14.5, 9.5, 950, 0, 0, 0, 0);
    const first = build(world);
    assert.equal(Cv.wonders.length, 1);
    const open = () => CityInput.buildWonder(CityInput.projectSites(world), null, first.id, undefined, 'valley');
    const original = open();
    rv.cells = Int32Array.of(a, a, b, c);
    rv.offs = Int32Array.of(0, 4);
    rv.pts = Float32Array.of(14.5, 7.5, 400, 0, 0, 0, 0, ...rv.pts);
    assert.deepEqual(open().city.wonderSite, original.city.wonderSite);
    assert.deepEqual(build(world), first);

    const town = townWorker();
    const locks = town.buildSkeleton(original, {}, 0);
    assert.ok(locks.skeleton.roads.length > 0);
    assert.ok(locks.site.fine.dem.every(Number.isFinite));

    // 相邻的下一段急流仍在，不能借用它的坡降或虚构闸槽和纤道。
    Hy.down[a] = -1;
    const input = open();
    const meta = input.city.wonderSite;
    assert.equal(meta.id, first.id);
    assert.equal(meta.proto, proto);
    assert.equal(meta.roadPolicy, 'water');
    assert.ok(Number.isFinite(meta.entryHeading));
    for (const field of ['drop', 'upstreamWidth', 'downstreamWidth']) assert.equal(meta[field], undefined);
    assert.notEqual(input.city.wonderSig, original.city.wonderSig);
    const { site, skeleton } = town.buildSkeleton(input, {}, 0);
    assert.ok(site.fine.dem.every(Number.isFinite));
    assert.ok(site.fine.depth.every(Number.isFinite));
    assert.ok(skeleton.rivers.length > 0);
    assert.ok(skeleton.rivers.every(line => line.every(Number.isFinite)));
    assert.equal(skeleton.roads.length, 0);
});

test('平滩、假高差、溪沟、河口及无法治理或施法的急流均不能生成折帆水门', () => {
    const reject = (reason, change) => {
        const world = valley();
        change(world);
        assert.equal(build(world), undefined, reason);
    };
    reject('山谷两侧陡峭但河床平坦', ({ P }) => {
        P.elev[a] = 1001;
        P.elev[a + 1] = 5000;
    });
    reject('上游低于下游', ({ P }) => {
        P.elev[a] = 900;
    });
    reject('相邻不同水系', ({ Hy }) => {
        Hy.down[a] = a + 1;
    });
    reject('上游水量不足', ({ Hy }) => {
        Hy.q[a] = 8;
    });
    reject('手绘窄河', ({ Hy }) => {
        Hy.riversView.widths = Float32Array.of(5, 50);
    });
    reject('入海', ({ P }) => {
        P.elev[b] = -60;
    });
    reject('入湖', ({ Hy }) => {
        Hy.lake[b] = 1;
    });
    reject('开工后才获得河段', ({ Hc }) => {
        Hc.Pol.own.year[1] = 1200;
    });
    reject('当地尚未进入所需时代', ({ Hc }) => {
        Hc.D.Y[4 * 3 + 2] = 1200;
    });
    reject('禁魔区', ({ M }) => {
        M.regions[0] = 8;
    });
    reject('无魔法', (world) => {
        delete world.M;
    });
});
