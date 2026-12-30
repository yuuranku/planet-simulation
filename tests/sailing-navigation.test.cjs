'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
global.self = global.window = global;
for (const name of [
    'noise-core',
    'noise',
    'hydro',
    'ocean',
    'history/date',
    'history/cities',
    'navigation-overland',
    'navigation',
    'human-economy'
])
    require('../site/engine/core/' + name + '.js');

const W = 40,
    H = 20,
    N = W * H;
const field = (value) => new Float32Array(N).fill(value);
const at = (x, y) => y * W + x;
const lines = [Float32Array.of(4, 5, 10, 5, 16, 5), Float32Array.of(4, 12, 10, 12, 16, 5)];
const cities = [
    [4, 5],
    [16, 5],
    [4, 12]
].map(([x, y], idx) => ({
    x,
    y,
    idx,
    city: idx,
    r: idx + 1,
    founded: 0,
    ruined: null,
    name: ['北港', '东港', '南港'][idx]
}));

function technology() {
    const NN = 4,
        Y = new Float64Array(9 * NN).fill(1e9);
    for (let r = 1; r <= 3; r++) {
        Y[3 * NN + r] = 50;
        Y[5 * NN + r] = 2000;
        Y[6 * NN + r] = 3400;
        Y[8 * NN + r] = 4800;
    }
    const ideaA = Float64Array.of(1e9, 4100, 4600, 4100, 1e9, 4750, 4800, 4750);
    return { Y, NN, E: 4900, NAV: 0, STEAM: 1, ideaA };
}
function fixture() {
    const D = technology(),
        regionF = new Int32Array(N);
    for (const city of cities) regionF[at(city.x, city.y)] = city.r;
    const K = {
        cW: W,
        cH: H,
        curU: field(0.2),
        curV: field(0),
        U: [7, 2, -2, -5].map(field),
        V: [0, 0, 0, 0].map(field)
    };
    const P = { W, H, cW: W, cH: H, elev: field(-80) };
    const Hy = { lake: new Uint8Array(N) };
    const Ts = [2, 12, 2, -8].map((t) => Float32Array.from({ length: N }, (_, i) => (i < N / 2 ? t : 4 - t)));
    const Cl = { biome: new Uint8Array(N), Ts, Pann: field(800), Tann: field(2) };
    const cfg = { geoV: 2, radius: 250, day: 24, yearDays: 360, endYear: D.E };
    const geo = Ocean.build({ P, Hy, K, Cl }, cfg);
    const Geo = { geoV: 2, identity: P, surface: geo, coarse: geo, transport: null };
    const lanes = [{ sa: 0, sb: 1, lines: [lines[0]], km: 400, kind: 'sea', year: 100, id: 'sea0', oneWay: false }];
    const Cv = { era: 'industrial', cities, roads: { sea: [lines[0]] }, hist: { seaLanes: lanes } };
    const history = { cities, lanes, E: D.E, eraAt: new Uint8Array(100).fill(8), eraStep: 50 };
    return { cfg, Geo, P, Hy, K, Cl, Cv, Hc: { regionF, D }, history };
}

function route(w, month, a = 0, b = 1) {
    const net = Navigation.buildNetwork(w);
    return Navigation.route(net, [cities[a], cities[b]], 'walk', null, Infinity, 1, -1, month);
}

function transport(durations, mask = 4095) {
    return {
        arcCount: 1,
        fromRegion: Uint32Array.of(1),
        toRegion: Uint32Array.of(2),
        mode: Uint8Array.of(5),
        distanceKm: Float32Array.of(400),
        openMonthMask: Uint16Array.of(mask),
        daysByEraSeason: Float32Array.from({ length: 20 }, (_, k) => durations[k % 4])
    };
}

test('海冰保留南北半球相位，冬行先候冰，等待期间旅人仍在港口', () => {
    const w = fixture(),
        ice = w.Geo.coarse.iceMonthMask;
    const north = ice[at(10, 5)],
        south = ice[at(10, 12)];
    assert.ok(north & 1);
    assert.equal(south, ((north << 6) | (north >> 6)) & 4095);
    const winter = route(w, 1),
        summer = route(w, 7);
    assert.ok(winter.iceWait > 30 && winter.days > summer.days + 30);
    assert.equal(summer.iceWait, 0);
    const journey = Navigation.journey(winter, { year: 4800, day: 1 }, { daysPerYear: 360, hoursPerDay: 24 }, W);
    const pos = Navigation.journeyAt({ journey }, 2);
    assert.equal(pos.x, cities[0].x);
    assert.equal(pos.y, cities[0].y);
    assert.throws(() => route(w, 13), RangeError);
});

test('北港冬封时优选绕行南港，同一张图夏季直航', () => {
    const w = fixture();
    w.Geo.coarse.iceMonthMask.fill(0);
    w.Geo.coarse.iceMonthMask[at(10, 5)] = 0b11;
    w.Cv.roads.sea.push(lines[1]);
    w.Cv.roads.trunk = [Float32Array.of(4, 5, 4, 12)];
    const winter = route(w, 1),
        summer = route(w, 7);
    assert.equal(winter.winterClosure, true);
    assert.ok(winter.passed.some((p) => p.city === 2));
    assert.equal(winter.iceWait, 0);
    assert.deepEqual(
        summer.passed.map((p) => p.city),
        [1]
    );
});

test('历史航海按当地思潮和阶段解锁五档船型，工业终局不会倒灌', () => {
    const w = fixture();
    w.Geo.coarse.iceMonthMask.fill(0);
    const navigate = Navigation.historyRouter(w);
    for (const [year, key] of [
        [1100, 'bronze'],
        [2700, 'classical'],
        [3700, 'medieval'],
        [4300, 'sail'],
        [4770, 'steam']
    ]) {
        const trip = navigate(0, 1, year + 5 / 12);
        assert.equal(trip.departureMonth, 6);
        assert.equal(trip.segments[0].ship, key);
    }
    assert.equal(navigate(1, 0, 4300).segments[0].ship, 'medieval');
    assert.equal(Navigation.maritimeEra(0, 'industrial', 2).key, 'bronze');
    assert.equal(Navigation.travelProfile('industrial', w.cfg, w.Cv, 2700).maritime.key, 'classical');
    assert.equal(Navigation.travelProfile('industrial', { ...w.cfg, geoV: 1 }, w.Cv, 2700).maritime.key, 'steam');
});

test('有向弧按实际出发月跨季积分，候风、候冰与返程互不混用', () => {
    const w = fixture();
    w.history.lanes[0].oneWay = true;
    const t = (w.Geo.transport = transport([60, 40, 50, 90]));
    const navigate = Navigation.historyRouter(w);
    const spring = navigate(0, 1, 4300 + 3 / 12);
    assert.deepEqual(spring.segments[0].seasons, [0, 1]);
    assert.ok(spring.days > 50 && spring.days < 51);
    assert.equal(navigate(1, 0, 4300).fail, true);
    const winter = navigate(0, 1, 4300);
    assert.ok(winter.windWait > 29 && winter.windWait < 30);
    assert.equal(winter.iceWait, 0);
    assert.equal(navigate(0, 1, 4300, 'walk', 20).fail, true);
    t.openMonthMask[0] = 0;
    const blocked = Navigation.historyRouter({ ...w, history: { ...w.history } });
    assert.ok(blocked(0, 1, 4300).fail);
});

test('真实导航只读原始风流，重摇后的热距平不误作洋流速度', () => {
    const w = fixture();
    w.Geo.coarse.iceMonthMask.fill(0);
    const original = [1, 3, 6, 9].map((m) => route(w, m).days);
    assert.equal(new Set(original).size, 4);
    const { U, V, curU, curV } = w.K;
    w._soloBackup = { smonsoon: [[null, U, V]], scurrent: [[field(8), field(-9), curU, curV]] };
    Object.assign(w.K, { U: V, V: U, curU: field(-0.45), curV: field(1) });
    assert.deepEqual(
        [1, 3, 6, 9].map((m) => route(w, m).days),
        original
    );
});

test('城市开放与运粮共用同一有向弧，按当年船型核算航时与冻期', () => {
    const w = fixture(),
        D = w.Hc.D,
        h = w.Cv.hist;
    h.settlements = [{ ancientPort: true }, {}, {}];
    h.seaLanes[0].oneWay = true;
    const t = (w.Geo.transport = transport([6, 6, 6, 6], 0b111111));
    t.daysByEraSeason.fill(Infinity, 0, 12);
    t.daysByEraSeason.fill(3, 16);
    const C = { cities, lanes: HistoryCities.shipping(h, D, cities, {}, null, w.Geo, 360) };
    assert.equal(C.lanes.length, 1);
    assert.ok(C.lanes[0].year > 4100);
    const offers = HumanEconomy.harborRoutes(h, C, 100, w.Geo, D, 360);
    assert.equal(offers.length, 1);
    assert.equal(offers[0].oneWay, true);
    assert.equal(offers[0].daysAt(3900), Infinity);
    assert.equal(offers[0].daysAt(4300), 14);
    assert.equal(offers[0].daysAt(4800), 8);
    const closed = { ...w.Geo, transport: transport([5, 5, 5, 5], 0) };
    assert.equal(HistoryCities.shipping(h, D, cities, {}, null, closed, 360).length, 0);
});

test('航程跨年将遇封冻时在起点候冰，浅水航道保留可用的小船', () => {
    const w = fixture(),
        t = (w.Geo.transport = transport([45, 45, 45, 45], 4095 ^ 7));
    t.daysByEraSeason.fill(Infinity, 16);
    const trip = Navigation.historyRouter(w)(0, 1, 4800 + 11 / 12);
    assert.equal(trip.segments[0].ship, 'sail');
    assert.ok(trip.iceWait > 119 && trip.iceWait < 120);
    assert.ok(Math.abs(trip.days - 165) < 1e-7);
    assert.equal(Navigation.sailingDays(t, 0, 4, 360), Navigation.sailingDays(t, 0, 3, 360));
});

test('gv=1 不消费有向弧、船型解锁与月份掩码，原导航行程逐字段恒等', () => {
    const w = fixture();
    w.cfg.geoV = w.Geo.geoV = 1;
    w.Geo.transport = transport([1, 1, 1, 1], 0);
    w.Geo.coarse.iceMonthMask.fill(4095);
    const winter = route(w, 1);
    delete w.Geo;
    assert.ok(winter.days > 0);
    assert.deepEqual(winter, route(w, 7));
    assert.equal(winter.departureMonth, undefined);
});
